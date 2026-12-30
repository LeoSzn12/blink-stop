// One saved copy per version of the site. The build writes the version here, from the content
// of every file below (scripts/stamp-version.mjs), so a deploy can never forget to change it.
const BUILD = 'dev';
const CACHE_NAME = `blink-stop-${BUILD}`;
// The 10 MB face model rarely changes, so it lives in its own cache: app updates
// re-download only the small files, not the model. Bump only when vendor/face_mesh changes.
const MODEL_CACHE = 'blink-stop-model-v1';
const MODEL_SHARED = [
    './vendor/face_mesh/face_mesh.js',
    './vendor/face_mesh/face_mesh.binarypb',
    './vendor/face_mesh/face_mesh_solution_packed_assets.data',
    './vendor/face_mesh/face_mesh_solution_packed_assets_loader.js',
];
// The engine comes in two builds and a phone only ever uses one: the fast one (SIMD, every
// iPhone since iOS 16.4) or the plain one. Saving both cost every visitor 6 MB for nothing.
const MODEL_FAST = [
    './vendor/face_mesh/face_mesh_solution_simd_wasm_bin.data',
    './vendor/face_mesh/face_mesh_solution_simd_wasm_bin.js',
    './vendor/face_mesh/face_mesh_solution_simd_wasm_bin.wasm',
];
const MODEL_PLAIN = [
    './vendor/face_mesh/face_mesh_solution_wasm_bin.js',
    './vendor/face_mesh/face_mesh_solution_wasm_bin.wasm',
];
// The same tiny test program the tracker itself uses to choose.
function fastEngine() {
    try {
        return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
    } catch { return false; }
}
const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './privacy.html',
    './tos.html',
    './support.html',
    './notices.html',
    './licenses/MediaPipe.txt',
    './licenses/Capacitor.txt',
    './licenses/Filesystem.txt',
    './licenses/Share.txt',
    './licenses/Haptics.txt',
    './licenses/Synapse.txt',
    './how-to-play.html',
    './src/style.css',
    './src/main.js',
    './src/blinkDetection.js',
    './src/gameRules.mjs',
    './src/inference.mjs',
    './src/leaderboard.mjs',
    './src/cameraHelp.mjs',
    './src/roundLifecycle.mjs',
    './src/share.mjs',
    './src/social.mjs',
    './src/scoreCard.mjs',
    './src/skins.mjs',
    './src/versus.mjs',
    './src/party.mjs',
    './src/reel.mjs',
    './src/balloons.mjs',
    './src/flash.mjs',
    './src/beat.mjs',
    './src/pump.mjs',
    './src/race.mjs',
    './src/look.mjs',
    './src/rush.mjs',
    './src/pointGames.mjs',
    './src/arcade.mjs',
    './src/aim.mjs',
    './src/sharpeye.mjs',
    './src/ninja.mjs',
    './src/duo.mjs',
    './src/safe.mjs',
    './src/midnight.mjs',
    './src/feedback.mjs',
    './src/appBanner.mjs',
    './src/clip.mjs',
    './src/surprise.mjs',
    './src/deviceActions.mjs',
    './src/clearData.mjs',
    './src/localData.mjs',
    './src/daily.mjs',
    './src/debugTrace.mjs',
    './src/tracker.mjs',
    './src/wakeLock.mjs',
    './src/boot.js',
    './vendor/native.js',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/play-qr.svg',
    './apple-touch-icon.png',
    './src/audioManager.js',
    './manifest.json'
];

// A new version takes over straight away instead of waiting for every tab to close,
// which on phones can be never. The page reloads itself at the menu when that happens.
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(Promise.all([
        // Always ask the server whether each file is current: a stale one must not get in.
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS_TO_CACHE.map(url => new Request(url, { cache: 'no-cache' })))),
        // Fetch only model files this device doesn't already have.
        caches.open(MODEL_CACHE).then(async cache => {
            const missing = [];
            for (const url of [...MODEL_SHARED, ...(fastEngine() ? MODEL_FAST : MODEL_PLAIN)]) if (!(await cache.match(url))) missing.push(url);
            return cache.addAll(missing);
        }),
    ]));
});

// Every file of the game comes from the same saved version, all or nothing. (Asking the
// network file by file could mix an old page with new code on a slow connection, which left a
// menu whose buttons did nothing.) A new version is picked up in the background on each visit.
function fromCache(request) {
    return caches.open(CACHE_NAME).then(cache => cache.match(request, { ignoreSearch: true }))
        .then(response => response || caches.open(MODEL_CACHE).then(cache => cache.match(request, { ignoreSearch: true })));
}

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;
    event.respondWith(fromCache(event.request).then(response => response || fetch(event.request)));
});

self.addEventListener('activate', (event) => {
    const keep = [CACHE_NAME, MODEL_CACHE];
    event.waitUntil(Promise.all([
        self.clients.claim(),
        caches.keys().then(names => Promise.all(names.filter(name => !keep.includes(name)).map(name => caches.delete(name)))),
        // Give back the space of the engine build this device never uses.
        caches.open(MODEL_CACHE).then(cache => Promise.all((fastEngine() ? MODEL_PLAIN : MODEL_FAST).map(url => cache.delete(url)))),
    ]));
});
