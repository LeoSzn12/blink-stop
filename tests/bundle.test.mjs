import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stampVersion } from '../scripts/stamp-version.mjs';

// Capacitor serves www; browser hosting serves root. Gameplay must not diverge.
test('web and Capacitor gameplay assets are identical', () => {
    for (const file of ['index.html', 'privacy.html', 'tos.html', 'how-to-play.html', 'src/main.js', 'src/blinkDetection.js', 'src/gameRules.mjs', 'src/inference.mjs', 'src/leaderboard.mjs', 'src/cameraHelp.mjs', 'src/roundLifecycle.mjs', 'src/share.mjs', 'src/daily.mjs', 'src/party.mjs', 'src/style.css', 'src/tracker.mjs', 'src/wakeLock.mjs', 'src/boot.js']) {
        assert.equal(readFileSync(new URL(`../www/${file}`, import.meta.url), 'utf8'),
            readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), file);
    }
});

test('service worker updates its cache and precaches imported gameplay modules', () => {
    const worker = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
    // The build names the saved copy after the content of its files, so no deploy can forget it.
    assert.match(worker, /const BUILD = 'dev';/);
    assert.match(readFileSync(new URL('../www/service-worker.js', import.meta.url), 'utf8'), /const BUILD = '[0-9a-f]{12}';/);
    for (const page of ['index.html', 'privacy.html', 'tos.html', 'how-to-play.html']) {
        assert.ok(worker.includes(`./${page}`), page);
    }
    for (const file of ['gameRules.mjs', 'inference.mjs', 'leaderboard.mjs', 'roundLifecycle.mjs', 'share.mjs', 'surprise.mjs', 'social.mjs', 'scoreCard.mjs', 'skins.mjs', 'versus.mjs', 'party.mjs', 'reel.mjs', 'balloons.mjs', 'flash.mjs', 'beat.mjs', 'clip.mjs', 'appBanner.mjs', 'daily.mjs', 'debugTrace.mjs', 'tracker.mjs', 'wakeLock.mjs', 'boot.js']) {
        assert.ok(worker.includes(`./src/${file}`), file);
    }
    // Every module the game imports must work offline, or the app breaks on a bad connection.
    const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
    for (const [, file] of main.matchAll(/^import .* from '\.\/([^']+)';$/gm)) {
        assert.ok(worker.includes(`./src/${file}`), `main.js imports ${file}`);
    }
});

test('the saved copy gets a new version when any file in it changes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'blink-stamp-'));
    const source = join(dir, 'worker.js');
    writeFileSync(source, "const BUILD = 'dev';\nconst ASSETS_TO_CACHE = [\n './',\n './a.js',\n './b.css'\n];");
    writeFileSync(join(dir, 'a.js'), 'one'); writeFileSync(join(dir, 'b.css'), 'two');
    const stamp = () => stampVersion(dir, source, 'out.js');
    const first = stamp();
    assert.equal(stamp(), first, 'same files, same version');
    writeFileSync(join(dir, 'b.css'), 'three');
    assert.notEqual(stamp(), first);
    assert.match(readFileSync(join(dir, 'out.js'), 'utf8'), new RegExp(stamp()));
});

test('every page file the browser asks for at the start is in the offline copy', () => {
    const worker = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const wanted = [...page.matchAll(/(?:src|href)="((?:src|icons)\/[^"?#]+)/g)].map(match => match[1]);
    assert.ok(wanted.length > 20);
    for (const file of wanted) assert.ok(worker.includes(`./${file}`), file);
});
