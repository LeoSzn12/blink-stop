import test from 'node:test';
import assert from 'node:assert/strict';
import { createTapBlink } from '../src/gameRules.mjs';

const T = 0.225;

test('a blink seen in a single frame counts once', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.3 }, T), false);
    assert.equal(tap.observe({ minEar: 0.22 }, T), true);
    assert.equal(tap.observe({ minEar: 0.3 }, T), false);
});

test('eyes only a little narrower than open do not count', () => {
    const tap = createTapBlink();
    // Open eye about 0.3; the close line is 0.2475.
    assert.equal(tap.observe({ minEar: 0.26, ear: 0.27 }, T), false);
});

test('a low reading counts when only one eye\'s number is known', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.17, ear: 0.235 }, T), true);
});

test('a wink (one eye shut, the other wide open) does not count', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.17, maxEar: 0.3 }, T), false);
});

test('a real blink with one eye a little behind the other still counts', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.15, maxEar: 0.26 }, T), true);
});

test('while laughing, eyes squeezed about two thirds shut do not count', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.17, maxEar: 0.19, laughing: true, fastClose: false }, T), false);
    assert.equal(tap.observe({ minEar: 0.2, maxEar: 0.21, laughing: true, fastClose: true }, T), false, 'not deep enough while laughing');
});

test('a real blink during a laugh, snapping shut from open, still counts', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.08, maxEar: 0.1, laughing: true, fastClose: true }, T), true);
});

test('both eyes clearly closing in one frame counts', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.2, ear: 0.21 }, T), true);
});

test('holding the eyes shut pops only once', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.1 }, T), true);
    for (let i = 0; i < 5; i++) assert.equal(tap.observe({ minEar: 0.1, blinking: true }, T), false);
});

test('the eye has to open properly before the next blink counts', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.2 }, T), true);
    assert.equal(tap.observe({ minEar: 0.255 }, T), false); // between the lines: still closed
    assert.equal(tap.observe({ minEar: 0.2 }, T), false);
    assert.equal(tap.observe({ minEar: 0.27 }, T), false); // properly open
    assert.equal(tap.observe({ minEar: 0.2 }, T), true);
});

test('the detector flag alone counts as a blink', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.3, blinking: true }, T), true);
});

test('bad readings never count and reset clears a held blink', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe(null, T), false);
    assert.equal(tap.observe({ minEar: NaN }, T), false);
    assert.equal(tap.observe({ minEar: 0.1 }, 0), false);
    assert.equal(tap.observe({ minEar: 0.1 }, T), true);
    tap.reset();
    assert.equal(tap.closed, false);
    assert.equal(tap.observe({ minEar: 0.1 }, T), true);
});

test('eyes that stay a bit narrower after a blink (looking down at the notes) still re-arm', () => {
    const tap = createTapBlink();
    assert.equal(tap.observe({ minEar: 0.18 }, T), true);
    // Open again, but only to 0.255: below the reopen line, above the close line.
    for (let i = 0; i < 5; i++) assert.equal(tap.observe({ minEar: 0.255 }, T), false);
    assert.equal(tap.closed, true);
    assert.equal(tap.observe({ minEar: 0.255 }, T), false);
    assert.equal(tap.closed, false);
    assert.equal(tap.observe({ minEar: 0.18 }, T), true);
});
