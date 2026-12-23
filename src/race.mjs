// Races: a dare link can carry the run itself, so a friend plays the very same balloons (or
// Blink Rush games) and watches your score climb beside theirs. Everything is inside the link
// the player sends: no server, no account, no names. Only a seed and when each point came.
//
// Format: "<seed>.<timeline>", letters and digits first and last so chat apps keep it whole.
//   seed      the number that deals the balloons, in base 36
//   timeline  one letter per pop: quarter seconds since the last one (z = 35 more, keep going),
//             with "-" before a golden balloon and "_" before an extra-life one.
import { GOLD_POINTS, LIFE_POINTS } from './balloons.mjs';

const STEP_MS = 250;
const LONG = 35;
export const MAX_RACE_TEXT = 500; // a link longer than this gets cut by some chat apps

export function newSeed(random = Math.random) { return Math.floor(random() * 4294967296) >>> 0; }

export function encodeRace(seed, pops = []) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return null;
    const head = seed.toString(36);
    let out = '', steps = 0;
    for (const { t, points } of pops) {
        const at = Math.max(steps, Math.round(t / STEP_MS));
        let gap = at - steps;
        steps = at;
        while (gap >= LONG) { out += 'z'; gap -= LONG; }
        out += `${points === GOLD_POINTS ? '-' : points === LIFE_POINTS ? '_' : ''}${gap.toString(36)}`;
    }
    const full = out ? `${head}.${out}` : head;
    return full.length <= MAX_RACE_TEXT ? full : head; // too long: same balloons, no live score
}

// score: the friend's reported score. A timeline that doesn't add up to it is dropped, so the
// race can never show a number the challenge itself doesn't claim.
export function parseRace(text, score) {
    if (typeof text !== 'string' || text.length > MAX_RACE_TEXT) return null;
    const match = /^([0-9a-z]{1,7})(?:\.([0-9a-z_-]+))?$/i.exec(text);
    if (!match) return null;
    const seed = Number.parseInt(match[1], 36);
    if (!(seed <= 4294967295)) return null;
    const pops = [];
    let steps = 0, total = 0, points = 1;
    for (const ch of (match[2] || '').toLowerCase()) {
        if (ch === '-') points = GOLD_POINTS;
        else if (ch === '_') points = LIFE_POINTS;
        else {
            const n = Number.parseInt(ch, 36);
            steps += n;
            if (n === LONG) continue;
            total += points;
            pops.push({ t: steps * STEP_MS, total });
            points = 1;
        }
    }
    return { seed, pops: pops.length && total === score ? pops : [] };
}

// The friend's score at any moment of the round, and whether they have finished by then.
export function createGhost(race) {
    const pops = race?.pops || [];
    let next = 0;
    return {
        live: pops.length > 0,
        final: pops.length ? pops[pops.length - 1].total : 0,
        at(ms) {
            while (next < pops.length && pops[next].t <= ms) next++;
            return next ? pops[next - 1].total : 0;
        },
        get done() { return pops.length > 0 && next >= pops.length; },
    };
}
