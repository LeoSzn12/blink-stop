import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serveBuiltWeb } from './helpers/web-server.mjs';

// Exercise the deployed payload with real service-worker caching and MediaPipe WASM.
// No camera permission or real camera frames are used.
test('offline reload loads versioned scripts, styles, policies, and the inference model', { timeout: 60000 }, async () => {
    const server = await serveBuiltWeb(); // with the live site's security headers
    let browser;
    try {
        browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
        const context = await browser.newContext();
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const url = server.url;
        await page.goto(url);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
        await page.reload();
        assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true);
        // Only the engine build this browser uses is saved, not both.
        const saved = await page.evaluate(async () => (await (await caches.open('blink-stop-model-v1')).keys()).map(r => new URL(r.url).pathname));
        assert.equal(saved.filter(name => name.endsWith('.wasm')).length, 1, saved.join(', '));
        await context.setOffline(true);
        await page.reload();
        assert.equal(await page.locator('.mode-btn').count(), 19); // Safecracker and Two Heads make 19
        // The daily card text is filled in by daily.mjs, so it proves that module loaded offline.
        assert.match(await page.locator('#daily-card').innerText(), /#\d+/);
        assert.equal(await page.locator('.mode-selection').evaluate(el => getComputedStyle(el).display), 'flex');
        // Back must respond: this proves main.js and its imports actually executed offline.
        await page.locator('[data-mode="OLYMPICS"]').click();
        await page.waitForTimeout(500);
        await page.locator('[data-mode="PRECISION"]').click();
        await page.waitForTimeout(500); // Back ignores the second half of a double tap (TAP_GUARD_MS)
        await page.locator('#precision-back-btn').click();
        assert.equal(await page.locator('#olympics-options').isVisible(), true);
        await page.waitForFunction(() => typeof FaceMesh === 'function'); // main.js adds the tracker's script itself
        const result = await page.evaluate(async () => {
            const mesh = new FaceMesh({ locateFile: file => `vendor/face_mesh/${file}` });
            mesh.setOptions({ maxNumFaces: 1, refineLandmarks: false });
            let received = false;
            mesh.onResults(() => { received = true; });
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 64;
            canvas.getContext('2d').fillRect(0, 0, 64, 64);
            await mesh.send({ image: canvas });
            await mesh.close();
            return received;
        });
        assert.equal(result, true, 'bundled inference graph and WASM must run offline');
        await page.locator('a[href="privacy.html"]').click();
        await page.waitForURL('**/privacy.html');
        assert.equal(await page.locator('h1').innerText(), 'Privacy Policy');
        await page.getByRole('link', { name: 'Support', exact: true }).click();
        await page.waitForURL('**/support.html');
        await page.evaluate(() => {
            localStorage.setItem('blink_lb_CLASSIC', 'test-only scores');
            localStorage.setItem('blink_theme_purple', 'true');
            localStorage.setItem('unrelated-test-key', 'keep');
        });
        page.on('dialog', dialog => dialog.accept());
        await page.locator('#clear-local-data').click();
        await page.waitForFunction(() => document.getElementById('clear-status').textContent.includes('cleared'));
        assert.deepEqual(await page.evaluate(() => [localStorage.getItem('blink_lb_CLASSIC'),
            localStorage.getItem('blink_theme_purple'), localStorage.getItem('unrelated-test-key')]), [null, null, 'keep']);
        await page.getByRole('link', { name: 'Terms of Use', exact: true }).click();
        await page.waitForURL('**/tos.html');
        assert.match(await page.locator('main').innerText(), /Nova Acquisitions LLC/);
        assert.deepEqual(errors, []);
    } finally {
        if (browser) await browser.close();
        await server.close();
    }
});
