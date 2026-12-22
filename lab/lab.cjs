// Measures and tries to break a built copy of the game (APP dir). Prints "LAB ..." lines.
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const APP = path.resolve(process.env.APP), LAB = __dirname, only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const { chromium } = require(path.join(APP, 'node_modules/playwright'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = (k, v) => console.log(`LAB ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', txt: 'text/plain', svg: 'image/svg+xml' };
const cfg = JSON.parse(fs.readFileSync(path.join(APP, 'vercel.json')));
const rules = (cfg.headers || []).map(r => ({ re: new RegExp('^' + r.source + '$'), headers: r.headers }));
async function serve() {
  const log = []; const zipped = new Map();
  const server = createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname, f = p === '/' ? 'index.html' : p.slice(1);
    try {
      if (f.includes('..')) throw 0;
      const body = await readFile(path.join(APP, 'www', f)); const ext = f.split('.').pop();
      if (!zipped.has(f)) zipped.set(f, ['png', 'ico'].includes(ext) ? null : zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }));
      const z = zipped.get(f), etag = '"' + require('crypto').createHash('md5').update(body).digest('hex') + '"';
      const h = { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: etag };
      for (const r of rules) if (r.re.test(p)) for (const x of r.headers) h[x.key] = x.value;
      if (req.headers['if-none-match'] === etag) { log.push([f, 0]); res.writeHead(304, h); return res.end(); }
      if (z) h['Content-Encoding'] = 'br';
      const b = z || body; log.push([f, b.length]); res.writeHead(200, h); res.end(b);
    } catch { log.push([f, -1]); res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://localhost:${server.address().port}/`, log, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}
const launch = (video, extra = []) => chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(video ? [`--use-file-for-fake-video-capture=${path.join(LAB, 'media', video + '.mjpeg')}`] : []), '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', ...extra] });
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true };
async function shot(page, name, opt = {}) {
  if (!Number(process.env.SHOTS)) return;
  const b = await page.screenshot({ type: 'jpeg', quality: 45, ...opt }).catch(() => null);
  if (!b) return; const s = b.toString('base64');
  for (let i = 0, n = 0; i < s.length; i += 6000, n++) console.log(`IMG ${name} ${n} ${s.slice(i, i + 6000)}`);
}
const STUB = `window.engineCount=0; window.FaceMesh = class { constructor(){ window.engineCount++; } initialize(){return Promise.resolve();} setOptions(){} reset(){} onResults(fn){this.r=fn;} close(){} async send({image}){ window.testSends=(window.testSends||0)+1; const o=window.testEye??1; const face=(dx,o)=>{const p=Array.from({length:478},()=>({x:.35+dx,y:.4,z:0})); p[10]={x:.35+dx,y:.14,z:0};p[152]={x:.35+dx,y:.66,z:0};p[234]={x:.18+dx,y:.38,z:0};p[454]={x:.52+dx,y:.38,z:0}; [[33,160,158,133,153,144],[362,385,387,263,373,380]].forEach((e,s)=>{const x0=s?.37:.23;const c=[[0,.3],[.02,.285],[.08,.285],[.1,.3],[.08,.315],[.02,.315]];e.forEach((ix,i)=>{p[ix]={x:x0+c[i][0]+dx,y:.3+(c[i][1]-.3)*o,z:0};});});return p;}; this.r({image, multiFaceLandmarks: window.testFaces===0?[]:window.testFaces===2?[face(-.17,o),face(.3,window.testEye2??1)]:[face(0,o)]}); } };`;
const stub = page => page.route('**/vendor/face_mesh/face_mesh.js*', r => r.fulfill({ contentType: 'text/javascript', body: STUB }));
const vis = (page, s) => page.locator(s).isVisible().catch(() => false);
const set = (page, v) => page.evaluate(v => Object.assign(window, v), v);
async function blink(page, ms = 160) { await set(page, { testEye: .12 }); await sleep(ms); await set(page, { testEye: 1 }); await sleep(120); }
async function startSolo(page, mode = 'BALLOON') {
  await page.evaluate(() => { try { localStorage.setItem('blink_line', '0.78'); } catch {} });
  await page.locator(`[data-mode="${mode}"]`).first().click();
  await page.locator('#skin-pick-play').click({ timeout: 15000 });
  await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 20000 });
}
const T = {
  async freeze() {
    const s = await serve(), b = await launch(null), c = await b.newContext({ ...phone, serviceWorkers: 'block' }), page = await c.newPage(); await stub(page); page.on('console', m => out('console', m.text().slice(0, 200))); page.on('pageerror', e => out('err', e.message));
    await page.goto(s.url); await sleep(600); await startSolo(page, 'CLASSIC'); await sleep(1200);
    await page.evaluate(() => { const v = document.querySelector('.input_video'); window.vfc = 0; const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480; cv.getContext('2d').fillRect(0, 0, 9, 9); const st = cv.captureStream(0); v.srcObject = st; v.play(); setTimeout(() => { cv.getContext('2d').fillRect(9, 9, 50, 50); st.getVideoTracks()[0].requestFrame(); }, 150); const f = () => { window.vfc++; v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); window.keep = [cv, st]; });
    for (let i = 0; i < 12; i++) { await sleep(500); out('freeze', await page.evaluate(() => { const v = document.querySelector('.input_video'); const c = document.createElement('canvas'); c.width = 32; c.height = 24; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 32, 24); let h = 0; for (const n of x.getImageData(0, 0, 32, 24).data) h = (h * 31 + n) | 0; return { w: v.videoWidth, rs: v.readyState, paused: v.paused, sends: window.testSends, vfc: window.vfc, h, back: !document.querySelector('#come-back').classList.contains('hidden'), score: document.querySelector('#score').innerText, screens: [...document.querySelectorAll('.screen')].filter(s => !s.classList.contains('hidden')).map(s => s.id).join() }; })); }
    await b.close(); await s.close();
  },
  async load() {
    for (const [label, net] of [['4g', { latency: 85, down: 9e6 / 8, up: 4e6 / 8 }], ['weak', { latency: 300, down: 1.6e6 / 8, up: 7.5e5 / 8 }]]) {
      const s = await serve(), b = await launch(null), c = await b.newContext(phone), page = await c.newPage();
      const cdp = await c.newCDPSession(page); await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: net.latency, downloadThroughput: net.down, uploadThroughput: net.up });
      const t0 = Date.now(); await page.goto(s.url, { waitUntil: 'commit' });
      await page.waitForFunction(() => /Daily #\d+/.test(document.querySelector('#daily-card')?.textContent || ''), null, { timeout: 90000 }); const ready = Date.now() - t0;
      const fcp = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime);
      const early = s.log.reduce((n, x) => n + Math.max(0, x[1]), 0), reqs = s.log.length;
      out(`load ${label}`, { firstPaintMs: Math.round(fcp), buttonsWorkMs: ready, kbByThen: Math.round(early / 1024), requestsByThen: reqs });
      if (label === '4g') {
        await page.waitForFunction(() => /ready/i.test(document.querySelector('#eye-tracking-status')?.textContent || ''), null, { timeout: 90000 }).catch(() => out('load', 'tracker never said ready')); const trk = Date.now() - t0;
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await sleep(12000);
        const tot = s.log.reduce((n, x) => n + Math.max(0, x[1]), 0);
        const caches_ = await page.evaluate(async () => { let n = 0; for (const k of await caches.keys()) for (const q of await (await caches.open(k)).keys()) n += (await (await (await caches.open(k)).match(q)).blob()).size; return n; });
        out('load first visit total', { trackerReadyMs: trk, downloadedMB: +(tot / 1048576).toFixed(2), requests: s.log.length, savedOnPhoneMB: +(caches_ / 1048576).toFixed(2) });
        const big = {}; for (const [f, n] of s.log) if (n > 5e4) big[f] = (big[f] || 0) + n; out('load biggest', big);
        s.log.length = 0; const t1 = Date.now(); await page.reload({ waitUntil: 'commit' });
        await page.waitForFunction(() => /Daily #\d+/.test(document.querySelector('#daily-card')?.textContent || '')); out('load second visit', { buttonsWorkMs: Date.now() - t1, kb: Math.round(s.log.reduce((n, x) => n + Math.max(0, x[1]), 0) / 1024), requests: s.log.length });
      }
      await b.close(); await s.close();
    }
  },
  async rounds() {
    // The real eye tracker, fed by a drawn face that blinks every 1.5 s.
    const s = await serve(), b = await launch('blinker'), c = await b.newContext({ ...phone, serviceWorkers: 'block' }), page = await c.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => { errs.push('dialog ' + d.message()); d.dismiss(); });
    await page.addInitScript(() => { const o = WebAssembly.instantiate; window.wasmCount = 0; for (const k of ['instantiate', 'instantiateStreaming']) { const f = WebAssembly[k]; WebAssembly[k] = function (...a) { window.wasmCount++; return f.apply(this, a); }; }
      const g = HTMLCanvasElement.prototype.getContext; window.glCount = 0; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (/webgl/.test(t) && !this.__gl) { this.__gl = 1; window.glCount++; } return g.call(this, t, ...a); }; });
    await page.goto(s.url); await page.evaluate(() => { localStorage.setItem('blink_line', '0.78'); });
    await page.waitForFunction(() => /ready/i.test(document.querySelector('#eye-tracking-status')?.textContent || ''), null, { timeout: 60000 }).catch(() => {});
    const base = await page.evaluate(() => ({ w: window.wasmCount, gl: window.glCount }));
    const times = [], ends = [];
    await page.locator('[data-mode="CLASSIC"]').click();
    await page.locator('#skin-pick-play').waitFor({ state: 'visible', timeout: 20000 });
    const clear = () => page.evaluate(() => { document.querySelector('#calibration-status').innerText = ''; });
    await clear(); await page.locator('#skin-pick-play').click();
    for (let i = 0; i < 8; i++) {
      const t0 = Date.now();
      const seen = await page.waitForFunction(() => { const t = document.querySelector('#calibration-status').innerText; return /EYES FOUND|NOT FOUND|LOOK FORWARD/.test(t) ? t : null; }, null, { timeout: 25000, polling: 30 }).then(h => h.jsonValue()).catch(() => 'never');
      times.push(Date.now() - t0); if (i === 0) await shot(page, `${process.env.TAG}-real-calibration`);
      const over = await page.locator('#game-over-screen').waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false);
      ends.push(over ? await page.locator('#final-score-val').innerText() : `none (${seen}; ${await page.locator('#camera-error').innerText().catch(() => '')})`);
      if (!over) { await page.goto(s.url); break; }
      await sleep(700); if (i < 7) { await clear(); await page.locator('#restart-btn').click(); }
    }
    const n = await page.evaluate(() => ({ w: window.wasmCount, gl: window.glCount, heap: Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576) }));
    out('real tracker, tap to first face reading (ms)', times); out('real tracker, rounds ended by a drawn blink at', ends);
    out('real tracker, engines', { wasmLoadsAtHome: base.w, wasmLoadsAfter8Rounds: n.w, graphicsContexts: n.gl, jsHeapMB: n.heap }); if (errs.length) out('real tracker errors', errs.slice(0, 5));
    const cdp = await c.newCDPSession(page); const m = await cdp.send('Memory.getDOMCounters').catch(() => null);
    const procs = await (await b.newBrowserCDPSession()).send('SystemInfo.getProcessInfo').catch(() => null);
    try { const { execSync } = require('child_process'); const rss = execSync("ps -eo rss,args | grep -- '--type=renderer' | grep -v grep | sort -rn | head -1 | awk '{print $1}'").toString().trim(); out('real tracker, page memory MB', Math.round(rss / 1024)); } catch {}
    await b.close(); await s.close();
  },
  async frames() {
    // Per-frame page work in a round with stub tracking: style/mutation churn and long tasks.
    const s = await serve(), b = await launch(null), c = await b.newContext({ ...phone, serviceWorkers: 'block' }), page = await c.newPage(); await stub(page);
    await page.goto(s.url); await sleep(800); await startSolo(page, 'CLASSIC'); await sleep(1000);
    const cdp = await c.newCDPSession(page); await cdp.send('Performance.enable'); const g = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    await page.evaluate(() => { window.mut = 0; new MutationObserver(l => { window.mut += l.length; }).observe(document.body, { subtree: true, attributes: true }); window.fr = 0; const f = () => { window.fr++; requestAnimationFrame(f); }; f(); });
    const a = await g(); await sleep(6000); const z = await g(); const r = await page.evaluate(() => ({ mut: window.mut, fr: window.fr }));
    out('frames, Don\'t Blink 6 s', { fps: +(r.fr / 6).toFixed(1), pageChangesPerSecond: Math.round(r.mut / 6), styleRecalcMsPerSecond: +((z.RecalcStyleDuration - a.RecalcStyleDuration) * 1000 / 6).toFixed(1), layoutMsPerSecond: +((z.LayoutDuration - a.LayoutDuration) * 1000 / 6).toFixed(1), scriptMsPerSecond: +((z.ScriptDuration - a.ScriptDuration) * 1000 / 6).toFixed(1) });
    await page.evaluate(() => { window.long = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.long.push(Math.round(e.duration)))).observe({ type: 'longtask' }); });
    await blink(page); await page.locator('#game-over-screen').waitFor({ state: 'visible' }); await sleep(2500);
    out('frames, freezes right after a blink (ms)', await page.evaluate(() => window.long)); await b.close(); await s.close();
  },
  async breakit() {
    const run = async (name, fn, { init, video, ctx = {}, noStub } = {}) => {
      const s = await serve(), b = await launch(video || null), c = await b.newContext({ ...phone, serviceWorkers: 'block', ...ctx }), page = await c.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 160))); page.on('dialog', d => d.accept()); page.setDefaultTimeout(9000);
      if (!noStub) await stub(page); if (init) await page.addInitScript(init);
      try { out(`break ${name}`, { ...(await fn(page, s, c)), errors: errs }); } catch (e) { out(`break ${name}`, { FAILED: e.message.split('\n')[0], errors: errs }); }
      await b.close(); await s.close();
    };
    await run('storage blocked by the browser', async (p, s) => { await p.goto(s.url); await sleep(800); await p.locator('[data-mode="BALLOON"]').click(); await p.locator('#skin-pick-back').click({ timeout: 15000 }); await sleep(600); const back = await vis(p, '#menu-screen'); await p.goto(s.url); await sleep(600); await p.locator('[data-mode="PARTY"]').click(); await p.locator('#party-names').fill('A\nB'); await p.locator('#party-start-btn').click(); await sleep(400); return { backToMenu: back, partyStarts: await vis(p, '#party-screen') }; },
      { init: () => Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } }) });
    await run('no sound support', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="PRECISION"]').click(); await sleep(300); return { menuWorks: await vis(p, '#precision-options') }; }, { init: () => { window.AudioContext = undefined; window.webkitAudioContext = undefined; } });
    await run('tracker file fails to download', async (p, s) => { await p.route('**/face_mesh.js*', r => r.abort()); await p.goto(s.url); await sleep(800); await p.locator('[data-mode="BALLOON"]').click(); await sleep(6000); return { message: await p.locator('#camera-error').innerText().catch(() => ''), shown: await vis(p, '#camera-error'), stuckOverlay: await vis(p, '#loading-msg') }; }, { noStub: true });
    await run('camera refused', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="BALLOON"]').click(); await sleep(1500); const m = await p.locator('#camera-error').innerText().catch(() => ''); await shot(p, `${process.env.TAG}-camera-refused`); return { m, retry: await vis(p, '#camera-retry-btn') }; }, { init: () => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; } });
    await run('camera refused inside Instagram browser', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="BALLOON"]').click(); await sleep(1500); return { m: await p.locator('#camera-error').innerText().catch(() => '') }; }, { ctx: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0' }, init: () => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined }); } });
    await run('camera prompt never answered', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="BALLOON"]').click(); await sleep(4000); return { text: await p.locator('#loading-msg').innerText().catch(() => '') }; }, { init: () => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); } });
    await run('camera never sends a picture', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="BALLOON"]').click(); await sleep(14000); return { stuckOnLoading: await vis(p, '#loading-msg'), m: await p.locator('#camera-error').innerText().catch(() => '') }; }, { init: () => { HTMLMediaElement.prototype.play = () => new Promise(() => {}); } });
    await run('camera freezes mid-round (last picture stays)', async (p, s) => { await p.goto(s.url); await sleep(600); await startSolo(p, 'CLASSIC'); await sleep(1200); await p.evaluate(() => { const v = document.querySelector('.input_video'), t = v.srcObject.getVideoTracks()[0]; t.enabled = true; const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480; cv.getContext('2d').fillRect(0, 0, 9, 9); const st = cv.captureStream(0); v.srcObject = st; v.play(); setTimeout(() => { cv.getContext('2d').fillRect(9, 9, 50, 50); st.getVideoTracks()[0].requestFrame(); }, 150); }); await sleep(4500); const paused = await vis(p, '#come-back'), over = await vis(p, '#game-over-screen'); return { clockPaused: paused, roundEnded: over, scoreKeepsRunning: !paused && !over, score: await p.locator('#score').innerText().catch(() => '') }; });
    await run('switch apps on the results screen', async (p, s) => { await p.goto(s.url); await sleep(600); await startSolo(p, 'CLASSIC'); await sleep(1500); await blink(p); await p.locator('#game-over-screen').waitFor({ state: 'visible' }); await sleep(7000); const clip = await vis(p, '#clip-preview'); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }); await sleep(300); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }); await sleep(300); return { clipBefore: clip, resultsKept: await vis(p, '#game-over-screen'), clipKept: await vis(p, '#clip-preview') }; });
    await run('phone call during Balloon Pop', async (p, s) => { await p.goto(s.url); await sleep(600); await startSolo(p, 'BALLOON'); const until = Date.now() + 9000; while (Date.now() < until) { await blink(p, 140); await sleep(350); } const popped = await p.locator('#score').innerText(); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }); await sleep(400); return { popped, scoreShownAfter: await vis(p, '#game-over-screen') ? await p.locator('#final-score-val').innerText() : 'lost, back on home', cameraOn: await p.evaluate(() => !!document.querySelector('.input_video').srcObject) }; });
    await run('party player looks away for good at 5 s', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="PARTY"]').click(); await p.locator('input[name="party-game"][value="CLASSIC"]').check(); await p.locator('#party-names').fill('Ana\nBen'); await p.locator('#party-start-btn').click(); await p.locator('#party-go-btn').click(); await p.locator('#game-hud').waitFor({ state: 'visible', timeout: 20000 }); await sleep(5000); await set(p, { testFaces: 0 }); await p.locator('#game-over-screen').waitFor({ state: 'visible', timeout: 12000 }); const shown = await p.locator('#final-score-val').innerText(); await p.locator('#party-next-btn').click(); return { shown, recorded: await p.locator('#party-standings').innerText() }; });
    await run('corrupt saved data', async (p, s) => { await p.goto(s.url); await p.evaluate(() => { for (const k of ['blink_daily', 'blink_party', 'blink_lb_BALLOON', 'blink_best_BALLOON', 'blink_skin', 'blink_line']) localStorage.setItem(k, '{"players":[1],"x":'); }); await p.reload(); await sleep(700); await p.locator('#scoreboard-btn').click(); await sleep(200); const sb = await vis(p, '#scoreboard-options'); await p.locator('#scoreboard-back-btn').click(); await startSolo(p, 'DAILY_POP').catch(() => {}); return { scoreboard: sb, dailyPlays: await vis(p, '#game-hud') }; });
    await run('challenge link words', async (p, s) => { await p.goto(s.url + '#challenge=BS1-J-0-12340&skin=party'); await sleep(700); await shot(p, `${process.env.TAG}-challenge`); return { status: await p.locator('#challenge-status').innerText(), title: await p.locator('#challenge-banner-title').innerText() }; });
    await run('bad challenge link', async (p, s) => { await p.goto(s.url + '#challenge=<img src=x onerror=alert(1)>'); await sleep(600); return { status: await p.locator('#challenge-status').innerText() }; });
    await run('same daily balloons for two players of different skill', async (p, s) => { await p.goto(s.url); return await p.evaluate(async () => { const B = await import('/src/balloons.mjs'), D = await import('/src/daily.mjs'); const play = every => { const r = B.createBalloonRound({ random: D.dailyRandom('2026-12-22') }), xs = new Map(); let i = 0; for (let t = 0; t < 90000 && xs.size < 40; t += 16) { r.update(t); for (const b of r.balloons) { if (!xs.has(b.id)) xs.set(b.id, `${b.x.toFixed(2)}${b.color}${b.kind[0]}`); if (!b.poppedAt && b.y < .52 && (b.id % every || b.kind !== 'NORMAL')) r.blink(t); } if (r.over) break; } return [...xs.values()]; }; const a = play(1e9), c = play(9); let same = 0; while (same < Math.min(a.length, c.length) && a[same] === c[same]) same++; return { balloonsBeforeTheyDiffer: same, of: Math.min(a.length, c.length) }; }).catch(e => ({ e: e.message })); });
    await run('traveller flies west after today\'s daily', async (p, s) => { await p.goto(s.url); return await p.evaluate(async () => { const D = await import('/src/daily.mjs'); const st = { lastDay: '2026-12-22', streak: 9, longest: 9, bestDay: '2026-12-22', best: 12, plays: 9 }; return { card: D.dailyCardText(st, '2026-12-21') }; }).catch(e => ({ e: e.message })); });
    await run('screen kept awake while playing', async (p, s) => { await p.goto(s.url); await sleep(600); await startSolo(p, 'CLASSIC'); await sleep(500); return { asked: await p.evaluate(() => window.wl || 0) }; }, { init: () => { const o = navigator.wakeLock?.request.bind(navigator.wakeLock); if (o) navigator.wakeLock.request = (...a) => { window.wl = (window.wl || 0) + 1; return o(...a).catch(() => ({ release: async () => {}, addEventListener() {} })); }; } });
    await run('dark room', async (p, s) => { await p.goto(s.url); await sleep(600); await p.locator('[data-mode="CLASSIC"]').click(); await p.locator('#skin-pick-play').click(); await sleep(2500); return { tip: await vis(p, '#calibration-light-tip') }; }, { video: 'dark' });
    await run('real tracker, nobody in the dark', async (p, s) => { await p.goto(s.url); await sleep(4000); await p.locator('[data-mode="CLASSIC"]').click(); await p.locator('#skin-pick-play').click({ timeout: 30000 }); await sleep(17500); return { m: await p.locator('#camera-error').innerText().catch(() => '') }; }, { video: 'dark', noStub: true });
  },
  async screens() {
    const s = await serve(), b = await launch(null), tag = process.env.TAG;
    for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]]) {
      const c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: name === 'phone' }), page = await c.newPage(); await stub(page); page.on('dialog', d => d.accept());
      await page.goto(s.url); await sleep(900); await shot(page, `${tag}-${name}-home`, { fullPage: name === 'phone' });
      await startSolo(page, 'BALLOON'); await sleep(3300); await shot(page, `${tag}-${name}-balloon`); const until = Date.now() + 5000; while (Date.now() < until) { await blink(page, 140); await sleep(330); }
      await set(page, { testFaces: 0 }); await page.locator('#game-over-screen').waitFor({ state: 'visible', timeout: 25000 }); await sleep(6500); await shot(page, `${tag}-${name}-results`, { fullPage: name === 'phone' }); await set(page, { testFaces: 1 });
      if (name === 'phone') { await page.locator('#menu-btn').click(); await sleep(600); await page.locator('[data-mode="PARTY"]').click(); await sleep(300); await shot(page, `${tag}-phone-party-setup`); await page.goto(s.url); await sleep(500); await page.locator('[data-mode="BALLOON"]').click(); await page.locator('#skin-pick-play').waitFor({ state: 'visible' }); await sleep(500); await shot(page, `${tag}-phone-pick`);
        await page.locator('#skin-pick-play').click(); await page.locator('#calibration-screen').waitFor({ state: 'visible' }).catch(() => {}); await sleep(250); await shot(page, `${tag}-phone-calibrate`);
        await page.goto(s.url); await sleep(500); await page.locator('[data-mode="PARTY"]').click(); await page.locator('#party-names').fill('Ana\nBen'); await page.locator('#party-start-btn').click(); await sleep(400); await shot(page, `${tag}-phone-party-turn`);
        await page.locator('#party-go-btn').click(); await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 20000 }); await sleep(3000); await shot(page, `${tag}-phone-party-balloon`);
        await page.goto(s.url); await sleep(500); await page.evaluate(() => { document.documentElement.style.fontSize = '130%'; }); await sleep(200); await shot(page, `${tag}-phone-bigtext-home`, { fullPage: true }); }
      else { await page.setViewportSize({ width: 1024, height: 768 }); await page.goto(s.url); await sleep(600); await shot(page, `${tag}-tablet-home`); }
      await c.close();
    }
    await b.close(); await s.close();
  },
  async live() {
    const b = await launch(null);
    for (const u of ['https://www.playblinkstop.com/', 'https://playblinkstop.com/']) {
      const c = await b.newContext(phone), page = await c.newPage(); const errs = [], bad = []; let bytes = 0; page.on('pageerror', e => errs.push(e.message)); page.on('response', r => { if (r.status() >= 400) bad.push(r.url() + ' ' + r.status()); });
      const cdp = await c.newCDPSession(page); await cdp.send('Network.enable'); cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; });
      const t0 = Date.now(); await page.goto(u, { waitUntil: 'commit' }); await page.waitForFunction(() => /Daily #\d+/.test(document.querySelector('#daily-card')?.textContent || ''), null, { timeout: 30000 }); const ready = Date.now() - t0;
      await page.waitForFunction(() => /ready/i.test(document.querySelector('#eye-tracking-status')?.textContent || ''), null, { timeout: 30000 }).catch(() => errs.push('tracker not ready'));
      out(`live ${u}`, { endsAt: page.url(), buttonsWorkMs: ready, trackerReadyMs: Date.now() - t0, pageMB: +(bytes / 1048576).toFixed(2), errs, bad }); await c.close();
    }
    await b.close();
  },
};
(async () => { for (const k of Object.keys(T)) { if (only && !only.includes(k)) continue; try { await T[k](); } catch (e) { out(k, 'LAB ERROR ' + e.stack.split('\n').slice(0, 3).join(' | ')); } } process.exit(0); })();
