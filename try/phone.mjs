// Opens the game in a real Safari (the iPhone simulator's, or this Mac's) and says whether it started.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [where, what] = process.argv.slice(2); // phone|mac, live|update
const PORT = 4455;
spawn('safaridriver', ['-p', String(PORT)], { stdio: 'inherit' }); for (let i = 0; i < 60; i++) { await sleep(1000); if (await fetch(`http://127.0.0.1:${PORT}/status`).then(() => true, () => false)) break; }
const wd = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const v = (await r.json()).value; if (v?.error) throw new Error(`${v.error}: ${v.message}`); return v; };
async function browser() {
    const caps = where === 'phone' ? { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone' } : { browserName: 'safari' };
    const { sessionId, capabilities } = await wd('POST', '/session', { capabilities: { alwaysMatch: caps } });
    console.log('BROWSER', capabilities.browserName, capabilities.browserVersion, capabilities.platformName, capabilities['safari:deviceName'] || '');
    const at = `/session/${sessionId}`;
    return { go: url => wd('POST', `${at}/url`, { url }), reload: () => wd('POST', `${at}/refresh`, {}), end: () => wd('DELETE', at),
        js: (script, args = []) => wd('POST', `${at}/execute/sync`, { script, args }),
        later: script => wd('POST', `${at}/execute/async`, { script, args: [] }),
        shot: async name => writeFile(`${name}.png`, Buffer.from(await wd('GET', `${at}/screenshot`), 'base64')) };
}
const STATE = `const done = arguments[arguments.length - 1]; (async () => {
    const out = { ready: document.documentElement.dataset.ready || '', note: !document.getElementById('boot-problem')?.classList.contains('hidden'), look: document.body.className, daily: document.getElementById('daily-card')?.innerText.replace(/\\s+/g, ' ').slice(0, 60),
        controlled: !!navigator.serviceWorker?.controller, caches: window.caches ? await caches.keys() : [], status: document.getElementById('eye-tracking-status')?.textContent, bar: !!document.getElementById('loading-download') };
    if (!out.ready) { const main = [...document.scripts].find(s => /main\\.js/.test(s.src)); out.main = main?.src; try { await import(main.src); out.why = 'imports fine now'; } catch (e) { out.why = String(e); } }
    done(out); })().catch(e => done({ failed: String(e) }));`;
const CALM = STATE.replace('if (!out.ready)', 'if (false)');
const say = (label, s) => console.log(s.ready && !s.note ? 'STARTED' : 'NOT STARTED', label, JSON.stringify(s));
const b = await browser();
if (what === 'live') {
    const url = 'https://www.playblinkstop.com/';
    await b.go(url); for (const t of [2, 8, 20]) { await sleep(t === 2 ? 2000 : t === 8 ? 6000 : 12000); say(`first visit after ${t} s`, await b.later(STATE)); }
    await b.shot('first');
    for (let i = 1; i <= 4; i++) { await b.reload(); await sleep(8000); say(`reload ${i}`, await b.later(STATE)); }
    await b.go('https://playblinkstop.com/'); await sleep(8000); say('plain address', await b.later(STATE));
    await b.shot('last');
} else {
    // The same address serves the version before the three fixes, then the version with them.
    const headers = Object.fromEntries(JSON.parse(await readFile('vercel.json', 'utf8')).headers[0].headers.map(h => [h.key, h.value]));
    const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', svg: 'image/svg+xml', txt: 'text/plain' };
    let dir = 'old', slow = () => 0, broke = false, asked = [];
    createServer(async (req, res) => {
        const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html', from = dir;
        const ms = slow(name); if (ms > 0) await sleep(ms); if (ms < 0 && !broke) { broke = true; req.socket.destroy(); return; }
        try { const body = await readFile(path.join(from, 'www', name)); asked.push(`${from}:${name}`); res.writeHead(200, { ...headers, 'Content-Type': types[name.split('.').at(-1)] || 'application/octet-stream', 'Cache-Control': name.startsWith('vendor/face_mesh/') ? 'public, max-age=604800' : 'public, max-age=0, must-revalidate' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(8123, '127.0.0.1');
    const url = 'http://localhost:8123/';
    // Each file is slowed on its own, the way a weak connection does: most arrive quickly, some take seconds.
    const newVersion = process.argv[5] || 'new';
    for (const [label, delay] of [['quick connection', () => 0], ['1 s a file', () => 600 + Math.random() * 800], ['some files over 4 s', () => (Math.random() < .3 ? 5500 : 300)], ['some files over 4 s, again', () => (Math.random() < .3 ? 5500 : 300)], ['one file breaks', name => (name === 'src/pointGames.mjs' ? -1 : 100)]]) {
        dir = 'old'; slow = () => 0; await b.go(url);
        await b.later("const done = arguments[0]; (async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); sessionStorage.clear(); done(1); })()");
        await b.go(url); for (let i = 0; i < 40; i++) { const s = await b.later(STATE); if (s.caches?.length > 1 && s.controlled) break; await sleep(1000); }
        await b.go(url); await sleep(2500); const before = await b.later(CALM);
        await b.js('sessionStorage.clear()'); await b.go('about:blank'); await sleep(500);
        dir = newVersion; slow = delay; broke = false; asked = []; await b.go(url);
        // Look without touching: asking for main.js again could change what happens.
        const seen = []; for (let i = 0; i < 30; i++) { try { const s = await b.later(CALM), line = `${s.ready ? 'started' : s.note ? 'NOTE SHOWN' : 'loading'}${s.controlled ? '' : ' (no saved copy in charge)'}`; if (line !== seen.at(-1)?.split(': ')[1]) seen.push(`${(i * .8).toFixed(1)} s: ${line}`); } catch (e) { seen.push(String(e).slice(0, 60)); } await sleep(800); }
        const last = await b.later(STATE); say(`FROM ${process.argv[4]}, ${label}: ${seen.join(', ')}`, { ...last, controlledBefore: before.controlled }); if (!last.ready || last.note) await b.shot('last');
        if (!last.ready) { await b.js("document.getElementById('boot-reload').click()"); await sleep(9000); say(`FROM ${process.argv[4]}, ${label}: after pressing Reload`, await b.later(STATE)); }
    }
}
await b.end().catch(() => {}); process.exit(0);
