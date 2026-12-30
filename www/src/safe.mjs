// Safecracker: your face is in the middle of a safe's dial. A needle runs round it, and a blink
// while it is on the green notch turns the lock one click. Enough clicks and the safe opens.
// Three wrong clicks and the alarm goes. 60 safes, the same for everyone, each a few seconds long.
// Pure game logic plus canvas drawing (no DOM, no camera), so it can be tested on its own.
//
// Everything on the dial is measured in degrees ahead of where the needle set off, so a notch
// that slides and a needle that turns round are the same sum.
import { seededRandom } from './daily.mjs';
import { BAD, INK, READY, SUN, bigText, disc, isWide, smallText, tab } from './look.mjs';

export const SAFE_COUNT = 60;
export const SAFE_TRIES = 3;
export const SAFE_KEY = 'blink_safe';
export const CHAPTER_SAFES = 10;
export const CHAPTERS = [
    { name: 'Piggy bank', color: '#ff9ec4', deep: '#c2447f' },
    { name: 'Locker', color: '#7cc4ff', deep: '#1d5fa8' },
    { name: 'Treasure chest', color: '#ffcf6b', deep: '#a8600f' },
    { name: 'Bank vault', color: '#c9d3de', deep: '#56657a' },
    { name: 'Foggy vault', color: '#a8f0d8', deep: '#1b7f68' },
    { name: 'Moon vault', color: '#c6b3ff', deep: '#5936b8' },
];
export const LAG_MS = 130;       // the camera sees a blink a moment after you do it: judge that moment too
export const LEAD_MS = 70;       // and a hair early is a good blink, not a miss
export const NEAR_MS = 420;      // a blink this close before the notch was meant for it; earlier ones are free
export const TRAP_LEAD_MS = 60;
export const SHORTEST_TRIP = 0.95; // seconds between notches: never more than about a blink a second
const LATE_MS = 420, COOLDOWN_MS = 180, READY_MS = 1100, OPEN_MS = 1700, OVER_MS = 1300;
const FAR = 318;                 // degrees: a notch never lies on the needle's own starting point

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const safeChapter = n => CHAPTERS[Math.floor((clamp(n, 1, SAFE_COUNT) - 1) / CHAPTER_SAFES)];

// What safe number n is like. Each chapter brings one new idea and starts a little easier than the
// last one ended, so there is always a breather after a hard one.
export function safeLevel(n) {
    const at = clamp(Math.round(n), 1, SAFE_COUNT) - 1, chapter = Math.floor(at / CHAPTER_SAFES), step = at % CHAPTER_SAFES;
    const hard = (chapter * 7 + step) / 44;                         // 0 the first safe, 1 the last
    // Taking turns: an even one, a slow one with a slim notch, a quick one.
    const pace = [1, 0.8, 1.12][step % 3];
    return {
        number: at + 1, chapter, step,
        clicks: 3 + Math.floor(step / 2) + (chapter > 2 ? 1 : 0),   // 3 to 8
        speed: (95 + hard * 85) * pace,                              // degrees a second
        window: 0.5 - hard * 0.28,                                   // seconds the needle is on the notch
        flips: chapter > 0 || step >= 5,                             // the needle turns round after a click
        traps: chapter === 2 || (chapter === 5 && step % 2 === 0),
        slides: chapter === 3 || (chapter === 5 && step % 2 === 1),
        fog: chapter === 4,
        gold: at >= 7 && at % 3 === 1,                               // one golden notch gives a try back
    };
}

// Notch number `index` of a safe, on its `attempt`-th go: always the same for the same numbers.
export function makeNotch(level, index, attempt = 0) {
    const random = seededRandom((Math.imul(level.number, 0x9E3779B1) ^ Math.imul(index + 1, 0x85EBCA6B) ^ Math.imul(attempt + 1, 0xC2B2AE35)) >>> 0);
    const wait = random(), way = random(), side = random();
    const slide = level.slides ? (way < 0.5 ? -1 : 1) * (14 + 12 * side) : 0; // degrees a second along the needle's way
    const closing = level.speed - slide;                 // how fast the needle gains on the notch
    const shortest = level.traps ? 1.3 : SHORTEST_TRIP;
    const trip = Math.min(FAR / closing, shortest + wait * 0.75);
    const gold = level.gold && attempt === 0 && index === Math.floor(level.clicks / 2);
    const span = level.window * (gold ? 0.85 : 1);
    const notch = { index, gold, slide, at: trip * closing, width: span * closing, enter: trip - span / 2, exit: trip + span / 2, trap: null, fog: null };
    if (level.traps) notch.trap = { at: 0.55 * level.speed, width: 0.26 * level.speed, enter: 0.42, exit: 0.68 };
    // The fog hides the needle for the middle of its trip. It turns at the same speed: count.
    if (level.fog) notch.fog = { from: notch.enter * 0.42 * level.speed, to: (notch.enter - 0.1) * level.speed };
    return notch;
}

// ---------- Stars, kept on this phone ----------
// One digit a safe: 0 not opened yet, 1 to 3 the most stars it was opened with. A star is never lost.
export const noStars = () => '';
export function readStars(storage) {
    try { const text = JSON.parse(storage?.getItem(SAFE_KEY) || '""'); return typeof text === 'string' && /^[0-3]{0,60}$/.test(text) ? text : ''; } catch { return ''; }
}
export function writeStars(storage, stars) { try { storage?.setItem(SAFE_KEY, JSON.stringify(stars)); return true; } catch { return false; } }
export const starsOf = (stars, n) => Number(stars[n - 1] || 0);
export function withStars(stars, n, count) {
    const list = Array.from({ length: Math.max(stars.length, n) }, (_, i) => Number(stars[i] || 0));
    list[n - 1] = Math.max(list[n - 1], clamp(count, 1, 3));
    return list.join('');
}
export const totalStars = stars => [...stars].reduce((sum, c) => sum + Number(c), 0);
// Where to carry on: the first safe not opened yet; with all open, the first one short of three stars.
export function nextSafe(stars) {
    for (let n = 1; n <= SAFE_COUNT; n++) if (!starsOf(stars, n)) return n;
    for (let n = 1; n <= SAFE_COUNT; n++) if (starsOf(stars, n) < 3) return n;
    return 1;
}
// Every safe up to the next one, and any opened further on (a friend's challenge can start there).
export const canPick = (stars, n) => n >= 1 && n <= SAFE_COUNT && (n <= nextSafe(stars) || starsOf(stars, n) > 0);
export const starText = count => '★'.repeat(count) + '☆'.repeat(3 - count);

// ---------- A run: one safe after another until three wrong clicks on one of them ----------
export function createSafeRound({ start = 1 } = {}) {
    let level = safeLevel(start), phase = 'READY', phaseAt = null, base = 0, dir = 1, notch = null, setOff = 0;
    let clicks = 0, misses = 0, attempts = 0, opened = 0, best = 0, stars = 0, lastBlink = -Infinity, passed = null, started = null, effects = [], done = null;
    const trip = now => (now - setOff) / 1000;
    const needle = now => base + dir * level.speed * trip(now);
    function next(now, turn = false) {
        base = needle(now); if (turn) dir = -dir;
        setOff = now; notch = makeNotch(level, clicks, attempts);
    }
    function begin(now) {
        phase = 'PLAY'; phaseAt = setOff = now; base = 0; dir = 1; clicks = misses = attempts = 0; passed = null;
        notch = makeNotch(level, 0, 0);
    }
    function miss(now, why, off = 0) {
        misses++; attempts++;
        effects.push({ kind: 'MISS', why, at: now, angle: needle(now) });
        const event = { kind: 'MISS', why, off, left: SAFE_TRIES - misses };
        if (misses >= SAFE_TRIES) { phase = 'ALARM'; phaseAt = now; base = needle(now); done = { number: level.number, clicks, of: level.clicks }; }
        else next(now);
        return event;
    }
    return {
        get level() { return level; }, get phase() { return phase; }, get notch() { return notch; }, get clicks() { return clicks; }, get dir() { return dir; },
        get score() { return best; }, get opened() { return opened; }, get stars() { return stars; }, get effects() { return effects; }, get over() { return phase === 'ALARM' || phase === 'ALL'; },
        // The safe the alarm went on, and how far it had got.
        get failed() { return done; },
        // The safe to carry on from: the one that beat you, or the one after the last you opened.
        get next() { return phase === 'OPEN' || phase === 'ALL' ? Math.min(SAFE_COUNT, level.number + 1) : level.number; },
        livesLeft: () => Math.max(0, SAFE_TRIES - misses),
        phaseTime: now => (phaseAt === null ? 0 : now - phaseAt),
        elapsed: now => (started === null ? 0 : Math.max(0, (now - started) / 1000)),
        needle: now => (phase === 'PLAY' ? needle(now) : base),
        // Where something `ahead` degrees along the needle's way is on the dial now.
        place: ahead => base + dir * ahead,
        trip,
        hidden(now) { const f = notch?.fog, a = level.speed * trip(now); return phase === 'PLAY' && !!f && a > f.from && a < f.to; },
        good(now) { const t = trip(now); return phase === 'PLAY' && t >= notch.enter && t <= notch.exit; },
        finished: now => (phase === 'ALARM' || phase === 'ALL') && now - phaseAt >= (phase === 'ALL' ? OPEN_MS : OVER_MS),
        update(now) {
            effects = effects.filter(e => now - e.at < 900);
            if (phaseAt === null) { phaseAt = started = now; return [{ kind: 'SAFE', number: level.number }]; }
            if (phase === 'READY' && now - phaseAt >= READY_MS) begin(now);
            else if (phase === 'OPEN' && now - phaseAt >= OPEN_MS) {
                level = safeLevel(level.number + 1); phase = 'READY'; phaseAt = now; base = 0; dir = 1; clicks = misses = 0; notch = null;
                return [{ kind: 'SAFE', number: level.number, chapter: level.step === 0 ? CHAPTERS[level.chapter].name : null }];
            } else if (phase === 'PLAY' && trip(now) * 1000 > notch.exit * 1000 + LAG_MS) {
                passed = now;
                return [miss(now, 'PASSED')];
            }
            return [];
        },
        blink(now) {
            if (phase !== 'PLAY' || now - lastBlink < COOLDOWN_MS) return null;
            lastBlink = now;
            // Just too late for the notch that went by: it has cost its try already.
            if (passed !== null && now - passed < LATE_MS) { const off = (now - passed + LAG_MS) / 1000; passed = null; return { kind: 'LATE', off }; }
            const t = trip(now) * 1000, early = notch.enter * 1000 - LEAD_MS - t;
            if (early > 0) {
                const trap = notch.trap, seen = t - TRAP_LEAD_MS;
                if (trap && seen >= trap.enter * 1000 && seen <= trap.exit * 1000) return miss(now, 'TRAP');
                return early <= NEAR_MS ? miss(now, 'EARLY', (early + LEAD_MS) / 1000) : { kind: 'FREE' };
            }
            const gold = notch.gold;
            clicks++; attempts = 0; passed = null;
            effects.push({ kind: 'CLICK', gold, at: now, angle: needle(now) });
            const life = gold && misses > 0;
            if (life) misses--;
            if (clicks < level.clicks) { next(now, level.flips); return { kind: 'CLICK', clicks, left: level.clicks - clicks, gold, life }; }
            opened++; best = Math.max(best, level.number); stars = SAFE_TRIES - misses; base = needle(now);
            phase = level.number >= SAFE_COUNT ? 'ALL' : 'OPEN'; phaseAt = now;
            return { kind: 'OPEN', number: level.number, stars, all: phase === 'ALL', gold };
        },
    };
}

// ---------- Drawing ----------
const TAU = Math.PI * 2, rad = degrees => (degrees - 90) * Math.PI / 180; // 0 is the top of the dial
// The dial goes round the player's face; the words go under it, or beside it on a wide screen.
export function safeDial(width, height) {
    const wide = isWide(width, height), r = wide ? height * 0.34 : Math.min(width * 0.415, height * 0.235);
    return { x: width / 2, y: wide ? height * 0.47 : height * 0.435, r, thick: r * 0.17, unit: r / 0.4, wide };
}
function arc(ctx, d, r, from, to, width, color, cap = 'butt') {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = cap;
    ctx.beginPath(); ctx.arc(d.x, d.y, r, rad(Math.min(from, to)), rad(Math.max(from, to))); ctx.stroke();
}
function star(ctx, x, y, r, on) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.5 : r; ctx.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); }
    ctx.closePath(); ctx.fillStyle = on ? '#ffd23f' : 'rgba(24, 12, 48, .55)'; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = r * 0.16; ctx.strokeStyle = '#ffffff'; ctx.stroke();
}

export function drawSafe(ctx, round, width, height, now, { reducedMotion = false } = {}) {
    ctx.clearRect(0, 0, width, height);
    const d = safeDial(width, height), { level, phase, notch } = round, look = CHAPTERS[level.chapter], t = round.phaseTime(now), playing = phase === 'PLAY';
    const opening = phase === 'OPEN' || phase === 'ALL' ? Math.min(1, t / 420) : 0, alarm = phase === 'ALARM';
    ctx.save();
    const wrong = round.effects.filter(e => e.kind === 'MISS').pop();
    if (wrong && !reducedMotion) { const age = (now - wrong.at) / 300; if (age < 1) ctx.translate(Math.sin(age * 22) * d.r * 0.035 * (1 - age), 0); }

    // The dial: a dark glass ring in a metal rim, so the face inside stays clear.
    ctx.save();
    if (opening && !reducedMotion) { ctx.translate(d.x, d.y); ctx.rotate(opening * 0.9); ctx.scale(1 + opening * 0.12, 1 + opening * 0.12); ctx.translate(-d.x, -d.y); }
    ctx.globalAlpha = 1 - opening * 0.45;
    arc(ctx, d, d.r, 90, 450, d.thick * 1.34, look.deep);
    arc(ctx, d, d.r, 90, 450, d.thick * 1.2, look.color);
    arc(ctx, d, d.r, 90, 450, d.thick, 'rgba(24, 12, 48, .84)');
    for (let i = 0; i < 60; i++) {
        const long = i % 5 === 0, a = rad(i * 6), r0 = d.r + d.thick * 0.42, r1 = d.r + d.thick * (long ? 0.12 : 0.27);
        ctx.strokeStyle = long ? 'rgba(255, 255, 255, .7)' : 'rgba(255, 255, 255, .32)'; ctx.lineWidth = d.r * (long ? 0.014 : 0.009); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(d.x + Math.cos(a) * r0, d.y + Math.sin(a) * r0); ctx.lineTo(d.x + Math.cos(a) * r1, d.y + Math.sin(a) * r1); ctx.stroke();
    }

    if (playing) {
        const time = round.trip(now), ready = round.good(now);
        const span = (from, to, color, wide = 0.86) => arc(ctx, d, d.r, round.place(from), round.place(to), d.thick * wide, color);
        if (notch.trap) {
            const { at, width: w } = notch.trap; span(at - w / 2, at + w / 2, BAD);
            const a = rad(round.place(at)); ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(d.thick * 0.6)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✕', d.x + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r);
        }
        const middle = notch.at + notch.slide * time, half = notch.width / 2;
        span(middle - half, middle + half, notch.gold ? '#ffd23f' : READY, ready ? 1.16 : 0.86);
        span(middle - half * 0.12, middle + half * 0.12, 'rgba(255, 255, 255, .85)', ready ? 1.1 : 0.8);
        // Fog lies over part of the ring, and the needle goes behind it.
        if (notch.fog) { span(notch.fog.from, notch.fog.to, 'rgba(226, 240, 246, .94)', 1.1); span(notch.fog.from + 6, notch.fog.to - 6, 'rgba(255, 255, 255, .6)', 0.5); }
    }
    ctx.restore();

    if (!round.hidden(now) && !opening) {
        const angle = rad(round.needle(now)), c = Math.cos(angle), s = Math.sin(angle), r0 = d.r - d.thick * 0.95, r1 = d.r + d.thick * 0.86;
        if (playing && !reducedMotion) for (let i = 1; i <= 4; i++) { ctx.globalAlpha = 0.2 - i * 0.04; const from = round.needle(now) - round.dir * i * 3.2; arc(ctx, d, d.r, from - 1.6, from + 1.6, d.thick * 1.2, '#ffffff'); }
        ctx.globalAlpha = 1;
        for (const [w, color] of [[0.075, INK], [0.042, alarm ? BAD : '#ffffff']]) { ctx.strokeStyle = color; ctx.lineWidth = d.r * w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(d.x + c * r0, d.y + s * r0); ctx.lineTo(d.x + c * r1, d.y + s * r1); ctx.stroke(); }
        disc(ctx, d.x + c * r1, d.y + s * r1, d.r * 0.06, INK); disc(ctx, d.x + c * r1, d.y + s * r1, d.r * 0.043, alarm ? BAD : SUN);
    }

    for (const e of round.effects) {
        const p = Math.min(1, (now - e.at) / 620), a = rad(e.angle), x = d.x + Math.cos(a) * d.r, y = d.y + Math.sin(a) * d.r, out = 1 - (1 - p) ** 3;
        ctx.globalAlpha = 1 - p; ctx.strokeStyle = e.kind === 'MISS' ? BAD : e.gold ? '#ffd23f' : READY; ctx.lineWidth = d.r * 0.05 * (1 - p) + 1;
        ctx.beginPath(); ctx.arc(x, y, d.r * (0.08 + out * 0.24), 0, TAU); ctx.stroke();
        if (e.kind === 'CLICK') for (let i = 0; i < 10; i++) { const b = i / 10 * TAU, k = d.r * (0.08 + out * 0.28); disc(ctx, x + Math.cos(b) * k, y + Math.sin(b) * k, d.r * 0.02 * (1 - p) + 0.5, i % 2 ? '#ffffff' : '#ffd23f'); }
        ctx.globalAlpha = 1;
    }

    // Under the dial: which safe, and a pin for every click it needs.
    const foot = d.y + d.r + d.thick * 1.05 + d.unit * 0.055, words = d.unit * 0.05;
    tab(ctx, `Safe ${level.number} · ${look.name}`, d.x, foot, words, '#ffffff');
    const gap = Math.min(d.unit * 0.085, width * 0.8 / level.clicks), pins = foot + d.unit * 0.095;
    if (!opening) for (let i = 0; i < level.clicks; i++) {
        const x = d.x + (i - (level.clicks - 1) / 2) * gap, on = i < round.clicks;
        disc(ctx, x, pins, d.unit * 0.028, INK); disc(ctx, x, pins, d.unit * 0.021, on ? READY : 'rgba(255, 255, 255, .5)');
    }
    const left = level.clicks - round.clicks, say = pins + d.unit * 0.085;
    if (phase === 'READY') {
        const grow = reducedMotion ? 1 : Math.min(1, 0.6 + t / 300);
        ctx.save(); ctx.translate(d.x, d.y + d.r * 0.62); ctx.scale(grow, grow); bigText(ctx, `Safe ${level.number}`, Math.round(d.unit * 0.12), '#ffffff', width * 0.8); ctx.restore();
        smallText(ctx, safeHint(level), d.x, say, d.unit * 0.052, width * 0.92);
    } else if (playing && left <= 2) smallText(ctx, left === 1 ? 'Last click!' : '2 more to go', d.x, say, d.unit * 0.058, width * 0.9, '#ffe066');
    else if (alarm && round.failed) smallText(ctx, stillNeeded(round.failed), d.x, say, d.unit * 0.055, width * 0.9);

    if (opening) {
        // Coins fly out, and the stars land one by one.
        if (!reducedMotion) for (let i = 0; i < 26; i++) { const p = Math.min(1, t / 1300), a = i * 2.399, k = d.r * (0.55 + p * (0.7 + (i % 5) * 0.14)); ctx.globalAlpha = 1 - p * p; disc(ctx, d.x + Math.cos(a) * k, d.y + Math.sin(a) * k + p * p * d.r * 0.5, d.r * 0.05, '#d98f00'); disc(ctx, d.x + Math.cos(a) * k, d.y + Math.sin(a) * k + p * p * d.r * 0.5, d.r * 0.038, '#ffd23f'); }
        ctx.globalAlpha = 1;
        ctx.save(); ctx.translate(d.x, d.y + d.r * 0.62); bigText(ctx, phase === 'ALL' ? 'All 60 open!' : round.stars === 3 ? 'Perfect!' : 'Open!', Math.round(d.unit * 0.13), '#ffd23f', width * 0.86); ctx.restore();
        for (let i = 0; i < 3; i++) { const p = Math.max(0, Math.min(1, (t - 260 - i * 190) / 200)), on = i < round.stars; if (p > 0) star(ctx, d.x + (i - 1) * d.unit * 0.13, pins + d.unit * 0.03, d.unit * 0.055 * (reducedMotion ? 1 : p < 1 ? p * 1.25 : 1), on); }
    }
    ctx.restore();
}
export const stillNeeded = ({ clicks, of }) => (of - clicks === 1 ? 'One click short!' : `${of - clicks} clicks short`);
// One line before a safe: the new idea when it brings one.
export function safeHint(level) {
    if (level.number === 1) return 'Blink when the needle is on green';
    if (level.number === 6) return 'Now the needle turns round after a click';
    if (level.step === 0 && level.chapter === 2) return 'Never blink on red';
    if (level.step === 0 && level.chapter === 3) return 'Now the notch slides';
    if (level.step === 0 && level.chapter === 4) return 'The needle hides in the fog: count';
    if (level.step === 0 && level.chapter === 5) return 'Everything at once. Good luck!';
    return `${level.clicks} clicks to open`;
}
