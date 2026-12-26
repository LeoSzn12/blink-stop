// Blink Rush: a run of tiny games, a few seconds each, all played with a blink. Shoot past the
// keeper, sink the free throw, catch the toast, hold a stare. Three lives, and every level is
// faster and harder than the one before.
// Pure game logic plus canvas drawing (no DOM, no camera), so it can be tested on its own.
import { seededRandom } from './daily.mjs';
import { INK, READY, GOOD, BAD, SUN, CORAL, SMOKE_DEEP, bigText, smallText, tab, paintBalloon, roundedBox, shade, disc, block, line, shine, drawBuddy, stripBox, glassPath, glassStrip, glassRim } from './look.mjs';

export const RUSH_LIVES = 3;
export const RUSH_GAMES = {
    POP: { icon: '🎈', prompt: 'Pop it!', hint: 'Blink in the zone' },
    KICK: { icon: '⚽', prompt: 'Score!', hint: 'Blink when the corner is open' },
    HOOP: { icon: '🏀', prompt: 'Sink it!', hint: 'Blink when the bar is green' },
    PUTT: { icon: '⛳', prompt: 'Putt it!', hint: 'Blink when you point at the hole' },
    TOAST: { icon: '🍞', prompt: 'Golden toast!', hint: 'Blink before it burns' },
    GREEN: { icon: '🚦', prompt: 'Wait for green!', hint: 'Then blink fast' },
    TWICE: { icon: '👀', prompt: 'Blink twice!', hint: 'Quick quick' },
    STARE: { icon: '👁️', prompt: "Don't blink!", hint: 'Hold it…' },
};
const KINDS = Object.keys(RUSH_GAMES);
export const GAMES_PER_LEVEL = 4;
export const TOP_SPEED = 2.6;
export const LIFE_BACK_EVERY = 10; // wins in a row that give a life back...
export const LIFE_BACK_LEVELS = 8;  // ...on the first eight levels; after that you live on what you have
const SHOW_MS = 1150, SHOW_MIN_MS = 600, RESULT_MS = 750, RESULT_MIN_MS = 520;
const SETTLE_MS = 350;   // a blink left over from reading the prompt never counts
const LAG_MS = 130;      // the camera sees a blink a moment after you do it: judge that moment too
const LEAD_MS = 70;      // and a hair early is a good blink, not a miss
const COOLDOWN_MS = 180;

// Quick steps up to double speed, then smaller ones: it never stops getting faster on the way to
// the top (level 14 on screen). The hoop and the putt hold back a little, because nobody could blink
// in time otherwise: every game leaves a third of a second to blink in through level 9, and never
// less than a quarter.
export function rushSpeed(level) { const l = Math.max(0, level); return Math.min(TOP_SPEED, 1 + Math.min(l, 5) * 0.2 + Math.max(0, l - 5) * 0.075); }

// Game number n of a run: the same for everyone with the same seed, whatever their score.
// Each set of eight holds every game once, and no game comes twice in a row.
export function rushGame(seed, n) {
    const bag = set => {
        const random = seededRandom((seed ^ Math.imul(set + 1, 0x9E3779B1)) >>> 0);
        const list = [...KINDS];
        for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
        // The first game teaches the idea: pop a balloon.
        if (set === 0) { list.splice(list.indexOf('POP'), 1); list.unshift('POP'); }
        return list;
    };
    const set = Math.floor(n / KINDS.length);
    const list = bag(set);
    if (set > 0) { const before = bag(set - 1); if (before[KINDS.length - 1] === list[0]) [list[0], list[1]] = [list[1], list[0]]; }
    const random = seededRandom((seed + Math.imul(n + 1, 0x85EBCA6B)) >>> 0);
    const level = Math.floor(n / GAMES_PER_LEVEL), speed = rushSpeed(level);
    return makeGame(list[n % KINDS.length], random(), random(), level, speed);
}

const triangle = x => { const p = ((x % 2) + 2) % 2; return p < 1 ? p : 2 - p; }; // 0..1..0

// Every game: ms (time limit), at(t) (where things are, t in seconds), good(t) (would a blink win
// now?), and onEarly ('MISS' the shot is taken, or 'FREE' one early blink is forgiven).
export function makeGame(kind, a, b, level, speed) {
    const g = { kind, level, speed, a, b, count: 1, onEarly: 'MISS', ...RUSH_GAMES[kind] };
    const late = Math.min(0.5, Math.max(0, level - 8) * 0.1); // the last squeeze, from level 10
    if (kind === 'POP') {
        const rise = 0.3 * speed; // field heights per second
        const trim = Math.min(0.05, level * 0.008); // the zone narrows
        g.zone = { top: 0.28 + trim, bottom: 0.62 - trim };
        g.x = 0.25 + a * 0.5;
        g.at = t => 1.08 - rise * t;
        g.good = t => { const y = g.at(t); return y <= g.zone.bottom && y >= g.zone.top; };
        g.ms = (1.08 - g.zone.top) / rise * 1000 + LAG_MS;
        g.onEarly = 'FREE';
    } else if (kind === 'KICK') {
        g.side = a < 0.5 ? -1 : 1; // the corner the ball will go to
        const w = 1.9 * speed;
        g.at = t => g.side * Math.cos(w * t); // the keeper starts right in the way
        const gap = Math.max(-0.2, 0.15 - level * 0.04); // the keeper has to be further away
        g.good = t => g.at(t) * g.side < gap;
        g.ms = 4600 / Math.sqrt(speed);
    } else if (kind === 'HOOP') {
        g.center = 0.55 + a * 0.3; g.half = Math.max(0.13, 0.16 - level * 0.006);
        const pace = 0.62 * Math.min(2 + late, speed);
        g.at = t => triangle(t * pace);
        g.good = t => Math.abs(g.at(t) - g.center) <= g.half;
        g.ms = 4900 / Math.sqrt(speed);
    } else if (kind === 'PUTT') {
        g.hole = (a < 0.5 ? -1 : 1) * (0.15 + b * 0.4); g.half = 0.2; // radians from straight ahead
        const swing = 1.45 * Math.min(1.7 + late, speed);
        g.at = t => -Math.sign(g.hole) * 0.85 * Math.cos(swing * t);
        g.good = t => Math.abs(g.at(t) - g.hole) <= g.half;
        g.ms = 4900 / Math.sqrt(speed);
    } else if (kind === 'TOAST') {
        const burn = 3.4 / speed * (0.85 + a * 0.4); // seconds until it burns
        g.golden = Math.min(0.74, 0.66 + level * 0.012); // golden for a shorter while
        g.at = t => t / burn;
        g.good = t => g.at(t) >= g.golden && g.at(t) <= 1;
        g.ms = burn * 1000 + LAG_MS;
        g.onEarly = 'FREE';
    } else if (kind === 'GREEN') {
        g.greenAt = (1.1 + a * 1.5) / Math.sqrt(speed); g.window = 1.25 / Math.sqrt(speed);
        // From level 3 the amber light comes on first, and it is not green.
        g.amberAt = level < 2 ? Infinity : g.greenAt - (0.3 + b * 0.5) / Math.sqrt(speed);
        g.amber = t => t >= g.amberAt && t < g.greenAt;
        g.at = t => (t >= g.greenAt ? 1 : 0);
        g.good = t => t >= g.greenAt;
        g.ms = (g.greenAt + g.window) * 1000;
    } else if (kind === 'TWICE') {
        g.count = level < 1 ? 2 : level < 3 ? 3 : level < 7 ? 4 : 5;
        g.prompt = `Blink ${g.count} times!`;
        if (g.count === 2) g.prompt = 'Blink twice!';
        g.at = () => 0; g.good = () => true;
        g.ms = (g.count * 850 + 900) / Math.sqrt(speed);
    } else {
        g.at = t => t; g.good = () => false;
        g.ms = Math.min(3500, 2600 + level * 180); // a little longer, never so long that the run stands still
    }
    return g;
}

export function createRushRound({ seed = 1 } = {}) {
    let n = 0, game = rushGame(seed, 0), phase = 'SHOW', phaseAt = null, started = null;
    let score = 0, misses = 0, streak = 0, over = false, freeLeft = 1, blinks = 0, lastBlink = -Infinity, result = null;
    const log = []; // { icon, won } for every game played, for the results and the share line

    const showMs = () => Math.max(SHOW_MIN_MS, SHOW_MS / game.speed), resultMs = () => Math.max(RESULT_MIN_MS, RESULT_MS / game.speed);
    function finish(won, why, now) {
        log.push({ icon: game.icon, kind: game.kind, won });
        let lifeBack = false;
        if (won) {
            score++; streak++;
            if (streak % LIFE_BACK_EVERY === 0 && misses > 0 && game.level < LIFE_BACK_LEVELS) { misses--; lifeBack = true; }
        } else {
            misses++; streak = 0;
            if (misses >= RUSH_LIVES) over = true;
        }
        result = { won, why, t: (now - phaseAt) / 1000 };
        phase = 'RESULT'; phaseAt = now;
        return { kind: won ? 'WIN' : 'LOSE', why, score, streak, lifeBack, over, game };
    }

    return {
        get score() { return score; }, get streak() { return streak; }, get over() { return over; },
        get phase() { return phase; }, get game() { return game; }, get number() { return n; }, get level() { return game.level + 1; }, // as players count: from 1
        get result() { return result; }, get blinks() { return blinks; }, get log() { return log; }, get seed() { return seed; },
        livesLeft: () => Math.max(0, RUSH_LIVES - misses),
        phaseTime: now => (phaseAt === null ? 0 : Math.max(0, now - phaseAt)),
        timeLeft: now => (phase === 'PLAY' ? Math.max(0, 1 - (now - phaseAt) / game.ms) : 1),
        elapsed: now => (started === null ? 0 : Math.max(0, (now - started) / 1000)),
        update(now) {
            if (phaseAt === null) { phaseAt = now; started = now; return { kind: 'NEXT', game, faster: false }; }
            if (over) return null;
            if (phase === 'SHOW' && now - phaseAt >= showMs()) { phase = 'PLAY'; phaseAt = now; blinks = 0; freeLeft = 1; return { kind: 'PLAY', game }; }
            if (phase === 'PLAY' && now - phaseAt >= game.ms) return finish(game.kind === 'STARE', 'TIME', now);
            if (phase === 'RESULT' && now - phaseAt >= resultMs()) {
                n++; game = rushGame(seed, n); phase = 'SHOW'; phaseAt = now; result = null;
                return { kind: 'NEXT', game, faster: n % GAMES_PER_LEVEL === 0, level: game.level + 1 };
            }
            return null;
        },
        blink(now) {
            if (over || phase !== 'PLAY' || now - lastBlink < COOLDOWN_MS || now - phaseAt < SETTLE_MS) return null;
            lastBlink = now;
            const t = (now - phaseAt) / 1000;
            if (game.kind === 'STARE') return finish(false, 'BLINKED', now);
            if (game.kind === 'TWICE') {
                blinks++;
                return blinks >= game.count ? finish(true, 'HIT', now) : { kind: 'COUNT', blinks, game };
            }
            // GREEN is judged as it is: a blink that began before the light is a false start.
            const near = game.kind !== 'GREEN' && (game.good(Math.max(0, t - LAG_MS / 1000)) || game.good(t + LEAD_MS / 1000));
            if (game.good(t) || near) return finish(true, 'HIT', now);
            if (game.onEarly === 'FREE' && freeLeft > 0) { freeLeft--; return { kind: 'FREE', game }; }
            return finish(false, 'MISSED', now);
        },
    };
}

// One line of the run, like "🎈⚽❌🏀": what you won, and a cross where you didn't.
export function rushTrail(log, max = 20) {
    const shown = log.slice(-max).map(entry => (entry.won ? entry.icon : '❌')).join('');
    return log.length > max ? `…${shown}` : shown;
}

export const WHY = {
    POP: 'It got away!', KICK: 'Saved!', HOOP: 'Off the rim!', PUTT: 'Wide of the hole!', TOAST: 'Burnt!',
    GREEN: 'Too early!', TWICE: 'Too slow!', STARE: 'You blinked!',
};
export function loseLine(game, why) {
    if (why === 'TIME') return game.kind === 'TOAST' ? 'Burnt!' : game.kind === 'POP' ? 'It got away!' : 'Too slow!';
    if (game.kind === 'TOAST') return 'Still bread!';
    if (game.kind === 'POP') return 'Too early!';
    return WHY[game.kind];
}

// ---------- Drawing ----------
const GRASS = '#27b36b', GRASS_DEEP = '#1c9a58';

// The play box sits under your chin (beside you on a computer): your face stays in view.
export const rushBox = (width, height) => stripBox(width, height);

// Drawn in units of the box's height: x runs 0..u (about 1.7 on a phone), y runs 0..1.
const DRAW = {
    POP(ctx, g, t, u, { hit }) {
        const y = g.at(t), ready = g.good(t), x = g.x * u, h = g.zone.bottom - g.zone.top;
        block(ctx, 0.05, g.zone.top, u - 0.1, h, 0.09, ready ? 'rgba(93, 242, 168, .28)' : 'rgba(255, 255, 255, .13)');
        roundedBox(ctx, 0.05, g.zone.top, u - 0.1, h, 0.09); ctx.strokeStyle = ready ? READY : 'rgba(255, 255, 255, .75)'; ctx.lineWidth = 0.014; ctx.stroke();
        if (hit) { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; disc(ctx, x + Math.cos(a) * 0.2, y + Math.sin(a) * 0.2, 0.024, [CORAL, SUN, '#fff'][i % 3]); } return; }
        ctx.save(); ctx.translate(x, y); paintBalloon(ctx, 0.12, CORAL); ctx.restore();
        if (ready) { ctx.strokeStyle = READY; ctx.lineWidth = 0.018; ctx.beginPath(); ctx.arc(x, y, 0.185, 0, Math.PI * 2); ctx.stroke(); }
    },
    KICK(ctx, g, t, u, { done, hit, after }) {
        const mid = u / 2, half = Math.min(u * 0.43, 0.76), top = 0.1, ground = 0.6;
        ctx.fillStyle = GRASS; ctx.fillRect(0, ground, u, 1 - ground);
        ctx.fillStyle = GRASS_DEEP; for (let i = 0; i < 4; i++) ctx.fillRect(u * i / 4, ground, u / 8, 1 - ground);
        const target = mid + g.side * half * 0.62, open = g.good(t);
        block(ctx, target - half * 0.34, top, half * 0.68, ground - top, 0.04, open ? 'rgba(93, 242, 168, .55)' : 'rgba(255, 107, 120, .35)');
        ctx.strokeStyle = 'rgba(255, 255, 255, .3)'; ctx.lineWidth = 0.006;
        for (let i = 1; i < 12; i++) { const x = mid - half + (i / 12) * half * 2; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, ground); ctx.stroke(); }
        for (let i = 1; i < 5; i++) { const y = top + i / 5 * (ground - top); ctx.beginPath(); ctx.moveTo(mid - half, y); ctx.lineTo(mid + half, y); ctx.stroke(); }
        line(ctx, '#fff', 0.03, [mid - half, ground], [mid - half, top], [mid + half, top], [mid + half, ground]);
        // Buddy keeps goal, in big gloves.
        const at = done && !hit ? target : mid + g.at(t) * half * 0.62, lift = done && !hit ? -0.03 : 0;
        for (const side of [-1, 1]) { line(ctx, '#d9632b', 0.045, [at + side * 0.12, 0.42 + lift], [at + side * 0.23, 0.3 + lift]); disc(ctx, at + side * 0.24, 0.28 + lift, 0.05, '#fff'); }
        drawBuddy(ctx, at, 0.44 + lift, 0.3, { look: g.side });
        const p = done ? Math.min(1, after / 0.22) : 0, bx = mid + (target - mid) * p, by = 0.86 + (0.32 - 0.86) * p, br = 0.085 - 0.025 * p;
        disc(ctx, bx, by, br, '#fff'); disc(ctx, bx, by, br * 0.36, INK);
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 - Math.PI / 2 + p * 6; disc(ctx, bx + Math.cos(a) * br * 0.78, by + Math.sin(a) * br * 0.78, br * 0.17, INK); }
    },
    HOOP(ctx, g, t, u, { done, hit, after }) {
        const x = u * 0.3;
        block(ctx, x - 0.24, 0.07, 0.48, 0.33, 0.05, '#fff');
        roundedBox(ctx, x - 0.09, 0.17, 0.18, 0.14, 0.02); ctx.strokeStyle = CORAL; ctx.lineWidth = 0.018; ctx.stroke();
        let bx = x, by = 0.82; // up in an arc, then through the net or off the rim
        if (done) { const p = Math.min(1, after / 0.5); by = 0.82 + ((hit ? 0.52 : 0.38) - 0.82) * p - Math.sin(p * Math.PI) * 0.3; bx = x + (hit ? 0 : 0.28 * p); }
        const ball = () => { disc(ctx, bx, by, 0.095, '#ff8f4d'); shine(ctx, bx, by, 0.095); line(ctx, 'rgba(43, 17, 85, .6)', 0.01, [bx - 0.09, by], [bx + 0.09, by]); line(ctx, 'rgba(43, 17, 85, .6)', 0.01, [bx, by - 0.09], [bx, by + 0.09]); };
        if (hit) ball();
        ctx.strokeStyle = 'rgba(255, 255, 255, .85)'; ctx.lineWidth = 0.009;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * 0.065, 0.42); ctx.lineTo(x + i * 0.04, 0.6); ctx.stroke(); }
        ctx.strokeStyle = CORAL; ctx.lineWidth = 0.032; ctx.beginPath(); ctx.ellipse(x, 0.42, 0.14, 0.035, 0, 0, Math.PI * 2); ctx.stroke();
        if (!hit) ball();
        // The power bar lies flat, so there is room to read it.
        const x0 = u * 0.56, w = u * 0.38, y0 = 0.44, xOf = v => x0 + w * v, ready = g.good(t);
        block(ctx, x0, y0, w, 0.2, 0.1, 'rgba(255, 255, 255, .25)');
        block(ctx, xOf(g.center - g.half), y0, w * g.half * 2, 0.2, 0.05, ready ? READY : GOOD);
        block(ctx, xOf(g.at(t)) - 0.025, y0 - 0.08, 0.05, 0.36, 0.025, '#fff');
    },
    PUTT(ctx, g, t, u, { done, hit, after }) {
        ctx.fillStyle = GRASS; ctx.fillRect(0, 0, u, 1);
        ctx.fillStyle = GRASS_DEEP; for (let i = 0; i < 4; i++) ctx.fillRect(u * i / 4, 0, u / 8, 1);
        const cx = u / 2, cy = 0.9, far = 0.62, dir = a => [cx + Math.sin(a) * far, cy - Math.cos(a) * far];
        const [hx, hy] = dir(g.hole), aim = g.at(t), ready = g.good(t), [ax, ay] = dir(aim);
        ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(hx, hy, 0.1, 0.05, 0, 0, Math.PI * 2); ctx.fill();
        line(ctx, '#fff', 0.018, [hx, hy], [hx, hy - 0.26]);
        ctx.fillStyle = CORAL; ctx.beginPath(); ctx.moveTo(hx, hy - 0.27); ctx.lineTo(hx + 0.19, hy - 0.2); ctx.lineTo(hx, hy - 0.13); ctx.closePath(); ctx.fill();
        if (!done) {
            ctx.setLineDash([0.05, 0.05]); line(ctx, ready ? '#d6ffe9' : '#fff', ready ? 0.032 : 0.022, [cx, cy], [ax, ay]); ctx.setLineDash([]);
            disc(ctx, ax, ay, ready ? 0.045 : 0.03, ready ? '#d6ffe9' : '#fff');
        }
        const p = done ? Math.min(1, after / 0.4) : 0, [ex, ey] = hit ? [hx, hy] : [ax, ay];
        disc(ctx, cx + (ex - cx) * p, cy + (ey - cy) * p, hit && p === 1 ? 0.025 : 0.055, '#fff');
    },
    TOAST(ctx, g, t, u) {
        const v = g.at(t), cx = u / 2, ready = g.good(t), pop = ready ? 0.05 : 0;
        const color = v < 0.35 ? '#fbeccb' : v < g.golden ? '#f3cf92' : v <= 1 ? '#e79a3c' : '#3a231c';
        block(ctx, cx - 0.27, 0.09 - pop, 0.54, 0.5, 0.13, shade(color, -0.25));
        block(ctx, cx - 0.235, 0.125 - pop, 0.47, 0.46, 0.1, color);
        block(ctx, cx - 0.43, 0.4, 0.86, 0.48, 0.13, '#8fd0ff');
        block(ctx, cx - 0.43, 0.4, 0.86, 0.2, 0.11, 'rgba(255, 255, 255, .45)');
        block(ctx, cx - 0.32, 0.4, 0.64, 0.05, 0.02, INK);
        const w = 0.68, x0 = cx - w / 2, y = 0.66;
        block(ctx, x0, y, w, 0.1, 0.05, 'rgba(43, 17, 85, .55)');
        block(ctx, x0 + w * g.golden / 1.1, y, w * (1 - g.golden) / 1.1, 0.1, 0.03, ready ? READY : GOOD);
        block(ctx, x0 + w * Math.min(1, v / 1.1) - 0.02, y - 0.04, 0.04, 0.18, 0.02, '#fff');
    },
    GREEN(ctx, g, t, u) {
        const on = g.at(t) === 1, amber = g.amber(t), cx = u / 2, gap = Math.min(0.46, (u - 0.2) / 3);
        block(ctx, cx - gap * 1.55, 0.14, gap * 3.1, 0.72, 0.3, INK);
        [[on || amber ? '#5a2140' : CORAL, !on && !amber], [amber ? SUN : '#5a4433', amber], [on ? READY : '#1c4a4a', on]].forEach(([color, lit], i) => {
            const x = cx + (i - 1) * gap;
            if (lit) disc(ctx, x, 0.5, 0.235, on ? 'rgba(93, 242, 168, .35)' : amber ? 'rgba(255, 181, 32, .35)' : 'rgba(255, 89, 100, .35)');
            disc(ctx, x, 0.5, 0.19, color); shine(ctx, x, 0.5, 0.19);
        });
    },
    TWICE(ctx, g, t, u, { blinks }) {
        const gap = Math.min(0.5, u / g.count * 0.92), r = gap * 0.42;
        for (let i = 0; i < g.count; i++) {
            const x = u / 2 + (i - (g.count - 1) / 2) * gap;
            if (i < blinks) { disc(ctx, x, 0.5, r, READY); ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineWidth = r * 0.16; ctx.beginPath(); ctx.arc(x, 0.42, r * 0.62, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke(); }
            else { disc(ctx, x, 0.5, r, '#fff'); disc(ctx, x, 0.5, r * 0.5, INK); disc(ctx, x + r * 0.16, 0.5 - r * 0.18, r * 0.15, '#fff'); }
        }
    },
    STARE(ctx, g, t, u, { done, hit }, still) {
        const cx = u / 2, a = still ? 0.6 : t * 4.2, fx = cx + Math.cos(a) * (0.52 + g.a * 0.07), fy = 0.5 + Math.sin(a * 1.3) * 0.34;
        drawBuddy(ctx, cx, 0.52, 0.72, { eyes: done && !hit ? 'shut' : 'open', look: Math.cos(a) });
        if (done && !hit) return;
        // A fly circles him, because of course it does.
        ctx.fillStyle = 'rgba(255, 255, 255, .85)'; ctx.beginPath(); ctx.ellipse(fx - 0.035, fy - 0.04, 0.042, 0.022, 0.6, 0, Math.PI * 2); ctx.ellipse(fx + 0.035, fy - 0.04, 0.042, 0.022, -0.6, 0, Math.PI * 2); ctx.fill();
        disc(ctx, fx, fy, 0.04, INK); ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.01; ctx.stroke();
    },
};

export function drawRush(ctx, round, width, height, now, { reducedMotion = false } = {}) {
    ctx.clearRect(0, 0, width, height);
    const g = round.game, phase = round.phase, box = rushBox(width, height), unit = Math.min(width, height * 0.55, box.w * 1.1);
    const spent = round.phaseTime(now) / 1000, cx = box.x + box.w / 2;
    const done = phase === 'RESULT', hit = done && round.result.won;
    const t = phase === 'SHOW' ? 0 : done ? round.result.t : spent;
    const color = hit ? READY : BAD;

    ctx.save();
    glassStrip(ctx, box, unit);
    ctx.save(); ctx.clip();
    ctx.translate(box.x, box.y); ctx.scale(box.h, box.h); // 1 unit = the box's height
    DRAW[g.kind](ctx, g, t, box.w / box.h, { done, hit, after: done ? spent : 0, blinks: round.blinks }, reducedMotion);
    ctx.restore();
    // The game waits behind its name, so the words are what you read first.
    if (phase === 'SHOW') { glassPath(ctx, box, unit); ctx.fillStyle = SMOKE_DEEP; ctx.fill(); }
    if (done) glassRim(ctx, box, unit, color, 0.014); else glassRim(ctx, box, unit);

    if (phase === 'SHOW') {
        const grow = reducedMotion ? 1 : 1 + 0.35 * Math.max(0, 1 - spent / 0.18);
        ctx.save(); ctx.translate(cx, box.y + box.h * 0.4); bigText(ctx, g.prompt, Math.round(unit * 0.12 * grow), '#ffe066', box.w * 0.92); ctx.restore();
        smallText(ctx, g.hint, cx, box.y + box.h * 0.72, unit * 0.055, box.w * 0.92);
    } else if (done) tab(ctx, hit ? (g.kind === 'STARE' ? 'Eyes of steel!' : 'Yes!') : loseLine(g, round.result.why), cx, box.y, unit * 0.07, color);
    else tab(ctx, g.prompt, cx, box.y, unit * 0.056, '#ffffff');
    if (phase === 'PLAY') {
        // Time left, under the strip.
        const left = round.timeLeft(now), h = unit * 0.02, y = box.y + box.h + unit * 0.022, x = box.x + unit * 0.075, w = box.w - unit * 0.15;
        block(ctx, x, y, w, h, h / 2, 'rgba(24, 12, 48, .6)');
        if (left > 0.02) block(ctx, x, y, Math.max(h, w * left), h, h / 2, left < 0.3 && g.kind !== 'STARE' ? BAD : SUN);
        smallText(ctx, g.hint, cx, y + unit * 0.056, unit * 0.042, box.w);
    }
    ctx.restore();
}
