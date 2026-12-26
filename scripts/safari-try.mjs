// Loads the built game in this Mac's own Safari and says whether the eye tracker starts, how the
// bar moves and how many times the engine is downloaded.
import { spawn } from 'node:child_process';
import { createServer, request as ask } from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { serveBuiltWeb } from '../tests/helpers/web-server.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const site = await serveBuiltWeb();
// A slow line in front of the site: 1.5 MB a second for the tracker's files.
const asked = [];
const slow = createServer((req, res) => /\.wasm|\.data/.test(req.url) ? packed(req, res) : ask(new URL(req.url, site.url), up => {
    if (/\.wasm|\.data/.test(req.url)) asked.push(req.url.split('/').at(-1));
    res.writeHead(up.statusCode, { ...up.headers });
    up.on('data', async chunk => { up.pause(); for (let i = 0; i < chunk.length; i += 30000) { res.write(chunk.subarray(i, i + 30000)); if (/face_mesh/.test(req.url)) await sleep(20); } up.resume(); });
    up.on('end', () => { const done = () => (up.isPaused() ? setTimeout(done, 20) : setTimeout(() => res.end(), 100)); done(); });
}).end());
// Squeezed like the live site sends it.
async function packed(req, res) {
    asked.push(req.url.split('/').at(-1));
    const body = gzipSync(readFileSync(new URL(`../www${req.url}`, import.meta.url)));
    res.writeHead(200, { 'content-type': req.url.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', 'content-encoding': 'gzip', 'content-length': body.length, 'cache-control': 'public, max-age=604800' });
    for (let i = 0; i < body.length; i += 30000) { res.write(body.subarray(i, i + 30000)); await sleep(60); }
    res.end();
}
await new Promise(r => slow.listen(8123, '127.0.0.1', r));
spawn('safaridriver', ['-p', '4455'], { stdio: 'inherit' }); await sleep(2000);
const wd = async (method, path, body) => { const r = await fetch(`http://127.0.0.1:4455${path}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const v = (await r.json()).value; if (v?.error) throw new Error(v.message); return v; };
const { sessionId, capabilities } = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
console.log('Safari', capabilities.browserVersion);
const js = script => wd('POST', `/session/${sessionId}/execute/sync`, { script, args: [] });
await wd('POST', `/session/${sessionId}/url`, { url: 'http://127.0.0.1:8123/' });
const said = []; let ready = false;
for (let i = 0; i < 160 && !ready; i++) {
    const text = await js("return document.getElementById('eye-tracking-status').textContent;");
    if (text && text !== said.at(-1)) said.push(text);
    ready = /ready\. Pick/.test(text); await sleep(500);
}
console.log(said.join('\n')); console.log('downloads:', asked.join(', '));
console.log('fetch put back:', await js("return /native code/.test(fetch.toString());"), '| WebGL:', await js("return !!document.createElement('canvas').getContext('webgl2');"));
await wd('DELETE', `/session/${sessionId}`);
console.log(ready && asked.filter(n => n.endsWith('.wasm')).length === 1 ? 'SAFARI WORKED' : 'SAFARI BROKE');
process.exit(0);
