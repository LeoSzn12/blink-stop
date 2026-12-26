// The eye tracker (MediaPipe) is about 10 MB of code and data that takes a while to start.
// It is started once per visit and reused by every round, instead of once per round: rounds
// begin sooner and a long party doesn't fill the phone's memory. If the engine breaks (it
// throws, or stops answering, for example after the phone took its graphics memory back in
// the background) it is thrown away and the next picture starts a fresh one.
export const EMPTY_SENDS_LIMIT = 10; // this many pictures in a row without any answer: broken
export const MAX_RESTARTS = 3;       // give up on a round after this many fresh starts

export function createTracker({ make, close = mesh => mesh.close() }) {
    let mesh = null, refined = null, sending = null, emptySends = 0, restarts = 0, delivered = false;

    function retire(old) {
        // Never close an engine that is still busy with a picture: send() closes it after.
        if (!old || old === sending) return;
        Promise.resolve().then(() => close(old)).catch(error => console.warn('Eye tracker close failed:', error));
    }
    function drop() {
        const old = mesh;
        mesh = null; refined = null; emptySends = 0;
        retire(old);
    }
    return {
        get mesh() { return mesh; },
        get refined() { return refined; },
        get restarts() { return restarts; },
        get broken() { return restarts > MAX_RESTARTS; },
        // refine: the detailed eye model (solo) or the lighter one (two faces, slow phones).
        use(refine) {
            if (!mesh) mesh = make(refine);
            else if (refined !== refine) mesh.setOptions({ refineLandmarks: refine });
            refined = refine;
            return mesh;
        },
        startRound() { restarts = 0; emptySends = 0; },
        // Called from the engine's result callback, so send() knows it answered.
        noteResult() { delivered = true; },
        async send(image, refine) {
            const current = this.use(refine);
            sending = current;
            delivered = false;
            try {
                await current.send({ image });
                emptySends = delivered ? 0 : emptySends + 1;
                if (emptySends >= EMPTY_SENDS_LIMIT && current === mesh) { restarts++; drop(); }
            } catch (error) {
                if (current === mesh) { restarts++; drop(); }
                throw error;
            } finally {
                sending = null;
                if (current !== mesh) retire(current);
            }
        },
        drop,
    };
}

// Resolves like the promise, or rejects with the given error name after ms.
export function withTimeout(promise, ms, name = 'TimeoutError', schedule = setTimeout, cancel = clearTimeout) {
    let timer;
    const late = new Promise((_, reject) => {
        timer = schedule(() => reject(Object.assign(new Error(`${name} after ${ms} ms`), { name })), ms);
    });
    return Promise.race([promise, late]).finally(() => cancel(timer));
}

// A camera can freeze without saying so (a call banner, Control Center): the page keeps the
// last picture, and scoring it would count as eyes held open. A live camera is never exactly
// the same twice, even pointed at a wall, so two identical small copies mean it is frozen.
// Some keep delivering that same picture over and over, so still() watches for that too: a real
// face and a real camera are never pixel for pixel the same for two seconds.
export const STILL_LIMIT = 4;
const samePicture = (a, b) => a !== null && a.length === b.length && a.every((v, i) => v === b[i]);
export function createFreezeCheck({ quietMs = 600 } = {}) {
    let previous = null, lastSeen = null, repeats = 0;
    return {
        reset() { previous = null; lastSeen = null; repeats = 0; },
        // Ask about twice a second, whether or not pictures are arriving.
        still(sample) {
            const now = sample();
            if (!now) return false;
            repeats = samePicture(lastSeen, now) ? repeats + 1 : 0;
            lastSeen = now;
            return repeats >= STILL_LIMIT;
        },
        // quiet: ms since the camera last delivered a picture; sample: () => small pixel copy.
        frozen(quiet, sample, muted = false) {
            if (muted) return true;
            if (!(quiet > quietMs)) { previous = null; return false; }
            const now = sample();
            if (!now) return false;
            const same = samePicture(previous, now);
            previous = now;
            return same;
        },
    };
}

// The tracker never says how much of its download has arrived. Two files are nearly all of it, so
// while a first visit loads they are counted as they come in: onArrived gets 0 to 1. The engine
// itself is fetched here and handed over whole, so nothing is downloaded twice, and if that
// fails the tracker's own way of fetching takes over. The answer puts everything back.
export const TRACKER_FILES = { '_wasm_bin.wasm': 6161697, '_packed_assets.data': 3986256 };
export function countDownload(win, onArrived, files = TRACKER_FILES) {
    const ends = Object.keys(files), total = ends.reduce((sum, end) => sum + files[end], 0), arrived = {}, saved = new Map();
    const fileOf = url => { const path = String(url?.url || url).split('?')[0]; return path.includes('vendor/face_mesh/') ? ends.find(end => path.endsWith(end)) : undefined; };
    const Request = win.XMLHttpRequest, ownFetch = win.fetch;
    if (typeof Request !== 'function' || typeof ownFetch !== 'function' || typeof win.Response !== 'function') return () => {};
    const ownOpen = Request.prototype.open;
    const note = (end, bytes) => {
        arrived[end] = Math.max(arrived[end] || 0, Math.min(bytes, files[end]));
        onArrived(ends.reduce((sum, name) => sum + (arrived[name] || 0), 0) / total);
    };
    const open = function (method, url, ...rest) {
        const end = fileOf(url);
        if (end) {
            this.addEventListener('progress', event => note(end, event.loaded));
            this.addEventListener('load', () => { if (this.status < 400) note(end, files[end]); });
        }
        return ownOpen.call(this, method, url, ...rest);
    };
    const download = url => new Promise((resolve, reject) => {
        const request = new Request();
        request.open('GET', url, true);
        request.responseType = 'arraybuffer';
        request.onload = () => (request.status === 200 && request.response ? resolve(request.response) : reject(new Error(`Status ${request.status}`)));
        request.onerror = () => reject(new Error('Download failed'));
        request.send();
    });
    const fetch = function (input, init) {
        if (!fileOf(input)?.endsWith('.wasm')) return ownFetch.call(win, input, init);
        const url = String(input?.url || input);
        if (!saved.has(url)) saved.set(url, download(url));
        return saved.get(url).then(
            data => new win.Response(data, { status: 200, headers: { 'Content-Type': 'application/wasm' } }),
            () => ownFetch.call(win, input, init));
    };
    Request.prototype.open = open;
    win.fetch = fetch;
    onArrived(0);
    return () => {
        saved.clear();
        if (Request.prototype.open === open) Request.prototype.open = ownOpen;
        if (win.fetch === fetch) win.fetch = ownFetch;
    };
}
