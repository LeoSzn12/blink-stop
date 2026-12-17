import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, dailyNumber, dailyRandom, readDaily, writeDaily, recordDaily, currentStreak, dailyCardText, dailyShareText, DAILY_KEY, DAILY_URL } from '../src/daily.mjs';
import { createBalloonRound } from '../src/balloons.mjs';

function memoryStorage() {
    const data = new Map();
    return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k), data };
}
// Plays a balloon round with no blinks and returns where each balloon appeared.
function spawnXs(random) {
    const round = createBalloonRound({ random });
    const xs = [];
    for (let t = 0; t < 20000 && xs.length < 8; t += 50) {
        round.update(t);
        for (const b of round.balloons) if (!xs.includes(b.x)) xs.push(b.x);
    }
    return xs;
}

test('daily numbers count from launch day, by the player\'s own date', () => {
    assert.equal(dailyNumber('2026-12-17'), 1);
    assert.equal(dailyNumber('2026-12-18'), 2);
    assert.equal(dailyNumber('2027-01-01'), 16);
    assert.equal(dateKey(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
});

test('everyone gets the same balloons on the same day, and new ones the next day', () => {
    const a = dailyRandom('2026-12-20'), b = dailyRandom('2026-12-20'), c = dailyRandom('2026-12-21');
    const first = Array.from({ length: 20 }, a), second = Array.from({ length: 20 }, b), next = Array.from({ length: 20 }, c);
    assert.deepEqual(first, second);
    assert.notDeepEqual(first, next);
    assert.ok(first.every(n => n >= 0 && n < 1));
    const day = spawnXs(dailyRandom('2026-12-20'));
    assert.ok(day.length >= 3, "balloons appeared");
    assert.deepEqual(spawnXs(dailyRandom('2026-12-20')), day);
});

test('streak grows on days in a row, replays the same day do not add, a missed day resets', () => {
    let s = readDaily(memoryStorage());
    let r = recordDaily(s, '2026-12-17', 12); s = r.state;
    assert.equal(r.streak, 1); assert.equal(r.firstToday, true); assert.equal(r.isNewBest, false);
    r = recordDaily(s, '2026-12-17', 20); s = r.state;
    assert.equal(r.streak, 1); assert.equal(r.best, 20); assert.equal(r.isNewBest, true); assert.equal(r.firstToday, false);
    r = recordDaily(s, '2026-12-17', 5); s = r.state;
    assert.equal(r.best, 20, 'the best of the day counts');
    r = recordDaily(s, '2026-12-18', 9); s = r.state;
    assert.equal(r.streak, 2); assert.equal(r.best, 9);
    assert.equal(currentStreak(s, '2026-12-19'), 2, 'still standing the next day before playing');
    assert.equal(currentStreak(s, '2026-12-20'), 0, 'a missed day ends it');
    r = recordDaily(s, '2026-12-21', 3);
    assert.equal(r.streak, 1); assert.equal(r.state.longest, 2);
});

test('a phone clock set backwards cannot change the streak', () => {
    const s = recordDaily(undefined, '2026-12-20', 10).state;
    const r = recordDaily(s, '2026-12-19', 30);
    assert.deepEqual(r.state, s);
});

test('daily progress is saved on this device only, and broken data starts fresh', () => {
    const storage = memoryStorage();
    const s = recordDaily(readDaily(storage), '2026-12-17', 7).state;
    assert.equal(writeDaily(storage, s), true);
    assert.deepEqual(readDaily(storage), s);
    storage.setItem(DAILY_KEY, '{nope');
    assert.equal(readDaily(storage).streak, 0);
    assert.equal(writeDaily({ setItem() { throw new Error('blocked'); } }, s), false);
});

test('home card and share line', () => {
    assert.equal(dailyCardText(undefined, '2026-12-18'), 'Daily #2 · Same balloons for everyone today');
    let s = recordDaily(undefined, '2026-12-17', 4).state;
    s = recordDaily(s, '2026-12-18', 31).state;
    assert.equal(dailyCardText(s, '2026-12-18'), 'Daily #2 · 2-day streak · Best today 31');
    assert.equal(dailyCardText(s, '2026-12-19'), 'Daily #3 · 2-day streak · Same balloons for everyone today');
    const share = dailyShareText({ key: '2026-12-18', score: 31, streak: 2 });
    assert.equal(share.url, DAILY_URL);
    assert.match(share.text, /^Blink Stop Daily #2\n🎈+ 31 popped\n🔥 2-day streak\nSame balloons for everyone today\. Beat me\?$/u);
    assert.doesNotMatch(dailyShareText({ key: '2026-12-18', score: 3, streak: 1 }).text, /streak/);
});
