import test from 'node:test';
import assert from 'node:assert/strict';
import { countDownload } from '../src/tracker.mjs';

const files = { '_wasm_bin.wasm': 600, '_packed_assets.data': 400 };
const WASM = 'vendor/face_mesh/face_mesh_solution_simd_wasm_bin.wasm', DATA = 'vendor/face_mesh/face_mesh_solution_packed_assets.data';
function page() {
    const requests = [];
    class XMLHttpRequest {
        constructor() { this.listeners = {}; this.status = 0; requests.push(this); }
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
        open(method, url) { this.url = url; }
        send() {}
        progress(loaded) { this.listeners.progress?.forEach(fn => fn({ loaded })); }
        finish(status, response) { this.status = status; this.response = response; this.listeners.load?.forEach(fn => fn({})); this.onload?.(); }
    }
    const fetched = [];
    return { requests, fetched, XMLHttpRequest, Response, fetch: async url => { fetched.push(url); return new Response('own'); } };
}

test('the first download is counted from both big files, and each is fetched once', async () => {
    const win = page(), seen = [];
    const stop = countDownload(win, part => seen.push(part), files);
    assert.deepEqual(seen, [0]);
    const engine = win.fetch(WASM), data = new win.XMLHttpRequest();
    data.open('GET', DATA);
    win.requests[0].progress(300);
    assert.equal(seen.at(-1), .3);
    data.progress(200);
    assert.equal(seen.at(-1), .5);
    data.finish(200, new ArrayBuffer(8));
    assert.equal(seen.at(-1), .7);
    win.requests[0].finish(200, new Uint8Array([1, 2, 3]).buffer);
    assert.equal(seen.at(-1), 1);
    const answer = await engine;
    assert.equal(answer.headers.get('content-type'), 'application/wasm');
    assert.deepEqual([...new Uint8Array(await answer.arrayBuffer())], [1, 2, 3]);
    // The tracker asks again if its fast start-up fails: it gets the same copy, not a new download.
    assert.equal((await (await win.fetch(WASM)).arrayBuffer()).byteLength, 3);
    assert.equal(win.requests.length, 2);
    assert.deepEqual(win.fetched, []);
    stop();
});

test('a failed count falls back to the ordinary download, and other requests are left alone', async () => {
    const win = page(), own = win.fetch, ownOpen = win.XMLHttpRequest.prototype.open;
    const stop = countDownload(win, () => {}, files);
    const engine = win.fetch(WASM);
    win.requests[0].onerror();
    assert.equal(await (await engine).text(), 'own');
    await win.fetch('service-worker.js');
    assert.deepEqual(win.fetched, [WASM, 'service-worker.js']);
    stop();
    assert.equal(win.fetch, own);
    assert.equal(win.XMLHttpRequest.prototype.open, ownOpen);
});

test('a browser without the parts it needs just loads as before', () => {
    assert.equal(typeof countDownload({}, () => { throw new Error('nothing to count'); }, files), 'function');
});
