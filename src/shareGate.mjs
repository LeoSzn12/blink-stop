// Sharing is for players 13 and older; every game is for everyone. The first time somebody
// taps anything that shares, the game asks for a birth year. The year is used once, here on the
// device, and is never kept or sent: only "sharing on" or "sharing off" is saved.
export const SHARE_KEY = 'blink_share';
export const SHARE_AGE = 13;
const OFF_CLASS = 'sharing-off', LOCKED_CLASS = 'sharing-locked';

// "1990" -> 1990. Anything that can't be a living person's birth year -> null.
export function readYear(text, now = new Date()) {
    const digits = String(text ?? '').trim();
    if (!/^\d{4}$/.test(digits)) return null;
    const year = Number(digits), thisYear = now.getFullYear();
    return year > thisYear || year < thisYear - 120 ? null : year;
}

// A year alone can't say whether this year's birthday has passed, so 13 has to be certain.
export function mayShare(year, now = new Date()) {
    return now.getFullYear() - year > SHARE_AGE;
}

// store: where the choice is kept. app: the iPhone app's bridge, which may know the age range.
export function createShareGate({ store, doc = document, app = globalThis.window?.Capacitor, now = () => new Date() }) {
    const el = id => doc.getElementById(id);
    const sheet = el('age-sheet'), form = el('age-form'), input = el('age-year'), status = el('age-status'), done = el('age-done');
    let saved = null, device = null, waiting = null, opener = null, checking = null;
    try { saved = store.getItem(SHARE_KEY); } catch { /* storage unavailable */ }

    // The stricter of the two answers counts.
    function state() {
        if (saved === 'off' || device === 'under') return 'off';
        return saved === 'on' || device === 'over' ? 'on' : 'ask';
    }
    function apply() {
        const body = doc.body?.classList;
        body?.toggle(OFF_CLASS, state() === 'off');
        // Until sharing is on, a long press on a photo or clip offers nothing either.
        body?.toggle(LOCKED_CLASS, state() !== 'on');
    }
    function keep(value) {
        saved = value;
        try { store.setItem(SHARE_KEY, value); } catch { /* kept for this visit only */ }
        apply();
    }
    function close() {
        sheet.classList.add('hidden');
        input.value = '';
        waiting = null;
        opener?.focus?.();
        opener = null;
    }
    function ask(action) {
        waiting = action;
        opener = doc.activeElement;
        form.classList.remove('hidden');
        done.classList.add('hidden');
        status.textContent = '';
        input.value = '';
        sheet.classList.remove('hidden');
        input.focus?.();
    }
    form?.addEventListener('submit', event => {
        event.preventDefault();
        const year = readYear(input.value, now());
        if (year === null) { status.textContent = 'Type the year with all four digits.'; input.focus?.(); return; }
        if (mayShare(year, now())) {
            const action = waiting;
            keep('on');
            close();
            // Still inside this tap, which is what browsers ask for before a share sheet opens.
            action?.();
            return;
        }
        keep('off');
        input.value = '';
        waiting = null;
        form.classList.add('hidden');
        done.classList.remove('hidden');
        el('age-done-btn').focus?.();
    });
    el('age-cancel-btn')?.addEventListener('click', close);
    el('age-done-btn')?.addEventListener('click', close);
    sheet?.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); return; }
        if (event.key !== 'Tab') return;
        const stops = [...sheet.querySelectorAll('button, input')].filter(stop => stop.offsetParent !== null);
        const edge = event.shiftKey ? stops[0] : stops.at(-1);
        if (doc.activeElement === edge) { event.preventDefault(); (event.shiftKey ? stops.at(-1) : stops[0]).focus(); }
    });

    // Some places have the iPhone tell apps whether the player is 13 or older. Asked when the app
    // opens, used while it is open, never saved. No answer means the game asks by itself.
    const plugin = app?.isNativePlatform?.() && app.isPluginAvailable?.('AgeRange') ? app.Plugins?.AgeRange : null;
    if (plugin) {
        checking = Promise.resolve().then(() => plugin.check()).then(answer => {
            device = answer?.range === 'under' || answer?.range === 'over' ? answer.range : null;
        }, () => {}).then(() => { checking = null; apply(); });
    }
    apply();

    function run(action) {
        if (checking) { checking.then(() => run(action)); return; }
        const current = state();
        if (current === 'on') return action();
        if (current === 'ask') ask(action);
        return undefined;
    }
    return {
        get allowed() { return state() === 'on'; },
        get state() { return state(); },
        // Wraps a button's work: it runs only when this player may share.
        when: action => () => run(action),
        run,
    };
}
