import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

import { createCalibrationTracker, createTrackingFreshness, createFaceLossTracker, createTapBlink, createBlinkTest, blinkLineFor, DEFAULT_LINE, createFaceBaseline } from '../src/gameRules.mjs';
import * as daily from '../src/daily.mjs';
import * as debugTraceModule from '../src/debugTrace.mjs';
import { createSerializedInference } from '../src/inference.mjs';
import { createSurpriseRound, createRewardedDemo } from '../src/surprise.mjs';
import * as skins from '../src/skins.mjs';
import * as versus from '../src/versus.mjs';
import * as party from '../src/party.mjs';
import * as reel from '../src/reel.mjs';
import * as balloons from '../src/balloons.mjs';
import { formatScore, LOWER_WINS, inviteLine, challengeUrl, challengeHeadline, dareMessage, RACE_MODES, MIDNIGHT_URL, PUBLIC_PLAY_URL } from '../src/share.mjs';
import * as flash from '../src/flash.mjs';
import * as race from '../src/race.mjs';
import * as rush from '../src/rush.mjs';
import * as arcade from '../src/arcade.mjs';
import * as pointGames from '../src/pointGames.mjs';
import * as midnight from '../src/midnight.mjs';
import * as beat from '../src/beat.mjs';
import * as clipModule from '../src/clip.mjs';
import * as pump from '../src/pump.mjs';
import * as feedback from '../src/feedback.mjs';
import * as appBanner from '../src/appBanner.mjs';
import * as trackerModule from '../src/tracker.mjs';
import { createWakeLock } from '../src/wakeLock.mjs';
import { safeStorage } from '../src/localData.mjs';
import { createShareGate } from '../src/shareGate.mjs';

const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replace(/^import .*;\s*$/gm, '');
function harness(storage = { getItem: () => null, setItem() {} }, clipboard, { win = {}, extra = {}, nav = {}, blinkTest = false, blockStorage = false, shareAnswer = 'on' } = {}) {
  // Most tests start rounds as a returning player whose blink line is already learned.
  const realStorage = storage;
  storage = new Proxy(realStorage, { get: (target, key) => key === 'getItem'
    ? k => (k === 'blink_line' && !blinkTest ? '0.78' : k === 'blink_share' ? target.getItem(k) ?? shareAnswer : target.getItem(k)) : (typeof target[key] === 'function' ? target[key].bind(target) : target[key]) });
  const els = new Map(), raf = new Map(), timers = new Map(), intervals = new Map(), listeners = new Map();
  let clock = 0, id = 0, lastDelivered, jpegCount = 0, eyeValue = .3, threshold = .22, blinking = false;
  const pending = [], tracks = [], meshes = [], documentEvents = new Map();
  let permission, engineMuted = false;
  function stream() {
    const track = { stops: 0, listeners: new Map(), stop() { this.stops++; }, addEventListener(type, fn) { this.listeners.set(type, fn); }, end() { this.listeners.get('ended')?.(); } };
    tracks.push(track);
    return { getTracks: () => [track] };
  }
  function el(key) {
    if (!els.has(key)) {
      const classes = new Set();
      els.set(key, { style: { setProperty() {} }, offsetWidth: 0, dataset: {}, value: '', innerText: '', textContent: '', src: '', readyState: 1, paused: false, ended: false, videoWidth: 640, videoHeight: 480,
        classList: { add(...xs) { xs.forEach(x => classes.add(x)); }, remove(...xs) { xs.forEach(x => classes.delete(x)); }, contains(x) { return classes.has(x); }, toggle(x, force = !classes.has(x)) { if (force) classes.add(x); else classes.delete(x); return force; } },
        addEventListener(type, fn) { listeners.set(`${key}:${type}`, fn); }, appendChild() {}, append() {}, setAttribute() {}, remove() {}, captureStream: () => ({ getTracks: () => [{ stop() {} }] }), removeAttribute(name) { if (name === 'src') this.src = ''; }, focus() {}, querySelector: () => el('digital-text-sm'), getContext: () => canvas,
        play: async () => {}, getTracks: () => [{ stop() {} }], toDataURL: () => { jpegCount++; return 'data:image/jpeg;base64,abc'; },
      });
    }
    return els.get(key);
  }
  // Any 2D context call is a no-op that returns the context (gradients included).
  let pictures = 0, frozenPicture = false;
  const canvas = new Proxy({ getImageData: () => ({ data: [frozenPicture ? 0 : ++pictures] }) }, { get: (target, key) => key in target ? target[key] : () => canvas, set: (target, key, value) => { target[key] = value; return true; } });
  const document = { hidden: false, body: el('body'), getElementsByClassName: cls => [el(cls)], getElementById: el,
    querySelector: el, querySelectorAll: () => [], addEventListener(type, fn) { documentEvents.set(type, fn); }, createElement: el };
  class FaceMesh { constructor() { this.closes = 0; meshes.push(this); } onResults(fn) { this.resultHandler = fn; } setOptions() {} send() { return new Promise(resolve => { const emit = () => engineMuted || this.resultHandler({ image: {}, multiFaceLandmarks: [{}] }); pending.push(() => { lastDelivered = emit; emit(); resolve(); }); }); } close() { this.closes++; } }
  const context = { document, window: { innerWidth: 500, addEventListener() {}, ...win }, navigator: { clipboard, mediaDevices: { getUserMedia: () => permission || Promise.resolve(stream()) }, ...nav },
    FaceMesh, console: { log() {}, warn: (...a) => process.env.HARNESS_LOG && process.stderr.write(a.join(' ') + '\n'), error() {} }, performance: { now: () => clock }, Date,
    createCalibrationTracker, createTrackingFreshness, createFaceLossTracker, createTapBlink, createBlinkTest, blinkLineFor, DEFAULT_LINE, createFaceBaseline, ...race, ...rush, ...arcade, ...pointGames, ...midnight, dareMessage, RACE_MODES, MIDNIGHT_URL, ...daily, ...debugTraceModule, createSerializedInference, createSurpriseRound, createRewardedDemo, ...skins, ...versus, ...party, ...reel, ...balloons, ...flash, ...beat, ...clipModule, ...pump, ...feedback, ...appBanner, ...trackerModule, createWakeLock, safeStorage, createShareGate: options => createShareGate({ ...options, doc: document, app: win.Capacitor }), formatScore, LOWER_WINS, inviteLine, challengeUrl, challengeHeadline, PUBLIC_PLAY_URL,
    checkBlink: () => eyeValue === null ? null : ({ minEar: eyeValue, ear: eyeValue, blinking }), setBlinkThreshold(value) { threshold = value; }, resetBlinkState() {}, setFaceBaseline() {}, location: { hash: '', search: '' }, getBlinkThreshold: () => threshold, getBlinkLine: () => threshold,
    audioManager: { startDrone() {}, stopDrone() {}, playGlitch() {}, playWin() {}, playHeartbeat() {}, playSurprise() {} },
    appendScore() {}, cameraErrorMessage: () => '', graphicsAvailable: () => true, noGraphicsError: () => new Error('no graphics'), NO_GRAPHICS_MESSAGE: '', createGameOverCameraStop: fn => ({ cancel() {}, schedule() {} }), sharePayload() {}, shareClipboardText() {}, createSocialUI: () => ({ reset() {}, render() {} }),
    localStorage: storage,
    setInterval: fn => { const n = ++id; intervals.set(n, fn); return n; }, clearInterval: n => intervals.delete(n), setTimeout: fn => { const n = ++id; timers.set(n, fn); return n; }, clearTimeout: n => timers.delete(n),
    Image: class { set src(value) { this._src = value; queueMicrotask(() => this.onload?.()); } get src() { return this._src; } },
    requestAnimationFrame: fn => { const n = ++id; raf.set(n, fn); return n; }, cancelAnimationFrame: n => raf.delete(n), confirm: () => true, ...extra };
  if (blockStorage) Object.defineProperty(context, 'localStorage', { get() { throw new Error('SecurityError'); } });
  vm.runInNewContext(source + '\n globalThis.debug = { startGame, showMenu, startCalibration, endGame, startDemoAd, finishDemoAd, updateDemoAd, calibration, inference, Leaderboard, getState: () => gameState, sharpLook: () => sharpLook, balloonRound: () => balloonRound, startDaily: () => { dailyRun = true; dailyDay = dateKey(); startGame("BALLOON"); } };', context);
  return { debug: context.debug, el, freezePicture: on => { frozenPicture = on; }, muteEngine: on => { engineMuted = on; }, setEye: value => { eyeValue = value; }, setBlinking: value => { blinking = value; }, threshold: () => threshold, click: key => listeners.get(`${key}:click`)(), touch: key => listeners.get(`${key}:pointerdown`)(), jpegCount: () => jpegCount, tracks, meshes, document, visibility: () => documentEvents.get('visibilitychange')(), deferPermission() { let resolve; permission = new Promise(r => { resolve = r; }); return () => resolve(stream()); }, setClock: n => { clock = n; }, deliver: () => pending.shift()(), lateCallback: () => lastDelivered(), pendingSend: () => pending.length, tickInference() { for (const fn of intervals.values()) fn(); }, async settle() { for (let i = 0; i < 60; i++) await Promise.resolve(); }, async timers() { for (const [n,fn] of [...timers]) { timers.delete(n); fn(); } await this.settle(); }, raf() { for (const [n,fn] of [...raf]) { raf.delete(n); fn(); } }, pendingRaf: () => raf.size };
}

test('slow iPhone calibration keeps progress past three seconds and fits the eye baseline', async () => {
  const h = harness();
  h.setEye(.16);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  for(let i=0;i<10;i++) {
    h.setClock(i*400); h.tickInference(); h.deliver(); await h.settle(); h.raf();
  }
  assert.equal(h.debug.getState(),'PLAYING');
  assert.ok(h.threshold() < .16, 'blink threshold must stay below open-eye baseline');
});

test('missing face gives guidance, times out, and releases the camera instead of looping forever', async () => {
  const h = harness();
  h.setEye(null);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.setClock(5000); h.tickInference(); h.deliver(); await h.settle(); h.raf();
  assert.match(h.el('calibration-status').innerText,/Face not found.*light/);
  h.setClock(15000); h.tickInference(); h.deliver(); await h.settle(); h.raf();
  assert.equal(h.debug.getState(),'MENU');
  // The camera is parked for the next game (no second permission prompt), then released.
  assert.equal(h.el('input_video').srcObject, null);
  assert.equal(h.tracks[0].stops,0);
  await h.timers();
  assert.equal(h.tracks[0].stops,1);
  assert.equal(h.pendingRaf(),0);
  assert.match(h.el('camera-error').textContent,/light.*eye level/i);
  assert.equal(h.el('camera-problem').classList.contains('hidden'),false,'the problem shows at the top of home');
  assert.equal(h.el('camera-retry-btn').classList.contains('hidden'),false,'Try again is offered');
  assert.equal(h.el('restart-camera-btn').classList.contains('hidden'),true);
  h.click('camera-retry-btn'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(),'CALIBRATING','Try again starts the same mode');
  assert.equal(h.el('camera-problem').classList.contains('hidden'),true,'the old message clears');
});

test('a slow eye-tracking download does not eat the calibration time', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.setClock(15000); h.raf();
  assert.equal(h.debug.getState(),'CALIBRATING','no frames yet: still loading, not a failure');
  assert.match(h.el('calibration-status').innerText,/Downloading eye tracker \(one time\)/);
  assert.match(h.el('calibration-hint').innerText,/slow connection/i);
  // The first frame arrives late; the player still gets their full time from there.
  h.setClock(30000); h.tickInference(); h.deliver(); await h.settle(); h.raf();
  assert.equal(h.debug.getState(),'CALIBRATING');
  for (let i = 1; i < 12 && h.debug.getState() === 'CALIBRATING'; i++) {
    h.setClock(30000 + i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf();
  }
  assert.equal(h.debug.getState(),'PLAYING');
});

test('stalled inference exits calibration with a camera restart action; cancel also releases the camera', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.setClock(60000); h.raf();
  assert.equal(h.debug.getState(),'MENU');
  assert.match(h.el('camera-error').textContent,/restart.*camera/i);
  assert.equal(h.el('restart-camera-btn').classList.contains('hidden'),false);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.el('restart-camera-btn').classList.contains('hidden'),true);
  h.click('calibration-cancel-btn');
  assert.equal(h.debug.getState(),'MENU');
  await h.timers();
  assert.equal(h.tracks.at(-1).stops,1);
});
test('privacy copy names the persisted theme preference and calibration guidance avoids intentional blinking', () => {
  const privacy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  const howTo = readFileSync(new URL('../how-to-play.html', import.meta.url), 'utf8');
  assert.match(privacy, /theme preference/i);
  assert.doesNotMatch(howTo, /blink right before calibration ends/i);
});
test('blocked theme preference write does not suppress round result', () => {
  const h = harness({ getItem: () => null, setItem() { throw new Error('blocked'); } });
  h.debug.endGame('WIN_ENDURANCE');
  assert.equal(h.el('final-score-val').innerText, '30.00s');
  assert.equal(h.el('game-over-screen').classList.contains('active'), true);
});
test('Daily and Endurance rank longest survival first; Precision ranks smallest error first', () => {
  for (const mode of ['CLASSIC', 'DAILY', 'ENDURANCE', 'PRECISION']) {
    let saved;
    const h = harness({ getItem: () => JSON.stringify([{ name: 'A', score: 10 }, { name: 'B', score: 20 }]),
      setItem(key, value) { saved = JSON.parse(value); } });
    h.debug.Leaderboard.save(mode, 15, 'C');
    assert.deepEqual(saved.map(entry => entry.score), mode === 'PRECISION' ? [10, 15, 20] : [20, 15, 10]);
  }
});
test('disqualified round cannot save a zero as a perfect Precision score or share it', () => {
  let writes = 0;
  const h = harness({ getItem: () => null, setItem() { writes++; } });
  h.debug.startGame('PRECISION');
  h.debug.endGame('DISQUALIFIED');
  h.el('player-name-input').value = 'LEO';
  h.click('save-score-btn');
  assert.equal(writes, 0);
  assert.equal(h.el('save-score-btn').disabled, true);
  assert.equal(h.el('share-btn').disabled, true);
});
test('blocked storage reads do not prevent gameplay boot', () => {
  const h = harness({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
  h.debug.endGame('BLINK');
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.match(h.el('leaderboard-list').textContent, /unavailable/i);
});
test('Classic starts calibration with corrupt score data without overwriting it', async () => {
  const value = '{broken';
  let writes = 0;
  const h = harness({ getItem: key => key === 'blink_lb_CLASSIC' ? value : null, setItem() { writes++; } });
  h.debug.startGame('CLASSIC');
  await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'CALIBRATING');
  assert.equal(h.tracks.length, 1, 'camera startup must be reached');
  // The chip shows the automatic best (blink_best_CLASSIC), not the named list.
  assert.equal(h.el('wr-value').innerText, 'None yet');
  assert.equal(writes, 0, 'do not replace corrupt stored scores');
});
test('Classic starts calibration when local score reads throw', async () => {
  let writes = 0;
  const h = harness({ getItem() { throw new Error('blocked'); }, setItem() { writes++; } });
  h.debug.startGame('CLASSIC');
  await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'CALIBRATING');
  assert.equal(h.tracks.length, 1, 'camera startup must be reached');
  assert.equal(h.el('wr-value').innerText, 'Unavailable');
  assert.equal(writes, 0);
});
test('corrupt score data remains untouched and cannot be reported saved', () => {
  let writes = 0;
  const h = harness({ getItem: key => key.startsWith('blink_lb_') ? '{broken' : null, setItem(key) { if (key.startsWith('blink_lb_')) writes++; } });
  h.debug.endGame('BLINK');
  assert.match(h.el('leaderboard-list').textContent, /unavailable/i);
  h.el('player-name-input').value = 'LEO';
  h.click('save-score-btn');
  assert.equal(writes, 0);
  assert.equal(h.el('save-score-btn').disabled, false);
  assert.match(h.el('save-score-btn').innerText, /^Not saved/);
});
test('storage write failure keeps score retryable and never claims saved', () => {
  const h = harness({ getItem: () => null, setItem() { throw new Error('quota'); } });
  h.debug.endGame('BLINK');
  h.el('player-name-input').value = 'LEO';
  h.click('save-score-btn');
  assert.equal(h.el('save-score-btn').disabled, false);
  assert.match(h.el('save-score-btn').innerText, /Not saved/);
});
test('share fallback explains when clipboard API is absent', async () => {
  const h = harness();
  h.debug.endGame('BLINK');
  await h.click('share-btn');
  assert.match(h.el('share-btn').innerText, /copy.*manually|clipboard unavailable/i);
});
test('share fallback explains rejected clipboard permission and remains retryable', async () => {
  let attempts = 0;
  const h = harness(undefined, { writeText: async () => { attempts++; throw new Error('denied'); } });
  h.debug.endGame('BLINK');
  await h.click('share-btn');
  assert.match(h.el('share-btn').innerText, /copy.*manually|clipboard unavailable/i);
  await h.click('share-btn');
  assert.equal(attempts, 2);
});
test('menu exit never serializes a selfie frame', () => {
  const h = harness();
  h.debug.endGame('MENU_EXIT');
  assert.equal(h.jpegCount(), 0);
  assert.equal(h.el('selfie-preview').src, '');
});
test('menu and new round discard the previous transient selfie', async () => {
  const h = harness();
  h.debug.endGame('BLINK');
  assert.equal(h.jpegCount(), 0, 'the photo is made after the result shows, so the blink moment never stutters');
  await h.timers();
  assert.equal(h.jpegCount(), 1);
  assert.match(h.el('selfie-preview').src, /^data:image\/jpeg/);
  h.debug.showMenu();
  assert.equal(h.el('selfie-preview').src, '');
  assert.equal(h.el('selfie-container').classList.contains('hidden'), true);
  h.debug.endGame('BLINK');
  h.debug.startGame('CLASSIC'); await h.timers();
  assert.equal(h.el('selfie-preview').src, '', 'a photo still waiting to be made is dropped with its round');
});
test('late previous-session FaceMesh result must not enter retry calibration', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'CALIBRATING');
  h.tickInference();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.debug.calibration.values().length, 0);
  h.tickInference();
  assert.equal(h.pendingSend(), 1, 'retry must wait for the old FaceMesh send');
  h.deliver();
  assert.equal(h.debug.calibration.values().length, 0);
  await h.settle();
  assert.equal(h.pendingSend(), 0);
  h.lateCallback();
  assert.equal(h.debug.calibration.values().length, 0, 'an answer that comes outside a send belongs to no round');
  h.setClock(2000);
  h.tickInference();
  assert.equal(h.pendingSend(), 1, 'old settled send must release the serialized lock');
  h.deliver();
  assert.equal(h.debug.calibration.values().length, 1, 'fresh frame must enter retry calibration');
  await h.settle();
  h.lateCallback();
  assert.equal(h.debug.calibration.values().length, 1, 'callback outside a send must not duplicate a sample');
  for (let i = 1; i < 10; i++) {
    h.setClock(2000 + i * 120);
    h.tickInference();
    h.deliver();
    await h.settle();
  }
  assert.equal(h.debug.calibration.values().length, 10);
  h.setClock(3200);
  h.raf();
  assert.equal(h.debug.getState(), 'PLAYING', 'fresh calibration samples permit reentry into gameplay');
});
test('abandoned calibration loop must not run during a new calibration', async () => {
  const h = harness();
  h.debug.startCalibration();
  assert.equal(h.pendingRaf(), 1);
  h.debug.showMenu();
  h.debug.startCalibration();
  assert.equal(h.pendingRaf(), 1);
});
test('one eye-tracking engine serves every round of a visit', async () => {
  const h = harness();
  for (let round = 0; round < 3; round++) {
    h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
    h.tickInference(); h.deliver(); await h.settle();
    h.debug.showMenu(); await h.settle();
  }
  assert.equal(h.meshes.length, 1);
  assert.equal(h.meshes[0].closes, 0);
});
test('an engine that stops answering is replaced without ending the round', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.tickInference(); h.deliver(); await h.settle();
  h.muteEngine(true);
  for (let i = 0; i < 10; i++) { h.setClock(1000 + i * 200); h.tickInference(); h.deliver(); await h.settle(); }
  h.muteEngine(false);
  h.setClock(4000); h.tickInference(); h.deliver(); await h.settle();
  assert.equal(h.meshes.length, 2);
  assert.equal(h.meshes[0].closes, 1);
  assert.equal(h.debug.getState(), 'CALIBRATING');
});
test('background during pending permission clears loading and retires late stream', async () => {
  const h = harness(), grant = h.deferPermission();
  h.debug.startGame('CLASSIC');
  assert.equal(h.el('loading-msg').style.display, 'block');
  h.document.hidden = true; h.visibility();
  assert.equal(h.el('loading-msg').style.display, 'none');
  grant(); await h.settle();
  assert.equal(h.tracks[0].stops, 1);
  assert.equal(h.debug.getState(), 'MENU');
});
test('ended camera track during calibration returns to actionable camera error', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'CALIBRATING');
  h.tracks[0].end(); await h.settle();
  assert.equal(h.debug.getState(), 'MENU');
  assert.equal(h.pendingRaf(), 0);
  assert.equal(h.el('camera-error').classList.contains('hidden'), false);
  assert.match(h.el('camera-error').textContent, /camera/i);
});

test('the camera cutting out mid-round keeps the score and says why', async () => {
  const h = harness();
  h.debug.startGame('BALLOON'); await h.settle(); await h.timers();
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'BALLOON');
  Object.defineProperty(h.debug.balloonRound(), 'score', { value: 7 });
  h.tracks[0].end(); await h.settle();
  assert.equal(h.debug.getState(), 'GAME_OVER', 'on the results, not thrown back home');
  assert.match(h.el('final-score-sub').innerText, /camera cut out/);
  assert.equal(h.tracks[0].stops, 1, 'the camera is let go');
  h.debug.startGame('BALLOON'); await h.settle(); await h.timers();
  assert.equal(h.tracks.length, 2, 'Play again asks for the camera afresh');
});
test('the camera cutting out on the results screen leaves the results alone', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.debug.endGame('BLINK');
  h.tracks[0].end(); await h.settle();
  assert.equal(h.debug.getState(), 'GAME_OVER');
});
test('the camera cutting out in a party turn starts the turn over and keeps the scores', async () => {
  const h = harness();
  h.el('party-names').value = 'Ana, Ben';
  h.click('party-start-btn');
  h.click('party-go-btn'); await h.settle(); await h.timers();
  h.tracks[0].end(); await h.settle();
  assert.equal(h.debug.getState(), 'PARTY');
  assert.match(h.el('party-message').textContent, /camera cut out, so Ana's turn starts over\. The scores so far are safe/);
});

test('demo from results immediately releases the camera and preserves the unsaved result', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.debug.endGame('BLINK');
  const score = h.el('final-score-val').innerText;
  h.debug.startDemoAd();
  assert.equal(h.debug.getState(), 'AD_DEMO');
  assert.equal(h.tracks[0].stops, 1);
  assert.equal(h.el('input_video').srcObject, null);
  assert.equal(h.el('demo-claim-btn').disabled, true);
  h.debug.finishDemoAd(true);
  assert.equal(h.debug.getState(), 'AD_DEMO', 'early claim must not dismiss the demo');
  h.debug.finishDemoAd(false);
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-val').innerText, score);
  assert.equal(h.el('body').classList.contains('theme-demo'), false);
});
test('completion awards a session-only demo theme without writing storage', () => {
  let writes = 0;
  const h = harness({ getItem: () => null, setItem() { writes++; } });
  h.debug.startDemoAd();
  h.setClock(5000); h.debug.updateDemoAd(); h.debug.finishDemoAd(true);
  assert.equal(h.debug.getState(), 'MENU');
  assert.equal(h.el('body').classList.contains('theme-demo'), true);
  assert.equal(writes, 0);
});
test('backgrounding a demo abandons it and leaves no reward or scheduled update', () => {
  const h = harness();
  h.debug.startDemoAd();
  h.document.hidden = true; h.visibility();
  h.setClock(10000); h.debug.finishDemoAd(true);
  assert.equal(h.debug.getState(), 'MENU');
  assert.equal(h.el('body').classList.contains('theme-demo'), false);
  assert.equal(h.pendingRaf(), 0);
});
test('pending camera startup is retired before demo, and a late permission grant is stopped', async () => {
  const h = harness(), grant = h.deferPermission();
  h.debug.startGame('CLASSIC'); h.debug.startDemoAd();
  grant(); await h.settle(); await h.timers();
  assert.equal(h.tracks[0].stops, 1);
  assert.equal(h.debug.getState(), 'AD_DEMO');
});
test('demo cannot interrupt calibration or disqualified results', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.debug.startDemoAd();
  assert.equal(h.debug.getState(), 'CALIBRATING');
  h.debug.endGame('DISQUALIFIED'); h.debug.startDemoAd();
  assert.equal(h.debug.getState(), 'GAME_OVER');
});

test('party: every player takes a turn, photos go to the reel, and the champion gets crowned', async () => {
  const h = harness();
  h.el('party-names').value = 'Ana\nBen';
  h.click('party-start-btn');
  assert.equal(h.debug.getState(), 'PARTY');
  assert.match(h.el('party-message').textContent, /Turn 1 of \d: Ana/);
  h.click('party-go-btn'); await h.settle();
  h.debug.endGame('BLINK');
  assert.equal(h.el('party-next-btn').classList.contains('hidden'), false);
  assert.match(h.el('party-next-btn').textContent, /Ben/);
  assert.equal(h.el('player-name-input').value, 'ANA');
  assert.equal(h.el('game-over-screen').classList.contains('party-turn'), true);
  h.click('party-next-btn');
  assert.equal(h.debug.getState(), 'PARTY');
  h.click('party-go-btn'); await h.settle();
  h.debug.endGame('BLINK');
  assert.match(h.el('party-next-btn').textContent, /final/);
  h.click('party-next-btn');
  assert.equal(h.el('party-title').textContent.slice(0, 9), 'The final');
  h.click('party-skip-btn');
  await h.settle();
  assert.match(h.el('party-title').textContent, /wins!/);
  assert.equal(h.el('party-reel-btn').classList.contains('hidden'), false);
  assert.match(h.el('party-reel-status').textContent, /2 caught-blinking photos/);
  h.click('party-end-btn');
  assert.equal(h.debug.getState(), 'MENU');
  assert.equal(h.el('party-screen').classList.contains('hidden'), true);
});

test('party needs two names, and backgrounding mid-turn keeps the party', async () => {
  const h = harness();
  h.el('party-names').value = 'Solo';
  h.click('party-start-btn');
  assert.match(h.el('party-setup-status').textContent, /at least 2/);
  h.el('party-names').value = 'Ana, Ben';
  h.click('party-start-btn');
  h.click('party-go-btn'); await h.settle(); await h.timers();
  h.document.hidden = true; h.visibility(); h.document.hidden = false;
  assert.equal(h.debug.getState(), 'PARTY');
  assert.match(h.el('party-message').textContent, /Turn 1 of 2: Ana/);
  assert.equal(h.tracks[0].stops, 1);
});

function memoryStorage() {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data };
}

test('party: a camera error on one turn keeps the party and its scores', async () => {
  let fail = false;
  const track = () => ({ getTracks: () => [{ stop() {}, addEventListener() {} }] });
  const h = harness(undefined, undefined, { nav: { mediaDevices: { getUserMedia: () => (fail ? Promise.reject(Object.assign(new Error('busy'), { name: 'NotReadableError' })) : Promise.resolve(track())) } } });
  h.el('party-names').value = 'Ana\nBen';
  h.click('party-start-btn');
  h.click('party-go-btn'); await h.settle();
  h.debug.endGame('BLINK');
  h.click('party-next-btn');
  fail = true;
  h.document.hidden = true; h.visibility(); h.document.hidden = false; await h.timers();
  h.click('party-go-btn'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'PARTY', 'still at the party, not thrown back home');
  assert.match(h.el('party-message').textContent, /Ben's turn couldn't start\..*scores so far are safe/);
  assert.equal(h.el('party-screen').classList.contains('hidden'), false);
  fail = false;
  h.click('party-go-btn'); await h.settle(); await h.timers();
  h.debug.endGame('BLINK');
  assert.match(h.el('party-next-btn').textContent, /final/, 'Ana\'s score is still counted');
});

test('party: after the app reloads mid-party, home offers to pick up where it left off', async () => {
  const storage = memoryStorage();
  const h = harness(storage);
  h.el('party-names').value = 'Ana\nBen';
  h.click('party-start-btn');
  h.click('party-go-btn'); await h.settle();
  h.debug.endGame('BLINK');
  assert.ok(storage.getItem('blink_party'), 'saved on this device during the party');
  // The phone reloads the page (camera crash, app sent to the background too long).
  const again = harness(storage);
  assert.equal(again.el('party-resume').classList.contains('hidden'), false);
  assert.match(again.el('party-resume-text').textContent, /Ana.*Ben/);
  again.click('party-resume-btn');
  assert.equal(again.debug.getState(), 'PARTY');
  assert.match(again.el('party-message').textContent, /Ben/);
  again.click('party-end-btn');
  assert.equal(storage.getItem('blink_party'), null, 'names are deleted when the party ends');
  const third = harness(storage);
  assert.equal(third.el('party-resume').classList.contains('hidden'), true);
});

test('Daily Balloon Pop: the result records today\'s streak and offers a share line', async () => {
  const storage = memoryStorage();
  const h = harness(storage, undefined, { nav: { share: undefined } });
  h.debug.startDaily(); await h.settle(); await h.timers();
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'BALLOON');
  for (let i = 0; i < 4; i++) {
    h.setBlinking(true); h.setClock(4000 + i * 600); h.tickInference(); h.deliver(); await h.settle();
    h.setBlinking(false); h.setClock(4300 + i * 600); h.tickInference(); h.deliver(); await h.settle();
  }
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('daily-box').classList.contains('hidden'), false);
  assert.match(h.el('daily-line').textContent, /Daily #\d+/);
  const saved = JSON.parse(storage.getItem('blink_daily'));
  assert.equal(saved.streak, 1);
  assert.equal(saved.plays, 1);
  // An ordinary Balloon Pop afterwards is not the daily.
  h.debug.startGame('BALLOON'); await h.settle(); await h.timers();
  assert.equal(h.el('daily-box').classList.contains('hidden'), true);
});

test('head-to-head asks for both faces, then times out to the menu with guidance', async () => {
  const h = harness();
  h.debug.startGame('VERSUS'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'VERSUS_CALIBRATING');
  h.setClock(1000); h.tickInference(); h.deliver(); await h.settle(); h.raf();
  assert.match(h.el('calibration-status').innerText, /both of you in view/);
  h.setClock(20000); h.raf();
  assert.equal(h.debug.getState(), 'MENU');
  assert.match(h.el('camera-error').textContent, /both faces/i);
  await h.timers();
  assert.equal(h.tracks[0].stops, 1);
});

test('camera permission is asked once: the next game reuses the parked camera; hiding the app releases it', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.tracks.length, 1);
  h.debug.showMenu();
  assert.equal(h.el('input_video').srcObject, null, 'detached from the screen on the menu');
  assert.equal(h.tracks[0].stops, 0);
  h.debug.startGame('BALLOON'); await h.settle();
  assert.equal(h.tracks.length, 1, 'no second getUserMedia call, so no second prompt');
  assert.ok(h.el('input_video').srcObject);
  h.debug.showMenu();
  h.document.hidden = true; h.visibility(); h.document.hidden = false;
  assert.equal(h.tracks[0].stops, 1, 'backgrounding releases the camera right away');
  h.debug.startGame('CLASSIC'); await h.settle();
  assert.equal(h.tracks.length, 2);
});

test('distraction round shows jokes while playing and hides them at the end', () => {
  const h = harness();
  h.debug.startGame('DISTRACT');
  h.debug.endGame('BLINK');
  assert.equal(h.el('joke-card').classList.contains('hidden'), true);
  assert.equal(h.el('final-score-label').innerText, 'Jokes survived for');
});

test('Blink Olympics: Balloon Pop counts blinks as pops, ends on misses and shares a count', async () => {
  const h = harness();
  h.debug.startGame('BALLOON'); await h.settle(); await h.timers();
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'BALLOON');
  assert.equal(h.el('balloon-layer').classList.contains('hidden'), false);
  assert.equal(h.el('hud-label').innerText, 'Popped');
  assert.equal(h.el('lives-display').classList.contains('hidden'), false);
  // Blink while nothing is in the zone: the first is free, then three more is out.
  for (let i = 0; i < 4; i++) {
    h.setBlinking(true); h.setClock(4000 + i * 600); h.tickInference(); h.deliver(); await h.settle();
    if (i === 0) assert.match(h.el('face-status-text').innerText, /free/);
    h.setBlinking(false); h.setClock(4300 + i * 600); h.tickInference(); h.deliver(); await h.settle();
  }
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-val').innerText, '0');
  assert.equal(h.el('final-score-label').innerText, 'Balloons popped');
  assert.equal(h.el('final-score-sub').innerText, 'Out of lives');
  assert.equal(h.el('balloon-layer').classList.contains('hidden'), true);
  assert.equal(h.el('lives-display').classList.contains('hidden'), true);
  await h.timers();
  assert.equal(h.jpegCount(), 1);
});

test('blink clip: a Classic blink becomes a shareable clip made on the phone; a lost face or an unfinished Balloon round makes none', async () => {
  class FakeRecorder {
    static isTypeSupported(type) { return type === 'video/mp4'; }
    constructor(stream, options) { this.options = options; FakeRecorder.made.push(this); }
    start() {}
    stop() { queueMicrotask(() => { this.ondataavailable({ data: new Blob(['clip'], { type: 'video/mp4' }) }); this.onstop(); }); }
  }
  FakeRecorder.made = [];
  function HTMLCanvasElement() {}
  HTMLCanvasElement.prototype.captureStream = () => ({});
  const urls = [];
  const h = harness(undefined, undefined, { win: { MediaRecorder: FakeRecorder, HTMLCanvasElement }, extra: { URL: { createObjectURL: () => { urls.push('blob:clip'); return 'blob:clip'; }, revokeObjectURL() {} } } });
  Object.assign(h.el('output_canvas'), { width: 640, height: 480 });
  assert.equal(h.el('clip-btn').classList.contains('hidden'), false, 'starts as authored; hidden by the page markup');
  h.setEye(.3);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.el('clip-btn').classList.contains('hidden'), true);
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'PLAYING');
  for (let t = 4000; t <= 6000; t += 100) { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); }
  h.setBlinking(true); h.setClock(6100); h.tickInference(); h.deliver(); await h.settle();
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('clip-btn').classList.contains('hidden'), false);
  assert.equal(h.el('clip-btn').disabled, true);
  assert.equal(h.el('clip-btn').innerText, 'Making your clip…');
  h.setBlinking(false);
  for (let t = 6200; t <= 7700; t += 100) { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); }
  assert.equal(FakeRecorder.made.length, 1);
  assert.equal(FakeRecorder.made[0].options.mimeType, 'video/mp4');
  // The clip is encoded in real time (2.5 s before the blink + 1.5 s after), so a slow CI
  // machine can take a little over 4 s: wait for it rather than a fixed 5 s.
  for (let waited = 0; h.el('clip-btn').disabled && waited < 12000; waited += 250) {
    await new Promise(resolve => setTimeout(resolve, 250));
    await h.settle();
  }
  assert.equal(h.el('clip-btn').disabled, false);
  assert.equal(h.el('clip-btn').innerText, 'Share clip');
  assert.equal(h.el('clip-preview').src, 'blob:clip');
  assert.equal(h.el('clip-preview').classList.contains('hidden'), false);
  // Back to the menu drops the clip.
  h.debug.showMenu();
  assert.equal(h.el('clip-btn').classList.contains('hidden'), true);
  assert.equal(h.el('clip-preview').src, '');

  // A Balloon round ended without a real game over (no score to show): no clip.
  h.debug.startGame('BALLOON'); await h.settle(); await h.timers();
  h.debug.endGame('BALLOON_OVER');
  assert.equal(h.el('clip-btn').classList.contains('hidden'), true);
  // A lost face is not a blink: no clip.
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.debug.endGame('DISQUALIFIED');
  assert.equal(h.el('clip-btn').classList.contains('hidden'), true);
  assert.equal(FakeRecorder.made.length, 1);
});

test('one tap after a round shares the finished clip as a video file; without a clip it shares the photo', async () => {
  class FakeRecorder {
    static isTypeSupported(type) { return type === 'video/mp4'; }
    start() {}
    stop() { queueMicrotask(() => { this.ondataavailable({ data: new Blob(['clip'], { type: 'video/mp4' }) }); this.onstop(); }); }
  }
  function HTMLCanvasElement() {}
  HTMLCanvasElement.prototype.captureStream = () => ({});
  const shared = [];
  const nav = { canShare: ({ files }) => files.every(f => f instanceof File), share: async data => { shared.push(data); } };
  const h = harness(undefined, undefined, { nav, win: { MediaRecorder: FakeRecorder, HTMLCanvasElement }, extra: { File, atob, URL: { createObjectURL: () => 'blob:clip', revokeObjectURL() {} } } });
  Object.assign(h.el('output_canvas'), { width: 640, height: 480 });
  h.setEye(.3);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.el('quick-share').classList.contains('hidden'), true, 'nothing to share during a round');
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  for (let t = 4000; t <= 6000; t += 100) { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); }
  h.setBlinking(true); h.setClock(6100); h.tickInference(); h.deliver(); await h.settle();
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('quick-share').classList.contains('hidden'), false);
  assert.equal(h.el('quick-share-btn').disabled, true);
  assert.equal(h.el('quick-share-btn').innerText, 'Making your clip…');
  h.setBlinking(false);
  for (let t = 6200; t <= 7700; t += 100) { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); }
  for (let waited = 0; h.el('quick-share-btn').disabled && waited < 12000; waited += 250) {
    await new Promise(resolve => setTimeout(resolve, 250));
    await h.settle();
  }
  assert.equal(h.el('quick-share-btn').disabled, false);
  assert.match(h.el('quick-share-btn').innerText, /Share your clip$/);
  assert.match(h.el('quick-share-note').innerText, /TikTok or Reels/);
  await h.click('quick-share-btn');
  assert.equal(shared.length, 1);
  assert.equal(shared[0].files[0].type, 'video/mp4');
  assert.match(shared[0].files[0].name, /^blink-stop-clip\.mp4$/);
  assert.match(shared[0].text, /#BlinkStop/);

  // A lost face makes no clip, but the framed photo is still one tap away.
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.debug.endGame('DISQUALIFIED');
  await h.timers();
  assert.equal(h.el('quick-share').classList.contains('hidden'), false);
  assert.match(h.el('quick-share-btn').innerText, /Share your photo$/);
  await h.click('quick-share-btn');
  assert.equal(shared.length, 2);
  assert.equal(shared[1].files[0].type, 'image/jpeg');
  // Home clears it.
  h.debug.showMenu();
  assert.equal(h.el('quick-share').classList.contains('hidden'), true);
});

test('a game started from the menu shows the live camera to pick a look, then calibrates; Home goes back', async () => {
  const h = harness();
  for (const id of ['game-hud', 'calibration-screen', 'game-over-screen']) h.el(id).classList.add('hidden'); // as in index.html
  h.click('surprise-start-btn'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'SKIN_PICK');
  assert.equal(h.el('skin-pick-screen').classList.contains('hidden'), false);
  assert.equal(h.el('menu-screen').classList.contains('hidden'), true);
  assert.equal(h.el('skin-pick-mode').textContent, 'Surprise');
  assert.equal(h.el('home-fab').classList.contains('hidden'), false);
  h.click('skin-pick-play');
  assert.equal(h.debug.getState(), 'CALIBRATING');
  assert.equal(h.el('skin-pick-screen').classList.contains('hidden'), true);

  // Home from the pick screen stops the camera and lands on the main menu.
  h.click('surprise-start-btn'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'SKIN_PICK');
  h.click('home-fab');
  assert.equal(h.debug.getState(), 'MENU');
  assert.equal(h.el('skin-pick-screen').classList.contains('hidden'), true);
  assert.equal(h.el('home-fab').classList.contains('hidden'), true);

  // Retry and direct starts skip the pick.
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'CALIBRATING');
});
test('get ready: two blinks start the round; one stray blink, or touching a look, does not', async () => {
  const h = harness();
  for (const id of ['game-hud', 'calibration-screen', 'game-over-screen']) h.el(id).classList.add('hidden');
  h.click('surprise-start-btn'); await h.settle(); await h.timers();
  const frame = async (t, eye) => { h.setEye(eye); h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); };
  let t = 0;
  const open = async ms => { for (const end = t + ms; t < end;) await frame(t += 100, .3); };
  const blink = async () => { await frame(t += 60, .05); await frame(t += 60, .3); };
  await open(1600);
  const prompt = h.el('ready-prompt');
  assert.equal(prompt.dataset.state, 'ready');
  assert.match(h.el('ready-text').textContent, /Blink twice/);
  // Everyone blinks without meaning to: one, then nothing.
  await blink(); await open(200);
  assert.equal(prompt.dataset.state, 'one');
  await open(1500);
  assert.equal(prompt.dataset.state, 'ready');
  // Choosing a look: blinks don't count until the hand is away.
  h.touch('skin-pick-screen'); await blink(); await open(200); await blink(); await open(700);
  assert.equal(h.debug.getState(), 'SKIN_PICK');
  await open(1600);
  await blink(); await open(200); await blink();
  assert.equal(prompt.dataset.state, 'go');
  await open(600);
  assert.equal(h.debug.getState(), 'PLAYING', 'no countdown, no extra tap');
  assert.ok(Math.abs(h.threshold() - .3 * .78) < 1e-9, 'the same blink line the longer setup gives');
});
test('results show your saved best, and NEW BEST when you beat it', () => {
  const store = new Map([['blink_best_CLASSIC', '1e12']]);
  const h = harness({ getItem: key => store.get(key) ?? null, setItem(key, value) { store.set(key, value); } });
  h.debug.endGame('BLINK');
  assert.equal(h.el('restart-btn').innerText, 'Play again');
  assert.match(h.el('best-score').innerText, /^Your best: /);
  assert.equal(store.get('blink_best_CLASSIC'), '1e12');
  store.set('blink_best_CLASSIC', '-1');
  h.debug.endGame('BLINK');
  assert.equal(h.el('best-score').innerText, 'New best!');
  assert.ok(Number(store.get('blink_best_CLASSIC')) >= 0);
});
test('Quick Games: Flash scores your fastest blink after green, in ms', async () => {
  const h = harness();
  h.debug.startGame('FLASH'); await h.settle(); await h.timers();
  let t = 0;
  const frame = async () => { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); t += 100; };
  while (t < 4000) await frame();
  assert.equal(h.debug.getState(), 'FLASH');
  assert.equal(h.el('quick-stage').classList.contains('hidden'), false);
  assert.equal(h.el('hud-label').innerText, 'Try');
  let hits = 0;
  while (h.debug.getState() === 'FLASH' && t < 60000) {
    await frame();
    if (h.el('quick-stage').classList.contains('go')) {
      h.setBlinking(true); await frame();
      h.setBlinking(false); await frame();
      hits++;
    }
  }
  assert.equal(hits, 3);
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-label').innerText, 'Fastest blink');
  assert.match(h.el('final-score-val').innerText, /^\d+ ms$/);
  assert.match(h.el('final-score-sub').innerText, /^Your tries: \d+ ms · \d+ ms · \d+ ms$/);
  assert.equal(h.el('quick-stage').classList.contains('hidden'), true);
});

test('Quick Games: Blink Beat ends after three missed notes and counts hits', async () => {
  const h = harness();
  h.debug.startGame('BEAT'); await h.settle(); await h.timers();
  let t = 0;
  const frame = async () => { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); t += 100; };
  while (h.debug.getState() !== 'BEAT' && t < 8000) await frame();
  assert.equal(h.debug.getState(), 'BEAT');
  assert.equal(h.el('hud-label').innerText, 'Hits');
  assert.equal(h.el('lives-display').classList.contains('hidden'), false);
  assert.equal(h.el('balloon-layer').classList.contains('hidden'), false, 'the note lane is drawn over the camera');
  assert.equal(h.el('quick-stage').classList.contains('hidden'), true);
  // Never blink: notes slide past and each miss costs a life.
  while (h.debug.getState() === 'BEAT' && t < 120000) await frame();
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-val').innerText, '0');
  assert.equal(h.el('final-score-label').innerText, 'Notes hit');
  assert.equal(h.el('lives-display').classList.contains('hidden'), true);
  assert.equal(h.el('balloon-layer').classList.contains('hidden'), true);
});

test('cancelling Home mid-round carries on instead of ending the round', async () => {
  let onConfirm = () => true;
  const h = harness(undefined, undefined, { extra: { confirm: (...a) => onConfirm(...a) } });
  h.debug.startGame('BALLOON'); await h.settle(); await h.timers();
  let t = 0;
  const frame = async () => { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); t += 100; };
  while (h.debug.getState() !== 'BALLOON' && t < 8000) await frame();
  assert.equal(h.debug.getState(), 'BALLOON');
  // The question stays open for five seconds, then the player taps Cancel.
  onConfirm = () => { t += 5000; h.setClock(t); return false; };
  h.click('home-btn');
  for (let i = 0; i < 5; i++) await frame();
  assert.equal(h.debug.getState(), 'BALLOON', 'the pause is not a face lost');
  onConfirm = () => true;
  h.click('home-btn');
  assert.equal(h.debug.getState(), 'MENU');
});

test('Flash shows no green GO, and a round with every try timed out saves no best', async () => {
  const saved = [];
  const h = harness({ getItem: () => null, setItem(key, value) { saved.push(key); } });
  h.el('go-flash').classList.add('hidden');
  h.debug.startGame('FLASH'); await h.settle(); await h.timers();
  let t = 0;
  const frame = async () => { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); t += 100; };
  while (h.debug.getState() !== 'FLASH' && t < 8000) await frame();
  assert.equal(h.debug.getState(), 'FLASH');
  assert.equal(h.el('go-flash').classList.contains('hidden'), true, 'green means blink in Flash, so no GO flash');
  while (h.debug.getState() === 'FLASH' && t < 60000) await frame();
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-label').innerText, 'No blink in time');
  assert.equal(saved.includes('blink_best_FLASH'), false);
});

test('glancing away in a timed round shows a come-back countdown before the round ends', async () => {
  const h = harness();
  h.el('come-back').classList.add('hidden');
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  let t = 0;
  const frame = async () => { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); t += 100; };
  while (h.debug.getState() !== 'PLAYING' && t < 8000) await frame();
  assert.equal(h.debug.getState(), 'PLAYING');
  // Away for two seconds: still playing, with the countdown up.
  h.setEye(null);
  for (let i = 0; i < 20; i++) await frame();
  assert.equal(h.debug.getState(), 'PLAYING');
  assert.equal(h.el('come-back').classList.contains('hidden'), false);
  assert.match(h.el('come-back').textContent, /Come back! [12]/);
  // Back in view: the round carries on and the countdown goes away.
  h.setEye(.3);
  for (let i = 0; i < 5; i++) await frame();
  assert.equal(h.debug.getState(), 'PLAYING');
  assert.equal(h.el('come-back').classList.contains('hidden'), true);
  // Away past the countdown: the round ends.
  h.setEye(null);
  for (let i = 0; i < 60 && h.debug.getState() === 'PLAYING'; i++) await frame();
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('come-back').classList.contains('hidden'), true);
});

test('results have one Share button that opens and closes the share sheet', () => {
  const h = harness();
  h.el('share-sheet').classList.add('hidden');
  h.debug.endGame('BLINK');
  h.click('share-open-btn');
  assert.equal(h.el('share-sheet').classList.contains('hidden'), false);
  h.click('share-close-btn');
  assert.equal(h.el('share-sheet').classList.contains('hidden'), true);
  h.click('share-open-btn');
  h.debug.showMenu();
  assert.equal(h.el('share-sheet').classList.contains('hidden'), true, 'leaving the results closes the sheet');
});

test('Gas Pump: the Precision screen starts it, the HUD shows dollars, and a blink stops the pump', async () => {
  const saved = new Map();
  const h = harness({ getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) });
  h.setEye(.3);
  h.click('pump-start-btn'); await h.settle(); await h.timers();
  assert.equal(h.debug.getState(), 'SKIN_PICK');
  assert.equal(h.el('skin-pick-mode').textContent, 'Gas Pump');
  h.click('skin-pick-play'); await h.settle();
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'PLAYING');
  h.raf();
  assert.match(h.el('score').innerText, /^\$\d+\.\d{2}$/);
  h.setBlinking(true); h.setClock(4100); h.tickInference(); h.deliver(); await h.settle();
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-label').innerText, 'Off $10.00 by');
  assert.match(h.el('final-score-sub').innerText, /^You stopped the pump at \$\d+\.\d{2}$/);
  assert.equal(h.el('game-over-title').innerText, 'Stopped short');
  assert.ok(saved.has('blink_best_PUMP'), 'its own best, apart from Precision');
});

test('first round: a one-blink check learns the blink line, shows it was seen, then starts', async () => {
  const saved = {};
  const h = harness({ getItem: () => null, setItem(k, v) { saved[k] = v; } }, undefined, { blinkTest: true });
  h.setEye(.3);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  const frame = async (t, eye) => { h.setEye(eye); h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); };
  let t = 0;
  for (let i = 0; i < 12; i++) await frame(t += 350, .3);
  assert.equal(h.debug.getState(), 'CALIBRATING');
  assert.equal(h.el('calibration-status').innerText, 'Now blink once');
  await frame(t += 50, .08);
  assert.equal(h.el('eye-light').dataset.state, 'closed');
  await frame(t += 50, .3);
  assert.equal(h.el('calibration-status').innerText, 'Got it ✓');
  assert.equal(h.el('eye-light').dataset.state, 'seen');
  assert.ok(Math.abs(h.threshold() - .21) < 1e-9, 'a deep blink sets the line at 70% of open');
  assert.equal(saved.blink_line, '0.700');
  await frame(t += 800, .3);
  assert.equal(h.debug.getState(), 'PLAYING');
});

test('no blink seen in the check: the round starts anyway with the usual line', async () => {
  const h = harness({ getItem: () => null, setItem() {} }, undefined, { blinkTest: true });
  h.setEye(.3);
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  let t = 0;
  for (let i = 0; i < 12; i++) { h.setClock(t += 350); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.el('calibration-status').innerText, 'Now blink once');
  for (let i = 0; i < 12; i++) { h.setClock(t += 500); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'PLAYING');
  assert.ok(Math.abs(h.threshold() - .3 * .78) < 1e-9);
});

// Launch review, December 2026: things that used to lose a player's score.
async function playing(h, mode = 'CLASSIC') {
  h.debug.startGame(mode); await h.settle(); await h.timers();
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
}
// Plays on until a balloon floats into the zone, then blinks.
async function popOne(h, from) {
  let t = from;
  const frame = async () => { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); t += 100; };
  const ready = () => h.debug.balloonRound().balloons.some(b => !b.popped && b.y < balloons.POP_ZONE.bottom - .03 && b.y > balloons.POP_ZONE.top + .03);
  while (!ready() && t < from + 20000) await frame();
  h.setBlinking(true); await frame(); h.setBlinking(false); await frame();
  assert.equal(h.debug.balloonRound().score, 1);
  return t;
}
const leave = h => { h.document.hidden = true; h.visibility(); };
const comeBack = async h => { h.document.hidden = false; h.visibility(); await h.settle(); };

test('switching apps on the results screen keeps the results and lets go of the camera', async () => {
  const h = harness();
  await playing(h);
  h.debug.endGame('BLINK');
  const score = h.el('final-score-val').innerText;
  leave(h);
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.ok(h.tracks[0].stops >= 1);
  await comeBack(h);
  assert.equal(h.el('final-score-val').innerText, score);
  assert.match(h.el('selfie-preview').src, /^data:image/, 'the photo was finished on the way out');
});

test('a phone call mid-round keeps the balloons already popped; with none popped it goes home', async () => {
  const h = harness();
  await playing(h, 'BALLOON');
  await popOne(h, 4000);
  leave(h);
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-val').innerText, '1');
  assert.match(h.el('final-score-sub').innerText, /You left the game/);
  const empty = harness();
  await playing(empty, 'BALLOON');
  leave(empty);
  assert.equal(empty.debug.getState(), 'MENU');
});

test('a browser that blocks storage can still play, go home and pass the phone', async () => {
  const h = harness(undefined, undefined, { blockStorage: true });
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.debug.endGame('BLINK');
  h.debug.showMenu();
  assert.equal(h.debug.getState(), 'MENU');
  h.el('party-names').value = 'Ana, Ben';
  h.click('party-start-btn');
  assert.equal(h.debug.getState(), 'PARTY');
});

test('a frozen camera is not scored', async () => {
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  h.freezePicture(true);
  for (let t = 1000; t <= 1600; t += 200) { h.setClock(t); h.tickInference(); if (h.pendingSend()) { h.deliver(); await h.settle(); } }
  h.setClock(2000); h.tickInference();
  assert.equal(h.pendingSend(), 0, 'the same picture again and again never reaches the tracker');
  h.freezePicture(false);
  h.setClock(2300); h.tickInference();
  assert.equal(h.pendingSend(), 1, 'real pictures count again at once');
});

test('Pass the Phone: a Balloon Pop turn ends at a minute, with its pops counted', async () => {
  const h = harness();
  h.el('party-names').value = 'Ana, Ben';
  h.document.querySelector('input[name="party-game"]:checked').value = 'BALLOON';
  h.click('party-start-btn');
  h.click('party-go-btn'); await h.settle(); await h.timers();
  for (let i = 0; i < 10; i++) { h.setClock(i * 400); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'BALLOON');
  await popOne(h, 4000);
  h.debug.balloonRound().update = () => []; // nothing gets away in this test
  for (let t = 10000; t < 66000 && h.debug.getState() === 'BALLOON'; t += 100) { h.setClock(t); h.tickInference(); h.deliver(); await h.settle(); h.raf(); }
  assert.equal(h.debug.getState(), 'GAME_OVER');
  assert.equal(h.el('final-score-val').innerText, '1');
});

test('a tracker that keeps failing explains itself, and never wipes finished results', async () => {
  const fail = async h => { h.muteEngine(true); for (let i = 0; i < 40 && h.el('input_video').srcObject; i++) { h.setClock(5000 + i * 40); h.tickInference(); if (h.pendingSend()) h.deliver(); await h.settle(); } };
  const h = harness();
  h.debug.startGame('CLASSIC'); await h.settle(); await h.timers();
  await fail(h);
  assert.equal(h.debug.getState(), 'MENU');
  assert.match(h.el('camera-error').textContent, /eye tracker stopped working/i);
  const done = harness();
  await playing(done);
  done.debug.endGame('BLINK');
  await fail(done);
  assert.equal(done.debug.getState(), 'GAME_OVER');
});

test('Sharpeye keeps one-minute scores apart from the longer rounds before them, and remembers its theme', () => {
  const kept = new Map([['blink_lb_SHARPEYE', '[{"name":"AP","score":240}]'], ['blink_best_SHARPEYE', '240'], ['blink_sharp_look', 'LASER']]);
  const h = harness({ getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) });
  assert.equal(h.debug.Leaderboard.get('SHARPEYE').length, 0, 'the minute starts with an empty board');
  assert.equal(h.debug.Leaderboard.save('SHARPEYE', 70, 'AP'), true);
  assert.equal(h.debug.Leaderboard.get('SHARPEYE')[0].score, 70);
  assert.equal(kept.get('blink_lb_SHARPEYE'), '[{"name":"AP","score":240}]', 'the old scores are still on the device');
  assert.equal(h.debug.Leaderboard.save('RUSH', 12, 'AP'), true);
  assert.ok(kept.has('blink_lb_RUSH'), 'every other game keeps its place');
  assert.equal(h.debug.sharpLook(), 'LASER');
});
