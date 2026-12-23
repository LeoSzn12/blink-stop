// Daily Balloon Pop: one balloon run a day, the same for everyone (by their own calendar
// date), a streak for playing on days in a row, and a short text line to share.
// Everything stays on this device: no server, no account, nothing sent.

// Daily #1 is the first day the daily run existed.
export const DAILY_EPOCH = '2026-12-17';
export const DAILY_KEY = 'blink_daily';
export const DAILY_URL = 'https://www.playblinkstop.com/#daily';

const pad = n => String(n).padStart(2, '0');
// The player's own calendar date, so "today" turns over at their midnight.
export function dateKey(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function dayCount(key) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
    if (!match) return NaN;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000;
}
export function daysBetween(fromKey, toKey) { return dayCount(toKey) - dayCount(fromKey); }
export function dailyNumber(key = dateKey()) {
    const n = daysBetween(DAILY_EPOCH, key) + 1;
    return Number.isFinite(n) ? Math.max(1, n) : 1;
}

// A small, well-known seeded random (mulberry32): the same seed gives the same numbers on
// every phone and browser, so everyone gets the same balloons on the same day.
export function seededRandom(seed) {
    let a = seed >>> 0;
    return function random() {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function dailySeed(key) {
    // FNV-1a over the date text.
    let h = 0x811c9dc5;
    for (const ch of `blink-stop-daily:${key}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
}
export function dailyRandom(key = dateKey()) { return seededRandom(dailySeed(key)); }

function clean(state) {
    const s = state && typeof state === 'object' ? state : {};
    const count = v => (Number.isInteger(v) && v > 0 ? v : 0);
    const day = v => (Number.isFinite(dayCount(v)) ? v : null);
    return { lastDay: day(s.lastDay), streak: count(s.streak), longest: count(s.longest),
        bestDay: day(s.bestDay), best: Number.isInteger(s.best) && s.best >= 0 ? s.best : 0, plays: count(s.plays) };
}
export function readDaily(storage) {
    try { return clean(JSON.parse(storage?.getItem(DAILY_KEY) || 'null')); } catch { return clean(null); }
}
export function writeDaily(storage, state) {
    try { storage?.setItem(DAILY_KEY, JSON.stringify(clean(state))); return true; } catch { return false; }
}

// The streak still standing today: played today or yesterday keeps it; a missed day ends it.
// A last day that is "tomorrow" is a traveller who flew west after playing: it stands.
export function currentStreak(state, key = dateKey()) {
    const s = clean(state);
    if (!s.lastDay) return 0;
    const gap = daysBetween(s.lastDay, key);
    return gap >= -1 && gap <= 1 ? s.streak : 0;
}
export function bestToday(state, key = dateKey()) {
    const s = clean(state);
    return s.bestDay === key ? s.best : null;
}

// A finished daily run. Playing again the same day never adds to the streak; the best
// score of the day is the one that counts.
export function recordDaily(state, key, score) {
    const s = clean(state);
    const points = Math.max(0, Math.floor(Number(score) || 0));
    const gap = s.lastDay ? daysBetween(s.lastDay, key) : NaN;
    if (gap < 0) return { state: s, streak: currentStreak(s, key), best: bestToday(s, key) ?? points, isNewBest: false, firstToday: false };
    const firstToday = gap !== 0;
    const streak = gap === 0 ? Math.max(1, s.streak) : gap === 1 ? s.streak + 1 : 1;
    const prevBest = s.bestDay === key ? s.best : null;
    const best = prevBest === null ? points : Math.max(prevBest, points);
    const next = { lastDay: key, streak, longest: Math.max(s.longest, streak), bestDay: key, best, plays: s.plays + 1 };
    return { state: next, streak, best, isNewBest: prevBest !== null && points > prevBest, firstToday };
}

// The one-line strip under Balloon Pop on home (its 🔥 icon sits beside it):
// "#12 · 4-day streak · Best today 31". Short enough for one line on a small phone.
export function dailyCardText(state, key = dateKey()) {
    const parts = [`#${dailyNumber(key)}`];
    const streak = currentStreak(state, key);
    if (streak > 0) parts.push(`${streak}-day streak`);
    const best = bestToday(state, key);
    if (best !== null) parts.push(`Best today ${best}`);
    else if (streak === 0) parts.push('Same balloons for everyone');
    return parts.join(' · ');
}

// What a player pastes into the family chat. Short, emoji-led, no camera picture, no name.
// url: a race link when there is one, so friends play today's balloons against your run.
export function dailyShareText({ key = dateKey(), score, streak, url = DAILY_URL }) {
    const points = Math.max(0, Math.floor(Number(score) || 0));
    const days = Math.max(0, Math.floor(Number(streak) || 0));
    const balloons = '🎈'.repeat(Math.min(10, Math.max(1, Math.ceil(points / 5))));
    const lines = [`Blink Stop Daily #${dailyNumber(key)}`, `${balloons} ${points} popped`];
    if (days >= 2) lines.push(`🔥 ${days}-day streak`);
    lines.push('Same balloons for everyone today. Beat me?');
    return { text: lines.join('\n'), url };
}
