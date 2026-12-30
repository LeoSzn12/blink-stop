// Every key Blink Stop keeps in local storage, so Clear my data removes all of it.
const BEST_MODES = ['CLASSIC', 'ENDURANCE', 'DAILY', 'SURPRISE', 'DISTRACT', 'BALLOON', 'FLASH', 'BEAT', 'PUMP', 'PRECISION_5', 'PRECISION_10', 'PRECISION_15'];
export const GAME_KEYS = [
    'blink_lb_CLASSIC', 'blink_lb_PRECISION', 'blink_lb_ENDURANCE', 'blink_lb_DAILY', 'blink_lb_SURPRISE', 'blink_lb_DISTRACT', 'blink_lb_BALLOON', 'blink_lb_FLASH', 'blink_lb_BEAT', 'blink_lb_PUMP',
    ...BEST_MODES.map(mode => `blink_best_${mode}`),
    // Blink Rush, Sharpeye (its one-minute rounds and the longer ones before them), Blink Slice, Two Heads and Safecracker.
    ...['RUSH', 'SHARPEYE', 'SHARPEYE_60', 'NINJA', 'DUO', 'SAFE'].flatMap(game => [`blink_lb_${game}`, `blink_best_${game}`]),
    'blink_theme_purple', 'blink_skin', 'blink_sharp_look', 'blink_duo_look', 'blink_safe', 'blink_line', 'blink_lite_tracker', 'blink_haptics', 'blink_sound', 'blink_music', 'blink_app_banner_dismissed',
    'blink_daily', 'blink_party',
];

export function clearStoredGameData(storage) {
    for (const key of GAME_KEYS) storage.removeItem(key);
}

// Browsers that block cookies throw as soon as a page touches localStorage. The game then
// keeps scores for this visit only instead of failing (Home and Pass the Phone used to stop).
export function safeStorage(read = () => globalThis.localStorage) {
    try {
        const real = read();
        if (real) return real;
    } catch { /* blocked */ }
    const kept = new Map();
    return {
        getItem: key => (kept.has(String(key)) ? kept.get(String(key)) : null),
        setItem: (key, value) => { kept.set(String(key), String(value)); },
        removeItem: key => { kept.delete(String(key)); },
    };
}
