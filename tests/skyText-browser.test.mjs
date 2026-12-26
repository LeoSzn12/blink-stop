import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serveBuiltWeb } from './helpers/web-server.mjs';
import { SKINS } from '../src/skins.mjs';

// The New Year sky is dark and the others are light, so text that sits straight on the sky has to
// take the sky's own text colour (--on-sky). This opens the home, results and party screens in every
// look, shows every line they can show, and measures each one that has nothing behind it.
test('every line on the home, results and party screens can be read against the sky, in every look', { timeout: 60000 }, async () => {
    const server = await serveBuiltWeb();
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
        await page.route(/\.m?js(?:\?|$)/, route => route.abort()); // the page and its styles, without the game running
        await page.goto(server.url, { waitUntil: 'domcontentloaded' });
        const faint = [];
        let measured = 0;
        for (const id of Object.keys(SKINS)) for (const screen of ['game-over-screen', 'party-screen', 'menu-screen']) {
            const lines = await page.evaluate(({ id, screen }) => {
                document.body.className = `skin-${id.toLowerCase()}`;
                for (const el of document.querySelectorAll('.screen')) { el.classList.toggle('hidden', el.id !== screen); el.classList.toggle('active', el.id === screen); }
                const root = document.getElementById(screen);
                for (const el of root.querySelectorAll('.hidden:not([hidden])')) el.classList.remove('hidden');
                for (const el of root.querySelectorAll('p')) if (!el.textContent.trim()) el.textContent = 'A line of text';
                const rgb = text => text.match(/[\d.]+/g).map(Number);
                const hex = name => { const probe = document.createElement('i'); probe.style.color = `var(${name})`; document.body.append(probe); const color = rgb(getComputedStyle(probe).color); probe.remove(); return color; };
                const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * x + .7152 * y + .0722 * z; };
                const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
                const sky = ['--sky-1', '--sky-2', '--sky-3'].map(hex);
                const backed = el => { for (let at = el; at && at !== root; at = at.parentElement) { const style = getComputedStyle(at), color = rgb(style.backgroundColor); if (style.backgroundImage !== 'none' || (color[3] ?? 1) > 0) return true; } return false; };
                return [...root.querySelectorAll('*')].filter(el => !(el instanceof SVGElement) && el.checkVisibility() && [...el.childNodes].some(n => n.nodeType === 3 && /\w/.test(n.textContent)) && !backed(el))
                    .map(el => ({ line: el.id || el.className || el.tagName, contrast: Math.min(...sky.map(color => contrast(rgb(getComputedStyle(el).color), color))) }));
            }, { id, screen });
            measured += lines.length;
            for (const { line, contrast } of lines) if (contrast < 4.5) faint.push(`${id} ${line}: ${contrast.toFixed(1)}`);
        }
        assert.ok(measured >= Object.keys(SKINS).length * 4, `only ${measured} lines measured`);
        assert.deepEqual(faint, [], 'contrast under 4.5 to 1');
    } finally { await browser.close(); await server.close(); }
});
