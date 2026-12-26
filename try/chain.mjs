// Opens the game in a real Safari (the iPhone simulator's, or this Mac's) and says whether it started.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [where, ...chains] = process.argv.slice(2);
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
    const headers = Object.fromEntries(JSON.parse(await readFile('vercel.json', 'utf8')).headers[0].headers.map(h => [h.key, h.value]));
    const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', svg: 'image/svg+xml', txt: 'text/plain' };
    let dir = 'old', slow = () => 0, broke = false, asked = [];
    createServer(async (req, res) => {
        const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html', from = dir;
        const ms = slow(name); if (ms > 0) await sleep(ms); if (ms < 0 && !broke) { broke = true; req.socket.destroy(); return; }
        try { let body; if (from === 'live') { const r = await fetch(`https://www.playblinkstop.com/${name}`); if (!r.ok) throw r.status; body = Buffer.from(await r.arrayBuffer()); } else body = await readFile(path.join(from, 'www', name)); asked.push(`${from}:${name}`); res.writeHead(200, { ...headers, 'Content-Type': types[name.split('.').at(-1)] || 'application/octet-stream', 'Cache-Control': name.startsWith('vendor/face_mesh/') ? 'public, max-age=604800' : 'public, max-age=0, must-revalidate' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(8123, '127.0.0.1');

const url = 'http://localhost:8123/';
const speeds = { quick: () => 0, weak: () => (Math.random() < .3 ? 5500 : 300) };
let bad = 0;
for (const chain of chains) for (const speed of Object.keys(speeds)) {
    const [first, ...rest] = chain.split('-'), b = await browser();
    try {
        dir = first; slow = () => 0; await b.go(url);
        for (let i = 0; i < 40; i++) { const s = await b.later(CALM); if (s.caches?.length > 1 && s.controlled) break; await sleep(1000); }
        await b.go(url); await sleep(2500); const start = await b.later(CALM); console.log(`\n${chain}, ${speed}: ${first} ${start.ready ? 'started' : 'NOT STARTED'}`);
        for (const next of rest) {
            await b.js('sessionStorage.clear()'); await b.go('about:blank'); dir = next; slow = speeds[speed];
            for (let open = 1; open <= 3; open++) {
                if (open === 1 || open === 3) await b.go(url); else await b.reload();
                const seen = []; for (let i = 0; i < (speed === 'weak' ? 26 : 12); i++) { try { const s = await b.later(CALM), line = s.ready ? 'started' : s.note ? 'NOTE SHOWN' : 'loading'; if (line !== seen.at(-1)) seen.push(line); } catch { seen.push('?'); } await sleep(900); }
                const s = await b.later(STATE), version = s.main || await b.js("return [...document.scripts].find(x => /main\\.js/.test(x.src)).src"); const ok = s.ready && !s.note;
                if (!ok && next !== 'new') bad++;
                console.log(`  ${ok ? 'STARTED' : 'NOT STARTED'} ${next}, open ${open}${open === 2 ? ' (reload)' : ''}: ${seen.join(' > ')} | ${version.replace(url, '')} | ${s.look} ${s.why || ''}`);
            }
        }
    } catch (e) { bad++; console.log('  STOPPED', String(e).slice(0, 200)); }
    await b.end().catch(() => {}); await sleep(1500);
}
console.log(bad ? `\n${bad} BAD` : '\nALL GOOD'); process.exit(0);
