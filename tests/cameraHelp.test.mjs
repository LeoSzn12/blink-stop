import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraErrorMessage, inAppBrowser, graphicsAvailable, noGraphicsError } from '../src/cameraHelp.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

test('a denied camera says where the switch is on this kind of device', () => {
    const denied = { name: 'NotAllowedError' };
    assert.match(cameraErrorMessage(denied, { ua: ANDROID }), /camera permission is off.*icon next to the address/i);
    assert.match(cameraErrorMessage(denied, { ua: `${IPHONE} Version/19.1 Mobile/15E148 Safari/604.1` }), /camera permission is off.*Website Settings/i);
    const app = cameraErrorMessage(denied, { ua: IPHONE, native: true });
    assert.match(app, /Settings/);
    assert.doesNotMatch(app, /site|address|Safari|browser/i, 'the app has no address bar to point at');
});

test("a link opened inside another app's browser is sent to a real browser", () => {
    const denied = { name: 'NotAllowedError' };
    assert.equal(inAppBrowser(`${IPHONE} Mobile/15E148 Instagram 412.0.0`), 'Instagram');
    assert.equal(inAppBrowser(`${ANDROID} musical_ly_2022803040`), 'TikTok');
    assert.equal(inAppBrowser(ANDROID), null);
    assert.match(cameraErrorMessage(denied, { ua: `${IPHONE} Instagram 412.0.0` }), /Instagram's.*Open in Safari/);
    assert.match(cameraErrorMessage({ name: 'NoCameraApiError' }, { ua: `${ANDROID} [FBAN/FB4A]` }), /Facebook's.*Open in Chrome/);
});

test('a stuck camera and an unfinished download each say what to do', () => {
    assert.match(cameraErrorMessage({ name: 'CameraStuckError' }), /didn't start.*close other apps/i);
    assert.match(cameraErrorMessage({ name: 'TrackerDownloadError' }), /connection/i);
});

test('camera missing or occupied has distinct actionable recovery', () => {
    assert.match(cameraErrorMessage({ name: 'NotFoundError' }), /camera found/i);
    assert.match(cameraErrorMessage({ name: 'NotReadableError' }), /another app/i);
});

test('a browser without WebGL gets a plain message, not a raw alert', () => {
    const doc = context => ({ createElement: () => ({ getContext: name => (context === name ? {} : null) }) });
    assert.equal(graphicsAvailable(doc(null)), false);
    assert.equal(graphicsAvailable(doc('webgl')), true);
    assert.equal(graphicsAvailable(doc('webgl2')), true);
    assert.equal(graphicsAvailable({ createElement: () => { throw new Error('no canvas'); } }), false);
    const message = cameraErrorMessage(noGraphicsError());
    assert.match(message, /graphics turned off/i);
    assert.doesNotMatch(message, /WebGL|canvas/i);
});
