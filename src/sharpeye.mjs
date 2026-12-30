// Sharpeye: a shooting gallery. Your head moves the scope, a blink fires. One minute, the same
// for everyone; every five hits in a row are worth a few points more. A blink that hits nothing
// costs only that streak. Two looks, one game: the carnival fires a cork from below, the laser
// gallery fires light from your own eyes.
// Pure game logic plus canvas drawing (no DOM, no camera), so it can be tested on its own.
// Places are fractions: x of the play field's width, y of the screen's height, 0 at the top.
import { seededRandom } from './daily.mjs';
import { INK, READY, ROUND_FONT, bigText, disc, isWide, roundedBox, smallText } from './look.mjs';

export const SHARP_S = 60;
export const SHARP_LOOKS = ['CARNIVAL', 'LASER'];
export const HEART_LOOK = 'HEARTS';  // Cupid's gallery, for Two Heads
export const HITS_PER_LEVEL = 6;
export const STREAK_BONUS = 5;       // every this many hits in a row...
export const STREAK_POINTS = 3;      // ...are worth this many points more
const COOLDOWN_MS = 220, OVER_MS = 900, UP_MS = 220;
export const SHELF = { top: 0.245, bottom: 0.79 };
export const TARGETS = {
    CAN: { points: 1, r: 0.082 }, DUCK: { points: 2, r: 0.082 }, BULL: { points: 3, r: 0.085 }, STAR: { points: 5, r: 0.07 },
};
export const sharpLevel = hits => Math.floor(Math.max(0, hits) / HITS_PER_LEVEL);
export const staySeconds = level => Math.max(2.4, 5 - level * 0.3);
export const atOnce = hits => (hits < 4 ? 1 : hits < 16 ? 2 : 3);
export const glide = level => Math.min(0.34, 0.12 + level * 0.025); // field widths a second
// How far outside a target the scope still counts as on it.
export const aimHelp = level => Math.max(0.03, 0.06 - level * 0.004);

// Targets come in the same order for everyone with the same seed; only their speed follows how
// well you do. They stand around your face, never on it, and each one makes you move: never the
// same corner as either of the two before it.
export function createTargetDraw(seed) {
    let n = 0, turn = 0, before = [];
    return level => {
        let target;
        do { target = sharpTarget((seed + Math.imul(turn++, 0x85EBCA6B)) >>> 0, n, level); } while (before.includes(target.zone));
        before = [target.zone, before[0]]; n++;
        return target;
    };
}
function sharpTarget(seed, n, level) {
    const random = seededRandom((seed ^ Math.imul(n + 1, 0x9E3779B1)) >>> 0);
    const roll = random(), place = random(), side = random() < 0.5 ? -1 : 1, start = random();
    const kind = n === 0 ? 'CAN' : n === 1 ? 'DUCK' : n === 2 ? 'BULL' : roll < 0.34 ? 'CAN' : roll < 0.68 ? 'DUCK' : roll < 0.92 ? 'BULL' : 'STAR';
    const base = { id: n, kind, ...TARGETS[kind], stay: staySeconds(level) * (kind === 'STAR' ? 0.75 : 1), vx: 0, bob: 0, phase: start * Math.PI * 2 };
    if (kind === 'CAN') return { ...base, zone: 'BOTTOM', x: 0.14 + place * 0.72, y: SHELF.bottom };
    if (kind === 'DUCK') { const top = start < 0.6; return { ...base, zone: top ? 'TOP' : 'BOTTOM', x: side < 0 ? 0.08 + place * 0.2 : 0.92 - place * 0.2, y: top ? SHELF.top : SHELF.bottom, vx: -side * glide(level), bob: 0.008 }; }
    if (kind === 'BULL') return { ...base, zone: side < 0 ? 'LEFT' : 'RIGHT', x: side < 0 ? 0.12 : 0.88, y: 0.38 + place * 0.28 };
    return { ...base, zone: 'TOP', x: 0.2 + place * 0.6, y: SHELF.top, vx: side * glide(level) * 0.8, bob: 0.012 };
}
export function targetAt(target, now) {
    const t = Math.max(0, now - target.bornAt) / 1000;
    let x = target.x + target.vx * t;
    // Gliding targets turn round at the edges.
    const lo = 0.09, span = 0.82; let p = ((x - lo) / span) % 2; if (p < 0) p += 2; x = lo + span * (p <= 1 ? p : 2 - p);
    return { x, y: target.y + Math.sin(t * 3 + target.phase) * target.bob };
}

// ease: for two people aiming as one, targets stay longer and count from a little further out.
export function createSharpRound({ seed = 1, ease = null } = {}) {
    let hits = 0, score = 0, streak = 0, best = 0, shots = 0, bulls = 0, over = false, overAt = null;
    let started = null, last = null, left = SHARP_S, lastShot = -Infinity, nextAt = 0, across = 1, tall = 2, targets = [], effects = [];
    const gone = t => t.hitAt || t.leftAt;
    const live = () => targets.filter(t => !gone(t));
    const draw = createTargetDraw(seed);
    let next = null;
    // Waits when an older target still stands in the next one's corner. Returns whether it came.
    function spawn(now) {
        next ||= draw(sharpLevel(hits));
        if (live().some(t => t.zone === next.zone)) return false;
        targets.push({ ...next, stay: next.stay * (ease?.stay || 1), bornAt: now });
        next = null;
        return true;
    }
    // Distance in the units things are drawn in, so a circle is a circle on every screen.
    const far = (aim, place) => Math.hypot((aim.x - place.x) * across, (aim.y - place.y) * tall);
    function under(aim, now) {
        let found = null;
        for (const target of live()) {
            if (now - target.bornAt < UP_MS * 0.5) continue;
            const d = far(aim, targetAt(target, now)), room = target.r + aimHelp(sharpLevel(hits)) + (ease?.help || 0);
            if (d <= room && (!found || d < found.d)) found = { target, d };
        }
        return found;
    }
    return {
        get score() { return score; }, get hits() { return hits; }, get streak() { return streak; }, get best() { return best; }, get shots() { return shots; }, get bulls() { return bulls; },
        get over() { return over; }, get targets() { return targets; }, get effects() { return effects; }, get seed() { return seed; },
        get level() { return sharpLevel(hits); }, get running() { return started !== null; },
        setView({ w, unit, height }) { across = w / unit; tall = height / unit; },
        timeLeft: () => left, placeOf: targetAt,
        elapsed: now => (started === null ? 0 : Math.max(0, (now - started) / 1000)),
        done: now => over && now - overAt >= OVER_MS,
        // Two Heads swaps places halfway: the clock stands still and the gallery empties.
        hold(now) { if (started === null || over) return; last = now; for (const t of live()) t.leftAt = now; nextAt = now + 350; },
        onTarget: (aim, now) => (over || !aim ? null : under(aim, now)?.target || null),
        update(now) {
            const events = [];
            if (started === null) { started = last = now; nextAt = now + 250; }
            const dt = Math.min(250, Math.max(0, now - last)) / 1000, before = Math.ceil(left);
            last = now;
            effects = effects.filter(e => now - e.at < 900);
            targets = targets.filter(t => !gone(t) || now - gone(t) < 700);
            if (over) return events;
            left = Math.max(0, left - dt);
            if (left <= 5 && left > 0 && Math.ceil(left) < before) events.push({ kind: 'HURRY', left: Math.ceil(left) });
            if (left <= 0) { over = true; overAt = now; events.push({ kind: 'OVER' }); return events; }
            for (const t of live()) if (now - t.bornAt > t.stay * 1000) { t.leftAt = now; events.push({ kind: 'LEFT' }); }
            if (now >= nextAt && live().length < atOnce(hits) && spawn(now)) { nextAt = now + Math.max(180, 420 - sharpLevel(hits) * 30); events.push({ kind: 'UP' }); }
            return events;
        },
        // trail: where the scope was, [{ t, x, y }], up to the moment the eyes began to close. The
        // shot is judged at the best of those moments, so the camera's delay never costs a hit.
        fire(now, trail) {
            if (over || started === null || !trail?.length || now - lastShot < COOLDOWN_MS) return null;
            lastShot = now; shots++;
            let hit = null;
            for (const aim of trail) { const found = under(aim, aim.t); if (found && (!hit || found.d / found.target.r < hit.d / hit.target.r)) hit = { ...found, aim }; }
            const at = trail[trail.length - 1];
            if (!hit) { streak = 0; effects.push({ kind: 'PUFF', at: now, x: at.x, y: at.y }); return { kind: 'AIR' }; }
            const { target } = hit, level = sharpLevel(hits), place = targetAt(target, now), centre = hit.d < target.r * 0.36;
            target.hitAt = now; target.fallX = place.x; target.fallY = place.y;
            hits++; streak++; best = Math.max(best, streak);
            if (centre) bulls++;
            const points = target.points + (centre ? 1 : 0), hot = streak % STREAK_BONUS === 0;
            score += points + (hot ? STREAK_POINTS : 0);
            nextAt = Math.min(nextAt, now + 160);
            effects.push({ kind: 'HIT', at: now, x: place.x, y: place.y, points, centre, target: target.kind });
            return { kind: 'HIT', target, points, centre, hot, score, streak, levelUp: sharpLevel(hits) > level };
        },
    };
}

// ---------- Drawing ----------
const TAU = Math.PI * 2;
// The screen on a phone; on a computer the gallery opens wide, so targets stand beside the face.
export function sharpField(width, height) {
    const wide = isWide(width, height), w = wide ? Math.min(width * 0.86, height * 1.4) : width;
    return { x: (width - w) / 2, w, unit: Math.min(width, height * 0.62), height };
}
function rings(ctx, x, y, r) { disc(ctx, x, y, r, '#ffffff'); disc(ctx, x, y, r * 0.78, '#ff4b57'); disc(ctx, x, y, r * 0.52, '#ffffff'); disc(ctx, x, y, r * 0.27, '#ff4b57'); }
const TIN = {
    CAN(ctx, r) {
        const w = r * 1.6, h = r * 2.05, side = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
        side.addColorStop(0, '#1d6fc4'); side.addColorStop(0.3, '#7cc4ff'); side.addColorStop(0.6, '#2f95f5'); side.addColorStop(1, '#13508f');
        ctx.fillStyle = '#c9d3de'; roundedBox(ctx, -w * 0.47, -h / 2, w * 0.94, h, r * 0.14); ctx.fill();
        ctx.fillStyle = side; ctx.fillRect(-w / 2, -h * 0.4, w, h * 0.8);
        ctx.fillStyle = '#eef3f8'; ctx.beginPath(); ctx.ellipse(0, -h * 0.47, w * 0.46, h * 0.07, 0, 0, TAU); ctx.fill();
        rings(ctx, 0, 0, r * 0.58);
    },
    DUCK(ctx, r) { // a tin duck, facing right
        const body = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r * 1.2); body.addColorStop(0, '#fff0a8'); body.addColorStop(0.5, '#ffcf33'); body.addColorStop(1, '#e09a00');
        ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(r * 0.92, -r * 0.62); ctx.quadraticCurveTo(r * 1.35, -r * 0.6, r * 1.28, -r * 0.4); ctx.quadraticCurveTo(r * 1.05, -r * 0.34, r * 0.86, -r * 0.4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-r * 1.15, -r * 0.3); ctx.quadraticCurveTo(-r * 0.8, -r * 0.1, -r * 0.3, -r * 0.16); ctx.quadraticCurveTo(r * 0.2, -r * 0.2, r * 0.25, -r * 0.5); ctx.arc(r * 0.6, -r * 0.55, r * 0.4, Math.PI, Math.PI * 0.55); ctx.quadraticCurveTo(r * 1.15, r * 0.2, r * 0.7, r * 0.6); ctx.quadraticCurveTo(0, r * 0.95, -r * 0.75, r * 0.55); ctx.quadraticCurveTo(-r * 1.2, r * 0.2, -r * 1.15, -r * 0.3); ctx.closePath(); ctx.fill();
        disc(ctx, r * 0.68, -r * 0.62, r * 0.13, '#ffffff'); disc(ctx, r * 0.71, -r * 0.61, r * 0.07, INK);
        rings(ctx, -r * 0.08, r * 0.24, r * 0.44);
    },
    BULL(ctx, r) { rings(ctx, 0, 0, r); ctx.strokeStyle = 'rgba(43, 17, 85, .25)'; ctx.lineWidth = r * 0.06; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); disc(ctx, -r * 0.42, -r * 0.5, r * 0.09, 'rgba(255,255,255,.9)'); },
    STAR(ctx, r) {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.2); g.addColorStop(0, '#fff6c9'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#f09a00');
        ctx.fillStyle = g; ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.12; ctx.lineJoin = 'round'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.55 : r * 1.12; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); } ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#7a4a00'; ctx.font = `900 ${Math.round(r * 0.75)}px ${ROUND_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('5', 0, r * 0.08);
    },
};

// The laser gallery: the same targets as neon signs. Dark glass behind each keeps them clear over
// a bright room, and the glow is painted into the stamp once, so it costs nothing while you play.
const CYAN = '#5ff4ff', PINK = '#ff3fd0', GOLD = '#ffe14d', GLASS = 'rgba(20, 8, 46, .8)';
function neon(ctx, color, width, trace) {
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = color;
    for (const [wide, clear] of [[5, 0.14], [2.8, 0.28], [1.25, 1]]) { ctx.globalAlpha = clear; ctx.lineWidth = width * wide; trace(); ctx.stroke(); }
    ctx.globalAlpha = 0.85; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = width * 0.42; trace(); ctx.stroke(); ctx.globalAlpha = 1;
}
const ring = (ctx, x, y, r) => () => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };
const NEON = {
    CAN(ctx, r) {
        const w = r * 1.5, h = r * 1.95, body = () => roundedBox(ctx, -w / 2, -h / 2, w, h, r * 0.24);
        body(); ctx.fillStyle = GLASS; ctx.fill(); neon(ctx, CYAN, r * 0.07, body);
        for (const y of [-0.34, 0.34]) neon(ctx, CYAN, r * 0.04, () => { ctx.beginPath(); ctx.moveTo(-w * 0.34, h * y); ctx.lineTo(w * 0.34, h * y); });
        neon(ctx, PINK, r * 0.06, ring(ctx, 0, 0, r * 0.36)); disc(ctx, 0, 0, r * 0.13, '#ffffff');
    },
    DUCK(ctx, r) { // facing right, like the tin one
        const body = () => { ctx.beginPath(); ctx.moveTo(-r * 1.1, -r * 0.3); ctx.quadraticCurveTo(-r * 0.8, -r * 0.1, -r * 0.3, -r * 0.16); ctx.quadraticCurveTo(r * 0.2, -r * 0.2, r * 0.25, -r * 0.5); ctx.arc(r * 0.6, -r * 0.55, r * 0.38, Math.PI, Math.PI * 0.55); ctx.quadraticCurveTo(r * 1.1, r * 0.2, r * 0.7, r * 0.6); ctx.quadraticCurveTo(0, r * 0.92, -r * 0.75, r * 0.55); ctx.quadraticCurveTo(-r * 1.15, r * 0.2, -r * 1.1, -r * 0.3); ctx.closePath(); };
        body(); ctx.fillStyle = GLASS; ctx.fill(); neon(ctx, GOLD, r * 0.07, body);
        neon(ctx, '#ff9a3d', r * 0.06, () => { ctx.beginPath(); ctx.moveTo(r * 1, -r * 0.62); ctx.lineTo(r * 1.3, -r * 0.5); ctx.lineTo(r * 0.98, -r * 0.42); });
        disc(ctx, r * 0.66, -r * 0.6, r * 0.1, '#ffffff');
        neon(ctx, PINK, r * 0.055, ring(ctx, -r * 0.08, r * 0.24, r * 0.3)); disc(ctx, -r * 0.08, r * 0.24, r * 0.11, '#ffffff');
    },
    BULL(ctx, r) {
        disc(ctx, 0, 0, r, GLASS); neon(ctx, PINK, r * 0.07, ring(ctx, 0, 0, r * 0.94)); neon(ctx, CYAN, r * 0.055, ring(ctx, 0, 0, r * 0.62));
        neon(ctx, PINK, r * 0.055, ring(ctx, 0, 0, r * 0.32)); disc(ctx, 0, 0, r * 0.13, '#ffffff');
    },
    STAR(ctx, r) {
        const star = () => { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r * 0.55 : r * 1.12; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); } ctx.closePath(); };
        star(); ctx.fillStyle = GLASS; ctx.fill(); neon(ctx, GOLD, r * 0.075, star);
        ctx.fillStyle = '#ffffff'; ctx.font = `900 ${Math.round(r * 0.78)}px ${ROUND_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('5', 0, r * 0.08);
    },
};
// Cupid's gallery: hearts to shoot, and a lovebird.
function heartPath(ctx, r) {
    ctx.beginPath(); ctx.moveTo(0, r * 1.02);
    ctx.bezierCurveTo(-r * 1.55, r * 0.05, -r * 0.95, -r * 1.2, 0, -r * 0.48);
    ctx.bezierCurveTo(r * 0.95, -r * 1.2, r * 1.55, r * 0.05, 0, r * 1.02); ctx.closePath();
}
function heart(ctx, r, light, color, dark) {
    const g = ctx.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.08, 0, 0, r * 1.3); g.addColorStop(0, light); g.addColorStop(0.5, color); g.addColorStop(1, dark);
    heartPath(ctx, r); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = r * 0.1; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, .75)'; ctx.beginPath(); ctx.ellipse(-r * 0.48, -r * 0.42, r * 0.13, r * 0.22, 0.6, 0, TAU); ctx.fill();
}
const HEARTS = {
    CAN(ctx, r) { heart(ctx, r * 1.08, '#ffc2d8', '#ff4f8b', '#c21d5b'); },
    DUCK(ctx, r) { // a lovebird, facing right
        const body = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r * 1.2); body.addColorStop(0, '#d9fbff'); body.addColorStop(0.5, '#5fcdf2'); body.addColorStop(1, '#1f8fc4');
        ctx.fillStyle = '#ffb520'; ctx.beginPath(); ctx.moveTo(r * 0.95, -r * 0.64); ctx.lineTo(r * 1.32, -r * 0.48); ctx.lineTo(r * 0.92, -r * 0.38); ctx.closePath(); ctx.fill();
        ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-r * 1.2, r * 0.05); ctx.quadraticCurveTo(-r * 0.5, -r * 0.35, r * 0.2, -r * 0.55); ctx.arc(r * 0.58, -r * 0.5, r * 0.42, Math.PI, Math.PI * 0.45); ctx.quadraticCurveTo(r * 0.85, r * 0.75, -r * 0.05, r * 0.8); ctx.quadraticCurveTo(-r * 0.7, r * 0.75, -r * 1.2, r * 0.05); ctx.closePath(); ctx.fill();
        disc(ctx, r * 0.68, -r * 0.58, r * 0.13, '#ffffff'); disc(ctx, r * 0.72, -r * 0.57, r * 0.07, INK);
        ctx.save(); ctx.translate(-r * 0.05, r * 0.2); heart(ctx, r * 0.42, '#ffc2d8', '#ff4f8b', '#c21d5b'); ctx.restore();
    },
    BULL(ctx, r) { heart(ctx, r * 1.12, '#ff9aa2', '#ff4b57', '#b81f35'); ctx.save(); ctx.translate(0, r * 0.02); heartPath(ctx, r * 0.72); ctx.fillStyle = '#ffffff'; ctx.fill(); heartPath(ctx, r * 0.42); ctx.fillStyle = '#ff4b57'; ctx.fill(); ctx.restore(); },
    STAR(ctx, r) { heart(ctx, r * 1.16, '#fff6c9', '#ffd23f', '#f09a00'); ctx.fillStyle = '#7a4a00'; ctx.font = `900 ${Math.round(r * 0.85)}px ${ROUND_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('5', 0, r * 0.02); },
};
const HEART_SPARKS = ['#ff4f8b', '#ffffff', '#ffd23f', '#ff9ec4', '#ff4b57'];
// Cupid's arrow, flying up to where it lands and staying a moment.
function arrow(ctx, x, y, age, unit, width, height) {
    if (age > 0.4) return;
    const p = Math.min(1, age / 0.11), sx = width / 2, sy = height * 1.02, a = Math.atan2(y - sy, x - sx), L = unit * 0.2;
    ctx.save(); ctx.globalAlpha = age < 0.24 ? 1 : 1 - (age - 0.24) / 0.16; ctx.translate(sx + (x - sx) * p, sy + (y - sy) * p); ctx.rotate(a);
    for (const [w, c] of [[0.026, INK], [0.012, '#ffd23f']]) { ctx.strokeStyle = c; ctx.lineWidth = unit * w; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(0, 0); ctx.moveTo(-L * 1.18, -unit * 0.022); ctx.lineTo(-L, 0); ctx.lineTo(-L * 1.18, unit * 0.022); ctx.stroke(); }
    ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#ff4f8b'; heartPath(ctx, unit * 0.024); ctx.fill(); ctx.restore();
}
const PAINTS = { CARNIVAL: TIN, LASER: NEON, HEARTS };
const LASER_SPARKS = [CYAN, PINK, '#ffffff', GOLD, READY];
const stamps = new Map();
function stamp(ctx, kind, r, makeCanvas, look) {
    const size = Math.max(2, Math.round(r)), id = `${look}${kind}|${size}`, PAINT = PAINTS[look] || TIN;
    let picture = stamps.get(id);
    if (!picture && makeCanvas) {
        if (stamps.size > 24) stamps.clear();
        picture = makeCanvas(); picture.width = picture.height = Math.ceil(size * 3);
        const own = picture.getContext('2d'); own.translate(picture.width / 2, picture.height / 2); PAINT[kind](own, size); stamps.set(id, picture);
    }
    if (picture) ctx.drawImage(picture, -picture.width / 2, -picture.height / 2); else PAINT[kind](ctx, size);
}
const pageCanvas = () => (typeof document === 'undefined' ? null : () => document.createElement('canvas'));

// A shelf: candy stripes behind glass, thin, so the room stays in view.
function shelf(ctx, x, y, w, h, stripe = '#ff5964') {
    ctx.save(); roundedBox(ctx, x, y, w, h, h / 2); ctx.fillStyle = 'rgba(255, 255, 255, .92)'; ctx.fill(); ctx.clip();
    ctx.fillStyle = stripe; const step = h * 2.2; for (let i = -1; i * step < w + h; i++) { ctx.beginPath(); const s = x + i * step; ctx.moveTo(s, y + h); ctx.lineTo(s + h, y); ctx.lineTo(s + h + step / 2, y); ctx.lineTo(s + step / 2, y + h); ctx.closePath(); ctx.fill(); }
    ctx.restore();
}
// The laser gallery's shelf: a rail of light.
function rail(ctx, x, y, w, h) {
    roundedBox(ctx, x, y, w, h, h / 2); ctx.fillStyle = 'rgba(20, 8, 46, .72)'; ctx.fill();
    neon(ctx, CYAN, h * 0.16, () => { ctx.beginPath(); ctx.moveTo(x + h, y + h / 2); ctx.lineTo(x + w - h, y + h / 2); });
}
export const BEAM_S = 0.24;
// Two beams from the player's eyes (or one from below, when the eyes are out of view), meeting at
// x, y. They reach it within a few frames and fade: thin, short and never a flash of the screen.
function beams(ctx, eyes, x, y, age, unit, height, width) {
    if (age >= BEAM_S) return;
    const reach = Math.min(1, 0.35 + age / 0.05), fade = age < 0.09 ? 1 : 1 - (age - 0.09) / (BEAM_S - 0.09);
    ctx.save(); ctx.lineCap = 'round';
    for (const from of eyes || [{ x: width / 2, y: height * 1.02 }]) {
        const tx = from.x + (x - from.x) * reach, ty = from.y + (y - from.y) * reach;
        for (const [wide, clear, color] of [[0.05, 0.22, PINK], [0.026, 0.55, PINK], [0.009, 1, '#ffffff']]) { ctx.globalAlpha = clear * fade; ctx.strokeStyle = color; ctx.lineWidth = unit * wide; ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(tx, ty); ctx.stroke(); }
        if (eyes) { ctx.globalAlpha = 0.4 * fade; disc(ctx, from.x, from.y, unit * 0.04, PINK); ctx.globalAlpha = 0.9 * fade; disc(ctx, from.x, from.y, unit * 0.014, '#ffffff'); }
    }
    ctx.restore();
}

// aim: { x, y } where the scope is, or null while the game finds your face.
// eyes: where the player's eyes are on this canvas, [{ x, y }, { x, y }], for the laser.
export function drawSharp(ctx, round, aim, width, height, now, { reducedMotion = false, settling = 0, look = 'CARNIVAL', eyes = null, makeCanvas = pageCanvas() } = {}) {
    const laser = look === 'LASER', hearts = look === HEART_LOOK, plank = laser ? rail : hearts ? (...at) => shelf(...at, '#ff9ec4') : shelf;
    ctx.clearRect(0, 0, width, height);
    const field = sharpField(width, height), unit = field.unit, X = x => field.x + x * field.w, Y = y => y * height;
    const thick = unit * 0.022, stand = unit * 0.082;
    ctx.save();
    plank(ctx, field.x + unit * 0.03, Y(SHELF.top) + stand, field.w - unit * 0.06, thick);
    plank(ctx, field.x + unit * 0.03, Y(SHELF.bottom) + stand, field.w - unit * 0.06, thick);
    const locked = round.onTarget(aim, now);

    for (const t of round.targets) {
        const r = t.r * unit, place = targetAt(t, t.hitAt || now), grown = Math.min(1, (now - t.bornAt) / UP_MS);
        const x = X(place.x), y = Y(place.y);
        ctx.save();
        if (t.hitAt && laser) {
            // Zapped: it swells and is gone.
            const p = Math.min(1, (now - t.hitAt) / 260); ctx.globalAlpha = 1 - p; ctx.translate(x, y); ctx.scale(1 + (reducedMotion ? 0 : p * 0.45), 1 + (reducedMotion ? 0 : p * 0.45)); if (p < 1) stamp(ctx, t.kind, r, makeCanvas, look); ctx.restore(); continue;
        }
        if (t.hitAt) {
            // Knocked back: it spins off behind the shelf.
            const p = (now - t.hitAt) / 700; ctx.globalAlpha = Math.max(0, 1 - p * p); ctx.translate(x, y - Math.sin(Math.min(1, p * 1.6) * Math.PI) * unit * 0.1 + p * p * unit * 0.34);
            ctx.rotate(reducedMotion ? 0 : p * 7); ctx.scale(1 - p * 0.45, 1 - p * 0.45); stamp(ctx, t.kind, r, makeCanvas, look); ctx.restore(); continue;
        }
        const leaving = t.leftAt ? Math.min(1, (now - t.leftAt) / 260) : 0, show = grown * (1 - leaving), pop = reducedMotion ? show : show < 1 && !leaving ? show * (1.25 - 0.25 * show) : show;
        if (t.kind === 'BULL') { // on an arm that swings in from the side
            const from = t.zone === 'LEFT' ? field.x : field.x + field.w, out = (1 - show) * unit * 0.25 * (t.zone === 'LEFT' ? -1 : 1);
            ctx.strokeStyle = laser ? CYAN : '#ffffff'; ctx.lineWidth = unit * (laser ? 0.012 : 0.022); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(from, y); ctx.lineTo(x + out, y); ctx.stroke();
            ctx.translate(x + out, y);
        } else { ctx.translate(x, y + (1 - pop) * r * 1.2); ctx.scale(1, Math.max(0.02, pop)); }
        ctx.globalAlpha = show;
        // The ring round a target is the time it stays.
        const life = Math.max(0, 1 - (now - t.bornAt) / (t.stay * 1000));
        if (!leaving && life < 0.45) { ctx.strokeStyle = life < 0.2 ? '#ff5964' : '#ffd23f'; ctx.lineWidth = unit * 0.01; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, r * 1.38, -Math.PI / 2, -Math.PI / 2 + TAU * life / 0.45); ctx.stroke(); }
        if (t.kind === 'DUCK') { const t0 = (now - t.bornAt) / 1000, ahead = targetAt(t, now + 30).x >= place.x; if (!ahead) ctx.scale(-1, 1); ctx.rotate(reducedMotion ? 0 : Math.sin(t0 * 5) * 0.06); }
        stamp(ctx, t.kind, r, makeCanvas, look);
        ctx.restore();
    }

    for (const e of round.effects) {
        const age = (now - e.at) / 1000, x = X(e.x), y = Y(e.y);
        ctx.save();
        // The cork's streak, from the bottom of the screen to where it landed.
        if (laser) beams(ctx, eyes, x, y, age, unit, height, width);
        else if (hearts) arrow(ctx, x, y, age, unit, width, height);
        else if (age < 0.13) { const p = age / 0.13, sx = width / 2, sy = height * 1.02; ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = unit * 0.02 * (1 - p); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(sx + (x - sx) * Math.min(1, p + 0.2), sy + (y - sy) * Math.min(1, p + 0.2)); ctx.lineTo(x, y); ctx.stroke(); }
        const p = Math.min(1, age / 0.5), out = 1 - (1 - p) ** 3;
        if (e.kind === 'PUFF') { ctx.globalAlpha = (1 - p) * 0.8; ctx.strokeStyle = '#fff'; ctx.lineWidth = unit * 0.008; ctx.beginPath(); ctx.arc(x, y, unit * (0.02 + out * 0.06), 0, TAU); ctx.stroke(); ctx.restore(); continue; }
        ctx.globalAlpha = 1 - p; ctx.strokeStyle = e.centre ? '#ffd23f' : '#fff'; ctx.lineWidth = unit * 0.018 * (1 - p); ctx.beginPath(); ctx.arc(x, y, unit * (0.07 + out * 0.13), 0, TAU); ctx.stroke();
        const colors = laser ? LASER_SPARKS : hearts ? HEART_SPARKS : ['#ff5964', '#ffd23f', '#ffffff', '#5df2a8', '#4aa8ff'];
        for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + e.at, d = unit * (0.05 + out * (0.13 + (i % 4) * 0.035)); ctx.save(); ctx.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + age * age * unit * 0.5); ctx.rotate(a + age * 9); ctx.fillStyle = colors[i % 5]; ctx.fillRect(-unit * 0.012, -unit * 0.007, unit * 0.024, unit * 0.014); ctx.restore(); }
        ctx.restore();
    }

    if (aim) drawScope(ctx, X(aim.x), Y(aim.y), unit, now, { locked: !!locked, idle: laser ? CYAN : '#ffffff', shot: round.effects.length ? now - round.effects[round.effects.length - 1].at : Infinity, reducedMotion, settling });
    // The points go on top of everything, clear of the scope.
    for (const e of round.effects) {
        if (e.kind !== 'HIT') continue;
        const x = X(e.x), y = Y(e.y), q = Math.min(1, (now - e.at) / 900), grow = q < 0.16 ? 0.6 + q * 3.4 : 1.14 - Math.min(0.14, q - 0.16), room = e.centre ? 0.27 : 0.12;
        ctx.save(); ctx.globalAlpha = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
        ctx.translate(Math.min(width - unit * room, Math.max(unit * room, x)), e.y < 0.35 ? y + unit * (0.21 - q * 0.05) : y - unit * (0.19 + q * 0.05)); ctx.scale(grow, grow);
        bigText(ctx, e.centre ? `Bullseye! +${e.points}` : `+${e.points}`, Math.round(unit * (e.centre ? 0.066 : 0.095)), e.centre ? '#ffd23f' : '#ffffff'); ctx.restore();
    }
    if (aim && settling > 0) smallText(ctx, 'Look straight at the circle', width / 2, Y(aim.y) - unit * 0.27, unit * 0.055, width * 0.9);
    ctx.restore();
}

// The scope: a clear lens with four ticks and a dot. Green means a blink will hit.
export function drawScope(ctx, x, y, unit, now, { locked = false, idle = '#ffffff', shot = Infinity, reducedMotion = false, settling = 0 } = {}) {
    const kick = reducedMotion || shot > 220 ? 0 : 1 - shot / 220, R = unit * (locked ? 0.118 : 0.13) * (1 + kick * 0.3), color = locked ? READY : idle;
    ctx.save(); ctx.translate(x, y - kick * unit * 0.03);
    ctx.fillStyle = locked ? 'rgba(93, 242, 168, .14)' : 'rgba(255, 255, 255, .06)'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    for (const [w, c] of [[unit * 0.03, 'rgba(24, 12, 48, .6)'], [unit * 0.014, color]]) {
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, c0 = Math.cos(a), s0 = Math.sin(a); ctx.beginPath(); ctx.moveTo(c0 * R * 0.62, s0 * R * 0.62); ctx.lineTo(c0 * R * 1.22, s0 * R * 1.22); ctx.stroke(); }
    }
    disc(ctx, 0, 0, unit * 0.014, 'rgba(24, 12, 48, .6)'); disc(ctx, 0, 0, unit * 0.009, color);
    ctx.strokeStyle = 'rgba(255, 255, 255, .7)'; ctx.lineWidth = unit * 0.009; ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 1.1, Math.PI * 1.36); ctx.stroke();
    if (settling > 0) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = unit * 0.02; ctx.beginPath(); ctx.arc(0, 0, R * 1.42, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, settling)); ctx.stroke(); }
    ctx.restore();
}
