import { parseChallenge, parseChallengeLink, challengeCode, challengeFrom, challengeOutcome, sharePayload, modes } from './share.mjs';
import { drawScoreCard } from './scoreCard.mjs';
import { exportNativeCard } from './deviceActions.mjs';

export function createSocialUI(startChallenge, { onLinkedChallenge = () => {}, shareGate } = {}) {
    const el = id => document.getElementById(id);
    const panel = el('social-result'), card = el('score-card'), status = el('social-status');
    let result = null, cardUrl = '', cardFile = null, busy = false, skin = 'CLASSIC';
    // URL fragments stay out of the HTTP request. Never request a camera on arrival.
    function prepareLinkedChallenge() {
      if (window.location.hash.startsWith('#challenge=')) {
        try {
            const { code, skin: linkSkin, challenge } = parseChallengeLink(window.location.hash);
            el('challenge-input').value = code;
            el('challenge-status').textContent = `${modes[challenge.mode]} challenge ready. The camera stays off until you tap to play.`;
            onLinkedChallenge(challenge, linkSkin);
        } catch (error) { el('challenge-status').textContent = 'Invalid challenge link. Ask your friend for a new code.'; }
      }
    }
    prepareLinkedChallenge();
    window.addEventListener('hashchange', prepareLinkedChallenge);
    el('challenge-form').addEventListener('submit', event => {
        event.preventDefault();
        try {
            const challenge = parseChallenge(el('challenge-input').value.trim());
            el('challenge-status').textContent = '';
            startChallenge(challenge);
        } catch (error) { el('challenge-status').textContent = error.message; }
    });
    el('friend-turn-btn').addEventListener('click', () => {
        if (!result || busy) return;
        startChallenge(challengeFrom(result));
    });
    el('share-card-btn').addEventListener('click', shareGate.when(async () => {
        if (!result || busy) return;
        busy = true; el('share-card-btn').disabled = true;
        const payload = sharePayload(result, skin), url = cardUrl, file = cardFile;
        try {
            if (window.Capacitor?.isNativePlatform?.()) await exportNativeCard(url, payload);
            else if (file && navigator.share && navigator.canShare?.({ files: [file] })) await navigator.share({ ...payload, files: [file] });
            else { status.textContent = 'Use Save Card, then attach the image in your social app.'; return; }
            status.textContent = 'Share sheet closed. Your chosen app controls posting.';
        } catch (error) {
            status.textContent = error.name === 'AbortError' ? 'Sharing cancelled. Your card is still here.' : 'Sharing unavailable. Try Save Card and attach it yourself.';
        } finally { busy = false; el('share-card-btn').disabled = false; }
    }));
    el('save-card-btn').addEventListener('click', shareGate.when(async () => {
        if (!result || busy) return;
        if (window.Capacitor?.isNativePlatform?.()) { el('share-card-btn').click(); return; }
        const a = document.createElement('a'); a.href = cardUrl; a.download = 'blink-stop-challenge.png'; a.click();
        status.textContent = 'Download requested. Attach the card in your social app.';
    }));
    return {
        reset() { result = null; cardUrl = ''; cardFile = null; panel.classList.add('hidden'); card.removeAttribute('src'); el('challenge-caption').value = ''; status.textContent = ''; el('challenge-outcome').textContent = ''; el('friend-turn-btn').disabled = true; },
        render(value, challenge, skinId) {
            this.reset();
            if (!value) return;
            result = value;
            skin = skinId;
            el('challenge-caption').value = sharePayload(result, skinId).text;
            el('friend-turn-btn').disabled = !challengeCode(result);
            el('challenge-outcome').textContent = challengeOutcome(result, challenge);
            panel.classList.remove('hidden');
        },
        // The picture card takes a moment to draw, so the game asks for it once the round's
        // clip has its frames, or when the share sheet opens. Its bytes are ready before any
        // tap, which browsers require for sharing.
        drawCard() {
            if (!result || cardUrl) return;
            cardUrl = drawScoreCard(document.createElement('canvas'), result, skin);
            const text = atob(cardUrl.split(',')[1]), bytes = new Uint8Array(text.length);
            for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
            cardFile = typeof File === 'function' ? new File([bytes], 'blink-stop-challenge.png', { type: 'image/png' }) : null;
            card.src = cardUrl;
        }
    };
}
