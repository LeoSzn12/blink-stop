// Runs Sharpeye and Blink Ninja for main.js: starts a round, turns tracked pictures into aim and
// blinks, plays the sounds and draws. main.js keeps the camera, the menus and the results.
import { createHeadAim, createMovingBlink, measurePose } from './aim.mjs';
import { createSharpRound, drawSharp, sharpField } from './sharpeye.mjs';
import { createNinjaRound, drawNinja, NINJA_LIVES } from './ninja.mjs';

export const ARCADE_LIVES = NINJA_LIVES;

// Sounds made from the audio manager's own notes and noise.
export function arcadeSounds(audio) {
    const at = () => audio.ctx?.currentTime ?? 0;
    const note = (f, wait, length, options) => audio.tone?.(f, at() + wait, length, options), noise = (f, length, volume) => audio.hiss?.(at(), f, length, volume);
    return {
        cork: () => { note(420, 0, 0.09, { type: 'sine', volume: 0.3, slideTo: 90 }); noise(1400, 0.05, 0.25); },
        CAN: () => { note(1245, 0.02, 0.22, { volume: 0.13 }); note(1867, 0.02, 0.3, { volume: 0.08 }); note(1480, 0.1, 0.16, { volume: 0.06 }); },
        DUCK: () => { note(520, 0.02, 0.11, { type: 'sawtooth', volume: 0.09, slideTo: 330 }); note(500, 0.15, 0.13, { type: 'sawtooth', volume: 0.08, slideTo: 290 }); },
        BULL: () => { note(1568, 0.02, 0.4, { volume: 0.14 }); note(2349, 0.02, 0.3, { type: 'sine', volume: 0.07 }); },
        STAR: () => audio.playGold?.(),
        slice: (count, gold) => { noise(5200, 0.13, 0.3); audio.playPop?.(1 + Math.min(count, 4) * 0.12); for (let i = 1; i < count; i++) note(660 * 1.19 ** i, 0.05 + i * 0.06, 0.12, { volume: 0.1 }); if (gold) audio.playGold?.(); },
        fuse: () => { noise(6500, 0.18, 0.14); note(190, 0, 0.16, { type: 'square', volume: 0.05 }); note(190, 0.2, 0.16, { type: 'square', volume: 0.05 }); },
        boom: () => { note(110, 0, 0.5, { type: 'sine', volume: 0.6, slideTo: 32 }); noise(700, 0.2, 0.5); },
        dud: () => { note(300, 0, 0.2, { type: 'triangle', volume: 0.14, slideTo: 120 }); },
        lost: () => audio.playBeep?.(196), hurry: () => audio.playTick?.(), up: () => audio.playLevelUp?.(),
    };
}

export function createArcade({ audio, soundOn = () => true, haptics, callout, onScore, onLives }) {
    const aim = createHeadAim(), blink = createMovingBlink(), sounds = arcadeSounds(audio);
    let mode = null, round = null, point = null;
    const play = (name, ...args) => { if (soundOn()) sounds[name]?.(...args); };
    function stop() { mode = null; round = null; point = null; aim.reset(); blink.reset(); }

    return {
        get mode() { return mode; }, get round() { return round; }, get active() { return round !== null; },
        start(kind, seed) {
            stop(); mode = kind;
            round = kind === 'SHARPEYE' ? createSharpRound({ seed }) : createNinjaRound({ seed });
        },
        stop,
        // The face went and came back: the aim starts over from how the player sits now.
        faceLost() { blink.reset(); },
        faceBack() { blink.reset(); aim.reset(); },
        // Blink Ninja: one blink. Sharpeye reads its own blinks, because a turning head changes
        // how open the eyes look (see aim.mjs).
        blink(now) {
            const result = round?.blink?.(now);
            if (!result) return;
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
            aim.observe(measurePose(landmarks, width, height), now, steady && !fired);
            if (!fired || !aim.ready) return;
            const shot = round.fire(now, aim.trail(now));
            if (!shot) return;
            play('cork');
            if (shot.kind === 'AIR') { haptics.fire('tick'); return; }
            play(shot.target.kind); onScore(shot.score); haptics.fire(shot.centre ? 'heavy' : 'pop');
            if (shot.hot) { callout(`${shot.streak} in a row! +${shot.seconds.toFixed(1)}s`, '#ffe066'); play('up'); }
            else if (shot.levelUp) { callout('Faster!', '#ffb199'); play('up'); }
        },
        // One screen frame. Returns true when the round is over and has been seen to end.
        frame(ctx, width, height, now, options) {
            if (mode === 'SHARPEYE') {
                round.setAspect(height / sharpField(width, height).w);
                point = aim.point(now) || { x: 0.5, y: 0.5 };
                if (aim.ready) for (const event of round.update(now)) {
                    if (event.kind === 'HURRY') { play('hurry'); haptics.fire('tick'); }
                }
                drawSharp(ctx, round, point, width, height, now, { ...options, settling: aim.settling() });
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
        timeLeft: () => (mode === 'SHARPEYE' && round ? round.timeLeft() : null),
        // For the results: the score and one line about the run.
        result() {
            const line = mode === 'SHARPEYE' ? `${round.hits} hit${round.hits === 1 ? '' : 's'} · ${round.bulls} dead centre · best streak ${round.best}`
                : `${round.sliced} fruit sliced · best blink: ${round.best} at once`;
            return { mode, score: round.score, line };
        },
        // For the automatic play tests only.
        debug(now) {
            if (mode === 'SHARPEYE') return { kind: mode, score: round.score, hits: round.hits, shots: round.shots, left: round.timeLeft(), ready: aim.ready, aim: point, on: round.onTarget(point, now)?.kind || null, targets: round.targets.filter(t => !t.hitAt && !t.leftAt).map(t => ({ kind: t.kind, ...round.placeOf(t, now), age: now - t.bornAt })) };
            return { kind: mode, score: round.score, number: round.number, signal: round.signal(now), up: round.itemsUp(now).length, fruit: round.wave.items.filter(i => i.kind !== 'BOMB').length, lives: round.livesLeft(), shape: round.wave.shape, boom: !!round.boom };
        },
    };
}
