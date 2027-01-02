import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { serveBuiltWeb } from './helpers/web-server.mjs';

// Plays real rounds with a made-up face, then presses everything that can share, the hidden
// buttons too. Nothing may leave the page until somebody 13 or older has answered, on the
// website and in the phone app (whose share sheet is replaced by a list of what it was given).
const shots = process.env.LAYOUT_SCREENSHOTS ? path.join(process.env.LAYOUT_SCREENSHOTS, 'sharing') : null;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SHARE_BUTTONS = ['dare-friend-btn', 'share-open-btn', 'quick-share-btn', 'clip-btn', 'selfie-btn', 'share-btn', 'share-card-btn', 'save-card-btn', 'daily-share-btn', 'party-reel-btn'];

const tracker = `window.FaceMesh = class {
    setOptions() {} onResults(fn) { this.result = fn; } close() {}
    async send({ image }) {
        const points = Array.from({ length: 468 }, () => ({ x: .5, y: .4, z: 0 }));
        points[10] = { x: .5, y: .14, z: 0 }; points[152] = { x: .5, y: .66, z: 0 };
        points[234] = { x: .33, y: .38, z: 0 }; points[454] = { x: .67, y: .38, z: 0 };
        [[33,160,158,133,153,144], [362,385,387,263,373,380]].forEach((eye, side) => {
            const x0 = side ? .52 : .38, coords = [[0,.3],[.02,.285],[.08,.285],[.1,.3],[.08,.315],[.02,.315]];
            eye.forEach((index, i) => { points[index] = { x: x0 + coords[i][0], y: .3 + (coords[i][1] - .3) * (window.testEye ?? 1), z: 0 }; });
        });
        this.result({ image, multiFaceLandmarks: [points] });
    }
};`;
const nativeBridge = `export const Capacitor = window.Capacitor;
export const Share = { share: async data => { window.sent.push({ via: 'app', ...data }); } };
export const Directory = { Cache: 'CACHE' };
export const Filesystem = { writeFile: async ({ path }) => ({ uri: 'file:///' + path }), deleteFile: async () => {} };
export const Haptics = new Proxy({}, { get: () => async () => {} });
export const ImpactStyle = {}; export const NotificationType = {};`;

async function open(browser, server, { app = false, range } = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, acceptDownloads: true });
    const page = await context.newPage(), errors = [], requests = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url() + (request.postData() || '')));
    await page.addInitScript(({ app, range }) => {
        window.sent = []; window.testEye = 1;
        try { if (!localStorage.getItem('blink_line')) localStorage.setItem('blink_line', '0.78'); } catch { /* about:blank */ }
        const record = via => async data => { window.sent.push({ via, text: data?.text ?? data, file: data?.files?.[0]?.name, tap: navigator.userActivation?.isActive }); };
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: record('browser') });
        if (navigator.clipboard) navigator.clipboard.writeText = record('clipboard');
        HTMLAnchorElement.prototype.click = function () { window.sent.push({ via: 'download', file: this.download }); };
        if (app) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: name => name === 'AgeRange' && !!range, Plugins: { AgeRange: { check: async () => ({ range }) } } };
    }, { app, range });
    await page.route('**/vendor/face_mesh/face_mesh.js', route => route.fulfill({ contentType: 'text/javascript', body: tracker }));
    if (app) await page.route('**/vendor/native.js', route => route.fulfill({ contentType: 'text/javascript', body: nativeBridge }));
    const t = {
        page, errors, requests, context,
        shot: async (name, options = {}) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), ...options }); },
        visible: selector => page.locator(selector).isVisible(),
        sent: () => page.evaluate(() => window.sent.splice(0)),
        saved: () => page.evaluate(() => localStorage.getItem('blink_share')),
        async play(start) {
            await sleep(500);
            await start();
            await page.locator('#skin-pick-screen').waitFor({ state: 'visible' });
            await page.locator('#skin-pick-play').click();
            await t.blinkOut();
        },
        async blinkOut() {
            await page.locator('#game-hud').waitFor({ state: 'visible' });
            await sleep(1500);
            await page.evaluate(() => { window.testEye = .12; });
            await sleep(250);
            await page.evaluate(() => { window.testEye = 1; });
            await page.locator('#game-over-screen').waitFor({ state: 'visible' });
            await page.waitForFunction(() => document.querySelector('#selfie-preview').naturalWidth > 0);
        },
        // Presses every share button, hidden and resting ones included, as a script would.
        async pressAll() {
            for (const id of SHARE_BUTTONS) {
                await page.evaluate(id => { const button = document.getElementById(id); button.disabled = false; button.click(); }, id);
                await sleep(60);
            }
            await sleep(400);
            return t.sent();
        },
        async answer(year) { await page.locator('#age-year').fill(year); await page.locator('#age-continue-btn').click(); },
    };
    await page.goto(server.url);
    return t;
}
async function nothingShared(t, where) {
    assert.deepEqual(await t.pressAll(), [], `${where}: nothing may be shared`);
    assert.equal(await t.visible('#age-sheet'), false, `${where}: and it doesn't ask again`);
    for (const id of SHARE_BUTTONS) assert.equal(await t.visible(`#${id}`), false, `${where}: ${id} is not on screen`);
}

test('sharing waits for a birth year and stays off for anyone who may be under 13', { timeout: 400000 }, async () => {
    const server = await serveBuiltWeb();
    if (shots) await mkdir(shots, { recursive: true });
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
    try {
        for (const app of [false, true]) {
            const name = app ? 'app' : 'site', t = await open(browser, server, { app }), { page } = t;
            if (!app) await t.shot('home', { fullPage: true });
            const classic = () => page.locator('[data-mode="BALLOON"]').waitFor({ state: 'visible' }).then(() => page.evaluate(() => document.querySelector('[data-mode="CLASSIC"]').click()));
            await t.play(classic);
            await t.shot(`${name}-1-results-before`, { fullPage: true });
            // Every way in asks first, and closing the question shares nothing.
            for (const id of ['dare-friend-btn', 'share-open-btn', 'quick-share-btn']) {
                await page.waitForFunction(id => !document.getElementById(id).disabled, id);
                await page.locator(`#${id}`).click();
                assert.equal(await t.visible('#age-sheet'), true, id);
                await page.keyboard.press('Escape');
                assert.equal(await t.visible('#age-sheet'), false);
            }
            assert.deepEqual(await t.sent(), []);
            assert.equal(await t.saved(), null);
            assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('selfie-preview')).pointerEvents), 'none', 'no long press menu on the photo');
            await page.locator('#dare-friend-btn').click();
            await sleep(450);
            await t.shot(`${name}-2-question`);
            await t.answer('20');
            assert.match(await page.locator('#age-status').innerText(), /four digits/);
            await t.answer(String(new Date().getFullYear() - 8));
            await sleep(100);
            await t.shot(`${name}-3-under-13`);
            assert.equal(await t.visible('#age-form'), false);
            await page.locator('#age-done-btn').click();
            assert.equal(await t.saved(), 'off');
            await sleep(300);
            await t.shot(`${name}-4-results-under-13`, { fullPage: true });
            await nothingShared(t, `${name} results`);
            assert.equal(await t.visible('#restart-btn'), true);
            assert.equal(await t.visible('#friend-turn-btn'), true, 'passing the phone is not sharing');

            // A friend's link still plays, and sending it back stays off.
            await page.goto('about:blank');
            await page.goto(`${server.url}#challenge=BS1-C-0-900`);
            await page.locator('#challenge-banner-play').click();
            await t.blinkOut();
            await nothingShared(t, `${name} friend's link`);

            // The daily, with its own share button.
            await page.goto('about:blank');
            await page.goto(server.url);
            await t.play(() => page.locator('[data-mode="DAILY_POP"]').click()).catch(async error => { if (!(await t.visible('#game-over-screen'))) throw error; });
            await page.locator('#daily-box').waitFor({ state: 'visible', timeout: 60000 });
            await nothingShared(t, `${name} daily`);

            // Pass the Phone ends with everyone's pictures in one.
            await page.goto('about:blank');
            await page.goto(server.url);
            await sleep(500);
            await page.locator('[data-mode="PARTY"]').click();
            await sleep(500);
            await page.locator('input[name="party-game"][value="CLASSIC"]').check();
            await page.locator('#party-names').fill('Ana\nBen');
            await page.locator('#party-start-btn').click();
            for (const turn of [1, 2]) {
                await page.locator('#party-go-btn').click();
                await t.blinkOut();
                await nothingShared(t, `${name} party turn ${turn}`);
                await page.locator('#party-next-btn').click();
            }
            if (await t.visible('#party-skip-btn')) await page.locator('#party-skip-btn').click();
            await page.waitForFunction(() => /caught-blinking/.test(document.getElementById('party-reel-status').textContent));
            await t.shot(`${name}-5-party-under-13`, { fullPage: true });
            await nothingShared(t, `${name} party winner`);

            // A grown-up can have the question asked again; scores stay.
            await page.goto(`${server.url}support.html`);
            const scores = await page.evaluate(() => localStorage.getItem('blink_best_CLASSIC'));
            await page.locator('#ask-again-answer').fill('1');
            await page.locator('#ask-again-btn').click();
            assert.equal(await t.saved(), 'off', 'a wrong sum changes nothing');
            const [a, b] = (await page.locator('#ask-again-sum').innerText()).split('×').map(Number);
            await page.locator('#ask-again-answer').fill(String(a * b));
            if (!app) await t.shot('support-parents', { fullPage: true });
            await page.locator('#ask-again-btn').click();
            assert.equal(await t.saved(), null);
            assert.equal(await page.evaluate(() => localStorage.getItem('blink_best_CLASSIC')), scores);

            // An older answer shares in the same tap, and is not asked again.
            await page.goto(server.url);
            await t.play(classic);
            await page.locator('#dare-friend-btn').click();
            await t.answer('1990');
            await sleep(300);
            const first = await t.sent();
            assert.equal(first.length, 1);
            assert.equal(first[0].via, app ? 'app' : 'browser');
            if (!app) assert.equal(first[0].tap, true, 'the browser still counts it as a tap');
            await page.locator('#share-open-btn').click();
            assert.equal(await t.visible('#age-sheet'), false);
            await page.locator('#selfie-btn').click();
            await sleep(300);
            assert.equal((await t.sent()).length, 1);
            await page.reload();
            assert.equal(await t.saved(), 'on');

            const kept = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
            assert.doesNotMatch(kept, /1990|"20(1|2)\d"/, 'no birth year is kept');
            assert.ok(t.requests.every(url => url.startsWith(server.url) || /^(blob|data|about):/.test(url)), 'nothing goes to another site');
            assert.ok(t.requests.every(url => !/1990/.test(url)), 'no birth year is sent');
            assert.deepEqual(t.errors, []);
            await t.context.close();
        }

        // The phone already knows: under 13 is off without a question, 13 and older just shares.
        for (const range of ['under', 'over']) {
            const t = await open(browser, server, { app: true, range });
            await t.play(() => t.page.evaluate(() => document.querySelector('[data-mode="CLASSIC"]').click()));
            if (range === 'under') await nothingShared(t, 'phone says under 13');
            else {
                await t.page.locator('#dare-friend-btn').click();
                await sleep(300);
                assert.equal((await t.sent()).length, 1);
                assert.equal(await t.visible('#age-sheet'), false);
            }
            assert.equal(await t.saved(), null, 'the phone\'s answer is not saved');
            assert.deepEqual(t.errors, []);
            await t.context.close();
        }

        // The question fits a small phone, a phone on its side and large text.
        for (const [width, height, zoom] of [[320, 568, 1], [667, 375, 1], [390, 844, 1.3]]) {
            const page = await browser.newPage({ viewport: { width, height } });
            await page.goto(server.url);
            await page.evaluate(zoom => { document.documentElement.style.fontSize = `${zoom * 100}%`; document.getElementById('age-sheet').classList.remove('hidden'); }, zoom);
            await sleep(500);
            for (const id of ['age-year', 'age-continue-btn', 'age-cancel-btn']) {
                await page.locator(`#${id}`).scrollIntoViewIfNeeded();
                const box = await page.locator(`#${id}`).boundingBox();
                assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height, `${id} at ${width}x${height}: ${JSON.stringify(box)}`);
            }
            if (shots) await page.screenshot({ path: path.join(shots, `question-${width}x${height}.png`) });
            await page.close();
        }
        if (shots) for (const name of ['tos', 'privacy', 'how-to-play']) {
            const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
            await page.goto(`${server.url}${name}.html`);
            await page.screenshot({ path: path.join(shots, `page-${name}.png`), fullPage: true });
            await page.close();
        }
    } finally {
        await browser.close();
        await server.close();
    }
});
