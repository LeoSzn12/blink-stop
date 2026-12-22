// Links tapped inside Instagram, TikTok, Facebook and the like open in that app's own small
// browser, which usually has no camera. Saying "check permissions" there is a dead end.
const IN_APP = [[/Instagram/i, 'Instagram'], [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'], [/FBAN|FBAV|FB_IAB/i, 'Facebook'],
    [/Snapchat/i, 'Snapchat'], [/LinkedInApp/i, 'LinkedIn'], [/\bLine\//i, 'LINE'], [/Twitter/i, 'X']];
export function inAppBrowser(ua = globalThis.navigator?.userAgent || '') {
    return IN_APP.find(([pattern]) => pattern.test(ua))?.[1] || null;
}

export function cameraErrorMessage(error, { ua = globalThis.navigator?.userAgent || '', native = false } = {}) {
    const app = native ? null : inAppBrowser(ua);
    if (app && ['NotAllowedError', 'PermissionDeniedError', 'NoCameraApiError', 'NotFoundError', 'SecurityError'].includes(error?.name)) {
        const browser = /iPhone|iPad/i.test(ua) ? 'Safari' : 'Chrome';
        return `${app}'s built-in browser can't use the camera. Tap the menu (•••) and choose "Open in ${browser}", or type playblinkstop.com there.`;
    }
    switch (error?.name) {
        case 'NotAllowedError':
        case 'PermissionDeniedError':
            return native ? 'Blink Stop needs the camera to see your blinks. Turn on Camera for Blink Stop in Settings, then come back and tap Try again.'
                : /iPhone|iPad/i.test(ua) ? 'Camera permission is off. Tap the page menu next to the address, choose Website Settings, and set Camera to Allow. Then try again.'
                    : 'Camera permission is off. Tap the icon next to the address, allow the camera for this site, then try again.';
        case 'NotFoundError':
            return 'No camera found. Connect or enable a front-facing camera, then try again.';
        case 'NotReadableError':
            return 'Camera is in use by another app. Close the other app and try again.';
        case 'CameraStuckError':
            return "The camera didn't start. Close other apps that use it, then try again.";
        case 'NoCameraApiError':
            return "This browser can't use the camera. Open playblinkstop.com in Safari or Chrome.";
        case 'TrackerDownloadError':
            return "The eye tracker didn't finish downloading. Check your connection, then tap Try again.";
        case 'NoGraphicsError':
            return NO_GRAPHICS_MESSAGE;
        default:
            return 'Could not start the camera. Check permissions and try again.';
    }
}

// The eye tracker draws each camera frame with WebGL. Without it, MediaPipe shows a raw
// browser alert on every frame, so check first and explain it in plain words instead.
export const NO_GRAPHICS_MESSAGE = "This browser has its graphics turned off, so it can't track your eyes. Try Safari or Chrome, or turn on hardware acceleration.";
// Checked once: every check opens a graphics context, and phones allow only a few of those.
let graphicsSeen = false;
export function graphicsAvailable(doc = globalThis.document) {
    if (graphicsSeen && doc === globalThis.document) return true;
    try {
        const canvas = doc.createElement('canvas');
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
        if (gl && doc === globalThis.document) graphicsSeen = true;
        return !!gl;
    } catch {
        return false;
    }
}
export function noGraphicsError() {
    const error = new Error(NO_GRAPHICS_MESSAGE);
    error.name = 'NoGraphicsError';
    return error;
}
