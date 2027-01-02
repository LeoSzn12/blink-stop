import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createShareGate, mayShare, readYear, SHARE_KEY } from '../src/shareGate.mjs';
import { clearStoredGameData } from '../src/localData.mjs';

const now = new Date(2027, 5, 1);
function setup({ saved = null, app } = {}) {
    const els = new Map(), kept = new Map(saved ? [[SHARE_KEY, saved]] : []);
    const el = key => {
        if (!els.has(key)) {
            const classes = new Set(key === 'age-sheet' || key === 'age-done' ? ['hidden'] : []), on = new Map();
            els.set(key, { value: '', textContent: '', on, focus() {}, querySelectorAll: () => [], addEventListener: (type, fn) => on.set(type, fn),
                classList: { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x), toggle: (x, force) => (force ? classes.add(x) : classes.delete(x)) } });
        }
        return els.get(key);
    };
    const store = { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: key => kept.delete(key) };
    const gate = createShareGate({ store, doc: { getElementById: el, body: el('body') }, app, now: () => now });
    const answer = year => { el('age-year').value = year; el('age-form').on.get('submit')({ preventDefault() {} }); };
    return { gate, el, kept, store, answer, open: () => !el('age-sheet').classList.contains('hidden') };
}
const phone = check => ({ isNativePlatform: () => true, isPluginAvailable: name => name === 'AgeRange', Plugins: { AgeRange: { check } } });
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('a birth year counts as 13 only when this year\'s birthday can\'t matter', () => {
    assert.equal(mayShare(2014, now), false, 'could still be 12');
    assert.equal(mayShare(2013, now), true);
    assert.equal(mayShare(2020, now), false);
    assert.equal(readYear(' 1990 ', now), 1990);
    for (const wrong of ['', '90', '199o', '2028', '1850', '19900', null]) assert.equal(readYear(wrong, now), null, String(wrong));
});

test('the first share waits for the answer, then happens in the same tap, and is never asked again', () => {
    const { gate, kept, answer, open } = setup();
    let shared = 0;
    const press = gate.when(() => { shared++; });
    press();
    assert.deepEqual([open(), shared], [true, 0]);
    answer('19');
    assert.deepEqual([open(), shared, kept.size], [true, 0, 0], 'half a year is not an answer');
    answer('1990');
    assert.deepEqual([open(), shared], [false, 1]);
    press();
    assert.deepEqual([open(), shared], [false, 2]);
    assert.deepEqual([...kept], [[SHARE_KEY, 'on']], 'the year itself is not kept');
});

test('a younger answer turns sharing off for good, and closing without an answer changes nothing', () => {
    const first = setup();
    let shared = 0;
    const press = first.gate.when(() => { shared++; });
    press(); first.el('age-cancel-btn').on.get('click')();
    assert.equal(first.gate.state, 'ask');
    press(); first.answer('2018');
    assert.equal(first.el('age-year').value, '', 'the year is wiped from the page');
    assert.equal(first.el('age-done').classList.contains('hidden'), false);
    first.el('age-done-btn').on.get('click')();
    press();
    assert.deepEqual([first.open(), shared, first.gate.state], [false, 0, 'off']);
    assert.deepEqual([...first.kept], [[SHARE_KEY, 'off']]);
    assert.equal(first.el('body').classList.contains('sharing-off'), true);
    const back = setup({ saved: 'off' });
    back.gate.when(() => { shared++; })();
    assert.deepEqual([back.open(), shared], [false, 0], 'coming back later does not ask again');
    clearStoredGameData(back.store);
    assert.equal(back.kept.size, 0, 'Clear Local Data removes it');
});

test('the phone\'s own answer is used while the app is open and never saved; the stricter answer wins', async () => {
    let shared = 0;
    const run = async (range, saved) => {
        const s = setup({ saved, app: phone(async () => ({ range })) });
        s.gate.when(() => { shared++; })();
        assert.equal(shared, 0, 'waits for the phone');
        await settle();
        const result = [s.gate.state, shared, s.open(), s.kept.get(SHARE_KEY)];
        shared = 0;
        return result;
    };
    assert.deepEqual(await run('over'), ['on', 1, false, undefined]);
    assert.deepEqual(await run('under'), ['off', 0, false, undefined]);
    assert.deepEqual(await run('under', 'on'), ['off', 0, false, 'on']);
    assert.deepEqual(await run('over', 'off'), ['off', 0, false, 'off']);
    assert.deepEqual(await run('none'), ['ask', 0, true, undefined], 'no answer: the game asks');
    const broken = setup({ app: phone(async () => { throw new Error('not available'); }) });
    await settle();
    assert.equal(broken.gate.state, 'ask');
});

test('every button that can share goes through the question', () => {
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), social = readFileSync(new URL('../src/social.mjs', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    for (const start of ["clipBtn.addEventListener('click', ", "dareBtn?.addEventListener('click', ", "getElementById('share-open-btn').addEventListener('click', ", "\nshareBtn.addEventListener('click', ",
        "quickShareBtn?.addEventListener('click', ", "selfieBtn.addEventListener('click', ", "dailyShareBtn?.addEventListener('click', ", "partyReelBtn.addEventListener('click', "]) {
        assert.ok(main.includes(`${start}shareGate.when(`), start);
    }
    for (const id of ['share-card-btn', 'save-card-btn']) assert.ok(social.includes(`el('${id}').addEventListener('click', shareGate.when(`), id);
    for (const id of ['dare-friend-btn', 'share-open-btn', 'quick-share', 'share-sheet', 'daily-share-btn', 'party-reel-btn']) assert.ok(css.includes(`.sharing-off #${id}`), id);
});
