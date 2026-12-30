import { clearStoredGameData } from './localData.mjs';

const button = document.getElementById('clear-local-data');
const status = document.getElementById('clear-status');
button.addEventListener('click', async () => {
    if (!confirm('Delete your Blink Stop scores and theme and skin preferences on this installation? This cannot be undone. Copies saved in other apps are not deleted.')) return;
    button.disabled = true;
    try {
        clearStoredGameData(localStorage);
        document.body.classList.remove('theme-purple', 'theme-demo', 'skin-thanksgiving', 'skin-christmas', 'skin-newyear', 'skin-party', 'skin-valentine');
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
