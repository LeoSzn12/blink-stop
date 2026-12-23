// Blink Rush: a run of tiny games, a few seconds each, all played with a blink. Shoot past the
// keeper, sink the free throw, catch the toast, hold a stare. Three lives, and it speeds up.
// Pure game logic plus canvas drawing (no DOM, no camera), so it can be tested on its own.
import { seededRandom } from './daily.mjs';

export const RUSH_LIVES = 3;
export const RUSH_GAMES = {
    POP: { icon: '🎈', prompt: 'POP IT!', hint: 'Blink in the zone' },
    KICK: { icon: '⚽', prompt: 'SCORE!', hint: 'Blink when the corner is open' },
    HOOP: { icon: '🏀', prompt: 'SINK IT!', hint: 'Blink when the bar is green' },
    PUTT: { icon: '⛳', prompt: 'PUTT IT!', hint: 'Blink when you point at the hole' },
    TOAST: { icon: '🍞', prompt: 'GOLDEN!', hint: 'Blink before it burns' },
    GREEN: { icon: '🚦', prompt: 'WAIT FOR GREEN!', hint: 'Then blink fast' },
    TWICE: { icon: '👀', prompt: 'BLINK TWICE!', hint: 'Quick quick' },
    STARE: { icon: '👁️', prompt: "DON'T BLINK!", hint: 'Hold it...' },
};
const KINDS = Object.keys(RUSH_GAMES);
export const GAMES_PER_LEVEL = 5;
export const TOP_SPEED = 1.7;
export const LIFE_BACK_EVERY = 10; // wins in a row that give a life back
const SHOW_MS = 1150, SHOW_MIN_MS = 750, RESULT_MS = 750;
const SETTLE_MS = 350;   // a blink left over from reading the prompt never counts
const LAG_MS = 130;      // the camera sees a blink a moment after you do it: judge that moment too
const LEAD_MS = 70;      // and a hair early is a good blink, not a miss
const COOLDOWN_MS = 180;

export function rushSpeed(level) { return Math.min(TOP_SPEED, 1 + Math.max(0, level) * 0.12); }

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
    if (kind === 'POP') {
        const rise = 0.3 * speed; // field heights per second
        g.zone = { top: 0.28, bottom: 0.62 };
        g.x = 0.25 + a * 0.5;
        g.at = t => 1.08 - rise * t;
        g.good = t => { const y = g.at(t); return y <= g.zone.bottom && y >= g.zone.top; };
        g.ms = (1.08 - g.zone.top) / rise * 1000 + LAG_MS;
        g.onEarly = 'FREE';
    } else if (kind === 'KICK') {
        g.side = a < 0.5 ? -1 : 1; // the corner the ball will go to
        const w = 1.9 * speed;
        g.at = t => g.side * Math.cos(w * t); // the keeper starts right in the way
        g.good = t => g.at(t) * g.side < 0.15;
        g.ms = 4600 / Math.sqrt(speed);
    } else if (kind === 'HOOP') {
        g.center = 0.55 + a * 0.3; g.half = Math.max(0.11, 0.16 - level * 0.008);
        g.at = t => triangle(t * 0.62 * speed);
        g.good = t => Math.abs(g.at(t) - g.center) <= g.half;
        g.ms = 4900 / Math.sqrt(speed);
    } else if (kind === 'PUTT') {
        g.hole = (a < 0.5 ? -1 : 1) * (0.15 + b * 0.4); g.half = 0.2; // radians from straight ahead
        g.at = t => -Math.sign(g.hole) * 0.85 * Math.cos(1.45 * speed * t);
        g.good = t => Math.abs(g.at(t) - g.hole) <= g.half;
        g.ms = 4900 / Math.sqrt(speed);
    } else if (kind === 'TOAST') {
        const burn = 3.4 / speed * (0.85 + a * 0.4); // seconds until it burns
        g.at = t => t / burn;
        g.good = t => g.at(t) >= 0.66 && g.at(t) <= 1;
        g.ms = burn * 1000 + LAG_MS;
        g.onEarly = 'FREE';
    } else if (kind === 'GREEN') {
        g.greenAt = 1 + a * 1.5; g.window = 1.25 / Math.sqrt(speed);
        g.at = t => (t >= g.greenAt ? 1 : 0);
        g.good = t => t >= g.greenAt;
        g.ms = (g.greenAt + g.window) * 1000;
    } else if (kind === 'TWICE') {
        g.count = level < 2 ? 2 : level < 5 ? 3 : 4;
        g.prompt = `BLINK ${g.count} TIMES!`;
        if (g.count === 2) g.prompt = 'BLINK TWICE!';
        g.at = () => 0; g.good = () => true;
        g.ms = (g.count * 850 + 900) / Math.sqrt(speed);
    } else {
        g.at = t => t; g.good = () => false;
        g.ms = Math.min(4200, 2600 + level * 250);
    }
    return g;
}

export function createRushRound({ seed = 1 } = {}) {
    let n = 0, game = rushGame(seed, 0), phase = 'SHOW', phaseAt = null, started = null;
    let score = 0, misses = 0, streak = 0, over = false, freeLeft = 1, blinks = 0, lastBlink = -Infinity, result = null;
    const log = []; // { icon, won } for every game played, for the results and the share line

    const showMs = () => Math.max(SHOW_MIN_MS, SHOW_MS / game.speed);
    function finish(won, why, now) {
        log.push({ icon: game.icon, kind: game.kind, won });
        let lifeBack = false;
        if (won) {
            score++; streak++;
            if (streak % LIFE_BACK_EVERY === 0 && misses > 0) { misses--; lifeBack = true; }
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
        get phase() { return phase; }, get game() { return game; }, get number() { return n; },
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
            if (phase === 'RESULT' && now - phaseAt >= RESULT_MS) {
                n++; game = rushGame(seed, n); phase = 'SHOW'; phaseAt = now; result = null;
                return { kind: 'NEXT', game, faster: n % GAMES_PER_LEVEL === 0 };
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
const OK = '#39ff14', BAD = '#ff4d5e';
function panel(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
const disc = (ctx, x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };

// The play box sits in the lower part of the screen, so your face stays in view above it.
export function rushBox(width, height) {
    const top = height * 0.45, bottom = height * 0.89;
    const h = bottom - top, w = Math.min(width * 0.92, h * 1.25);
    return { x: (width - w) / 2, y: top, w, h };
}

const DRAW = {
    POP(ctx, g, t, u, { hit }) {
        const y = g.at(t), ready = g.good(t);
        ctx.fillStyle = ready ? 'rgba(57, 255, 20, .22)' : 'rgba(255, 255, 255, .1)';
        ctx.fillRect(0, g.zone.top, u, g.zone.bottom - g.zone.top);
        ctx.strokeStyle = ready ? OK : 'rgba(255, 255, 255, .7)'; ctx.lineWidth = 0.008;
        for (const line of [g.zone.top, g.zone.bottom]) { ctx.beginPath(); ctx.moveTo(0, line); ctx.lineTo(u, line); ctx.stroke(); }
        const x = g.x * u;
        if (hit) {
            for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; disc(ctx, x + Math.cos(a) * 0.17, y + Math.sin(a) * 0.17, 0.02, '#ff4fa3'); }
            return;
        }
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.006; ctx.beginPath(); ctx.moveTo(x, y + 0.13); ctx.quadraticCurveTo(x - 0.04, y + 0.2, x, y + 0.27); ctx.stroke();
        ctx.fillStyle = '#ff4fa3'; ctx.beginPath(); ctx.ellipse(x, y, 0.105, 0.13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, .5)'; ctx.beginPath(); ctx.ellipse(x - 0.035, y - 0.05, 0.02, 0.035, -0.4, 0, Math.PI * 2); ctx.fill();
    },
    KICK(ctx, g, t, u, { done, hit, after }) {
        const mid = u / 2, half = Math.min(u * 0.42, 0.52), top = 0.12, line = 0.52;
        ctx.fillStyle = 'rgba(46, 160, 67, .55)'; ctx.fillRect(0, line, u, 1 - line);
        ctx.strokeStyle = 'rgba(255, 255, 255, .25)'; ctx.lineWidth = 0.004;
        for (let i = 1; i < 10; i++) { const x = mid - half + (i / 10) * half * 2; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, line); ctx.stroke(); }
        for (let i = 1; i < 5; i++) { const y = top + i / 5 * (line - top); ctx.beginPath(); ctx.moveTo(mid - half, y); ctx.lineTo(mid + half, y); ctx.stroke(); }
        const target = mid + g.side * half * 0.62, open = g.good(t);
        ctx.fillStyle = open ? 'rgba(57, 255, 20, .35)' : 'rgba(255, 77, 94, .25)';
        ctx.fillRect(target - half * 0.33, top, half * 0.66, line - top);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.02; ctx.strokeRect(mid - half, top, half * 2, line - top);
        const keeper = done && !hit ? target : mid + g.at(t) * half * 0.62;
        disc(ctx, keeper, top + 0.12, 0.05, '#ffd9b0');
        ctx.fillStyle = '#ffd23f'; ctx.fillRect(keeper - 0.06, top + 0.17, 0.12, 0.16);
        ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 0.035; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(keeper - 0.05, top + 0.2); ctx.lineTo(keeper - 0.14, top + 0.1); ctx.moveTo(keeper + 0.05, top + 0.2); ctx.lineTo(keeper + 0.14, top + 0.1); ctx.stroke();
        const p = done ? Math.min(1, after / 0.22) : 0;
        const bx = mid + (target - mid) * p, by = 0.85 + (0.3 - 0.85) * p, br = 0.06 - 0.02 * p;
        disc(ctx, bx, by, br, '#fff'); disc(ctx, bx, by, br * 0.4, '#1b1b1b');
    },
    HOOP(ctx, g, t, u, { done, hit, after }) {
        const x = u * 0.36;
        ctx.fillStyle = 'rgba(255, 255, 255, .9)'; ctx.fillRect(x - 0.17, 0.07, 0.34, 0.24);
        ctx.strokeStyle = BAD; ctx.lineWidth = 0.012; ctx.strokeRect(x - 0.06, 0.16, 0.12, 0.09);
        ctx.strokeStyle = '#ff7a2f'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.ellipse(x, 0.33, 0.1, 0.025, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, .8)'; ctx.lineWidth = 0.006;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(x + i * 0.045, 0.35); ctx.lineTo(x + i * 0.028, 0.47); ctx.stroke(); }
        // Ball: up in an arc, then through the net or off the rim.
        let bx = x, by = 0.84;
        if (done) {
            const p = Math.min(1, after / 0.5);
            const end = hit ? 0.42 : 0.3, off = hit ? 0 : 0.2 * p;
            by = 0.84 + (end - 0.84) * p - Math.sin(p * Math.PI) * 0.22; bx = x + off;
        }
        disc(ctx, bx, by, 0.065, '#ff8a3d');
        ctx.strokeStyle = '#7a3208'; ctx.lineWidth = 0.007; ctx.beginPath(); ctx.moveTo(bx - 0.065, by); ctx.lineTo(bx + 0.065, by); ctx.moveTo(bx, by - 0.065); ctx.lineTo(bx, by + 0.065); ctx.stroke();
        const mx = u * 0.78, h = 0.8, y0 = 0.1, yOf = v => y0 + h * (1 - v);
        ctx.fillStyle = 'rgba(0, 0, 0, .6)'; ctx.fillRect(mx - 0.06, y0, 0.12, h);
        ctx.fillStyle = OK; ctx.fillRect(mx - 0.06, yOf(g.center + g.half), 0.12, h * g.half * 2);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.01; ctx.strokeRect(mx - 0.06, y0, 0.12, h);
        ctx.fillStyle = '#fff'; ctx.fillRect(mx - 0.1, yOf(g.at(t)) - 0.014, 0.2, 0.028);
    },
    PUTT(ctx, g, t, u, { done, hit, after }) {
        ctx.fillStyle = 'rgba(46, 160, 67, .6)'; ctx.fillRect(0, 0, u, 1);
        const cx = u / 2, cy = 0.88, far = 0.66, dir = a => [cx + Math.sin(a) * far, cy - Math.cos(a) * far];
        const [hx, hy] = dir(g.hole);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy - 0.2); ctx.stroke();
        ctx.fillStyle = BAD; ctx.beginPath(); ctx.moveTo(hx, hy - 0.2); ctx.lineTo(hx + 0.13, hy - 0.16); ctx.lineTo(hx, hy - 0.11); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0a1a0d'; ctx.beginPath(); ctx.ellipse(hx, hy, 0.07, 0.04, 0, 0, Math.PI * 2); ctx.fill();
        const aim = g.at(t), ready = g.good(t), [ax, ay] = dir(aim);
        if (!done) {
            ctx.strokeStyle = ready ? OK : '#fff'; ctx.lineWidth = 0.016; ctx.setLineDash([0.05, 0.035]);
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ax, ay); ctx.stroke(); ctx.setLineDash([]);
            disc(ctx, ax, ay, 0.022, ready ? OK : '#fff');
        }
        const p = done ? Math.min(1, after / 0.4) : 0, [ex, ey] = hit ? [hx, hy] : [ax, ay];
        disc(ctx, cx + (ex - cx) * p, cy + (ey - cy) * p, hit && p === 1 ? 0.018 : 0.04, '#fff');
    },
    TOAST(ctx, g, t, u) {
        const v = g.at(t), cx = u / 2, ready = g.good(t);
        const color = v < 0.35 ? '#f6e3bd' : v < 0.66 ? '#efc98a' : v <= 1 ? '#d98f35' : '#2b1a12';
        const pop = ready ? 0.03 : 0;
        ctx.fillStyle = color; ctx.beginPath();
        ctx.arc(cx - 0.11, 0.3 - pop, 0.11, Math.PI, 0); ctx.arc(cx + 0.11, 0.3 - pop, 0.11, Math.PI, 0);
        ctx.lineTo(cx + 0.2, 0.62); ctx.lineTo(cx - 0.2, 0.62); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#8a5524'; ctx.lineWidth = 0.014; ctx.stroke();
        ctx.fillStyle = '#b9c4d0'; panel(ctx, cx - 0.32, 0.5, 0.64, 0.34, 0.07); ctx.fill();
        ctx.fillStyle = '#5b6774'; ctx.fillRect(cx - 0.24, 0.5, 0.48, 0.035);
        const w = 0.5, x0 = cx - w / 2;
        ctx.fillStyle = '#2a323b'; ctx.fillRect(x0, 0.7, w, 0.05);
        ctx.fillStyle = OK; ctx.fillRect(x0 + w * 0.66 / 1.1, 0.7, w * 0.34 / 1.1, 0.05);
        ctx.fillStyle = '#fff'; ctx.fillRect(x0 + w * Math.min(1, v / 1.1) - 0.01, 0.68, 0.02, 0.09);
    },
    GREEN(ctx, g, t, u) {
        const on = g.at(t) === 1, cx = u / 2;
        ctx.fillStyle = '#14181f'; panel(ctx, cx - 0.19, 0.04, 0.38, 0.92, 0.09); ctx.fill();
        disc(ctx, cx, 0.2, 0.125, on ? '#4a1016' : BAD);
        disc(ctx, cx, 0.5, 0.125, '#4a3d10');
        disc(ctx, cx, 0.8, 0.125, on ? OK : '#123d16');
    },
    TWICE(ctx, g, t, u, { blinks }) {
        const gap = Math.min(0.3, u / g.count * 0.9);
        for (let i = 0; i < g.count; i++) {
            const x = u / 2 + (i - (g.count - 1) / 2) * gap, shut = i < blinks, r = gap * 0.38;
            if (shut) { ctx.strokeStyle = OK; ctx.lineWidth = 0.026; ctx.beginPath(); ctx.arc(x, 0.44, r, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
            else {
                ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, 0.5, r, r * 0.68, 0, 0, Math.PI * 2); ctx.fill();
                disc(ctx, x, 0.5, r * 0.42, '#1b6cff'); disc(ctx, x, 0.5, r * 0.2, '#06121f');
            }
        }
    },
    STARE(ctx, g, t, u, { done, hit }, still) {
        const cx = u / 2, r = 0.3, shut = done && !hit;
        if (shut) { ctx.strokeStyle = BAD; ctx.lineWidth = 0.035; ctx.beginPath(); ctx.arc(cx, 0.36, r, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke(); return; }
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(cx, 0.5, r, r * 0.66, 0, 0, Math.PI * 2); ctx.fill();
        disc(ctx, cx, 0.5, 0.13, '#1b6cff'); disc(ctx, cx, 0.5, 0.06, '#06121f'); disc(ctx, cx - 0.04, 0.45, 0.025, '#fff');
        // A fly circles the eye, because of course it does.
        const a = still ? 0.6 : t * 4.2, fx = cx + Math.cos(a) * (0.36 + g.a * 0.05), fy = 0.5 + Math.sin(a * 1.3) * 0.34;
        ctx.fillStyle = 'rgba(220, 240, 255, .8)'; ctx.beginPath(); ctx.ellipse(fx - 0.022, fy - 0.026, 0.026, 0.014, 0.6, 0, Math.PI * 2); ctx.ellipse(fx + 0.022, fy - 0.026, 0.026, 0.014, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(fx, fy, 0.026, 0.02, 0, 0, Math.PI * 2); ctx.fill();
    },
};

export function drawRush(ctx, round, width, height, now, { reducedMotion = false } = {}) {
    ctx.clearRect(0, 0, width, height);
    const g = round.game, phase = round.phase, box = rushBox(width, height), unit = Math.min(width, height);
    const spent = round.phaseTime(now) / 1000;
    const done = phase === 'RESULT', hit = done && round.result.won;
    const t = phase === 'SHOW' ? 0 : done ? round.result.t : spent;
    const color = done ? (hit ? OK : BAD) : '#ffffff';

    ctx.save();
    panel(ctx, box.x, box.y, box.w, box.h, unit * 0.04);
    ctx.fillStyle = 'rgba(8, 11, 20, .72)'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.translate(box.x, box.y); ctx.scale(box.h, box.h); // 1 unit = the box's height
    DRAW[g.kind](ctx, g, t, box.w / box.h, { done, hit, after: done ? spent : 0, blinks: round.blinks }, reducedMotion);
    ctx.restore();
    panel(ctx, box.x, box.y, box.w, box.h, unit * 0.04);
    ctx.lineWidth = Math.max(3, unit * 0.01); ctx.strokeStyle = color; ctx.stroke();

    // Time left, on the top edge of the box.
    if (phase === 'PLAY') {
        const left = round.timeLeft(now);
        ctx.fillStyle = left < 0.3 && g.kind !== 'STARE' ? BAD : '#ffd23f';
        ctx.fillRect(box.x, box.y - unit * 0.028, box.w * left, unit * 0.016);
    }

    const text = (value, y, size, fill) => {
        ctx.font = `900 ${Math.round(size)}px system-ui, sans-serif`;
        ctx.lineWidth = Math.max(4, size * 0.16); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0, 0, 0, .85)';
        ctx.strokeText(value, width / 2, y, width * 0.94);
        ctx.fillStyle = fill; ctx.fillText(value, width / 2, y, width * 0.94);
    };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const line = box.y - unit * 0.085;
    if (phase === 'SHOW') {
        const grow = reducedMotion ? 1 : 1 + 0.35 * Math.max(0, 1 - spent / 0.18);
        // The game waits dimmed behind its name, so the words are what you read first.
        panel(ctx, box.x, box.y, box.w, box.h, unit * 0.04); ctx.fillStyle = 'rgba(8, 11, 20, .6)'; ctx.fill();
        text(g.prompt, box.y + box.h * 0.42, unit * 0.115 * grow, '#fff200');
        text(g.hint, box.y + box.h * 0.6, unit * 0.055, '#ffffff');
    } else if (done) text(hit ? (g.kind === 'STARE' ? 'EYES OF STEEL!' : 'YES!') : loseLine(g, round.result.why), line, unit * 0.09, color);
    else {
        text(g.prompt, line, unit * 0.075, '#fff200');
        text(g.hint, box.y + box.h + unit * 0.05, unit * 0.042, '#ffffff');
    }
    ctx.restore();
}
