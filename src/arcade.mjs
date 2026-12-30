// Runs Sharpeye, Blink Slice, Two Heads and Safecracker for main.js: starts a round, turns tracked pictures into aim and
// blinks, plays the sounds and draws. main.js keeps the camera, the menus and the results.
import { createHeadAim, createMovingBlink, measurePose } from './aim.mjs';
import { createSharpRound, drawSharp, sharpField, SHARP_LOOKS, STREAK_POINTS } from './sharpeye.mjs';
import { createNinjaRound, drawNinja, NINJA_LIVES } from './ninja.mjs';
import { createDuoRound, drawDuo } from './duo.mjs';
import { createSafeRound, drawSafe, stillNeeded, SAFE_COUNT } from './safe.mjs';
import { orderFaces } from './versus.mjs';
import { measureEyeOpenness } from './gameRules.mjs';

export const ARCADE_LIVES = NINJA_LIVES;
export { SHARP_LOOKS };

// Sounds made from the audio manager's own notes and noise.
export function arcadeSounds(audio) {
    const at = () => audio.ctx?.currentTime ?? 0;
    const note = (f, wait, length, options) => audio.tone?.(f, at() + wait, length, options), noise = (f, length, volume) => audio.hiss?.(at(), f, length, volume);
    return {
        zap: () => { note(1900, 0, 0.16, { type: 'sawtooth', volume: 0.13, slideTo: 180 }); note(2600, 0, 0.1, { type: 'square', volume: 0.04, slideTo: 500 }); noise(5200, 0.06, 0.1); },
        cork: () => { note(420, 0, 0.09, { type: 'sine', volume: 0.3, slideTo: 90 }); noise(1400, 0.05, 0.25); },
        CAN: () => { note(1245, 0.02, 0.22, { volume: 0.13 }); note(1867, 0.02, 0.3, { volume: 0.08 }); note(1480, 0.1, 0.16, { volume: 0.06 }); },
        DUCK: () => { note(520, 0.02, 0.11, { type: 'sawtooth', volume: 0.09, slideTo: 330 }); note(500, 0.15, 0.13, { type: 'sawtooth', volume: 0.08, slideTo: 290 }); },
        BULL: () => { note(1568, 0.02, 0.4, { volume: 0.14 }); note(2349, 0.02, 0.3, { type: 'sine', volume: 0.07 }); },
        STAR: () => audio.playGold?.(),
        slice: (count, gold) => { noise(5200, 0.13, 0.3); audio.playPop?.(1 + Math.min(count, 4) * 0.12); for (let i = 1; i < count; i++) note(660 * 1.19 ** i, 0.05 + i * 0.06, 0.12, { volume: 0.1 }); if (gold) audio.playGold?.(); },
        fuse: () => { noise(6500, 0.18, 0.14); note(190, 0, 0.16, { type: 'square', volume: 0.05 }); note(190, 0.2, 0.16, { type: 'square', volume: 0.05 }); },
        boom: () => { note(110, 0, 0.5, { type: 'sine', volume: 0.6, slideTo: 32 }); noise(700, 0.2, 0.5); },
        dud: () => { note(300, 0, 0.2, { type: 'triangle', volume: 0.14, slideTo: 120 }); },
        // Cupid's bow: a soft twang.
        bow: () => { note(330, 0, 0.16, { type: 'triangle', volume: 0.22, slideTo: 150 }); note(660, 0, 0.1, { type: 'sine', volume: 0.08, slideTo: 990 }); },
        // The safe's lock: a click that climbs with every one you land, and the door.
        click: n => { noise(3200, 0.03, 0.22); note(520 * 1.122 ** n, 0.01, 0.14, { type: 'triangle', volume: 0.2 }); note(1040 * 1.122 ** n, 0.02, 0.1, { volume: 0.06 }); },
        door: () => { noise(420, 0.3, 0.3); [523, 659, 784, 1047].forEach((f, i) => note(f, 0.08 + i * 0.08, 0.24, { type: 'triangle', volume: 0.16 })); },
        alarm: () => { for (let i = 0; i < 4; i++) note(i % 2 ? 620 : 820, i * 0.17, 0.15, { type: 'square', volume: 0.07 }); },
        lost: () => audio.playBeep?.(196), hurry: () => audio.playTick?.(), up: () => audio.playLevelUp?.(),
    };
}

// The middle of each eye in the camera picture, and that place on a canvas that covers the screen
// the way the picture does: filled, centred and mirrored.
const EYE_CORNERS = [[33, 133], [362, 263]];
export function eyePlaces(landmarks, width, height) {
    const places = EYE_CORNERS.map(([a, b]) => { const p = landmarks?.[a], q = landmarks?.[b]; return p && q ? { x: (p.x + q.x) / 2 * width, y: (p.y + q.y) / 2 * height, width, height } : null; });
    return places.every(p => p && p.width > 0 && p.height > 0 && Number.isFinite(p.x) && Number.isFinite(p.y)) ? places : null;
}
export function onScreen(place, width, height) {
    const scale = Math.max(width / place.width, height / place.height);
    return { x: width / 2 - (place.x - place.width / 2) * scale, y: height / 2 + (place.y - place.height / 2) * scale };
}

// Where a player's chin is on the canvas, for the label that hangs under it.
function chinPlace(landmarks, width, height) {
    const p = landmarks?.[152];
    return p && width > 0 && height > 0 && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x * width, y: p.y * height, width, height } : null;
}
const secondsText = s => `${Math.max(0.01, s).toFixed(2)}s`;

export function createArcade({ audio, soundOn = () => true, haptics, callout, onScore, onLives, onSafe = () => {} }) {
    const aim = createHeadAim(), blink = createMovingBlink(), mate = createMovingBlink(), sounds = arcadeSounds(audio);
    let mode = null, round = null, point = null, theme = 'CARNIVAL', eyes = null, chins = null;
    const play = (name, ...args) => { if (soundOn()) sounds[name]?.(...args); };
    function stop() { mode = null; round = null; point = null; eyes = chins = null; aim.reset(); blink.reset(); mate.reset(); }
    // A shot at the best of the last moments, for Sharpeye and Two Heads.
    function shoot(now) {
        const shot = round.fire(now, aim.trail(now));
        if (!shot) return;
        play(theme === 'LASER' ? 'zap' : theme === 'HEARTS' ? 'bow' : 'cork');
        if (shot.kind === 'AIR') { haptics.fire('tick'); return; }
        play(shot.target.kind); onScore(shot.score); haptics.fire(shot.centre ? 'heavy' : 'pop');
        if (shot.hot) { callout(`${shot.streak} in a row! +${STREAK_POINTS}`, '#ffe066'); play('up'); }
        else if (shot.levelUp) { callout('Faster!', '#ffb199'); play('up'); }
    }

    // Safecracker: what a blink did. A miss says how far off it was, so the next one can be better.
    function safeMiss({ why, off, left }) {
        play(left ? 'dud' : 'alarm'); haptics.fire(left ? 'warn' : 'fail'); onLives();
        if (!left) callout('Alarm!', '#ffb199');
        else callout(why === 'EARLY' ? `${secondsText(off)} early` : why === 'TRAP' ? 'Not on red!' : 'Missed it!', '#ffb199');
    }
    function safeBlink(result) {
        if (result.kind === 'MISS') return safeMiss(result);
        if (result.kind === 'LATE') return callout(`${secondsText(result.off)} late`, '#ffb199');
        if (result.kind === 'FREE') return haptics.fire('tick');
        if (result.kind === 'CLICK') {
            play('click', result.clicks); haptics.fire('pop');
            if (result.gold) { play('STAR'); onLives(); callout(result.life ? 'Golden click! +1 try' : 'Golden click! ✨', '#ffd23f'); }
            return;
        }
        play('click', 9); play('door'); haptics.fire('heavy'); onSafe(result.number, result.stars);
    }

    return {
        get mode() { return mode; }, get round() { return round; }, get active() { return round !== null; },
        // look: Sharpeye's gallery, 'CARNIVAL' or 'LASER'. It changes the picture and the sound only.
        // safe: the number of the safe Safecracker starts on.
        start(kind, seed, { look = 'CARNIVAL', safe = 1 } = {}) {
            stop(); mode = kind; theme = look;
            round = kind === 'SHARPEYE' ? createSharpRound({ seed }) : kind === 'DUO' ? createDuoRound({ seed }) : kind === 'SAFE' ? createSafeRound({ start: safe }) : createNinjaRound({ seed });
        },
        stop,
        // The face went and came back: the aim starts over from how the player sits now.
        faceLost() { blink.reset(); mate.reset(); },
        faceBack() { blink.reset(); mate.reset(); aim.reset(); },
        // Blink Slice: one blink. Sharpeye reads its own blinks, because a turning head changes
        // how open the eyes look (see aim.mjs).
        blink(now) {
            const result = round?.blink?.(now);
            if (!result) return;
            if (mode === 'SAFE') return safeBlink(result);
            if (result.kind === 'SLICE') {
                onScore(result.score); play('slice', result.count, result.gold); haptics.fire(result.count > 1 ? 'heavy' : 'pop');
                if (result.gold) callout('Golden fruit! ✨', '#ffd23f');
                else if (result.count > 1) callout(result.count > 2 ? `${result.count} in one blink!` : 'Double!', '#5df2a8');
            } else if (result.kind === 'DUD') { play('dud'); haptics.fire('tick'); }
            else if (result.kind === 'BOOM') { play('boom'); haptics.fire('fail'); onLives(); callout('Boom!', '#ffb199'); }
        },
        look(landmarks, eye, now, width, height) {
            if (mode !== 'SHARPEYE' || !round) return;
            const { fired, steady } = blink.observe(eye, now);
            eyes = theme === 'LASER' ? eyePlaces(landmarks, width, height) : null;
            aim.observe(measurePose(landmarks, width, height), now, steady && !fired);
            if (fired && aim.ready) shoot(now);
        },
        // Two Heads: both faces in one picture. One face steers, the other one's blink fires.
        // seen: called once both are found, returns the time (the game may have been waiting for them).
        // Returns false when the two of them can't both be seen.
        lookTwo(faces, seen, width, height) {
            if (mode !== 'DUO' || !round) return false;
            const two = orderFaces(faces).slice(0, 2), open = two.map(face => measureEyeOpenness(face, width, height));
            if (two.length < 2 || !open.every(Boolean)) return false;
            const now = seen();
            chins = { LEFT: chinPlace(two[0], width, height), RIGHT: chinPlace(two[1], width, height) };
            const a = round.aimer === 'LEFT' ? 0 : 1, b = 1 - a;
            const { steady } = blink.observe(open[a], now), { fired } = mate.observe(open[b], now);
            eyes = theme === 'LASER' ? eyePlaces(two[b], width, height) : null;
            // After a swap the new aimer gets a moment to settle before their middle is measured.
            if (!round.swapping || round.swapLeft(now) < 1100) aim.observe(measurePose(two[a], width, height), now, steady);
            if (fired && aim.ready) shoot(now);
            return true;
        },
        // One screen frame. Returns true when the round is over and has been seen to end.
        frame(ctx, width, height, now, options) {
            if (mode === 'SHARPEYE') {
                round.setView(sharpField(width, height));
                point = aim.point(now) || { x: 0.5, y: 0.5 };
                if (aim.ready) for (const event of round.update(now)) {
                    if (event.kind === 'HURRY') { play('hurry'); haptics.fire('tick'); }
                }
                drawSharp(ctx, round, point, width, height, now, { ...options, settling: aim.settling(), look: theme, eyes: eyes?.map(eye => onScreen(eye, width, height)) });
            } else if (mode === 'DUO') {
                round.setView(sharpField(width, height));
                point = aim.point(now) || { x: 0.5, y: 0.5 };
                for (const event of round.update(now, aim.ready)) {
                    if (event.kind === 'HURRY') { play('hurry'); haptics.fire('tick'); }
                    else if (event.kind === 'SWAP') { aim.reset(); blink.reset(); mate.reset(); play('up'); haptics.fire('heavy'); }
                    else if (event.kind === 'GO') { play('hurry'); haptics.fire('pop'); }
                }
                const at = place => (place ? onScreen(place, width, height) : null);
                drawDuo(ctx, round, point, width, height, now, { ...options, settling: aim.settling(), look: theme, eyes: eyes?.map(at), chins: chins && { LEFT: at(chins.LEFT), RIGHT: at(chins.RIGHT) } });
            } else if (mode === 'SAFE') {
                for (const event of round.update(now)) {
                    if (event.kind === 'SAFE') { onScore(event.number); onLives(); if (event.chapter) { callout(`New: ${event.chapter}!`, '#ffe066'); play('up'); } }
                    else if (event.kind === 'MISS') safeMiss(event);
                }
                drawSafe(ctx, round, width, height, now, options);
                return round.finished(now);
            } else {
                for (const event of round.update(now)) {
                    if (event.kind === 'BOMB_UP') { play('fuse'); haptics.fire('tick'); }
                    else if (event.kind === 'MISS') { play('lost'); haptics.fire('warn'); onLives(); callout(event.count > 1 ? 'They got away!' : 'It got away!', '#ffb199'); }
                    else if (event.kind === 'LIFE') { play('up'); onLives(); callout('+1 life ❤️', '#ff9ec4'); }
                    else if (event.kind === 'FASTER') { play('up'); callout('Faster!', '#ffb199'); }
                }
                drawNinja(ctx, round, width, height, now, options);
            }
            return round.done(now);
        },
        timeLeft: () => ((mode === 'SHARPEYE' || mode === 'DUO') && round ? round.timeLeft() : null),
        // For the results: the score and one line about the run.
        result() {
            if (mode === 'SAFE') {
                const run = `${round.opened} safe${round.opened === 1 ? '' : 's'} opened this time`, stuck = round.failed && `Safe ${round.failed.number}: ${stillNeeded(round.failed).toLowerCase()}`;
                return { mode, score: round.score, next: round.next, all: round.phase === 'ALL', failed: round.failed, line: round.phase === 'ALL' ? `All ${SAFE_COUNT} safes are open. Go back for the stars you missed!` : round.opened ? [run, stuck].filter(Boolean).join(' · ') : stuck || run };
            }
            if (mode === 'DUO') return { mode, score: round.score, line: `${round.hits} hit${round.hits === 1 ? '' : 's'} together${round.swapped ? ` · ${round.atSwap} before the swap, ${round.score - round.atSwap} after` : ''}` };
            const line = mode === 'SHARPEYE' ? `${round.hits} hit${round.hits === 1 ? '' : 's'} · ${round.bulls} dead center · best streak ${round.best}`
                : `${round.sliced} fruit sliced · best blink: ${round.best} at once`;
            return { mode, score: round.score, line };
        },
        // For the automatic play tests only.
        debug(now) {
            if (mode === 'SAFE') return { kind: mode, phase: round.phase, number: round.level.number, clicks: round.clicks, of: round.level.clicks, lives: round.livesLeft(), good: round.good(now), enter: round.notch && round.phase === 'PLAY' ? round.notch.enter - round.trip(now) : null, stars: round.stars };
            if (mode === 'SHARPEYE' || mode === 'DUO') return { aimer: round.aimer, swapping: round.swapping, kind: mode, score: round.score, hits: round.hits, shots: round.shots, left: round.timeLeft(), ready: aim.ready, aim: point, on: round.onTarget(point, now)?.kind || null, targets: round.targets.filter(t => !t.hitAt && !t.leftAt).map(t => ({ kind: t.kind, ...round.placeOf(t, now), age: now - t.bornAt })) };
            return { kind: mode, score: round.score, number: round.number, signal: round.signal(now), up: round.itemsUp(now).length, fruit: round.wave.items.filter(i => i.kind !== 'BOMB').length, lives: round.livesLeft(), shape: round.wave.shape, boom: !!round.boom };
        },
    };
}
