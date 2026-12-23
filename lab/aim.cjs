// The real eye tracker on a made-up 3D head with a known turn, tilt, place and blinks.
const { createServer } = require('node:http'); const { readFile } = require('node:fs/promises'); const path = require('node:path');
const APP = path.resolve(process.env.APP); const { chromium } = require(path.join(APP, 'node_modules/playwright'));
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm' };
const server = createServer(async (req, res) => { try { const p = new URL(req.url, 'http://x').pathname; if (p === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<script src="/head.js"></script><script src="/vendor/face_mesh/face_mesh.js"></script>'); } if (p.includes('..')) throw 0; const f = p === '/head.js' ? path.join(__dirname, 'head.js') : path.join(APP, 'www', p); const b = await readFile(f); res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); } });
const still = (n, o = {}) => Array.from({ length: n }, () => ({ ...o }));
const sweep = (key, a, b, n) => Array.from({ length: n }, (_, i) => ({ [key]: a + (b - a) * i / (n - 1) }));
const BLINK = [1, .7, .15, .02, .02, .3, .75, 1];
const blinks = (o, n = 5) => Array.from({ length: n }, () => [...still(10, { ...o, open: 1 }), ...BLINK.map(open => ({ ...o, open }))]).flat();
const SETS = {
  still: still(70), yaw: [...still(12, { yaw: 0 }), ...sweep('yaw', 0, 20, 30), ...sweep('yaw', 20, -20, 60), ...sweep('yaw', -20, 0, 30)],
  pitch: [...still(12, { pitch: 0 }), ...sweep('pitch', 0, 16, 26), ...sweep('pitch', 16, -16, 52), ...sweep('pitch', -16, 0, 26)],
  fast: [...still(12), ...sweep('yaw', 0, 14, 7), ...still(12, { yaw: 14 }), ...sweep('yaw', 14, -14, 9), ...still(12, { yaw: -14 }), ...sweep('yaw', -14, 0, 6), ...sweep('pitch', 0, 12, 6), ...still(12, { pitch: 12 }), ...sweep('pitch', 12, -12, 9), ...still(12, { pitch: -12 })],
  blink0: blinks({}), blinkYaw: blinks({ yaw: 13 }), blinkDown: blinks({ pitch: 11 }), blinkUp: blinks({ pitch: -11 }), blinkLeftUp: blinks({ yaw: -13, pitch: -9 }),
  hand: Array.from({ length: 120 }, (_, i) => { const t = i / 30; return { dx: 9 * Math.sin(t * 2.1) + 3 * Math.sin(t * 9), dy: 8 * Math.sin(t * 1.7 + 1) + 3 * Math.sin(t * 8), roll: 3 * Math.sin(t * 1.3), dz: 15 * Math.sin(t * 1.1) }; }),
  smile: [...still(12), ...sweep('smile', 0, 1, 8), ...still(12, { smile: 1 })], close: blinks({ dz: -110 }, 3), far: blinks({ dz: 250 }, 3),
};
(async () => { await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--enable-unsafe-swiftshader'] }); const page = await browser.newPage(); page.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await page.goto(`http://localhost:${server.address().port}/`); await page.waitForFunction(() => window.FaceMesh && window.labHead);
  await page.evaluate(async () => { const m = window.mesh = new FaceMesh({ locateFile: f => `/vendor/face_mesh/${f}` }); m.setOptions({ maxNumFaces: 2, refineLandmarks: true, minDetectionConfidence: .5, minTrackingConfidence: .5 }); m.onResults(r => { window.last = r.multiFaceLandmarks?.[0] || null; }); await m.initialize(); window.clockMs = 1000; const c = window.cv = document.createElement('canvas'); c.width = 480; c.height = 640; });
  const KEEP = [1, 4, 5, 45, 275, 234, 93, 127, 454, 323, 356, 10, 152, 168, 6, 33, 160, 158, 133, 153, 144, 362, 385, 387, 263, 373, 380, 61, 291, 13, 14];
  console.log('LAB KEEP', JSON.stringify(KEEP));
  for (const [name, frames] of Object.entries(SETS)) { const t0 = Date.now();
    const rows = await page.evaluate(async ([frames, KEEP]) => { const ctx = cv.getContext('2d'); const out = []; mesh.reset?.(); let k = 0; for (const f of [...Array(6).fill({ ...frames[0] }), ...frames]) { const o = { yaw: 0, pitch: 0, roll: 0, open: 1, noise: 7, seed: 1 + k * 7919, ...f }; ctx.putImageData(new ImageData(labHead.render(480, 640, o), 480, 640), 0, 0); clockMs += 33; window.last = null; await mesh.send({ image: cv }, clockMs); if (k++ >= 6) out.push(last ? KEEP.flatMap(i => [last[i].x, last[i].y, last[i].z].map(v => Math.round(v * 1e5))) : null); } return out; }, [frames, KEEP]);
    rows.forEach((r, i) => console.log(`ROW ${name} ${i} ${JSON.stringify({ yaw: 0, pitch: 0, open: 1, ...frames[i] })} ${r ? r.join(',') : 'none'}`)); console.log('LAB', name, rows.length, Date.now() - t0, 'ms'); }
  await browser.close(); process.exit(0); })();
