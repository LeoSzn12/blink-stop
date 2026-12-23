// Nobody touches the screen during a staring game, so phones dim and lock it after 30 to 60
// seconds. While a game is on, ask the phone to keep the screen lit (where supported).
// The iPhone app has its own switch for it (KeepAwakePlugin in AppDelegate.swift), because
// iOS can refuse a page's request inside an app. Everywhere else the browser's lock is used.
export function createWakeLock(nav = globalThis.navigator, app = globalThis.window?.Capacitor) {
    let lock = null, wanted = false, asking = false;
    const inApp = () => (app?.isNativePlatform?.() && app.isPluginAvailable?.('KeepAwake') ? app.Plugins?.KeepAwake : null);
    let appOn = false;
    async function tellApp(on) {
        const plugin = inApp();
        if (!plugin) return false;
        try { await plugin.set({ on }); appOn = on; return true; } catch { return false; }
    }
    // If iOS had to restart the page mid-game, the switch may still be on from before.
    if (inApp()) tellApp(false);
    async function ask() {
        if (inApp() && await tellApp(true)) { if (!wanted) await tellApp(false); return; }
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
        get held() { return !!lock || appOn; },
        on() { wanted = true; return ask(); },
        off() {
            wanted = false;
            const old = lock;
            lock = null;
            try { old?.release?.()?.catch?.(() => {}); } catch { /* already gone */ }
            tellApp(false);
        },
    };
}
