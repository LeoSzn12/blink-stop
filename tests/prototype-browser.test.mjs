import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serveBuiltWeb } from './helpers/web-server.mjs';

// Synthetic video and landmarks exercise the actual UI/state flow. This does not
// establish physical-camera accuracy, sound comfort, or human reactions to scares.
test('Surprise consent, reward demo, portrait export and friend challenge work together', { timeout: 60000 }, async () => {
    const server = await serveBuiltWeb();
    let browser;
    try {
        browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        const errors = [], requests = [], warnings = [];
        page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()); });
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => requests.push(request.url()));
        await page.addInitScript(() => {
            const dateNow = Date.now.bind(Date);
            try { localStorage.setItem('blink_share', 'on'); } catch { /* about:blank */ } // the question has its own test
            window.testTimeOffset = 0;
            window.testBlink = false;
            Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
            Object.defineProperty(navigator, 'share', { configurable: true, value: async payload => {
                window.lastShare = { text: payload.text, name: payload.files?.[0]?.name, type: payload.files?.[0]?.type, size: payload.files?.[0]?.size };
            } });
            Date.now = () => dateNow() + window.testTimeOffset;
            Math.random = () => 0;
        });
        await page.route('**/vendor/face_mesh/face_mesh.js', route => route.fulfill({ contentType: 'text/javascript', body: `
            window.FaceMesh = class {
                setOptions() {} onResults(fn) { this.result = fn; } close() {}
                async send({ image }) {
                    const points = Array.from({ length: 468 }, () => ({ x: 0, y: 0, z: 0 }));
                    for (const eye of [[33,160,158,133,153,144], [362,385,387,263,373,380]]) {
                        const coords = [[.3,.3],[.32,.285],[.38,.285],[.4,.3],[.38,.315],[.32,.315]];
                        eye.forEach((index, i) => { points[index] = { x: coords[i][0], y: window.testBlink ? .3 + (coords[i][1] - .3) / 3 : coords[i][1], z: 0 }; });
                    }
                    this.result({ image, multiFaceLandmarks: [points] });
                }
            };` }));
        await page.goto(server.url);
        // Skins live on the game's own start screen now, not on the home screen.
        assert.equal(await page.locator('#menu-screen .skin-picker').count(), 0);
        assert.equal(await page.locator('#home-fab').isVisible(), false);
        // Surprise is hidden from the home screen for the holiday launch (challenge links still
        // open it). Show the hidden list here so the rest of the Surprise flow stays covered.
        assert.equal(await page.locator('#more-modes').isVisible(), false);
        await page.evaluate(() => { const more = document.getElementById('more-modes'); more.hidden = false; more.classList.remove('hidden'); });
        await page.locator('#more-modes > summary').click();
        await page.locator('[data-mode="SURPRISE"]').click();
        assert.equal(await page.locator('#surprise-sound').isChecked(), false);
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        await page.waitForTimeout(500); // Back ignores the second half of a double tap (TAP_GUARD_MS)
        await page.locator('#surprise-back-btn').click();
        assert.equal(await page.locator('.mode-selection').isVisible(), true);
        await page.locator('[data-mode="SURPRISE"]').click();
        if (process.env.PROTOTYPE_SCREENSHOTS) {
            await mkdir(process.env.PROTOTYPE_SCREENSHOTS, { recursive: true });
            await page.screenshot({ path: `${process.env.PROTOTYPE_SCREENSHOTS}/surprise-options.png`, fullPage: true });
        }
        // Sub-screens of home have their own Back, so the floating Home stays off the logo.
        assert.equal(await page.locator('#home-fab').isVisible(), false);
        assert.equal(await page.locator('#surprise-back-btn').isVisible(), true);
        await page.locator('#surprise-start-btn').click();
        // Pick your look over the live camera, right before the round.
        await page.locator('#skin-pick-screen').waitFor({ state: 'visible' });
        await page.locator('#skin-pick-screen [data-skin="CHRISTMAS"]').click();
        assert.equal(await page.evaluate(() => document.body.classList.contains('skin-christmas')), true);
        assert.equal(await page.locator('#skin-pick-screen [data-skin="CHRISTMAS"]').getAttribute('aria-checked'), 'true');
        assert.match(await page.evaluate(() => localStorage.getItem('blink_skin')), /^CHRISTMAS@\d{4}-\d{2}$/);
        assert.equal(await page.locator('#skin-pick-mode').innerText(), 'Surprise');
        if (process.env.PROTOTYPE_SCREENSHOTS) await page.screenshot({ path: `${process.env.PROTOTYPE_SCREENSHOTS}/pick-your-look.png` });
        await page.locator('#skin-pick-play').click();
        console.log('Prototype: opt-in/start clicked');
        try {
            await page.locator('#game-hud').waitFor({ state: 'visible', timeout: 10000 });
        } catch (error) {
            console.log('Calibration failure:', await page.evaluate(() => ({
                width:document.querySelector('video').videoWidth,height:document.querySelector('video').videoHeight,
                status:document.querySelector('#calibration-status').textContent,
                cameraError:document.querySelector('#camera-error').textContent,
            })), errors, warnings.slice(-5));
            throw error;
        }
        console.log('Prototype: calibrated with synthetic input');
        await page.evaluate(() => { window.testTimeOffset = 15000; });
        await page.locator('#surprise-overlay').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#home-btn').isVisible(), true);
        await page.locator('#surprise-overlay').waitFor({ state: 'hidden' });
        console.log('Prototype: bounded interruption completed');
        await page.evaluate(() => { window.testTimeOffset = 30000; });
        await page.locator('#game-over-screen').waitFor({ state: 'visible' });
        console.log('Prototype: 30-second win');
        assert.equal(await page.locator('#final-score-val').innerText(), '30.00s');
        await page.waitForFunction(() => document.querySelector('#selfie-preview').naturalWidth > 0); // drawn just after the result shows
        // Framed holiday photo is shared as a JPEG file where the browser can share files.
        assert.equal(await page.locator('#selfie-preview').evaluate(img => [img.naturalWidth, img.naturalHeight].join('x')), '1080x1350');
        // Every way to share lives behind one Share button.
        await page.locator('#share-open-btn').click();
        await page.locator('#selfie-btn').click();
        const photo = await page.evaluate(() => window.lastShare);
        assert.equal(photo.name, 'blink-stop-photo.jpg');
        assert.equal(photo.type, 'image/jpeg');
        assert.ok(photo.size > 10000);
        await page.locator('#share-close-btn').click();
        assert.equal(await page.locator('#share-sheet').isVisible(), false);
        await page.locator('#top-scores > summary').click();
        await page.locator('#player-name-input').fill('TEST');
        await page.locator('#save-score-btn').click();
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('blink_lb_SURPRISE'))[0].score), 30);
        // Version 1.0 hides the bonus theme demo; its code is kept and still checked here.
        assert.equal(await page.locator('#demo-bonus-btn').isVisible(), false);
        assert.equal(await page.locator('#demo-menu-btn').isVisible(), false);
        await page.evaluate(() => { const btn = document.querySelector('#demo-bonus-btn'); btn.hidden = false; btn.classList.remove('hidden'); });
        await page.locator('#demo-bonus-btn').click();
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        assert.equal(await page.locator('#demo-claim-btn').isEnabled(), false);
        assert.equal(await page.locator('.output_canvas').evaluate(el => getComputedStyle(el).visibility), 'hidden');
        await page.locator('#demo-skip-btn').click();
        assert.equal(await page.locator('#game-over-screen').isVisible(), true);
        assert.equal(await page.evaluate(() => document.body.classList.contains('theme-demo')), false);
        await page.locator('#demo-bonus-btn').click();
        if (process.env.PROTOTYPE_SCREENSHOTS) {
            await page.screenshot({ path: `${process.env.PROTOTYPE_SCREENSHOTS}/reward-demo.png`, fullPage: true });
        }
        await page.waitForFunction(() => !document.querySelector('#demo-claim-btn').disabled);
        await page.locator('#demo-claim-btn').click();
        assert.equal(await page.evaluate(() => document.body.classList.contains('theme-demo')), true);
        assert.equal(await page.evaluate(() => localStorage.getItem('blink_theme_demo')), null);
        assert.equal(await page.locator('#final-score-val').innerText(), '30.00s');
        // Full social loop: card export, friend handoff, malformed input, imported
        // Precision target, actual blink, and comparison. No remote game backend.
        await page.locator('#share-open-btn').click();
        assert.equal(await page.locator('#social-result').isVisible(), true);
        await page.locator('#share-card-btn').click();
        const shared = await page.evaluate(() => window.lastShare);
        assert.equal(shared.name, 'blink-stop-challenge.png');
        assert.equal(shared.type, 'image/png');
        assert.ok(shared.size > 10000);
        assert.match(shared.text, /Surprise: 30.00s/);
        assert.equal(await page.locator('#score-card').evaluate(img => img.naturalWidth), 1080);
        assert.equal(await page.locator('#score-card').evaluate(img => img.naturalHeight), 1920);
        const downloadReady = page.waitForEvent('download');
        await page.locator('#save-card-btn').click();
        assert.equal((await downloadReady).suggestedFilename(), 'blink-stop-challenge.png');
        if (process.env.PROTOTYPE_SCREENSHOTS) {
            const url = await page.locator('#score-card').getAttribute('src');
            await writeFile(`${process.env.PROTOTYPE_SCREENSHOTS}/challenge-card.png`, Buffer.from(url.split(',')[1], 'base64'));
            await page.screenshot({ path: `${process.env.PROTOTYPE_SCREENSHOTS}/social-result.png`, fullPage: true });
        }
        await page.locator('#share-close-btn').click();
        // Surprise is switched off: handing it to a friend, or opening an old link, plays Don't Blink.
        await page.goto(`${server.url}#challenge=BS1-S-0-30000`);
        await page.reload();
        assert.match(await page.locator('#challenge-banner-line').innerText(), /30\.00s in Don't Blink/);
        await page.locator('#challenge-banner-play').click();
        await page.locator('#game-hud').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#surprise-options').isVisible(), false);
        page.once('dialog', dialog => dialog.accept());
        await page.locator('#home-btn').click();
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        await page.locator('.challenge-entry summary').click();
        await page.locator('#challenge-input').fill('BS1-E-0-99999999');
        await page.locator('#challenge-form button').click();
        assert.match(await page.locator('#challenge-status').innerText(), /Invalid/);
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        await page.goto(`${server.url}#challenge=garbage`);
        await page.waitForFunction(() => document.querySelector('#challenge-status').textContent.includes('Invalid challenge link'));
        assert.match(await page.locator('#challenge-status').innerText(), /Invalid challenge link/);
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        await page.goto(`${server.url}#challenge=BS1-P-10-5000`);
        await page.waitForFunction(() => document.querySelector('#challenge-input').value === 'BS1-P-10-5000');
        assert.equal(await page.locator('#challenge-input').inputValue(), 'BS1-P-10-5000');
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        assert.match(await page.locator('#challenge-banner-title').innerText(), /Beat 5\.000s off 10s/);
        await page.locator('#challenge-banner-play').click();
        assert.equal(await page.locator('#challenge-banner').isVisible(), false);
        await page.locator('#game-hud').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#target-display .digital-text-sm').innerText(), '10.00s');
        assert.equal(await page.locator('#challenge-hud-value').innerText(), '5.000s off');
        await page.evaluate(() => { window.testTimeOffset += 10000; window.testBlink = true; });
        await page.locator('#game-over-screen').waitFor({ state: 'visible' });
        assert.match(await page.locator('#challenge-caption').inputValue(), /Precision: .*s off.*Target 10s/);
        assert.match(await page.locator('#challenge-outcome').innerText(), /Challenge beaten/);
        await page.evaluate(() => { window.testBlink = false; });
        await page.locator('#friend-turn-btn').click();
        await page.locator('#game-hud').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#target-display .digital-text-sm').innerText(), '10.00s');
        page.once('dialog', dialog => dialog.accept());
        await page.locator('#home-btn').click();
        assert.equal(await page.evaluate(() => document.querySelector('.input_video').srcObject), null);
        assert.equal(await page.locator('#social-result').isVisible(), false);
        assert.equal(await page.locator('#challenge-caption').inputValue(), '');
        assert.equal(await page.locator('#challenge-input').inputValue(), '');
        assert.equal(requests.every(url => url.startsWith(server.url)), true, 'prototype must not contact an advertiser');
        assert.deepEqual(errors, []);
    } finally {
        if (browser) await browser.close();
        await server.close();
    }
});
