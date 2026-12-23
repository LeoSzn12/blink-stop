// Balloon Pop: balloons float up past a ring; a blink pops the one inside it.
// Pure game logic (no DOM, no camera) so it can be tested on its own.
// Positions are fractions of the play area: x 0..1 left to right, y 0 top .. 1 bottom.

export const BALLOON_MISSES = 3;
// A tall zone so a blink anywhere near a balloon pops it. It sits below the score in the
// top corner, so a balloon in the zone is never hidden under it.
export const POP_ZONE = { top: 0.3, bottom: 0.74 };
const ZONE_MIDDLE = (POP_ZONE.top + POP_ZONE.bottom) / 2;
// Every 50 pops the game steps up: the zone shrinks around its middle and balloons rise a
// little faster. The smallest zone still gives a blink about 0.4 s, so it stays playable.
export const STEP_POPS = 50;
export const MIN_ZONE = 0.25;
const ZONE_SHRINK = 0.05;
export function balloonStep(score) { return Math.floor(Math.max(0, score | 0) / STEP_POPS); }
export function zoneFor(score) {
    const half = Math.max(MIN_ZONE, (POP_ZONE.bottom - POP_ZONE.top) - balloonStep(score) * ZONE_SHRINK) / 2;
    return { top: ZONE_MIDDLE - half, bottom: ZONE_MIDDLE + half };
}
const POP_ANIMATION_MS = 450;
const BLINK_COOLDOWN_MS = 250;

const PALETTES = {
    CLASSIC: ['#ff5964', '#ffb520', '#2f9bff', '#1fc48d'],
    THANKSGIVING: ['#e8742a', '#c0392b', '#f4b63f', '#8d5524'],
    CHRISTMAS: ['#e03a3e', '#1f9d55', '#f2b63c', '#eef3f8'],
    NEWYEAR: ['#ffc94d', '#5aa2ff', '#f3f5fb', '#a97bff'],
    PARTY: ['#ff4fa3', '#3d8bff', '#ffc22e', '#9b5de5'],
};
// The phone's own rounded font where it has one (iPhone, iPad, Mac), else its normal one.
export const ROUND_FONT = 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
const INK = '#2b1155', READY = '#5df2a8';

export function balloonColors(skinId) {
    return PALETTES[skinId] || PALETTES.CLASSIC;
}

// Rising speed (play heights per second) and gap between balloons both ramp with the score.
// The first five pops stay at the easy starting pace so everyone (kids, grandparents) gets
// going; then it climbs, and by about 20 pops a balloon crosses the zone in under a second.
export const MAX_SPEED = 0.55;
export const MIN_GAP_MS = 600;
export const EASY_POPS = 5;
// Each 50-pop step adds a little speed and trims the gap, up to these limits.
export const TOP_SPEED = 0.63;
export const TOP_GAP_MS = 450;
// A streak this long earns a lost life back, so a long run stays winnable. Later steps
// ask for a longer streak, so a long run does eventually end.
export const LIFE_BACK_STREAK = 15;
export function lifeBackStreak(score) { return Math.min(LIFE_BACK_STREAK + balloonStep(score) * 5, 30); }
export function difficulty(score) {
    const s = Math.max(0, (score | 0) - EASY_POPS);
    const step = balloonStep(score);
    return { speed: Math.min(0.17 + s * 0.022, MAX_SPEED) + Math.min(step * 0.02, TOP_SPEED - MAX_SPEED),
        gapMs: Math.max(Math.max(1500 - s * 60, MIN_GAP_MS) - step * 40, TOP_GAP_MS) };
}
// Special balloons, once the player has got going: a fast golden one worth bonus points,
// and a holiday one (a turkey, an ornament, or a heart) that gives a life back. Missing a
// special costs nothing. They only come from the top of the random range, so a test that
// fixes random() at an ordinary value never sees one.
export const SPECIAL_FROM = 10;
export const GOLD_POINTS = 5;
export const LIFE_POINTS = 2;
const GOLD_CHANCE = 0.07, LIFE_CHANCE = 0.05;
// Level shown to the player: goes up every five pops.
export function balloonLevel(score) { return 1 + Math.floor(Math.max(0, score | 0) / 5); }

export function createBalloonRound({ random = Math.random, firstBalloonMs = 600 } = {}) {
    let balloons = [], score = 0, misses = 0, over = false, streak = 0, zone = zoneFor(0);
    let started = null, last = null, nextSpawn = null, lastBlink = -Infinity, nextId = 1;
    // Everyone blinks without meaning to: one stray blink per balloon is free.
    let freeStray = true;

    const live = () => balloons.filter(b => !b.poppedAt && !b.escaped);
    const inZone = b => b.y >= zone.top && b.y <= zone.bottom;

    function miss(now, kind) {
        misses++;
        streak = 0;
        if (misses >= BALLOON_MISSES) over = true;
        return { hit: false, kind, misses, over, now };
    }

    let lastX = null;
    function spawn(now) {
        // Every balloon draws the same four random numbers whatever has happened so far, so a
        // seeded run (the Daily) is the same for everyone however well they are doing.
        const place = random(), roll = random(), shade = random(), sway = random();
        // Keep new balloons away from the previous one so a pop is never ambiguous.
        let x = 0.18 + place * 0.64;
        if (lastX !== null && Math.abs(lastX - x) < 0.2) x = x > 0.5 ? x - 0.25 : x + 0.25;
        lastX = x;
        const { speed } = difficulty(score);
        freeStray = true;
        // At most one special in the air at a time.
        let kind = 'NORMAL';
        if (score >= SPECIAL_FROM && !live().some(b => b.kind !== 'NORMAL')) {
            if (roll > 1 - GOLD_CHANCE) kind = 'GOLD';
            else if (roll > 1 - GOLD_CHANCE - LIFE_CHANCE) kind = 'LIFE';
        }
        balloons.push({ id: nextId++, x, y: 1.12, speed: kind === 'GOLD' ? speed * 1.45 : speed, kind,
            color: Math.floor(shade * 4), wobble: sway * Math.PI * 2, bornAt: now });
    }

    return {
        get score() { return score; },
        get misses() { return misses; },
        get streak() { return streak; },
        get over() { return over; },
        get balloons() { return balloons; },
        get zone() { return zone; },
        get step() { return balloonStep(score); },
        livesLeft: () => Math.max(0, BALLOON_MISSES - misses),
        update(now) {
            if (started === null) { started = now; last = now; nextSpawn = now + firstBalloonMs; }
            const dt = Math.max(0, Math.min(now - last, 100)) / 1000;
            last = now;
            const events = [];
            if (over) return events;
            for (const b of live()) {
                b.y -= b.speed * dt;
                if (b.y < -0.12) {
                    b.escaped = true;
                    if (b.kind !== 'NORMAL') continue; // a missed special costs nothing
                    events.push(miss(now, 'ESCAPED'));
                    if (over) break;
                }
            }
            balloons = balloons.filter(b => !b.escaped && !(b.poppedAt && now - b.poppedAt > POP_ANIMATION_MS));
            // At most two balloons in the air, so there is always one clear target.
            if (!over && now >= nextSpawn && live().length < 2) {
                spawn(now);
                nextSpawn = now + difficulty(score).gapMs;
            }
            return events;
        },
        blink(now) {
            if (over || now - lastBlink < BLINK_COOLDOWN_MS) return null;
            lastBlink = now;
            const target = live().filter(inZone).sort((a, b) => Math.abs(a.y - ZONE_MIDDLE) - Math.abs(b.y - ZONE_MIDDLE))[0];
            if (!target) {
                if (freeStray) { freeStray = false; return { hit: false, kind: 'FREE', misses, over, now }; }
                return miss(now, 'EMPTY');
            }
            target.poppedAt = now;
            const before = score;
            const points = target.kind === 'GOLD' ? GOLD_POINTS : target.kind === 'LIFE' ? LIFE_POINTS : 1;
            target.points = points;
            score += points;
            streak++;
            let lifeBack = false;
            if (target.kind === 'LIFE' && misses > 0) { misses--; lifeBack = true; }
            else if (streak % lifeBackStreak(before) === 0 && misses > 0) { misses--; lifeBack = true; }
            const harder = balloonStep(score) > balloonStep(before);
            zone = zoneFor(score);
            return { hit: true, balloon: target, kind: target.kind, points, score, streak, lifeBack, harder, step: balloonStep(score),
                levelUp: balloonLevel(score) > balloonLevel(before) };
        },
        elapsed: now => (started === null ? 0 : Math.max(0, (now - started) / 1000)),
    };
}

// A lighter or darker shade of a #rrggbb colour: amount 1 is white, -1 is black.
export function shade(hex, amount) {
    const n = Number.parseInt(hex.slice(1), 16), to = amount > 0 ? 255 : 0, k = Math.abs(amount);
    return `rgb(${[16, 8, 0].map(s => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * k)).join(', ')})`;
}
function roundedBox(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}
// A shiny balloon centred on 0,0: lit from the top left, with a rim of light underneath.
function paintBalloon(ctx, r, color) {
    const w = r * 0.88, h = r * 1.06;
    ctx.fillStyle = shade(color, -0.28);
    ctx.beginPath();
    ctx.moveTo(-r * 0.17, h * 1.16); ctx.quadraticCurveTo(0, h * 0.86, r * 0.17, h * 1.16);
    ctx.quadraticCurveTo(0, h * 1.09, -r * 0.17, h * 1.16);
    ctx.closePath(); ctx.fill();
    const body = ctx.createRadialGradient(-w * 0.35, -h * 0.42, r * 0.05, 0, 0, h * 1.12);
    if (body?.addColorStop) {
        body.addColorStop(0, shade(color, 0.55)); body.addColorStop(0.35, shade(color, 0.12));
        body.addColorStop(0.72, color); body.addColorStop(1, shade(color, -0.3));
    }
    ctx.fillStyle = body?.addColorStop ? body : color;
    ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.86, h * 0.88, 0, Math.PI * 0.12, Math.PI * 0.42); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath(); ctx.ellipse(-w * 0.42, -h * 0.46, r * 0.13, r * 0.24, 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-w * 0.56, -h * 0.1, r * 0.055, 0, Math.PI * 2); ctx.fill();
}
// Each colour is painted once and then stamped, so shine costs nothing per frame.
const stamps = new Map();
function stampBalloon(ctx, r, color, x, y) {
    const size = Math.round(r), key = `${color}|${size}`;
    let stamp = stamps.get(key);
    if (!stamp && typeof document !== 'undefined') {
        if (stamps.size > 24) stamps.clear();
        stamp = document.createElement('canvas');
        stamp.width = Math.ceil(size * 2.2); stamp.height = Math.ceil(size * 2.8);
        const own = stamp.getContext('2d');
        if (own) { own.translate(stamp.width / 2, size * 1.2); paintBalloon(own, size, color); stamps.set(key, stamp); } else stamp = null;
    }
    if (stamp) ctx.drawImage(stamp, x - stamp.width / 2, y - size * 1.2);
    else { ctx.save(); ctx.translate(x, y); paintBalloon(ctx, r, color); ctx.restore(); }
}

// The pop zone: a clear pane with bright corners. It turns green, and the balloon gets a ring,
// the moment a blink would pop it.
function drawZone(ctx, top, bottom, width, unit, ready, now) {
    const inset = unit * 0.035, w = width - inset * 2, h = bottom - top, r = unit * 0.07;
    ctx.fillStyle = ready ? 'rgba(93, 242, 168, 0.1)' : 'rgba(255, 255, 255, 0.07)';
    roundedBox(ctx, inset, top, w, h, r); ctx.fill();
    ctx.lineWidth = Math.max(1, unit * 0.004);
    ctx.strokeStyle = ready ? 'rgba(93, 242, 168, 0.75)' : 'rgba(255, 255, 255, 0.45)';
    ctx.stroke();
    // Corners
    ctx.lineWidth = unit * 0.014;
    ctx.lineCap = 'round';
    ctx.strokeStyle = ready ? READY : '#ffffff';
    const arm = unit * (ready ? 0.09 + Math.sin(now / 90) * 0.008 : 0.075);
    for (const [cx, cy, dx, dy] of [[inset, top, 1, 1], [inset + w, top, -1, 1], [inset, bottom, 1, -1], [inset + w, bottom, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * (r + arm * 0.35)); ctx.lineTo(cx, cy + dy * r);
        ctx.quadraticCurveTo(cx, cy, cx + dx * r, cy);
        ctx.lineTo(cx + dx * (r + arm * 0.35), cy);
        ctx.stroke();
    }
    // The label sits on the top edge like a tab: balloons come in from below and would cover it there.
    const text = ready ? 'Blink!' : 'Pop zone', size = Math.round(unit * (ready ? 0.052 : 0.04));
    ctx.font = `800 ${size}px ${ROUND_FONT}`;
    const tw = (ctx.measureText?.(text)?.width || text.length * size * 0.55) + size * 1.5, th = size * 1.75;
    ctx.fillStyle = ready ? READY : 'rgba(24, 12, 48, 0.72)';
    roundedBox(ctx, width / 2 - tw / 2, top - th / 2, tw, th, th / 2); ctx.fill();
    ctx.fillStyle = ready ? '#0b3a26' : '#ffffff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, top + size * 0.04);
}

// Draws the zone, the balloons and pop bursts on an unmirrored overlay canvas.
export function drawBalloons(ctx, round, skinId, width, height, now) {
    const colors = balloonColors(skinId);
    ctx.clearRect(0, 0, width, height);
    const unit = Math.min(width, height);
    const r = unit * 0.088;
    const zone = round.zone || POP_ZONE;
    const inZone = b => !b.poppedAt && b.y >= zone.top && b.y <= zone.bottom;
    ctx.save();
    drawZone(ctx, zone.top * height, zone.bottom * height, width, unit, round.balloons.some(inZone), now);
    ctx.restore();

    for (const b of round.balloons) {
        const drift = Math.sin(now / 600 + b.wobble);
        const x = (b.x + drift * 0.015) * width, y = b.y * height;
        const color = b.kind === 'GOLD' ? '#ffc21a' : b.kind === 'LIFE' ? SPECIAL_COLORS[skinId] || SPECIAL_COLORS.CLASSIC : colors[b.color % colors.length];
        ctx.save();
        if (b.poppedAt) {
            const t = Math.min(1, (now - b.poppedAt) / 450), out = 1 - (1 - t) ** 3;
            // A ring of air, scraps of balloon tumbling out and down, and the points.
            ctx.globalAlpha = (1 - t) * 0.9;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = Math.max(1, unit * 0.016 * (1 - t));
            ctx.beginPath(); ctx.arc(x, y, r * (0.8 + out * 1.5), 0, Math.PI * 2); ctx.stroke();
            for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2 + b.wobble, dist = r * (0.5 + out * (1.7 + (i % 3) * 0.55));
                ctx.save();
                ctx.translate(x + Math.cos(a) * dist, y + Math.sin(a) * dist + t * t * r * 1.8);
                ctx.rotate(a + t * 7);
                ctx.globalAlpha = 1 - t * t;
                ctx.fillStyle = i % 4 === 0 ? '#ffffff' : i % 2 ? color : shade(color, 0.35);
                const size = r * (0.2 - (i % 3) * 0.04) * (1 - t * 0.4);
                roundedBox(ctx, -size, -size * 0.55, size * 2, size * 1.1, size * 0.5); ctx.fill();
                ctx.restore();
            }
            const pop = t < 0.25 ? 0.6 + t * 2.4 : 1.2 - (t - 0.25) * 0.25;
            ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
            ctx.translate(x, y - r * out * 1.1);
            ctx.scale(pop, pop);
            bigText(ctx, b.kind === 'LIFE' ? '+❤' : `+${b.points || 1}`, Math.round(unit * 0.1), '#ffffff');
        } else if (b.kind === 'LIFE') {
            if (inZone(b)) targetRing(ctx, x, y, r, unit, now);
            drawLifeBalloon(ctx, skinId, x, y, r, now);
        } else {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.lineWidth = Math.max(1, unit * 0.0045);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(x, y + r * 1.2);
            ctx.bezierCurveTo(x - r * (0.35 + drift * 0.15), y + r * 1.6, x + r * 0.35, y + r * 1.95, x - drift * r * 0.2, y + r * 2.5);
            ctx.stroke();
            if (inZone(b)) targetRing(ctx, x, y, r, unit, now);
            stampBalloon(ctx, r, color, x, y);
            if (b.kind === 'GOLD') {
                // A glint that sweeps round and a "×5" so it reads as worth chasing.
                const a = now / 220;
                ctx.fillStyle = '#ffffff';
                drawSparkle(ctx, x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.35, r * 0.28);
                ctx.fillStyle = '#5a3400';
                ctx.font = `900 ${Math.round(r * 0.7)}px ${ROUND_FONT}`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(`×${GOLD_POINTS}`, x, y + r * 0.1);
            }
        }
        ctx.restore();
    }
}
function targetRing(ctx, x, y, r, unit, now) {
    ctx.save();
    ctx.strokeStyle = READY;
    ctx.lineWidth = unit * 0.012;
    ctx.beginPath(); ctx.arc(x, y, r * (1.42 + Math.sin(now / 90) * 0.06), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
}
// Rounded white letters with a soft plum edge: readable over any face or room.
export function bigText(ctx, text, size, fill, maxWidth) {
    ctx.font = `900 ${size}px ${ROUND_FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = INK;
    if (maxWidth) { ctx.strokeText(text, 0, 0, maxWidth); ctx.fillStyle = fill; ctx.fillText(text, 0, 0, maxWidth); }
    else { ctx.strokeText(text, 0, 0); ctx.fillStyle = fill; ctx.fillText(text, 0, 0); }
}

const SPECIAL_COLORS = { THANKSGIVING: '#a0522d', CHRISTMAS: '#d62828', CLASSIC: '#ff4f7b', NEWYEAR: '#ff4f7b', PARTY: '#ff4f7b' };

function drawSparkle(ctx, x, y, size) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, d = i % 2 ? size * 0.3 : size;
        ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.closePath(); ctx.fill();
}

// The extra-life balloon, drawn in code: a turkey at Thanksgiving, an ornament at Christmas,
// otherwise a heart. It gently pulses so it stands out from the normal balloons.
function drawLifeBalloon(ctx, skinId, x, y, r, now) {
    const pulse = 1 + Math.sin(now / 160) * 0.05;
    ctx.translate(x, y);
    ctx.scale(pulse, pulse);
    if (skinId === 'THANKSGIVING') {
        ['#7a2e0e', '#d9822b', '#f2c14e', '#b5451b', '#e2572b', '#f2c14e', '#d9822b'].forEach((c, i, all) => {
            const a = -Math.PI * 0.95 + (i + 0.5) * (Math.PI * 0.9 / all.length);
            ctx.save(); ctx.rotate(a + Math.PI / 2); ctx.translate(0, -r * 0.75);
            ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.28, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        });
        ctx.fillStyle = '#8b5a2b'; ctx.beginPath(); ctx.ellipse(0, r * 0.15, r * 0.62, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#a0522d'; ctx.beginPath(); ctx.arc(0, -r * 0.45, r * 0.32, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.moveTo(-r * 0.08, -r * 0.42); ctx.lineTo(r * 0.08, -r * 0.42); ctx.lineTo(0, -r * 0.28); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#d62828'; ctx.beginPath(); ctx.ellipse(r * 0.1, -r * 0.3, r * 0.06, r * 0.12, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111'; for (const dx of [-0.1, 0.1]) { ctx.beginPath(); ctx.arc(dx * r, -r * 0.52, r * 0.05, 0, Math.PI * 2); ctx.fill(); }
    } else if (skinId === 'CHRISTMAS') {
        ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = Math.max(2, r * 0.06);
        ctx.beginPath(); ctx.arc(0, -r * 1.22, r * 0.14, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = '#f2c94c'; ctx.fillRect(-r * 0.22, -r * 1.12, r * 0.44, r * 0.22);
        ctx.fillStyle = '#d62828'; ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2a9d4b'; ctx.fillRect(-r * 0.95, -r * 0.14, r * 1.9, r * 0.28);
        ctx.fillStyle = '#f8f9fa'; for (const dx of [-0.55, 0, 0.55]) { ctx.beginPath(); ctx.arc(dx * r, 0, r * 0.08, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.16, r * 0.26, -0.5, 0, Math.PI * 2); ctx.fill();
    } else {
        ctx.fillStyle = SPECIAL_COLORS[skinId] || SPECIAL_COLORS.CLASSIC;
        ctx.beginPath();
        ctx.moveTo(0, r * 0.95);
        ctx.bezierCurveTo(-r * 1.4, r * 0.05, -r * 0.75, -r * 1.15, 0, -r * 0.45);
        ctx.bezierCurveTo(r * 0.75, -r * 1.15, r * 1.4, r * 0.05, 0, r * 0.95);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-r * 0.4, -r * 0.4, r * 0.14, r * 0.22, -0.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.translate(0, r * 1.45);
    bigText(ctx, '+1 life', Math.round(r * 0.46), '#ffffff');
}
