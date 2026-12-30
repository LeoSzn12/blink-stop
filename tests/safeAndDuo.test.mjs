import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAFE_COUNT, SAFE_TRIES, SHORTEST_TRIP, LAG_MS, LEAD_MS, NEAR_MS, CHAPTERS, safeLevel, safeChapter, makeNotch, createSafeRound, drawSafe, readStars, writeStars, withStars, starsOf, nextSafe, canPick, totalStars, SAFE_KEY } from '../src/safe.mjs';
import { createDuoRound, drawDuo, defaultDuoLook, DUO_LOOKS, SWAP_AT_S, SWAP_MS } from '../src/duo.mjs';
import { createSharpRound, sharpField, targetAt } from '../src/sharpeye.mjs';
import { createArcade } from '../src/arcade.mjs';
import { POINT_GAMES, PARTY_POINT_MODES, SEEDED_POINT_MODES, pointTitle } from '../src/pointGames.mjs';
import { RACE_MODES, challengeCode, challengeFrom, challengeHeadline, challengeOutcome, challengeUrl, formatScore, inviteLine, parseChallenge, parseChallengeLink, resultDetails, sharePayload } from '../src/share.mjs';
import { selfieCaption, seasonalSkin, skinsNow, SKINS } from '../src/skins.mjs';
import { GAME_KEYS } from '../src/localData.mjs';

const canvas = calls => new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 40 }) : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : (...a) => { calls.push(k); for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} got ${v}`); }, set: (t, k, v) => { t[k] = v; return true; } });

// ---------- Safecracker ----------
test('every safe can be cracked by a person: room to blink, room between blinks, and it gets harder', () => {
    for (let n = 1; n <= SAFE_COUNT; n++) {
        const level = safeLevel(n);
        assert.ok(level.window >= 0.2 && level.window <= 0.5, `safe ${n} window ${level.window}`);
        assert.ok(level.clicks >= 3 && level.clicks <= 8);
        for (let i = 0; i < level.clicks; i++) for (let attempt = 0; attempt < 4; attempt++) {
            const notch = makeNotch(level, i, attempt), middle = (notch.enter + notch.exit) / 2, room = notch.exit - notch.enter + (LAG_MS + LEAD_MS) / 1000;
            assert.ok(middle >= SHORTEST_TRIP - 1e-9, `safe ${n}: ${middle}s between blinks`);
            assert.ok(room >= 0.38, `safe ${n}: only ${room}s to blink in`);
            const end = notch.at + notch.width / 2 + Math.max(0, notch.slide * notch.exit);
            assert.ok(end < 360, `safe ${n}: the notch never lies under the needle's start (${end})`);
            if (notch.trap) assert.ok(notch.enter - LEAD_MS / 1000 - notch.trap.exit > 0.2, `safe ${n}: the trap is clear of the notch`);
            if (notch.fog) assert.ok(notch.fog.from > 0 && notch.fog.to > notch.fog.from && notch.fog.to < notch.enter * level.speed, 'the needle is seen first, and again before the notch');
            assert.deepEqual(makeNotch(level, i, attempt), notch, 'the same for everyone');
        }
    }
    const hard = n => 1 / safeLevel(n).window;
    for (let n = 11; n <= SAFE_COUNT; n += 10) { assert.ok(hard(n) < hard(n - 1), `safe ${n} is a breather`); assert.ok(hard(n) > hard(n - 10)); }
    assert.equal(CHAPTERS.length * 10, SAFE_COUNT); assert.equal(safeChapter(11).name, 'Locker'); assert.equal(safeLevel(999).number, 60);
});

// A player who blinks `off` seconds after the middle of the notch, seen by the camera 100 ms later.
function crack(start, { off = () => 0, until = 3000000, stop = () => false } = {}) {
    const round = createSafeRound({ start }), events = []; let now = 0, aimed = null, n = 0;
    for (; now < until && !round.finished(now) && !stop(round); now += 16) {
        events.push(...round.update(now));
        if (round.phase !== 'PLAY') { aimed = null; continue; }
        const key = `${round.level.number}|${round.clicks}|${round.livesLeft()}|${round.notch.at}`;
        if (aimed?.key !== key) aimed = { key, at: (round.notch.enter + round.notch.exit) / 2 + off(n++) + 0.1, done: false };
        if (!aimed.done && round.trip(now) >= aimed.at) { aimed.done = true; const event = round.blink(now); if (event) events.push(event); }
    }
    return { round, events, now };
}
test('good timing opens all 60 safes with three stars; nobody blinking sets off the alarm', () => {
    const { round, events } = crack(1);
    assert.equal(round.phase, 'ALL'); assert.equal(round.score, 60); assert.equal(round.opened, 60);
    assert.ok(events.filter(e => e.kind === 'OPEN').every(e => e.stars === 3)); assert.equal(events.filter(e => e.chapter).length, 5);
    const idle = crack(4, { off: () => 99 });
    assert.equal(idle.round.phase, 'ALARM'); assert.equal(idle.round.score, 0); assert.equal(idle.round.next, 4);
    assert.deepEqual(idle.events.filter(e => e.kind === 'MISS').map(e => [e.why, e.left]), [['PASSED', 2], ['PASSED', 1], ['PASSED', 0]]);
    assert.deepEqual(idle.round.failed, { number: 4, clicks: 0, of: 4 });
});
test('a wobbly player opens the early safes and is stopped by the late ones', () => {
    const wobble = n => 0.24 * Math.sin(n * 2.7), easy = crack(1, { off: wobble, stop: r => r.opened >= 5 }), hard = crack(56, { off: wobble });
    assert.ok(easy.round.opened >= 5); assert.equal(hard.round.phase, 'ALARM');
});
test('a miss says how far off it was, stray blinks are free, and red costs a try', () => {
    const open = start => { const r = createSafeRound({ start }); r.update(0); r.update(1100); assert.equal(r.phase, 'PLAY'); return r; };
    let r = open(1); const enter = r.notch.enter * 1000;
    assert.equal(r.blink(1100 + enter - LEAD_MS - NEAR_MS - 20).kind, 'FREE'); assert.equal(r.livesLeft(), SAFE_TRIES);
    const early = r.blink(1100 + enter - 250); assert.equal(early.why, 'EARLY'); assert.ok(Math.abs(early.off - 0.25) < 0.001); assert.equal(r.livesLeft(), 2);
    r = open(1); assert.equal(r.blink(1100 + r.notch.enter * 1000 - LEAD_MS + 1).kind, 'CLICK');
    r = open(1); assert.equal(r.blink(1100 + r.notch.exit * 1000 + LAG_MS - 1).kind, 'CLICK', "the camera's delay is not held against you");
    r = open(1); const gone = 1100 + r.notch.exit * 1000 + LAG_MS + 5; assert.equal(r.update(gone)[0].why, 'PASSED');
    const late = r.blink(gone + 60); assert.equal(late.kind, 'LATE'); assert.equal(r.livesLeft(), 2, 'one mistake costs one try');
    r = open(21); assert.equal(r.blink(1100 + (r.notch.trap.enter + r.notch.trap.exit) * 500 + 60).why, 'TRAP');
});
test('stars are kept, never lost, and say where to carry on', () => {
    const kept = new Map(), storage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
    let stars = readStars(storage); assert.equal(nextSafe(stars), 1); assert.equal(canPick(stars, 2), false);
    stars = withStars(stars, 1, 3); stars = withStars(stars, 2, 1); stars = withStars(stars, 1, 1);
    assert.equal(stars, '31'); assert.equal(totalStars(stars), 4); assert.equal(nextSafe(stars), 3); assert.ok(canPick(stars, 3)); assert.equal(canPick(stars, 4), false); assert.equal(canPick(stars, 0), false);
    stars = withStars(stars, 14, 2); assert.equal(nextSafe(stars), 3, "a friend's safe doesn't skip yours"); assert.ok(canPick(stars, 14)); assert.equal(starsOf(stars, 9), 0);
    writeStars(storage, stars); assert.equal(readStars(storage), stars);
    for (const junk of ['{', '"9"', '[]', JSON.stringify('3'.repeat(61))]) { kept.set(SAFE_KEY, junk); assert.equal(readStars(storage), ''); }
    assert.equal(nextSafe('3'.repeat(60)), 1); assert.equal(nextSafe(`${'3'.repeat(20)}2${'3'.repeat(39)}`), 21);
    for (const key of ['blink_safe', 'blink_duo_look', 'blink_lb_SAFE', 'blink_best_SAFE', 'blink_lb_DUO', 'blink_best_DUO']) assert.ok(GAME_KEYS.includes(key), key);
});
test('the dial draws on every screen in every chapter and leaves the canvas as it was', () => {
    for (const [w, h] of [[320, 568], [390, 844], [820, 1180], [1280, 720]]) for (const reducedMotion of [false, true]) for (const start of [1, 21, 31, 41, 51, 60]) {
        const calls = [], ctx = canvas(calls), round = createSafeRound({ start });
        for (let now = 0; now < 16000; now += 40) { round.update(now); if (round.good(now) && Math.floor(now / 5200) % 2 === 0) round.blink(now); if (now % 200 === 0) drawSafe(ctx, round, w, h, now, { reducedMotion }); }
        assert.equal(calls.filter(c => c === 'save').length, calls.filter(c => c === 'restore').length);
    }
});

// ---------- Two Heads ----------
const W = 640, H = 480;
function face(x, { yaw = 0, pitch = 0, open = 1, size = 150 } = {}) {
    const lm = Array.from({ length: 468 }, () => ({ x: x / W, y: 240 / H, z: 0 })), put = (list, px, py) => { for (const i of list) lm[i] = { x: (x + px) / W, y: (240 + py) / H, z: 0 }; };
    put([234, 93, 127], -size / 2, 0); put([454, 323, 356], size / 2, 0); put([152], 0, size * 0.6); put([10], 0, -size * 0.6);
    put([1, 4, 5, 45, 275], yaw * 0.0172 * size, (0.12 + pitch * 0.011) * size);
    for (const [eye, ex] of [[[33, 160, 158, 133, 153, 144], -34], [[362, 385, 387, 263, 373, 380], 14]]) [[0, 0], [4, -4], [16, -4], [20, 0], [16, 4], [4, 4]].forEach(([dx, dy], i) => put([eye[i]], ex + dx, -20 + dy * open));
    return lm;
}
const quiet = { ctx: { currentTime: 0 }, tone() {}, hiss() {} };
// Two players: each turns their head to the target when it is their job, or blinks when it is lit.
function playTwo({ both = false, seconds = 75, wrong = false, look = 'HEARTS' } = {}) {
    const calls = [], scores = [], arcade = createArcade({ audio: quiet, haptics: { fire() {} }, callout() {}, onScore: s => scores.push(s), onLives() {} }), aimers = new Set();
    arcade.start('DUO', 11, { look });
    const head = { LEFT: { yaw: 0, pitch: 0 }, RIGHT: { yaw: 0, pitch: 0 } }; let close = 0, now = 0, done = false, ctx = canvas(calls);
    for (; now < seconds * 1000 && !done; now += 33) {
        const seen = arcade.debug(now), target = seen.targets.sort((a, b) => b.age - a.age)[0], me = head[seen.aimer]; aimers.add(seen.aimer);
        if (seen.swapping) for (const side of ['LEFT', 'RIGHT']) head[side] = { yaw: 0, pitch: 0 };
        else if (target && seen.aim) { me.yaw += Math.max(-1.5, Math.min(1.5, (seen.aim.x - target.x) * 12)); me.pitch += Math.max(-1, Math.min(1, (target.y - seen.aim.y) * 12)); if (close <= -8 && seen.on) close = 4; }
        const shut = close-- > 0 ? 0.1 : 1, blinker = wrong ? seen.aimer : seen.aimer === 'LEFT' ? 'RIGHT' : 'LEFT', open = side => (both || side === blinker ? shut : 1);
        // The picture is a mirror: the player on the left of the screen is on the right of the frame.
        assert.equal(arcade.lookTwo([face(200, { ...head.RIGHT, open: open('RIGHT') }), face(440, { ...head.LEFT, open: open('LEFT') })], () => now, W, H), true);
        done = arcade.frame(ctx, 390, 844, now, {});
    }
    return { arcade, scores, aimers, now, done, calls };
}
test('Two Heads: one aims, the other blinks, they swap halfway, and the minute is a minute', () => {
    const { arcade, scores, aimers, now, done, calls } = playTwo(), result = arcade.result();
    assert.ok(done, 'it ends by itself'); assert.ok(now / 1000 > 63 && now / 1000 < 68, `${now / 1000}s with the swap`);
    assert.deepEqual([...aimers], ['LEFT', 'RIGHT']); assert.equal(scores.at(-1), result.score);
    assert.ok(arcade.round.atSwap >= 10 && result.score - arcade.round.atSwap >= 10, `both halves score (${arcade.round.atSwap}, ${result.score - arcade.round.atSwap})`);
    assert.match(result.line, /hits together · \d+ before the swap, \d+ after/);
    assert.equal(calls.filter(c => c === 'save').length, calls.filter(c => c === 'restore').length);
});
test("Two Heads: the aimer's own blinks never fire", () => {
    const { arcade } = playTwo({ wrong: true, seconds: 25 }); assert.equal(arcade.round.shots, 0); assert.equal(arcade.result().score, 0);
});
test('Two Heads: needs both faces, and the clock stands still for the swap and until the aim is ready', () => {
    const arcade = createArcade({ audio: quiet, haptics: { fire() {} }, callout() {}, onScore() {}, onLives() {} }); arcade.start('DUO', 1);
    assert.equal(arcade.lookTwo([face(300)], () => assert.fail('no time passes for one face'), W, H), false); assert.equal(arcade.lookTwo([], () => 0, W, H), false);
    const round = createDuoRound({ seed: 5 }); round.setView(sharpField(390, 844)); let now = 0;
    for (; now < 5000; now += 50) round.update(now, false); assert.equal(round.timeLeft(), 60);
    let swapSeen = null; for (; now < 90000 && round.timeLeft() > SWAP_AT_S - 1; now += 50) { const events = round.update(now, true); if (events.some(e => e.kind === 'SWAP')) swapSeen = now; if (events.some(e => e.kind === 'GO')) assert.ok(now - swapSeen >= SWAP_MS); if (round.swapping) { assert.equal(round.fire(now, [{ t: now, x: 0.5, y: 0.5 }]), null); assert.equal(round.onTarget({ x: 0.5, y: 0.5 }, now), null); } }
    assert.ok(swapSeen); assert.equal(round.aimer, 'RIGHT');
});
test('Sharpeye itself plays exactly as before', () => {
    const plain = createSharpRound({ seed: 7 }), kind = createSharpRound({ seed: 7, ease: { stay: 1.3, help: 0.025 } }); plain.setView(sharpField(390, 844)); kind.setView(sharpField(390, 844));
    for (let now = 0; now < 900; now += 50) { plain.update(now); kind.update(now); }
    assert.equal(plain.targets[0].kind, kind.targets[0].kind); assert.equal(plain.targets[0].stay, 5); assert.equal(kind.targets[0].stay, 6.5);
    assert.ok(targetAt(plain.targets[0], 900));
});
test('every gallery draws for two, with and without faces to hang the labels on', () => {
    for (const look of DUO_LOOKS) for (const [w, h] of [[320, 568], [390, 844], [1280, 720]]) {
        const calls = [], ctx = canvas(calls), round = createDuoRound({ seed: 3 }); round.setView(sharpField(w, h));
        for (let now = 0; now < 40000; now += 50) { round.update(now, true); if (now % 250) continue; const t = round.targets.find(t => !t.hitAt && !t.leftAt); if (t && now % 1000 === 0) round.fire(now, [{ t: now, ...targetAt(t, now) }]); drawDuo(ctx, round, { x: 0.5, y: 0.5 }, w, h, now, { look, chins: now % 2000 < 1000 ? null : { LEFT: { x: 40, y: 400 }, RIGHT: null } }); }
        assert.equal(calls.filter(c => c === 'save').length, calls.filter(c => c === 'restore').length);
    }
    assert.equal(defaultDuoLook(new Date(2027, 1, 14)), 'HEARTS'); assert.equal(defaultDuoLook(new Date(2027, 1, 15)), 'CARNIVAL');
});

// ---------- Sharing, and the Valentine's look ----------
test('both games travel: codes, links, challenges and photos', () => {
    assert.deepEqual(PARTY_POINT_MODES, ['SHARPEYE', 'NINJA']); assert.deepEqual(SEEDED_POINT_MODES, ['SHARPEYE', 'NINJA', 'DUO']); assert.ok(!RACE_MODES.includes('SAFE'));
    const duo = { mode: 'DUO', score: 37, elapsed: 60, race: '5k' }, link = parseChallengeLink(new URL(challengeUrl(duo, 'VALENTINE')).hash);
    assert.equal(link.skin, 'VALENTINE'); assert.equal(link.challenge.race.seed, 200); assert.match(challengeHeadline(link.challenge, 'VALENTINE').line, /in Two Heads as Cupid 💘\. You two get the same targets/);
    assert.match(inviteLine(duo, 'CLASSIC'), /^We scored 37 points, .* 💘 Can you two beat us\?$/);
    const safe = { mode: 'SAFE', score: 14, elapsed: 60 }, code = challengeCode(safe);
    assert.equal(code, 'BS1-K-0-14000'); assert.deepEqual(parseChallenge(sharePayload(safe).text), { mode: 'SAFE', score: 14, target: 0 });
    assert.deepEqual(challengeHeadline({ mode: 'SAFE', score: 14 }), { title: 'Crack safe 14', line: 'Your friend cracked safe 14 just by blinking. You start on the same one: open it, then the next.' });
    assert.equal(formatScore('SAFE', 14), 'Safe 14'); assert.match(inviteLine(safe), /^I cracked safe 14 of 60 just by blinking 🔐 Can you crack it\?$/);
    assert.equal(selfieCaption({ mode: 'SAFE', score: 14 }).headline, 'Cracked safe 14!'); assert.equal(selfieCaption({ mode: 'SAFE', score: 0 }).headline, 'So close!'); assert.equal(selfieCaption({ mode: 'DUO', score: 9 }).headline, '9 points in Two Heads!');
    assert.throws(() => resultDetails({ mode: 'SAFE', score: 61 })); assert.equal(challengeFrom({ mode: 'SAFE', score: 0 }).score, 0);
    const beat = score => challengeOutcome({ mode: 'SAFE', score }, { mode: 'SAFE', score: 14 }); assert.match(beat(15), /beaten/); assert.match(beat(14), /tie/); assert.match(beat(0), /friend takes/);
    assert.equal(pointTitle('SAFE', 0), 'So close!'); assert.equal(pointTitle('SAFE', 60), 'Master safecracker!'); assert.equal(new Set(Object.values(POINT_GAMES).map(g => g.code)).size, 4);
});
test('holiday looks come with their holiday and go away after it', () => {
    const on = (y, m, d) => skinsNow(new Date(y, m - 1, d)).filter(id => id !== 'CLASSIC' && id !== 'PARTY').join();
    assert.equal(on(2026, 12, 25), 'CHRISTMAS'); assert.equal(on(2026, 12, 31), 'CHRISTMAS,NEWYEAR'); assert.equal(on(2027, 1, 6), 'NEWYEAR'); assert.equal(on(2027, 1, 7), '');
    assert.equal(on(2027, 1, 31), ''); assert.equal(on(2027, 2, 1), 'VALENTINE'); assert.equal(on(2027, 2, 14), 'VALENTINE'); assert.equal(on(2027, 2, 15), ''); assert.equal(on(2027, 11, 25), 'THANKSGIVING');
    // The look a season starts with is always one that can be picked.
    for (let d = new Date(2027, 0, 1); d.getFullYear() === 2027; d.setDate(d.getDate() + 1)) assert.ok(skinsNow(d).includes(seasonalSkin(d)), String(d));
    assert.equal(seasonalSkin(new Date(2027, 1, 14)), 'VALENTINE'); assert.equal(SKINS.VALENTINE.greeting, "Happy Valentine's Day");
});
test('nothing leaves the phone: the new files make no requests', () => {
    for (const file of ['safe', 'duo']) assert.doesNotMatch(readFileSync(new URL(`../src/${file}.mjs`, import.meta.url), 'utf8'), /fetch\(|XMLHttpRequest|localStorage|sendBeacon|https?:/);
});
