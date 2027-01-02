import { clearStoredGameData, safeStorage } from './localData.mjs';
import { SHARE_KEY } from './shareGate.mjs';

const button = document.getElementById('clear-local-data');
const status = document.getElementById('clear-status');
button.addEventListener('click', async () => {
    if (!confirm('Delete your Blink Stop scores and theme and skin preferences on this installation? This cannot be undone. Copies saved in other apps are not deleted.')) return;
    button.disabled = true;
    try {
        clearStoredGameData(localStorage);
        document.body.classList.remove('theme-purple', 'theme-demo', 'skin-thanksgiving', 'skin-christmas', 'skin-newyear', 'skin-party');
        status.textContent = 'Local scores and theme and skin preferences cleared.';
        if (window.Capacitor?.isNativePlatform?.()) {
            const { Filesystem, Directory } = await import('../vendor/native.js');
            // The last photo, card and blink clip that were shared from the app. One that was never
            // made is not there to delete, which is fine.
            await Promise.allSettled(['blink-stop-selfie.jpg', 'blink-stop-result.png', 'blink-stop-clip.mp4', 'blink-stop-clip.webm']
                .map(path => Filesystem.deleteFile({ path, directory: Directory.Cache })));
        }
    } catch (error) {
        status.textContent = 'Could not clear all local data. Clear this site or app data in your device settings.';
    } finally {
        button.disabled = false;
    }
});

// A grown-up can have the birth year asked again, for example after a child answered it on a
// shared phone. A sum keeps small hands from doing it by accident.
const form = document.getElementById('ask-again-form'), answer = document.getElementById('ask-again-answer');
const sum = document.getElementById('ask-again-sum'), again = document.getElementById('ask-again-status');
let product = 0;
function newSum() {
    const a = 12 + Math.floor(Math.random() * 8), b = 6 + Math.floor(Math.random() * 4);
    product = a * b;
    sum.textContent = `${a} × ${b}`;
    answer.value = '';
}
newSum();
form.addEventListener('submit', event => {
    event.preventDefault();
    if (Number(answer.value.trim()) !== product) { again.textContent = 'Not quite. Here is a new one.'; newSum(); return; }
    try { safeStorage().removeItem(SHARE_KEY); } catch { /* nothing was saved */ }
    again.textContent = 'Done. The game asks the next time someone shares.';
    newSum();
});
