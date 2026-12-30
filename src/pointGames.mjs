// The games scored in points: every word about them in one place, for the menus, party, results
// and sharing. No imports, so any file can use it.
export const POINT_GAMES = {
    SHARPEYE: {
        code: 'A', name: 'Sharpeye', tint: 'sun', picture: 'scope', icon: '🎯',
        tip: 'Turn your head to aim, blink to fire. One minute!',
        did: 'aiming with my head and blinking', detail: 'Aimed by head, fired by blink',
        turn: 'Turn your head to aim, blink to fire.', wonBy: 'was the sharpest shot', before: 'Take aim…',
        titles: [[80, 'Eagle eyes!'], [25, 'Nice aim!'], [0, 'Good try!']],
        same: 'You get the same targets, in the same order.',
    },
    NINJA: {
        code: 'N', name: 'Blink Slice', tint: 'mint', picture: 'slice', icon: '🍉',
        tip: 'Green line: blink to slice. Red line: a bomb! Eyes open.',
        did: 'slicing fruit with my blinks', detail: 'Fruit sliced just by blinking',
        turn: 'Blink to slice the fruit, never the bombs. 3 lives.', wonBy: 'sliced the most', before: 'Here comes the fruit…',
        titles: [[60, 'Blink master!'], [20, 'Nice slicing!'], [0, 'Good try!']],
        same: 'You get the same fruit, in the same order.',
    },
    // Two players on one phone, so it is not a game for Pass the phone.
    DUO: {
        code: 'D', name: 'Two Heads', tint: 'blue', picture: 'heads', icon: '💘', twoPlayers: true, party: false,
        tip: 'Cheek to cheek: one aims with their head, one blinks to fire. Then swap!',
        detail: 'One aimed, one blinked', before: 'Take aim, you two…',
        titles: [[70, 'Dream team!'], [20, 'Great teamwork!'], [0, 'Good try!']],
        same: 'You two get the same targets, in the same order.',
        brag: n => `We scored ${pointsText(n)}, one of us aiming and the other blinking`, dare: 'Can you two beat us?',
    },
    // The score is a safe's number, and everyone's safes are the same: a challenge starts on it.
    SAFE: {
        code: 'K', name: 'Safecracker', tint: 'violet', picture: 'safe', icon: '🔐', party: false, seeded: false,
        tip: 'Blink when the needle is on green. 3 wrong clicks and the alarm goes!',
        detail: 'Cracked just by blinking', before: 'Listen for the click…',
        titles: [[60, 'Master safecracker!'], [30, 'Vault breaker!'], [1, 'Cracked it!'], [0, 'So close!']],
        same: 'You start on the same safe.',
        text: n => (n > 0 ? `Safe ${n}` : 'No safe yet'), max: 60,
        brag: n => (n > 0 ? `I cracked safe ${n} of 60 just by blinking` : 'This safe beat me'), dare: 'Can you crack it?',
        beat: n => ({ title: n > 0 ? `Crack safe ${n}` : 'Crack a safe', line: n > 0 ? `Your friend cracked safe ${n} just by blinking{as}. You start on the same one: open it, then the next.` : 'Your friend got stuck{as}. Your turn.' }),
        photo: n => (n > 0 ? `Cracked safe ${n}!` : 'So close!'),
    },
};
export const POINT_MODES = Object.keys(POINT_GAMES);
// Games a party turn can play, and games a link can deal again from a number (see race.mjs).
export const PARTY_POINT_MODES = POINT_MODES.filter(mode => POINT_GAMES[mode].party !== false);
export const SEEDED_POINT_MODES = POINT_MODES.filter(mode => POINT_GAMES[mode].seeded !== false);
export const pointsText = n => `${n} point${n === 1 ? '' : 's'}`;
// How a score in one of these games reads: "37 points", or "Safe 12".
export const gameScoreText = (mode, n) => (POINT_GAMES[mode].text || pointsText)(n);
export const pointTitle = (mode, score) => POINT_GAMES[mode].titles.find(([from]) => score >= from)[1];
