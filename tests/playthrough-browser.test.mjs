import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { serveBuiltWeb } from './helpers/web-server.mjs';

// Plays every game a player can reach from the home screen, in every skin, on a phone-sized
// screen, through the real camera loop, blink detector and game code. Only the face tracker
// is replaced: it reports synthetic eyes whose openness the test controls (1 = open,
// small = a blink, in between = a squint or laugh). Screenshots go to LAYOUT_SCREENSHOTS/play.
// This does not prove accuracy on a real face; it proves the games play through without
// errors, stuck screens or missed and doubled blinks on a steady camera.
const shots = process.env.LAYOUT_SCREENSHOTS ? path.join(process.env.LAYOUT_SCREENSHOTS, 'play') : null;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('every game plays through in every skin on a phone screen', { timeout: 900000 }, async () => {
    const server = await serveBuiltWeb();
    if (shots) await mkdir(shots, { recursive: true });
    let browser;
    const failures = [], notes = [], errors = [], consoleErrors = [];
    try {
        browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: true });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
        page.on('dialog', dialog => dialog.accept());
        await page.addInitScript(() => {
            const dateNow = Date.now.bind(Date);
            window.testTimeOffset = 0;
            window.testEye = 1;      // face 1 openness
            window.testEye2 = 1;     // face 2 openness (Stare-down)
            window.testFaces = 1;    // 0 = nobody in view
            window.testSends = 0;
            Date.now = () => dateNow() + window.testTimeOffset;
        });
        await page.route('**/vendor/face_mesh/face_mesh.js', route => route.fulfill({ contentType: 'text/javascript', body: `
            window.FaceMesh = class {
                setOptions() {} onResults(fn) { this.result = fn; } close() {}
                async send({ image }) {
                    window.testSends++;
                    const face = (dx, open, yaw = window.testYaw, pitch = window.testPitch) => {
                        const points = Array.from({ length: 468 }, () => ({ x: .35 + dx, y: .4, z: 0 }));
                        // Face outline so the skins draw their hats: forehead, chin, sides.
                        points[10] = { x: .35 + dx, y: .14, z: 0 }; points[152] = { x: .35 + dx, y: .66, z: 0 };
                        points[234] = { x: .18 + dx, y: .38, z: 0 }; points[454] = { x: .52 + dx, y: .38, z: 0 };
                        // Sides and nose, for aiming: testYaw and testPitch turn the head, in degrees.
                        [93, 127].forEach(i => { points[i] = points[234]; }); [323, 356].forEach(i => { points[i] = points[454]; });
                        [1, 4, 5, 45, 275].forEach(i => { points[i] = { x: .35 + dx + (yaw || 0) * .0058, y: .42 + (pitch || 0) * .005, z: 0 }; });
                        [[33,160,158,133,153,144], [362,385,387,263,373,380]].forEach((eye, side) => {
                            const x0 = side ? .37 : .23;
                            const coords = [[0,.3],[.02,.285],[.08,.285],[.1,.3],[.08,.315],[.02,.315]];
                            eye.forEach((index, i) => { points[index] = { x: x0 + coords[i][0] + dx, y: .3 + (coords[i][1] - .3) * open, z: 0 }; });
                        });
                        return points;
                    };
                    const faces = window.testFaces === 0 ? [] : window.testFaces === 2 ? [face(-.17, window.testEye), face(.3, window.testEye2, window.testYaw2 ?? window.testYaw, window.testPitch2 ?? window.testPitch)] : [face(0, window.testEye)];
                    this.result({ image, multiFaceLandmarks: faces });
                }
            };` }));

        const set = values => page.evaluate(v => Object.assign(window, v), values);
        const shot = async name => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
        const visible = selector => page.locator(selector).isVisible();
        const state = () => page.evaluate(() => ({
            screens: [...document.querySelectorAll('.screen')].filter(s => !s.classList.contains('hidden')).map(s => s.id),
            hud: document.querySelector('#hud-label')?.innerText, score: document.querySelector('#score')?.innerText,
            status: document.querySelector('#calibration-status')?.innerText, eyeLight: document.querySelector('#eye-light')?.innerText,
            face: document.querySelector('#face-status-text')?.innerText, final: document.querySelector('#final-score-val')?.innerText,
            sends: window.testSends, body: document.body.className,
        }));
        async function blink(ms = 160, key = 'testEye') {
            await set({ [key]: 0.12 });
            await sleep(ms);
            await set({ [key]: 1 });
            await sleep(120);
        }
        // PLAY_ONLY=safe runs just the steps whose name matches; each of them starts from home.
        const only = process.env.PLAY_ONLY && new RegExp(process.env.PLAY_ONLY);
        async function step(name, fn) {
            if (only && !only.test(name)) return;
            const before = errors.length;
            try {
                await fn();
                if (errors.length > before) throw new Error(`page errors: ${errors.slice(before).join(' | ')}`);
                console.log(`PLAY ok: ${name}`);
            } catch (error) {
                failures.push(`${name}: ${error.message.split('\n')[0]} ${JSON.stringify(await state().catch(() => ({})))}`);
                console.log(`PLAY FAIL: ${name}: ${error.message}`);
                await shot(`FAIL-${name}`).catch(() => {});
                await set({ testEye: 1, testEye2: 1, testFaces: 1, testTimeOffset: 0 }).catch(() => {});
                await page.goto(server.url).catch(() => {});
                await sleep(500);
            }
        }
        async function home() {
            await set({ testEye: 1, testEye2: 1, testFaces: 1 });
            if (await visible('#menu-btn')) await page.locator('#menu-btn').click();
            else if (!(await visible('#menu-screen'))) await page.goto(server.url);
            await page.locator('#menu-screen').waitFor({ state: 'visible' });
            await sleep(500); // menu tap guard
        }
        // Pick your look, then calibrate. The very first round also asks for one blink.
        async function pickAndCalibrate(skin, name) {
            await page.locator('#skin-pick-screen').waitFor({ state: 'visible' });
            // Every look is played, in season or not.
            await page.locator(`#skin-pick-screen [data-skin="${skin}"]`).evaluate(b => b.classList.remove('hidden'));
            await page.locator(`#skin-pick-screen [data-skin="${skin}"]`).click();
            await sleep(300);
            await shot(`${name}-1-pick-${skin.toLowerCase()}`);
            await page.locator('#skin-pick-play').click();
            await calibrate(name);
        }
        async function calibrate(name) {
            await page.waitForFunction(() => {
                const s = document.querySelector('#calibration-status')?.innerText || '';
                const playing = !document.querySelector('#game-hud').classList.contains('hidden') || !document.querySelector('#endurance-screen')?.classList.contains('hidden');
                return /blink once/i.test(s) || playing;
            }, null, { timeout: 15000 });
            if (/blink once/i.test(await page.locator('#calibration-status').innerText())) {
                await shot(`${name}-2-blink-check`);
                await sleep(400);
                await blink(200);
                await page.waitForFunction(() => document.querySelector('#calibration-status').innerText.match(/got it/i), null, { timeout: 4000 });
                await shot(`${name}-3-blink-seen`);
            }
            await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 8000 });
        }
        async function gameOver(timeout = 12000) {
            await page.locator('#game-over-screen').waitFor({ state: 'visible', timeout });
            return page.locator('#final-score-val').innerText();
        }

        await page.goto(server.url);
        await page.locator('#menu-screen').waitFor({ state: 'visible' });
        await shot('00-home');

        await step('dont-blink-thanksgiving', async () => {
            await page.locator('[data-mode="CLASSIC"]').click();
            await pickAndCalibrate('THANKSGIVING', 'dont-blink');
            await sleep(1500);
            assert.equal(await visible('#game-over-screen'), false, 'round ended with eyes open');
            await shot('dont-blink-4-playing');
            await blink();
            const score = await gameOver(5000);
            await shot('dont-blink-5-result');
            assert.match(score, /\d+\.\d+s/);
            notes.push(`Don't Blink ended on a blink at ${score}`);
        });

        // A laugh narrows the eyes without closing them. Find which squints end a round.
        await step('dont-blink-squints', async () => {
            for (const open of [0.85, 0.75, 0.65, 0.55]) {
                await page.locator('#restart-btn').click();
                await calibrate('squint');
                await sleep(800);
                await set({ testEye: open });
                await sleep(1500);
                const ended = await visible('#game-over-screen');
                await set({ testEye: 1 });
                notes.push(`Eyes at ${Math.round(open * 100)}% open for 1.5 s: ${ended ? 'counted as a blink' : 'kept playing'}`);
                if (!ended) { await sleep(300); await blink(); await gameOver(5000); }
            }
        });

        await step('come-back-pause', async () => {
            await page.locator('#restart-btn').click();
            await calibrate('come-back');
            await sleep(800);
            await set({ testFaces: 0 });
            await page.locator('#come-back').waitFor({ state: 'visible', timeout: 4000 });
            await shot('come-back-1-away');
            await set({ testFaces: 1 });
            await page.locator('#come-back').waitFor({ state: 'hidden', timeout: 4000 });
            assert.equal(await visible('#game-over-screen'), false, 'round ended after coming back');
            await blink();
            await gameOver(5000);
        });

        // Precision is in More Games.
        async function openPrecision() {
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(500);
            await page.locator('[data-mode="PRECISION"]').click();
        }
        await step('precision-5s-christmas', async () => {
            await home();
            await openPrecision();
            await sleep(500);
            await shot('precision-0-options');
            await page.locator('.option-btn[data-time="5"]').click();
            await pickAndCalibrate('CHRISTMAS', 'precision');
            await sleep(1000);
            await shot('precision-4-playing');
            await set({ testTimeOffset: 4000 });
            await sleep(100);
            await blink();
            const score = await gameOver(5000);
            await shot('precision-5-result');
            notes.push(`Precision 5 s blink at about 5 s scored ${score}`);
            await set({ testTimeOffset: 0 });
        });

        await step('gas-pump-party', async () => {
            await home();
            await openPrecision();
            await sleep(500);
            // Back goes one step, to More Games, and in again.
            await page.locator('#precision-back-btn').click();
            await page.locator('#olympics-options').waitFor({ state: 'visible' });
            await page.locator('[data-mode="PRECISION"]').click();
            await sleep(500);
            await page.locator('#pump-start-btn').click();
            await pickAndCalibrate('PARTY', 'pump');
            await sleep(2500);
            await shot('pump-4-playing');
            await blink();
            const score = await gameOver(5000);
            await shot('pump-5-result');
            notes.push(`Gas Pump stopped at ${score}`);
        });

        await step('balloon-pop-party', async () => {
            await home();
            await page.locator('[data-mode="BALLOON"]').click();
            await pickAndCalibrate('PARTY', 'balloon');
            let shotTaken = false;
            const until = Date.now() + 14000;
            while (Date.now() < until && !(await visible('#game-over-screen'))) {
                await blink(140);
                await sleep(400);
                if (!shotTaken) { await shot('balloon-4-playing'); shotTaken = true; }
            }
            const popped = Number(await page.locator('#score').innerText().catch(() => '0')) || 0;
            await shot('balloon-5-mid');
            // Stop blinking: balloons get away until the lives run out.
            const score = await gameOver(60000);
            await shot('balloon-6-result');
            notes.push(`Balloon Pop: ${popped} popped while blinking about twice a second; final ${score}`);
            assert.ok(popped > 0, 'no balloon popped');
        });

        await step('family-scoreboard', async () => {
            // Save the Balloon Pop score from the results with a name, then find it on the menu's scoreboard.
            await page.locator('#game-over-screen').waitFor({ state: 'visible' });
            await page.locator('#top-scores > summary').click();
            await page.locator('#player-name-input').fill('Tester');
            await page.locator('#save-score-btn').click();
            assert.match(await page.locator('#leaderboard-list').innerText(), /TESTER/);
            await home();
            // Pass the Phone is the second game, right under Balloon Pop and its Daily strip.
            const order = await page.evaluate(() => [...document.querySelectorAll('.mode-selection button')].map(b => b.dataset.mode || b.id).filter(id => id !== 'MIDNIGHT')); // the New Year card sits on top for a week
            assert.deepEqual(order.slice(0, 3), ['BALLOON', 'DAILY_POP', 'PARTY'], `menu order ${order.join(',')}`);
            await page.locator('#scoreboard-btn').click();
            await page.locator('#scoreboard-options').waitFor({ state: 'visible' });
            const board = await page.locator('#scoreboard-list').innerText();
            assert.match(board, /Balloon Pop[\s\S]*TESTER/);
            assert.equal(await page.locator('#scoreboard-play-btn').isVisible(), false);
            await shot('scoreboard-1-menu');
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            assert.ok(overflow <= 1, `scoreboard overflows sideways by ${overflow}px`);
            // The page-wide dialog handler accepts the "Clear every score?" confirm.
            await page.locator('#scoreboard-clear-btn').click();
            await page.waitForFunction(() => /No scores yet/.test(document.querySelector('#scoreboard-list').innerText));
            // An empty board offers a game to play instead of a dead end.
            assert.equal(await page.locator('#scoreboard-play-btn').isVisible(), true);
            await shot('scoreboard-2-empty');
            notes.push('Family scoreboard: saved a Balloon Pop score, saw it from the menu, cleared it');
            await page.locator('#scoreboard-back-btn').click();
            await page.locator('.mode-selection').waitFor({ state: 'visible' });
        });

        await step('balloon-pop-on-a-computer', async () => {
            await page.setViewportSize({ width: 1440, height: 900 });
            try {
                await home();
                await shot('desktop-0-home');
                assert.equal(await page.locator('.desk-panel img').evaluate(img => img.naturalWidth > 0 && img.getBoundingClientRect().right <= innerWidth), true, 'QR panel');
                await page.locator('[data-mode="BALLOON"]').click();
                await pickAndCalibrate('NEWYEAR', 'desktop');
                await sleep(1500);
                await shot('desktop-4-playing');
                const box = await page.evaluate(() => ({ home: document.querySelector('#home-btn').getBoundingClientRect().top,
                    score: document.querySelector('#score').getBoundingClientRect().top, scrolled: document.querySelector('.video-wrapper').scrollTop + scrollY }));
                assert.ok(box.home >= 0 && box.score >= 0 && box.scrolled === 0, `Home or the score is off the top: ${JSON.stringify(box)}`);
                await set({ testFaces: 0 });
                await gameOver(20000);
                await set({ testFaces: 1 });
                await shot('desktop-5-result');
            } finally { await page.setViewportSize({ width: 390, height: 844 }); }
        });

        await step('flash-classic', async () => {
            await home();
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(500);
            await shot('more-games');
            await page.locator('[data-mode="FLASH"]').click();
            await pickAndCalibrate('CLASSIC', 'flash');
            for (let i = 0; i < 3; i++) {
                await page.locator('#quick-stage.go').waitFor({ timeout: 8000 });
                if (i === 0) await shot('flash-4-green');
                await sleep(250);
                await blink();
                if (i < 2) await page.locator('#quick-stage.go').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {});
            }
            const score = await gameOver(8000);
            await shot('flash-5-result');
            notes.push(`Flash best ${score}`);
            assert.match(score, /\d+\s*ms/i);
        });

        await step('blink-beat-thanksgiving', async () => {
            await home();
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(500);
            await page.locator('[data-mode="BEAT"]').click();
            await pickAndCalibrate('THANKSGIVING', 'beat');
            await sleep(2500);
            await shot('beat-4-playing');
            const score = await gameOver(60000);
            await shot('beat-5-result');
            notes.push(`Blink Beat with no blinks ended at ${score}`);
        });

        await step('jokes-christmas', async () => {
            await home();
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(500);
            await page.locator('[data-mode="DISTRACT"]').click();
            await pickAndCalibrate('CHRISTMAS', 'jokes');
            await set({ testTimeOffset: 6000 });
            await page.locator('#joke-card').waitFor({ state: 'visible', timeout: 10000 });
            await shot('jokes-4-joke');
            await set({ testEye: 0.8 });
            await sleep(1500);
            notes.push(`Jokes, a smile (80% open): ${(await visible('#game-over-screen')) ? 'ended the round' : 'kept playing'}`);
            await set({ testEye: 1 });
            if (!(await visible('#game-over-screen'))) { await sleep(300); await blink(); }
            await gameOver(5000);
            await shot('jokes-5-result');
            assert.equal(await visible('#joke-card'), false, 'joke left on the results screen');
            await set({ testTimeOffset: 0 });
        });

        await step('stare-down-party', async () => {
            await home();
            await set({ testFaces: 2 });
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(500);
            await page.locator('[data-mode="VERSUS"]').click();
            await pickAndCalibrate('PARTY', 'stare');
            await sleep(1500);
            await shot('stare-4-playing');
            await blink(200, 'testEye2');
            await gameOver(6000);
            await shot('stare-5-result');
            notes.push(`Stare-Down: ${(await page.locator('#final-score-val').innerText())} / ${(await page.locator('#final-score-label').innerText().catch(() => ''))}`);
            await set({ testFaces: 1 });
        });

        await step('pass-the-phone', async () => {
            await home();
            await page.locator('[data-mode="PARTY"]').click();
            await sleep(500);
            await page.locator('input[name="party-game"][value="CLASSIC"]').check();
            await page.locator('#party-names').fill('Ana\nBen');
            await shot('party-0-setup');
            await page.locator('#party-start-btn').click();
            for (const [i, who] of ['Ana', 'Ben'].entries()) {
                await page.locator('#party-screen').waitFor({ state: 'visible' });
                if (i === 0) await shot('party-1-turn');
                await page.locator('#party-go-btn').click();
                await calibrate(`party-${who}`);
                await sleep(800 + i * 1200);
                await blink();
                await gameOver(5000);
                if (i === 0) await shot('party-2-turn-result');
                await page.locator('#party-next-btn').click();
            }
            await page.locator('#party-screen').waitFor({ state: 'visible' });
            await shot('party-3-final');
            const skip = page.locator('#party-skip-btn');
            if (await skip.isVisible()) await skip.click();
            await sleep(800);
            await shot('party-4-champion');
            notes.push(`Pass the Phone: ${(await page.locator('#party-title').innerText())} ${(await page.locator('#party-message').innerText())}`);
            await page.locator('#party-end-btn').click();
        });

        // ---------- Sharpeye and Blink Slice ----------
        // Plays from the tracked face alone: the head turns toward a target and the eyes blink.
        async function openMore(mode, skin, onPick = async () => assert.equal(await visible('#sharp-looks'), false)) {
            await page.goto(`${server.url}#debug`);
            await page.reload();
            await sleep(500);
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(600);
            await page.locator(`[data-mode="${mode}"]`).click();
            await page.locator('#skin-pick-screen').waitFor({ state: 'visible' });
            await onPick();
            await pickAndCalibrate(skin, mode.toLowerCase());
        }
        for (const look of ['carnival', 'laser']) await step(`sharpeye-${look}`, async () => {
            await openMore('SHARPEYE', 'PARTY', async () => {
                // The first time it is the carnival; the laser is one tap away and then remembered.
                assert.equal(await page.locator('.look-btn[aria-checked="true"]').innerText().then(t => /carnival/i.test(t)), true);
                if (look === 'laser') { await page.locator('.look-btn[data-look="LASER"]').click(); assert.equal(await page.locator('.look-btn[data-look="LASER"]').getAttribute('aria-checked'), 'true'); assert.equal(await page.evaluate(() => localStorage.getItem('blink_sharp_look')), 'LASER'); }
                await shot(`sharpeye-${look}-0-pick`);
            });
            await set({ testYaw: 0, testPitch: 0 });
            assert.match(await page.locator('#target-display').innerText(), /(60|59|58)s/);
            let yaw = 0, pitch = 0, best = 0, pictured = false;
            for (const end = Date.now() + 30000; Date.now() < end && best < 12;) {
                const now = await page.evaluate(() => window.blinkGameState?.());
                if (!now) break;
                best = now.score;
                const target = now.targets?.sort((a, b) => b.age - a.age)[0];
                if (target && now.aim) {
                    yaw = Math.max(-15, Math.min(15, yaw + (now.aim.x - target.x) * 9)); pitch = Math.max(-13, Math.min(13, pitch + (target.y - now.aim.y) * 9));
                    await set({ testYaw: yaw, testPitch: pitch });
                    if (now.on && target.age > 300) { if (!pictured && best > 3) { pictured = true; await shot(`sharpeye-${look}-1-play`); } await blink(170); }
                }
                await sleep(60);
            }
            assert.ok(best >= 12, `aiming by head and firing by blink scored only ${best}`);
            await set({ testYaw: 0, testPitch: 0 });
            await gameOver(70000); // the minute runs out by itself
            await sleep(900);
            await shot(`sharpeye-${look}-2-result`);
            assert.match(await page.locator('#final-score-sub').innerText(), /hits? · \d+ dead center/);
            assert.match(await page.locator('#dare-friend-btn').innerText(), /Race a friend/);
            notes.push(`Sharpeye (${look}): ${await page.locator('#final-score-val').innerText()} points`);
        });
        await step('blink-slice', async () => {
            await openMore('NINJA', 'CLASSIC');
            let best = 0; const seen = new Set();
            for (const end = Date.now() + 60000; Date.now() < end && best < 14;) {
                const now = await page.evaluate(() => window.blinkGameState?.());
                if (!now) break;
                best = now.score;
                if (now.signal === 'BOMB' && !seen.has('BOMB')) { seen.add('BOMB'); await shot('ninja-1-bomb'); }
                if (now.signal === 'GO' && now.up === now.fruit) { if (now.up > 1 && !seen.has('MANY')) { seen.add('MANY'); await shot('ninja-2-many'); } await blink(170); }
                await sleep(15);
            }
            assert.ok(best >= 14 && seen.has('BOMB'), `slicing by blinks scored ${best}`);
            await gameOver(90000); // no more blinks: the fruit falls and the lives run out
            await sleep(900);
            await shot('ninja-3-result');
            assert.match(await page.locator('#final-score-sub').innerText(), /fruit sliced/);
            notes.push(`Blink Slice: ${await page.locator('#final-score-val').innerText()} points`);
        });

        // ---------- Safecracker and Two Heads ----------
        const game = () => page.evaluate(() => window.blinkGameState?.());
        // Cracks safes by blinking when the needle is on the notch, until `until` says stop.
        async function crackSafes(until, seconds, pictures = {}) {
            const pictured = new Set(); let now = null, last = null;
            for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
                now = await game();
                if (!now || until(now)) break;
                last = now;
                if (now.phase === 'OPEN' && pictures.open && !pictured.has('open')) { pictured.add('open'); await sleep(350); await shot(pictures.open); }
                if (now.phase === 'PLAY' && now.clicks === 1 && pictures.play && !pictured.has('play')) { pictured.add('play'); await shot(pictures.play); }
                if (now.good) { await blink(150); await sleep(120); }
                await sleep(12);
            }
            return now || last;
        }
        await step('safecracker', async () => {
            await openMore('SAFE', 'VALENTINE', async () => {
                assert.equal(await page.locator('#safe-name').innerText(), 'Safe 1 · Piggy bank');
                assert.equal(await page.locator('#safe-back').isDisabled() && await page.locator('#safe-on').isDisabled(), true, 'nothing else to pick yet');
            });
            assert.equal(await page.locator('#hud-label').innerText().then(t => t.toLowerCase()), 'safe');
            const at = await crackSafes(now => now.number >= 3, 60, { play: 'safe-1-play', open: 'safe-2-open' });
            assert.equal(at?.number, 3, `blinking on green got to ${JSON.stringify(at)}`);
            await gameOver(40000); // no more blinks: three misses and the alarm goes
            await sleep(900);
            await shot('safe-3-result');
            assert.equal(await page.locator('#final-score-val').innerText(), '2');
            assert.match(await page.locator('#final-score-sub').innerText(), /2 safes opened this time · safe 3/i);
            assert.match(await page.locator('#restart-btn').innerText(), /Try safe 3 again/);
            assert.match(await page.evaluate(() => localStorage.getItem('blink_safe')), /^"[1-3]{2}"$/);
            await page.evaluate(() => { window.dared = null; navigator.share = async data => { window.dared = data; }; });
            assert.match(await page.locator('#dare-friend-btn').innerText(), /Dare a friend/);
            await page.locator('#dare-friend-btn').click();
            notes.push(`Safecracker dare: ${JSON.stringify(await page.evaluate(() => window.dared.text))} ${await page.evaluate(() => window.dared.url)}`);
            // Play again carries on with the safe that beat you.
            await page.locator('#restart-btn').click();
            await page.locator('#game-hud').waitFor({ state: 'visible' });
            await page.waitForFunction(() => window.blinkGameState?.()?.number === 3);
            await home();
            await page.locator('[data-mode="OLYMPICS"]').click();
            await sleep(500);
            assert.match(await page.locator('#safe-tile').innerText(), /^Safe 3 is next · [2-6] of 180 ★$/);
            await shot('safe-4-more-games');
            // Later safes: fog, moving notches, red traps.
            for (const [stars, number] of [[25, 26], [45, 46], [57, 58]]) {
                await page.evaluate(n => localStorage.setItem('blink_safe', JSON.stringify('2'.repeat(n))), stars);
                await openMore('SAFE', 'CLASSIC', async () => {
                    assert.match(await page.locator('#safe-name').innerText(), new RegExp(`^Safe ${number} `));
                    await page.locator('#safe-back').click();
                    assert.match(await page.locator('#safe-name').innerText(), new RegExp(`^Safe ${stars} `));
                    assert.equal(await page.locator('#safe-stars').innerText(), '★★☆');
                    await page.locator('#safe-on').click();
                    if (number === 26) await shot('safe-5-pick');
                });
                await page.waitForFunction(() => window.blinkGameState?.()?.phase === 'PLAY');
                await sleep(900);
                await shot(`safe-6-number-${number}`);
            }
        });
        await step('safecracker-from-a-link', async () => {
            // A friend cracked safe 2: you start on it, and Play again goes on from the safe that beat you.
            await page.goto('about:blank');
            await page.goto(`${server.url}?friend#debug`);
            await page.evaluate(() => localStorage.removeItem('blink_safe'));
            await page.goto('about:blank');
            await page.goto(`${server.url}#challenge=BS1-K-0-2000&skin=valentine&debug`);
            await page.locator('#challenge-banner').waitFor({ state: 'visible' });
            assert.match(await page.locator('#challenge-banner').innerText(), /Crack safe 2/);
            await shot('safe-7-banner');
            await page.locator('#challenge-banner-play').click();
            await calibrate('safe-link');
            assert.equal(await page.locator('#score').innerText(), '2');
            for (const end = Date.now() + 45000; Date.now() < end && (await page.locator('#score').innerText().catch(() => '3')) === '2';) { if (await page.evaluate(() => window.blinkGameState?.()?.good)) await blink(150); await sleep(12); }
            await gameOver(40000);
            await sleep(900);
            const label = await page.locator('#restart-btn').innerText(), beat = await page.evaluate(() => document.querySelector('#challenge-outcome').textContent);
            notes.push(`Safecracker link: ${label}; ${beat}`);
            const next = label.match(/Try safe (\d+) again/)?.[1];
            assert.equal(next, '3', label);
            await page.locator('#restart-btn').click();
            await page.locator('#game-hud').waitFor({ state: 'visible' });
            assert.equal(await page.locator('#score').innerText(), next);
        });
        for (const look of ['HEARTS', 'LASER']) await step(`two-heads-${look.toLowerCase()}`, async () => {
            await set({ testFaces: 2 });
            await page.evaluate(() => { window.testFaces = 2; });
            await openMore('DUO', 'VALENTINE', async () => {
                await set({ testFaces: 2 });
                assert.equal(await page.locator('.look-btn:visible').count(), 3);
                await page.locator(`.look-btn[data-look="${look}"]`).click();
                assert.equal(await page.evaluate(() => localStorage.getItem('blink_duo_look')), look);
                await shot(`duo-${look.toLowerCase()}-0-pick`);
            });
            // The camera's picture is a mirror: face 2 is the player on the left of the screen.
            const turn = { LEFT: [0, 0], RIGHT: [0, 0] }, keys = { LEFT: ['testYaw2', 'testPitch2', 'testEye2'], RIGHT: ['testYaw', 'testPitch', 'testEye'] };
            let best = 0, atSwap = null, pictured = 0, blinks = 0, last = null;
            for (const end = Date.now() + 75000; Date.now() < end;) {
                const now = await game();
                if (!now) break;
                last = now;
                if (now.swapping) { if (atSwap === null) { atSwap = now.score; await sleep(700); await shot(`duo-${look.toLowerCase()}-2-swap`); } turn.LEFT = [0, 0]; turn.RIGHT = [0, 0]; await set({ testYaw: 0, testPitch: 0, testYaw2: 0, testPitch2: 0 }); await sleep(60); continue; }
                if (atSwap !== null && now.score >= atSwap + 8) { best = now.score; break; }
                best = now.score;
                const target = now.targets?.sort((a, b) => b.age - a.age)[0], me = turn[now.aimer], other = now.aimer === 'LEFT' ? 'RIGHT' : 'LEFT';
                if (target && now.aim) {
                    me[0] = Math.max(-15, Math.min(15, me[0] + (now.aim.x - target.x) * 9)); me[1] = Math.max(-13, Math.min(13, me[1] + (target.y - now.aim.y) * 9));
                    await set({ [keys[now.aimer][0]]: me[0], [keys[now.aimer][1]]: me[1] });
                    if (now.on && target.age > 300) { blinks++; await blink(170, keys[other][2]); if (pictured < 1 && best > 3) { pictured++; await shot(`duo-${look.toLowerCase()}-1-play`); } }
                }
                await sleep(50);
            }
            assert.ok(atSwap >= 8, `the first half scored ${atSwap} with ${blinks} blinks: ${JSON.stringify(last)}`);
            assert.ok(best >= atSwap + 8, `after the swap ${best - atSwap}`);
            // One player leaves: the game waits and says so.
            await set({ testFaces: 1 });
            await page.waitForFunction(() => /both faces/i.test(document.querySelector('#face-status-text').innerText));
            await shot(`duo-${look.toLowerCase()}-3-one-left`);
            await set({ testFaces: 2, testYaw: 0, testPitch: 0, testYaw2: 0, testPitch2: 0 });
            await gameOver(70000);
            await sleep(900);
            await shot(`duo-${look.toLowerCase()}-4-result`);
            assert.match(await page.locator('#final-score-sub').innerText(), /hits together · \d+ before the swap, \d+ after/);
            assert.match(await page.locator('#dare-friend-btn').innerText(), /Race a friend/);
            notes.push(`Two Heads (${look}): ${await page.locator('#final-score-val').innerText()} points, ${atSwap} before the swap`);
            await set({ testFaces: 1, testYaw2: undefined, testPitch2: undefined });
        });

        // ---------- Blink Rush, races and the New Year countdown ----------
        // Plays Blink Rush by reading what the page shows (the hint line names the game), so it
        // goes through the camera loop, the blink detector and the game like a person would.
        async function playRush({ games, shots: names = {} }) {
            const seen = new Set();
            const until = Date.now() + 120000;
            while (Date.now() < until && !(await visible('#game-over-screen'))) {
                const now = await page.evaluate(() => window.blinkGameState?.());
                if (!now) break;
                if (now.number >= games) return seen;
                if (now.phase === 'SHOW' && !seen.has(`show-${now.kind}`)) { seen.add(`show-${now.kind}`); if (names.show) { await sleep(250); await shot(`${names.show}-${now.kind.toLowerCase()}-1-prompt`); } }
                if (now.phase === 'PLAY') {
                    if (!seen.has(now.kind)) { seen.add(now.kind); if (names.show) await shot(`${names.show}-${now.kind.toLowerCase()}-2-play`); }
                    if (now.kind !== 'STARE' && now.good && now.t > 0.45) { await blink(200); if (names.show && !seen.has(`won-${now.kind}`)) { seen.add(`won-${now.kind}`); await shot(`${names.show}-${now.kind.toLowerCase()}-3-after`); } }
                }
                await sleep(15);
            }
            return seen;
        }
        let rushUrl = '';
        await step('blink-rush', async () => {
            await page.goto(`${server.url}#debug`);
            await page.reload();
            await sleep(500);
            await page.locator('[data-mode="RUSH"]').click();
            await pickAndCalibrate('CHRISTMAS', 'rush');
            const seen = await playRush({ games: 11, shots: { show: 'rush' } });
            const won = Number(await page.locator('#score').innerText());
            notes.push(`Blink Rush: won ${won} of the first 11; saw ${[...seen].filter(k => /^[A-Z]+$/.test(k)).join(' ')}`);
            assert.ok(won >= 7, `only ${won} of 11 won by blinking at the right moment`);
            // Stop blinking: it runs out of lives.
            const score = await gameOver(60000);
            await sleep(900);
            await shot('rush-9-result');
            assert.ok(Number(await page.locator('#final-score-val').innerText()) >= 7, `final ${score}`);
            assert.match(await page.locator('#final-score-sub').innerText(), /🎈/u);
            assert.match(await page.locator('#dare-friend-btn').innerText(), /Race a friend/);
            await page.evaluate(() => { window.dared = null; navigator.share = async data => { window.dared = data; }; });
            await page.locator('#dare-friend-btn').click();
            const dared = await page.evaluate(() => window.dared);
            rushUrl = dared.url;
            assert.match(rushUrl, /#challenge=BS1-X-0-\d+&skin=christmas&race=[0-9a-z]+$/);
            notes.push(`Blink Rush dare: ${JSON.stringify(dared.text)} ${dared.url}`);
        });

        await step('blink-rush-from-a-link', async () => {
            await page.goto('about:blank');
            await page.goto(`${server.url}${new URL(rushUrl).hash}`);
            await page.locator('#challenge-banner').waitFor({ state: 'visible' });
            await shot('rush-link-1-banner');
            await page.locator('#challenge-banner-play').click();
            await calibrate('rush-link');
            assert.equal(await page.locator('#challenge-hud-label').innerText(), 'To beat');
            await set({ testFaces: 0 });
            await gameOver(20000);
            await set({ testFaces: 1 });
        });

        await step('race-a-friend', async () => {
            await page.goto('about:blank');
            await page.goto(`${server.url}#debug`);
            await sleep(500);
            await page.locator('[data-mode="BALLOON"]').click();
            await pickAndCalibrate('CHRISTMAS', 'race');
            const until = Date.now() + 16000;
            while (Date.now() < until && !(await visible('#game-over-screen'))) { if (await page.evaluate(() => window.blinkGameState?.()?.good)) await blink(200); await sleep(20); }
            await gameOver(60000);
            const first = Number(await page.evaluate(() => document.querySelector('#final-score-val').innerText).then(async () => { await sleep(900); return page.locator('#final-score-val').innerText(); }));
            assert.ok(first > 0, 'the first player popped something');
            await page.evaluate(() => { window.dared = null; navigator.share = async data => { window.dared = data; }; });
            await shot('race-1-result');
            await page.locator('#dare-friend-btn').click();
            const dared = await page.evaluate(() => window.dared);
            assert.match(dared.url, /&race=[0-9a-z]+\.[0-9a-z_-]+$/);
            notes.push(`Race link (${dared.url.length} characters): ${JSON.stringify(dared.text)} ${dared.url}`);
            // The friend opens it on their own phone.
            await page.goto('about:blank');
            await page.goto(`${server.url}${new URL(dared.url).hash}`);
            await page.locator('#challenge-banner').waitFor({ state: 'visible' });
            assert.match(await page.locator('#challenge-banner').innerText(), new RegExp(`WANTS TO RACE[\\s\\S]*Race to ${first}`, 'i'));
            await shot('race-2-banner');
            await page.locator('#challenge-banner-play').click();
            await calibrate('race-friend');
            assert.equal(await page.locator('#challenge-hud-label').innerText(), 'Friend');
            // Not blinking: the friend's score must climb by itself.
            await page.waitForFunction(() => Number(document.querySelector('#challenge-hud-value').innerText) > 0, null, { timeout: 20000 });
            await shot('race-3-playing');
            await gameOver(60000);
            await sleep(400);
            assert.match(await page.locator('#dare-friend-btn').innerText(), /Send it back/);
            await shot('race-4-friend-result');
            notes.push(`Race: first player ${first}, outcome line "${await page.locator('#challenge-outcome').innerText()}"`);
            // Friend's Turn on the same phone races the last run too.
        });

        await step('blink-into-the-new-year', async () => {
            for (const wins of [true, false]) {
                await page.goto('about:blank');
                await page.goto(`${server.url}#midnight`);
                const season = await page.evaluate(() => new Date().getMonth() === 11 || (new Date().getMonth() === 0 && new Date().getDate() <= 7));
                if (!season) { notes.push('New Year countdown: out of season, link shows home as usual'); return; }
                await page.locator('#midnight-card').waitFor({ state: 'visible' });
                if (wins) await shot('midnight-1-card');
                await sleep(500);
                await page.locator('#midnight-card').click();
                await pickAndCalibrate('NEWYEAR', 'midnight');
                await sleep(3500);
                if (wins) {
                    await shot('midnight-2-count');
                    await page.waitForFunction(() => /Happy \d{4}!/.test(document.querySelector('#face-status-text').innerText), null, { timeout: 12000 });
                    await sleep(500);
                    await shot('midnight-3-fireworks');
                    await blink(); // blinking is fine now
                } else await blink();
                await gameOver(6000);
                await sleep(300);
                await shot(wins ? 'midnight-4-win' : 'midnight-5-missed');
                const title = await page.locator('#game-over-title').innerText();
                assert.match(title, wins ? /Happy New Year/ : /You missed \d{4}/);
                notes.push(`New Year countdown: ${title} / ${await page.locator('#final-score-val').innerText()}`);
                if (wins) {
                    await page.locator('#clip-preview').waitFor({ state: 'visible', timeout: 25000 }).then(() => shot('midnight-6-clip')).catch(() => notes.push('New Year clip: not made here'));
                }
            }
        });

        await step('new-games-on-a-computer', async () => {
            await page.setViewportSize({ width: 1440, height: 900 });
            try {
                await page.goto(`${server.url}#debug`);
                await page.reload();
                await sleep(500);
                await page.locator('[data-mode="RUSH"]').click();
                await pickAndCalibrate('NEWYEAR', 'desktop-rush');
                await playRush({ games: 3, shots: { show: 'desktop-rush' } });
                await set({ testFaces: 0 });
                await gameOver(20000);
                await set({ testFaces: 1 });
                await shot('desktop-rush-9-result');
            } finally { await page.setViewportSize({ width: 390, height: 844 }); }
        });

        await step('party-blink-rush', async () => {
            await page.goto(server.url);
            await sleep(500);
            await page.locator('[data-mode="PARTY"]').click();
            await sleep(500);
            await page.locator('input[name="party-game"][value="RUSH"]').check();
            await page.locator('#party-names').fill('Ana\nBen');
            await shot('party-rush-0-setup');
            await page.locator('#party-start-btn').click();
            await page.locator('#party-go-btn').click();
            await calibrate('party-rush');
            await sleep(2500);
            await shot('party-rush-1-turn');
            await gameOver(60000);
            assert.equal(await visible('#dare-friend-btn'), false, 'no dare button between party turns');
            await page.locator('#party-next-btn').click();
            assert.match(await page.locator('#party-standings').innerText(), /\d+ won/);
        });

        await step('how-to-play', async () => {
            for (const width of [390, 320]) {
                await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
                await page.goto(`${server.url}how-to-play.html`);
                if (shots) await page.screenshot({ path: path.join(shots, `how-to-play-${width}.png`), fullPage: true });
                const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
                assert.ok(overflow <= 1, `How to Play overflows sideways by ${overflow}px at ${width}`);
            }
        });
    } finally {
        console.log('PLAY notes:\n  ' + notes.join('\n  '));
        if (consoleErrors.length) console.log('PLAY console errors:\n  ' + [...new Set(consoleErrors)].slice(0, 20).join('\n  '));
        if (browser) await browser.close();
        await server.close();
    }
    assert.deepEqual(failures, []);
    assert.deepEqual(errors, []);
});
