import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { measurePose, createHeadAim, createMovingBlink, REACH } from '../src/aim.mjs';
import { createSharpRound, createTargetDraw, targetAt, drawSharp, sharpField, SHELF, SHARP_S, SHARP_LOOKS, STREAK_BONUS, STREAK_POINTS } from '../src/sharpeye.mjs';
import { createNinjaRound, ninjaWave, itemY, isUp, clearTime, drawNinja, SLICE_LINE, NINJA_LIVES, GOLD_FRUIT } from '../src/ninja.mjs';
import { createArcade, eyePlaces, onScreen } from '../src/arcade.mjs';
import { POINT_GAMES, POINT_MODES, pointTitle } from '../src/pointGames.mjs';
import { resultDetails, challengeCode, parseChallenge, challengeUrl, parseChallengeLink, challengeHeadline, inviteLine, formatScore } from '../src/share.mjs';
import { selfieCaption } from '../src/skins.mjs';
import { createParty, restoreParty } from '../src/party.mjs';

// ---------- Aiming ----------
// A plain head: turn and tilt in degrees, moved about and leaned over, 200 pixels wide.
const W = 480, H = 640;
function head({ yaw = 0, pitch = 0, x = 240, y = 320, lean = 0, size = 200 } = {}) {
    const lm = [], r = Math.PI / 180, put = (list, px, py) => { for (const i of list) { const c = Math.cos(lean * r), s = Math.sin(lean * r); lm[i] = { x: (x + px * c - py * s) / W, y: (y + px * s + py * c) / H, z: 0 }; } };
    put([234, 93, 127], -size / 2, 0); put([454, 323, 356], size / 2, 0);
    put([1, 4, 5, 45, 275], yaw * 0.0172 * size, (0.12 + pitch * 0.011) * size);
    return lm;
}
function look(aim, pose, from, frames, step = 33, steady = true) {
    let now = from, point;
    for (let i = 0; i < frames; i++, now += step) { aim.observe(measurePose(head(pose), W, H), now, steady); point = aim.point(now); }
    return { now, point };
}
const near = (a, b, room, text) => assert.ok(Math.abs(a - b) <= room, `${text}: ${a} should be near ${b}`);

test('the aim follows the turn of the head, not where the face sits, how big it is or how it leans', () => {
    const still = measurePose(head(), W, H);
    for (const moved of [{ x: 150 }, { y: 420 }, { size: 120 }, { lean: 18 }, { x: 300, y: 200, lean: -12, size: 260 }]) {
        const pose = measurePose(head(moved), W, H);
        near(pose.x, still.x, 0.002, JSON.stringify(moved)); near(pose.y, still.y, 0.002, JSON.stringify(moved));
    }
    assert.ok(measurePose(head({ yaw: 10 }), W, H).x > still.x + 0.1);
    assert.equal(measurePose([], W, H), null);
    assert.equal(measurePose(null, W, H), null);
});

test('small turns reach every target, mirrored like the picture, and holding still holds still', () => {
    const aim = createHeadAim();
    assert.equal(aim.point(0), null, 'nothing to show before the first look');
    let { now, point } = look(aim, {}, 0, 20);
    assert.ok(aim.ready);
    near(point.x, 0.5, 0.01, 'middle'); near(point.y, 0.5, 0.01, 'middle');
    ({ now, point } = look(aim, { yaw: 11 }, now, 15));
    assert.ok(point.x < 0.12, `11 degrees reaches the side targets (${point.x})`);
    ({ now, point } = look(aim, { yaw: -11 }, now, 20));
    assert.ok(point.x > 0.88, `and the other side (${point.x})`);
    ({ now, point } = look(aim, { pitch: -9 }, now, 20));
    assert.ok(point.y < SHELF.top + 0.03, `9 degrees up reaches the top shelf (${point.y})`);
    ({ now, point } = look(aim, { pitch: 10 }, now, 20));
    assert.ok(point.y > SHELF.bottom - 0.03, `10 degrees down reaches the bottom shelf (${point.y})`);
    assert.ok(point.y <= REACH.bottom && point.x >= REACH.left);
});

test('sitting askew never locks part of the screen away: past the edge the middle comes along', () => {
    const aim = createHeadAim();
    let { now, point } = look(aim, {}, 0, 20);
    ({ now, point } = look(aim, { yaw: 30 }, now, 30));
    near(point.x, REACH.left, 0.01, 'stops at the edge');
    ({ now, point } = look(aim, { yaw: 17 }, now, 25));
    near(point.x, 0.5, 0.06, '13 degrees back is the middle again');
});

test('a blink cannot move the aim, and a shot uses where it was before', () => {
    const aim = createHeadAim();
    let { now, point } = look(aim, { pitch: 0 }, 0, 20);
    const before = point;
    ({ now, point } = look(aim, { pitch: 4 }, now, 5, 33, false)); // the tracker's nose dips while the eyes are shut
    near(point.y, before.y, 0.004, 'held');
    assert.ok(aim.trail(now).every(p => Math.abs(p.y - before.y) < 0.01));
    aim.reset();
    assert.equal(aim.ready, false);
});

test('blinks are read while the head turns: every blink fires once, a turn or a squint never does', () => {
    const eye = (left, right) => ({ left, right });
    for (const step of [33, 66, 100]) {
        const blink = createMovingBlink(); let now = 0, fired = 0;
        const send = (l, r) => { const seen = blink.observe(eye(l, r), now); fired += seen.fired ? 1 : 0; now += step; return seen; };
        for (let i = 0; i < 10; i++) send(0.33, 0.33);
        // Turning: the far eye narrows, the near one looks wider. Measured on the real tracker.
        for (let i = 0; i <= 20; i++) { const s = send(0.33 - i * 0.002, 0.33 + i * 0.006); assert.ok(s.steady, 'a turn is not a blink'); }
        for (let i = 0; i <= 20; i++) send(0.29 + i * 0.005, 0.45 - i * 0.008);
        assert.equal(fired, 0, `no shots from turning at ${step} ms`);
        for (let n = 1; n <= 4; n++) {
            assert.equal(send(0.05, 0.04).fired, true, `blink ${n} at ${step} ms`);
            assert.equal(send(0.06, 0.05).fired, false, 'held shut fires once');
            for (let i = 0; i < 8; i++) send(0.38, 0.3);
        }
        assert.equal(fired, 4);
        send(0.05, 0.31); // a wink
        assert.equal(fired, 4, 'a wink is not a shot');
        assert.deepEqual(blink.observe(null, now), { fired: false, steady: false });
    }
});

// ---------- Sharpeye ----------
function playSharp({ seed = 1, seconds = 1.6, miss = 0, limit = 600000 } = {}) {
    const round = createSharpRound({ seed }); round.setView(sharpField(390, 844));
    let now = 0, wait = seconds * 1000, shots = 0, most = 0; const kinds = new Set();
    for (; !round.done(now) && now < limit; now += 16) {
        round.update(now); most = Math.max(most, round.targets.filter(t => !t.hitAt && !t.leftAt).length);
        round.targets.forEach(t => kinds.add(t.kind));
        if (now >= wait) {
            const target = round.targets.find(t => !t.hitAt && !t.leftAt && now - t.bornAt > 300);
            if (target) { const place = targetAt(target, now), off = shots++ % 10 < miss ? 0.3 : 0.03; round.fire(now, [{ t: now, x: place.x + (place.x > 0.5 ? -off : off), y: place.y }]); wait = now + seconds * 1000; }
        }
    }
    return { round, seconds: round.elapsed(now), most, kinds };
}

test('Sharpeye: one minute for everyone, and better aim scores more in it', () => {
    const idle = playSharp({ seconds: 9999 }), slow = playSharp({ seconds: 3 }), fair = playSharp({ seconds: 1.8, miss: 2 }), sharp = playSharp({ seconds: 0.9 });
    assert.equal(SHARP_S, 60);
    for (const run of [idle, slow, fair, sharp]) near(run.seconds, SHARP_S + 1, 0.5, 'a minute, however well you aim');
    assert.equal(idle.round.score, 0);
    assert.ok(slow.round.score > 10 && fair.round.score > slow.round.score && sharp.round.score > fair.round.score * 1.5, `${slow.round.score} ${fair.round.score} ${sharp.round.score}`);
    assert.ok(sharp.most <= 3, 'never crowded');
    assert.deepEqual([...sharp.kinds].sort(), ['BULL', 'CAN', 'DUCK', 'STAR']);
});

test('Sharpeye: a blink that hits nothing costs only the streak, and no hit adds time', () => {
    const round = createSharpRound({ seed: 3 }); round.setView(sharpField(400, 800));
    let now = 0; for (; now < 900; now += 16) round.update(now);
    const left = round.timeLeft();
    assert.equal(round.fire(now, [{ t: now, x: 0.5, y: 0.5 }]).kind, 'AIR');
    assert.equal(round.timeLeft(), left); assert.equal(round.score, 0);
    assert.equal(round.fire(now + 50, [{ t: now, x: 0.5, y: 0.5 }]), null, 'one blink, one shot');
    assert.equal(round.fire(now + 500, []), null, 'no shot before the aim is known');
    for (let i = 0; i < 12; i++) { const until = now + 900; for (; now < until; now += 16) round.update(now); const t = round.targets.find(t => !t.hitAt && !t.leftAt); if (t) round.fire(now, [{ t: now, ...targetAt(t, now) }]); near(round.timeLeft(), SHARP_S - round.elapsed(now), 0.05, 'the clock only runs down'); }
    assert.ok(round.hits >= 10); assert.ok(round.best >= STREAK_BONUS); assert.equal(round.bulls, round.hits, 'dead centre counts as dead centre');
});

test('Sharpeye: every fifth hit in a row is worth three points more', () => {
    const round = createSharpRound({ seed: 6 }); round.setView(sharpField(400, 800)); let now = 0, plain = 0, hot = 0;
    for (; hot < 2; now += 16) { round.update(now); const t = round.targets.find(t => !t.hitAt && !t.leftAt && now - t.bornAt > 300); const shot = t && round.fire(now, [{ t: now, ...targetAt(t, now) }]); if (!shot) continue; plain += shot.points; hot += shot.hot ? 1 : 0; assert.equal(shot.hot, round.hits % STREAK_BONUS === 0); assert.equal(round.score, plain + hot * STREAK_POINTS); }
    assert.equal(round.hits, 10);
});

test('Sharpeye: targets stand around the face, never on it, and never twice running in one corner', () => {
    for (let seed = 1; seed <= 60; seed++) {
        const draw = createTargetDraw(seed), list = Array.from({ length: 40 }, (_, i) => draw(Math.floor(i / 6)));
        list.forEach((t, i) => {
            for (let ms = 0; ms <= t.stay * 1000; ms += 100) {
                const { x, y } = targetAt({ ...t, bornAt: 0 }, ms);
                assert.ok(x >= 0.08 && x <= 0.92, `${t.kind} stays on screen (${x})`);
                assert.ok(!(x > 0.22 && x < 0.78 && y > 0.3 && y < 0.74), `${t.kind} at ${x}, ${y} covers the face`);
            }
            if (i) assert.notEqual(t.zone, list[i - 1].zone);
        });
        // Same seed, same order, however well anyone plays.
        const again = createTargetDraw(seed); assert.deepEqual(list.map(t => [t.kind, t.zone, t.x, t.y]), list.map(() => again(0)).map(t => [t.kind, t.zone, t.x, t.y]));
    }
});

test('Sharpeye: a moving target counts if the scope was on it just before the eyes closed', () => {
    const round = createSharpRound({ seed: 5 }); round.setView(sharpField(400, 800));
    let now = 0, duck; for (; !duck && now < 60000; now += 16) { round.update(now); const t = round.targets.find(t => !t.hitAt && !t.leftAt && now - t.bornAt > 400); if (t?.vx) duck = t; else if (t) round.fire(now, [{ t: now, ...targetAt(t, now) }]); }
    const seen = now - 150, trail = Array.from({ length: 10 }, (_, i) => ({ t: seen - i * 10, ...targetAt(duck, seen) })).reverse();
    assert.equal(round.fire(now, trail)?.kind, 'HIT');
});

// ---------- Blink Slice ----------
test('Blink Slice: every fruit has a clear moment with no bomb up, long enough to react to', () => {
    for (let seed = 1; seed <= 150; seed++) for (let n = 0; n < 70; n++) {
        const wave = ninjaWave(seed, n), fruit = wave.items.filter(i => i.kind !== 'BOMB'), bombs = wave.items.filter(i => i.kind === 'BOMB');
        assert.deepEqual(wave, ninjaWave(seed, n), 'the same for everyone with this seed');
        assert.ok(wave.items.length <= 4, 'never crowded');
        // All the fruit of a wave can go in one blink: there is a moment with all of it up and no bomb.
        let clear = 0, longest = 0;
        for (let t = 0; fruit.length && t < wave.ends; t += 0.01) { clear = fruit.every(i => isUp(i, t)) && !bombs.some(i => isUp(i, t)) ? clear + 0.01 : 0; longest = Math.max(longest, clear); }
        if (fruit.length) assert.ok(longest >= Math.min(0.45, clearTime(wave.level)) - 0.02, `seed ${seed} wave ${n} ${wave.shape}: ${longest}`);
        for (const i of wave.items) { const top = itemY(i, i.enter + i.air / 2); assert.ok(top > 0.2 && top < SLICE_LINE - 0.08); if (Math.abs(i.x - 0.5) < 0.3) assert.ok(top > 0.58, `the middle stays under the face: ${i.x} ${top}`); }
    }
});

function playNinja({ seed = 1, react = 0.3, slip = 0, limit = 900000 } = {}) {
    const round = createNinjaRound({ seed }); let now = 0, goSince = null, n = 0, waves = 0; const events = [];
    for (; !round.done(now) && now < limit; now += 16) {
        events.push(...round.update(now).map(e => e.kind)); waves = round.number;
        const fruit = round.wave.items.filter(i => i.kind !== 'BOMB' && round.live(i)), ready = round.signal(now) === 'GO' && fruit.every(i => isUp(i, round.time(now)));
        if (!ready) goSince = null; else goSince ??= now;
        if (goSince !== null && now - goSince >= react * 1000) { goSince = null; if (n++ % 10 >= slip) events.push(round.blink(now)?.kind); }
    }
    return { round, waves, events, seconds: now / 1000 };
}

test('Blink Slice: winnable for a long time, harder as it goes, and slips end it', () => {
    const good = playNinja({ react: 0.25, limit: 240000 });
    assert.equal(good.round.over, false, 'quick, careful eyes last four minutes and more');
    assert.ok(!good.events.includes('BOOM'));
    for (const seed of [1, 2, 3, 4]) {
        const slow = playNinja({ seed, react: 0.52 }), sloppy = playNinja({ seed, slip: 3 });
        assert.ok(slow.round.over && slow.waves >= 8, `slow eyes get a real game (${slow.waves} waves)`);
        assert.ok(sloppy.round.over && sloppy.waves >= 6, `${sloppy.waves}`);
    }
    // Blinking all the time is no way to win: the bombs see to that.
    const round = createNinjaRound({ seed: 9 }); let now = 0; for (; !round.done(now) && now < 300000; now += 16) { round.update(now); if (now % 320 === 0) round.blink(now); }
    assert.ok(round.over && now < 90000, `flapping eyes lose (${now})`);
});

test('Blink Slice: natural blinks are fair', () => {
    const round = createNinjaRound({ seed: 2 }); let now = 0;
    round.update(0); assert.equal(round.blink(100).kind, 'AIR', 'nothing up: free');
    const until = (want, limit = 200000) => { for (const end = now + limit; now < end; now += 16) { round.update(now); if (round.signal(now) === want) return true; if (round.signal(now) === 'GO' && want !== 'GO' && round.wave.items.filter(i => i.kind !== 'BOMB').every(i => isUp(i, round.time(now)))) round.blink(now); } };
    until('BOMB');
    assert.equal(round.blink(now).kind === 'BOOM', false, 'a blink that began before the bomb crossed the line is not a hit');
    now += 250; round.update(now);
    const lives = round.livesLeft(), first = round.blink(now);
    assert.equal(first.kind, 'DUD', 'the first bomb of a run is a dud'); assert.equal(round.livesLeft(), lives);
    until('BOMB'); now += 250; round.update(now);
    assert.equal(round.blink(now).kind, 'BOOM'); assert.equal(round.livesLeft(), lives - 1);
    const after = round.number; for (const end = now + 400; now < end; now += 16) round.update(now);
    assert.equal(round.livesLeft(), lives - 1, 'a boom costs one life, not the fruit as well');
    assert.equal(round.number, after + 1);
});

test('Blink Slice: more in one blink is worth more, a late camera still counts', () => {
    const round = createNinjaRound({ seed: 4 }); let now = 0, best = 0;
    for (; now < 120000 && !round.over; now += 16) { round.update(now); const fruit = round.wave.items.filter(i => i.kind !== 'BOMB' && round.live(i)); if (round.signal(now) === 'GO' && fruit.every(i => isUp(i, round.time(now) - 0.25))) { const cut = round.blink(now), gold = fruit.filter(i => i.kind === 'GOLD').length; if (cut?.kind === 'SLICE') { best = Math.max(best, cut.count); assert.equal(cut.points, cut.count - gold + gold * GOLD_FRUIT + cut.count - 1); } } }
    assert.ok(best >= 3); assert.equal(round.best, best);
    const late = createNinjaRound({ seed: 4 }); now = 0; for (; late.signal(now) !== 'GO'; now += 4) late.update(now);
    const item = late.wave.items[0]; now += item.air * 1000 + 60; late.update(now);
    assert.equal(late.signal(now), 'WAIT'); assert.equal(late.blink(now).kind, 'SLICE', 'the blink came before the camera saw it');
    assert.equal(late.livesLeft(), NINJA_LIVES);
});

// ---------- Drawing and running ----------
const canvas = calls => { const own = { measureText: () => ({ width: 50 }), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }; return new Proxy(own, { get: (t, k) => t[k] ?? ((...a) => { for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)}(${a})`); calls.push(k); }), set: () => true }); };

test('both games draw every moment on every screen, still or moving', () => {
    assert.deepEqual(SHARP_LOOKS, ['CARNIVAL', 'LASER']);
    for (const look of SHARP_LOOKS) for (const eyes of [null, [{ x: 150, y: 300 }, { x: 240, y: 300 }]]) for (const [w, h] of [[390, 844], [750, 1334], [1440, 900], [834, 1112]]) for (const reducedMotion of [false, true]) {
        const calls = [], ctx = canvas(calls), ninja = createNinjaRound({ seed: 3 }), sharp = createSharpRound({ seed: 3 }); sharp.setView(sharpField(w, h));
        for (let now = 0; now < 40000; now += 40) {
            ninja.update(now); if (now % 560 === 0) ninja.blink(now); drawNinja(ctx, ninja, w, h, now, { reducedMotion });
            sharp.update(now); const t = sharp.targets.find(t => !t.hitAt && !t.leftAt); if (t && now % 1000 === 0) sharp.fire(now, [{ t: now, ...targetAt(t, now) }]); else if (now % 1000 === 480) sharp.fire(now, [{ t: now, x: 0.5, y: 0.5 }]);
            drawSharp(ctx, sharp, { x: 0.5, y: 0.5 }, w, h, now, { reducedMotion, look, eyes, settling: now < 300 ? 0.5 : 0 });
        }
        assert.equal(calls.filter(c => c === 'save').length, calls.filter(c => c === 'restore').length, 'the canvas is left as it was found');
    }
});

test('the runner plays both games from tracked pictures alone', () => {
    const buzz = [], scores = [], sound = [], audio = { ctx: { currentTime: 0 }, tone: () => sound.push('tone'), hiss: () => sound.push('hiss'), playPop: () => sound.push('pop'), playGold() {}, playTick() {}, playLevelUp() {}, playBeep() {} };
    const arcade = createArcade({ audio, haptics: { fire: k => buzz.push(k) }, callout() {}, onScore: s => scores.push(s), onLives() {} });
    const ctx = canvas([]), open = { left: 0.33, right: 0.33 }, shut = { left: 0.04, right: 0.04 };
    arcade.start('SHARPEYE', 11); let now = 0, yaw = 0, pitch = 0, close = 0;
    for (; now < 25000; now += 33) {
        const seen = arcade.debug(now), target = seen.targets?.[0];
        // A player: turns toward the target a little at a time, blinks when the scope is on it.
        if (target && seen.aim) { yaw += Math.max(-1.5, Math.min(1.5, (seen.aim.x - target.x) * 12)); pitch += Math.max(-1, Math.min(1, (target.y - seen.aim.y) * 12)); if (close <= -8 && seen.on) close = 4; }
        arcade.look(head({ yaw, pitch }), close-- > 0 ? shut : open, now, W, H);
        arcade.frame(ctx, 390, 844, now, {});
    }
    assert.ok(arcade.result().score >= 12, `a turning head and blinks score (${arcade.result().score})`);
    assert.equal(scores.at(-1), arcade.result().score); assert.ok(buzz.includes('pop') && sound.includes('hiss'));
    assert.match(arcade.result().line, /hits · \d+ dead center · best streak/);
    arcade.start('NINJA', 11); now = 0;
    for (; now < 20000; now += 33) { arcade.frame(ctx, 390, 844, now, {}); const s = arcade.debug(now); if (s.signal === 'GO' && s.up === s.fruit) arcade.blink(now); }
    assert.ok(arcade.result().score >= 8); assert.match(arcade.result().line, /fruit sliced/);
    arcade.stop(); assert.equal(arcade.active, false); assert.equal(arcade.timeLeft(), null);
});

test('the laser leaves the eyes the player sees, and both looks play the same game', () => {
    const lm = head(); lm[33] = { x: 0.3, y: 0.4 }; lm[133] = { x: 0.4, y: 0.4 }; lm[362] = { x: 0.6, y: 0.4 }; lm[263] = { x: 0.7, y: 0.4 };
    const eyes = eyePlaces(lm, 480, 640).map(eye => onScreen(eye, 390, 844)), scale = 844 / 640;
    near(eyes[0].x, 195 + 0.15 * 480 * scale, 0.01, 'mirrored, like the picture'); near(eyes[1].x, 195 - 0.15 * 480 * scale, 0.01, 'and the other'); near(eyes[0].y, 0.4 * 844, 0.01, 'height');
    assert.equal(eyePlaces([], 480, 640), null); assert.equal(eyePlaces(lm, 0, 0), null); assert.equal(eyePlaces(null, 480, 640), null);
    const played = SHARP_LOOKS.map(look => {
        const notes = [], arcade = createArcade({ audio: { ctx: { currentTime: 0 }, tone: (f, at, length, o) => notes.push(o?.type), hiss() {} }, haptics: { fire() {} }, callout() {}, onScore() {}, onLives() {} });
        arcade.start('SHARPEYE', 11, { look }); let now = 0, yaw = 0, pitch = 0, close = 0;
        for (; now < 12000; now += 33) { const seen = arcade.debug(now), target = seen.targets?.[0]; if (target && seen.aim) { yaw += Math.max(-1.5, Math.min(1.5, (seen.aim.x - target.x) * 12)); pitch += Math.max(-1, Math.min(1, (target.y - seen.aim.y) * 12)); if (close <= -8 && seen.on) close = 4; } arcade.look(head({ yaw, pitch }), close-- > 0 ? { left: 0.04, right: 0.04 } : { left: 0.33, right: 0.33 }, now, W, H); arcade.frame(canvas([]), 390, 844, now, {}); }
        return { score: arcade.result().score, shots: arcade.round.shots, notes };
    });
    assert.ok(played[0].score > 0); assert.equal(played[0].score, played[1].score); assert.equal(played[0].shots, played[1].shots);
    assert.notDeepEqual(played[0].notes, played[1].notes, 'the laser has its own sound');
});

test('points travel: results, codes, race links, party and photo know both games', () => {
    // Two Heads and Safecracker have their own: safeAndDuo.test.mjs.
    assert.deepEqual(POINT_MODES, ['SHARPEYE', 'NINJA', 'DUO', 'SAFE']);
    for (const mode of ['SHARPEYE', 'NINJA']) {
        const result = { mode, score: 37, elapsed: 60, race: '5k' }, code = challengeCode(result);
        assert.match(code, /^BS1-[AN]-0-37000$/); assert.equal(parseChallenge(code).mode, mode);
        const link = parseChallengeLink(new URL(challengeUrl(result, 'CLASSIC')).hash);
        assert.equal(link.challenge.score, 37); assert.equal(link.challenge.race.seed, 200);
        assert.match(challengeHeadline(link.challenge, 'CLASSIC').line, /same (targets|fruit)/);
        assert.equal(formatScore(mode, 1), '1 point'); assert.match(inviteLine(result, 'CLASSIC'), /^I scored 37 points .* Can you beat me\?$/);
        assert.throws(() => resultDetails({ mode, score: 1.5 }));
        assert.match(selfieCaption({ mode, score: 37 }).headline, /^37 points in /);
        const party = createParty(['Mom', 'Zed'], { game: mode }); party.record(12); assert.equal(restoreParty(party.snapshot()).game, mode);
        assert.equal(pointTitle(mode, 0), 'Good try!'); assert.equal(pointTitle(mode, 500), POINT_GAMES[mode].titles[0][1]);
    }
});

test('nothing leaves the phone: the new files make no requests and store nothing', () => {
    for (const file of ['aim', 'sharpeye', 'ninja', 'arcade', 'pointGames']) assert.doesNotMatch(readFileSync(new URL(`../src/${file}.mjs`, import.meta.url), 'utf8'), /fetch\(|XMLHttpRequest|localStorage|sendBeacon|https?:/);
});
