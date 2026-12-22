// Checks the live site as a returning visitor (old copy saved) and as a new one. PHASE=old|new
const path = require('node:path'), LAB = __dirname, PROFILE = '/tmp/returning', SITE = 'https://www.playblinkstop.com/';
const { chromium } = require(path.join(path.resolve(process.env.APP), 'node_modules/playwright'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = (k, v) => console.log(`LIVE ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.join(LAB, 'media/' + (process.env.VIDEO || 'live') + '.mjpeg')}`, '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'];
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const open = opts => chromium.launchPersistentContext(opts.dir, { executablePath: process.env.CHROME_PATH, headless: true, args, permissions: ['camera'], ...opts.view });
async function shot(page, name) { const s = (await page.screenshot({ type: 'jpeg', quality: 45 })).toString('base64'); for (let i = 0, n = 0; i < s.length; i += 6000, n++) console.log(`IMG ${name} ${n} ${s.slice(i, i + 6000)}`); }
function watch(page) { const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 200))); page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); }); page.on('response', r => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); }); return errs; }
const info = page => page.evaluate(async () => ({ script: document.querySelector('script[src*="main.js"]')?.src.split('/').pop(), ready: document.documentElement.dataset.ready || null, controlled: !!navigator.serviceWorker.controller, caches: await caches.keys(), daily: document.querySelector('#daily-card')?.textContent, best: localStorage.getItem('blink_best_CLASSIC'), broke: !!document.querySelector('#boot-problem:not(.hidden)') }));
async function play(page, name) {
  await page.waitForFunction(() => /ready/i.test(document.querySelector('#eye-tracking-status')?.textContent || ''), null, { timeout: 40000 }).catch(() => out(`${name} note`, 'ready line not seen'));
  await page.locator('[data-mode="BALLOON"]').click();
  await page.locator('#skin-pick-play').click({ timeout: 25000 });
  await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 40000 });
  await sleep(4000); await shot(page, `${name}-balloon`);
  const top = await page.evaluate(() => document.querySelector('#home-btn').getBoundingClientRect().top);
  await page.locator('#game-over-screen').waitFor({ state: 'visible', timeout: 90000 });
  out(`${name} balloon round`, { popped: await page.locator('#final-score-val').innerText(), how: await page.locator('#final-score-sub').innerText(), homeButtonOnScreen: top >= 0 });
  await sleep(2500); await shot(page, `${name}-results`);
  await page.locator('#menu-btn').click(); await sleep(800);
  await page.locator('[data-mode="PARTY"]').click(); await page.locator('#party-names').fill('Player A\nPlayer B'); await page.locator('#party-start-btn').click();
  await page.locator('#party-go-btn').click(); await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 40000 }); await sleep(2000);
  const clock = await page.locator('#target-display').innerText(); await shot(page, `${name}-party`);
  await page.locator('#game-over-screen').waitFor({ state: 'visible', timeout: 90000 }); await page.locator('#party-next-btn').click(); await sleep(500);
  out(`${name} party turn`, { clock: clock.replace(/\s+/g, ' '), standings: (await page.locator('#party-standings').innerText()).replace(/\s+/g, ' ') });
}
(async () => {
  if (process.env.PHASE === 'old') {
    const c = await open({ dir: PROFILE, view: phone }), page = c.pages()[0]; const errs = watch(page);
    await page.goto(SITE); await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await sleep(3000); await page.reload(); await sleep(1500);
    await page.evaluate(() => localStorage.setItem('blink_best_CLASSIC', '12.5'));
    out('returning visitor, before', { ...(await info(page)), errs }); await c.close(); return;
  }
  const until = Date.now() + 14 * 60000; let live = false;
  while (Date.now() < until) { const t = await fetch(SITE + 'service-worker.js', { cache: 'no-store' }).then(r => r.text()).catch(() => ''); if (/const BUILD = '[0-9a-f]{12}'/.test(t)) { live = true; break; } await sleep(4000); }
  out('new version is live', { live }); if (!live) process.exit(1);
  await sleep(8000);
  const h = await fetch(SITE); out('headers', Object.fromEntries(['content-security-policy', 'permissions-policy', 'x-content-type-options', 'referrer-policy'].map(k => [k, h.headers.get(k)])));
  for (const u of ['privacy.html', 'how-to-play.html', 'support.html', 'tos.html', 'notices.html', 'icons/play-qr.svg', 'vendor/face_mesh/face_mesh_solution_simd_wasm_bin.wasm']) { const r = await fetch(SITE + u); if (r.status !== 200) out('BAD', `${u} ${r.status}`); }
  const step = async (name, fn) => { try { await fn(); } catch (e) { out(`${name} FAILED`, e.message.split('\n').slice(0, 3).join(' | ')); } };
  const tasks = [
    step('returning', async () => {
      const c = await open({ dir: PROFILE, view: phone }), page = c.pages()[0]; const errs = watch(page); page.on('dialog', d => d.accept()); let loads = 0; page.on('load', () => loads++);
      await page.goto(SITE); await sleep(1500); out('returning visitor, first look', { ...(await info(page)), loads }); await sleep(12000); out('returning visitor, 13 s later', { ...(await info(page)), loads });
      await page.reload(); await sleep(2000); out('returning visitor, next visit', await info(page)); await shot(page, 'returning-home');
      await play(page, 'returning'); await c.setOffline(true); await page.goto(SITE); await sleep(1500); out('returning visitor, offline', await info(page)); out('returning visitor, errors', errs.filter(e => !/ERR_INTERNET_DISCONNECTED/.test(e))); await c.close();
    }),
    step('new phone', async () => { const c = await open({ dir: '/tmp/newphone', view: phone }), page = c.pages()[0]; const errs = watch(page); page.on('dialog', d => d.accept()); await page.goto(SITE); await sleep(2500); out('new phone visitor', await info(page)); await shot(page, 'new-home'); await play(page, 'newphone'); out('new phone visitor, errors', errs); await c.close(); }),
  ];
  await Promise.all(tasks);
  await step('new computer', async () => { const c = await open({ dir: '/tmp/newdesk', view: { viewport: { width: 1440, height: 900 } } }), page = c.pages()[0]; const errs = watch(page); page.on('dialog', d => d.accept()); await page.goto(SITE); await sleep(2500); out('new computer visitor', await info(page)); await shot(page, 'desk-home'); await play(page, 'desk'); out('new computer visitor, errors', errs); await c.close(); });
  process.exit(0);
})();
