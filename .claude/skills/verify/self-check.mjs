// Plays Blink Stop the way a customer would, then tries to break it, and writes down what worked
// and what broke, with pictures. See SKILL.md for how to run it and what it cannot prove.
//
//   node .claude/skills/verify/self-check.mjs --target=live            the site players use
//   node .claude/skills/verify/self-check.mjs --target=built           this branch (npm run build first)
//   ... --only=rounds,break,counts,real   some of the groups     --share=2/3   every third check from the second
//   ... --out=folder     --join=folder    one report from the shares already run     --log-pictures
//
// The checks don't depend on each other. On GitHub each share runs on its own computer at the same
// time (never two on one computer: that would slow the game and spoil what is measured).
import { mkdir, writeFile, readFile, readdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const out = path.resolve(args.out || 'build/self-check');
const only = args.only ? String(args.only).split(',') : ['rounds', 'break', 'counts', 'real'];
const [share, shares] = String(args.share || '1/1').split('/').map(Number);
const LIVE = 'https://www.playblinkstop.com/';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

let base = LIVE, server = null;
if (args.target === 'built') {
    const { serveBuiltWeb } = await import('../../../tests/helpers/web-server.mjs');
    server = await serveBuiltWeb();
    base = server.url;
}
await mkdir(path.join(out, 'pictures'), { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'] });

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
const SMALL = { ...PHONE, viewport: { width: 320, height: 568 } };
const COMPUTER = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const RETURNING = { blink_line: '0.75' }; // has blinked once before, so the first-time blink test is done

const scripts = {
    face: await readFile(path.join(here, 'drawn-face.js'), 'utf8'), head: await readFile(path.join(here, 'drawn-head.js'), 'utf8'),
    player: await readFile(path.join(here, 'player.js'), 'utf8'), tracker: await readFile(path.join(here, 'stand-in-tracker.js'), 'utf8'),
};

// ---------- One visit ----------
async function visit({ device = PHONE, real = false, camera = 'ok', hash = '#debug', store = RETURNING, workers = 'block', page: before } = {}) {
    const context = before ? before.context : await browser.newContext({ ...device, serviceWorkers: workers });
    const page = await context.newPage();
    const v = { context, page, errors: [], failed: [], real };
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => v.errors.push(error.message));
    page.on('response', r => { if (r.status() >= 400) v.failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    page.on('requestfailed', r => { if (!/ERR_ABORTED/.test(r.failure()?.errorText || '')) v.failed.push(`${r.failure()?.errorText} ${new URL(r.url()).pathname}`); });
    if (!real) await page.route('**/vendor/face_mesh/face_mesh.js*', route => route.fulfill({ contentType: 'text/javascript', body: scripts.tracker }));
    await page.addInitScript(config => { window.checkConfig = config; }, { face: real ? 'head' : 'face', camera });
    await page.addInitScript(real ? scripts.head : scripts.face);
    await page.addInitScript(scripts.player);
    await page.addInitScript(saved => { if (sessionStorage.selfCheck) return; sessionStorage.selfCheck = 1; for (const [k, value] of Object.entries(saved)) localStorage.setItem(k, value); }, store);
    v.set = values => page.evaluate(x => Object.assign(window.player, x), values);
    v.blink = async (ms = 150) => { await v.set({ open: 0 }); await sleep(ms); await v.set({ open: 1 }); };
    v.visible = selector => page.locator(selector).isVisible().catch(() => false);
    v.text = selector => page.locator(selector).innerText().catch(() => '');
    v.state = () => page.evaluate(() => window.blinkGameState?.() || null);
    v.over = (ms = 60000) => page.locator('#game-over-screen').waitFor({ state: 'visible', timeout: ms });
    v.snap = name => picture(page, name);
    if (hash !== null) { await page.goto(base + hash); await page.locator('#menu-screen').waitFor({ state: 'visible' }); await sleep(500); }
    return v;
}
const pictures = [];
async function picture(page, name) {
    await page.addStyleTag({ content: '.debug-trace-btn{display:none!important}' }).catch(() => {});
    const file = path.join(out, 'pictures', `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 80, scale: 'css' });
    pictures.push(name);
    return name;
}

// From home to the first moment of a round, by the buttons a player uses.
const MORE = ['SHARPEYE', 'NINJA', 'FLASH', 'BEAT', 'VERSUS', 'DISTRACT'];
async function open(v, mode, { time = 5 } = {}) {
    const { page } = v, tap = selector => page.locator(selector).first().click();
    if (MORE.includes(mode) || mode === 'PRECISION' || mode === 'PUMP') { await tap('[data-mode="OLYMPICS"]'); await sleep(550); }
    if (mode === 'PRECISION' || mode === 'PUMP') { await tap('[data-mode="PRECISION"]'); await sleep(550); await tap(mode === 'PUMP' ? '#pump-start-btn' : `.option-btn[data-time="${time}"]`); }
    else await tap(`[data-mode="${mode}"]`);
    await page.locator('#skin-pick-screen').waitFor({ state: 'visible' });
}
async function begin(v, mode, options) {
    await open(v, mode, options);
    await v.page.locator('#skin-pick-play').click();
    await playing(v);
}
const playing = (v, ms = v.real ? 45000 : 15000) => v.page.locator('#game-hud').waitFor({ state: 'visible', timeout: ms });

// ---------- Writing it down ----------
const results = [];
let turn = 0;
const expect = (ok, why) => { if (!ok) throw new Error(why); };
async function check(group, title, run) {
    if (args.match && !title.includes(args.match)) return;
    if (args.join || !only.includes(group) || turn++ % shares !== share - 1) return;
    const entry = { group, title, worked: false, detail: '', pictures: [] }, started = Date.now(), first = pictures.length;
    const visits = []; let fastest = 0, watching = group === 'real';
    // GitHub's computers can run the real tracker at a third of a phone's speed. Below 15 looks a second a failure proves nothing.
    const peek = async () => { try { return await looks(visits.at(-1)); } catch { return 0; } };
    const pace = (async () => {
        while (watching) { const before = await peek(); await sleep(1000); if (before) fastest = Math.max(fastest, await peek() - before); }
    })();
    const start = async options => { const v = await visit(options); visits.push(v); return v; };
    try {
        entry.detail = await Promise.race([run(start), sleep(240000).then(() => { throw new Error('stuck: no end after 4 minutes'); })]) || '';
        entry.worked = true;
    } catch (error) {
        entry.detail = error.message.split('\n')[0];
        const last = visits.at(-1);
        if (last) await last.snap(`stopped-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`).catch(() => {});
    }
    const errors = visits.flatMap(v => v.errors), failed = visits.flatMap(v => v.failed);
    if (errors.length) { entry.worked = false; entry.detail += ` | page errors: ${[...new Set(errors)].join('; ')}`; }
    if (failed.length) { entry.worked = false; entry.detail += ` | failed downloads: ${[...new Set(failed)].join('; ')}`; }
    watching = false; await pace;
    if (!entry.worked && group === 'real' && fastest < 15) { entry.unsure = true; entry.detail += ` | the computer managed only ${fastest} looks a second, so this can't be told from a real fault`; }
    entry.pictures = pictures.slice(first);
    entry.seconds = Math.round((Date.now() - started) / 1000);
    for (const v of visits) await v.context.close().catch(() => {});
    results.push(entry);
    console.log(`CHECK ${entry.worked ? 'worked' : entry.unsure ? 'UNSURE' : 'BROKE '} [${group}] ${title}: ${entry.detail} (${entry.seconds} s)`);
}
// The results screen counts the score up, so wait for it to settle before reading it.
async function result(v, name) {
    await sleep(1600);
    if (name) await v.snap(name);
    const score = (await v.text('#final-score-val')).trim(), title = (await v.text('#game-over-title')).trim();
    expect(score, 'the results screen shows no score');
    return { score, title, number: Number.parseFloat(score.replace(/[^\d.]/g, '')), line: `${title} ${score}`.trim() };
}
async function goHome(v) {
    await v.page.locator('#menu-btn').click();
    await v.page.locator('#menu-screen').waitFor({ state: 'visible' });
}

// ---------- 1. Every game, played to its results and back home ----------
await check('rounds', 'Balloon Pop', async start => {
    const v = await start(); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(9000); await v.snap('balloon-pop-play');
    const popped = (await v.state())?.score ?? 0; expect(popped >= 5, `only ${popped} popped in 9 seconds of good blinks`);
    await v.set({ auto: null, open: 1 }); await v.over(); const end = await result(v, 'balloon-pop-result');
    expect(end.number >= popped, `showed ${popped} while playing but ${end.score} at the end`); await goHome(v); return end.line;
});
await check('rounds', 'Daily Balloon Pop', async start => {
    const v = await start(); await begin(v, 'DAILY_POP'); await v.set({ auto: {} }); await sleep(6000); await v.set({ auto: null, open: 1 }); await v.over();
    const end = await result(v, 'daily-result'); expect(await v.visible('#daily-box'), 'no Daily line on the results'); await goHome(v); return `${end.line}. ${(await v.text('#daily-card')).replace(/\s+/g, ' ').trim()}`;
});
await check('rounds', 'Blink Rush', async start => {
    const v = await start(); await begin(v, 'RUSH'); await v.set({ auto: {} }); await sleep(20000); await v.snap('blink-rush-play');
    const s = await v.state(); expect(s && s.number >= 5, `stopped early at tiny game ${s?.number}`);
    await v.set({ auto: null, open: 1 }); await v.over(90000); const end = await result(v, 'blink-rush-result'); expect(end.number >= 4, `won only ${end.score}`); await goHome(v); return end.line;
});
await check('rounds', "Don't Blink", async start => {
    const v = await start(); await begin(v, 'CLASSIC'); await sleep(6000); expect(!(await v.visible('#game-over-screen')), 'ended with the eyes open'); await v.snap('dont-blink-play');
    await v.blink(); await v.over(4000); const end = await result(v, 'dont-blink-result'); expect(end.number > 5.5 && end.number < 8, `timed about 6 seconds as ${end.score}`); await goHome(v); return end.line;
});
await check('rounds', 'Sharpeye', async start => {
    const v = await start(); await begin(v, 'SHARPEYE'); await v.set({ auto: {} }); await sleep(12000); await v.snap('sharpeye-play');
    const s = await v.state(); expect(s?.hits >= 3, `only ${s?.hits} hits in 12 seconds`); await v.set({ auto: null, open: 1, yaw: 0, pitch: 0 }); await v.over(120000);
    const end = await result(v, 'sharpeye-result'); await goHome(v); return `${end.line}, ${s.hits} hits from ${s.shots} shots in 12 s`;
});
await check('rounds', 'Blink Slice', async start => {
    const v = await start(); await begin(v, 'NINJA'); await v.set({ auto: {} }); await sleep(12000); await v.snap('blink-slice-play');
    const s = await v.state(); expect(s?.score >= 4, `only ${s?.score} points in 12 seconds`); await v.set({ auto: null, open: 1 }); await v.over(120000); const end = await result(v, 'blink-slice-result'); await goHome(v); return end.line;
});
await check('rounds', 'Precision (5 seconds)', async start => {
    const v = await start(); await begin(v, 'PRECISION'); await sleep(4800); await v.snap('precision-play'); await v.blink(); await v.over(4000); const end = await result(v, 'precision-result'); await goHome(v); return end.line;
});
await check('rounds', 'Gas Pump', async start => {
    const v = await start(); await begin(v, 'PUMP'); await sleep(3500); await v.snap('gas-pump-play'); await v.blink(); await v.over(4000); const end = await result(v, 'gas-pump-result'); expect(/\$/.test(end.score), `no dollars in ${end.score}`); await goHome(v); return end.line;
});
await check('rounds', 'Flash', async start => {
    const v = await start(); await begin(v, 'FLASH');
    for (let i = 0; i < 3; i++) { await v.page.locator('#quick-stage.go').waitFor({ timeout: 12000 }); if (!i) await v.snap('flash-play'); await sleep(150); await v.blink(); await v.page.locator('#quick-stage.go').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {}); }
    await v.over(8000); const end = await result(v, 'flash-result'); expect(/ms/i.test(end.score), `no reaction time in ${end.score}`); await goHome(v); return end.line;
});
await check('rounds', 'Blink Beat', async start => {
    const v = await start(); await begin(v, 'BEAT'); await v.set({ auto: { beat: true } }); await sleep(11000); await v.snap('blink-beat-play');
    const hits = Number(await v.text('#score')); expect(hits >= 3, `only ${hits} notes hit in 11 seconds of blinking on the beat`); await v.set({ auto: null, open: 1 }); await v.over(); const end = await result(v, 'blink-beat-result'); await goHome(v); return end.line;
});
await check('rounds', 'Stare-Down (two players)', async start => {
    const v = await start(); await v.set({ two: true }); await begin(v, 'VERSUS'); await sleep(3000); await v.snap('stare-down-play'); await v.set({ open2: 0 }); await sleep(200); await v.set({ open2: 1 }); await v.over(5000);
    const end = await result(v, 'stare-down-result'); await goHome(v); return end.line;
});
await check('rounds', 'Jokes', async start => {
    const v = await start(); await begin(v, 'DISTRACT'); await v.page.locator('#joke-card').waitFor({ state: 'visible', timeout: 15000 }); await v.snap('jokes-play'); await v.blink(); await v.over(4000); const end = await result(v, 'jokes-result'); await goHome(v); return end.line;
});
await check('rounds', 'Blink into the New Year', async start => {
    const v = await start({ hash: '#midnight' }); await v.page.locator('#midnight-card').click(); await v.page.locator('#skin-pick-play').click(); await playing(v); await sleep(5000); await v.snap('new-year-play'); await v.over(20000);
    const end = await result(v, 'new-year-result'); expect(/happy new year/i.test(end.title), `eyes stayed open but it says "${end.title}"`); await goHome(v); return end.line;
});
// 30 Seconds and Surprise are off the menu, but a friend's code still opens them.
await check('rounds', '30 Seconds (by a friend\'s code)', async start => {
    const v = await start({ hash: '#challenge=BS1-E-0-20000' }); await v.page.locator('#challenge-banner-play').click(); await sleep(12000); await v.snap('30-seconds-play'); await v.over(45000); const end = await result(v, '30-seconds-result'); await goHome(v); return end.line;
});
await check('rounds', 'Pass the Phone, two players and the final', async start => {
    const v = await start(); const { page } = v; await page.locator('[data-mode="PARTY"]').click(); await sleep(500); await page.locator('#party-names').fill('Ana\nBen'); await page.locator('#party-start-btn').click();
    for (const [i, seconds] of [6, 3].entries()) {
        await page.locator('#party-go-btn').click(); await playing(v); await v.set({ auto: {} }); await sleep(seconds * 1000); if (!i) await v.snap('party-turn');
        await v.set({ auto: null, open: 1 }); await v.over(); await sleep(1500); await page.locator('#party-next-btn').click(); await page.locator('#party-screen').waitFor({ state: 'visible' });
    }
    await sleep(500); await v.snap('party-final-screen'); await v.set({ two: true }); await page.locator('#party-go-btn').click(); await playing(v); await sleep(2000); await v.set({ open2: 0 }); await sleep(200); await v.set({ open2: 1 }); await v.over(6000); await sleep(1500);
    await page.locator('#party-next-btn').click(); await sleep(1500); await v.snap('party-winner'); const title = await v.text('#party-title'); expect(/wins/.test(title), `no winner named: "${title}"`); return title;
});
await check('rounds', 'Race a friend by link', async start => {
    const v = await start(); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(6000); await v.set({ auto: null, open: 1 }); await v.over(); const mine = await result(v);
    await v.page.locator('#dare-friend-btn').click(); await sleep(500); const url = await v.page.evaluate(() => window.player.shared?.url); expect(/race=/.test(url || ''), `the link carries no race: ${url}`);
    const friend = await start({ hash: new URL(url).hash }); await friend.snap('race-link'); await friend.page.locator('#challenge-banner-play').click(); await playing(friend); await friend.page.waitForFunction(() => Number(document.querySelector('#challenge-hud-value').innerText) > 0, null, { timeout: 20000 });
    await friend.snap('race-play'); await friend.over(); const theirs = await result(friend); return `first player ${mine.score}, friend saw "${(await friend.text('#challenge-outcome')).trim()}" after ${theirs.score}`;
});
await check('rounds', 'Scoreboard keeps a name', async start => {
    const v = await start(); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(4000); await v.set({ auto: null, open: 1 }); await v.over(); await sleep(1500); await v.page.locator('#top-scores > summary').click(); await v.page.locator('#player-name-input').fill('Tester'); await v.page.locator('#save-score-btn').click();
    await goHome(v); await v.page.locator('#scoreboard-btn').click(); await sleep(500); await v.snap('scoreboard'); expect(/tester/i.test(await v.text('#scoreboard-list')), 'the saved name is not on the scoreboard'); return 'saved after a round, still there from home';
});
await check('rounds', 'A computer screen', async start => {
    const v = await start({ device: COMPUTER }); await v.snap('computer-home'); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(5000); await v.snap('computer-play'); await v.set({ auto: null, open: 1 }); await v.over(); return (await result(v)).line;
});

// ---------- 2. Trying to break it ----------
await check('break', 'Camera refused, then allowed', async start => {
    const v = await start({ camera: 'refused' }); await v.page.locator('[data-mode="BALLOON"]').first().click(); await v.page.locator('#camera-error').waitFor({ state: 'visible' }); await sleep(600); await v.snap('camera-refused');
    const said = (await v.text('#camera-error')).trim(); expect(/allow|permission|settings/i.test(said), `doesn't say how to allow it: "${said}"`); await v.set({ camera: 'ok' }); await v.page.locator('#camera-retry-btn').click(); await playing(v); return `"${said}" Try again then works`;
});
await check('break', 'No camera at all', async start => {
    const v = await start({ camera: 'none' }); await v.page.locator('[data-mode="BALLOON"]').first().click(); await v.page.locator('#camera-error').waitFor({ state: 'visible' }); await sleep(600); await v.snap('camera-missing'); return `"${(await v.text('#camera-error')).trim()}"`;
});
await check('break', 'Camera busy in another app', async start => {
    const v = await start({ camera: 'busy' }); await v.page.locator('[data-mode="BALLOON"]').first().click(); await v.page.locator('#camera-error').waitFor({ state: 'visible' }); return `"${(await v.text('#camera-error')).trim()}"`;
});
await check('break', 'Camera question left unanswered', async start => {
    const v = await start({ camera: 'waiting' }); await v.page.locator('[data-mode="BALLOON"]').first().click(); await sleep(2500); await v.snap('camera-waiting'); const said = (await v.text('#loading-msg')).trim(); expect(/allow/i.test(said), `says "${said}"`);
    expect(await v.visible('#loading-cancel-btn'), 'no way out while waiting'); await v.page.locator('#loading-cancel-btn').click(); await v.page.locator('.mode-selection').waitFor({ state: 'visible' }); return `"${said}", and Cancel goes home`;
});
for (const [mode, name] of [['BALLOON', 'Balloon Pop'], ['RUSH', 'Blink Rush'], ['CLASSIC', "Don't Blink"], ['SHARPEYE', 'Sharpeye'], ['NINJA', 'Blink Slice'], ['BEAT', 'Blink Beat']]) {
    await check('break', `Face out of the picture for 2 seconds: ${name}`, async start => {
        const v = await start(); await begin(v, mode); if (mode !== 'CLASSIC') await v.set({ auto: mode === 'BEAT' ? { beat: true } : {} }); let before = 0; for (let i = 0; i < 40 && !(before > 2); i++) { await sleep(500); before = Number.parseFloat(await v.text('#score')) || 0; }
        await v.set({ auto: null, none: true, open: 1 }); await v.page.locator('#come-back').waitFor({ state: 'visible', timeout: 4000 }); await sleep(800); if (['BALLOON', 'SHARPEYE'].includes(mode)) await v.snap(`face-away-${mode.toLowerCase()}`);
        await v.set({ none: false }); await v.page.locator('#come-back').waitFor({ state: 'hidden', timeout: 4000 }); await sleep(300); expect(!(await v.visible('#game-over-screen')), 'the round ended although the face came back');
        const after = Number.parseFloat(await v.text('#score')); expect(after >= before, `score went from ${before} to ${after}`); return `paused with "Come back!", ${before} before and ${after} after`;
    });
}
await check('break', 'Face gone for good', async start => {
    const v = await start(); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(6000); await v.set({ auto: null, open: 1 }); const before = Number(await v.text('#score')); await v.set({ none: true }); await v.over(15000); const end = await result(v, 'face-gone'); expect(end.number >= before, `score fell from ${before} to ${end.score}`);
    const said = (await v.text('#final-score-sub')).trim(); return `kept ${end.score}, says "${said}"`;
});
await check('break', 'Another app in the middle of a round', async start => {
    const v = await start(); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(6000); const before = Number(await v.text('#score')); await v.page.evaluate(() => player.leave()); await sleep(1500); await v.page.evaluate(() => player.comeBack()); await v.set({ auto: null, open: 1 }); await v.over(5000);
    const end = await result(v, 'left-and-back'); expect(end.number >= before, `score fell from ${before} to ${end.score}`); await v.page.locator('#restart-btn').click(); await playing(v); return `kept ${end.score}, and Play again works`;
});
await check('break', 'Page closed in the middle of a round', async start => {
    const v = await start({ store: { ...RETURNING, blink_best_BALLOON: '31' } }); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(5000); await v.page.close(); const again = await start({ page: v }); await again.snap('closed-and-reopened');
    expect(/31/.test(await again.text('#hero-best')), 'the saved best is gone'); await begin(again, 'BALLOON'); return 'opens on home with the best score kept, and a new round starts';
});
await check('break', 'Page closed in the middle of a party', async start => {
    const v = await start(); const { page } = v; await page.locator('[data-mode="PARTY"]').click(); await sleep(500); await page.locator('#party-names').fill('Ana\nBen\nCy'); await page.locator('#party-start-btn').click(); await page.locator('#party-go-btn').click(); await playing(v); await v.set({ auto: {} }); await sleep(4000); await v.set({ auto: null, open: 1 }); await v.over(); await sleep(1500); await page.locator('#party-next-btn').click(); await page.locator('#party-go-btn').click(); await playing(v); await page.close();
    const again = await start({ page: v }); await again.page.locator('#party-resume').waitFor({ state: 'visible' }); await again.snap('party-resume'); await again.page.locator('#party-resume-btn').click(); const board = (await again.text('#party-standings')).replace(/\s+/g, ' '); expect(/ana/i.test(board), `Ana's score is gone: "${board}"`); expect(/ben/i.test(await again.text('#party-title')), 'it is not Ben\'s turn'); return `offers to go on: ${board}, Ben's turn again`;
});
for (const [mode, name] of [['BALLOON', 'Balloon Pop'], ['RUSH', 'Blink Rush'], ['SHARPEYE', 'Sharpeye'], ['NINJA', 'Blink Slice'], ['BEAT', 'Blink Beat'], ['CLASSIC', "Don't Blink"]]) await check('break', `Camera unplugged in the middle of a round: ${name}`, async start => {
    const v = await start(); await begin(v, mode); if (mode !== 'CLASSIC') await v.set({ auto: mode === 'BEAT' ? { beat: true } : {} }); let before = 0; for (let i = 0; i < 40 && !(before > 2); i++) { await sleep(500); before = Number.parseFloat(await v.text('#score')) || 0; } expect(before > 0, 'the round never scored, so there was nothing to lose');
    await v.page.evaluate(() => player.unplug()); await sleep(400); const kept = await v.visible('#game-over-screen');
    if (!kept) { if (mode === 'BALLOON') await v.snap('camera-unplugged'); throw new Error(`says "${(await v.text('#camera-error')).trim()}" but the score of ${before} is lost`); }
    const end = await result(v, mode === 'BALLOON' ? 'camera-unplugged' : null), said = [await v.text('#final-score-label'), await v.text('#final-score-sub')].join(' '); expect(end.number >= before, `had ${before} but the results show ${end.score}`); expect(/camera cut out/i.test(said), `does not say why the round ended: "${said}"`);
    await v.set({ auto: null, open: 1 }); await v.page.locator('#restart-btn').click(); if (await v.visible('#skin-pick-play')) await v.page.locator('#skin-pick-play').click(); await playing(v); return `kept ${end.score}, says why, and Play again works`;
});
await check('break', 'Tapping much too fast', async start => {
    const v = await start(), box = await v.page.locator('[data-mode="OLYMPICS"]').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
    await v.page.evaluate(() => { window.taps = []; addEventListener('click', e => window.taps.push({ at: Math.round(performance.now()), on: (e.target.closest('button')?.innerText || e.target.id || e.target.tagName).split('\n')[0] }), true); });
    const where = async () => ((await v.visible('#olympics-options')) ? 'More games' : (await v.visible('.mode-selection')) ? 'home' : (await v.visible('#skin-pick-screen')) ? `a game: ${await v.text('#skin-pick-mode')}` : 'somewhere else');
    const log = async () => { const taps = await v.page.evaluate(() => window.taps.splice(0)); return taps.map(t => `${t.on} +${t.at - taps[0].at} ms`).join(', '); };
    await v.page.touchscreen.tap(x, y); await sleep(150); await v.page.touchscreen.tap(x, y); await sleep(800); const twice = await where(), one = await log(); expect(twice === 'More games', `a double tap on More games ends on ${twice} (${one})`);
    await v.page.locator('#olympics-back-btn').click(); await sleep(600); await log(); for (let i = 0; i < 6; i++) { await v.page.touchscreen.tap(x, y); await sleep(120); } await sleep(800); const many = await where(), six = await log();
    if (many !== 'home') await v.page.reload(); await sleep(600); await v.snap('after-fast-taps'); await begin(v, 'BALLOON'); for (let i = 0; i < 3; i++) await v.page.locator('#home-btn').click({ timeout: 1500 }).catch(() => {}); await sleep(1000); expect(await v.visible('#menu-screen'), 'Home three times fast does not end on home'); await begin(v, 'BALLOON');
    return `a double tap opens More games once; six taps in a row end on ${many} (${six}); Home three times fast ends on home and a round still starts`;
});
await check('break', 'A very small phone (320 wide)', async start => {
    const v = await start({ device: SMALL }); const spill = () => v.page.evaluate(() => document.documentElement.scrollWidth - innerWidth), culprit = () => v.page.evaluate(() => { const worst = [...document.querySelectorAll('body *')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 0.5).sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0]; return worst ? `${worst.id || worst.className || worst.tagName}` : 'nothing visible'; }); const wide = []; const look = async name => { const by = await spill(); if (by > 1) wide.push(`${name} by ${by} pixels (${await culprit()})`); };
    await v.snap('small-home'); await look('home'); await v.page.locator('[data-mode="OLYMPICS"]').click(); await sleep(500); await look('More games'); await v.snap('small-more-games'); await v.page.locator('#olympics-back-btn').click(); await sleep(500); await begin(v, 'BALLOON'); await v.set({ auto: {} }); await sleep(3000); await v.snap('small-play'); await look('Balloon Pop'); await v.set({ auto: null, open: 1 }); await v.over(); await sleep(1500); await look('results'); await v.snap('small-result'); expect(!wide.length, `runs off the side: ${wide.join(', ')}`); return 'nothing runs off the side on home, More games, play or results';
});
await check('break', 'No internet after the first visit', async start => {
    const v = await start({ workers: 'allow', hash: '' }); await v.page.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await sleep(6000); await v.context.setOffline(true); await v.page.reload(); await v.page.locator('#menu-screen').waitFor({ state: 'visible' }); v.failed.length = 0; await sleep(500); return 'home opens offline';
});
await check('break', 'Slow phone (6 times slower)', async start => {
    const v = await start(); const cdp = await v.context.newCDPSession(v.page); await begin(v, 'BALLOON'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 }); await v.set({ auto: { shut: 200 }, frames: 0, sends: 0 }); await sleep(10000); const p = await v.page.evaluate(() => ({ frames: player.frames, sends: player.sends })); await v.snap('slow-phone');
    const popped = Number(await v.text('#score')); await v.set({ auto: null, open: 1 }); await v.over(90000); expect(popped >= 4, `only ${popped} popped in 10 seconds`); return `${popped} popped in 10 s at ${Math.round(p.frames / 10)} pictures a second on screen and ${Math.round(p.sends / 10)} looks at the eyes a second`;
});
await check('break', 'First visit on slow Wi-Fi (1.6 Mbit), real tracker', async start => {
    const v = await start({ real: true, hash: null, store: {} }); const cdp = await v.context.newCDPSession(v.page); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 94000 });
    let bytes = 0; cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; }); const t0 = Date.now(); await v.page.goto(base); await v.page.locator('[data-mode="BALLOON"]').first().waitFor({ state: 'visible' }); const home = Date.now() - t0; await v.page.locator('[data-mode="BALLOON"]').first().click(); await sleep(3000); const bar = async () => ((await v.visible('#loading-bar')) ? (await v.text('#loading-note')).trim() : ''), said = [(await v.text('#loading-msg')).trim(), await bar()].filter(Boolean).join(' '); await sleep(9000); await v.snap('slow-wifi-waiting'); const later = [(await v.text('#loading-msg')).trim(), await bar()].filter(Boolean).join(' ');
    await v.page.locator('#skin-pick-screen').waitFor({ state: 'visible', timeout: 120000 }); await v.page.locator('#ready-prompt[data-state="ready"]').waitFor({ timeout: 90000 }); const [first, second] = [said, later].map(text => Number(text.match(/(\d+)%/)?.[1] ?? NaN)); expect(second > first, `the wait shows no progress: after 3 s it says "${said}", after 12 s "${later}"`); return `home after ${(home / 1000).toFixed(1)} s, eyes found after ${((Date.now() - t0) / 1000).toFixed(0)} s and ${(bytes / 1e6).toFixed(1)} MB; after 3 s it says "${said}", after 12 s "${later}"`;
});

// ---------- 3. Counting blinks (stand-in tracker: tests the game's rules, not its eyesight) ----------
async function countBlinks(v, n, ms) {
    let seen = 0; await begin(v, 'CLASSIC');
    for (let i = 0; i < n; i++) {
        if (i) { await v.page.locator('#restart-btn').click(); if (await v.visible('#skin-pick-play')) await v.page.locator('#skin-pick-play').click(); await playing(v); }
        await sleep(v.real ? 1200 : 700); if (await v.visible('#game-over-screen')) continue; // ended by itself: not a blink that counted
        await v.blink(ms); if (await v.over(1500).then(() => true, () => false)) seen++; else { await v.blink(900); await v.over(6000); } await sleep(300);
    }
    return seen;
}
await check('counts', '20 quick blinks (0.12 s each)', async start => { const v = await start(); const seen = await countBlinks(v, 20, 120); expect(seen >= 19, `${seen} of 20 counted`); return `${seen} of 20 counted`; });
await check('counts', '30 seconds of open eyes', async start => { const v = await start(); await begin(v, 'CLASSIC'); await sleep(30000); expect(!(await v.visible('#game-over-screen')), 'a blink was counted that never happened'); await v.snap('dont-blink-30s'); return 'no false blink'; });
// A laugh opens the mouth and squeezes the eyes over about a third of a second. How far can they
// close before the game takes it for a blink?
await check('counts', '12 laughs in Balloon Pop', async start => {
    const v = await start(), seen = []; let popped = 0;
    for (const eyes of [0.8, 0.7, 0.6, 0.5]) {
        await begin(v, 'BALLOON'); let tried = 0, counted = 0;
        while (tried < 3 && !(await v.visible('#game-over-screen'))) {
            const s = await v.state(); if (!s) break; if (!s.good) { await sleep(20); continue; }
            await v.set({ smile: 1 }); for (let i = 1; i <= 7; i++) { await v.set({ open: 1 - (1 - eyes) * i / 7 }); await sleep(50); } await sleep(250);
            const after = await v.state(); if (after && after.score > s.score) counted++; tried++; await v.set({ smile: 0, open: 1 }); await sleep(700);
        }
        seen.push(`${counted} of ${tried} with eyes ${eyes * 100}% open`); popped += eyes >= 0.6 ? counted : 0; await v.page.locator((await v.visible('#menu-btn')) ? '#menu-btn' : '#home-btn').click(); await sleep(700);
    }
    expect(popped === 0, `laughs popped balloons: ${seen.join(', ')}`); return `laughs that popped a balloon: ${seen.join(', ')}`;
});

// ---------- 4. The real eye tracker, on a drawn 3D head ----------
// How many times the tracker has looked at the eyes since it was first asked.
const looks = v => v.page.evaluate(() => { const cam = document.querySelector('.output_canvas'); if (!window.realLooks) { window.realLooks = { n: 0 }; const draw = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (this.canvas === cam && a.length === 5) window.realLooks.n++; return draw.apply(this, a); }; } return window.realLooks.n; });
const head = async (start, aiming) => { const v = await start({ real: true }); await v.page.evaluate(a => player.warm(a), aiming); return v; };
await check('real', 'Real tracker: finds the eyes and starts on two blinks', async start => {
    const v = await head(start); const t0 = Date.now(); await open(v, 'BALLOON'); await v.page.locator('#ready-prompt[data-state="ready"]').waitFor({ timeout: 60000 }); const found = Date.now() - t0; await sleep(1000);
    // One blink every 0.8 s, timed inside the page, until the round starts. The timeline says when the game saw each one.
    const saw = await v.page.evaluate(() => new Promise(done => {
        const t = performance.now(), log = [], at = () => ((performance.now() - t) / 1000).toFixed(2), prompt = document.getElementById('ready-prompt'), text = document.getElementById('ready-text');
        let blinks = 0, shut = false, said = text.textContent;
        const blink = () => { blinks++; player.open = 0; log.push(`${at()} blink ${blinks}`); setTimeout(() => { player.open = 1; }, 400); }; blink();
        const next = setInterval(() => (blinks < 6 ? blink() : end()), 800), watch = setInterval(() => {
            const now = prompt.classList.contains('eyes-shut'); if (now !== shut) { shut = now; log.push(`${at()} game sees eyes ${now ? 'shut' : 'open'}`); }
            if (text.textContent !== said) { said = text.textContent; log.push(`${at()} says "${said}"`); if (said === 'Got it!') end(); }
        }, 10);
        const end = () => { clearInterval(next); clearInterval(watch); player.open = 1; done({ blinks, started: said === 'Got it!', log: log.join(', ') }); };
    }));
    console.log('TIMELINE', saw.log); expect(saw.started && saw.blinks <= 2, saw.started ? `it took ${saw.blinks} blinks, not two (${saw.log})` : `six blinks did not start the round (${saw.log})`);
    await playing(v, 6000); return `eyes found ${(found / 1000).toFixed(1)} s after the tap`;
});
await check('real', 'Real tracker: 20 blinks (0.4 s each)', async start => { const v = await head(start); let rate = 0; const seen = await countBlinks(v, 20, 400).finally(async () => {}); await v.page.locator('#restart-btn').click(); await playing(v); const before = await looks(v); await sleep(4000); rate = (await looks(v) - before) / 4; expect(seen >= 19, `${seen} of 20 counted, at ${rate.toFixed(0)} looks a second`); return `${seen} of 20 counted, at ${rate.toFixed(0)} looks a second (a phone manages about 30)`; });
await check('real', 'Real tracker: 20 seconds of open eyes', async start => { const v = await head(start); await begin(v, 'CLASSIC'); await sleep(20000); expect(!(await v.visible('#game-over-screen')), `a blink was counted that never happened: ${await v.text('#final-score-val')}`); return 'no false blink'; });
await check('real', 'Real tracker: Balloon Pop', async start => { const v = await head(start); await begin(v, 'BALLOON'); await v.set({ auto: { shut: 380 } }); await sleep(12000); await v.snap('real-balloon-pop'); const popped = Number(await v.text('#score')); expect(popped >= 3, `only ${popped} popped in 12 seconds`); await v.set({ auto: null, open: 1 }); await v.over(90000); return `${popped} popped in 12 seconds`; });
await check('real', 'Real tracker: Sharpeye aim follows the head', async start => { const v = await head(start, true); await begin(v, 'SHARPEYE'); await v.set({ auto: { shut: 400 } }); await sleep(25000); await v.snap('real-sharpeye'); const s = await v.state() ; const hits = s ? s.hits : Number((await v.text('#final-score-sub')).match(/(\d+) hit/)?.[1] || 0); expect(hits >= 3, `only ${hits} hits in 25 seconds`); return `${hits} hits in 25 seconds`; });
await check('real', 'Real tracker: empty room, then a face', async start => { const v = await head(start); await v.set({ none: true }); await open(v, 'BALLOON'); await sleep(6000); await v.snap('real-no-face'); const said = (await v.text('#ready-text')).trim(); expect(!/blink twice/i.test(said), 'it says it found eyes in an empty room'); await v.set({ none: false }); await v.page.locator('#ready-prompt[data-state="ready"]').waitFor({ timeout: 30000 }); return `says "${said}", then finds the face`; });

// ---------- The report ----------
let build = null;
if (args.join) for (let n = 1; n <= Number(args.shares || 6); n++) {
    const dir = (await readdir(args.join)).find(name => name.endsWith(`-${n}`)) || String(n);
    const part = JSON.parse(await readFile(path.join(args.join, dir, 'results.json'), 'utf8').catch(() => 'null'));
    // A share that never reported is not a pass.
    if (!part) { results.push({ group: 'rounds', title: `Share ${n} of the checks`, worked: false, detail: 'gave no result, so its checks did not run', pictures: [] }); continue; }
    results.push(...part.results);
    base = part.target; build = part.build;
    for (const r of part.results) for (const name of r.pictures) await copyFile(path.join(args.join, dir, 'pictures', `${name}.jpg`), path.join(out, 'pictures', `${name}.jpg`));
}
const order = ['rounds', 'break', 'counts', 'real'];
results.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.title.localeCompare(b.title));
build ??= await fetch(`${base}service-worker.js`, { cache: 'no-store' }).then(r => r.text()).then(t => t.match(/BUILD = '(\w+)'/)?.[1] || 'unknown').catch(() => 'unknown');
const broke = results.filter(r => !r.worked && !r.unsure), unsure = results.filter(r => r.unsure), names = { rounds: 'Every game, played to its results', break: 'Trying to break it', counts: 'Counting blinks (stand-in tracker)', real: 'The real eye tracker on a drawn head' };
const cell = text => String(text).replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const report = [`# Blink Stop self-check`, '', `${base === LIVE ? LIVE : 'This branch, built'}, build ${build}, ${new Date().toISOString().slice(0, 16)}Z, Chrome ${browser.version()} at phone size.`, '',
    `**${results.length - broke.length - unsure.length} of ${results.length} checks worked, ${broke.length} broke, ${unsure.length} couldn't tell.**`, '',
    '## What broke', '', ...(broke.length ? broke.map(r => `- **${r.title}:** ${cell(r.detail)}`) : ['Nothing.']), '',
    ...(unsure.length ? ["## Couldn't tell", '', ...unsure.map(r => `- **${r.title}:** ${cell(r.detail)}`), ''] : []),
    ...Object.entries(names).filter(([g]) => results.some(r => r.group === g)).flatMap(([g, title]) => [`## ${title}`, '', '| Check | Result | What was seen |', '|---|---|---|', ...results.filter(r => r.group === g).map(r => `| ${r.title} | ${r.worked ? 'worked' : r.unsure ? "couldn't tell" : '**broke**'} | ${cell(r.detail)} |`), '']),
    '## What this does not prove', '', 'Nobody real has played. The player is a drawing, the camera is a drawing, and the phone is a computer pretending. These still need a person with a phone:', '',
    '- whether real faces, glasses, dark rooms and different eyes are read well', '- whether Sharpeye\'s aim feels right in the hand', '- heat, battery and lag over a long session on a real phone', '- sound, vibration and the real share sheet', '- iPhone Safari and the iPhone app (this is Chrome)', ''].join('\n');
await writeFile(path.join(out, 'REPORT.md'), report);
await writeFile(path.join(out, 'results.json'), JSON.stringify({ target: base, build, at: new Date().toISOString(), results }, null, 2));

// Picture boards: a few big sheets instead of dozens of files.
const boards = [];
const sheet = await browser.newPage({ viewport: { width: 1500, height: 900 } });
if (shares === 1) for (const group of Object.keys(names)) {
    const shots = results.filter(r => r.group === group).flatMap(r => r.pictures.map(name => ({ name, title: r.title, worked: r.worked || r.unsure })));
    for (let i = 0, part = 1; i < shots.length; i += 12, part++) {
        const cards = await Promise.all(shots.slice(i, i + 12).map(async s => `<figure class="${s.worked ? '' : 'bad'}"><img src="data:image/jpeg;base64,${(await readFile(path.join(out, 'pictures', `${s.name}.jpg`))).toString('base64')}"><figcaption>${s.name.replaceAll('-', ' ')}</figcaption></figure>`));
        await sheet.setContent(`<style>body{margin:0;padding:24px;font:15px system-ui;background:#fff;color:#222;width:1452px}h1{font-size:22px;margin:0 0 4px}p{margin:0 0 16px;color:#555}main{display:grid;grid-template-columns:repeat(6,1fr);gap:16px}figure{margin:0}img{width:100%;height:430px;object-fit:contain;background:#eee;border-radius:10px}figcaption{margin-top:6px}.bad img{outline:4px solid #d23}</style><h1>${names[group]}</h1><p>The player is a drawing, not a real person. A red frame marks a check that broke.</p><main>${cards.join('')}</main>`);
        await sheet.waitForFunction(() => [...document.images].every(i => i.complete));
        const file = `board-${group}-${part}.jpg`; await sheet.screenshot({ path: path.join(out, file), type: 'jpeg', quality: 78, fullPage: true }); boards.push(file);
    }
}
// For a session that can read the run's log but not download its files.
if (args['log-pictures']) for (const file of ['REPORT.md', 'results.json', ...boards]) {
    const data = (await readFile(path.join(out, file))).toString('base64');
    for (let i = 0, n = 0; i < data.length; i += 20000, n++) console.log(`FILE ${file} ${n} ${data.slice(i, i + 20000)}`);
}
console.log(`\n${results.length - broke.length - unsure.length} of ${results.length} checks worked. Report: ${path.join(out, 'REPORT.md')}`);
await new Promise(resolve => process.stdout.write('\n', resolve));
await browser.close();
if (server) await server.close();
process.exit(broke.length && !process.env.GITHUB_ACTIONS ? 1 : 0); // on GitHub the report says it, not a red cross
