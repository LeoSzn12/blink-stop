// Aiming with your head, for Sharpeye. The eye tracker already follows the whole face, so the
// scope follows which way the nose points between the two sides of the face. That barely changes
// when the phone wobbles or the face slides across the picture, only when the head turns.
// Measured on the real tracker with a drawn head (December 2026): about 0.017 of a face width a
// degree sideways and 0.011 up and down; a phone wobbling in the hand moves the face's place in
// the picture four times as much. Closing the eyes pulls the nose by up to 0.04 for as long as
// they are shut, so the aim stands still through a blink and a shot uses where it was before.

export const GAIN_X = 2.2;   // 13 degrees to either side reach the edge of the screen
export const GAIN_Y = 2.9;   // about 9 degrees up or down reach the shelves
export const REACH = { left: 0.03, right: 0.97, top: 0.15, bottom: 0.9 };
const START = { x: 0.5, y: 0.5 };
const NOSE = [1, 4, 5, 45, 275], SIDE_A = [234, 93, 127], SIDE_B = [454, 323, 356];

// { x, y }: the nose's place between the sides of the face, in face widths, along the face's own
// axes, so leaning the head changes nothing. null when any point is missing.
export function measurePose(landmarks, width = 1, height = 1) {
    const mean = list => {
        let x = 0, y = 0, z = 0;
        for (const i of list) {
            const p = landmarks?.[i];
            if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
            x += p.x * width; y += p.y * height; z += (Number.isFinite(p.z) ? p.z : 0) * width;
        }
        return { x: x / list.length, y: y / list.length, z: z / list.length };
    };
    const nose = mean(NOSE), a = mean(SIDE_A), b = mean(SIDE_B);
    if (!nose || !a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y, flat = Math.hypot(dx, dy), size = Math.hypot(flat, b.z - a.z);
    if (!(flat > 0)) return null;
    const ux = dx / flat, uy = dy / flat, ox = nose.x - (a.x + b.x) / 2, oy = nose.y - (a.y + b.y) / 2;
    return { x: (ox * ux + oy * uy) / size, y: (oy * ux - ox * uy) / size };
}

// Steady when you hold still, quick when you move (a "one euro" filter).
function createSteady({ still = 0.9, quick = 14 } = {}) {
    let value = null, speed = 0, at = 0;
    const share = (hz, dt) => { const tau = 1 / (2 * Math.PI * hz); return dt / (dt + tau); };
    return {
        reset() { value = null; speed = 0; },
        next(raw, now) {
            if (value === null) { value = raw; at = now; speed = 0; return value; }
            const dt = Math.min(0.2, Math.max(0.001, (now - at) / 1000)); at = now;
            speed += ((raw - value) / dt - speed) * share(1.5, dt);
            value += (raw - value) * share(still + quick * Math.abs(speed), dt);
            return value;
        },
    };
}

export const SETTLE_FRAMES = 8;
const TRAIL_MS = 420;
export function createHeadAim() {
    const fx = createSteady(), fy = createSteady();
    let first = [], centre = null, at = null, shown = null, shownAt = 0, trail = [], firstAt = null;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    return {
        // Starts over: the way you face next becomes the middle of the screen.
        reset() { fx.reset(); fy.reset(); first = []; centre = null; at = null; shown = null; trail = []; firstAt = null; },
        get ready() { return centre !== null; },
        settling: () => (centre ? 0 : Math.max(0.05, first.length / SETTLE_FRAMES)),
        // One tracked picture. steady: false while the eyes are closing or shut, when the
        // tracker's nose moves although the head doesn't.
        observe(pose, now, steady = true) {
            if (!pose || !steady) return;
            if (!centre) {
                firstAt ??= now;
                first.push(pose);
                if (first.length < SETTLE_FRAMES || now - firstAt < 350) return;
                const mid = key => first.map(p => p[key]).sort((a, b) => a - b)[first.length >> 1];
                centre = { x: mid('x'), y: mid('y') };
            }
            const px = fx.next(pose.x, now), py = fy.next(pose.y, now);
            // The picture is a mirror on screen, so sideways is turned round.
            let x = START.x - (px - centre.x) * GAIN_X, y = START.y + (py - centre.y) * GAIN_Y;
            // Turning past the edge brings the middle along, like a mouse at the edge of a desk,
            // so a player who shifts in their chair gets the whole screen back by looking around.
            const cx = clamp(x, REACH.left, REACH.right), cy = clamp(y, REACH.top, REACH.bottom);
            centre.x += (cx - x) / GAIN_X; centre.y -= (cy - y) / GAIN_Y;
            at = { x: cx, y: cy };
            shown ??= { ...at };
        },
        // Where the scope is on screen now: glides between camera pictures.
        point(now) {
            if (!at) return null;
            const k = 1 - Math.exp(-Math.min(100, Math.max(0, now - shownAt)) / 38);
            shownAt = now;
            shown = { x: shown.x + (at.x - shown.x) * k, y: shown.y + (at.y - shown.y) * k };
            trail.push({ t: now, ...shown });
            while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();
            return shown;
        },
        // Where the scope was in the moments before `now`, for judging a shot.
        trail: (now, ms = 200) => { const recent = trail.filter(p => now - p.t <= ms); return recent.length ? recent : shown ? [{ t: now, ...shown }] : []; },
    };
}

// A blink while the head is moving. Turning or tilting the head changes how open the eyes look by
// a tenth or two, slowly; a blink drops both eyes far below where they just were. So each eye is
// compared with its own last half second instead of a fixed line.
export const AIM_CLOSE = 0.66;
export const AIM_REOPEN = 0.8;
export const AIM_UNSTEADY = 0.88; // under this the lids are moving: hold the aim
const LAUGH_CLOSE = 0.5;
export function createMovingBlink() {
    let open = null, at = 0, closed = false, openFrames = 0, steadyFrom = 0, narrowAt = null;
    return {
        reset() { open = null; closed = false; openFrames = 0; steadyFrom = 0; narrowAt = null; },
        get closed() { return closed; },
        // Returns { fired, steady }: fired on the picture where the eyes close.
        observe(eye, now) {
            const eyes = [eye?.left, eye?.right];
            if (!eyes.every(v => Number.isFinite(v) && v > 0)) return { fired: false, steady: false };
            if (!open) { open = [...eyes]; at = now; return { fired: false, steady: true }; }
            const dt = Math.min(0.3, Math.max(0, (now - at) / 1000)); at = now;
            const share = eyes.map((v, i) => v / open[i]), most = Math.max(...share), line = eye.laughing ? LAUGH_CLOSE : AIM_CLOSE;
            const fired = !closed && most < line;
            if (fired) { closed = true; openFrames = 0; }
            else if (closed) { openFrames = most >= AIM_REOPEN || most >= line * 1.12 ? openFrames + 1 : 0; if (most >= AIM_REOPEN || openFrames >= 5) { closed = false; steadyFrom = now + 50; } }
            // Open eyes set the level quickly; narrowed eyes only slowly, so a blink can't.
            eyes.forEach((v, i) => { const tau = share[i] > 1 ? 0.12 : share[i] > AIM_UNSTEADY ? 0.3 : closed ? 6 : 1.2; open[i] += (v - open[i]) * (1 - Math.exp(-dt / tau)); });
            // Lids on the move: both eyes narrowing (turning the head narrows only the far one), and
            // not for long, because a squint is not a blink.
            if (most >= AIM_UNSTEADY) narrowAt = null; else narrowAt ??= now;
            const moving = narrowAt !== null && now - narrowAt < 220;
            return { fired, steady: !closed && now >= steadyFrom && !moving };
        },
    };
}
