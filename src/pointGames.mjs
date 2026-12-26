// The games scored in points: every word about them in one place, for the menus, party, results
// and sharing. No imports, so any file can use it.
export const POINT_GAMES = {
    SHARPEYE: {
        code: 'A', name: 'Sharpeye', tint: 'sun', picture: 'scope', icon: '🎯',
        tip: 'Turn your head to aim. Blink to fire. You have one minute!',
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
};
export const POINT_MODES = Object.keys(POINT_GAMES);
export const pointsText = n => `${n} point${n === 1 ? '' : 's'}`;
export const pointTitle = (mode, score) => POINT_GAMES[mode].titles.find(([from]) => score >= from)[1];
