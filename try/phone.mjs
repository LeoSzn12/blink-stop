// Opens the game in a real Safari (the iPhone simulator's, or this Mac's) and says whether it started.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [where, what] = process.argv.slice(2); // phone|mac, live|update
const PORT = 4455;
spawn('safaridriver', ['-p', String(PORT)], { stdio: 'inherit' }); await sleep(2500);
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
    let dir = 'old', wait = 0, asked = [];
    createServer(async (req, res) => {
        const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html', from = dir;
        if (wait) await sleep(wait * (0.5 + Math.random()));
        try { const body = await readFile(path.join(from, 'www', name)); asked.push(`${from}:${name}`); res.writeHead(200, { ...headers, 'Content-Type': types[name.split('.').at(-1)] || 'application/octet-stream', 'Cache-Control': name.startsWith('vendor/face_mesh/') ? 'public, max-age=604800' : 'public, max-age=0, must-revalidate' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(8123, '127.0.0.1');
    const url = 'http://localhost:8123/';
    for (const ms of [0, 60, 250, 700]) for (let round = 1; round <= 3; round++) {
        const label = `${ms} ms a file, round ${round}`;
        dir = 'old'; wait = 0; await b.go(url);
        await b.later("const done = arguments[0]; (async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); sessionStorage.clear(); done(1); })()");
        await b.go(url); for (let i = 0; i < 40; i++) { const s = await b.later(STATE); if (s.caches?.length > 1 && s.controlled) break; await sleep(1000); }
        await b.go(url); await sleep(1500); const before = await b.later(STATE); if (!before.ready) say(`${label}, old version`, before);
        await b.js('sessionStorage.clear()'); await b.go('about:blank');
        dir = 'new'; wait = ms; asked = []; await b.go(url); let bad = null, last;
        for (let i = 0; i < 24; i++) { await sleep(700); try { last = await b.later(STATE); } catch (e) { last = { failed: String(e) }; continue; } if (!last.ready && last.why) bad ||= { ...last, at: (i + 1) * .7 }; }
        say(`${label}, first open after the update (controlled before: ${before.controlled}, new page: ${last.bar})`, last); if (bad) console.log('  WAS NOT READY', JSON.stringify(bad), '\n  SERVED', asked.slice(0, 20).join(' '));
        await b.go(url); await sleep(3000); say(`${label}, second open`, await b.later(STATE));
    }
}
await b.end().catch(() => {}); process.exit(0);
