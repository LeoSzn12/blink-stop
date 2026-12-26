import { resultDetails, challengeCode } from './share.mjs';
import { SKINS, drawAmbient } from './skins.mjs';
import { EMOJI_FONT, block, drawBuddy } from './look.mjs';

// A photo-free 9:16 card; no camera/video element is read by this renderer.
export function drawScoreCard(canvas, result, skinId = 'CLASSIC') {
    const r = resultDetails(result), code = challengeCode(r);
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    const skin = SKINS[skinId] || SKINS.CLASSIC, c = skin.colors, holiday = skin.id !== 'CLASSIC';
    const primary = c.primary, accent = c.secondary, muted = c.muted;
    const gradient = ctx.createLinearGradient(0, 0, 0, 1920);
    gradient.addColorStop(0, c.bgTop); gradient.addColorStop(1, c.bgBottom);
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1080, 1920);
    if (holiday) drawAmbient(ctx, skin.id, 1080, 1920, 4200);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const text = (value, y, size, color = '#ffffff') => {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = color; ctx.font = `900 ${size}px ${EMOJI_FONT}`;
        ctx.fillText(value, 540, y, 850);
    };
    if (holiday) text(`${skin.icon} ${skin.greeting} ${skin.icon}`, 150, 46, accent);
    drawBuddy(ctx, 540, 400, 330, { eyes: 'wink' });
    text('Blink Stop', 680, 104, primary);
    text(`${r.label} challenge`, 785, 46, accent);
    // The score, on a clear pane like the one on the results screen.
    block(ctx, 90, 860, 900, 430, 70, 'rgba(255, 255, 255, .14)');
    text(r.metric, 1000, 132);
    text(r.detail, 1125, 36, muted);
    text(r.invitation, 1210, 50, primary);
    if (code) {
        text('Your turn', 1390, 44, accent);
        text(code, 1480, 42);
        text('www.playblinkstop.com', 1570, 32, muted);
        text('Paste the code. Play. Send yours back.', 1620, 28, muted);
    } else if (r.mode === 'MIDNIGHT') text('playblinkstop.com/#midnight', 1510, 40, muted);
    else text('A fresh modifier. Same blink challenge.', 1510, 34, muted);
    text('#BlinkStop', 1735, 40, accent);
    return canvas.toDataURL('image/png');
}
