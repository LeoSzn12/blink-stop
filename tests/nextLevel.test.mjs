import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newSeed, encodeRace, parseRace, createGhost, MAX_RACE_TEXT } from '../src/race.mjs';
import { createRushRound, rushGame, makeGame, rushSpeed, rushTrail, loseLine, drawRush, RUSH_GAMES, RUSH_LIVES, GAMES_PER_LEVEL, TOP_SPEED } from '../src/rush.mjs';
import { midnightSeason, midnightFirst, midnightLinkOpen, countdownFor, drawMidnight, midnightYear } from '../src/midnight.mjs';
import { challengeUrl, parseChallengeLink, parseChallenge, challengeFrom, challengeOutcome, challengeHeadline, dareMessage, sharePayload, resultDetails } from '../src/share.mjs';
import { createBalloonRound } from '../src/balloons.mjs';
import { seededRandom, dailySeed, dailyShareText, DAILY_URL } from '../src/daily.mjs';
import { createParty, restoreParty } from '../src/party.mjs';

const canvas = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => canvas()), set: (t, k, v) => { t[k] = v; return true; } });

// Plays a balloon round the way a good player would and records it like main.js does.
function playBalloons(seed, { stopAt = 12 } = {}) {
    const round = createBalloonRound({ random: seededRandom(seed) }), pops = [];
    for (let t = 0; t < 180000 && !round.over; t += 33) {
        round.update(t);
        if (round.score < stopAt && round.balloons.some(b => !b.poppedAt && b.y < 0.6 && b.y > 0.4)) {
            const hit = round.blink(t);
            if (hit?.hit) pops.push({ t: round.elapsed(t) * 1000, points: hit.points });
        }
    }
    return { score: round.score, pops };
}

test('a race link carries the run: same seed, same score at the same moments', () => {
    const seed = 3735928559, run = playBalloons(seed, { stopAt: 40 });
    assert.ok(run.score >= 40);
    const url = challengeUrl({ mode: 'BALLOON', score: run.score, elapsed: 60, race: encodeRace(seed, run.pops) }, 'NEWYEAR');
    assert.ok(url.length < 260, `short enough to text: ${url.length}`);
    assert.match(url, /[0-9a-z]$/i, 'ends in a letter or digit, so chat apps keep it whole');
    const { challenge, skin } = parseChallengeLink(new URL(url).hash);
    assert.equal(skin, 'NEWYEAR');
    assert.equal(challenge.score, run.score);
    assert.equal(challenge.race.seed, seed);
    const ghost = createGhost(challenge.race);
    let total = 0;
    for (const pop of run.pops) {
        total += pop.points;
        assert.equal(ghost.at(pop.t + 130), total, 'never more than an eighth of a second off');
    }
    assert.equal(ghost.done, true);
    assert.equal(ghost.final, run.score);
    // The friend is dealt the same balloons.
    const xs = s => { const r = createBalloonRound({ random: seededRandom(s) }); const out = []; for (let t = 0; t < 9000; t += 50) { r.update(t); for (const b of r.balloons) if (!out.includes(b.x)) out.push(b.x); } return out; };
    assert.deepEqual(xs(challenge.race.seed), xs(seed));
});

test('golden and extra-life balloons, long waits and pasted links survive the trip', () => {
    const pops = [{ t: 2000, points: 1 }, { t: 14300, points: 5 }, { t: 15000, points: 2 }];
    const text = encodeRace(7, pops);
    const race = parseRace(text, 8);
    assert.deepEqual(race.pops.map(p => p.total), [1, 6, 8]);
    assert.deepEqual(race.pops.map(p => p.t), [2000, 14250, 15000]);
    const payload = sharePayload({ mode: 'BALLOON', score: 8, elapsed: 20, race: text }, 'CLASSIC');
    assert.equal(parseChallenge(payload.text).race.pops.length, 3, 'pasting the whole message keeps the race');
    assert.equal(parseChallenge(`${payload.url}.`).race.pops.length, 3, 'even with a full stop after the link');
    assert.equal(parseChallenge('BS1-B-0-8000').race, undefined, 'old codes are plain challenges');
});

test('a race that does not add up, is broken or too long never breaks the challenge', () => {
    assert.deepEqual(parseRace(encodeRace(7, [{ t: 2000, points: 1 }]), 9999), { seed: 7, pops: [] }, 'a run that claims another score is not shown');
    for (const bad of ['', '<script>', 'zzzzzzzz', 'abc..', 'a.b.c', 'x'.repeat(MAX_RACE_TEXT + 1), null, 5]) assert.equal(parseRace(bad, 1), null, String(bad));
    const link = parseChallengeLink('#challenge=BS1-B-0-5000&race=%3Cimg%3E');
    assert.deepEqual(link.challenge, { mode: 'BALLOON', score: 5, target: 0 });
    assert.equal(parseChallengeLink('#challenge=BS1-C-0-5000&race=7.1').challenge.race, undefined, 'only for games that can be raced');
    const long = Array.from({ length: 900 }, (_, i) => ({ t: i * 1000, points: 1 }));
    assert.equal(encodeRace(7, long), '7', 'a very long run still deals the same balloons');
    assert.equal(encodeRace(-1), null);
    for (let i = 0; i < 50; i++) { const s = newSeed(); assert.equal(parseRace(encodeRace(s), 0).seed, s); }
});

test("a Daily race keeps its day, and Friend's Turn passes the run along on one phone", () => {
    const day = '2026-12-25', seed = dailySeed(day), run = playBalloons(seed);
    const result = { mode: 'BALLOON', score: run.score, elapsed: 30, race: encodeRace(seed, run.pops), day };
    const { challenge } = parseChallengeLink(new URL(challengeUrl(result, 'CLASSIC')).hash);
    assert.equal(challenge.day, day);
    assert.equal(challenge.race.seed, dailySeed(challenge.day));
    assert.deepEqual(challengeFrom(result), challenge);
    assert.equal(dailyShareText({ key: day, score: 3, streak: 1 }).url, DAILY_URL);
    assert.match(dailyShareText({ key: day, score: 3, streak: 1, url: challengeUrl(result) }).url, /&day=2026-12-25&race=/);
    assert.match(challengeHeadline(challenge, 'CLASSIC').line, /Same balloons for you/);
});

test('the one-tap dare is one short message with the link', () => {
    const balloon = dareMessage({ mode: 'BALLOON', score: 31, elapsed: 50, race: encodeRace(9, []) }, 'CLASSIC');
    assert.match(balloon.text, /^I popped 31 balloons just by blinking 🎈 Race me on the same balloons:$/);
    const rush = dareMessage({ mode: 'RUSH', score: 2, elapsed: 20, race: encodeRace(9) }, 'CLASSIC', { trail: '🎈❌⚽' });
    assert.equal(rush.text, 'Blink Rush: 2 wins ⚡\n🎈❌⚽\nSame games for you. Beat me?');
    assert.match(rush.url, /#challenge=BS1-X-0-2000&race=9$/);
    assert.match(dareMessage({ mode: 'MIDNIGHT', score: 10, elapsed: 11 }, 'NEWYEAR').url, /#midnight$/);
    for (const mode of ['CLASSIC', 'FLASH', 'BEAT', 'PUMP']) assert.match(dareMessage({ mode, score: 5, elapsed: 5 }, 'PARTY').text, /\?$/);
    for (const d of [balloon, rush]) assert.doesNotMatch(d.text, /BS1-|https?:/, 'no codes in the message itself');
});

// ---------- Blink Rush ----------
const KINDS = Object.keys(RUSH_GAMES);
const solve = (g, from = 0.4) => { for (let t = from; t < g.ms / 1000; t += 0.016) if (g.good(t)) return t; return null; };

test('everyone with the same seed gets the same games; no game comes twice in a row; all eight come up', () => {
    for (const seed of [1, 99, 4294967295]) {
        const a = Array.from({ length: 64 }, (_, n) => rushGame(seed, n));
        assert.deepEqual(a.map(g => [g.kind, g.a, g.b]), Array.from({ length: 64 }, (_, n) => rushGame(seed, n)).map(g => [g.kind, g.a, g.b]));
        assert.equal(a[0].kind, 'POP', 'the first game teaches the idea');
        for (let i = 1; i < a.length; i++) assert.notEqual(a[i].kind, a[i - 1].kind);
        for (let set = 0; set < 8; set++) assert.equal(new Set(a.slice(set * 8, set * 8 + 8).map(g => g.kind)).size, 8);
    }
    assert.notDeepEqual(Array.from({ length: 16 }, (_, n) => rushGame(1, n).kind), Array.from({ length: 16 }, (_, n) => rushGame(2, n).kind));
});

test('every game stays winnable at every speed: a third of a second to blink in, a quarter at the very top', () => {
    for (const kind of KINDS.filter(k => !['STARE', 'TWICE'].includes(k))) for (let level = 0; level < 20; level++) for (let i = 0; i < 25; i++) {
        const g = makeGame(kind, (i % 5) / 4.01, Math.floor(i / 5) / 4.01, level, rushSpeed(level));
        let run = 0, best = 0;
        for (let t = 0.36; t < g.ms / 1000; t += 0.01) { run = g.good(t) || (kind !== 'GREEN' && g.good(t - 0.13)) ? run + 10 : 0; best = Math.max(best, run); }
        assert.ok(best >= (level < 9 ? 320 : 250), `${kind} level ${level}: ${best} ms`);
    }
    const g = makeGame('TWICE', 0, 0, 30, rushSpeed(30));
    assert.ok(g.ms / g.count >= 600, 'time enough for each blink');
});

test('every level is faster than the one before, up to the top, and harder with it', () => {
    let top = 0; while (rushSpeed(top) < TOP_SPEED) top++;
    assert.ok(top >= 10, `still speeding up at level ${top + 1}`);
    for (let level = 1; level <= top; level++) assert.ok(rushSpeed(level) > rushSpeed(level - 1));
    assert.ok(rushSpeed(5) >= 2, 'twice the speed by level 6');
    // The moment a blink wins gets shorter; nothing gets easier on the way up.
    const moment = (kind, level) => { const g = makeGame(kind, 0.4, 0.4, level, rushSpeed(level)); let n = 0, best = 0; for (let t = 0; t < g.ms / 1000; t += 0.005) { n = g.good(t) ? n + 1 : 0; best = Math.max(best, n); } return best; };
    for (const kind of ['POP', 'KICK', 'HOOP', 'PUTT', 'TOAST', 'GREEN']) for (let level = 1; level <= top; level++) assert.ok(moment(kind, level) <= moment(kind, level - 1) + 1, `${kind} level ${level + 1}`);
    for (const kind of ['POP', 'KICK', 'TOAST']) assert.ok(moment(kind, 5) < moment(kind, 0) * 0.6, `${kind} is much quicker by level 6`);
    assert.deepEqual([0, 1, 3, 7].map(level => makeGame('TWICE', 0, 0, level, rushSpeed(level)).prompt), ['Blink twice!', 'Blink 3 times!', 'Blink 4 times!', 'Blink 5 times!']);
});

test('the amber light comes on from level 3, at a time nobody can count on, and is never the go', () => {
    assert.equal(makeGame('GREEN', 0.5, 0.5, 1, 1.2).amberAt, Infinity);
    const waits = [0, 0.5, 0.99].map(b => { const g = makeGame('GREEN', 0.5, b, 2, rushSpeed(2)); assert.ok(g.amber(g.greenAt - 0.1) && !g.good(g.greenAt - 0.1) && !g.amber(g.greenAt)); assert.ok(g.amberAt > 0.15); return g.greenAt - g.amberAt; });
    assert.ok(waits[2] - waits[0] > 0.35);
    for (let level = 2; level < 20; level++) for (const a of [0, 0.5, 0.99]) for (const b of [0, 0.5, 0.99]) assert.ok(makeGame('GREEN', a, b, level, rushSpeed(level)).amberAt > 0.15, 'the red light always shows first');
});

// Runs a round; play(game, t) says whether to blink now.
function run(seed, play, { until = 400000, stop = () => false } = {}) {
    const round = createRushRound({ seed }), events = [];
    for (let now = 1000; now < until && !round.over && !stop(round); now += 16) {
        const e = round.update(now); if (e) events.push(e);
        if (round.phase === 'PLAY') { const t = round.phaseTime(now) / 1000; if (play(round.game, t, round)) { const b = round.blink(now); if (b) events.push(b); } }
        drawRush(canvas(), round, 390, 844, now);
    }
    return { round, events };
}
const perfect = (g, t, r) => (g.kind === 'STARE' ? false : g.kind === 'TWICE' ? t > 0.5 + r.blinks * 0.5 : t > 0.4 && g.good(t));

test('a perfect player wins every game and it speeds up every five', () => {
    const { round, events } = run(42, perfect, { stop: r => r.score >= 40 });
    assert.equal(round.score, 40); assert.equal(round.livesLeft(), RUSH_LIVES);
    assert.deepEqual(events.filter(e => e.faster).map(e => e.level), Array.from({ length: 40 / GAMES_PER_LEVEL - 1 }, (_, i) => i + 2));
    assert.equal(round.level, 10);
});

test('never blinking wins only the stares; blinking all the time wins no stare', () => {
    const idle = run(5, () => false).round;
    assert.equal(idle.over, true);
    assert.ok(idle.log.every(e => e.won === (e.kind === 'STARE')));
    const mash = run(5, () => true).round;
    assert.ok(mash.log.filter(e => e.kind === 'STARE').every(e => !e.won));
    assert.ok(idle.log.length < 20 && mash.log.length < 40, 'neither lazy way lasts');
});

test('a blink left over from reading the prompt never counts, and an early one is forgiven once', () => {
    const round = createRushRound({ seed: 3 }); // starts with POP
    round.update(0);
    assert.equal(round.blink(100), null, 'while the prompt shows');
    let now = 0; while (round.phase !== 'PLAY') round.update(now += 16);
    assert.equal(round.blink(now + 100), null, 'the first moment');
    assert.equal(round.blink(now + 400).kind, 'FREE');
    assert.equal(round.blink(now + 700).kind, 'LOSE');
    assert.equal(round.livesLeft(), RUSH_LIVES - 1);
    assert.equal(round.blink(now + 900), null, 'the round has moved on');
});

test('a blink a hair before the moment counts, but never before the green light', () => {
    const at = kind => { for (let seed = 1; ; seed++) for (let n = 0; n < 8; n++) if (rushGame(seed, n).kind === kind) return { seed, n }; };
    for (const [kind, won] of [['KICK', true], ['PUTT', true], ['GREEN', false]]) {
        const { seed, n } = at(kind);
        const { events } = run(seed, (g, t, r) => (r.number < n ? perfect(g, t, r) : r.number === n && t > 0.4 && !g.good(t) && g.good(t + 0.05)), { stop: r => r.number > n });
        assert.equal(events.filter(e => e.kind === 'WIN' || e.kind === 'LOSE')[n].kind === 'WIN', won, kind);
    }
});

test('ten wins in a row give a life back', () => {
    // Blink too early twice in the first game (one is free), then play perfectly.
    const { round, events } = run(8, (g, t, r) => (r.number === 0 ? t > 0.4 : perfect(g, t, r)), { stop: r => r.streak >= 10 });
    assert.equal(events.filter(e => e.kind === 'LOSE').length, 1);
    assert.equal(round.livesLeft(), RUSH_LIVES);
    assert.ok(events.some(e => e.lifeBack));
});

test('after level eight no life comes back, so every run ends', () => {
    // Loses only the first game of level nine, then plays perfectly.
    const { round, events } = run(8, (g, t, r) => (r.number === 32 ? g.kind === 'STARE' && t > 0.4 : perfect(g, t, r)), { stop: r => r.number >= 50 });
    assert.equal(events.filter(e => e.kind === 'LOSE').length, 1); assert.ok(round.streak >= 15);
    assert.equal(round.livesLeft(), RUSH_LIVES - 1);
});

test('the trail shows wins by icon and misses by a cross, and every miss has its own line', () => {
    assert.equal(rushTrail([{ icon: '🎈', won: true }, { icon: '⚽', won: false }]), '🎈❌');
    assert.match(rushTrail(Array.from({ length: 30 }, () => ({ icon: '⚽', won: true }))), /^…(⚽){20}$/u);
    for (const kind of KINDS) for (const why of ['TIME', 'MISSED', 'BLINKED']) assert.ok(loseLine(makeGame(kind, 0, 0, 0, 1), why));
});

test('Blink Rush scores share, challenge and play in a party', () => {
    assert.equal(resultDetails({ mode: 'RUSH', score: 14 }).metric, '14 won');
    assert.match(challengeOutcome({ mode: 'RUSH', score: 5 }, { mode: 'RUSH', score: 4 }), /beaten/);
    assert.throws(() => resultDetails({ mode: 'RUSH', score: 1.5 }));
    const party = createParty(['Mom', 'Zed'], { game: 'RUSH' });
    party.record(4);
    assert.equal(restoreParty(party.snapshot()).game, 'RUSH');
});

// ---------- The New Year ----------
test('the New Year countdown shows on its days, and its link works all December', () => {
    const on = (m, d) => new Date(2026, m, d, 12);
    assert.equal(midnightSeason(on(11, 25)), false); assert.equal(midnightSeason(on(11, 26)), true);
    assert.equal(midnightSeason(new Date(2027, 0, 2)), true); assert.equal(midnightSeason(new Date(2027, 0, 3)), false);
    assert.equal(midnightFirst(on(11, 29)), false); assert.equal(midnightFirst(on(11, 31)), true); assert.equal(midnightFirst(new Date(2027, 0, 1)), true);
    assert.equal(midnightLinkOpen(on(11, 22)), true); assert.equal(midnightLinkOpen(on(6, 1)), false);
    assert.equal(midnightYear(on(11, 31)), 2027);
});

test('started just before midnight on New Year\'s Eve, it lands on the real midnight', () => {
    assert.deepEqual(countdownFor(new Date(2026, 11, 31, 23, 59, 42)), { seconds: 18, real: true });
    assert.deepEqual(countdownFor(new Date(2026, 11, 31, 23, 59, 58)), { seconds: 10, real: false }, 'too close to start');
    assert.deepEqual(countdownFor(new Date(2026, 11, 31, 20, 0, 0)), { seconds: 10, real: false });
    assert.deepEqual(countdownFor(new Date(2026, 11, 22, 23, 59, 45)), { seconds: 10, real: false });
    for (const partyFor of [null, 0, 700, 5000]) for (const reducedMotion of [false, true]) drawMidnight(canvas(), { left: 3.2, year: 2027, partyFor }, 390, 844, { reducedMotion });
});

test('no names, pictures or new requests: a race lives in the link after the #', () => {
    for (const file of ['race.mjs', 'rush.mjs', 'midnight.mjs']) assert.doesNotMatch(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), /fetch\(|XMLHttpRequest|sendBeacon|localStorage|WebSocket/, file);
    const url = new URL(challengeUrl({ mode: 'BALLOON', score: 1, elapsed: 5, race: encodeRace(5, [{ t: 3000, points: 1 }]) }, 'PARTY'));
    assert.equal(url.search, ''); assert.equal(url.pathname, '/');
});
