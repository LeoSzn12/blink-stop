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
const STUB = `window.FaceMesh = class { initialize(){return Promise.resolve();} setOptions(){} reset(){} onResults(fn){this.r=fn;} close(){} async send({image}){ const e=window.labEye, o=e.open; const face=(cx,o=e.open)=>{ const p=Array.from({length:478},()=>({x:cx,y:.52,z:0})); const Y=(e.yaw||0),P=(e.pitch||0);[234,93,127].forEach(k=>p[k]={x:cx-.196,y:.5,z:0});[454,323,356].forEach(k=>p[k]={x:cx+.196,y:.5,z:0});[1,4,5,45,275].forEach(k=>p[k]={x:cx+Y*.0172*.392,y:.5+(.12+P*.011)*.294,z:0});p[10]={x:cx,y:.352,z:0};p[152]={x:cx,y:.72,z:0}; [[33,160,158,133,153,144],[362,385,387,263,373,380]].forEach((ix,s)=>{const c=cx+(s?.079:-.079),h=.0098*Math.max(.12,o);const q=[[-.044,0],[-.015,-h],[.015,-h],[.044,0],[.015,h],[-.015,h]];ix.forEach((k,i)=>{p[k]={x:c+q[i][0],y:.495+q[i][1],z:0};});}); return p; }; this.r({image, multiFaceLandmarks: e.none?[]:e.two?[face(.329,e.open),face(.671,e.open2)]:[face(.5+e.dx/480)]}); } };`;
const FAKE = `(() => { const eye = window.labEye = { yaw: 0, pitch: 0, open: 1 }; const store = new Map(); const pic = (y, p, o) => { const k = y + '|' + p + '|' + o; if (!store.has(k)) store.set(k, new ImageData(labHead.render(480, 640, { yaw: y, pitch: p, open: o, noise: 7, seed: 1 + store.size * 7919 }), 480, 640)); return store.get(k); };
  window.warm = () => { for (let y = -14; y <= 14; y += 2) for (let p = -12; p <= 12; p += 3) for (const o of [1, .03]) pic(y, p, o); return store.size; };
  let canvas; const gum = async () => { if (!canvas) { canvas = document.createElement('canvas'); canvas.width = 480; canvas.height = 640; const ctx = canvas.getContext('2d'); let n = 0; const q = (v, s, m) => Math.max(-m, Math.min(m, Math.round(v / s) * s)) + 0; const paint = () => { ctx.putImageData(pic(q(eye.yaw, 2, 14), q(eye.pitch, 3, 12), eye.open > .5 ? 1 : .03), 0, 0); for (let i = 0; i < 6; i++) { const v = 70 + Math.random() * 60; ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + 20) + ')'; ctx.fillRect(i * 80, 0, 80, 70); } }; paint(); setInterval(paint, 33); } return canvas.captureStream(30); };
  if (window.MediaDevices) MediaDevices.prototype.getUserMedia = gum; navigator.mediaDevices.getUserMedia = gum; window.confirm = () => true; })();`;
let base, browser;
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
const seed = { blink_line: '0.75', blink_best_BALLOON: '31' };
async function open(vp = phone, { store = seed, skin = 'CLASSIC', hash = '#debug', reduce = false, date } = {}) {
  const c = await browser.newContext({ ...vp, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference' }), page = await c.newPage(), errs = [];
  page.setDefaultTimeout(20000); page.on('pageerror', e => { errs.push(e.message); out('PAGE ERROR', e.message); });
  await page.addInitScript({ path: path.join(__dirname, 'head.js') }); await page.addInitScript(FAKE); 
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


const S = { async play() { for (const mode of (process.env.TAG || 'SHARPEYE,NINJA').split(',')) { const { c, page, errs } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 }); const t0 = Date.now(); out('frames', [await page.evaluate(() => window.warm()), Date.now() - t0]); page.setDefaultTimeout(60000);
  await page.locator('[data-mode="OLYMPICS"]').click(); await sleep(700); await page.locator(`[data-mode="${mode}"]`).click(); await page.locator('#skin-pick-screen').waitFor({ state: 'visible' }); await sleep(2500); await page.locator('#skin-pick-play').click(); for (let i = 0; i < 45 && !(await vis(page, '#game-hud')); i++) { await sleep(1000); if (i % 6 === 5) out('waiting', await page.evaluate(() => [document.querySelector('#calibration-status')?.innerText, document.querySelector('#calibration-hint')?.innerText, document.querySelector('#camera-error')?.innerText, [...document.querySelectorAll('.screen')].filter(s => !s.classList.contains('hidden')).map(s => s.id)])); }
  if (!(await vis(page, '#game-hud'))) await shot(page, 'real-stuck');
  await page.evaluate(() => { window.log = []; let close = -9, n = 0; setInterval(() => { const s = window.blinkGameState?.(); if (!s) return; const e = labEye; if (s.kind === 'SHARPEYE') { const g = s.targets.slice().sort((a, b) => b.age - a.age)[0]; if (g && s.aim && close < 0) { e.yaw = Math.max(-14, Math.min(14, e.yaw + Math.max(-.7, Math.min(.7, (s.aim.x - g.x) * 3)))); e.pitch = Math.max(-12, Math.min(12, e.pitch + Math.max(-.6, Math.min(.6, (g.y - s.aim.y) * 3)))); if (close < -14 && s.on && g.age > 400) close = 8; } } else if (close < -10 && s.signal === 'GO' && s.up === s.fruit) close = 7; e.open = close-- > 0 ? 0 : 1; if (n++ % 40 === 0) window.log.push(s); }, 33); window.seen = 0; const f = FaceMesh.prototype.send; });
  for (let i = 0; i < 3; i++) { await sleep(9000); const s = await state(page); out(`${mode} ${i}`, s); if (i === 1) await shot(page, `real-${mode.toLowerCase()}`); if (!s) break; }
  await over(page, 60000).catch(() => 0); out(`${mode} end`, { score: await page.locator('#final-score-val').innerText(), sub: await page.locator('#final-score-sub').innerText(), errs }); await c.close(); } } };
(async () => { await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://localhost:${server.address().port}/`; browser = process.env.ENGINE === 'chrome' ? await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader'] }) : await webkit.launch();
  for (const k of process.env.ONLY.split(',')) { try { await S[k.trim()](); } catch (e) { out(k, 'LAB ERROR ' + e.stack.split('\n').slice(0, 4).join(' | ')); } } await new Promise(r => process.stdout.write('\n', r)); await sleep(800); process.exit(0); })();
