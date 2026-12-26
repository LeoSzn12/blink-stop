// Blink Slice: fruit flies up and one blink slices everything above the line. Green line: blink.
// Red line: a bomb is up, so keep your eyes open. Blinks with nothing in the air are free.
// Pure game logic plus canvas drawing (no DOM, no camera), so it can be tested on its own.
// Places are fractions: x of the play field's width, y of the screen's height, 0 at the top.
import { seededRandom } from './daily.mjs';
import { BAD, READY, SMOKE_DEEP, SUN, INK, bigText, isWide, shade, tab } from './look.mjs';

export const NINJA_LIVES = 3;
export const SLICE_LINE = 0.8;       // under the chin, so your face is above it
export const LAUNCH_Y = 1.1;
export const NINJA_LAG_MS = 130;     // the camera sees a blink a moment after you do it
export const GOLD_FRUIT = 5;
export const CLEAN_FOR_LIFE = 10;    // waves in a row without a mistake that give a life back
const COOLDOWN_MS = 180, OVER_MS = 1100;
// Where things fly. The sides go high, beside your face; the middle stays low, under it.
const LANES = [{ x: 0.13, peak: 0.3 }, { x: 0.87, peak: 0.3 }, { x: 0.3, peak: 0.63 }, { x: 0.7, peak: 0.63 }, { x: 0.5, peak: 0.67 }];
export const FRUITS = {
    MELON: { skin: '#2fa84f', rind: '#d9f7c4', flesh: '#ff5964', seed: '#2b1155' },
    ORANGE: { skin: '#ff9d2e', rind: '#fff0d6', flesh: '#ffb84d', seed: null },
    LIME: { skin: '#7ed321', rind: '#f1ffd9', flesh: '#c2f06b', seed: null },
    PLUM: { skin: '#8b6cff', rind: '#5b3bc4', flesh: '#ffc06b', seed: '#7a3f1d' },
    BLUEBERRY: { skin: '#3f7bff', rind: '#cfe0ff', flesh: '#a9b8ff', juice: '#6f8dff', seed: '#4b57c9' },
    BERRY: { skin: '#ff4b57', rind: '#ff8d8d', flesh: '#ffd5cf', juice: '#ff4b57', seed: null },
};
const KINDS = Object.keys(FRUITS);

export const ninjaLevel = n => Math.floor(Math.max(0, n) / 4);
// Seconds a fruit spends above the line, and the clear time a bomb always leaves around it.
export const airTime = level => Math.max(0.95, 1.8 - level * 0.09);
export const clearTime = level => Math.max(0.5, 0.85 - level * 0.05);
export const gapMs = level => Math.max(320, 800 - level * 55);

// Wave number n of a run: the same for everyone with the same seed. Each item: when it crosses
// the line on the way up (enter, seconds) and how long it stays above it (air).
export function ninjaWave(seed, n) {
    const random = seededRandom((seed ^ Math.imul(n + 1, 0x9E3779B1)) >>> 0);
    const level = ninjaLevel(n), air = airTime(level), clear = clearTime(level);
    const lanes = [...LANES.keys()];
    for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
    const roll = random(), shape = random(), gold = random();
    const items = [];
    const add = (kind, enter, seconds) => {
        const lane = LANES[lanes[items.length % lanes.length]];
        items.push({ id: items.length, kind, type: KINDS[Math.floor(random() * KINDS.length)], x: lane.x + (random() - 0.5) * 0.05, drift: (random() - 0.5) * 0.06,
            peak: lane.peak + (random() - 0.5) * 0.04, enter, air: seconds, spin: (random() - 0.5) * 5, turn: random() * Math.PI * 2 });
    };
    // Together: everything is above the line at the same time for at least `clear`, so one
    // well-timed blink can take the lot.
    const together = (count, from = 0) => { const spread = Math.min(0.5, Math.max(0, air - clear - 0.1)); for (let i = 0; i < count; i++) add('FRUIT', from + (count > 1 ? spread * i / (count - 1) : 0), air); };
    const bombAir = Math.min(air, 1.15);
    let shapeName;
    if (n === 0 || n === 1) shapeName = 'ONE';
    else if (n === 2) shapeName = 'MANY';
    else if (n === 3) shapeName = 'BOMB';
    else if (roll < 0.2) shapeName = 'ONE';
    else if (roll < 0.52) shapeName = 'MANY';
    else if (roll < 0.62) shapeName = 'BOMB';
    else if (roll < 0.82) shapeName = 'BOMB_FIRST';
    else if (roll < 0.94 || level < 3) shapeName = 'BOMB_LAST';
    else shapeName = 'BOMB_BOTH';
    const many = Math.min(4, 2 + Math.floor(shape * Math.min(3, 1 + level * 0.5)));
    const some = level >= 2 && shape > 0.5 ? 2 : 1;
    if (shapeName === 'ONE') together(1);
    else if (shapeName === 'MANY') together(n === 2 ? 2 : many);
    else if (shapeName === 'BOMB') add('BOMB', 0, bombAir);
    else if (shapeName === 'BOMB_FIRST') { add('BOMB', 0, bombAir); together(some, Math.max(0.3, bombAir + clear - air)); }
    else if (shapeName === 'BOMB_LAST') { together(some); const last = Math.max(...items.map(i => i.enter)); add('BOMB', last + clear, bombAir); }
    else { add('BOMB', 0, bombAir); const from = bombAir - 0.25; together(1, from); add('BOMB', bombAir + clear, bombAir); }
    // Now and then a golden fruit: worth more, and letting it go costs nothing.
    if (n >= 6 && gold > 0.86) { const fruit = items.find(i => i.kind === 'FRUIT'); if (fruit) fruit.kind = 'GOLD'; }
    return { n, level, shape: shapeName, items, ends: Math.max(...items.map(i => i.enter + i.air)) };
}

// How high something is t seconds into its wave: a real throw, up and over the line and down.
export function itemY(item, t) {
    const u = (t - item.enter) / item.air, h = SLICE_LINE - item.peak;
    return SLICE_LINE - 4 * h * u * (1 - u);
}
export const itemX = (item, t) => item.x + item.drift * (t - item.enter);
export const isUp = (item, t) => t >= item.enter && t <= item.enter + item.air;

export function createNinjaRound({ seed = 1 } = {}) {
    let n = 0, wave = ninjaWave(seed, 0), waveAt = null, started = null, lead = 0.75;
    let score = 0, misses = 0, clean = 0, over = false, overAt = null, lastBlink = -Infinity, warned = false;
    let sliced = 0, best = 0, dudLeft = 1; // the first bomb of a run is a dud
    let state = new Map(); // id -> { slicedAt, points } or { missedAt }
    let boom = null, effects = [];

    const time = now => (waveAt === null ? -1 : (now - waveAt) / 1000);
    const live = i => !state.has(i.id);
    function startWave(now, gap) { waveAt = now + gap; state = new Map(); boom = null; warned = false; }
    function mistake(now) { misses++; clean = 0; if (misses >= NINJA_LIVES) { over = true; overAt = now; } }

    return {
        get score() { return score; }, get over() { return over; }, get wave() { return wave; }, get number() { return n; },
        get sliced() { return sliced; }, get best() { return best; }, get boom() { return boom; }, get effects() { return effects; }, get seed() { return seed; },
        livesLeft: () => Math.max(0, NINJA_LIVES - misses),
        elapsed: now => (started === null ? 0 : Math.max(0, (now - started) / 1000)),
        overFor: now => (overAt === null ? 0 : now - overAt),
        done: now => over && now - overAt >= OVER_MS,
        time, live,
        itemsUp: now => (boom ? [] : wave.items.filter(i => live(i) && isUp(i, time(now)))),
        // What the line says: 'BOMB' (hold), 'GO' (fruit up, no bomb) or 'WAIT'.
        signal(now) {
            const up = this.itemsUp(now);
            return over ? 'WAIT' : up.some(i => i.kind === 'BOMB') ? 'BOMB' : up.length ? 'GO' : 'WAIT';
        },
        update(now) {
            const events = [];
            if (started === null) { started = now; startWave(now, lead * 1000); }
            effects = effects.filter(e => now - e.at < 900);
            if (over) return events;
            const t = time(now);
            if (!warned && wave.items.some(i => i.kind === 'BOMB' && live(i) && t >= i.enter - 0.2 && t <= i.enter + i.air)) { warned = true; events.push({ kind: 'BOMB_UP' }); }
            if (!boom) {
                const gone = wave.items.filter(i => live(i) && t > i.enter + i.air + NINJA_LAG_MS / 1000);
                const lost = gone.filter(i => i.kind === 'FRUIT');
                for (const i of gone) state.set(i.id, { missedAt: now });
                // One slip a wave costs one life, however much fruit fell.
                if (lost.length && !wave.missed) { wave.missed = true; mistake(now); events.push({ kind: 'MISS', count: lost.length, over }); }
            }
            const left = !boom && wave.items.some(live);
            if (!over && !left) {
                if (!wave.missed && !boom) {
                    clean++;
                    if (clean % CLEAN_FOR_LIFE === 0 && misses > 0) { misses--; events.push({ kind: 'LIFE' }); }
                }
                n++; const before = wave.level; wave = ninjaWave(seed, n);
                startWave(now, gapMs(wave.level) + (events.length || boom ? 250 : 0) + 250);
                if (wave.level > before && wave.level % 2 === 0) events.push({ kind: 'FASTER', level: wave.level });
            }
            return events;
        },
        blink(now) {
            if (over || waveAt === null || now - lastBlink < COOLDOWN_MS) return null;
            lastBlink = now;
            const t = time(now), then = t - NINJA_LAG_MS / 1000;
            if (boom) return { kind: 'AIR' };
            // A bomb counts only if it was up both when you blinked and when the camera saw it.
            const bomb = wave.items.find(i => i.kind === 'BOMB' && live(i) && isUp(i, t) && isUp(i, then));
            if (bomb) {
                if (dudLeft > 0) { dudLeft--; state.set(bomb.id, { dudAt: now }); clean = 0; effects.push({ kind: 'DUD', at: now, x: itemX(bomb, t), y: itemY(bomb, t) }); return { kind: 'DUD' }; }
                boom = { at: now };
                effects.push({ kind: 'BOOM', at: now, x: itemX(bomb, t), y: itemY(bomb, t) });
                wave.missed = true;
                mistake(now);
                return { kind: 'BOOM', over };
            }
            const hit = wave.items.filter(i => i.kind !== 'BOMB' && live(i) && (isUp(i, t) || isUp(i, then)));
            if (!hit.length) return { kind: 'AIR' };
            const gold = hit.filter(i => i.kind === 'GOLD').length;
            const points = hit.length - gold + gold * GOLD_FRUIT + (hit.length - 1);
            score += points; sliced += hit.length; best = Math.max(best, hit.length);
            const angle = -0.5 + ((n * 7 + hit.length * 3) % 10) / 10;
            for (const i of hit) {
                state.set(i.id, { slicedAt: now });
                effects.push({ kind: 'CUT', at: now, x: itemX(i, t), y: Math.min(SLICE_LINE, itemY(i, t)), type: i.type, gold: i.kind === 'GOLD', angle, turn: i.turn });
            }
            // The points float by the fruit farthest from your face.
            const side = hit.reduce((a, b) => (Math.abs(b.x - 0.5) > Math.abs(a.x - 0.5) ? b : a));
            effects.push({ kind: 'POINTS', at: now, points, x: itemX(side, t), y: Math.min(SLICE_LINE, itemY(side, t)) });
            return { kind: 'SLICE', count: hit.length, points, score, gold: gold > 0 };
        },
    };
}

// ---------- Drawing ----------
const TAU = Math.PI * 2;
// The field is the screen on a phone. On a computer the face fills the middle down to the line,
// so everything flies in the room on either side of it instead.
export function ninjaField(width, height) {
    const wide = isWide(width, height), w = wide ? Math.min(width * 0.94, height * 1.7) : width, x = (width - w) / 2;
    return { x, w, at: place => x + w * (!wide ? place : place < 0.5 ? 0.03 + place * 0.46 : 0.74 + (place - 0.5) * 0.46) };
}

function paintWhole(ctx, r, type, gold) {
    const f = FRUITS[type], skin = gold ? '#ffc21a' : f.skin;
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.05);
    body.addColorStop(0, shade(skin, 0.55)); body.addColorStop(0.4, shade(skin, 0.1)); body.addColorStop(0.75, skin); body.addColorStop(1, shade(skin, -0.32));
    const outline = () => {
        ctx.beginPath();
        if (type === 'BERRY') { ctx.moveTo(0, r); ctx.bezierCurveTo(-r * 0.75, r * 0.62, -r * 1.2, -r * 0.45, -r * 0.55, -r * 0.72); ctx.quadraticCurveTo(0, -r * 0.95, r * 0.55, -r * 0.72); ctx.bezierCurveTo(r * 1.2, -r * 0.45, r * 0.75, r * 0.62, 0, r); }
        else if (type === 'LIME') { ctx.moveTo(-r * 1.14, 0); ctx.bezierCurveTo(-r * 0.86, -r * 0.16, -r * 0.8, -r * 0.8, 0, -r * 0.82); ctx.bezierCurveTo(r * 0.8, -r * 0.8, r * 0.86, -r * 0.16, r * 1.14, 0); ctx.bezierCurveTo(r * 0.86, r * 0.16, r * 0.8, r * 0.8, 0, r * 0.82); ctx.bezierCurveTo(-r * 0.8, r * 0.8, -r * 0.86, r * 0.16, -r * 1.14, 0); }
        else ctx.arc(0, 0, r, 0, TAU);
    };
    ctx.fillStyle = body; outline(); ctx.fill();
    ctx.save(); outline(); ctx.clip();
    if (type === 'MELON' && !gold) { ctx.strokeStyle = 'rgba(12, 84, 40, .75)'; ctx.lineWidth = r * 0.16; ctx.lineJoin = 'round'; for (const k of [-0.72, -0.28, 0.2, 0.66]) { ctx.beginPath(); for (let s = 0; s <= 8; s++) { const y = -r + s * r / 4, x = k * Math.sqrt(Math.max(0, r * r - y * y)) + (s % 2 ? r * 0.06 : -r * 0.06); if (s) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); } }
    if (type === 'BERRY') { ctx.fillStyle = gold ? '#b37400' : '#ffe08a'; for (const [x, y] of [[-0.45, -0.3], [0, -0.42], [0.45, -0.3], [-0.25, 0.05], [0.25, 0.05], [0, 0.42], [-0.6, 0.05], [0.6, 0.05]]) { ctx.beginPath(); ctx.ellipse(x * r, y * r, r * 0.05, r * 0.085, 0, 0, TAU); ctx.fill(); } }
    if (type === 'ORANGE' && !gold) { ctx.fillStyle = 'rgba(190, 90, 0, .28)'; for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(Math.cos(i * 2.4) * r * (0.25 + (i % 5) * 0.16), Math.sin(i * 2.4) * r * (0.25 + (i % 5) * 0.16), r * 0.035, 0, TAU); ctx.fill(); } }
    ctx.restore();
    if (type === 'BLUEBERRY') { ctx.fillStyle = gold ? '#b37400' : '#1f3fa8'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.2 : r * 0.42; ctx.lineTo(Math.cos(a) * d + r * 0.12, Math.sin(a) * d * 0.8 - r * 0.38); } ctx.closePath(); ctx.fill(); }
    else if (type !== 'LIME') {
        ctx.fillStyle = '#2f9e44'; ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
        const top = type === 'BERRY' ? -r * 0.74 : -r * 0.95;
        if (type === 'BERRY') { for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) { ctx.save(); ctx.translate(0, top); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, -r * 0.02 + r * 0.16, r * 0.11, r * 0.24, 0, 0, TAU); ctx.fill(); ctx.restore(); } }
        else { ctx.beginPath(); ctx.moveTo(0, top + r * 0.08); ctx.quadraticCurveTo(r * 0.03, top - r * 0.12, r * 0.1, top - r * 0.2); ctx.stroke(); ctx.save(); ctx.translate(r * 0.08, top - r * 0.06); ctx.rotate(-0.5); ctx.beginPath(); ctx.ellipse(r * 0.22, 0, r * 0.24, r * 0.1, 0, 0, TAU); ctx.fill(); ctx.restore(); }
    }
    ctx.fillStyle = 'rgba(255, 255, 255, .8)'; ctx.beginPath(); ctx.ellipse(-r * 0.42, -r * 0.42, r * 0.12, r * 0.22, 0.7, 0, TAU); ctx.fill();
}
// Half a fruit, cut face up: rind, flesh and seeds.
function paintHalf(ctx, r, type, gold) {
    const f = FRUITS[type], skin = gold ? '#ffc21a' : f.skin;
    ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI); ctx.closePath(); ctx.fill();
    ctx.fillStyle = gold ? '#fff3c4' : f.rind; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.34, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = gold ? '#ffd95c' : f.flesh; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.84, r * 0.27, 0, 0, TAU); ctx.fill();
    if (type === 'ORANGE' || type === 'LIME') { ctx.strokeStyle = 'rgba(255, 255, 255, .85)'; ctx.lineWidth = r * 0.05; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4 + 0.2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.25); ctx.lineTo(-Math.cos(a) * r * 0.8, -Math.sin(a) * r * 0.25); ctx.stroke(); } }
    if (f.seed) { ctx.fillStyle = f.seed; const seeds = type === 'PLUM' ? [[0, 0, 0.2]] : [[-0.5, 0.02, 0.06], [-0.2, -0.1, 0.06], [0.15, 0.1, 0.06], [0.45, -0.04, 0.06], [-0.1, 0.13, 0.06]]; for (const [x, y, s] of seeds) { ctx.beginPath(); ctx.ellipse(x * r, y * r, s * r, s * r * 0.6, 0, 0, TAU); ctx.fill(); } }
    ctx.strokeStyle = 'rgba(255, 255, 255, .35)'; ctx.lineWidth = r * 0.05; ctx.beginPath(); ctx.arc(0, 0, r * 0.86, Math.PI * 0.15, Math.PI * 0.5); ctx.stroke();
}
function paintBomb(ctx, r) {
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.05);
    body.addColorStop(0, '#8a7bb0'); body.addColorStop(0.35, '#3d2c5e'); body.addColorStop(1, '#160a2b');
    ctx.save(); ctx.rotate(0.55); ctx.fillStyle = '#54407a'; ctx.fillRect(-r * 0.24, -r * 1.16, r * 0.48, r * 0.34); ctx.restore();
    ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ff5964'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.arc(0, 0, r * 1.02, 0, TAU); ctx.stroke();
    // Wide awake eyes: the bomb says it too. Keep yours open.
    for (const s of [-1, 1]) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * r * 0.34, r * 0.02, r * 0.27, 0, TAU); ctx.fill(); ctx.fillStyle = '#160a2b'; ctx.beginPath(); ctx.arc(s * r * 0.3, r * 0.05, r * 0.12, 0, TAU); ctx.fill(); }
    ctx.fillStyle = 'rgba(255, 255, 255, .6)'; ctx.beginPath(); ctx.ellipse(-r * 0.5, -r * 0.5, r * 0.1, r * 0.2, 0.7, 0, TAU); ctx.fill();
}
// Everything shiny is painted once and then stamped, so it costs next to nothing per frame.
const stamps = new Map();
function stamp(ctx, key, r, paint, makeCanvas) {
    const size = Math.max(2, Math.round(r)), id = `${key}|${size}`;
    let picture = stamps.get(id);
    if (!picture && makeCanvas) {
        if (stamps.size > 40) stamps.clear();
        picture = makeCanvas(); picture.width = picture.height = Math.ceil(size * 2.8);
        const own = picture.getContext('2d'); own.translate(picture.width / 2, picture.height / 2); paint(own, size);
        stamps.set(id, picture);
    }
    if (picture) ctx.drawImage(picture, -picture.width / 2, -picture.height / 2);
    else paint(ctx, size);
}
const pageCanvas = () => (typeof document === 'undefined' ? null : () => document.createElement('canvas'));

// A blade of light: thick in the middle, thin at both ends.
function blade(ctx, length, thick) { ctx.beginPath(); ctx.moveTo(-length, 0); ctx.quadraticCurveTo(0, -thick, length, 0); ctx.quadraticCurveTo(0, thick, -length, 0); ctx.fill(); }

function drawBoom(ctx, x, y, r, p) {
    ctx.save(); ctx.globalAlpha = 1 - p;
    for (const [size, fill] of [[2.6, BAD], [2, SUN], [1.3, '#fff3c4']]) {
        ctx.fillStyle = fill; ctx.beginPath();
        for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, d = r * size * (0.5 + p) * (i % 2 ? 0.72 : 1.08); ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
        ctx.closePath(); ctx.fill();
    }
    ctx.restore();
}

export function drawNinja(ctx, round, width, height, now, { reducedMotion = false, makeCanvas = pageCanvas() } = {}) {
    ctx.clearRect(0, 0, width, height);
    const field = ninjaField(width, height), unit = Math.min(width, height * 0.62), r = unit * 0.088;
    const X = field.at, Y = y => y * height, signal = round.signal(now), t = round.time(now);
    ctx.save();
    const blast = round.effects.find(e => e.kind === 'BOOM' && now - e.at < 380);
    if (blast && !reducedMotion) { const s = (1 - (now - blast.at) / 380) * unit * 0.022; ctx.translate(Math.sin(now / 17) * s, Math.cos(now / 13) * s); }
    // The line, and a thin frame in its colour that you see without looking at it.
    const color = signal === 'BOMB' ? BAD : signal === 'GO' ? READY : 'rgba(255, 255, 255, .85)', y = Y(SLICE_LINE);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(24, 12, 48, .45)'; ctx.lineWidth = unit * 0.02; ctx.beginPath(); ctx.moveTo(field.x + unit * 0.05, y); ctx.lineTo(field.x + field.w - unit * 0.05, y); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = unit * (signal === 'WAIT' ? 0.007 : 0.013); ctx.beginPath(); ctx.moveTo(field.x + unit * 0.05, y); ctx.lineTo(field.x + field.w - unit * 0.05, y); ctx.stroke();
    if (signal !== 'WAIT') { ctx.globalAlpha = 0.85; ctx.lineWidth = unit * 0.022; ctx.strokeRect(0, 0, width, height); ctx.globalAlpha = 1; }

    for (const item of round.wave.items) {
        if (!round.live(item) || round.boom) continue;
        const yy = itemY(item, t); if (yy > LAUNCH_Y || t < item.enter - 1.2) continue;
        const up = isUp(item, t);
        ctx.save(); ctx.translate(X(itemX(item, t)), Y(yy));
        if (item.kind === 'BOMB') {
            const beat = reducedMotion ? 1 : 1 + Math.sin(now / 70) * 0.04; ctx.scale(beat, beat);
            stamp(ctx, 'BOMB', r, paintBomb, makeCanvas);
            // The fuse spark
            const a = now / 60; ctx.translate(r * 0.62, -r * 1.05); ctx.fillStyle = '#ffd23f';
            for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate(a + i * TAU / 6); ctx.fillStyle = i % 2 ? '#fff' : '#ffb520'; ctx.beginPath(); ctx.ellipse(r * 0.24, 0, r * 0.16, r * 0.05, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        } else {
            if (up && signal === 'GO') { ctx.strokeStyle = READY; ctx.lineWidth = unit * 0.011; ctx.beginPath(); ctx.arc(0, 0, r * (1.32 + (reducedMotion ? 0 : Math.sin(now / 90) * 0.05)), 0, TAU); ctx.stroke(); }
            if (item.kind === 'GOLD') { ctx.save(); ctx.rotate(now / 400); ctx.fillStyle = 'rgba(255, 226, 120, .55)'; for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); ctx.beginPath(); ctx.moveTo(-r * 0.14, 0); ctx.lineTo(0, -r * 1.7); ctx.lineTo(r * 0.14, 0); ctx.fill(); } ctx.restore(); }
            ctx.rotate(reducedMotion ? 0 : item.turn + item.spin * (t - item.enter) * 0.5);
            stamp(ctx, `${item.type}|${item.kind}`, r, (c, s) => paintWhole(c, s, item.type, item.kind === 'GOLD'), makeCanvas);
        }
        ctx.restore();
    }

    for (const e of round.effects) {
        const age = (now - e.at) / 1000, p = Math.min(1, age / 0.9), x = X(e.x), yy = Y(e.y);
        if (e.kind !== 'CUT') continue;
        const f = FRUITS[e.type], juice = e.gold ? '#ffd23f' : f.juice || f.flesh;
        ctx.save(); ctx.translate(x, yy); ctx.rotate(e.angle);
        // Juice: a ring of drops thrown out along the cut, falling as they go.
        for (let i = 0; i < 14; i++) {
            const a = i / 14 * TAU + e.turn, out = 1 - (1 - Math.min(1, age / 0.5)) ** 3, d = r * (0.4 + out * (1.5 + (i % 4) * 0.45));
            ctx.globalAlpha = Math.max(0, 1 - age / 0.6); ctx.fillStyle = i % 4 ? juice : '#ffffff';
            ctx.beginPath(); ctx.arc(Math.cos(a) * d * 1.25, Math.sin(a) * d + age * age * unit * 0.9, r * (0.17 - (i % 3) * 0.04) * (1 - p * 0.5), 0, TAU); ctx.fill();
        }
        // The two halves tumble away from each other.
        ctx.globalAlpha = p < 0.6 ? 1 : Math.max(0, 1 - (p - 0.6) / 0.4);
        for (const side of [-1, 1]) {
            ctx.save(); ctx.translate(side * r * age * 1.6, side * r * 0.12 + side * r * age * 1.2 + age * age * unit * 1.5); if (side < 0) ctx.rotate(Math.PI); ctx.rotate(reducedMotion ? 0 : age * 2.6);
            stamp(ctx, `${e.type}|HALF|${e.gold}`, r, (c, s) => paintHalf(c, s, e.type, e.gold), makeCanvas); ctx.restore();
        }
        ctx.globalAlpha = 1; ctx.restore();
    }
    // One long cut through everything you got, then the points.
    const cuts = round.effects.filter(e => e.kind === 'CUT' && now - e.at < 240), byTime = new Map();
    for (const e of cuts) byTime.set(e.at, [...(byTime.get(e.at) || []), e]);
    for (const [at, list] of byTime) {
        const p = (now - at) / 240; ctx.fillStyle = '#ffffff';
        for (const e of list) { ctx.save(); ctx.globalAlpha = 1 - p; ctx.translate(X(e.x), Y(e.y)); ctx.rotate(e.angle); blade(ctx, r * (2.1 + p), r * 0.26 * (1 - p)); ctx.restore(); }
        for (let i = 1; i < list.length; i++) {
            const a = list[i - 1], b = list[i], ax = X(a.x), ay = Y(a.y), bx = X(b.x), by = Y(b.y);
            ctx.save(); ctx.globalAlpha = (1 - p) * 0.9; ctx.translate((ax + bx) / 2, (ay + by) / 2); ctx.rotate(Math.atan2(by - ay, bx - ax)); blade(ctx, Math.hypot(bx - ax, by - ay) / 2 + r, r * 0.16 * (1 - p)); ctx.restore();
        }
    }
    for (const e of round.effects) {
        if (e.kind === 'BOOM') { drawBoom(ctx, X(e.x), Y(e.y), r, Math.min(1, (now - e.at) / 650)); continue; }
        if (e.kind !== 'POINTS' && e.kind !== 'DUD') continue;
        const room = e.kind === 'DUD' ? 0.26 : 0.12, p = (now - e.at) / 900, grow = p < 0.16 ? 0.6 + p * 3.4 : 1.14 - Math.min(0.14, p - 0.16);
        ctx.save(); ctx.globalAlpha = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35; ctx.translate(Math.min(width - unit * room, Math.max(unit * room, X(e.x))), Y(e.y) - r * (1.2 + p)); ctx.scale(grow, grow); bigText(ctx, e.kind === 'DUD' ? 'Phew! A dud' : `+${e.points}`, Math.round(unit * (e.kind === 'DUD' ? 0.07 : 0.1)), e.points >= GOLD_FRUIT ? '#ffd23f' : '#ffffff'); ctx.restore();
    }
    // The words sit on the line, under your chin.
    const words = signal === 'BOMB' ? "Don't blink!" : signal === 'GO' ? 'Blink!' : 'Slice line';
    tab(ctx, words, width / 2, y, unit * (signal === 'WAIT' ? 0.038 : 0.052), signal === 'BOMB' ? '#c81e3a' : signal === 'GO' ? READY : SMOKE_DEEP, signal === 'GO' ? INK : '#ffffff');
    ctx.restore();
}
