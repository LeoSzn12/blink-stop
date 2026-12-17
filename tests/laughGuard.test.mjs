import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlinkDetector, createFaceBaseline, createLaughGuard, LAUGH } from '../src/gameRules.mjs';
import { createDebugTrace, wantsDebugTrace } from '../src/debugTrace.mjs';

const T = 0.22;

test('straight face: the detector works exactly as before (no face cues given)', () => {
    const d = createBlinkDetector(T);
    assert.equal(d.observe(0.3), false);
    assert.equal(d.observe(0.2), false, 'one frame just under the line waits for a second');
    assert.equal(d.observe(0.2), true);
    const deep = createBlinkDetector(T);
    assert.equal(deep.observe(0.1), true, 'one deep frame is enough');
});

test('a wink does not pop a balloon, a blink with both eyes does', () => {
    const d = createBlinkDetector(T);
    assert.equal(d.observe(0.1, { maxEar: 0.3 }), false);
    assert.equal(d.observe(0.1, { maxEar: 0.3 }), false);
    assert.equal(d.observe(0.1, { maxEar: 0.15 }), true);
});

test('while laughing, slowly narrowed eyes never count, a quick blink from open does', () => {
    const d = createBlinkDetector(T);
    for (let i = 0; i < 10; i++) assert.equal(d.observe(0.16, { maxEar: 0.17, laughing: true, fastClose: false }), false);
    assert.equal(d.observe(0.08, { maxEar: 0.09, laughing: true, fastClose: false }), false, 'squeezed shut from a squint is still the laugh');
    const fresh = createBlinkDetector(T);
    assert.equal(fresh.observe(0.08, { maxEar: 0.09, laughing: true, fastClose: true }), true);
});

test('face baseline is the middle of calibration frames, and needs a few', () => {
    const b = createFaceBaseline();
    for (const m of [0.04, 0.05, 0.06, 0.05]) b.observe({ mouth: m, smile: 0.5 });
    assert.equal(b.value(), null);
    b.observe({ mouth: 0.9, smile: 0.5 });
    assert.deepEqual(b.value(), { mouth: 0.05, smile: 0.5 }, 'one odd frame does not move it');
    b.observe({ mouth: NaN, smile: 0.5 });
    b.reset();
    assert.equal(b.value(), null);
});

test('laugh guard: an open mouth or a wide smile marks a laugh that lingers briefly', () => {
    const g = createLaughGuard();
    const line = 0.22;
    assert.equal(g.observe({ minEar: 0.3, mouth: 0.4, smile: 0.7 }, line, 0).laughing, false, 'no baseline, no laugh guard');
    g.setBaseline({ mouth: 0.05, smile: 0.5 });
    assert.equal(g.observe({ minEar: 0.3, mouth: 0.06, smile: 0.51 }, line, 0).laughing, false);
    assert.equal(g.observe({ minEar: 0.3, mouth: 0.05 + LAUGH.MOUTH_OPEN + 0.05, smile: 0.5 }, line, 100).laughing, true);
    assert.equal(g.observe({ minEar: 0.3, mouth: 0.05, smile: 0.5 * LAUGH.SMILE_WIDE + 0.02 }, line, 200).laughing, true);
    assert.equal(g.observe({ minEar: 0.3, mouth: 0.05, smile: 0.5 }, line, 200 + LAUGH.HOLD_MS).laughing, true);
    assert.equal(g.observe({ minEar: 0.3, mouth: 0.05, smile: 0.5 }, line, 201 + LAUGH.HOLD_MS).laughing, false);
});

test('laugh guard: a fast close means the eyes were open a moment ago', () => {
    const g = createLaughGuard();
    g.setBaseline({ mouth: 0.05, smile: 0.5 });
    g.observe({ minEar: 0.3 }, 0.22, 1000);
    assert.equal(g.observe({ minEar: 0.1 }, 0.22, 1000 + LAUGH.FAST_MS).fastClose, true);
    assert.equal(g.observe({ minEar: 0.1 }, 0.22, 1001 + LAUGH.FAST_MS).fastClose, false);
});

test('debug trace is off unless #debug is in the address, and keeps only numbers', () => {
    assert.equal(wantsDebugTrace({ hash: '', search: '' }), false);
    assert.equal(wantsDebugTrace({ hash: '#daily', search: '' }), false);
    assert.equal(wantsDebugTrace({ hash: '#debug', search: '' }), true);
    assert.equal(wantsDebugTrace({ hash: '', search: '?x=1&debug' }), true);
    assert.equal(wantsDebugTrace(undefined), false);
    const trace = createDebugTrace(3);
    for (let i = 0; i < 5; i++) trace.push(i * 33.3, 'PLAYING', { left: 0.3, right: 0.29, minEar: 0.29, maxEar: 0.3, mouth: 0.05, smile: 0.5, laughing: i === 4 }, 0.22);
    assert.equal(trace.size, 3);
    const csv = trace.csv().trim().split('\n');
    assert.equal(csv[0], 't,state,left,right,minEar,maxEar,mouth,smile,laughing,fastClose,blinking,line');
    assert.equal(csv.length, 4);
    assert.match(csv[3], /^133,PLAYING,0\.3,0\.29,0\.29,0\.3,0\.05,0\.5,1,0,0,0\.22$/);
});
