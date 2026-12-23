// Blink into the New Year: a ten-second countdown with your eyes open. Blink and you missed it.
// Pure logic and drawing. In the last moments of December 31 the countdown is the real one.
import { newYear } from './skins.mjs';
import { bigText, isWide } from './look.mjs';

export const COUNTDOWN_S = 10;
export const PARTY_MS = 1500; // fireworks before the results, long enough for the clip
const REAL_MIN_S = 5, REAL_MAX_S = 45;

// On the home screen from the day after Christmas to January 2.
export function midnightSeason(date = new Date()) {
    const month = date.getMonth(), day = date.getDate();
    return (month === 11 && day >= 26) || (month === 0 && day <= 2);
}
// First on the page when it matters most.
export function midnightFirst(date = new Date()) {
    const month = date.getMonth(), day = date.getDate();
    return (month === 11 && day >= 30) || (month === 0 && day === 1);
}
// A shared #midnight link works all through December and the first week of January.
export function midnightLinkOpen(date = new Date()) {
    return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 7);
}
export function secondsToMidnight(date = new Date()) {
    return (new Date(date.getFullYear() + 1, 0, 1).getTime() - date.getTime()) / 1000;
}
// Started within a moment of midnight on New Year's Eve, it lands on midnight itself.
export function countdownFor(date = new Date()) {
    const real = secondsToMidnight(date);
    return real >= REAL_MIN_S && real <= REAL_MAX_S ? { seconds: real, real: true } : { seconds: COUNTDOWN_S, real: false };
}
export function midnightYear(date = new Date()) { return newYear(date); }

const seeded = n => { const x = Math.sin(n * 91.7 + 47.3) * 24634.6345; return x - Math.floor(x); };
const SPARKS = ['#ffe066', '#7ab8ff', '#ff8fdc', '#ffffff', '#5df2a8'];

export function drawMidnight(ctx, { left, year, partyFor = null }, width, height, { reducedMotion = false } = {}) {
    ctx.clearRect(0, 0, width, height);
    const unit = Math.min(width, height);
    ctx.save();
    // Under the chin, or beside the face on a computer.
    const wide = isWide(width, height), lift = wide ? 0.27 : 0;
    const big = (text, y, size, color) => { ctx.save(); ctx.translate(width * (wide ? 0.82 : 0.5), y - height * lift); bigText(ctx, text, Math.round(size), color, width * (wide ? 0.32 : 0.94)); ctx.restore(); };
    if (partyFor === null) {
        const shown = Math.max(1, Math.ceil(left));
        const beat = 1 - (Math.ceil(left) - left); // 1 as a number appears, falling to 0
        const grow = reducedMotion ? 1 : 1 + 0.25 * Math.max(0, beat - 0.75) * 4;
        big(String(shown), height * 0.79, unit * 0.36 * grow, shown <= 3 ? '#ffe066' : '#ffffff'); // under the chin
    } else {
        const t = partyFor / 1000;
        for (let b = 0; b < 6; b++) {
            const age = reducedMotion ? 0.5 : t - b * 0.2;
            if (age < 0 || age > 1.2) continue;
            const x = (0.12 + seeded(b) * 0.76) * width, y = (0.12 + seeded(b + 20) * 0.22) * height;
            ctx.globalAlpha = Math.max(0, 1 - age / 1.2);
            ctx.fillStyle = SPARKS[b % SPARKS.length];
            const spread = unit * 0.3 * (1 - (1 - Math.min(1, age)) ** 3);
            for (let i = 0; i < 22; i++) {
                const a = (i / 22) * Math.PI * 2, d = spread * (0.6 + 0.4 * seeded(i + b * 31));
                ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + age * age * unit * 0.08, unit * 0.011, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.globalAlpha = 1;
        big('Happy New Year!', height * 0.71, unit * 0.105, '#ffffff');
        big(String(year), height * 0.81, unit * 0.25, '#ffe066');
    }
    ctx.restore();
}
