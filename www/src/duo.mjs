// Two Heads: a shooting gallery for two, cheek to cheek. One turns their head to aim, the other
// blinks to fire, and halfway through they swap. One team, one score, one minute.
// Pure game logic plus canvas drawing (no DOM, no camera), so it can be tested on its own.
import { createSharpRound, drawSharp, HEART_LOOK, SHARP_LOOKS, SHARP_S } from './sharpeye.mjs';
import { bigText, isWide, smallText, tab } from './look.mjs';

export const DUO_LOOKS = [HEART_LOOK, ...SHARP_LOOKS];
export const DUO_LOOK_KEY = 'blink_duo_look';
export const SWAP_AT_S = SHARP_S / 2; // seconds left when they swap
export const SWAP_MS = 3400;
export const DUO_EASE = { stay: 1.3, help: 0.025 };
export const ROLE_MS = 3200;           // how long the big reminder of who does what stays up
const other = side => (side === 'LEFT' ? 'RIGHT' : 'LEFT');

// Hearts until Valentine's Day is over, the carnival the rest of the year; a pick is remembered.
export const defaultDuoLook = (date = new Date()) => (date.getMonth() === 1 && date.getDate() <= 14 ? HEART_LOOK : SHARP_LOOKS[0]);

// The gallery is Sharpeye's own, a little kinder, with a stop in the middle to swap places.
export function createDuoRound({ seed = 1, first = 'LEFT' } = {}) {
    const sharp = createSharpRound({ seed, ease: DUO_EASE });
    let aimer = first, swapAt = null, swapped = false, halfAt = null, atSwap = 0;
    return {
        gallery: sharp,
        get aimer() { return aimer; }, get shooter() { return other(aimer); },
        get swapping() { return swapAt !== null; }, get swapped() { return swapped; }, get atSwap() { return atSwap; },
        get score() { return sharp.score; }, get hits() { return sharp.hits; }, get bulls() { return sharp.bulls; }, get best() { return sharp.best; }, get shots() { return sharp.shots; },
        get targets() { return sharp.targets; }, get over() { return sharp.over; },
        setView: view => sharp.setView(view), timeLeft: () => sharp.timeLeft(), elapsed: now => sharp.elapsed(now), done: now => sharp.done(now),
        placeOf: sharp.placeOf, onTarget: (aim, now) => (swapAt === null ? sharp.onTarget(aim, now) : null),
        swapLeft: now => (swapAt === null ? 0 : Math.max(0, SWAP_MS - (now - swapAt))),
        // How long this half has been going, for the reminder of who does what.
        halfTime: now => (halfAt === null ? 0 : now - halfAt),
        // ready: the aimer's head has been measured. The clock waits for that in both halves.
        update(now, ready = true) {
            if (swapAt !== null) {
                sharp.hold(now);
                if (now - swapAt < SWAP_MS || !ready) return [];
                swapAt = null; halfAt = now;
                return [{ kind: 'GO', aimer }];
            }
            if (!ready) { if (sharp.running) sharp.hold(now); return []; }
            halfAt ??= now;
            const events = sharp.update(now);
            if (!swapped && !sharp.over && sharp.timeLeft() <= SWAP_AT_S) {
                swapped = true; swapAt = now; aimer = other(aimer); atSwap = sharp.score;
                sharp.hold(now);
                events.push({ kind: 'SWAP', aimer });
            }
            return events;
        },
        fire: (now, trail) => (swapAt === null ? sharp.fire(now, trail) : null),
    };
}

const WORDS = { AIM: '🎯 Aim', FIRE: '👁️ Blink' };
export const roleOf = (round, side) => (side === round.aimer ? 'AIM' : 'FIRE');

// options.chins: where each player's chin is on this canvas, { LEFT: { x, y }, RIGHT: { x, y } },
// so each label hangs under the right face; without them the labels keep to their halves.
export function drawDuo(ctx, round, aim, width, height, now, { chins = null, reducedMotion = false, ...options } = {}) {
    drawSharp(ctx, round.gallery, round.swapping ? null : aim, width, height, now, { reducedMotion, ...options });
    const unit = Math.min(width, height * 0.62), wide = isWide(width, height);
    const swapping = round.swapping, big = swapping || round.halfTime(now) < ROLE_MS || options.settling > 0;
    ctx.save();
    for (const side of ['LEFT', 'RIGHT']) {
        const role = roleOf(round, side), left = side === 'LEFT', chin = chins?.[side];
        const x = chin ? Math.min(width - unit * 0.16, Math.max(unit * 0.16, chin.x)) : width * (wide ? (left ? 0.38 : 0.62) : left ? 0.27 : 0.73);
        const y = chin ? Math.min(height * 0.72, Math.max(height * 0.4, chin.y + unit * 0.075)) : height * 0.68;
        tab(ctx, WORDS[role], x, y, unit * (big ? 0.062 : 0.042), role === 'AIM' ? '#ffd23f' : '#5df2a8');
    }
    if (swapping) {
        const t = SWAP_MS - round.swapLeft(now), grow = reducedMotion ? 1 : Math.min(1, 0.5 + t / 260);
        ctx.save(); ctx.translate(width / 2, height * 0.19); ctx.scale(grow, grow); bigText(ctx, 'Swap!', Math.round(unit * 0.17), '#ffd23f', width * 0.9); ctx.restore();
        smallText(ctx, round.aimer === 'LEFT' ? 'Left aims now, right blinks' : 'Right aims now, left blinks', width / 2, height * 0.265, unit * 0.056, width * 0.94);
        smallText(ctx, String(Math.max(1, Math.ceil(round.swapLeft(now) / 1000))), width / 2, height * 0.32, unit * 0.08, width * 0.5, '#5df2a8');
    }
    ctx.restore();
}
