// The game's look, for everything drawn on a canvas over the live camera: colours, glossy
// shapes, the glass strip under the player's chin, labels, big words, and Wink Buddy.
// Page elements get the same look from style.css (.glass, .tile, .mode-icon, .round-btn).
//
// Two rules hold everywhere:
// 1. The player's own face is the picture. Games play below the chin or pass over it; nothing
//    solid sits on it, and Buddy is the logo character, never a stand-in for the player.
// 2. No blur over the camera: it costs the frames that blinks are read from.
export const INK = '#2b1155', READY = '#5df2a8', GOOD = '#1fc98a', BAD = '#ff6b78', SUN = '#ffb520', CORAL = '#ff5964', SKY = '#4aa8ff';
export const SMOKE = 'rgba(24, 12, 48, .66)', SMOKE_DEEP = 'rgba(24, 12, 48, .74)';
// The phone's own rounded font where it has one (iPhone, iPad, Mac), else its normal one.
export const ROUND_FONT = 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
export const EMOJI_FONT = `${ROUND_FONT}, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"`;

// A lighter or darker shade of a #rrggbb colour: amount 1 is white, -1 is black.
export function shade(hex, amount) {
    const n = Number.parseInt(hex.slice(1), 16), to = amount > 0 ? 255 : 0, k = Math.abs(amount);
    return `rgb(${[16, 8, 0].map(s => Math.round(((n >> s) & 255) + (to - ((n >> s) & 255)) * k)).join(', ')})`;
}
export function roundedBox(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}
export const disc = (ctx, x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };
export const block = (ctx, x, y, w, h, r, color) => { roundedBox(ctx, x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); };
export const line = (ctx, color, width, ...points) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
};
// A soft highlight on a round thing, like the icons on the home screen.
export const shine = (ctx, x, y, r) => { ctx.fillStyle = 'rgba(255, 255, 255, .7)'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.2, r * 0.32, 0.6, 0, Math.PI * 2); ctx.fill(); };

// A shiny balloon centred on 0,0: lit from the top left, with a rim of light underneath.
export function paintBalloon(ctx, r, color) {
    const w = r * 0.88, h = r * 1.06;
    ctx.fillStyle = shade(color, -0.28);
    ctx.beginPath();
    ctx.moveTo(-r * 0.17, h * 1.16); ctx.quadraticCurveTo(0, h * 0.86, r * 0.17, h * 1.16);
    ctx.quadraticCurveTo(0, h * 1.09, -r * 0.17, h * 1.16);
    ctx.closePath(); ctx.fill();
    const body = ctx.createRadialGradient(-w * 0.35, -h * 0.42, r * 0.05, 0, 0, h * 1.12);
    if (body?.addColorStop) {
        body.addColorStop(0, shade(color, 0.55)); body.addColorStop(0.35, shade(color, 0.12));
        body.addColorStop(0.72, color); body.addColorStop(1, shade(color, -0.3));
    }
    ctx.fillStyle = body?.addColorStop ? body : color;
    ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = r * 0.05;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.86, h * 0.88, 0, Math.PI * 0.12, Math.PI * 0.42); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath(); ctx.ellipse(-w * 0.42, -h * 0.46, r * 0.13, r * 0.24, 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-w * 0.56, -h * 0.1, r * 0.055, 0, Math.PI * 2); ctx.fill();
}

// Big rounded letters with a soft plum edge, centred on 0,0: readable over any face or room.
export function bigText(ctx, text, size, fill, maxWidth) {
    ctx.font = `900 ${size}px ${ROUND_FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = INK;
    if (maxWidth) { ctx.strokeText(text, 0, 0, maxWidth); ctx.fillStyle = fill; ctx.fillText(text, 0, 0, maxWidth); }
    else { ctx.strokeText(text, 0, 0); ctx.fillStyle = fill; ctx.fillText(text, 0, 0); }
}
// A smaller line with the same edge, for hints.
export function smallText(ctx, text, x, y, size, maxWidth, fill = '#ffffff') {
    ctx.font = `700 ${Math.round(size)}px ${ROUND_FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.22; ctx.strokeStyle = INK;
    ctx.strokeText(text, x, y, maxWidth);
    ctx.fillStyle = fill; ctx.fillText(text, x, y, maxWidth);
}
// A label pill centred on x, y: it sits on the top edge of a zone or strip.
export function tab(ctx, text, x, y, textSize, color, textColor = INK) {
    const size = Math.round(textSize);
    ctx.font = `800 ${size}px ${ROUND_FONT}`;
    const w = (ctx.measureText?.(text)?.width || text.length * size * 0.55) + size * 1.5, h = size * 1.75;
    block(ctx, x - w / 2, y - h / 2, w, h, h / 2, color);
    ctx.fillStyle = textColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + size * 0.04);
}

// A computer or a phone on its side: the free room is beside the face, not under it.
export const isWide = (width, height) => width > height * 1.15;
// Where a game plays on the camera screen: a strip under the chin, or a pane beside the face
// on a wide screen. `shape` is how wide the strip may get for its height.
export function stripBox(width, height, shape = 2) {
    if (isWide(width, height)) { const w = Math.min(width * 0.31, height * 0.6), h = w * 0.62; return { x: width * 0.97 - w, y: (height - h) / 2, w, h }; }
    const top = height * 0.695, h = height * 0.2, w = Math.min(width * 0.94, h * shape);
    return { x: (width - w) / 2, y: top, w, h };
}
// The clear dark glass every strip is made of. No blur: see rule 2.
export function glassPath(ctx, box, unit) { roundedBox(ctx, box.x, box.y, box.w, box.h, Math.min(box.h / 2, unit * 0.075)); }
export function glassStrip(ctx, box, unit) { glassPath(ctx, box, unit); ctx.fillStyle = SMOKE; ctx.fill(); }
export function glassRim(ctx, box, unit, color = 'rgba(255, 255, 255, .8)', width = 0.006) {
    glassPath(ctx, box, unit); ctx.lineWidth = Math.max(2, unit * width); ctx.strokeStyle = color; ctx.stroke();
}

// Wink Buddy, from the app icon. eyes: 'open', 'shut' or 'wink'.
export function drawBuddy(ctx, x, y, size, { look = 0, eyes = 'open' } = {}) {
    const s = size / 2;
    block(ctx, x - s, y - s + size * 0.04, size, size, size * 0.3, '#d9632b');
    const body = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
    if (body?.addColorStop) { body.addColorStop(0, '#ffdc55'); body.addColorStop(1, '#ff8f4d'); }
    block(ctx, x - s, y - s, size, size, size * 0.3, body?.addColorStop ? body : SUN);
    for (const side of [-1, 1]) {
        const ex = x + side * size * 0.2, ey = y - size * 0.06;
        if (eyes === 'shut' || (eyes === 'wink' && side === 1)) {
            ctx.strokeStyle = INK; ctx.lineWidth = size * 0.05; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.arc(ex, ey + size * 0.05, size * 0.1, 1.12 * Math.PI, 1.88 * Math.PI); ctx.stroke();
        } else {
            disc(ctx, ex, ey, size * 0.16, INK); disc(ctx, ex, ey, size * 0.13, '#fff');
            const px = ex + look * size * 0.04, py = ey + size * 0.015;
            disc(ctx, px, py, size * 0.075, INK); disc(ctx, px + size * 0.025, py - size * 0.03, size * 0.022, '#fff');
        }
    }
    ctx.strokeStyle = INK; ctx.lineWidth = size * 0.045; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y + size * 0.13, size * 0.13, 0.17 * Math.PI, 0.83 * Math.PI); ctx.stroke();
}
