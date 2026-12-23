import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createTracker, createFreezeCheck, withTimeout, EMPTY_SENDS_LIMIT, MAX_RESTARTS } from '../src/tracker.mjs';
import { createWakeLock } from '../src/wakeLock.mjs';
import { safeStorage } from '../src/localData.mjs';
import { createFaceLock } from '../src/versus.mjs';
import { createBalloonRound } from '../src/balloons.mjs';
import { dailyRandom, currentStreak } from '../src/daily.mjs';
import { seasonalSkin, newYear, SKINS, SKIN_ORDER } from '../src/skins.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const quiet = async fn => { const warn = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = warn; } };

function fakeEngines() {
    const made = [];
    let mode = 'ok';
    const tracker = createTracker({ make: refine => {
        const engine = { refine, closes: 0, options: [], setOptions(o) { this.options.push(o); }, close() { this.closes++; },
            async send() { if (mode === 'throw') throw new Error('lost graphics'); if (mode === 'ok') tracker.noteResult(); } };
        made.push(engine);
        return engine;
    } });
    return { tracker, made, mode: value => { mode = value; } };
}

test('the eye tracker is started once and only its settings change between games', async () => {
    const { tracker, made } = fakeEngines();
    for (const refine of [true, true, false, true]) await tracker.send({}, refine);
    assert.equal(made.length, 1);
    assert.deepEqual(made[0].options.map(o => o.refineLandmarks), [false, true]);
});

test('an eye tracker that breaks or goes quiet is replaced, and a round gives up after a few tries', () => quiet(async () => {
    const { tracker, made, mode } = fakeEngines();
    await tracker.send({}, true);
    mode('silent');
    for (let i = 0; i < EMPTY_SENDS_LIMIT; i++) await tracker.send({}, true);
    mode('ok');
    await tracker.send({}, true);
    assert.equal(made.length, 2);
    assert.equal(made[0].closes, 1, 'the broken one is closed so its memory comes back');
    assert.equal(tracker.broken, false);
    mode('throw');
    for (let i = 0; i < MAX_RESTARTS; i++) await assert.rejects(tracker.send({}, true));
    assert.equal(tracker.broken, true);
    tracker.startRound();
    assert.equal(tracker.broken, false, 'the next round starts with a clean count');
}));

test('a camera that repeats the same picture counts as frozen; a live one never does', () => {
    const check = createFreezeCheck({ quietMs: 600 });
    let n = 0;
    const live = () => [1, 2, ++n], still = () => [5, 5, 5];
    assert.equal(check.frozen(1000, live), false);
    assert.equal(check.frozen(1200, live), false);
    assert.equal(check.frozen(100, still), false, 'pictures are arriving');
    assert.equal(check.frozen(1000, still), false, 'one look is not enough');
    assert.equal(check.frozen(1200, still), true);
    assert.equal(check.frozen(0, live, true), true, 'a camera the phone has muted');
    // The same picture delivered over and over counts as frozen after two seconds of it.
    assert.deepEqual([1, 2, 3, 4, 5].map(() => check.still(still)), [false, false, false, false, true]);
    assert.equal(check.still(live), false, 'and it is over as soon as the picture changes');
});

test('a camera step that never answers fails by name instead of waiting forever', async () => {
    await assert.rejects(withTimeout(new Promise(() => {}), 5, 'CameraStuckError'), { name: 'CameraStuckError' });
    assert.equal(await withTimeout(Promise.resolve(7), 1000), 7);
});

test('the screen stays on during a game and is let go after', async () => {
    let released = 0, asked = 0;
    const nav = { wakeLock: { request: async () => { asked++; return { release: async () => { released++; }, addEventListener() {} }; } } };
    const lock = createWakeLock(nav);
    await lock.on(); await lock.on();
    assert.equal(asked, 1); assert.equal(lock.held, true);
    lock.off();
    assert.equal(released, 1); assert.equal(lock.held, false);
    // Turned off again while the phone was still deciding: nothing is left on.
    const late = createWakeLock(nav), waiting = late.on();
    late.off(); await waiting;
    assert.equal(late.held, false); assert.equal(released, 2);
    await createWakeLock({}).on(); // phones without it
    await createWakeLock({ wakeLock: { request: async () => { throw new Error('low battery'); } } }).on();
});

test('in the iPhone app the screen is kept on by the app itself', async () => {
    const calls = []; let refuse = false, asked = 0;
    const nav = { wakeLock: { request: async () => { asked++; return { release: async () => {}, addEventListener() {} }; } } };
    const app = { isNativePlatform: () => true, isPluginAvailable: name => name === 'KeepAwake',
        Plugins: { KeepAwake: { set: async ({ on }) => { if (refuse) throw new Error('no'); calls.push(on); } } } };
    const lock = createWakeLock(nav, app);
    await lock.on();
    assert.equal(lock.held, true);
    lock.off(); await null; await null;
    assert.equal(lock.held, false);
    // Off once at the start (in case the page restarted mid-game), then on, then off.
    assert.deepEqual(calls, [false, true, false]);
    assert.equal(asked, 0);
    // Ended while the app was still answering: not left on.
    const late = lock.on(); lock.off(); await late; await null;
    assert.equal(calls.at(-1), false);
    // An app without the switch (Android) uses the browser's lock.
    await createWakeLock(nav, { isNativePlatform: () => true, isPluginAvailable: () => false }).on();
    assert.equal(asked, 1);
    refuse = true; await lock.on();
    assert.equal(asked, 2);
    const swift = readFileSync(new URL('../ios/App/App/AppDelegate.swift', import.meta.url), 'utf8');
    assert.match(swift, /jsName = "KeepAwake"/);
    assert.match(swift, /isIdleTimerDisabled = on/);
    assert.match(readFileSync(new URL('../ios/App/App/Base.lproj/Main.storyboard', import.meta.url), 'utf8'), /customClass="GameViewController" customModule="App"/);
});

test('a browser that blocks storage still gets a working game, with scores for this visit', () => {
    const store = safeStorage(() => { throw new Error('SecurityError'); });
    assert.equal(store.getItem('a'), null);
    store.setItem('a', 5);
    assert.equal(store.getItem('a'), '5');
    store.removeItem('a');
    assert.equal(store.getItem('a'), null);
    const real = { getItem() {} };
    assert.equal(safeStorage(() => real), real);
});

const face = (x, width, y = 0.5) => { const f = []; f[234] = { x: x - width / 2, y }; f[454] = { x: x + width / 2, y }; return f; };
test('someone leaning in behind the player never lends them their eyes', () => {
    const lock = createFaceLock();
    const player = face(0.5, 0.3);
    assert.equal(lock.pick([player], 0), player);
    const beside = face(0.85, 0.33), moved = face(0.52, 0.3);
    assert.equal(lock.pick([beside, moved], 100), moved, 'a slightly bigger face beside does not take over');
    assert.equal(lock.pick([beside], 200), undefined, 'the player ducked out: the bystander is not scored');
    assert.equal(lock.pick([beside], 1200), beside, 'after a moment the round follows who is there');
    const close = face(0.4, 0.6), far = face(0.84, 0.33);
    assert.equal(lock.pick([close, far], 1300), close, 'a clearly closer face takes over');
});

test('the Daily is the same for everyone, however well they are doing', () => {
    // One player pops everything, the other nothing, on the same day.
    const run = popAll => {
        const round = createBalloonRound({ random: dailyRandom('2026-12-24'), lives: 1e9 });
        const seen = new Map();
        for (let t = 0; t < 60000; t += 20) {
            round.update(t);
            for (const b of round.balloons) if (!seen.has(b.id)) seen.set(b.id, { x: b.x.toFixed(4), color: b.color });
            if (popAll && round.balloons.some(b => !b.popped && b.y < 0.42 && b.y > 0.3)) round.blink(t);
        }
        return { list: [...seen.values()], score: round.score };
    };
    const good = run(true), idle = run(false);
    assert.ok(good.score > 10, `the good run popped ${good.score}`);
    const n = Math.min(good.list.length, idle.list.length);
    assert.ok(n >= 3);
    assert.deepEqual(good.list.slice(0, n), idle.list.slice(0, n));
});

test('flying west after playing the Daily does not lose the streak', () => {
    const state = { lastDay: '2026-12-25', streak: 6, bestToday: 9, plays: 1, day: '2026-12-25', best: 9 };
    assert.equal(currentStreak(state, '2026-12-24'), 6);
    assert.equal(currentStreak(state, '2026-12-26'), 6);
    assert.equal(currentStreak(state, '2026-12-27'), 0);
});

test('New Year has its own look from the day after Christmas', () => {
    assert.equal(seasonalSkin(new Date(2026, 11, 25)), 'CHRISTMAS');
    assert.equal(seasonalSkin(new Date(2026, 11, 26)), 'NEWYEAR');
    assert.equal(seasonalSkin(new Date(2027, 0, 6)), 'NEWYEAR');
    assert.equal(seasonalSkin(new Date(2027, 0, 7)), 'CLASSIC');
    assert.equal(newYear(new Date(2026, 11, 31)), 2027);
    assert.equal(newYear(new Date(2027, 0, 1)), 2027);
    for (const id of SKIN_ORDER) assert.match(read('index.html'), new RegExp(`data-skin="${id}"`), SKINS[id].name);
});

test('the ankitpatel.si address forwards to the real site, and only that address does', () => {
    const config = JSON.parse(read('vercel.json'));
    assert.deepEqual(config.redirects, [{ source: '/:path*', has: [{ type: 'host', value: 'blinkstop.ankitpatel.si' }],
        destination: 'https://www.playblinkstop.com/:path*', permanent: false }]);
});

test('the live site only runs its own code and only asks for the camera', () => {
    const { headers } = JSON.parse(read('vercel.json'));
    const all = Object.fromEntries(headers[0].headers.map(h => [h.key, h.value]));
    assert.match(all['Content-Security-Policy'], /default-src 'self'/);
    assert.doesNotMatch(all['Content-Security-Policy'], /https?:\/\/(?!\*?\.?ankitpatel\.si)|\*(?!\.ankitpatel\.si)/);
    assert.match(all['Permissions-Policy'], /camera=\(self\), microphone=\(\)/);
    for (const page of ['index.html', 'privacy.html', 'support.html', 'tos.html', 'notices.html', 'how-to-play.html']) {
        assert.doesNotMatch(read(page), /<script(?![^>]*src=)|\son\w+="/i, `${page} has no inline script, which the rule would block`);
    }
});

test('the game text follows the iPhone text size setting, within limits', () => {
    const window = { addEventListener() {} };
    vm.runInNewContext(read('src/boot.js'), { window, document: { documentElement: { dataset: {}, style: {} }, addEventListener() {} }, navigator: { userAgent: '' }, CSS: {} });
    assert.equal(window.blinkTextScale(17), 1);
    assert.equal(window.blinkTextScale(14), 1);
    assert.ok(window.blinkTextScale(20) > 1.15);
    assert.equal(window.blinkTextScale(53), 1.3);
});

test('no sound support means a silent game, not a dead one', () => {
    const source = read('src/audioManager.js').replace('export const audioManager = createAudioManager();', 'globalThis.manager = createAudioManager();').replace(/export /g, '');
    const context = { window: {}, console: { warn() {} }, setInterval, clearInterval };
    vm.runInNewContext(source, context);
    for (const [, name] of read('src/main.js').matchAll(/audioManager\.(\w+)\(/g)) {
        assert.equal(typeof context.manager[name], 'function', name);
        context.manager[name](1);
    }
});
