import { formatDollars } from './pump.mjs';
import { parseRace } from './race.mjs';
import { POINT_GAMES, POINT_MODES, SEEDED_POINT_MODES, gameScoreText, pointsText } from './pointGames.mjs';
const eachPointGame = make => Object.fromEntries(POINT_MODES.map(mode => make(mode, POINT_GAMES[mode])));

export const modes = { CLASSIC: "Don't Blink", PRECISION: 'Precision', PUMP: 'Gas Pump', ENDURANCE: '30 Seconds', DAILY: 'Daily', SURPRISE: 'Surprise', DISTRACT: 'Jokes', BALLOON: 'Balloon Pop', FLASH: 'Flash', BEAT: 'Blink Beat', RUSH: 'Blink Rush', MIDNIGHT: 'Midnight', ...eachPointGame((mode, game) => [mode, game.name]) };
const codes = { C: 'CLASSIC', P: 'PRECISION', E: 'ENDURANCE', S: 'SURPRISE', J: 'DISTRACT', B: 'BALLOON', F: 'FLASH', R: 'BEAT', G: 'PUMP', X: 'RUSH', ...eachPointGame((mode, game) => [game.code, mode]) };
// Modes where a smaller score wins.
export const LOWER_WINS = ['PRECISION', 'FLASH', 'PUMP'];
export const PUBLIC_PLAY_URL = 'https://www.playblinkstop.com/';
export const MIDNIGHT_URL = `${PUBLIC_PLAY_URL}#midnight`;

export function resultDetails(result) {
    if (typeof result === 'number') result = { mode: 'CLASSIC', score: result, elapsed: result };
    if (!result || !modes[result.mode] || !Number.isFinite(result.score) || result.score < 0 || result.score > 86400) throw new Error('Invalid result');
    const precision = result.mode === 'PRECISION';
    if (precision && ![5, 10, 15].includes(result.target)) throw new Error('Invalid target');
    if (precision && !Number.isFinite(result.elapsed)) throw new Error('Invalid elapsed time');
    const score = Math.round(result.score * 1000) / 1000;
    if (['ENDURANCE', 'SURPRISE'].includes(result.mode) && score > 30) throw new Error('Invalid survival result');
    if (result.mode === 'BALLOON') {
        if (!Number.isInteger(score) || score > 9999) throw new Error('Invalid balloon count');
        return { ...result, score, label: modes.BALLOON, metric: formatScore('BALLOON', score), detail: 'Popped just by blinking', invitation: 'Can you pop more?' };
    }
    if (result.mode === 'PUMP') {
        if (score > 1000 || Math.abs(score * 100 - Math.round(score * 100)) > 1e-6) throw new Error('Invalid pump result');
        return { ...result, score, label: modes.PUMP, metric: formatScore('PUMP', score), detail: 'Stop the pump at exactly $10.00', invitation: 'Can you get closer to $10.00?' };
    }
    if (result.mode === 'FLASH') {
        if (!Number.isInteger(score) || score > 2000) throw new Error('Invalid reaction time');
        return { ...result, score, label: modes.FLASH, metric: formatScore('FLASH', score), detail: 'Fastest blink after the flash', invitation: 'Can you blink faster?' };
    }
    if (result.mode === 'BEAT') {
        if (!Number.isInteger(score) || score > 9999) throw new Error('Invalid note count');
        return { ...result, score, label: modes.BEAT, metric: formatScore('BEAT', score), detail: 'Notes hit to the beat just by blinking', invitation: 'Can you hit more?' };
    }
    if (result.mode === 'RUSH') {
        if (!Number.isInteger(score) || score > 9999) throw new Error('Invalid game count');
        return { ...result, score, label: modes.RUSH, metric: formatScore('RUSH', score), detail: 'Tiny games won just by blinking', invitation: 'Can you win more?' };
    }
    if (POINT_GAMES[result.mode]) {
        if (!Number.isInteger(score) || score > (POINT_GAMES[result.mode].max || 99999)) throw new Error('Invalid points');
        return { ...result, score, label: modes[result.mode], metric: gameScoreText(result.mode, score), detail: POINT_GAMES[result.mode].detail, invitation: POINT_GAMES[result.mode].dare || 'Can you beat that?' };
    }
    if (result.mode === 'MIDNIGHT') {
        return { ...result, score, label: modes.MIDNIGHT, metric: formatScore('MIDNIGHT', score), detail: 'The last 10 seconds of the year, eyes open', invitation: 'Can you make it to midnight?' };
    }
    return { ...result, score, label: modes[result.mode],
        metric: formatScore(result.mode, score),
        detail: precision ? `Target ${result.target}s · blinked at ${result.elapsed.toFixed(2)}s` : 'Without blinking',
        invitation: precision ? `Can you get closer to ${result.target}s?` : score >= 30 && ['ENDURANCE', 'SURPRISE'].includes(result.mode) ? 'Can you make it to 30 seconds too?' : 'Can you beat my time?' };
}

// Reported friend results, not authenticated records. No names, images or tracking.
export function challengeCode(result) {
    const r = resultDetails(result);
    const key = Object.keys(codes).find(key => codes[key] === r.mode);
    if (!key) return null; // Daily modifiers depend on local date; no cross-device comparison.
    return `BS1-${key}-${r.mode === 'PRECISION' ? r.target : 0}-${Math.round(r.score * 1000)}`;
}

export function parseChallenge(text) {
    if (typeof text !== 'string' || text.length > 2000) throw new Error('Paste a Blink Stop challenge code.');
    const found = [...text.toUpperCase().matchAll(/\bBS1-([CPESJBFRGXANDK])-(0|5|10|15)-(\d{1,8})\b/g)];
    const matches = [...new Map(found.map(match => [match[0], match])).values()];
    if (matches.length !== 1) throw new Error('Paste one valid Blink Stop challenge code.');
    const [, key, target, value] = matches[0];
    const mode = codes[key], score = Number(value) / 1000;
    if ((mode === 'PRECISION') !== (Number(target) !== 0)) throw new Error('Invalid challenge target.');
    const r = resultDetails({ mode, score, target: Number(target), elapsed: Number(target) + score });
    // A pasted link brings its race along; one that doesn't fit is a plain challenge.
    return withRace({ mode: r.mode, score: r.score, target: r.target }, /[&]race=([\w.-]*\w)/.exec(text)?.[1], /[&]day=(\d{4}-\d{2}-\d{2})/.exec(text)?.[1]);
}

// Same balloons (or the same Blink Rush games) as the friend had, with their run beside yours.
export const RACE_MODES = ['BALLOON', 'RUSH', ...SEEDED_POINT_MODES];
function withRace(challenge, race, day) {
    const parsed = race && RACE_MODES.includes(challenge.mode) ? parseRace(race, challenge.score) : null;
    if (!parsed) return challenge;
    return { ...challenge, race: parsed, ...(day ? { day } : {}) };
}
// A finished round as the next player's challenge (Friend's Turn on the same phone).
export function challengeFrom(result) {
    return withRace(parseChallenge(challengeCode(result)), result.race, result.day);
}

export function challengeOutcome(result, challenge) {
    if (!challenge || result.mode !== challenge.mode || (result.mode === 'PRECISION' && result.target !== challenge.target)) return '';
    const difference = Math.round(result.score * 1000) - Math.round(challenge.score * 1000);
    if (difference === 0) return "It's a tie! Rematch?";
    const won = LOWER_WINS.includes(result.mode) ? difference < 0 : difference > 0;
    return won ? 'Challenge beaten! Your friend is up next.' : 'Your friend takes this round. Rematch?';
}

// Skins that change how the brag reads ("as a turkey"). Classic adds nothing.
const personas = { THANKSGIVING: 'as a turkey 🦃', CHRISTMAS: 'in a Santa hat 🎅', NEWYEAR: 'in a New Year hat 🎆', PARTY: 'in a party hat 🎉', VALENTINE: 'as Cupid 💘' };
const linkSkins = ['CLASSIC', 'THANKSGIVING', 'CHRISTMAS', 'NEWYEAR', 'PARTY', 'VALENTINE'];
export function skinPersona(skinId) { return personas[skinId] || ''; }

// The link a friend taps: opens straight onto this challenge, wearing the same skin.
export function challengeUrl(result, skinId) {
    let code = null;
    try { code = challengeCode(result); } catch { code = null; }
    if (!code) return result?.mode === 'MIDNIGHT' ? MIDNIGHT_URL : PUBLIC_PLAY_URL;
    // The race goes last and ends in a letter or digit, so chat apps keep the whole link.
    const race = RACE_MODES.includes(result.mode) && result.race ? `${result.day ? `&day=${result.day}` : ''}&race=${result.race}` : '';
    return `${PUBLIC_PLAY_URL}#challenge=${code}${personas[skinId] ? `&skin=${skinId.toLowerCase()}` : ''}${race}`;
}

// Reads "#challenge=BS1-C-0-14000&skin=thanksgiving". Returns null when the hash has no challenge.
export function parseChallengeLink(hash) {
    if (typeof hash !== 'string' || !hash.startsWith('#challenge=')) return null;
    const parts = hash.slice(1).split('&');
    let code = '', skin = null, race = null, day = null;
    for (const part of parts) {
        const [key, value = ''] = part.split('=');
        let decoded = value;
        try { decoded = decodeURIComponent(value); } catch { decoded = value; }
        if (key === 'challenge') code = decoded;
        if (key === 'skin' && linkSkins.includes(decoded.toUpperCase())) skin = decoded.toUpperCase();
        if (key === 'race') race = decoded;
        if (key === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(decoded)) day = decoded;
    }
    return { code, skin, challenge: withRace(parseChallenge(code), race, day) };
}

// What the person opening the link sees: the number to beat, in one line.
export function challengeHeadline(challenge, skinId) {
    const persona = skinPersona(skinId);
    const as = persona ? ` ${persona}` : '';
    if (challenge.mode === 'PRECISION') return { title: `Beat ${challenge.score.toFixed(3)}s off ${challenge.target}s`, line: `Your friend blinked ${challenge.score.toFixed(3)}s off the ${challenge.target}-second mark${as}. Your turn.` };
    if (challenge.mode === 'PUMP') return { title: `Get closer than ${formatScore('PUMP', challenge.score)} $10`, line: `Your friend stopped the gas pump ${formatScore('PUMP', challenge.score)} $10.00${as}. Your turn.` };
    if (challenge.mode === 'FLASH') return { title: `Blink faster than ${challenge.score} ms`, line: `Your friend blinked ${challenge.score} ms after the flash${as}. Your turn.` };
    if (challenge.mode === 'BEAT') return { title: `Hit more than ${formatScore('BEAT', challenge.score)}`, line: `Your friend hit ${formatScore('BEAT', challenge.score)} to the beat just by blinking${as}. Your turn.` };
    if (challenge.mode === 'RUSH') return { title: `Win more than ${challenge.score}`, line: `Your friend won ${challenge.score} tiny game${challenge.score === 1 ? '' : 's'} in Blink Rush${as}. ${challenge.race ? 'You get the same games, in the same order.' : 'Your turn.'}` };
    if (POINT_GAMES[challenge.mode]?.beat) { const { title, line } = POINT_GAMES[challenge.mode].beat(challenge.score); return { title, line: line.replace('{as}', as) }; }
    if (POINT_GAMES[challenge.mode]) return { title: `Beat ${pointsText(challenge.score)}`, line: `Your friend scored ${challenge.score} in ${modes[challenge.mode]}${as}. ${challenge.race ? POINT_GAMES[challenge.mode].same : 'Your turn.'}` };
    if (challenge.mode === 'BALLOON' && challenge.race?.pops.length) return { title: `Race to ${challenge.score}`, line: `Your friend popped ${challenge.score} just by blinking${as}. Same balloons for you, and their score climbs next to yours.` };
    if (challenge.mode === 'BALLOON') return { title: `Pop more than ${challenge.score}`, line: `Your friend popped ${formatScore('BALLOON', challenge.score).replace(' popped', '')} just by blinking${as}. Your turn.` };
    return { title: `Beat ${formatScore(challenge.mode, challenge.score)}`, line: `Your friend kept their eyes open for ${formatScore(challenge.mode, challenge.score)} in ${modes[challenge.mode]}${as}. Your turn.` };
}

export function sharePayload(result, skinId) {
    const r = resultDetails(result), code = challengeCode(r);
    const url = challengeUrl(r, skinId);
    return { title: 'Blink Stop', url, text: `${inviteLine(r, skinId)}\n👁️ Blink Stop · ${r.label}: ${r.metric}. ${r.mode === 'PRECISION' ? r.detail + '. ' : ''}${r.invitation}\n${code ? `Challenge code: ${code}\nTap the link to take the challenge. Or paste this code under Have a friend's code? on the home screen.\n` : r.mode === 'MIDNIGHT' ? '' : "Try today's Daily twist on your device.\n"}${url}\n#BlinkStop` };
}

// The one-tap dare: one short line and the link, the way a friend would text it.
export function dareMessage(result, skinId, { trail = '' } = {}) {
    const r = resultDetails(result), url = challengeUrl(r, skinId);
    let text = inviteLine(r, skinId);
    if (r.mode === 'BALLOON' && r.race) text = `${text.replace(/ Can you beat me\?$/, '')} Race me on the same balloons:`;
    if (r.mode === 'RUSH') text = `Blink Rush: ${r.score} ${r.score === 1 ? 'win' : 'wins'} ⚡${trail ? `\n${trail}` : ''}\nSame games for you. Beat me?`;
    if (r.mode === 'MIDNIGHT') text = r.score >= 10 ? 'I stared into the New Year without blinking 🎆 Can you?' : `I blinked and missed midnight 🎆 Can you make it?`;
    return { title: 'Blink Stop', text, url };
}

export function shareClipboardText(result) { return sharePayload(result).text; }

// How a score reads everywhere: seconds, seconds off target, or balloons.
export function formatScore(mode, score) {
    if (mode === 'BALLOON') return `${score} balloon${score === 1 ? '' : 's'} popped`;
    if (mode === 'FLASH') return `${Math.round(score)} ms`;
    if (POINT_GAMES[mode]) return gameScoreText(mode, score);
    if (mode === 'BEAT') return `${score} note${score === 1 ? '' : 's'}`;
    if (mode === 'RUSH') return `${score} won`;
    if (mode === 'PRECISION') return `${score.toFixed(3)}s off`;
    if (mode === 'PUMP') return `${formatDollars(score)} off`;
    return `${score.toFixed(2)}s`;
}

// One friendly line that travels with a shared photo, ahead of the play link.
export function inviteLine(result, skinId) {
    try {
        const r = resultDetails(result);
        const persona = skinPersona(skinId);
        if (r.mode === 'BALLOON') return `I popped ${r.metric.replace(' popped', '')} just by blinking${persona ? `, ${persona}` : ' 🎈'} Can you beat me?`;
        if (r.mode === 'FLASH') return `I blinked ${r.metric} after the flash ${persona || '⚡'} Can you beat me?`;
        if (r.mode === 'BEAT') return `I hit ${r.metric} to the beat just by blinking ${persona || '🎵'} Can you beat me?`;
        if (r.mode === 'RUSH') return `I won ${r.score} tiny game${r.score === 1 ? '' : 's'} just by blinking ${persona || '⚡'} Can you beat me?`;
        if (POINT_GAMES[r.mode]?.brag) return `${POINT_GAMES[r.mode].brag(r.score)} ${persona || POINT_GAMES[r.mode].icon} ${POINT_GAMES[r.mode].dare}`;
        if (POINT_GAMES[r.mode]) return `I scored ${r.metric} ${POINT_GAMES[r.mode].did} ${persona || POINT_GAMES[r.mode].icon} Can you beat me?`;
        if (r.mode === 'MIDNIGHT') return r.score >= 10 ? 'I stared into the New Year without blinking 🎆' : 'I blinked and missed midnight 🎆';
        if (r.mode === 'PUMP') return r.score === 0 ? `I stopped the pump at exactly $10.00 just by blinking ${persona || '⛽'} Can you?` : `I stopped the pump ${r.metric} $10.00 just by blinking ${persona || '⛽'} Can you get closer?`;
        if (r.mode === 'PRECISION') return `I blinked ${r.metric} the ${r.target}-second mark ${persona || '🎯'} Can you get closer?`;
        return `I kept my eyes open for ${r.metric} ${persona || '👀'} Can you beat me?`;
    } catch {
        return 'Think you can beat me? 👀';
    }
}
