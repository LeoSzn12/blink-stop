// Nobody touches the screen during a staring game, so phones dim and lock it after 30 to 60
// seconds. While a game is on, ask the phone to keep the screen lit (where supported).
export function createWakeLock(nav = globalThis.navigator) {
    let lock = null, wanted = false, asking = false;
    async function ask() {
        if (!wanted || lock || asking || typeof nav?.wakeLock?.request !== 'function') return;
        asking = true;
        try {
            const got = await nav.wakeLock.request('screen');
            if (!wanted) { got.release?.().catch?.(() => {}); return; }
            lock = got;
            // The phone drops it whenever the page is hidden; the next round asks again.
            got.addEventListener?.('release', () => { if (lock === got) lock = null; });
        } catch { /* low battery mode or not allowed: the game still works */ }
        finally { asking = false; }
    }
    return {
        get held() { return !!lock; },
        on() { wanted = true; return ask(); },
        off() {
            wanted = false;
            const old = lock;
            lock = null;
            try { old?.release?.()?.catch?.(() => {}); } catch { /* already gone */ }
        },
    };
}
