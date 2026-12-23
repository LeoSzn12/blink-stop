// Pictures of the game in Safari's engine at iPhone size, with a drawn player (no real person).
const { createServer } = require('node:http'); const { readFile } = require('node:fs/promises'); const path = require('node:path');
const APP = path.resolve(process.env.APP), TAG = process.env.TAG || 'now';
const { webkit, chromium } = require(path.join(APP, 'node_modules/playwright'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = (k, v) => console.log(`LAB ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', svg: 'image/svg+xml' };
const server = createServer(async (req, res) => { try { const p = new URL(req.url, 'http://x').pathname, f = p === '/' ? 'index.html' : p.slice(1); if (f.includes('..')) throw 0; const b = await readFile(path.join(APP, 'www', f)); res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); } });
async function shot(page, name, opt = {}) {
  await page.addStyleTag({ content: '.debug-trace-btn{display:none!important}' }).catch(() => {});
  const b = await page.screenshot({ type: 'jpeg', quality: 88, ...opt }).catch(e => { out('shot failed', name + ' ' + e.message.split('\n')[0]); return null; }); if (!b) return;
  const s = b.toString('base64'); for (let i = 0, n = 0; i < s.length; i += 20000, n++) console.log(`IMG ${TAG}-${name} ${n} ${s.slice(i, i + 20000)}`);
}
const STUB = `window.FaceMesh = class { initialize(){return Promise.resolve();} setOptions(){} reset(){} onResults(fn){this.r=fn;} close(){} async send({image}){ const e=window.labEye, o=e.open; const face=(cx)=>{ const p=Array.from({length:478},()=>({x:cx,y:.52,z:0})); p[10]={x:cx,y:.352,z:0};p[152]={x:cx,y:.72,z:0};p[234]={x:cx-.196,y:.5,z:0};p[454]={x:cx+.196,y:.5,z:0}; [[33,160,158,133,153,144],[362,385,387,263,373,380]].forEach((ix,s)=>{const c=cx+(s?.079:-.079),h=.0098*Math.max(.12,o);const q=[[-.044,0],[-.015,-h],[.015,-h],[.044,0],[.015,h],[-.015,h]];ix.forEach((k,i)=>{p[k]={x:c+q[i][0],y:.495+q[i][1],z:0};});}); return p; }; this.r({image, multiFaceLandmarks: e.none?[]:[face(.5+e.dx/480)]}); } };`;
const FAKE = `(() => { const eye = window.labEye = { open: 1, who: 'mia', smile: .5, dx: 0 }; let canvas; navigator.mediaDevices || Object.defineProperty(navigator, 'mediaDevices', { value: {} });
  const gum = async () => { if (!canvas) { canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 640; const ctx = canvas.getContext('2d'); const paint = () => { const t = performance.now() / 1000; labFace.drawFace(ctx, 480, 640, { t, who: eye.who, open: eye.open, smile: eye.smile, dy: Math.sin(t * 1.4) * 1.2, dx: eye.dx }); }; paint(); setInterval(paint, 33); } return canvas.captureStream(30); };
  if (window.MediaDevices) MediaDevices.prototype.getUserMedia = gum; navigator.mediaDevices.getUserMedia = gum;
  try { navigator.share = async d => { window.shared = d; }; } catch {} window.confirm = () => true; })();`;
let base, browser;
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
const seed = { blink_line: '0.75', blink_best_BALLOON: '31' };
async function open(vp = phone, { store = seed, skin = 'CLASSIC', hash = '#debug', reduce = false, date } = {}) {
  const c = await browser.newContext({ ...vp, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference' }), page = await c.newPage(), errs = [];
  page.setDefaultTimeout(20000); page.on('pageerror', e => { errs.push(e.message); out('PAGE ERROR', e.message); });
  await page.route('**/vendor/face_mesh/face_mesh.js*', r => r.fulfill({ contentType: 'text/javascript', body: STUB }));
  await page.addInitScript({ path: path.join(__dirname, 'face.js') }); await page.addInitScript(FAKE);
  await page.addInitScript(([store, skin, date]) => { if (date) { const Real = Date, gap = new Real(date).getTime() - Real.now(); window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + gap); } static now() { return Real.now() + gap; } }; } if (sessionStorage.lab) return; sessionStorage.lab = 1; const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; for (const [a, b] of Object.entries(store)) localStorage.setItem(a, b); if (skin) localStorage.setItem('blink_skin', `${skin}@${k}`); const y = new Date(Date.now() - 864e5), day = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`; if (store.blink_best_BALLOON) localStorage.setItem('blink_daily', JSON.stringify({ lastDay: day, streak: 4, longest: 6, bestDay: null, best: 0, plays: 6 })); }, [store, skin, date]);
  await page.goto(base + hash); await sleep(1000);
  return { c, page, errs };
}
const vis = (page, s) => page.locator(s).isVisible().catch(() => false);
const set = (page, v) => page.evaluate(v => Object.assign(window.labEye, v), v);
async function blink(page, ms = 150) { await set(page, { open: 0 }); await sleep(ms); await set(page, { open: 1 }); await sleep(90); }
const state = page => page.evaluate(() => window.blinkGameState?.());
const over = (page, ms = 90000) => page.locator('#game-over-screen').waitFor({ state: 'visible', timeout: ms });
async function start(page, tag, mode = 'BALLOON') {
  await page.locator(`[data-mode="${mode}"]`).first().click(); await page.locator('#skin-pick-screen').waitFor({ state: 'visible' }); await sleep(1900); await shot(page, `${tag}-ready`);
  await page.locator('#skin-pick-play').click(); await sleep(1300); if (await vis(page, '#calibration-screen')) await shot(page, `${tag}-countdown`);
  await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 25000 });
}
const at = (page, ms) => page.evaluate(ms => document.getAnimations().forEach(a => { try { if (a.effect.getComputedTiming().iterations === Infinity) { a.pause(); a.currentTime = ms; } } catch {} }), ms);
const small = { ...phone, viewport: { width: 375, height: 667 } }, tiny = { ...phone, viewport: { width: 320, height: 568 } }, desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, tablet = { ...phone, viewport: { width: 834, height: 1112 } };
async function homeShot(name, vp, opt) { const { c, page, errs } = await open(vp, opt); await sleep(4800); await at(page, 2150); await shot(page, name); out(name, { h: await page.evaluate(() => document.documentElement.scrollHeight), w: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), errs }); return { c, page }; }
async function play(page, pops, tag) { let n = 0, popShots = 0; const t0 = Date.now(), goal = pops;
  while (!(await vis(page, '#game-over-screen')) && Date.now() - t0 < 90000) { const s = await state(page); if (!s || s.score >= goal) break;
    if (s.good) { if (tag && s.score >= 2 && n < 2) { n++; await shot(page, `${tag}-zone${n}`); } await set(page, { open: 0 }); await sleep(120); if (tag && [4, 6, 9].includes(s.score) && popShots < 3) { popShots++; await shot(page, `${tag}-pop${popShots}`); } await set(page, { open: 1 }); await sleep(100); } await sleep(12); } }
const S = {
  // Work per second during a round and on the home screen (Chrome only: it can count it).
  async speed() { const { c, page } = await open({ ...phone, deviceScaleFactor: 1 }); const cdp = await c.newCDPSession(page); await cdp.send('Performance.enable'); const g = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    const measure = async (name, secs) => { await page.evaluate(() => { window.fr = 0; if (!window.frOn) { window.frOn = 1; const f = () => { window.fr++; requestAnimationFrame(f); }; f(); } }); const a = await g(); await sleep(secs * 1000); const z = await g(), d = k => +((z[k] - a[k]) * 1000 / secs).toFixed(1); out(`speed ${TAG} ${name}`, { fps: +((await page.evaluate(() => window.fr)) / secs).toFixed(1), script: d('ScriptDuration'), style: d('RecalcStyleDuration'), layout: d('LayoutDuration'), task: d('TaskDuration') }); };
    await sleep(4000); await measure('home', 5); await page.locator('[data-mode="BALLOON"]').first().click(); await page.locator('#skin-pick-play').click(); await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 25000 }); await measure('balloon', 6); await page.evaluate(() => 0); await over(page); await sleep(6000); await measure('results', 4); await c.close(); },
  async home() { const { c, page } = await homeShot('home'); await at(page, 2680); await shot(page, 'home-pop'); await c.close(); },
  async homes() { for (const [n, vp, o] of [['home-new-year', phone, { skin: 'NEWYEAR', date: '2026-12-30T12:00:00' }], ['home-christmas', phone, { skin: 'CHRISTMAS' }], ['home-first', phone, { store: {} }]]) (await homeShot(n, vp, o)).c.close(); },
  async sizes() { for (const [n, vp] of [['home-small', small], ['home-tiny', tiny], ['home-desk', desk], ['home-tablet', tablet]]) (await homeShot(n, vp)).c.close(); },
  async more() { const { c, page } = await open(); await sleep(500); await page.locator('[data-mode="OLYMPICS"]').tap(); await sleep(700); await shot(page, 'more', { fullPage: true }); await c.close(); },
  async balloon() {
    const { c, page, errs } = await open(); await start(page, 'balloon'); await play(page, +(process.env.GOAL || 13), 'balloon');
    await shot(page, 'balloon-late'); await over(page); await sleep(900); await shot(page, 'balloon-result-early'); await sleep(5200); await shot(page, 'balloon-result'); await shot(page, 'balloon-result-full', { fullPage: true }); out('balloon', { score: await page.locator('#final-score-val').innerText(), errs }); await c.close();
  },
  async oops() { const { c, page } = await open(phone, { store: {}, skin: 'NEWYEAR' }); await start(page, 'oops'); await over(page); await sleep(1200); await shot(page, 'oops-result'); await c.close(); },
  // The new way in: tap the game, blink twice. How long, and does one stray blink or choosing a look start it?
  async twice() {
    for (const [n, store] of [['returning', seed], ['first time', {}]]) { const { c, page, errs } = await open(phone, { store }); const t0 = Date.now(); await page.locator('[data-mode="BALLOON"]').first().tap(); await page.locator('#ready-prompt[data-state="ready"]').waitFor({ timeout: 25000 }); const t1 = Date.now();
      await blink(page); await sleep(200); const one = await page.locator('#ready-prompt').getAttribute('data-state'); if (n === 'returning') await shot(page, 'twice-one'); await sleep(2500); const stray = await page.locator('#ready-prompt').getAttribute('data-state');
      await page.locator('[data-skin="PARTY"]').tap(); await blink(page); await sleep(150); await blink(page); await sleep(900); const touching = await vis(page, '#skin-pick-screen'); await sleep(1400);
      await set(page, { open: 0 }); await sleep(100); if (n === 'returning') await shot(page, 'twice-shut'); await set(page, { open: 1 }); await sleep(250); const t2 = Date.now(); await blink(page); await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 4000 }); out(`twice ${n}`, { tapToReadyMs: t1 - t0, afterOneBlink: one, later: stray, stillPickingWhileTouching: touching, secondBlinkToGameMs: Date.now() - t2, line: await page.evaluate(() => localStorage.getItem('blink_line')), errs }); if (n === 'returning') await shot(page, 'twice-go'); await play(page, 3); out(`twice ${n} pops`, await state(page)); await c.close(); }
  },
};
(async () => { await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://localhost:${server.address().port}/`; browser = process.env.ENGINE === 'chrome' ? await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'] }) : await webkit.launch();
  for (const k of process.env.ONLY.split(',')) { try { await S[k.trim()](); } catch (e) { out(k, 'LAB ERROR ' + e.stack.split('\n').slice(0, 4).join(' | ')); } } await new Promise(r => process.stdout.write('\n', r)); await sleep(800); process.exit(0); })();
