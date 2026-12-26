import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { serveBuiltWeb } from './helpers/web-server.mjs';

const shots = process.env.LAYOUT_SCREENSHOTS || null;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function phone(run) {
    const server = await serveBuiltWeb();
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
        args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'] });
    try {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
        const page = await context.newPage(), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await run(page, server.url, context);
        assert.deepEqual(errors, []);
    } finally { await browser.close(); await server.close(); }
}

// Every home button that opens a menu, and that menu. The second tap must not close it again.
test('a quick double tap opens a menu and leaves it open', { timeout: 60000 }, async () => phone(async (page, url) => {
    await page.route('**/vendor/face_mesh/**', route => route.abort());
    await page.goto(url);
    for (const [button, menu, back] of [['[data-mode="OLYMPICS"]', '#olympics-options', '#olympics-back-btn'], ['[data-mode="PARTY"]', '#party-options', '#party-back-btn'], ['#scoreboard-btn', '#scoreboard-options', '#scoreboard-back-btn']]) {
        const box = await page.locator(button).first().boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
        await page.touchscreen.tap(x, y); await sleep(150); await page.touchscreen.tap(x, y); await sleep(700);
        assert.equal(await page.locator(menu).isVisible(), true, `${menu} is still open`);
        await page.locator(back).click();
        assert.equal(await page.locator('.mode-selection').isVisible(), true, `one real tap on Back leaves ${menu}`);
        await page.evaluate(() => scrollTo(0, 0));
    }
}));

test('a slow first visit shows how much of the eye tracker has arrived, and downloads it once', { timeout: 120000 }, async () => phone(async (page, url, context) => {
    const asked = [];
    page.on('request', request => { if (/\.wasm|\.data/.test(request.url())) asked.push(path.basename(request.url())); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: 1200000, uploadThroughput: 100000 });
    await page.goto(url);
    await page.locator('[data-mode="BALLOON"]').first().click();
    await page.locator('#loading-bar').waitFor({ state: 'visible' });
    const seen = [];
    let shot = false;
    while (await page.locator('#loading-bar').isVisible() && seen.length < 400) {
        seen.push(Number(await page.locator('#loading-bar').getAttribute('aria-valuenow')));
        if (!shot && shots && seen.at(-1) > 40) { shot = true; await mkdir(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, 'loading-bar.png') }); }
        await sleep(150);
    }
    assert.ok(new Set(seen).size >= 5, `the bar moves: ${seen}`);
    assert.deepEqual(seen, [...seen].sort((a, b) => a - b), 'and never goes back');
    await page.locator('#skin-pick-screen').waitFor({ state: 'visible', timeout: 60000 });
    assert.equal(asked.filter(name => name.endsWith('.wasm')).length, 1, `one engine download: ${asked}`);
    assert.equal(await page.evaluate(() => /\[native code\]/.test(window.fetch.toString())), true, 'the page gets its own fetch back');
}));
