import { checkBlink, setBlinkThreshold, resetBlinkState, getBlinkThreshold, getBlinkLine, setFaceBaseline } from './blinkDetection.js';
import { audioManager } from './audioManager.js';

import { createFaceLossTracker, createCalibrationTracker, createTrackingFreshness, createTapBlink, createBlinkTest, blinkLineFor, DEFAULT_LINE, createFaceBaseline } from './gameRules.mjs';
import { createSerializedInference } from './inference.mjs';
import { appendScore } from './leaderboard.mjs';
import { cameraErrorMessage, graphicsAvailable, noGraphicsError, NO_GRAPHICS_MESSAGE } from './cameraHelp.mjs';
import { createGameOverCameraStop } from './roundLifecycle.mjs';
import { sharePayload, shareClipboardText, formatScore, LOWER_WINS, inviteLine, challengeUrl, challengeHeadline, dareMessage, RACE_MODES, PUBLIC_PLAY_URL, MIDNIGHT_URL } from './share.mjs';
import { createSurpriseRound, createRewardedDemo } from './surprise.mjs';
import { createSocialUI } from './social.mjs';
import { SKINS, skinsNow, SKIN_STORAGE_KEY, resolveSkin, storedSkinValue, drawSkinOverlay, composeSelfie, selfieCaption, BRAND_LOGO_SRC, tableChallenge, mediaShareText } from './skins.mjs';
import { createVersusMatch, createFaceLock } from './versus.mjs';
import { parseNames, createParty, createDeck, forfeitCards, jokeCards, savePartySnapshot, loadPartySnapshot, clearPartySnapshot } from './party.mjs';
import { dateKey, dailyNumber, dailySeed, seededRandom, readDaily, writeDaily, recordDaily, currentStreak, dailyCardText, dailyShareText, DAILY_URL } from './daily.mjs';
import { drawReel } from './reel.mjs';
import { createBalloonRound, drawBalloons, BALLOON_MISSES, balloonColors, balloonLevel } from './balloons.mjs';
import { newSeed, encodeRace, createGhost } from './race.mjs';
import { createRushRound, drawRush, rushTrail, RUSH_LIVES } from './rush.mjs';
import { createArcade, ARCADE_LIVES, SHARP_LOOKS } from './arcade.mjs';
import { DUO_LOOKS, DUO_LOOK_KEY, defaultDuoLook } from './duo.mjs';
import { SAFE_COUNT, canPick, nextSafe, readStars, safeChapter, starText, starsOf, totalStars, withStars, writeStars } from './safe.mjs';
import { POINT_GAMES, POINT_MODES, pointTitle } from './pointGames.mjs';
import { midnightSeason, midnightFirst, midnightLinkOpen, midnightYear, countdownFor, drawMidnight, PARTY_MS } from './midnight.mjs';
import { createFlashRound, FLASH_TIMEOUT_MS } from './flash.mjs';
import { createBeatRound, BEAT_LIVES, drawBeat } from './beat.mjs';
import { clipSupported, createClipBuffer, encodeClip, pickClipType, clipExtension } from './clip.mjs';
import { pumpDollars, pumpMiss, formatDollars, PUMP_TARGET } from './pump.mjs';
import { createHaptics, confetti, drawCallout, countUp, prefersReducedMotion } from './feedback.mjs';
import { setupAppBanner } from './appBanner.mjs';
import { createDebugTrace, wantsDebugTrace } from './debugTrace.mjs';
import { createTracker, createFreezeCheck, withTimeout, countDownload } from './tracker.mjs';
import { createWakeLock } from './wakeLock.mjs';
import { safeStorage } from './localData.mjs';

// Scores, streaks and choices. Never touch localStorage directly: a browser that blocks
// cookies throws on the first touch (see safeStorage).
const store = safeStorage(() => localStorage);

// DOM Elements
const videoElement = document.getElementsByClassName('input_video')[0];
const canvasElement = document.getElementsByClassName('output_canvas')[0];
const canvasCtx = canvasElement.getContext('2d');
const container = document.querySelector('.container');

// Screens
const menuScreen = document.getElementById('menu-screen');
const gameHud = document.getElementById('game-hud');
const gameOverScreen = document.getElementById('game-over-screen');
const calibrationScreen = document.getElementById('calibration-screen');
const enduranceScreen = document.getElementById('endurance-screen');

const uploadProgress = document.getElementById('upload-progress');
const calibrationLoader = document.querySelector('.loader-bar');
const calibrationStatus = document.getElementById('calibration-status');
const calibrationHint = document.getElementById('calibration-hint');
const restartCameraBtn = document.getElementById('restart-camera-btn');

// UI Elements
const modeBtns = document.querySelectorAll('.mode-btn');
const modeSelection = document.querySelector('.mode-selection');
const optionBtns = document.querySelectorAll('.option-btn');
const precisionOptions = document.getElementById('precision-options');
const precisionBackBtn = document.getElementById('precision-back-btn');
const surpriseOptions = document.getElementById('surprise-options');
const surpriseSound = document.getElementById('surprise-sound');
const surpriseOverlay = document.getElementById('surprise-overlay');
const demoScreen = document.getElementById('demo-ad-screen');
const demoCountdown = document.getElementById('demo-countdown');
const demoClaimBtn = document.getElementById('demo-claim-btn');
const demoBonusBtn = document.getElementById('demo-bonus-btn');
const restartBtn = document.getElementById('restart-btn');
const menuBtn = document.getElementById('menu-btn');
const loadingMsg = document.getElementById('loading-msg');
const loadingCancelBtn = document.getElementById('loading-cancel-btn');
const loadingDownload = document.getElementById('loading-download');
const loadingBar = document.getElementById('loading-bar');
const loadingBarFill = document.getElementById('loading-bar-fill');
const loadingNote = document.getElementById('loading-note');
// How much of the eye tracker's first download has arrived (0 to 1); null when nothing is counted.
let trackerArrived = null, waitingForTracker = false;
function drawDownload() {
    const shown = waitingForTracker && trackerArrived !== null;
    loadingDownload?.classList.toggle('hidden', !shown);
    if (!shown || !loadingDownload) return;
    const percent = Math.floor(trackerArrived * 100);
    loadingBarFill.style.width = `${percent}%`;
    loadingBar.setAttribute('aria-valuenow', String(percent));
    const note = percent >= 100 ? 'Almost ready…' : `${percent}%, first time only`;
    if (loadingNote.textContent !== note) loadingNote.textContent = note;
}
// The full-screen "starting" cover, always with a way out of it.
function showLoading(text, { tracker: forTracker = false } = {}) {
    loadingMsg.innerText = text;
    loadingMsg.style.display = 'block';
    loadingCancelBtn?.classList.remove('hidden');
    waitingForTracker = forTracker;
    drawDownload();
}
function hideLoading() {
    loadingMsg.style.display = 'none';
    loadingCancelBtn?.classList.add('hidden');
    waitingForTracker = false;
    drawDownload();
}
const cameraError = document.getElementById('camera-error');
const cameraProblem = document.getElementById('camera-problem');
const cameraRetryBtn = document.getElementById('camera-retry-btn');
const eyeTrackingStatus = document.getElementById('eye-tracking-status');
const precisionTargetLabel = document.getElementById('precision-target-label');
const scoreDisplay = document.getElementById('score');
const targetDisplay = document.getElementById('target-display');
const hudLabel = document.getElementById('hud-label');
const eyeStatusDisplay = document.getElementById('eye-status');
const gameOverTitle = document.getElementById('game-over-title');
const finalScoreLabel = document.getElementById('final-score-label');
const finalScoreVal = document.getElementById('final-score-val');
const leaderboardList = document.getElementById('leaderboard-list');

const saveScoreBtn = document.getElementById('save-score-btn');
const playerNameInput = document.getElementById('player-name-input');
const shareBtn = document.getElementById('share-btn');
const selfieContainer = document.getElementById('selfie-container');
const selfiePreview = document.getElementById('selfie-preview');
const selfieBtn = document.getElementById('selfie-btn');
const skinBtns = document.querySelectorAll('.skin-btn');
const skinGreeting = document.getElementById('skin-greeting');
let selfieFile = null;

// Holiday/party skin: hats on the camera view, matching colors, and a framed photo.
let currentSkin = 'CLASSIC';
function applySkin(id, remember = false) {
    currentSkin = SKINS[id] ? id : 'CLASSIC';
    for (const key of Object.keys(SKINS)) document.body.classList.remove(`skin-${key.toLowerCase()}`);
    if (currentSkin !== 'CLASSIC') document.body.classList.add(`skin-${currentSkin.toLowerCase()}`);
    skinBtns.forEach(btn => {
        btn.setAttribute('aria-checked', String(btn.dataset.skin === currentSkin));
        btn.tabIndex = btn.dataset.skin === currentSkin ? 0 : -1;
    });
    if (skinGreeting) skinGreeting.textContent = SKINS[currentSkin].menuLine;
    if (remember) {
        try { store.setItem(SKIN_STORAGE_KEY, storedSkinValue(currentSkin)); }
        catch (err) { console.warn('Skin preference not saved:', err); }
    }
}
try { applySkin(resolveSkin(store.getItem(SKIN_STORAGE_KEY))); }
catch (err) { applySkin(resolveSkin(null)); }
// Holiday looks come and go with their holiday (skinsNow). One a friend's link put on stays to pick.
const skinOffered = btn => skinsNow().includes(btn.dataset.skin) || btn.dataset.skin === currentSkin;
function offerSkins() { skinBtns.forEach(btn => btn.classList.toggle('hidden', !skinOffered(btn))); }
offerSkins();
skinBtns.forEach(btn => {
    btn.addEventListener('click', () => applySkin(btn.dataset.skin, true));
    // One stop for Tab, arrows move between looks, like any set of radio buttons.
    btn.addEventListener('keydown', event => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const offered = [...skinBtns].filter(skinOffered), next = offered[(offered.indexOf(btn) + step + offered.length) % offered.length];
        applySkin(next.dataset.skin, true);
        next.focus();
    });
});

// The galleries of Sharpeye (two) and Two Heads (three, with Cupid's hearts), picked on the same
// screen as the face filter. Each game remembers its own.
const SHARP_LOOK_KEY = 'blink_sharp_look';
const LOOKS = { SHARPEYE: { key: SHARP_LOOK_KEY, all: SHARP_LOOKS, first: () => SHARP_LOOKS[0] }, DUO: { key: DUO_LOOK_KEY, all: DUO_LOOKS, first: () => defaultDuoLook() } };
let lookGame = 'SHARPEYE';
const sharpLookBox = document.getElementById('sharp-looks');
const sharpLookBtns = document.querySelectorAll('.look-btn');
let sharpLook = SHARP_LOOKS[0];
function applySharpLook(id, remember = false) {
    const looks = LOOKS[lookGame];
    sharpLook = looks.all.includes(id) ? id : looks.first();
    sharpLookBtns.forEach(btn => {
        btn.classList.toggle('hidden', !looks.all.includes(btn.dataset.look));
        btn.setAttribute('aria-checked', String(btn.dataset.look === sharpLook));
        btn.tabIndex = btn.dataset.look === sharpLook ? 0 : -1;
    });
    if (remember) { try { store.setItem(looks.key, sharpLook); } catch { /* storage unavailable */ } }
}
function useLooksOf(game) {
    lookGame = game;
    try { applySharpLook(store.getItem(LOOKS[game].key)); } catch { applySharpLook(null); }
}
useLooksOf('SHARPEYE');
sharpLookBtns.forEach(btn => {
    btn.addEventListener('click', () => applySharpLook(btn.dataset.look, true));
    btn.addEventListener('keydown', event => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const offered = [...sharpLookBtns].filter(b => LOOKS[lookGame].all.includes(b.dataset.look)), next = offered[(offered.indexOf(btn) + step + offered.length) % offered.length];
        applySharpLook(next.dataset.look, true);
        next.focus();
    });
});

// Safecracker: the safe to start on, and the stars each one has been opened with.
const safePick = document.getElementById('safe-pick'), safeBack = document.getElementById('safe-back'), safeOn = document.getElementById('safe-on');
const safeName = document.getElementById('safe-name'), safeStarsText = document.getElementById('safe-stars'), safeTile = document.getElementById('safe-tile');
let safeStars = readStars(store), safeStart = null; // null: the first one not opened yet
const safeNumber = () => safeStart ?? nextSafe(safeStars);
function renderSafePick() {
    const n = safeNumber(), won = starsOf(safeStars, n);
    if (safeName) safeName.textContent = `Safe ${n} · ${safeChapter(n).name}`;
    if (safeStarsText) { safeStarsText.textContent = starText(won); safeStarsText.setAttribute('aria-label', won ? `${won} of 3 stars` : 'Not opened yet'); }
    if (safeBack) safeBack.disabled = !canPick(safeStars, n - 1);
    if (safeOn) safeOn.disabled = !canPick(safeStars, n + 1);
}
function stepSafe(by) { if (canPick(safeStars, safeNumber() + by)) { safeStart = safeNumber() + by; renderSafePick(); } }
safeBack?.addEventListener('click', () => stepSafe(-1));
safeOn?.addEventListener('click', () => stepSafe(1));
function renderSafeTile() { if (safeTile && safeStars) safeTile.textContent = `Safe ${nextSafe(safeStars)} is next · ${totalStars(safeStars)} of ${SAFE_COUNT * 3} ★`; }
renderSafeTile();
function keepSafeStars(number, count) { safeStars = withStars(safeStars, number, count); writeStars(store, safeStars); renderSafeTile(); }

// Party features: head-to-head, party tournament, blink reel, forfeits, distraction jokes.
const partyOptions = document.getElementById('party-options');
const partyScreen = document.getElementById('party-screen');
const partyTitle = document.getElementById('party-title');
const partyMessage = document.getElementById('party-message');
const partyStandings = document.getElementById('party-standings');
const partyDareBox = document.getElementById('party-dare-box');
const partyDare = document.getElementById('party-dare');
const partyGoBtn = document.getElementById('party-go-btn');
const partySkipBtn = document.getElementById('party-skip-btn');
const partyReelBtn = document.getElementById('party-reel-btn');
const partyReelStatus = document.getElementById('party-reel-status');
const partyNextBtn = document.getElementById('party-next-btn');
const dareBox = document.getElementById('dare-box');
const dareText = document.getElementById('dare-text');
const jokeCard = document.getElementById('joke-card');
const olympicsOptions = document.getElementById('olympics-options');
const balloonLayer = document.getElementById('balloon-layer');
const balloonCtx = balloonLayer.getContext('2d');
let balloonRound = null, balloonFrameId = null, balloonEnd = null;
// Balloon Pop, Flash and Blink Beat count every deliberate blink, even a one-frame one.
const tapBlink = createTapBlink();
const livesDisplay = document.getElementById('lives-display');
// Flash uses one stage: a big light, a line of text and progress dots.
const quickStage = document.getElementById('quick-stage');
const quickLight = document.getElementById('quick-light');
const quickText = document.getElementById('quick-text');
const quickDots = document.getElementById('quick-dots');
let quickRound = null, quickFrameId = null, quickEnd = null;

// Face filter pick: a game started from the menu first shows the live camera with the
// skin on your face, so you choose your look right before playing. Retry skips it.
const skinPickScreen = document.getElementById('skin-pick-screen');
const skinPickMode = document.getElementById('skin-pick-mode');
const SKIN_PICK_MODES = ['CLASSIC', 'PRECISION', 'PUMP', 'ENDURANCE', 'DAILY', 'VERSUS', 'DISTRACT', 'BALLOON', 'FLASH', 'BEAT', 'SURPRISE', 'RUSH', 'MIDNIGHT', ...POINT_MODES];
const MODE_NAMES = { CLASSIC: "Don't Blink", PRECISION: 'Precision', PUMP: 'Gas Pump', ENDURANCE: '30 Seconds', DAILY: 'Daily', VERSUS: 'Stare-Down', DISTRACT: 'Jokes', BALLOON: 'Balloon Pop', FLASH: 'Flash', BEAT: 'Blink Beat', SURPRISE: 'Surprise', RUSH: 'Blink Rush', MIDNIGHT: 'Midnight', ...Object.fromEntries(POINT_MODES.map(mode => [mode, POINT_GAMES[mode].name])) };
let pickSkinNext = false;
let shareLine = 'Think you can beat me?'; // invite text that travels with a shared photo
let shareUrl = PUBLIC_PLAY_URL; // challenge link that travels with a shared photo or clip
let party = null;            // active party tournament, in memory only
let partyStage = null;       // NEXT_TURN | FINAL | CHAMPION
let partyTurn = false;       // the current round is a party turn
let partyReel = [];          // [{ url, name }] framed photos from this party only
let reelUrl = '', reelFile = null;
let versusMatch = null, versusEvent = null, versusLastFrame = null, versusStartedAt = 0;
let versusNames = null;      // [left, right] names for a party final
let dareDeck = null, dareTarget = '', jokeDeck = null, jokeShownAt = -Infinity;

// UI Elements (New - World Record & Precision)
const worldRecordDisplay = document.getElementById('world-record-display');
const wrValue = document.getElementById('wr-value');
const challengeHud = document.getElementById('challenge-hud');
const challengeHudValue = document.getElementById('challenge-hud-value');
const challengeHudLabel = document.getElementById('challenge-hud-label');

// ---------- Blink clip ----------
// While a solo round runs, the last few seconds of the camera view are kept as small
// frames in memory. After a blink they become a short video, made on this phone.
const CLIP_MODES = ['CLASSIC', 'PRECISION', 'PUMP', 'ENDURANCE', 'DAILY', 'SURPRISE', 'DISTRACT', 'FLASH', 'BALLOON', 'VERSUS', 'RUSH', 'MIDNIGHT', ...POINT_MODES];
const clipBtn = document.getElementById('clip-btn');
const clipPreview = document.getElementById('clip-preview');
const clipCanMake = clipSupported(window);
const clip = createClipBuffer({ makeCanvas: () => document.createElement('canvas') });
let clipBlob = null, clipFile = null, clipUrl = '', clipMaking = false, clipEncoding = false;
let clipCaption = null, clipSkin = 'CLASSIC', clipToken = 0, clipFinishTimer = null, lastFrameAt = 0;

function updateClipButton() {
    clipBtn.classList.toggle('hidden', !clipCanMake || (!clipMaking && !clipBlob));
    clipBtn.disabled = !clipBlob;
    clipBtn.innerText = clipBlob ? 'Share clip' : 'Making your clip…';
    updateQuickShare();
}

// The Blink Stop logo for shared photos and clips: the app icon the game already ships,
// drawn on the device. If it hasn't loaded, the name is drawn on its own.
const brandLogo = new Image();
brandLogo.src = BRAND_LOGO_SRC;

// One tap after a round: the clip (or, without one, the framed photo) straight to the
// phone's share sheet, where TikTok and Instagram Reels sit. Nothing is uploaded by us.
const quickShare = document.getElementById('quick-share');
const quickShareBtn = document.getElementById('quick-share-btn');
const quickShareNote = document.getElementById('quick-share-note');
function quickShareHint() {
    return tableChallenge(currentSkin) ? 'Post it to TikTok or Reels: who blinks first at your table?' : 'Post it to TikTok or Reels and dare a friend.';
}
function updateQuickShare() {
    if (!quickShareBtn) return;
    const hasPhoto = !!selfieFile || !!selfiePreview?.src;
    const icon = tableChallenge(currentSkin) ? '🦃 ' : '';
    quickShare.classList.toggle('hidden', !clipBlob && !clipMaking && !hasPhoto);
    quickShareBtn.disabled = !clipBlob && clipMaking;
    quickShareBtn.innerText = clipBlob ? `${icon}Share your clip` : clipMaking ? 'Making your clip…' : `${icon}Share your photo`;
    quickShareNote.innerText = quickShareHint();
}

function clearClip() {
    clipToken++;
    clearTimeout(clipFinishTimer);
    clip.reset();
    clipBlob = null; clipFile = null; clipMaking = false; clipEncoding = false;
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    clipUrl = '';
    clipPreview.removeAttribute('src');
    clipPreview.classList.add('hidden');
    updateClipButton();
}

const CLIP_STATES = ['PLAYING', 'ENDURANCE', 'FLASH', 'BALLOON', 'VERSUS', 'RUSH', 'ARCADE'];
// Games drawn over the camera: their clips show the game too, as the player saw it.
const LAYER_MODES = ['BALLOON', 'RUSH', 'MIDNIGHT', ...POINT_MODES];
function captureClipFrame(now) {
    if (!clipCanMake || !CLIP_MODES.includes(currentMode)) return;
    if (!CLIP_STATES.includes(gameState) && !clip.waiting) return;
    // Balloon Pop's clip shows the balloons too: the camera and the balloon layer are
    // composed the way the player saw them, so that frame is not mirrored again.
    if (LAYER_MODES.includes(currentMode)) clip.push(balloonClipSource(), now, { mirror: false });
    else clip.push(canvasElement, now);
    if (clip.ready) makeClip();
}

let clipView = null;
function balloonClipSource() {
    const lw = balloonLayer.width, lh = balloonLayer.height;
    const cw = canvasElement.width, ch = canvasElement.height;
    if (!(lw > 0 && lh > 0 && cw > 0 && ch > 0)) return canvasElement;
    const scale = Math.min(1, 400 / Math.max(lw, lh));
    const w = Math.max(1, Math.round(lw * scale)), h = Math.max(1, Math.round(lh * scale));
    clipView ||= document.createElement('canvas');
    if (clipView.width !== w) clipView.width = w;
    if (clipView.height !== h) clipView.height = h;
    const ctx = clipView.getContext('2d');
    // The camera fills the screen like the page's object-fit: cover, mirrored like the page.
    const s = Math.max(w / cw, h / ch), dw = cw * s, dh = ch * s;
    ctx.setTransform(-1, 0, 0, 1, w, 0);
    ctx.drawImage(canvasElement, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!balloonLayer.classList.contains('hidden')) ctx.drawImage(balloonLayer, 0, 0, w, h);
    return clipView;
}

// Called from endGame: only a real blink gets a clip.
function startClip(reason, elapsed, score) {
    // Flash makes a clip of the last try's blink, with the reaction time instead of a clock.
    const flashHit = reason === 'QUICK_OVER' && currentMode === 'FLASH' && quickEnd?.lastHit;
    // Balloon Pop: the clip ends on the balloon that got away, then your face after.
    const balloonOver = reason === 'BALLOON_OVER' && currentMode === 'BALLOON' && balloonEnd && !balloonEnd.faceLost;
    const rushOver = reason === 'RUSH_OVER' && rushEnd && !rushEnd.faceLost;
    const newYearSeen = reason === 'WIN_MIDNIGHT';
    const arcadeOver = reason === 'ARCADE_OVER' && arcadeEnd && !arcadeEnd.faceLost;
    const noClock = flashHit || balloonOver || rushOver || arcadeOver || currentMode === 'MIDNIGHT';
    if ((reason !== 'BLINK' && !flashHit && !balloonOver && !rushOver && !arcadeOver && !newYearSeen) || !clipCanMake || !CLIP_MODES.includes(currentMode) || !clip.mark(lastFrameAt, noClock ? NaN : elapsed)) {
        clip.reset();
        return;
    }
    const caption = selfieCaption({ reason, mode: currentMode, elapsed, target: precisionTarget, score });
    if (currentMode === 'PUMP') caption.timeLabel = seconds => formatDollars(pumpDollars(seconds));
    beginClip(balloonOver ? { ...caption, stamp: 'Game over', before: 'Pop them all…' }
        : arcadeOver ? { ...caption, stamp: 'Game over', before: POINT_GAMES[currentMode].before }
        : rushOver ? { ...caption, stamp: 'Game over', before: 'Blink Rush…' }
            : currentMode === 'MIDNIGHT' ? { ...caption, stamp: newYearSeen ? `${midnightYear()}!` : 'Blink!', before: "Don't blink into the New Year…" } : caption);
}

// The stare-down final (and any stare-down) gets a clip of the blink that decided it.
function startVersusClip(caption, elapsed) {
    if (!clipCanMake || !clip.mark(lastFrameAt, elapsed)) { clip.reset(); return; }
    beginClip({ ...caption, before: 'First to blink loses…' });
}

function beginClip(caption) {
    clipMaking = true;
    clipCaption = caption;
    clipSkin = currentSkin;
    clearTimeout(clipFinishTimer);
    // If the camera stops before the after-blink frames arrive, make it from what we have.
    clipFinishTimer = setTimeout(() => { if (clip.finish()) makeClip(); }, 2500);
    updateClipButton();
}

const CLIP_LIMIT_MS = 20000;
// A video made while the page is hidden comes out in slow motion (timers crawl there), so
// stop, keep the frames, and make it when the player is back.
function pauseClip() {
    if (!clipEncoding) return;
    clipToken++;
    clipEncoding = false;
}

function makeClip() {
    if (!clipMaking || clipEncoding || !clip.ready || document.hidden) return;
    clipEncoding = true;
    clearTimeout(clipFinishTimer);
    const token = clipToken;
    // Some browsers never finish a recording: after a while, offer the photo instead.
    withTimeout(encodeClip(clip, { skinId: clipSkin, caption: clipCaption, logo: brandLogo, doc: document, Recorder: window.MediaRecorder, type: pickClipType(window.MediaRecorder), cancelled: () => token !== clipToken }), CLIP_LIMIT_MS, 'ClipTimeoutError')
        .then(blob => {
            if (token !== clipToken) return;
            clipBlob = blob;
            const name = `blink-stop-clip.${clipExtension(blob.type)}`;
            clipFile = typeof File === 'function' ? new File([blob], name, { type: blob.type }) : null;
            clipUrl = URL.createObjectURL(blob);
            clipPreview.src = clipUrl;
            clipPreview.classList.remove('hidden');
            clipPreview.play?.().catch(() => {});
        })
        .catch(err => console.warn('Blink clip skipped:', err))
        .finally(() => {
            if (token !== clipToken) return;
            clipToken++; // a recording that timed out stops itself
            clip.reset(); // the finished video replaces the frames
            clipMaking = false;
            clipEncoding = false;
            updateClipButton();
        });
}

// Shares the finished clip: the app's share sheet, the browser's share sheet with the
// video file, or a download where neither exists. On the web nothing is awaited before
// navigator.share, so Safari still counts it as the player's tap.
// Resolves to 'shared', 'cancelled' or 'downloaded'; the app's share throws when cancelled.
async function shareClipFile() {
    const name = `blink-stop-clip.${clipExtension(clipBlob.type)}`;
    const text = mediaShareText(clipSkin, shareLine, shareUrl);
    if (window.Capacitor?.isNativePlatform?.()) {
        const { exportNativeClip } = await import('./deviceActions.mjs');
        await exportNativeClip(clipBlob, name, text);
        return 'shared';
    }
    if (clipFile && navigator.share && navigator.canShare?.({ files: [clipFile] })) {
        try {
            await navigator.share({ files: [clipFile], title: 'Blink Stop', text });
            return 'shared';
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled'; // The clip stays here.
        }
    }
    const link = document.createElement('a');
    link.download = name;
    link.href = clipUrl;
    link.click();
    return 'downloaded';
}

clipBtn.addEventListener('click', async () => {
    if (!clipBlob || clipBtn.disabled) return;
    if (window.Capacitor?.isNativePlatform?.()) {
        clipBtn.disabled = true;
        try {
            await shareClipFile();
            clipBtn.innerText = 'Share clip';
        } catch (error) {
            clipBtn.innerText = 'Share cancelled. Try again';
        } finally {
            clipBtn.disabled = false;
        }
        return;
    }
    await shareClipFile();
});
const finalScoreSub = document.getElementById('final-score-sub');
const gameOverWorldRecord = document.getElementById('game-over-world-record');

// Face Tracking Status
const faceStatus = document.getElementById('face-status');
const faceStatusText = document.getElementById('face-status-text');

// Game State
let gameState = 'MENU'; 
let currentMode = 'CLASSIC'; 
let startTime = 0;
// Round clock: stops while a "leave the game?" question is open, so cancelling it carries
// on where the round was instead of counting the pause as a face lost or notes missed.
let pausedMs = 0;
function clock() { return performance.now() - pausedMs; }
// Glancing away in a timed round: a short "come back" countdown with the clock paused,
// twice per round, before losing your face ends the run. Blinks can't be seen while
// away, so the clock never runs then and a third glance ends the round as before.
const PRECISION_CLOCK_SHOWN_S = 3;
const GLANCE_GRACE_MS = 3000;
const TIMED_MODES = ['CLASSIC', 'ENDURANCE', 'DAILY', 'DISTRACT', 'SURPRISE', 'MIDNIGHT'];
const GLANCES_PER_ROUND = 2;
let awaySince = null, awayFrozenMs = 0, glancesLeft = GLANCES_PER_ROUND;
function resetGlance() { awaySince = null; glancesLeft = GLANCES_PER_ROUND; document.getElementById('come-back')?.classList.add('hidden'); }
// Called every frame of a timed round. Returns true when the round should end.
function glanceAwayOver(now) {
    const banner = document.getElementById('come-back');
    if (!tracking.stale(now)) {
        if (awaySince !== null) { awaySince = null; banner?.classList.add('hidden'); }
        return false;
    }
    if (awaySince === null) {
        if (glancesLeft <= 0) return true;
        glancesLeft--;
        awaySince = now;
        awayFrozenMs = Date.now() - startTime;
        banner?.classList.remove('hidden');
    }
    startTime = Date.now() - awayFrozenMs; // the clock stays paused while you're away
    const left = GLANCE_GRACE_MS - (now - awaySince);
    if (left <= 0) { banner?.classList.add('hidden'); return true; }
    if (banner) banner.textContent = `Come back! ${Math.ceil(left / 1000)}`;
    return false;
}
// Tap games (Balloon Pop, Flash, Blink Beat): a lost face pauses the game with the same
// "Come back!" countdown instead of ending it, so passing the phone or turning away to
// laugh doesn't throw the round. Twice per round; the game's own clock is frozen meanwhile.
let tapAwayAt = null; // performance.now() when the pause began
function tapAwayCheck() {
    const banner = document.getElementById('come-back');
    if (tapAwayAt === null) {
        if (!tracking.stale(clock())) return 'OK';
        if (glancesLeft <= 0) return 'OVER';
        glancesLeft--;
        tapAwayAt = performance.now();
        tapBlink.reset();
        banner?.classList.remove('hidden');
    }
    const left = GLANCE_GRACE_MS - (performance.now() - tapAwayAt);
    if (left <= 0) { banner?.classList.add('hidden'); return 'OVER'; }
    if (banner) banner.textContent = `Come back! ${Math.ceil(left / 1000)}`;
    return 'PAUSED';
}
// The face is back: the paused time doesn't count, and tracking starts fresh.
function tapAwayResume() {
    if (tapAwayAt === null) return;
    const away = performance.now() - tapAwayAt;
    tapAwayAt = null;
    pausedMs += away;
    startTime += away;
    document.getElementById('come-back')?.classList.add('hidden');
    tracking.reset(clock());
    faceLoss.reset();
    tapBlink.reset();
}
function tapAwayReset() {
    tapAwayAt = null;
    glancesLeft = GLANCES_PER_ROUND;
    document.getElementById('come-back')?.classList.add('hidden');
}
// Called with each tracked eye in a tap game. Returns the round time to use for it.
function tapFaceSeen(now) {
    if (tapAwayAt !== null) { tapAwayResume(); now = clock(); }
    else if (tracking.stale(now)) tracking.reset(now);
    tracking.observe(now);
    faceLoss.observe(true, now);
    return now;
}
function confirmDuringRound(message) {
    const askedAt = performance.now();
    const ok = confirm(message);
    if (!ok) {
        const away = performance.now() - askedAt;
        pausedMs += away;
        startTime += away;
        faceLoss.reset();
        tapBlink.reset();
    }
    return ok;
}
let animationFrameId;
let calibrationFrameId;
let precisionTarget = 10.00;
let precisionChoice = 10; // The player's own pick; Precision starts with it in one tap. 
let calibrationStartTime = 0;
let calibrationLastFrame = null;
let calibrationFirstFrame = null;
const calibrationHintText = 'Face the camera with your eyes comfortably open. Put a light in front of you, not behind you.';
let calibrationLastEye = null;
let lastScore = null;
let lastResult = null;
let activeChallenge = null;
let currentEAR = 0.3;
let baselineEAR = 0.3;
let minEARValue = 0.3;
let cameraSession = 0;
let surpriseRound = null;
let soundEnabled = true;
// One remembered sound switch (on Pick Your Look) for the beat, heartbeat and drone.
let soundPref = true;
// Haptics: the phone's tap engine in the app, vibration on Android web; remembered like sound.
const haptics = createHaptics();
// Point iPhone web players to the App Store app (not shown inside the app, or where Safari's own banner shows).
setupAppBanner(document, window);
try { haptics.enabled = store.getItem('blink_haptics') !== 'off'; } catch { /* storage unavailable */ }
const hapticsToggle = document.getElementById('haptics-toggle');
function renderHapticsToggle() {
    if (!hapticsToggle) return;
    // Hidden where the phone can't vibrate at all (iPhone Safari): the effects still show.
    hapticsToggle.classList.toggle('hidden', !haptics.isNative && typeof navigator.vibrate !== 'function');
    hapticsToggle.innerText = haptics.enabled ? 'Vibration: on' : 'Vibration: off';
    hapticsToggle.setAttribute('aria-pressed', String(haptics.enabled));
}
hapticsToggle?.addEventListener('click', () => {
    haptics.enabled = !haptics.enabled;
    try { store.setItem('blink_haptics', haptics.enabled ? 'on' : 'off'); } catch { /* storage unavailable */ }
    renderHapticsToggle();
    haptics.fire('tick');
});
renderHapticsToggle();
// A big word over the game (LEVEL 2!, +1 LIFE) drawn on the game canvas.
let gameCallout = null;
function callout(text, color) { gameCallout = { text, color, at: clock() }; }
// The pop: a quick bump and flash in the balloon's colour, a thump and a tap.
let popFxTimer = null;
function popFx(color) {
    if (soundEnabled) audioManager.playPop?.();
    haptics.fire('pop');
    const flash = document.createElement('div');
    flash.className = 'pop-flash';
    flash.style.setProperty('--pop-color', color || '#5df2a8');
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 300);
    if (prefersReducedMotion()) return;
    container.classList.remove('pop-hit');
    void container.offsetWidth;
    container.classList.add('pop-hit');
    clearTimeout(popFxTimer);
    popFxTimer = setTimeout(() => container.classList.remove('pop-hit'), 200);
}
function celebrate() {
    confetti({ colors: balloonColors(currentSkin) });
    haptics.fire('win');
}
try { soundPref = store.getItem('blink_sound') !== 'off'; } catch { /* storage unavailable */ }
const soundToggle = document.getElementById('sound-toggle');
function renderSoundToggle() {
    if (!soundToggle) return;
    soundToggle.innerText = soundPref ? 'Sound: on' : 'Sound: off';
    soundToggle.setAttribute('aria-pressed', String(soundPref));
}
soundToggle?.addEventListener('click', () => {
    soundPref = !soundPref;
    try { store.setItem('blink_sound', soundPref ? 'on' : 'off'); } catch { /* storage unavailable */ }
    soundEnabled = soundPref && (currentMode !== 'SURPRISE' || surpriseSound.checked);
    if (!soundPref) { stopGameAudio(); audioManager.playThroughSilentSwitch?.(false); }
    renderSoundToggle();
});
renderSoundToggle();

// Party music: upbeat loop made in code. On by default, one tap to turn off, remembered on this phone.
// Games that need you to listen or stay tense keep the quiet drone instead.
let musicPref = true;
try { musicPref = store.getItem('blink_music') !== 'off'; } catch { /* storage unavailable */ }
const NO_MUSIC_MODES = ['BEAT', 'FLASH', 'SURPRISE'];
const musicToggle = document.getElementById('music-toggle');
function renderMusicToggle() {
    if (!musicToggle) return;
    musicToggle.innerText = musicPref ? 'Music: on' : 'Music: off';
    musicToggle.setAttribute('aria-pressed', String(musicPref));
}
musicToggle?.addEventListener('click', () => {
    musicPref = !musicPref;
    try { store.setItem('blink_music', musicPref ? 'on' : 'off'); } catch { /* storage unavailable */ }
    if (!musicPref) audioManager.stopMusic?.();
    renderMusicToggle();
});
renderMusicToggle();
function startGameAudio(mode = currentMode) {
    if (!soundEnabled) return;
    audioManager.playThroughSilentSwitch?.(true);
    if (musicPref && !NO_MUSIC_MODES.includes(mode)) audioManager.startMusic?.();
    else audioManager.startDrone();
}
function stopGameAudio() {
    audioManager.stopDrone();
    audioManager.stopMusic?.();
}
const wakeLock = createWakeLock();
let demoRound = null;
let demoReturnState = 'MENU';
let demoFrameId;
const faceLoss = createFaceLossTracker();
const calibration = createCalibrationTracker();
// Blink test: on the first solo round the player blinks once at the end of setup. It shows
// them the game sees their blinks, and it sets their personal blink line. Later rounds reuse
// what it learned (as a share of their open eyes) without asking again.
const blinkTest = createBlinkTest();
const BLINK_TEST_MS = 5000;
let blinkTestStart = null;
let blinkTestDoneAt = null;
// The blink line as a share of the open eye, once learned. Kept on this phone so the test
// runs once, not every visit; it only holds a number between 0.7 and 0.8.
const LINE_KEY = 'blink_line';
let learnedLine = (() => {
    try { const v = Number.parseFloat(store.getItem(LINE_KEY)); return v >= 0.7 && v <= 0.8 ? v : null; } catch { return null; }
})();
const eyeLight = document.getElementById('eye-light');
let eyeLightClosedAt = -Infinity;
function setEyeLight(state, text) {
    if (!eyeLight) return;
    if (eyeLight.dataset.state !== state) eyeLight.dataset.state = state;
    if (eyeLight.textContent !== text) eyeLight.textContent = text;
}
const tracking = createTrackingFreshness();
// The player's calm mouth (recorded during calibration) so a laugh isn't taken for a blink.
const faceBaseline = createFaceBaseline();
// Hidden tuning tool for the laugh guard: open the game with #debug in the address and a
// small button saves the last few minutes of eye and mouth numbers as a CSV on this device.
// Nothing is recorded without #debug, and nothing is ever sent.
const debugTrace = wantsDebugTrace(location) ? createDebugTrace() : null;
let debugButton = null;
function updateDebugButton() {
    if (!debugTrace) return;
    if (!debugButton) {
        debugButton = document.createElement('button');
        debugButton.type = 'button';
        debugButton.className = 'debug-trace-btn';
        debugButton.addEventListener('click', () => {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([debugTrace.csv()], { type: 'text/csv' }));
            link.download = `blink-trace-${Date.now()}.csv`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        });
        document.body.appendChild(debugButton);
    }
    if (debugTrace.size % 15 === 0) debugButton.textContent = `Save trace (${debugTrace.size})`;
}
function beginChallenge(challenge) {
    // A friend challenge mid-party would wipe the party's standings.
    if (party || !['MENU', 'GAME_OVER'].includes(gameState)) return;
    hideChallengeBanner();
    showMenu(); // Release the previous player's camera before the handoff.
    activeChallenge = challenge;
    safeStart = null;
    precisionTarget = challenge.mode === 'PRECISION' ? challenge.target : precisionTarget;
    document.getElementById('challenge-status').textContent = `${MODE_NAMES[challenge.mode] || challenge.mode}: friend's reported result ${formatScore(challenge.mode, challenge.score)}${challenge.mode === 'PRECISION' ? ' target' : ''}.`;
    if (challenge.mode === 'SURPRISE') {
        container.classList.add('surprise-mode');
        modeSelection.classList.add('hidden');
        surpriseOptions.classList.remove('hidden');
        document.getElementById('surprise-start-btn').focus();
    } else startGame(challenge.mode);
}
// A friend's challenge link: show the number to beat, in their skin. The camera stays
// off until the player taps to play.
const challengeBanner = document.getElementById('challenge-banner');
let linkedChallenge = null;
function hideChallengeBanner() {
    linkedChallenge = null;
    challengeBanner.classList.add('hidden');
}
function showChallengeBanner(challenge, skin) {
    linkedChallenge = challenge;
    if (skin) applySkin(skin);
    const { title, line } = challengeHeadline(challenge, skin || currentSkin);
    const today = challenge.day === dateKey();
    document.getElementById('challenge-banner-kicker').textContent = challenge.race?.pops.length ? (today ? "Race on today's daily" : 'A friend wants to race') : "You've been challenged";
    document.getElementById('challenge-banner-play').textContent = challenge.race?.pops.length ? 'Start the race' : 'Take the challenge';
    document.getElementById('challenge-banner-title').textContent = `${SKINS[currentSkin].icon} ${title}`;
    document.getElementById('challenge-banner-line').textContent = line;
    challengeBanner.classList.remove('hidden');
}
document.getElementById('challenge-banner-play').addEventListener('click', () => { if (linkedChallenge) beginChallenge(linkedChallenge); });
document.getElementById('challenge-banner-dismiss').addEventListener('click', hideChallengeBanner);
const social = createSocialUI(beginChallenge, { onLinkedChallenge: showChallengeBanner });

// Eye tracking (about 10 MB) gets ready while the player is still on the home screen,
// so a slow connection is spent here and not inside a round's calibration time.
// A slow phone switches to the lighter eye model for the rest of this visit only, so one
// busy moment (a crowded party, a clip being made) never downgrades the game for good.
const LITE_TRACKER_KEY = 'blink_lite_tracker';
const SLOW_TRACKER_MS = 90;
let liteTracker = false;
try { store.removeItem(LITE_TRACKER_KEY); } catch { /* storage unavailable */ }
let trackerTimes = [];
function noteTrackerTime(ms, refined) {
    if (!refined || liteTracker || !Number.isFinite(ms)) return;
    trackerTimes.push(ms);
    if (trackerTimes.length > 20) trackerTimes.shift();
    if (trackerTimes.length < 20) return;
    const sorted = [...trackerTimes].sort((a, b) => a - b);
    if (sorted[10] > SLOW_TRACKER_MS) {
        liteTracker = true;
    }
}
let eyeTrackingWarm = null;
let eyeTrackingReady = false;
let eyeTrackingFailed = false;
function setEyeTrackingStatus(text) {
    if (eyeTrackingStatus && eyeTrackingStatus.textContent !== text) eyeTrackingStatus.textContent = text;
}
// Loads the tracker's own script. If that download fails (weak signal), the next Play fetches
// it again instead of leaving every game button dead.
let trackerScriptTries = 0;
function loadTrackerScript() {
    if (typeof FaceMesh === 'function') return Promise.resolve();
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `vendor/face_mesh/face_mesh.js${trackerScriptTries++ ? `?retry=${trackerScriptTries}` : ''}`;
        script.onload = () => (typeof FaceMesh === 'function' ? resolve() : reject(new Error('Tracker script empty')));
        script.onerror = () => { script.remove(); reject(new Error('Tracker script failed')); };
        document.head.appendChild(script);
    });
}
function warmEyeTracking() {
    if (eyeTrackingWarm) return eyeTrackingWarm;
    if (!graphicsAvailable()) {
        setEyeTrackingStatus(NO_GRAPHICS_MESSAGE);
        return (eyeTrackingWarm = Promise.resolve(false));
    }
    // A first visit downloads the tracker, so count it as it arrives. Later visits (and the app)
    // already have it on the device: nothing to count, and their loading is left alone.
    const onDevice = isNativeApp() || !!navigator.serviceWorker?.controller;
    const stopCounting = onDevice ? () => {} : countDownload(window, arrived => { trackerArrived = arrived; drawDownload(); });
    const warmStart = performance.now();
    const warmText = () => {
        const s = Math.round((performance.now() - warmStart) / 1000);
        return s < 3 ? 'Getting eye tracking ready...'
            : `Downloading the eye tracker, one time only... ${trackerArrived ? `${Math.floor(trackerArrived * 100)}%` : `${s}s`}${s >= 12 ? ' (Wi-Fi helps)' : ''}`;
    };
    setEyeTrackingStatus(warmText());
    eyeTrackingFailed = false;
    const warmTicker = setInterval(() => { if (!eyeTrackingReady) setEyeTrackingStatus(warmText()); }, 1000);
    eyeTrackingWarm = loadTrackerScript()
        .then(() => {
            // This engine is the one the rounds use, so its start-up time is spent here, once.
            const mesh = tracker.use(!liteTracker);
            if (typeof mesh.initialize !== 'function') return;
            // One blank picture now makes it load its models here too, not at the first countdown.
            return Promise.resolve(mesh.initialize()).then(() => {
                const blank = document.createElement('canvas');
                blank.width = 64; blank.height = 48;
                blank.getContext('2d').fillRect(0, 0, 64, 48);
                return mesh.send({ image: blank });
            });
        })
        .then(() => {
            eyeTrackingReady = true;
            setEyeTrackingStatus('Eye tracking ready. Pick a game!');
            setTimeout(() => { if (eyeTrackingReady) setEyeTrackingStatus(''); }, 4000);
            return true;
        })
        .catch(err => {
            console.warn('Eye tracking warm-up failed:', err);
            setEyeTrackingStatus('');
            tracker.drop();
            eyeTrackingFailed = true;
            eyeTrackingWarm = null; // the next Play tries again
            return false;
        })
        .finally(() => { clearInterval(warmTicker); stopCounting(); trackerArrived = null; drawDownload(); });
    return eyeTrackingWarm;
}

// The offline copy is saved after the warm-up, so a first visit downloads the model
// once instead of twice at the same time.
// When a new version takes over, reload once at the menu so the player gets it now;
// never mid-round, where it waits until the next time the menu shows.
let updateWaiting = false;
function reloadForUpdate() {
    if (!updateWaiting || gameState !== 'MENU') return;
    // Not while a player is typing names or a code on one of the home screen's own pages.
    if (document.body.classList.contains('menu-sub') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
    try { if (sessionStorage.getItem('blink_sw_reloaded')) return; sessionStorage.setItem('blink_sw_reloaded', '1'); } catch { return; }
    location.reload();
}
function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener?.('controllerchange', () => {
        if (!hadController) return;
        updateWaiting = true;
        reloadForUpdate();
    });
    navigator.serviceWorker.register('./service-worker.js')
        .then(reg => console.log('Service Worker registered'))
        .catch(err => console.log('Service Worker registration failed: ', err));
}
window.addEventListener('load', () => {
    // Never hold the offline copy back for long if the warm-up is slow or stuck.
    Promise.race([warmEyeTracking(), new Promise(resolve => setTimeout(resolve, 20000))]).finally(registerServiceWorker);
});

// Focus rings are for keyboards: a tap hides them, the next key press brings them back.
document.addEventListener('pointerdown', () => document.body.classList.add('using-touch'), true);
document.addEventListener('keydown', () => document.body.classList.remove('using-touch'), true);

// Initialize Audio on user interaction
document.addEventListener('click', () => {
    audioManager.resume();
});

// Camera problems show at the top of the home screen, with a way to try again.
let retryMode = null;
function isNativeApp() { return !!window.Capacitor?.isNativePlatform?.(); }
function showCameraProblem(message, { restart = false, settings = false } = {}) {
    document.getElementById('camera-settings-btn')?.classList.toggle('hidden', !settings);
    cameraError.textContent = message;
    cameraError.classList.remove('hidden');
    // Say it once: the status line under the camera note may already hold the same words.
    if (message && eyeTrackingStatus?.textContent === message) setEyeTrackingStatus('');
    // Try again can't help when the device has no graphics for the eye tracker.
    const noGraphics = !!message && message === NO_GRAPHICS_MESSAGE;
    restartCameraBtn.classList.toggle('hidden', !restart);
    cameraRetryBtn.classList.toggle('hidden', restart || !retryMode || noGraphics);
    cameraProblem.classList.remove('hidden');
    try { cameraProblem.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); } catch {}
}
function hideCameraProblem() {
    cameraError.classList.add('hidden');
    restartCameraBtn.classList.add('hidden');
    cameraRetryBtn.classList.add('hidden');
    cameraProblem.classList.add('hidden');
}

// A quick double tap must not open a menu and then start whatever sits under the
// finger in it (Blink Olympics then Stare-down), nor press that menu's Back button and close it
// again. A real Back clears the guard, so the next pick works at once.
const TAP_GUARD_MS = 450;
let lastMenuTapAt = -Infinity;
function tapTooSoon() { return performance.now() - lastMenuTapAt < TAP_GUARD_MS; }
function armTapGuard() { lastMenuTapAt = performance.now(); }
function clearTapGuard() { lastMenuTapAt = -Infinity; }

function setPrecisionChoice(seconds) {
    precisionChoice = seconds;
    if (precisionTargetLabel) precisionTargetLabel.textContent = `${seconds} seconds`;
    optionBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.time) === seconds));
}

// MediaPipe Setup
// Solo games use the tracker's detailed eye model (refineLandmarks): it follows the eyelids
// far more closely, so blinks stand out clearly from open eyes. Stare-down tracks two faces
// and keeps the lighter model. If a phone runs the detailed model too slowly, it switches
// to the lighter one from the next round on. One engine serves the whole visit (tracker.mjs).
const tracker = createTracker({
    make(refine) {
        const mesh = new FaceMesh({ locateFile: file => `vendor/face_mesh/${file}` });
        // Two faces even in solo games: the player is the closest one, not the first one found.
        mesh.setOptions({ maxNumFaces: 2, refineLandmarks: refine, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
        // Results count only for the round whose picture was sent, and only while it is on.
        mesh.onResults(results => { tracker.noteResult(); onResults(results, resultSession); });
        return mesh;
    }
});
let refineEyes = true; // what the current round asks of the tracker
const faceLock = createFaceLock();

// Custom Camera Loop with Decoupled Detection
let resultSession = null;
const inference = createSerializedInference(async (image, session) => {
    resultSession = session;
    const sentAt = performance.now();
    const refined = refineEyes;
    try {
        await tracker.send(image, refined);
        noteTrackerTime(performance.now() - sentAt, refined);
    } finally {
        resultSession = null;
        if (tracker.broken && session === cameraSession) trackerFailed();
    }
});
const TRACKER_FAILED = "The eye tracker stopped working. Tap Restart camera. If it keeps happening, close other apps first.";
function trackerFailed() {
    // The round is already over: its results stay, only the camera stops.
    if (gameState === 'GAME_OVER') { stopCameraAndDetection(); return; }
    if (party) { returnToParty(); partyMessage.textContent = `${TRACKER_FAILED.replace(' Tap Restart camera.', '')} The scores so far are safe.`; return; }
    showMenu();
    showCameraProblem(TRACKER_FAILED, { restart: true });
}
let detectionInterval = null;

async function askForCamera(session) {
    // Still waiting after a moment means the permission question is up: say what to tap.
    const nudge = setTimeout(() => { if (session === cameraSession) showLoading('Tap Allow so the game can see your blinks'); }, 1200);
    try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('No camera access in this browser'), { name: 'NoCameraApiError' });
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' }
        });
        if (session === cameraSession) showLoading('Starting the camera…');
        return stream;
    } finally { clearTimeout(nudge); }
}
const CAMERA_START_MS = 8000; // a camera that gives no picture by then is stuck

async function startCameraLoop(session) {
    // No WebGL means no eye tracking: say so before asking for the camera.
    if (!graphicsAvailable()) throw noGraphicsError();
    // 1. Start Video Stream First (Independent of FaceMesh)
    try {
        const stream = takeWarmCamera() || await askForCamera(session);
        if (session !== cameraSession || document.hidden) {
            stream.getTracks().forEach(track => track.stop());
            return false;
        }
        videoElement.srcObject = stream;
        stream.getTracks().forEach(track => track.addEventListener('ended', () => {
            if (session !== cameraSession || videoElement.srcObject !== stream) return;
            cameraCutOut();
        }));

        // Wait for video to actually play
        if (videoElement.readyState < 1) {
            await withTimeout(new Promise((resolve, reject) => {
                videoElement.onloadedmetadata = resolve;
                videoElement.onerror = () => reject(new Error('Camera video unavailable'));
            }), CAMERA_START_MS, 'CameraStuckError');
        }
        if (session !== cameraSession || document.hidden) return false;
        await withTimeout(Promise.resolve(videoElement.play()), CAMERA_START_MS, 'CameraStuckError');
        if (session !== cameraSession || document.hidden) return false;

        // 2. If eye tracking is still downloading, finish that first (one download, and
        // calibration time only starts once it can actually see eyes).
        if (!eyeTrackingReady && (eyeTrackingWarm || eyeTrackingFailed || typeof FaceMesh !== 'function')) {
            showLoading('Loading eye tracking…', { tracker: true });
            const ready = await warmEyeTracking();
            if (session !== cameraSession || document.hidden) return false;
            if (!ready) throw Object.assign(new Error('Eye tracker unavailable'), { name: 'TrackerDownloadError' });
        }

        // 3. Start Detection Loop (Decoupled)
        startDetectionLoop(session);
        return true;

    } catch (err) {
        console.error("Camera init error:", err);
        throw err; // Propagate to caller
    }
}

// Every new camera frame goes to the eye tracker as soon as it is free, so a quick blink
// isn't lost between fixed ticks. Browsers without per-frame callbacks check every 33 ms.
const freezeCheck = createFreezeCheck();
let cameraFrozen = false, freezeCheckedAt = -Infinity;
let pictureStuck = false, stillCheckedAt = -Infinity;
let frameCallbackId = null;
let frameCallbackAt = -Infinity;
function sendFrame(session) {
    if (videoElement.paused || videoElement.ended) return;
    try {
        const pending = inference.send(videoElement, session);
        if (pending && typeof pending.catch === 'function') pending.catch(error => console.warn("FaceMesh skipped:", error));
    } catch (error) {
        console.warn("FaceMesh skipped:", error);
    }
}
function startDetectionLoop(session) {
    stopDetectionLoop();
    if (typeof videoElement.requestVideoFrameCallback === 'function') {
        const onFrame = () => {
            if (session !== cameraSession) return;
            frameCallbackAt = performance.now();
            cameraFrozen = false;
            if (!pictureStuck) sendFrame(session);
            frameCallbackId = videoElement.requestVideoFrameCallback(onFrame);
        };
        frameCallbackId = videoElement.requestVideoFrameCallback(onFrame);
    }
    // Also a steady tick: it covers browsers without frame callbacks and a paused callback.
    // A frozen camera (same picture again and again) is never sent, so it can't score: the
    // "Come back!" pause takes over until real pictures return.
    freezeCheck.reset();
    cameraFrozen = false;
    pictureStuck = false;
    detectionInterval = setInterval(() => {
        const now = performance.now();
        const quiet = now - frameCallbackAt;
        if (now - stillCheckedAt >= 500) { stillCheckedAt = now; pictureStuck = freezeCheck.still(smallPicture); }
        if (quiet <= 150) return;
        if (quiet > 600 && now - freezeCheckedAt >= 200) {
            freezeCheckedAt = now;
            const track = videoElement.srcObject?.getVideoTracks?.()[0];
            cameraFrozen = freezeCheck.frozen(quiet, smallPicture, !!track?.muted || !videoElement.videoWidth);
        } else if (quiet <= 600) cameraFrozen = false;
        if (!cameraFrozen && !pictureStuck) sendFrame(session);
    }, 33);
}

function stopDetectionLoop() {
    if (frameCallbackId !== null && typeof videoElement.cancelVideoFrameCallback === 'function') videoElement.cancelVideoFrameCallback(frameCallbackId);
    frameCallbackId = null;
    if (detectionInterval) clearInterval(detectionInterval);
    detectionInterval = null;
    // A send already in flight remains locked until it actually settles.
}


const IN_ROUND_STATES = ['PLAYING', 'ENDURANCE', 'VERSUS', 'BALLOON', 'FLASH', 'BEAT', 'RUSH', 'ARCADE'];

// Initialize
modeBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        const mode = e.currentTarget.dataset.mode;
        if (tapTooSoon()) return;
        armTapGuard();
        hideCameraProblem();
        activeChallenge = null;
        dailyRun = false;
        if (pendingParty) hidePartyResume(); // starting something else turns down the resume offer
        pickSkinNext = SKIN_PICK_MODES.includes(mode === 'DAILY_POP' ? 'BALLOON' : mode);

        if (mode === 'CLASSIC') {
            startGame('CLASSIC');
        } else if (mode === 'PRECISION') {
            // Pick the target time first, then the look, then play.
            modeSelection.classList.add('hidden');
            olympicsOptions.classList.add('hidden');
            precisionOptions.classList.remove('hidden');
            optionBtns.forEach(b => b.classList.toggle('active', Number(b.dataset.time) === precisionChoice));
            (precisionOptions.querySelector('.option-btn.active') || optionBtns[0])?.focus();
        } else if (mode === 'ENDURANCE') {
            startGame('ENDURANCE');
        } else if (mode === 'DAILY') {
            startGame('DAILY');
        } else if (mode === 'VERSUS') {
            versusNames = null;
            startGame('VERSUS');
        } else if (mode === 'DISTRACT') {
            startGame('DISTRACT');
        } else if (mode === 'DAILY_POP') {
            dailyRun = true;
            dailyDay = dateKey();
            startGame('BALLOON');
        } else if (mode === 'SAFE') {
            safeStart = null;
            startGame('SAFE');
        } else if (mode === 'BALLOON' || mode === 'FLASH' || mode === 'BEAT' || mode === 'RUSH' || mode === 'MIDNIGHT' || POINT_GAMES[mode]) {
            startGame(mode);
        } else if (mode === 'OLYMPICS') {
            showMoreGames();
            olympicsOptions.querySelector('[data-mode]')?.focus();
        } else if (mode === 'PARTY') {
            modeSelection.classList.add('hidden');
            olympicsOptions.classList.add('hidden');
            partyOptions.classList.remove('hidden');
            document.getElementById('party-names').focus();
        } else if (mode === 'SURPRISE') {
            container.classList.add('surprise-mode');
            modeSelection.classList.add('hidden');
            surpriseOptions.classList.remove('hidden');
            document.getElementById('surprise-start-btn').focus();
        }
    });
});

function showMoreGames() {
    modeSelection.classList.add('hidden');
    olympicsOptions.classList.remove('hidden');
}

document.getElementById('surprise-start-btn').addEventListener('click', () => { pickSkinNext = true; startGame('SURPRISE'); });
document.getElementById('calibration-cancel-btn').addEventListener('click', () => (party ? returnToParty() : showMenu()));
loadingCancelBtn?.addEventListener('click', () => (party ? returnToParty() : showMenu()));
restartCameraBtn.addEventListener('click', () => window.location.reload());
cameraRetryBtn.addEventListener('click', () => {
    if (!retryMode || gameState !== 'MENU') return;
    if (retryMode === 'PRECISION') precisionTarget = precisionChoice;
    startGame(retryMode);
});
document.getElementById('surprise-back-btn').addEventListener('click', () => {
    if (tapTooSoon()) return;
    clearTapGuard();
    activeChallenge = null;
    document.getElementById('challenge-status').textContent = '';
    container.classList.remove('surprise-mode');
    surpriseOptions.classList.add('hidden');
    modeSelection.classList.remove('hidden');
    document.querySelector('[data-mode="SURPRISE"]').focus();
});

document.getElementById('demo-menu-btn').addEventListener('click', startDemoAd);
demoBonusBtn.addEventListener('click', startDemoAd);
document.getElementById('demo-skip-btn').addEventListener('click', () => finishDemoAd(false));
demoClaimBtn.addEventListener('click', () => finishDemoAd(true));

function startDemoAd() {
    if (gameState !== 'MENU' && gameState !== 'GAME_OVER') return;
    if (gameState === 'GAME_OVER' && lastScore === null) return;
    demoReturnState = gameState;
    gameOverCameraStop.cancel();
    stopCameraAndDetection();
    stopGameAudio();
    container.classList.add('ad-demo');
    surpriseOverlay.classList.add('hidden');
    menuScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    gameState = 'AD_DEMO';
    demoRound = createRewardedDemo(performance.now());
    demoClaimBtn.disabled = true;
    demoScreen.classList.remove('hidden');
    document.getElementById('demo-skip-btn').focus();
    updateDemoAd();
}

function updateDemoAd() {
    if (gameState !== 'AD_DEMO' || !demoRound) return;
    const progress = demoRound.observe(performance.now());
    const message = progress.complete ? 'Preview complete — your demo theme is ready.' : `${Math.ceil(progress.remaining / 1000)} seconds`;
    if (demoCountdown.textContent !== message) demoCountdown.textContent = message;
    demoClaimBtn.disabled = !progress.complete;
    if (!progress.complete) demoFrameId = requestAnimationFrame(updateDemoAd);
}

function finishDemoAd(claim) {
    if (gameState !== 'AD_DEMO' || !demoRound) return;
    if (claim && !demoRound.claim(performance.now())) return;
    if (claim) document.body.classList.add('theme-demo');
    demoRound.cancel();
    demoRound = null;
    cancelAnimationFrame(demoFrameId);
    demoScreen.classList.add('hidden');
    container.classList.remove('ad-demo');
    gameState = demoReturnState;
    const screen = gameState === 'GAME_OVER' ? gameOverScreen : menuScreen;
    screen.classList.remove('hidden');
    (gameState === 'GAME_OVER' ? demoBonusBtn : document.getElementById('demo-menu-btn')).focus();
}

precisionBackBtn.addEventListener('click', () => {
    if (tapTooSoon()) return;
    clearTapGuard();
    precisionOptions.classList.add('hidden');
    // Precision is picked in More Games, so Back goes one step, to there.
    showMoreGames();
    olympicsOptions.querySelector('[data-mode="PRECISION"]')?.focus();
});

// Gas Pump lives inside Precision: same blink-on-time idea, with a pump to stop at $10.00.
document.getElementById('pump-start-btn')?.addEventListener('click', () => {
    if (tapTooSoon()) return;
    pickSkinNext = true;
    startGame('PUMP');
});

optionBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        if (tapTooSoon()) return;
        // The pick is remembered, so the Precision button starts it next time.
        setPrecisionChoice(Number(e.currentTarget.dataset.time));
        precisionTarget = precisionChoice;
        pickSkinNext = true;

        // Start Game
        startGame('PRECISION');
    });
});

restartBtn.addEventListener('click', () => startGame(currentMode));
menuBtn.addEventListener('click', () => (party ? returnToParty() : showMenu()));

// Home button in HUD (MENU button)
const homeBtn = document.getElementById('home-btn');
if (homeBtn) {
    homeBtn.addEventListener('click', () => {
        if (IN_ROUND_STATES.includes(gameState)) {
            if (confirmDuringRound(party ? 'Stop this round? The turn will start over.' : 'Return to menu? Your current game will end.')) {
                if (party) returnToParty();
                else endGame('MENU_EXIT');
            }
        } else if (party) {
            returnToParty();
        } else {
            showMenu();
        }
    });
}

// Home: one clear way back from every screen. In-game screens with the HUD use its own
// Home button; everywhere else a floating Home button sits at the top left.
const homeFab = document.getElementById('home-fab');
function updateHomeFab() {
    const onMenu = !menuScreen.classList.contains('hidden');
    const atHome = onMenu && !modeSelection.classList.contains('hidden');
    const hudUp = !gameHud.classList.contains('hidden');
    // Calibration and results have their own Home button; one is enough. The home screen's
    // own sub-screens (More Games, Precision, Pass the Phone setup, scoreboard, Surprise)
    // each have a Back that goes home, so the floating Home would only cover the logo there.
    const ownHome = !calibrationScreen.classList.contains('hidden') || !gameOverScreen.classList.contains('hidden')
        || (onMenu && !atHome);
    const show = !atHome && !hudUp && !ownHome;
    homeFab.classList.toggle('hidden', !show);
    // During a game the camera fills the screen: no footer, no page scroll. 30 Seconds has
    // no HUD (the floating Home stays) but is a game all the same.
    const playing = hudUp || !enduranceScreen.classList.contains('hidden');
    if (playing && !document.body.classList.contains('in-game')) { try { window.scrollTo?.(0, 0); } catch { /* not scrollable */ } }
    document.body.classList.toggle('in-game', playing);
    // On a wide screen the camera box itself could stay scrolled from the screen before, which
    // pushed Home and the score off the top.
    const cameraBox = document.querySelector('.video-wrapper');
    if (playing && cameraBox?.scrollTop) cameraBox.scrollTop = 0;
    document.body.classList.toggle('home-fab-on', show);
    document.body.classList.toggle('menu-sub', onMenu && !atHome);
}
homeFab.addEventListener('click', () => {
    if (IN_ROUND_STATES.includes(gameState)) {
        if (!confirmDuringRound('Go home? Your current game will end.')) return;
    } else if (party && !confirm('Go home? This ends the party.')) return;
    clearTapGuard();
    showMenu();
    try { window.scrollTo?.(0, 0); } catch { /* not scrollable */ }
    updateHomeFab();
});
if (typeof MutationObserver === 'function') {
    new MutationObserver(updateHomeFab).observe(document.getElementById('ui-layer'), { subtree: true, attributes: true, attributeFilter: ['class'] });
}
updateHomeFab();

// Camera permission is asked once: between games the stream is parked (detached from
// the video, detection off) instead of stopped, and the next game reuses it. A parked
// camera is released after a minute on the menu, and right away when the app is hidden.
const CAMERA_WARM_MS = 60000;
// During Pass the Phone the next turn can take a while to start (passing, reading names),
// so the camera stays ready longer and the website doesn't ask for it again mid-party.
const CAMERA_WARM_PARTY_MS = 5 * 60000;
let warmStream = null, warmTimer = null;
function releaseWarmCamera() {
    clearTimeout(warmTimer);
    warmTimer = null;
    if (!warmStream) return;
    warmStream.getTracks().forEach(track => track.stop());
    warmStream = null;
    console.log('Camera stopped');
}
function takeWarmCamera() {
    const stream = warmStream;
    clearTimeout(warmTimer);
    warmTimer = null;
    warmStream = null;
    // A muted track is one the phone has taken away; it may never send a picture again.
    if (stream && stream.getTracks().every(track => track.readyState !== 'ended' && !track.muted)) return stream;
    stream?.getTracks().forEach(track => track.stop());
    return null;
}

// Stop camera and detection helper function. keepWarm parks the stream for the next game.
function stopCameraAndDetection({ keepWarm = false } = {}) {
    cameraSession++;
    stopDetectionLoop();
    faceLock.reset();

    // Stop video stream to release camera, or park it for the next game.
    const stream = videoElement.srcObject;
    if (stream) {
        videoElement.srcObject = null;
        if (keepWarm && !document.hidden) {
            releaseWarmCamera();
            warmStream = stream;
            warmTimer = setTimeout(releaseWarmCamera, party ? CAMERA_WARM_PARTY_MS : CAMERA_WARM_MS);
        } else {
            stream.getTracks().forEach(track => track.stop());
            console.log('Camera stopped');
        }
    }
    if (!keepWarm || document.hidden) releaseWarmCamera();
}


const gameOverCameraStop = createGameOverCameraStop(() => { stopCameraAndDetection({ keepWarm: true }); if (!party) wakeLock.off(); });

// Leaderboard System
const SCOREBOARD_SIZE = 10;
// Where a game's scores are kept. Sharpeye rounds are one minute since December 2026; scores from
// the longer rounds before that stay on the device under the old name and are not compared.
const scoreKey = mode => (mode === 'SHARPEYE' ? 'SHARPEYE_60' : mode);
const Leaderboard = {
    get(mode) {
        try {
            const data = store.getItem(`blink_lb_${scoreKey(mode)}`);
            if (!data) return [];
            const parsed = JSON.parse(data);
            if (!Array.isArray(parsed) || !parsed.every(item =>
                (typeof item === 'number' && Number.isFinite(item)) ||
                (item && typeof item === 'object' && typeof item.name === 'string' && typeof item.score === 'number' && Number.isFinite(item.score)))) return null;
            // Migration: Convert old number scores to objects, without rewriting stored data.
            return parsed.map(item => typeof item === 'number' ? { name: 'ANONYMOUS', score: item } : item);
        } catch (err) {
            console.warn('Local scores unavailable:', err);
            return null;
        }
    },
    save(mode, score, name) {
        const scores = this.get(mode);
        if (scores === null) return false;
        scores.push({ name: name || 'ANONYMOUS', score: score });

        // Sort: Classic (Higher is better), Precision (Lower is better)
        if (LOWER_WINS.includes(mode)) {
            scores.sort((a, b) => a.score - b.score);
        } else {
            scores.sort((a, b) => b.score - a.score);
        }

        const top = scores.slice(0, SCOREBOARD_SIZE);
        try {
            store.setItem(`blink_lb_${scoreKey(mode)}`, JSON.stringify(top));
            return true;
        } catch (err) {
            console.warn('Local score not saved:', err);
            return false;
        }
    },
    render(mode) {
        const scores = this.get(mode);
        leaderboardList.innerHTML = '';
        if (scores === null) {
            leaderboardList.textContent = 'Local scores unavailable; existing data was not changed';
            return;
        }

        if (scores.length === 0) {
            leaderboardList.innerHTML = '<li>No scores yet</li>';
            return;
        }

        scores.slice(0, 5).forEach((entry, index) => {
            appendScore(leaderboardList, entry, index, mode, document);
        });
    }
};

// Save Score Event
saveScoreBtn.addEventListener('click', () => {
    const name = playerNameInput.value.trim().toUpperCase();
    if (!name) return;

    if (lastScore === null) return;

    // Save to local leaderboard; do not claim success if storage is corrupt or unavailable.
    if (!Leaderboard.save(currentMode, lastScore, name)) {
        saveScoreBtn.innerText = 'Not saved: this browser blocks storage';
        return;
    }
    Leaderboard.render(currentMode);

    saveScoreBtn.innerText = "Saved";

    saveScoreBtn.disabled = true;
    playerNameInput.disabled = true;
});

// Dare a friend: one tap from the results to the phone's share sheet, with a link that opens
// on this very run. The other ways to share (clip, photo, card) stay under Share.
const dareBtn = document.getElementById('dare-friend-btn');
function dareLabel() { return activeChallenge ? 'Send it back' : lastResult && RACE_MODES.includes(lastResult.mode) ? 'Race a friend' : 'Dare a friend'; }
function updateDareButton() {
    if (!dareBtn) return;
    // The Daily has its own share button with the same link.
    dareBtn.classList.toggle('hidden', !lastResult || dailyRun);
    dareBtn.innerText = dareLabel();
}
dareBtn?.addEventListener('click', async () => {
    if (!lastResult) return;
    const dare = dareMessage(lastResult, currentSkin, { trail: lastResult.mode === 'RUSH' ? rushEnd?.trail : '' });
    if (window.Capacitor?.isNativePlatform?.()) {
        try {
            const { shareNativeScore } = await import('./deviceActions.mjs');
            await shareNativeScore(dare);
        } catch (error) { console.log('Native share cancelled or unavailable:', error); }
        return;
    }
    if (navigator.share) {
        try { await navigator.share(dare); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(`${dare.text}\n${dare.url}`);
        dareBtn.innerText = 'Copied! Paste it in a chat';
    } catch { dareBtn.innerText = 'Could not copy. Try again'; }
    setTimeout(updateDareButton, 2500);
});

// Share Logic
// Share sheet: one Share button on the results opens the clip, photo, link and card.
const shareSheet = document.getElementById('share-sheet');
function closeShareSheet() {
    if (shareSheet.classList.contains('hidden')) return;
    shareSheet.classList.add('hidden');
    document.getElementById('share-open-btn').focus?.(); // back to where the player was
}
// Keyboard: Escape closes the sheet and Tab stays inside it.
shareSheet.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeShareSheet(); return; }
    if (event.key !== 'Tab') return;
    const stops = [...shareSheet.querySelectorAll('button:not([disabled]), summary, textarea')].filter(el => el.offsetParent !== null);
    if (!stops.length) return;
    const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus(); }
});
document.getElementById('share-open-btn').addEventListener('click', () => {
    flushPhoto();
    shareSheet.classList.remove('hidden');
    document.getElementById('share-close-btn').focus?.({ preventScroll: true }); // open at the top, on the clip and photo
});
document.getElementById('share-close-btn').addEventListener('click', closeShareSheet);
shareSheet.addEventListener('click', event => { if (event.target === shareSheet) closeShareSheet(); });
shareBtn.addEventListener('click', async () => {
    if (lastScore === null || !lastResult) return;
    const payload = sharePayload(lastResult, currentSkin);

    if (window.Capacitor?.isNativePlatform?.()) {
        try {
            const { shareNativeScore } = await import('./deviceActions.mjs');
            await shareNativeScore(payload);
        } catch (error) {
            console.log('Native share cancelled or unavailable:', error);
        }
        return;
    }

    if (navigator.share) {
        try {
            await navigator.share(payload);
        } catch (err) {
            console.log('Share failed:', err);
        }
    } else {
        // Fallback to clipboard; keep Share retryable when unavailable or denied.
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
            await navigator.clipboard.writeText(shareClipboardText(lastResult));
            const originalText = shareBtn.innerText;
            shareBtn.innerText = "Copied!";
            setTimeout(() => shareBtn.innerText = originalText, 2000);
        } catch (err) {
            shareBtn.innerText = 'Clipboard unavailable. Copy your score manually';
        }
    }
});

function clearSelfie() {
    cancelPhoto();
    selfieFile = null;
    selfiePreview.removeAttribute('src');
    selfieContainer.classList.add('hidden');
    updateQuickShare();
}

// Save Selfie Logic
// Shares the framed photo the same way as the clip (see shareClipFile).
async function sharePhotoFile() {
    if (window.Capacitor?.isNativePlatform?.()) {
        const { exportNativeSelfie } = await import('./deviceActions.mjs');
        await exportNativeSelfie(selfiePreview.src);
        return 'shared';
    }
    return shareJpegOnWeb(selfiePreview.src, selfieFile, 'blink-stop-photo');
}

quickShareBtn?.addEventListener('click', async () => {
    if (quickShareBtn.disabled) return;
    const useClip = !!clipBlob;
    if (!useClip && !selfiePreview.src) return;
    const native = window.Capacitor?.isNativePlatform?.();
    if (native) quickShareBtn.disabled = true;
    try {
        const result = await (useClip ? shareClipFile() : sharePhotoFile());
        quickShareNote.innerText = result === 'downloaded'
            ? `Saved to your downloads. Post the ${useClip ? 'video' : 'photo'} to TikTok or Reels from there.`
            : quickShareHint();
    } catch (error) {
        quickShareNote.innerText = 'Share cancelled. Tap to try again.';
    } finally {
        if (native) quickShareBtn.disabled = false;
    }
});

selfieBtn.addEventListener('click', async () => {
    if (!selfiePreview.src || selfieBtn.disabled) return;
    if (window.Capacitor?.isNativePlatform?.()) {
        selfieBtn.disabled = true;
        try {
            await sharePhotoFile();
            selfieBtn.innerText = 'Share photo';
        } catch (error) {
            selfieBtn.innerText = 'Share cancelled. Try again';
        } finally {
            selfieBtn.disabled = false;
        }
        return;
    }
    await sharePhotoFile();
});

// Web: share sheet with the prepared file where supported, otherwise a download.
async function shareJpegOnWeb(dataUrl, file, baseName) {
    if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: 'Blink Stop', text: mediaShareText(currentSkin, shareLine, shareUrl) });
            return 'shared';
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled'; // The photo stays here.
        }
    }
    const link = document.createElement('a');
    link.download = `${baseName}-${Date.now()}.jpg`;
    link.href = dataUrl;
    link.click();
    return 'downloaded';
}

function jpegFile(dataUrl, name) {
    if (typeof File !== 'function' || typeof atob !== 'function') return null;
    // Prepare bytes before the tap so the browser keeps share activation.
    const text = atob(dataUrl.split(',')[1]), bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return new File([bytes], name, { type: 'image/jpeg' });
}

// Drawing the photo and the share card takes a phone a few tenths of a second, during which
// nothing else moves. Doing that at the instant of the blink froze the results screen and left
// a hole in the clip exactly where your reaction is. So the camera picture is copied at once,
// and the drawing waits until the clip has its frames (or until something needs the photo).
const PHOTO_WAIT_MS = 1700;
let photoJob = null;
function freezeFrame() {
    const copy = document.createElement('canvas');
    copy.width = canvasElement.width; copy.height = canvasElement.height;
    copy.getContext('2d').drawImage(canvasElement, 0, 0);
    return copy;
}
function photoLater(work) {
    clearTimeout(photoJob?.timer);
    const job = { work };
    job.timer = setTimeout(() => { if (photoJob === job) flushPhoto(); }, clip.waiting ? PHOTO_WAIT_MS : 30);
    photoJob = job;
}
function flushPhoto() {
    const job = photoJob;
    photoJob = null;
    if (!job) return;
    clearTimeout(job.timer);
    try { job.work(); } catch (err) { console.warn('Photo skipped:', err); }
}
function cancelPhoto() { clearTimeout(photoJob?.timer); photoJob = null; }

// Framed result photo from the frozen camera frame (hats included).
function makeSelfie(caption, frame = canvasElement) {
    try {
        const dataUrl = composeSelfie(frame, currentSkin, caption, document, brandLogo);
        selfiePreview.src = dataUrl;
        selfieContainer.classList.remove('hidden');
        selfieFile = jpegFile(dataUrl, 'blink-stop-photo.jpg');
        return dataUrl;
    } catch (e) {
        console.error("Selfie capture failed", e);
        selfieContainer.classList.add('hidden');
        return null;
    } finally {
        updateQuickShare();
    }
}

function showDare(box, textEl, target) {
    if (!dareDeck) dareDeck = createDeck(forfeitCards(currentSkin));
    dareTarget = target;
    textEl.textContent = `Dare for ${target}: ${dareDeck.next()}`;
    box.classList.remove('hidden');
}
document.getElementById('new-dare-btn').addEventListener('click', () => { if (dareTarget) showDare(dareBox, dareText, dareTarget); });
document.getElementById('party-new-dare-btn').addEventListener('click', () => { if (dareTarget) showDare(partyDareBox, partyDare, dareTarget); });

function stopBalloons() {
    cancelAnimationFrame(balloonFrameId);
    if (balloonRound) tapAwayReset();
    balloonRound = null;
    tapBlink.reset();
    balloonCtx.clearRect(0, 0, balloonLayer.width, balloonLayer.height);
    balloonLayer.classList.add('hidden');
    livesDisplay.classList.add('hidden');
    gameHud.classList.remove('balloon-mode', 'tap-mode');
}

function hideJoke() {
    stopBalloons();
    stopRush();
    stopArcade();
    stopQuick();
    jokeCard.classList.add('hidden');
    jokeCard.textContent = '';
    jokeShownAt = -Infinity;
}
// Distraction round: a new joke every 4 seconds, starting 1.5 seconds in.
function updateJokes(elapsedSeconds) {
    if (elapsedSeconds < 1.5 || elapsedSeconds - jokeShownAt < 4) return;
    if (!jokeDeck) jokeDeck = createDeck(jokeCards(currentSkin));
    jokeShownAt = elapsedSeconds;
    jokeCard.textContent = jokeDeck.next();
    jokeCard.classList.remove('hidden');
}

// ---------- Balloon Pop ----------
function sizeBalloonLayer() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round((balloonLayer.clientWidth || window.innerWidth || 360) * ratio);
    const height = Math.round((balloonLayer.clientHeight || window.innerHeight || 640) * ratio);
    if (balloonLayer.width !== width || balloonLayer.height !== height) {
        balloonLayer.width = width;
        balloonLayer.height = height;
    }
}

// Lives are shown as three balloons at the top of the screen; a lost one fades out.
function renderBalloonLives() {
    const left = balloonRound ? balloonRound.livesLeft() : BALLOON_MISSES;
    const icons = [];
    for (let i = 0; i < BALLOON_MISSES; i++) {
        const icon = document.createElement('span');
        icon.textContent = '🎈';
        icon.className = i < left ? 'life' : 'life lost';
        icons.push(icon);
    }
    livesDisplay.replaceChildren?.(...icons);
    livesDisplay.setAttribute('aria-label', `${left} ${left === 1 ? 'life' : 'lives'} left`);
}

function balloonLivesText() {
    const left = balloonRound ? balloonRound.livesLeft() : BALLOON_MISSES;
    return left === 1 ? 'Last life!' : `${left} lives left`;
}

// The popped count is the goal, so it grows for a moment on every pop.
function bumpBalloonScore(score) {
    scoreDisplay.innerText = String(score);
    scoreDisplay.classList?.remove('bump');
    void scoreDisplay.offsetWidth;
    scoreDisplay.classList?.add('bump');
}

// ---------- Daily Balloon Pop ----------
// Same balloons for everyone on the same date (a seeded run), a streak for days in a row,
// and a short line to share. Kept on this device only.
let dailyRun = false;          // this Balloon round is today's daily run
let dailyDay = dateKey();      // the date the daily run started on (a run past midnight keeps it)
let dailyShare = null;         // { text, url } for the last daily result
const dailyCard = document.getElementById('daily-card');
const dailyBox = document.getElementById('daily-box');
const dailyLine = document.getElementById('daily-line');
const dailyShareBtn = document.getElementById('daily-share-btn');
// The hero card's small chip: your best so far, once there is one.
const heroBest = document.getElementById('hero-best');
function renderHeroBest() {
    if (!heroBest) return;
    let best = NaN;
    try { best = Number.parseInt(store.getItem(bestKey('BALLOON')), 10); } catch { /* storage unavailable */ }
    heroBest.classList.toggle('hidden', !(best > 0));
    if (best > 0) heroBest.textContent = `Best ${best}`;
}
function renderDailyCard() {
    renderHeroBest();
    if (dailyCard) dailyCard.textContent = dailyCardText(readDaily(store), dateKey());
}
// The New Year countdown sits on the home screen only around the holiday, and first on
// December 30 to January 1.
const midnightCard = document.getElementById('midnight-card');
function renderMidnightCard() {
    if (!midnightCard) return;
    const linked = midnightCard.classList.contains('daily-linked');
    midnightCard.classList.toggle('hidden', !midnightSeason() && !linked);
    const title = document.getElementById('midnight-title');
    if (title) title.textContent = `Blink into ${midnightYear()}`;
    if (midnightFirst()) modeSelection.prepend?.(midnightCard);
}
function showDailyResult(score) {
    const outcome = recordDaily(readDaily(store), dailyDay, score);
    writeDaily(store, outcome.state);
    dailyShare = dailyShareText({ key: dailyDay, score, streak: outcome.streak, url: lastResult?.race ? challengeUrl(lastResult, currentSkin) : DAILY_URL });
    const streakText = outcome.streak >= 2 ? `🔥 ${outcome.streak}-day streak` : 'Day 1 of your streak';
    dailyLine.textContent = `Daily #${dailyNumber(dailyDay)} · ${streakText} · Best today ${outcome.best}`;
    dailyBox.classList.remove('hidden');
    dailyShareBtn.innerText = "Share today's score";
    gameOverTitle.innerText = outcome.isNewBest ? 'New daily best!' : `Daily #${dailyNumber(dailyDay)}`;
}
dailyShareBtn?.addEventListener('click', async () => {
    if (!dailyShare) return;
    const text = `${dailyShare.text}\n${dailyShare.url}`;
    if (window.Capacitor?.isNativePlatform?.()) {
        try {
            const { shareNativeScore } = await import('./deviceActions.mjs');
            await shareNativeScore({ title: 'Blink Stop Daily', text });
        } catch (error) { console.log('Native share cancelled or unavailable:', error); }
        return;
    }
    if (navigator.share) {
        try { await navigator.share({ title: 'Blink Stop Daily', text }); return; } catch (error) {
            if (error?.name === 'AbortError') return;
        }
    }
    try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
        await navigator.clipboard.writeText(text);
        dailyShareBtn.innerText = 'Copied! Paste it in your chat';
    } catch {
        dailyShareBtn.innerText = 'Could not copy. Try again';
    }
});

function startBalloonRound() {
    gameState = 'BALLOON';
    // Every run is dealt from a seed, so a dare link can deal a friend the very same balloons.
    roundSeed = dailyRun ? dailySeed(dailyDay) : activeChallenge?.race?.seed ?? newSeed();
    balloonRound = createBalloonRound({ random: seededRandom(roundSeed) });
    runPops = [];
    startGhost();
    renderTurnClock(party && partyTurn ? PARTY_TURN_S : null);
    tapBlink.reset();
    tapAwayReset();
    balloonEnd = null;
    startTime = Date.now();
    balloonLayer.classList.remove('hidden');
    sizeBalloonLayer();
    hudLabel.innerText = 'Popped';
    scoreDisplay.innerText = '0';
    gameHud.classList.remove('hidden');
    gameHud.classList.add('active', 'balloon-mode', 'tap-mode');
    livesDisplay.classList.remove('hidden');
    renderBalloonLives();
    faceStatus.classList.remove('hidden', 'not-detected');
    faceStatusText.innerText = party && partyTurn ? `${party.current()}'s turn: blink when a balloon is in the zone!`
        : dailyRun ? `Daily #${dailyNumber(dailyDay)}: same balloons for everyone today!` : 'Pop as many as you can! Blink when one is in the zone';
    updateBalloonLoop();
}

// ---------- Racing a friend's run ----------
let roundSeed = 0;      // deals this round's balloons or tiny games
let runPops = [];       // [{ t, points }] for the dare link
let ghost = null, ghostSide = 'EVEN', ghostDone = false;
function startGhost() {
    ghost = activeChallenge?.race?.pops.length && activeChallenge.race.seed === roundSeed ? createGhost(activeChallenge.race) : null;
    ghostSide = 'EVEN';
    ghostDone = false;
    if (!ghost) return;
    challengeHudLabel.innerText = 'Friend';
    challengeHudValue.innerText = '0';
}
// The friend's score climbs beside yours, at the moments they really scored.
function updateGhost(now, score) {
    if (!ghost) return;
    const theirs = ghost.at(balloonRound.elapsed(now) * 1000);
    if (challengeHudValue.innerText !== String(theirs)) challengeHudValue.innerText = String(theirs);
    const side = score > theirs ? 'AHEAD' : score < theirs ? 'BEHIND' : 'EVEN';
    if (side !== 'EVEN' && side !== ghostSide) {
        challengeHud.classList.toggle('ahead', side === 'AHEAD');
        challengeHud.classList.toggle('behind', side === 'BEHIND');
        // Only a real change of lead is news, not the first balloon.
        if (ghostSide !== 'EVEN' && score > 1) {
            if (side === 'AHEAD') callout('You took the lead!', '#5df2a8');
            else faceStatusText.innerText = 'Your friend just passed you!';
        }
        ghostSide = side;
    }
    if (ghost.done && !ghostDone) {
        ghostDone = true;
        challengeHudLabel.innerText = 'Friend got';
        if (score < theirs) faceStatusText.innerText = `Your friend stopped at ${theirs}. Catch them!`;
    }
}

function updateBalloonLoop() {
    if (gameState !== 'BALLOON' || !balloonRound) return;
    const away = tapAwayCheck();
    if (away === 'OVER') return endBalloon(true);
    if (away === 'PAUSED') { balloonFrameId = requestAnimationFrame(updateBalloonLoop); return; }
    const now = clock();
    if (balloonRound.update(now).length) {
        haptics.fire('warn');
        renderBalloonLives();
        if (!balloonRound.over) faceStatusText.innerText = `One got away! ${balloonLivesText()}`;
    }
    updateGhost(now, balloonRound.score);
    sizeBalloonLayer();
    drawBalloons(balloonCtx, balloonRound, currentSkin, balloonLayer.width, balloonLayer.height, now);
    drawCallout(balloonCtx, gameCallout, balloonLayer.width, balloonLayer.height, now, { reducedMotion: prefersReducedMotion() });
    if (balloonRound.over) return endBalloon(false);
    if (party && partyTurn) {
        const left = PARTY_TURN_S - balloonRound.elapsed(now);
        renderTurnClock(left);
        if (left <= 0) return endBalloon(false, true);
    }
    balloonFrameId = requestAnimationFrame(updateBalloonLoop);
}

// Pass the Phone: a Balloon Pop turn lasts a minute at most, so nobody waits ten minutes for
// one good player. The time left sits in the small chip under the score.
const PARTY_TURN_S = 60;
function renderTurnClock(left) {
    targetDisplay.classList.toggle('hidden', left === null);
    if (left === null) return;
    const text = `${Math.max(0, Math.ceil(left))}s`;
    const value = targetDisplay.querySelector('.digital-text-sm');
    if (value.innerText !== text) value.innerText = text;
    const label = targetDisplay.querySelector('.label');
    if (label && label.innerText !== 'Time left') label.innerText = 'Time left';
}

// A pop is the moment the eyes close; holding them shut does not pop again.
function handleBalloonEye(eye, now) {
    if (!balloonRound) return;
    if (eye && Number.isFinite(eye.minEar) && eye.minEar > 0 && eye.minEar <= 1) {
        now = tapFaceSeen(now);
        faceStatus.classList.remove('not-detected');
        currentEAR = eye.ear;
        minEARValue = eye.minEar;
        if (tapBlink.observe(eye, getBlinkThreshold())) {
            const result = balloonRound.blink(now);
            if (result?.hit) {
                bumpBalloonScore(result.score);
                runPops.push({ t: balloonRound.elapsed(now) * 1000, points: result.points });
                faceStatusText.innerText = result.kind === 'GOLD' ? `Gold! +${result.points} · ${result.score} popped` : `Pop! ${result.score} popped`;
                const colors = balloonColors(currentSkin);
                popFx(result.kind === 'GOLD' ? '#ffd23f' : result.kind === 'LIFE' ? '#ff4f7b' : colors[result.balloon.color % colors.length]);
                if (result.harder) {
                    // Every 50: the zone shrinks. Make it a moment, so it feels like a new level.
                    if (result.lifeBack) renderBalloonLives();
                    callout(`Harder! 🔥 ${result.score}`, '#ffb199');
                    faceStatusText.innerText = `${result.score}! The zone just got smaller. Keep going!`;
                    if (soundEnabled) audioManager.playLevelUp?.();
                    haptics.fire('win');
                } else if (result.kind === 'GOLD') {
                    if (result.lifeBack) renderBalloonLives();
                    callout(`+${result.points} gold! ✨`, '#ffd23f');
                    if (soundEnabled) audioManager.playGold?.();
                } else if (result.lifeBack) {
                    renderBalloonLives();
                    callout(result.kind === 'LIFE' ? `+1 life ${SKINS[currentSkin]?.icon || '❤️'}` : '+1 life 🎈', '#ff9ec4');
                    if (soundEnabled) audioManager.playLevelUp?.();
                } else if (result.kind === 'LIFE') {
                    callout(`+${result.points} bonus`, '#ff9ec4');
                    if (soundEnabled) audioManager.playLevelUp?.();
                } else if (result.levelUp) {
                    callout(`Level ${balloonLevel(result.score)}!`, '#5df2a8');
                    if (soundEnabled) audioManager.playLevelUp?.();
                } else if (result.streak >= 3 && result.streak % 3 === 0) callout(`${result.streak} in a row!`, '#ffe066');
            } else if (result?.kind === 'FREE') {
                faceStatusText.innerText = 'Wait for the zone. That one was free!';
            } else if (result) {
                renderBalloonLives();
                faceStatusText.innerText = `Too early! ${balloonLivesText()}`;
                haptics.fire('warn');
            }
            if (balloonRound.over) return endBalloon(false);
        }
    } else {
        resetBlinkState();
        tapBlink.reset();
        faceStatus.classList.add('not-detected');
        faceStatusText.innerText = 'Face not detected – move closer & improve lighting';
        // The frame loop's "Come back!" pause decides when a lost face ends the round.
    }
}

// ---------- Blink Rush ----------
let rushRound = null, rushFrameId = null, rushEnd = null;
function stopRush() {
    cancelAnimationFrame(rushFrameId);
    if (rushRound) tapAwayReset();
    rushRound = null;
    faceStatus.classList.remove('quiet');
}
function renderRushLives() {
    const left = rushRound.livesLeft();
    livesDisplay.replaceChildren?.(...Array.from({ length: RUSH_LIVES }, (_, i) => {
        const icon = document.createElement('span');
        icon.textContent = '❤️';
        icon.className = i < left ? 'life' : 'life lost';
        return icon;
    }));
    livesDisplay.setAttribute('aria-label', `${left} ${left === 1 ? 'life' : 'lives'} left`);
}
function startRushRound() {
    gameState = 'RUSH';
    roundSeed = activeChallenge?.race?.seed ?? newSeed();
    rushRound = createRushRound({ seed: roundSeed });
    rushEnd = null;
    ghost = null;
    renderTurnClock(party && partyTurn ? PARTY_TURN_S : null);
    tapBlink.reset();
    tapAwayReset();
    startTime = Date.now();
    balloonLayer.classList.remove('hidden');
    sizeBalloonLayer();
    hudLabel.innerText = 'Won';
    scoreDisplay.innerText = '0';
    gameHud.classList.remove('hidden');
    gameHud.classList.add('active', 'balloon-mode', 'tap-mode');
    livesDisplay.classList.remove('hidden');
    renderRushLives();
    faceStatus.classList.remove('hidden', 'not-detected');
    faceStatus.classList.add('quiet');
    container.classList.add('clear-view');
    updateRushLoop();
}
function updateRushLoop() {
    if (gameState !== 'RUSH' || !rushRound) return;
    const away = tapAwayCheck();
    if (away === 'OVER') return endRush(true);
    if (away === 'PAUSED') { rushFrameId = requestAnimationFrame(updateRushLoop); return; }
    const now = clock();
    showRushEvent(rushRound.update(now));
    drawRushFrame(now);
    if (party && partyTurn) {
        const left = PARTY_TURN_S - rushRound.elapsed(now);
        renderTurnClock(left);
        if (left <= 0) return endRush(false, true);
    }
    // The last miss stays on screen for a moment, so you see what beat you.
    if (rushRound.over && rushRound.phaseTime(now) >= 700) return endRush(false);
    rushFrameId = requestAnimationFrame(updateRushLoop);
}
// With #debug in the address only: what the game is showing, for the automatic play tests.
if (debugTrace) window.blinkGameState = () => {
    const now = clock();
    if (balloonRound) return { kind: 'BALLOON', phase: 'PLAY', t: 1, good: balloonRound.balloons.some(b => !b.poppedAt && b.y > balloonRound.zone.top + 0.05 && b.y < balloonRound.zone.bottom - 0.05), score: balloonRound.score };
    if (arcade.active) return arcade.debug(now);
    if (!rushRound) return null;
    const t = rushRound.phaseTime(now) / 1000, game = rushRound.game;
    return { number: rushRound.number, phase: rushRound.phase, kind: game.kind, t, good: rushRound.phase === 'PLAY' && game.good(t), why: rushRound.result?.why, trail: rushTrail(rushRound.log) };
};
function drawRushFrame(now) {
    sizeBalloonLayer();
    drawRush(balloonCtx, rushRound, balloonLayer.width, balloonLayer.height, now, { reducedMotion: prefersReducedMotion() });
    drawCallout(balloonCtx, gameCallout, balloonLayer.width, balloonLayer.height, now, { reducedMotion: prefersReducedMotion() });
}
function showRushEvent(event) {
    if (!event) return;
    if (event.kind === 'NEXT') {
        if (event.faster) { callout(`Level ${event.level}: faster!`, '#ffb199'); if (soundEnabled) audioManager.playLevelUp?.(); haptics.fire('heavy'); }
        else if (soundEnabled) audioManager.playTick?.();
    } else if (event.kind === 'WIN') {
        bumpBalloonScore(event.score);
        // The pitch climbs with a streak, so a good run sounds like one.
        if (soundEnabled) { audioManager.playPop?.(1 + Math.min(event.streak, 10) * 0.06); if (event.lifeBack) audioManager.playLevelUp?.(); }
        haptics.fire('pop');
        if (event.lifeBack) { renderRushLives(); callout('+1 life ❤️', '#ff9ec4'); }
        else if (event.streak >= 5 && event.streak % 5 === 0) callout(`${event.streak} in a row!`, '#ffe066');
    } else if (event.kind === 'LOSE') {
        renderRushLives();
        if (soundEnabled) audioManager.playBeep?.(196);
        haptics.fire('warn');
    } else if (event.kind === 'COUNT') {
        if (soundEnabled) audioManager.playBeep?.(520 + event.blinks * 120);
        haptics.fire('tick');
    } else if (event.kind === 'FREE') callout('Not yet!', '#ffd23f');
}
function handleRushEye(eye, now) {
    if (!rushRound) return;
    if (eye && Number.isFinite(eye.minEar) && eye.minEar > 0 && eye.minEar <= 1) {
        now = tapFaceSeen(now);
        faceStatus.classList.remove('not-detected');
        currentEAR = eye.ear;
        minEARValue = eye.minEar;
        if (tapBlink.observe(eye, getBlinkThreshold())) showRushEvent(rushRound.blink(now));
    } else {
        resetBlinkState();
        tapBlink.reset();
        faceStatus.classList.add('not-detected');
        faceStatusText.innerText = 'Face not detected – move closer & improve lighting';
    }
}
function endRush(faceLost, timeUp = false) {
    if (gameState !== 'RUSH' || !rushRound) return;
    rushEnd = { score: rushRound.score, trail: rushTrail(rushRound.log), faceLost, timeUp };
    endGame('RUSH_OVER');
}

// ---------- Sharpeye, Blink Slice, Two Heads and Safecracker (arcade.mjs runs them, pointGames.mjs has their words) ----------
let arcadeFrameId = null, arcadeEnd = null;
const arcade = createArcade({ audio: audioManager, soundOn: () => soundEnabled, haptics, callout, onScore: bumpBalloonScore, onLives: renderArcadeLives, onSafe: keepSafeStars });
function stopArcade() {
    cancelAnimationFrame(arcadeFrameId);
    if (arcade.active) tapAwayReset();
    arcade.stop();
}
function renderArcadeLives() {
    const left = arcade.round.livesLeft();
    livesDisplay.replaceChildren?.(...Array.from({ length: ARCADE_LIVES }, (_, i) => {
        const icon = document.createElement('span');
        icon.textContent = '❤️';
        icon.className = i < left ? 'life' : 'life lost';
        return icon;
    }));
    livesDisplay.setAttribute('aria-label', currentMode === 'SAFE' ? `${left} ${left === 1 ? 'try' : 'tries'} left` : `${left} ${left === 1 ? 'life' : 'lives'} left`);
}
function startArcade() {
    gameState = 'ARCADE';
    roundSeed = activeChallenge?.race?.seed ?? newSeed();
    if (LOOKS[currentMode]) useLooksOf(currentMode); // a challenge or a rematch skips the pick screen
    // A friend's safe is where their challenge starts; Play again goes on from the safe that beat you.
    const safe = safeStart ?? (activeChallenge?.mode === 'SAFE' ? Math.max(1, activeChallenge.score) : nextSafe(safeStars));
    arcade.start(currentMode, roundSeed, { look: sharpLook, safe });
    arcadeEnd = null;
    ghost = null;
    tapBlink.reset();
    tapAwayReset();
    startTime = Date.now();
    balloonLayer.classList.remove('hidden');
    sizeBalloonLayer();
    hudLabel.innerText = currentMode === 'SAFE' ? 'Safe' : 'Points';
    scoreDisplay.innerText = currentMode === 'SAFE' ? String(safe) : '0';
    gameHud.classList.remove('hidden');
    gameHud.classList.add('active', 'balloon-mode', 'tap-mode');
    // Sharpeye and Two Heads run on a clock, Blink Slice and Safecracker on lives.
    const clocked = arcade.timeLeft() !== null;
    livesDisplay.classList.toggle('hidden', clocked);
    if (!clocked) renderArcadeLives();
    renderTurnClock(arcade.timeLeft() ?? (party && partyTurn ? PARTY_TURN_S : null));
    faceStatus.classList.remove('hidden', 'not-detected');
    faceStatus.classList.add('quiet');
    container.classList.add('clear-view');
    updateArcadeLoop();
}
function updateArcadeLoop() {
    if (gameState !== 'ARCADE' || !arcade.active) return;
    const away = tapAwayCheck();
    if (away === 'OVER') return endArcade(true);
    if (away === 'PAUSED') { arcade.faceLost(); arcadeFrameId = requestAnimationFrame(updateArcadeLoop); return; }
    const now = clock(), options = { reducedMotion: prefersReducedMotion() };
    sizeBalloonLayer();
    const done = arcade.frame(balloonCtx, balloonLayer.width, balloonLayer.height, now, options);
    drawCallout(balloonCtx, gameCallout, balloonLayer.width, balloonLayer.height, now, options);
    if (done) return endArcade(false);
    const turn = party && partyTurn ? PARTY_TURN_S - arcade.round.elapsed(now) : null, left = arcade.timeLeft();
    if (turn !== null || left !== null) renderTurnClock(Math.min(turn ?? Infinity, left ?? Infinity));
    if (turn !== null && turn <= 0) return endArcade(false);
    arcadeFrameId = requestAnimationFrame(updateArcadeLoop);
}
function handleArcadeEye(eye, landmarks, now) {
    if (!arcade.active) return;
    if (eye && Number.isFinite(eye.minEar) && eye.minEar > 0 && eye.minEar <= 1) {
        const wasAway = tapAwayAt !== null;
        now = tapFaceSeen(now);
        if (wasAway) arcade.faceBack();
        faceStatus.classList.remove('not-detected');
        currentEAR = eye.ear;
        minEARValue = eye.minEar;
        if (currentMode === 'SHARPEYE') arcade.look(landmarks, eye, now, videoElement.videoWidth, videoElement.videoHeight);
        else if (tapBlink.observe(eye, getBlinkThreshold())) arcade.blink(now);
    } else {
        resetBlinkState();
        tapBlink.reset();
        faceStatus.classList.add('not-detected');
        faceStatusText.innerText = 'Face not detected – move closer & improve lighting';
    }
}
// Two Heads needs both faces: with one gone the game waits, as it does for a lone player.
function handleArcadeFaces(faces, now) {
    if (!arcade.active) return;
    const seen = () => { const wasAway = tapAwayAt !== null; now = tapFaceSeen(now); if (wasAway) arcade.faceBack(); return now; };
    if (arcade.lookTwo(faces, seen, videoElement.videoWidth, videoElement.videoHeight)) {
        faceStatus.classList.remove('not-detected');
    } else {
        faceStatus.classList.add('not-detected');
        faceStatusText.innerText = 'Both faces in view, please!';
    }
}
function endArcade(faceLost) {
    if (gameState !== 'ARCADE' || !arcade.active) return;
    arcadeEnd = { ...arcade.result(), faceLost };
    if (arcadeEnd.mode === 'SAFE') safeStart = arcadeEnd.all ? null : arcadeEnd.next; // Play again carries on from here
    endGame('ARCADE_OVER');
}

// ---------- Blink into the New Year ----------
let countdown = null, newYearAt = null; // newYearAt: when the count reached zero
function startMidnight() {
    countdown = countdownFor();
    newYearAt = null;
    hudLabel.innerText = `${midnightYear()} in`;
    container.classList.add('clear-view');
    balloonLayer.classList.remove('hidden');
    sizeBalloonLayer();
}
// Returns true once the round has handed over to the results.
function updateMidnight(elapsed) {
    const now = clock(), left = countdown.seconds - elapsed;
    if (newYearAt === null && left <= 0) {
        newYearAt = now;
        scoreDisplay.innerText = '0';
        faceStatusText.innerText = `Happy ${midnightYear()}! You can blink now.`;
        stopGameAudio();
        if (soundEnabled) audioManager.playWin();
        celebrate();
    }
    sizeBalloonLayer();
    drawMidnight(balloonCtx, { left, year: midnightYear(), partyFor: newYearAt === null ? null : now - newYearAt },
        balloonLayer.width, balloonLayer.height, { reducedMotion: prefersReducedMotion() });
    if (newYearAt === null) {
        const shown = String(Math.max(1, Math.ceil(left)));
        if (scoreDisplay.innerText !== shown) { scoreDisplay.innerText = shown; if (soundEnabled) audioManager.playTick?.(); haptics.fire('tick'); }
        return false;
    }
    if (now - newYearAt < PARTY_MS) return false;
    endGame('WIN_MIDNIGHT');
    return true;
}

function endBalloon(faceLost, timeUp = false) {
    if (gameState !== 'BALLOON' || !balloonRound) return;
    balloonEnd = { score: balloonRound.score, elapsed: balloonRound.elapsed(clock()), faceLost, timeUp };
    endGame('BALLOON_OVER');
}

// ---------- Flash and Blink Beat ----------
function stopQuick() {
    cancelAnimationFrame(quickFrameId);
    if (quickRound) tapAwayReset();
    quickRound = null;
    tapBlink.reset();
    quickStage.classList.add('hidden');
    quickStage.classList.remove('go', 'early');
    quickLight.classList.remove('lit', 'tap', 'right', 'wrong');
    gameHud.classList.remove('tap-mode');
    if (beatBarsPlayed !== null) {
        beatBarsPlayed = null;
        balloonCtx.clearRect(0, 0, balloonLayer.width, balloonLayer.height);
        balloonLayer.classList.add('hidden');
        livesDisplay.classList.add('hidden');
    }
}

let beatBarsPlayed = null; // beats played so far in Blink Beat (for the accent on each bar)

function renderQuickDots(filled, total, cls = 'on') {
    const dots = [];
    for (let i = 0; i < total; i++) {
        const dot = document.createElement('span');
        dot.className = i < filled ? `dot ${cls}` : 'dot';
        dots.push(dot);
    }
    quickDots.replaceChildren?.(...dots);
}

function renderQuickLives() {
    const left = quickRound.livesLeft();
    const icons = [];
    for (let i = 0; i < BEAT_LIVES; i++) {
        const icon = document.createElement('span');
        icon.textContent = '❤️';
        icon.className = i < left ? 'life' : 'life lost';
        icons.push(icon);
    }
    livesDisplay.replaceChildren?.(...icons);
    livesDisplay.setAttribute('aria-label', `${left} ${left === 1 ? 'life' : 'lives'} left`);
}

function startQuickRound(mode) {
    gameState = mode;
    quickRound = mode === 'FLASH' ? createFlashRound() : createBeatRound();
    tapBlink.reset();
    tapAwayReset();
    quickEnd = null;
    startTime = Date.now();
    quickLight.classList.remove('lit', 'tap', 'right', 'wrong');
    if (mode === 'FLASH') quickStage.classList.remove('hidden', 'go', 'early');
    gameHud.classList.remove('hidden');
    gameHud.classList.add('active', 'tap-mode');
    faceStatus.classList.remove('hidden', 'not-detected');
    if (mode === 'FLASH') {
        hudLabel.innerText = 'Try';
        scoreDisplay.innerText = `1/${quickRound.tries}`;
        quickText.textContent = 'Wait for green…';
        faceStatusText.innerText = 'Blink the moment it turns green';
        renderQuickDots(0, quickRound.tries);
    } else {
        // Blink Beat draws its lane and notes on the same camera overlay as Balloon Pop.
        beatBarsPlayed = 0;
        hudLabel.innerText = 'Hits';
        scoreDisplay.innerText = '0';
        balloonLayer.classList.remove('hidden');
        sizeBalloonLayer();
        faceStatusText.innerText = 'Blink as each note reaches the ring';
        livesDisplay.classList.remove('hidden');
        renderQuickLives();
    }
    updateQuickLoop();
}

function updateQuickLoop() {
    if ((gameState !== 'FLASH' && gameState !== 'BEAT') || !quickRound) return;
    const away = tapAwayCheck();
    if (away === 'OVER') return endQuick(true);
    if (away === 'PAUSED') { quickFrameId = requestAnimationFrame(updateQuickLoop); return; }
    const now = clock();
    const event = quickRound.update(now);
    if (gameState === 'FLASH') showFlashEvent(event);
    else showBeatEvent(event, now);
    if (quickRound.over) return endQuick(false);
    quickFrameId = requestAnimationFrame(updateQuickLoop);
}

function showFlashEvent(event) {
    if (!event) return;
    if (event.kind === 'GO') {
        quickStage.classList.remove('early');
        quickStage.classList.add('go');
        quickText.textContent = 'Blink!';
        if (soundEnabled) audioManager.playBeep?.(880);
    } else if (event.kind === 'READY') {
        quickStage.classList.remove('go', 'early');
        quickText.textContent = 'Wait for green…';
        scoreDisplay.innerText = `${quickRound.tryNumber()}/${quickRound.tries}`;
    } else if (event.kind === 'SLOW') {
        quickStage.classList.remove('go');
        quickText.textContent = 'Too slow!';
        renderQuickDots(quickRound.times.length, quickRound.tries);
    }
}

let beatPulseAt = null; // when the last beat played, for the on-screen pulse
function showBeatEvent(event, now) {
    for (let i = 0; i < (event?.beats || 0); i++) {
        if (soundEnabled) audioManager.playKick?.(beatBarsPlayed % 4 === 0);
        beatBarsPlayed++;
        beatPulseAt = now;
    }
    if (event?.missed) {
        renderQuickLives();
        haptics.fire('warn');
        if (!quickRound.over) faceStatusText.innerText = quickRound.livesLeft() === 1 ? 'Missed one! Last life' : `Missed one! ${quickRound.livesLeft()} lives left`;
    }
    sizeBalloonLayer();
    drawBeat(balloonCtx, quickRound, currentSkin, balloonLayer.width, balloonLayer.height, now, { pulseAt: beatPulseAt });
}

// A blink counts the moment the eyes close; holding them shut is one blink.
function handleQuickEye(eye, now) {
    if (!quickRound) return;
    if (eye && Number.isFinite(eye.minEar) && eye.minEar > 0 && eye.minEar <= 1) {
        now = tapFaceSeen(now);
        faceStatus.classList.remove('not-detected');
        currentEAR = eye.ear;
        minEARValue = eye.minEar;
        if (tapBlink.observe(eye, getBlinkThreshold())) {
            const result = quickRound.blink(now);
            if (gameState === 'FLASH' && result) {
                if (result.kind === 'EARLY') {
                    quickStage.classList.add('early');
                    quickText.textContent = 'Too early! Wait for green…';
                    haptics.fire('warn');
                } else if (result.kind === 'HIT') {
                    quickStage.classList.remove('go');
                    quickText.textContent = `${result.ms} ms`;
                    renderQuickDots(quickRound.times.length, quickRound.tries);
                    haptics.fire('pop');
                    if (soundEnabled) audioManager.playPop?.(1.3);
                }
            } else if (gameState === 'BEAT' && result) {
                if (result.kind === 'PERFECT' || result.kind === 'GOOD') {
                    bumpBalloonScore(result.score);
                    if (soundEnabled) audioManager.playBeep?.(result.kind === 'PERFECT' ? 880 : 660);
                    haptics.fire(result.kind === 'PERFECT' ? 'pop' : 'tick');
                    if (result.lifeBack) renderQuickLives();
                    faceStatusText.innerText = result.lifeBack ? `${result.combo} in a row! Life back` : result.combo >= 3 ? `${result.combo} in a row!` : result.kind === 'PERFECT' ? 'Perfect!' : 'Good!';
                } else if (result.kind === 'STRAY') {
                    faceStatusText.innerText = 'Wait for a note to reach the ring';
                }
            }
            if (quickRound.over) return endQuick(false);
        }
    } else {
        resetBlinkState();
        tapBlink.reset();
        faceStatus.classList.add('not-detected');
        faceStatusText.innerText = 'Face not detected – move closer & improve lighting';
        // The frame loop's "Come back!" pause decides when a lost face ends the round.
    }
}

function endQuick(faceLost) {
    if ((gameState !== 'FLASH' && gameState !== 'BEAT') || !quickRound) return;
    const mode = gameState;
    if (mode === 'FLASH') {
        const times = quickRound.times;
        // A face lost before any try counts as no result.
        if (faceLost && !times.length) { quickEnd = null; endGame('DISQUALIFIED'); return; }
        quickEnd = { mode, score: quickRound.best, times, faceLost, lastHit: !faceLost && quickRound.last?.kind === 'HIT' };
    } else {
        quickEnd = { mode, score: quickRound.score, bestCombo: quickRound.bestCombo, perfect: quickRound.perfect, faceLost };
    }
    endGame('QUICK_OVER');
}

// ---------- Party tournament ----------
document.getElementById('party-back-btn').addEventListener('click', () => {
    if (tapTooSoon()) return;
    clearTapGuard();
    partyOptions.classList.add('hidden');
    modeSelection.classList.remove('hidden');
    modeSelection.querySelector('[data-mode="PARTY"]')?.focus();
});
document.getElementById('olympics-back-btn').addEventListener('click', () => {
    if (tapTooSoon()) return;
    clearTapGuard();
    olympicsOptions.classList.add('hidden');
    modeSelection.classList.remove('hidden');
    document.querySelector('[data-mode="OLYMPICS"]').focus();
});

// Family scoreboard: everyone's best scores on this phone, per game. Saved on the device only.
const SCOREBOARD_GAMES = [['BALLOON', 'Balloon Pop', 'blue', 'balloon'], ['RUSH', 'Blink Rush', 'coral', 'rocket'], ['CLASSIC', "Don't Blink", 'violet', 'eye'], ['PRECISION', 'Precision', 'coral', 'target'],
    ['PUMP', 'Gas Pump', 'mint', 'pump'], ['FLASH', 'Flash', 'sun', 'bolt'], ['BEAT', 'Blink Beat', 'violet', 'note'], ['DISTRACT', 'Jokes', 'mint', 'laugh'],
    ...POINT_MODES.map(mode => [mode, POINT_GAMES[mode].name, POINT_GAMES[mode].tint, POINT_GAMES[mode].picture])];
const scoreboardOptions = document.getElementById('scoreboard-options');
function renderScoreboard() {
    const list = document.getElementById('scoreboard-list');
    if (!list) return;
    list.innerHTML = '';
    let any = false;
    for (const [mode, title, tint, picture] of SCOREBOARD_GAMES) {
        const scores = Leaderboard.get(mode);
        if (!scores || !scores.length) continue;
        any = true;
        const section = document.createElement('section');
        section.className = 'scoreboard-game';
        const heading = document.createElement('h3');
        const icon = document.createElement('span');
        icon.className = `mode-icon tint-${tint}`;
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = `<svg><use href="#i-${picture}"/></svg>`;
        heading.append(icon, title);
        const ol = document.createElement('ul');
        scores.slice(0, 5).forEach((entry, index) => appendScore(ol, entry, index, mode, document));
        section.append(heading, ol);
        list.appendChild(section);
    }
    if (!any) {
        const empty = document.createElement('p');
        empty.className = 'scoreboard-empty';
        empty.textContent = 'No scores yet. Play a round, type your name and tap Save.';
        list.appendChild(empty);
    }
    document.getElementById('scoreboard-clear-btn')?.classList.toggle('hidden', !any);
    // An empty board is not a dead end: one tap to play the game that fills it.
    document.getElementById('scoreboard-play-btn')?.classList.toggle('hidden', any);
}
document.getElementById('scoreboard-btn')?.addEventListener('click', () => {
    if (tapTooSoon()) return;
    armTapGuard();
    renderScoreboard();
    modeSelection.classList.add('hidden');
    scoreboardOptions.classList.remove('hidden');
    document.getElementById('scoreboard-back-btn')?.focus();
});
document.getElementById('scoreboard-back-btn')?.addEventListener('click', () => {
    if (tapTooSoon()) return;
    clearTapGuard();
    scoreboardOptions.classList.add('hidden');
    modeSelection.classList.remove('hidden');
    document.getElementById('scoreboard-btn')?.focus();
});
document.getElementById('scoreboard-play-btn')?.addEventListener('click', () => {
    if (tapTooSoon()) return;
    scoreboardOptions.classList.add('hidden');
    modeSelection.classList.remove('hidden');
    clearTapGuard();
    modeSelection.querySelector('[data-mode="BALLOON"]')?.click();
});
document.getElementById('scoreboard-clear-btn')?.addEventListener('click', () => {
    if (!confirm('Clear every score on this phone? This can\'t be undone.')) return;
    for (const [mode] of SCOREBOARD_GAMES) for (const key of new Set([mode, scoreKey(mode)])) { try { store.removeItem(`blink_lb_${key}`); } catch { /* storage unavailable */ } }
    renderScoreboard();
});
document.getElementById('party-start-btn').addEventListener('click', () => {
    const status = document.getElementById('party-setup-status');
    try {
        const game = document.querySelector('input[name="party-game"]:checked')?.value || 'BALLOON';
        party = createParty(parseNames(document.getElementById('party-names').value), { game });
    } catch (error) {
        status.textContent = error.message;
        return;
    }
    status.textContent = '';
    partyReel = [];
    reelUrl = ''; reelFile = null;
    dareDeck = null;
    showPartyScreen('NEXT_TURN');
});
partyGoBtn.addEventListener('click', () => {
    if (!party) return;
    if (partyStage === 'NEXT_TURN') {
        partyTurn = true;
        versusNames = null;
        startGame(party.game);
    } else if (partyStage === 'FINAL') {
        partyTurn = false;
        versusNames = party.finalists();
        startGame('VERSUS');
    } else if (partyStage === 'CHAMPION') {
        const names = party.players.join('\n');
        endParty();
        showMenu();
        modeSelection.classList.add('hidden');
        partyOptions.classList.remove('hidden');
        document.getElementById('party-names').value = names;
    }
});
partySkipBtn.addEventListener('click', () => {
    if (!party || partyStage !== 'FINAL') return;
    party.skipFinal();
    showPartyScreen('CHAMPION');
});
document.getElementById('party-end-btn').addEventListener('click', () => { endParty(); showMenu(); });
partyNextBtn.addEventListener('click', () => { if (party) returnToParty(); });
partyReelBtn.addEventListener('click', async () => {
    if (!reelUrl || partyReelBtn.disabled) return;
    if (window.Capacitor?.isNativePlatform?.()) {
        partyReelBtn.disabled = true;
        try {
            const { exportNativeSelfie } = await import('./deviceActions.mjs');
            await exportNativeSelfie(reelUrl);
        } catch (error) {
            partyReelStatus.textContent = 'Sharing cancelled. Your reel is still here.';
        } finally { partyReelBtn.disabled = false; }
        return;
    }
    const result = await shareJpegOnWeb(reelUrl, reelFile, 'blink-stop-reel');
    if (result === 'cancelled') partyReelStatus.textContent = 'Sharing cancelled. Your reel is still here.';
});

// ---------- Resume a party after a reload ----------
// iOS can reload the page to free memory, Safari can drop a background tab, and someone can
// pull to refresh. A party saved in the last few hours is offered back on the home screen.
const partyResume = document.getElementById('party-resume');
const partyResumeText = document.getElementById('party-resume-text');
let pendingParty = null;
function hidePartyResume() { pendingParty = null; partyResume?.classList.add('hidden'); }
function offerPartyResume() {
    pendingParty = loadPartySnapshot(store);
    if (!pendingParty || !partyResume) { partyResume?.classList.add('hidden'); return; }
    const done = pendingParty.standings().length;
    const lead = pendingParty.standings()[0];
    partyResumeText.textContent = `${pendingParty.players.join(', ')}. ${done} of ${pendingParty.players.length} turns played${lead ? `, ${lead.name} leads` : ''}.`;
    partyResume.classList.remove('hidden');
}
document.getElementById('party-resume-btn')?.addEventListener('click', () => {
    const saved = pendingParty;
    if (!saved || party || gameState !== 'MENU') return hidePartyResume();
    hidePartyResume();
    party = saved;
    partyReel = []; reelUrl = ''; reelFile = null; dareDeck = null;
    if (party.champion()) showPartyScreen('CHAMPION');
    else if (party.turnsDone()) showPartyScreen('FINAL');
    else showPartyScreen('NEXT_TURN');
});
document.getElementById('party-resume-no')?.addEventListener('click', () => {
    hidePartyResume();
    clearPartySnapshot(store);
});

function endParty() {
    if (party) clearPartySnapshot(store);
    party = null; partyStage = null; partyTurn = false; versusNames = null;
    partyReel = []; reelUrl = ''; reelFile = null; dareTarget = '';
}

// From a finished round (or a cancelled one) back to the party's next step.
function returnToParty() {
    if (!party) return showMenu();
    flushPhoto(); // the turn's photo belongs in the reel even when the next player is quick
    resetGlance();
    gameOverCameraStop.cancel();
    cancelAnimationFrame(animationFrameId);
    cancelAnimationFrame(calibrationFrameId);
    stopCameraAndDetection({ keepWarm: true });
    stopGameAudio();
    hideJoke();
    clearSelfie();
    faceLoss.reset();
    resetBlinkState();
    versusMatch = null;
    hideLoading();
    gameOverScreen.classList.remove('versus-result', 'party-turn');
    partyNextBtn.classList.add('hidden');
    dareBox.classList.add('hidden');
    if (party.champion()) showPartyScreen('CHAMPION');
    else if (party.turnsDone()) showPartyScreen('FINAL');
    else showPartyScreen('NEXT_TURN');
}

function renderStandings() {
    partyStandings.innerHTML = '';
    party.standings().forEach((entry, index) => {
        const li = document.createElement('li');
        const name = document.createElement('span');
        const score = document.createElement('span');
        name.textContent = `${index + 1}. ${entry.name}`;
        // The crown goes to whoever leads, and in the end to the champion.
        if (party.champion() ? entry.name === party.champion() : index === 0) li.classList.add('crowned');
        score.textContent = party.game === 'BALLOON' ? `${Math.round(entry.score)} popped` : party.game === 'RUSH' ? `${Math.round(entry.score)} won` : POINT_GAMES[party.game] ? formatScore(party.game, Math.round(entry.score)) : `${entry.score.toFixed(2)}s`;
        li.append(name, score);
        partyStandings.appendChild(li);
    });
}

const championCrown = document.getElementById('champion-crown');
function showPartyScreen(stage) {
    partyStage = stage;
    partyScreen.dataset.stage = stage;
    // Every landing on the party screen is a settled point: keep it, in case the page reloads.
    savePartySnapshot(store, party);
    hidePartyResume();
    championCrown?.classList.add('hidden');
    gameState = 'PARTY';
    partyTurn = false;
    [menuScreen, gameOverScreen, calibrationScreen, gameHud, enduranceScreen].forEach(el => { el.classList.add('hidden'); el.classList.remove('active'); });
    faceStatus.classList.add('hidden');
    partyOptions.classList.add('hidden');
    container.className = 'container';
    partyDareBox.classList.add('hidden');
    partySkipBtn.classList.add('hidden');
    partyReelBtn.classList.add('hidden');
    partyReelStatus.textContent = '';
    renderStandings();
    if (stage === 'NEXT_TURN') {
        partyTitle.textContent = `${party.current()}, you're up!`;
        const turn = `Turn ${party.turnNumber()} of ${party.players.length}: ${party.current()}.`;
        partyMessage.textContent = party.game === 'BALLOON' ? `${turn} Pop all you can in ${PARTY_TURN_S} seconds. 3 lives.`
            : party.game === 'RUSH' ? `${turn} Win all the tiny games you can in ${PARTY_TURN_S} seconds. 3 lives.`
            : POINT_GAMES[party.game] ? `${turn} ${POINT_GAMES[party.game].turn}`
            : party.game === 'DISTRACT' ? `${turn} Everyone else, read the jokes out loud!`
                : `${turn} Eyes open, one try.`;
        partyGoBtn.textContent = `Start ${party.current()}'s turn`;
    } else if (stage === 'FINAL') {
        const [left, right] = party.finalists();
        partyTitle.textContent = `The final: ${left} vs ${right}`;
        partyMessage.textContent = `${left} sits on the left, ${right} on the right, with a light in front of you. First to blink loses.`;
        partyGoBtn.textContent = 'Start the final';
        partySkipBtn.classList.remove('hidden');
    } else {
        const champion = party.champion();
        partyTitle.textContent = `${champion} wins!`;
        championCrown?.classList.remove('hidden');
        if (soundEnabled) audioManager.playWin();
        celebrate();
        partyMessage.textContent = party.finalPlayed() ? `${champion} won the final.` : party.game === 'BALLOON' ? `${champion} popped the most.` : party.game === 'RUSH' ? `${champion} won the most tiny games.` : POINT_GAMES[party.game] ? `${champion} ${POINT_GAMES[party.game].wonBy}.` : `${champion} had the longest stare.`;
        partyGoBtn.textContent = 'New party';
        const last = party.lastPlace();
        if (last && last !== champion) showDare(partyDareBox, partyDare, last);
        if (partyReel.length) {
            partyReelBtn.classList.remove('hidden');
            buildReel(champion);
        }
    }
    partyScreen.classList.remove('hidden');
    partyScreen.classList.add('active');
    partyGoBtn.focus();
}

function addToReel(url, name) {
    if (party && url) partyReel.push({ url, name });
}

async function buildReel(champion) {
    partyReelBtn.disabled = true;
    partyReelStatus.textContent = 'Making your Blink Reel...';
    const reelParty = party;
    try {
        const photos = await Promise.all(partyReel.slice(-9).map(({ url, name }) => new Promise(resolve => {
            const image = new Image();
            image.onload = () => resolve({ image, name });
            image.onerror = () => resolve({ image: null, name });
            image.src = url;
        })));
        if (party !== reelParty) return;
        reelUrl = drawReel(photos, currentSkin, { champion, doc: document });
        shareLine = `Our Blink Stop party reel 🎉 ${champion} took the crown!`;
        shareUrl = PUBLIC_PLAY_URL;
        reelFile = jpegFile(reelUrl, 'blink-stop-reel.jpg');
        partyReelStatus.textContent = `${photos.length} caught-blinking photo${photos.length === 1 ? '' : 's'} in one picture.`;
    } catch (error) {
        console.warn('Reel failed:', error);
        partyReelStatus.textContent = 'The reel could not be made on this device.';
    } finally { partyReelBtn.disabled = false; }
}

// ---------- Head-to-head ----------
// Games for two faces side by side: they share the setup screen and the lighter eye model.
const twoPlayers = mode => mode === 'VERSUS' || !!POINT_GAMES[mode]?.twoPlayers;
function versusName(side) {
    return versusNames ? versusNames[side === 'LEFT' ? 0 : 1] : side === 'LEFT' ? 'Left player' : 'Right player';
}

function startVersusCalibration() {
    cancelAnimationFrame(calibrationFrameId);
    gameState = 'VERSUS_CALIBRATING';
    versusMatch = createVersusMatch();
    versusEvent = null;
    versusLastFrame = null;
    calibrationStartTime = clock();
    eyeLightClosedAt = -Infinity;
    setEyeLight('off', '👁️ Looking for your eyes');
    resetLightTip();
    calibrationStatus.innerText = 'Finding both faces';
    roundTip.textContent = roundTipFor(currentMode);
    countdownEl.textContent = '';
    calibrationHint.innerText = versusNames
        ? `${versusNames[0]} on the left, ${versusNames[1]} on the right, cheek to cheek. Light in front of you, eyes open normally.`
        : currentMode === 'DUO' ? 'Left player aims first, right player blinks. Both faces in view, light in front of you.'
        : 'Two players side by side, both faces in view. Light in front of you, eyes open normally.';
    calibrationLoader.style.width = '0%';
    [menuScreen, gameOverScreen, partyScreen].forEach(el => { el.classList.add('hidden'); el.classList.remove('active'); });
    calibrationScreen.classList.remove('hidden');
    calibrationScreen.classList.add('active');
    updateVersusLoop();
}

function handleVersusFrame(faces, now) {
    if (!versusMatch) return;
    versusLastFrame = now;
    versusEvent = versusMatch.observe(faces, now, videoElement.videoWidth, videoElement.videoHeight);
    if (versusEvent.started && gameState === 'VERSUS_CALIBRATING') (currentMode === 'DUO' ? beginDuoPlay : beginVersusPlay)();
    else if (versusMatch.phase === 'DONE' && gameState === 'VERSUS') endVersus(versusMatch.outcome);
}

function beginDuoPlay() {
    versusMatch = null; // it only had to find both faces
    calibrationScreen.classList.add('hidden');
    calibrationScreen.classList.remove('active');
    startGameAudio();
    resetGlance();
    resetBlinkState();
    tracking.reset(clock());
    startArcade();
}

function beginVersusPlay() {
    gameState = 'VERSUS';
    calibrationScreen.classList.add('hidden');
    calibrationScreen.classList.remove('active');
    showGo();
    startTime = Date.now();
    versusStartedAt = clock();
    startGameAudio();
    gameHud.classList.remove('hidden');
    gameHud.classList.add('active');
    faceStatus.classList.remove('hidden', 'not-detected');
    faceStatusText.innerText = `${versusName('LEFT')} vs ${versusName('RIGHT')}`;
}

function updateVersusLoop() {
    const now = clock();
    if (gameState === 'VERSUS_CALIBRATING') {
        const elapsed = now - calibrationStartTime;
        calibrationLoader.style.width = `${(versusEvent?.progress || 0) * 100}%`;
        if (elapsed >= 20000) {
            const back = party ? returnToParty : showMenu;
            back();
            const message = 'Could not see both faces clearly. Sit side by side, cheek to cheek, with a light in front of you, and hold the phone at eye level.';
            if (party) partyMessage.textContent = message;
            else showCameraProblem(message);
            return;
        }
        const stale = versusLastFrame === null || now - versusLastFrame >= 1000;
        const message = stale ? (elapsed >= 4000 ? 'Waiting for eye tracking' : 'Finding both faces')
            : versusEvent?.status === 'NEED_TWO' ? `${versusEvent.faces === 1 ? 'One face found' : 'No faces found'}: both of you in view`
            : versusEvent?.status === 'EYES' ? 'Look forward, eyes open normally' : 'Both faces found: hold steady';
        if (calibrationStatus.innerText !== message) calibrationStatus.innerText = message;
        calibrationFrameId = requestAnimationFrame(updateVersusLoop);
    } else if (gameState === 'VERSUS') {
        if (versusLastFrame === null || now - versusLastFrame >= 1000) {
            endVersus(versusMatch.stall(now));
            return;
        }
        scoreDisplay.innerText = `${((Date.now() - startTime) / 1000).toFixed(2)}s`;
        const lost = versusEvent && versusEvent.faces !== undefined && versusEvent.faces < 2;
        faceStatus.classList[lost ? 'add' : 'remove']('not-detected');
        faceStatusText.innerText = lost ? 'Both faces in view, please!' : `${versusName('LEFT')} vs ${versusName('RIGHT')}`;
        const meterFill = document.getElementById('eye-meter-fill');
        if (meterFill && versusEvent?.openness) meterFill.style.width = `${Math.min(versusEvent.openness.LEFT, versusEvent.openness.RIGHT) * 100}%`;
        animationFrameId = requestAnimationFrame(updateVersusLoop);
    }
}

function endVersus(outcome) {
    if (gameState !== 'VERSUS') return;
    gameState = 'GAME_OVER';
    menuBtn.innerText = party ? 'Back to party' : 'Home';
    document.getElementById('best-score').classList.add('hidden');
    cancelAnimationFrame(animationFrameId);
    gameOverCameraStop.schedule();
    stopGameAudio();
    faceStatus.classList.add('hidden');
    gameHud.classList.add('hidden');
    gameHud.classList.remove('active');
    container.className = 'container';
    clearSelfie();
    social.render(null);
    lastResult = null;
    lastScore = null;
    saveScoreBtn.disabled = true;
    shareBtn.disabled = true;
    demoBonusBtn.disabled = true;
    finalScoreSub.classList.add('hidden');
    gameOverWorldRecord.classList.add('hidden');
    dareBox.classList.add('hidden');
    gameOverScreen.classList.add('versus-result');
    gameOverScreen.classList.remove('party-turn');
    const time = `${(outcome?.elapsed ?? 0).toFixed(2)}s`;
    let headline, detail;
    if (outcome?.result === 'WIN') {
        const winner = versusName(outcome.winner), loser = versusName(outcome.loser);
        headline = `${winner} wins!`;
        detail = `${loser} blinked first after ${time}`;
        setTone('win');
        if (soundEnabled) audioManager.playWin();
        celebrate();
        showDare(dareBox, dareText, loser);
        if (party && versusNames) {
            party.recordFinal(winner);
            gameOverScreen.classList.add('party-turn'); // The final is decided: no rematch button.
        }
    } else if (outcome?.result === 'TIE') {
        headline = 'Dead heat!';
        detail = `You both blinked at ${time}`;
        setTone('oops');
        showDare(dareBox, dareText, `${versusName('LEFT')} and ${versusName('RIGHT')}`);
    } else {
        headline = 'Face left the frame';
        detail = 'Both faces need to stay in view. Rematch?';
        setTone('oops');
    }
    gameOverTitle.innerText = headline;
    finalScoreLabel.innerText = 'The stare-down lasted';
    finalScoreVal.innerText = outcome?.result === 'VOID' ? '--' : time;
    finalScoreSub.innerText = detail;
    finalScoreSub.classList.remove('hidden');
    restartBtn.innerText = 'Rematch';
    shareUrl = PUBLIC_PLAY_URL;
    shareLine = outcome?.result === 'WIN' ? `${versusName(outcome.winner)} won our Blink Stop stare-down 👀 Who's next?` : 'Blink Stop stare-down 👀 Who can beat us?';
    if (outcome?.result === 'WIN' || outcome?.result === 'TIE') startVersusClip({ headline, detail }, outcome?.elapsed ?? 0);
    else clip.reset();
    if (party && versusNames) {
        partyNextBtn.textContent = party.champion() ? 'Crown the champion' : 'Back to the party';
        partyNextBtn.classList.remove('hidden');
    } else partyNextBtn.classList.add('hidden');
    const frame = freezeFrame(), reelName = party && versusNames && outcome?.result === 'WIN' ? versusName(outcome.winner) : null;
    photoLater(() => { const photo = makeSelfie({ headline, detail }, frame); if (reelName) addToReel(photo, reelName); });
    gameOverScreen.classList.remove('hidden');
    gameOverScreen.classList.add('active');
}

function startGame(mode) {
    closeShareSheet();
    if (mode !== 'BALLOON' || party) dailyRun = false;
    // A friend's Daily, opened on the same day, is your Daily too: it counts for your streak.
    else if (activeChallenge) dailyRun = activeChallenge.day === dateKey() && activeChallenge.race?.seed === dailySeed(activeChallenge.day);
    // Play Again after midnight starts the new day's run.
    if (dailyRun) dailyDay = dateKey();
    dailyShare = null;
    dailyBox?.classList.add('hidden');
    const pickSkin = pickSkinNext && !party;
    pickSkinNext = false;
    if (gameState === 'AD_DEMO') return;
    skinPickScreen.classList.add('hidden');
    social.reset();
    lastResult = null;
    container.className = 'container';
    if (mode === 'SURPRISE') container.classList.add('surprise-mode');
    surpriseOverlay.classList.add('hidden');
    surpriseRound = null;
    soundEnabled = soundPref && (mode !== 'SURPRISE' || surpriseSound.checked);
    clearSelfie();
    hideJoke();
    jokeDeck = null;
    dareBox.classList.add('hidden');
    partyNextBtn.classList.add('hidden');
    gameOverScreen.classList.remove('versus-result', 'party-turn');
    restartBtn.innerText = 'Play again';
    partyScreen.classList.add('hidden');
    partyScreen.classList.remove('active');
    if (!party || mode !== party.game) partyTurn = false;
    gameOverCameraStop.cancel();
    cancelAnimationFrame(calibrationFrameId);
    cancelAnimationFrame(animationFrameId);
    // Abandon any previous camera permission prompt or pending startup; keep a running camera.
    stopCameraAndDetection({ keepWarm: true });
    const session = cameraSession;
    // Stare-down follows two faces with the lighter model; solo uses the detailed one.
    refineEyes = !twoPlayers(mode) && !liteTracker;
    tracker.startRound();
    wakeLock.on();
    hideCameraProblem();
    retryMode = party ? null : mode;
    currentMode = mode;
    // Nothing from the last round's look carries over (label glow, meter colour).
    gameHud.classList.remove('no-face');
    const meterFill = document.getElementById('eye-meter-fill');
    if (meterFill) { meterFill.dataset.level = 'high'; meterFill.style.width = '100%'; }
    shownMeter = ''; shownStage = 'calm';
    showLoading('Starting the camera…');

    // A friend's number to beat stays on screen during their challenge.
    const toBeat = activeChallenge && activeChallenge.mode === mode ? activeChallenge : null;
    challengeHud.classList.toggle('hidden', !toBeat);
    challengeHud.classList.remove('ahead', 'behind');
    challengeHudLabel.innerText = 'To beat';
    if (toBeat) challengeHudValue.innerText = POINT_GAMES[mode] ? String(toBeat.score) : mode === 'PRECISION' ? `${toBeat.score.toFixed(3)}s off` : formatScore(mode, toBeat.score).replace(/ (popped|won)$/, '');
    clearClip();

    // UI Setup based on mode
    if (mode === 'PRECISION') {
        hudLabel.innerText = "Time";
        targetDisplay.classList.remove('hidden');
        targetDisplay.querySelector('.label').innerText = 'Target';
        targetDisplay.querySelector('.digital-text-sm').innerText = `${precisionTarget.toFixed(2)}s`;
        worldRecordDisplay.classList.add('hidden');
    } else if (mode === 'PUMP') {
        hudLabel.innerText = "Pump";
        targetDisplay.classList.remove('hidden');
        targetDisplay.querySelector('.label').innerText = 'Target';
        targetDisplay.querySelector('.digital-text-sm').innerText = formatDollars(PUMP_TARGET);
        worldRecordDisplay.classList.add('hidden');
        scoreDisplay.innerText = formatDollars(0);
    } else if (mode === 'CLASSIC') {
        hudLabel.innerText = "Time";
        targetDisplay.classList.add('hidden');

        // Show WR in Classic
        worldRecordDisplay.classList.remove('hidden');
        wrValue.innerText = "--";

        // Same best the results screen shows, saved automatically (no name needed).
        let best = null, readable = true;
        try { best = Number.parseFloat(store.getItem(bestKey('CLASSIC'))); } catch { readable = false; }
        wrValue.innerText = !readable ? 'Unavailable' : Number.isFinite(best) ? `${best.toFixed(2)}s` : 'None yet';
        worldRecordDisplay.classList.toggle('hidden', !Number.isFinite(best));
    } else {
        // Endurance, Daily, Surprise, Distraction and Head-to-head
        hudLabel.innerText = mode === 'VERSUS' ? 'Stare-down' : mode === 'MIDNIGHT' ? `${midnightYear()} in` : 'Time';
        targetDisplay.classList.add('hidden');
        worldRecordDisplay.classList.add('hidden');
    }

    if (mode === 'DAILY') loadingMsg.innerText = "Loading today's twist…";

    startCameraLoop(session)
        .then(started => {
            if (!started || session !== cameraSession) return;
            loadingMsg.innerText = 'Camera ready…';
            if (pickSkin) { showSkinPick(mode); return; }
            setTimeout(() => {
                if (session === cameraSession && !document.hidden) (twoPlayers(mode) ? startVersusCalibration : startCalibration)();
            }, 500);
        })
        .catch(err => {
            if (session !== cameraSession) return;
            console.error("Camera error:", err);
            hideLoading();

            // Mid-party, a camera problem on one turn must not end the party or wipe the
            // standings: go back to the party screen with the reason, and the turn can be retried.
            if (party) {
                const who = partyTurn && party.current() ? `${party.current()}'s turn` : 'This round';
                returnToParty();
                partyMessage.textContent = `${who} couldn't start. ${cameraErrorMessage(err, { native: isNativeApp() })} The scores so far are safe.`;
                return;
            }
            showMenu();
            showCameraProblem(cameraErrorMessage(err, { native: isNativeApp() }), { settings: err?.name === 'NotAllowedError' && isNativeApp() });
        });
}

// One line before each game says what to do, while a 3-2-1 runs over calibration.
const roundTip = document.getElementById('round-tip');
const countdownEl = document.getElementById('countdown');
const goFlash = document.getElementById('go-flash');
let goFlashTimer = null;
function roundTipFor(mode) {
    switch (mode) {
        case 'PUMP': return 'Blink to stop the pump at exactly $10.00. It speeds up after $8!';
        case 'PRECISION': return `Blink right at ${precisionTarget} seconds. The clock hides after ${PRECISION_CLOCK_SHOWN_S}, so count in your head.`;
        case 'ENDURANCE': return "Don't blink for 30 seconds.";
        case 'DAILY': return `Today's twist: ${dailyTwist().name}. Don't blink!`;
        case 'SURPRISE': return "Something may startle you. Don't blink!";
        case 'DISTRACT': return "Jokes are coming. Don't blink!";
        case 'BALLOON': return dailyRun ? `Daily #${dailyNumber(dailyDay)}: everyone gets the same balloons today. Blink when one is in the zone.` : 'Blink when a balloon is in the zone and it turns green.';
        case 'RUSH': return 'Tiny games, a few seconds each. Do what it says with a blink. Every level is faster!';
        case 'SHARPEYE': case 'NINJA': case 'DUO': case 'SAFE': return POINT_GAMES[mode].tip;
        case 'MIDNIGHT': return `The last 10 seconds of the year. Don't blink until it's ${midnightYear()}!`;
        case 'FLASH': return 'Wait for green, then blink as fast as you can.';
        case 'BEAT': return 'Notes slide in with the beat. Blink as each one reaches the ring.';
        case 'VERSUS': return 'First to blink loses.';
        default: return 'Keep your eyes open as long as you can.';
    }
}
// Daily's twist changes each day and only starts with the round, not on the setup screens.
const DAILY_TWISTS = [
    { cls: 'chaos-invert', name: 'inverted colours' },
    { cls: 'chaos-glitch', name: 'glitchy screen' },
    { cls: 'chaos-blur', name: 'blurry screen' },
];
function dailyTwist(date = new Date()) {
    const day = Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
    return DAILY_TWISTS[day % DAILY_TWISTS.length];
}
function showGo() {
    if (soundEnabled) audioManager.playGo?.();
    haptics.fire('heavy');
    clearTimeout(goFlashTimer);
    goFlash.classList.remove('hidden');
    goFlashTimer = setTimeout(() => goFlash.classList.add('hidden'), 700);
}

// Best score per mode, kept on this device without needing a name.
function bestKey(mode) { return `blink_best_${scoreKey(mode)}`; }
function recordBest(mode, score) {
    let best = null;
    try { const stored = Number.parseFloat(store.getItem(bestKey(mode))); if (Number.isFinite(stored)) best = stored; } catch { return { best: null, isNew: false }; }
    const better = best === null || (mode.startsWith('PRECISION') || LOWER_WINS.includes(mode) ? score < best : score > best);
    if (better) {
        try { store.setItem(bestKey(mode), String(score)); } catch { /* storage unavailable */ }
    }
    return { best: better ? score : best, isNew: better && best !== null, first: best === null };
}

// ---------- Get ready ----------
// While you pick a look, the game already finds your eyes and learns how open they are. Once
// it has them, blinking twice starts the round: no button to find, no wait, and you know the
// game sees your blinks before it counts. One blink on its own does nothing (everyone blinks
// without meaning to), and touching the screen pauses it, so choosing a look never starts a
// round. The Play button does the same job by hand.
const DOUBLE_BLINK_MS = 1300;
const READY_TOUCH_MS = 1500;     // hands off the screen this long before blinks count
const READY_GO_MS = 450;         // a beat between the second blink and Go
const readyPrompt = document.getElementById('ready-prompt');
const readyText = document.getElementById('ready-text');
const readyTap = createTapBlink(), readyTest = createBlinkTest();
let readyFrameId = null, readyArmed = false, readyOpenedAt = 0, readyTouchedAt = -Infinity;
let readyFirstBlinkAt = null, readyGoAt = null, readySeenAt = -Infinity, readyShown = '';
function setReady(state, text) {
    if (!readyPrompt || readyShown === state + text) return;
    readyShown = state + text;
    readyPrompt.dataset.state = state;
    if (readyText) readyText.textContent = text;
}
function resetReady() {
    calibration.reset();
    faceBaseline.reset();
    setFaceBaseline(null);
    readyTap.reset();
    readyTest.reset();
    readyArmed = false;
    readyOpenedAt = clock();
    readyTouchedAt = -Infinity;
    readyFirstBlinkAt = null;
    readyGoAt = null;
    readySeenAt = -Infinity;
    readyShown = '';
}
function openReady(mode) {
    cancelAnimationFrame(readyFrameId);
    resetReady();
    resetLightTip();
    // Stare-Down and Two Heads need two faces, so they start from the button.
    readyPrompt?.classList.toggle('hidden', twoPlayers(mode));
    if (twoPlayers(mode)) return;
    setReady('finding', 'Finding your eyes…');
    updateReady();
}
// Every tracked frame while the ready screen is up.
function observeReadyEye(eye, now) {
    if (twoPlayers(currentMode) || readyGoAt !== null) return;
    const open = eye && Number.isFinite(eye.minEar) && eye.minEar > 0 ? eye.minEar : null;
    if (open !== null) readySeenAt = now;
    calibration.observe(open ?? NaN, now);
    if (open === null) { readyTap.reset(); readyFirstBlinkAt = null; return; }
    if (open >= 0.14 && open <= 0.6) faceBaseline.observe(eye);
    if (!readyArmed) {
        if (calibration.ready(now) && measureBaseline()) { readyArmed = true; readyTap.reset(); }
        return;
    }
    const blinked = readyTap.observe(eye, getBlinkThreshold());
    if (readyPrompt) readyPrompt.classList.toggle('eyes-shut', readyTap.closed);
    // A first-time player's blink also teaches the game where their blink line sits.
    if (learnedLine === null && readyTest.observe(open, baselineEAR)) learnBlinkLine(readyTest.low);
    if (!blinked || now - readyTouchedAt < READY_TOUCH_MS) return;
    if (readyFirstBlinkAt !== null && now - readyFirstBlinkAt <= DOUBLE_BLINK_MS) {
        readyGoAt = now;
        haptics.fire('pop');
        if (soundEnabled) audioManager.playPop?.();
    } else {
        readyFirstBlinkAt = now;
        haptics.fire('tick');
        if (soundEnabled) audioManager.playTick?.();
    }
}
function updateReady() {
    if (gameState !== 'SKIN_PICK') return;
    const now = clock();
    if (readyGoAt !== null) {
        setReady('go', 'Got it!');
        if (now - readyGoAt >= READY_GO_MS) { startFromReady(); return; }
    } else if (now - readySeenAt > 1000) {
        const waited = now - readyOpenedAt;
        updateLightTip(now);
        setReady('finding', waited < 4000 ? 'Finding your eyes…' : darkChecks >= 2 ? 'Too dark. Turn on a light' : "Can't see your eyes. Face a light");
    } else if (!readyArmed) setReady('finding', 'Hold still…');
    else {
        if (readyFirstBlinkAt !== null && now - readyFirstBlinkAt > DOUBLE_BLINK_MS) readyFirstBlinkAt = null;
        setReady(readyFirstBlinkAt === null ? 'ready' : 'one', readyFirstBlinkAt === null ? 'Blink twice to start' : 'Once more!');
    }
    readyFrameId = requestAnimationFrame(updateReady);
}
function closeReady() {
    cancelAnimationFrame(readyFrameId);
    skinPickScreen.classList.add('hidden');
    skinPickScreen.classList.remove('active');
}
// Two blinks: the eyes are found and measured already, so the round starts here and now.
function startFromReady() {
    closeReady();
    blinkTestStart = null;
    finishCalibration();
}
skinPickScreen.addEventListener('pointerdown', () => { readyTouchedAt = clock(); readyFirstBlinkAt = null; });

function showSkinPick(mode) {
    gameState = 'SKIN_PICK';
    hideLoading();
    menuScreen.classList.add('hidden');
    menuScreen.classList.remove('active');
    gameOverScreen.classList.add('hidden');
    skinPickMode.textContent = MODE_NAMES[mode] || '';
    document.getElementById('skin-pick-tip').textContent = roundTipFor(mode);
    offerSkins();
    if (LOOKS[mode]) useLooksOf(mode);
    sharpLookBox?.classList.toggle('hidden', !LOOKS[mode]);
    // A friend's challenge has its own safe to start on.
    safePick?.classList.toggle('hidden', mode !== 'SAFE' || !!activeChallenge);
    if (mode === 'SAFE') renderSafePick();
    skinPickScreen.classList.remove('hidden');
    skinPickScreen.classList.add('active');
    // The page itself takes the focus, so no button looks already chosen; Tab goes on from here.
    skinPickScreen.focus();
    updateHomeFab();
    openReady(mode);
}
// Back goes one step: to Precision's target times, otherwise to the game list.
document.getElementById('skin-pick-back').addEventListener('click', () => {
    if (gameState !== 'SKIN_PICK') return;
    const mode = currentMode;
    showMenu();
    if (mode === 'PRECISION' || mode === 'PUMP') {
        modeSelection.classList.add('hidden');
        precisionOptions.classList.remove('hidden');
    }
    updateHomeFab();
});
document.getElementById('skin-pick-play').addEventListener('click', () => {
    if (gameState !== 'SKIN_PICK') return;
    closeReady();
    (twoPlayers(currentMode) ? startVersusCalibration : startCalibration)();
});

function startCalibration() {
    cancelAnimationFrame(calibrationFrameId);
    gameState = 'CALIBRATING';
    hideLoading();
    faceLoss.reset();
    resetBlinkState();
    calibration.reset();
    faceBaseline.reset();
    setFaceBaseline(null);
    tracking.reset();
    calibrationStartTime = clock();
    calibrationLastFrame = null;
    calibrationFirstFrame = null;
    calibrationLastEye = null;
    blinkTest.reset();
    blinkTestStart = null;
    blinkTestDoneAt = null;
    eyeLightClosedAt = -Infinity;
    setEyeLight('off', '👁️ Looking for your eyes');
    calibrationStatus.innerText = 'Finding your eyes';
    calibrationHint.innerText = calibrationHintText;
    resetLightTip();
    calibrationLoader.style.width = '0%';
    roundTip.textContent = roundTipFor(currentMode);
    countdownEl.textContent = '3';

    menuScreen.classList.add('hidden');
    menuScreen.classList.remove('active');
    precisionOptions.classList.add('hidden');
    surpriseOptions.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    gameOverScreen.classList.remove('active');

    calibrationScreen.classList.remove('hidden');
    calibrationScreen.classList.add('active');

    updateCalibrationLoop();
}

function updateCalibrationLoop() {
    if (gameState === 'CALIBRATING') {
        const now = clock();
        const elapsed = now - calibrationStartTime;
        const progress = calibration.progress(now);
        calibrationLoader.style.width = `${progress * 100}%`;
        // No countdown until the eyes are found, so it never sits frozen on 1.
        const count = progress > 0 ? String(Math.max(1, Math.ceil((3000 - elapsed) / 1000))) : '';
        if (countdownEl.textContent !== count) {
            countdownEl.textContent = count;
            if (count) { if (soundEnabled) audioManager.playTick?.(); haptics.fire('tick'); }
        }

        if (blinkTestStart !== null) {
            updateBlinkTest(now);
            return;
        }
        if (elapsed >= 3000 && calibration.ready(now)) {
            if (wantsBlinkTest() && measureBaseline()) startBlinkTest(now);
            else finishCalibration();
        } else {
            // The clock that matters starts at the first eye-tracking frame: on a slow
            // connection the first one can take a while, and that is not the player's fault.
            if (calibrationFirstFrame === null && calibrationLastFrame !== null) calibrationFirstFrame = calibrationLastFrame;
            const loading = calibrationFirstFrame === null;
            const timedOut = loading
                ? elapsed >= (eyeTrackingReady ? 15000 : 60000)
                : elapsed >= 15000 && now - calibrationFirstFrame >= 10000;
            if (timedOut) {
                const stalled = calibrationLastFrame === null || now - calibrationLastFrame >= 2000;
                if (party) {
                    returnToParty();
                    partyMessage.textContent = `Couldn't get a clear view of ${party.current()}'s eyes. Face a light, hold the phone at eye level, and try again.`;
                    return;
                }
                showMenu();
                showCameraProblem(stalled
                    ? 'Eye tracking could not start. Tap Restart camera and try again in a well-lit room.'
                    : 'Could not get a clear view of your eyes. Face a light, hold the phone at eye level, and tap Try again. You do not need to force your eyes wide open.',
                    { restart: stalled });
                return;
            }
            let message = 'Finding your eyes';
            if (calibrationLastFrame !== null && now - calibrationLastFrame < 1000) {
                message = calibrationLastEye === null ? 'Face not found. Try more light'
                    : calibrationLastEye >= .14 && calibrationLastEye <= .6 && progress > 0
                        ? 'Eyes found. Hold steady' : 'Look forward, eyes open normally';
            } else if (loading && elapsed >= 2000) message = eyeTrackingReady ? 'Loading eye tracking…' : `Downloading eye tracker (one time) ${Math.round(elapsed / 1000)}s`;
            else if (elapsed >= 4000) message = 'Waiting for eye tracking';
            if (calibrationStatus.innerText !== message) calibrationStatus.innerText = message;
            const hint = loading && elapsed >= 6000 ? 'Slow connection? This only happens the first time. Hang on a moment.' : calibrationHintText;
            if (calibrationHint.innerText !== hint) calibrationHint.innerText = hint;
            updateLightTip(now);
            const seen = calibrationLastFrame !== null && now - calibrationLastFrame < 1000 && calibrationLastEye !== null;
            setEyeLight(seen ? 'open' : 'off', seen ? '👁️ Eyes found' : '👁️ Looking for your eyes');
            // Keep valid samples across the three-second warm-up. Slower cameras
            // must be able to reach the required sample count without restarting.
            calibrationFrameId = requestAnimationFrame(updateCalibrationLoop);
        }
    }
}

// Too-dark tip: twice a second, average the brightness of a tiny copy of the camera
// picture. Dim rooms are the usual reason eyes are not found (Thanksgiving dinner light).
const LIGHT_DARK_LUMA = 45;   // 0 to 255; a lit face is usually well above 80
const LIGHT_CHECK_MS = 500;
const lightTip = document.getElementById('calibration-light-tip');
const lightCanvas = document.createElement('canvas');
lightCanvas.width = 32; lightCanvas.height = 24;
const lightCtx = lightCanvas.getContext('2d', { willReadFrequently: true });
let lightCheckedAt = -Infinity;
let darkChecks = 0;
function resetLightTip() {
    lightCheckedAt = -Infinity;
    darkChecks = 0;
    lightTip?.classList.add('hidden');
}
// A tiny copy of the camera picture, for the brightness and frozen-camera checks only.
function smallPicture() {
    if (!lightCtx || !videoElement.videoWidth) return null;
    try {
        lightCtx.globalCompositeOperation = 'copy'; // replace the last picture, never blend with it
        lightCtx.drawImage(videoElement, 0, 0, lightCanvas.width, lightCanvas.height);
        return lightCtx.getImageData(0, 0, lightCanvas.width, lightCanvas.height).data || null;
    } catch { return null; }
}
function videoLuma() {
    try {
        const data = smallPicture();
        if (!data) return null;
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        return sum / (data.length / 4);
    } catch { return null; }
}
function updateLightTip(now) {
    if (!lightTip || now - lightCheckedAt < LIGHT_CHECK_MS) return;
    lightCheckedAt = now;
    const luma = videoLuma();
    if (luma === null) return;
    // Two dark checks in a row to show it, one bright check to hide it.
    darkChecks = luma < LIGHT_DARK_LUMA ? darkChecks + 1 : 0;
    lightTip.classList.toggle('hidden', darkChecks < 2);
}

// One seen blink sets the player's own blink line, kept on this phone.
function learnBlinkLine(low) {
    const line = blinkLineFor(baselineEAR, low);
    learnedLine = line / baselineEAR;
    try { store.setItem(LINE_KEY, learnedLine.toFixed(3)); } catch { /* storage unavailable */ }
    setBlinkThreshold(Math.min(line, 0.35));
}
function startBlinkTest(now) {
    blinkTestStart = now;
    blinkTest.reset();
    countdownEl.textContent = '';
    calibrationLoader.style.width = '100%';
    calibrationStatus.innerText = 'Now blink once';
    calibrationHint.innerText = 'Just a normal blink, so the game learns your eyes.';
    setEyeLight('open', '👁️ Watching for your blink');
    calibrationFrameId = requestAnimationFrame(updateCalibrationLoop);
}
function updateBlinkTest(now) {
    const eye = calibrationLastEye;
    const fresh = calibrationLastFrame !== null && now - calibrationLastFrame < 1000;
    if (blinkTestDoneAt === null) {
        if (fresh && eye !== null && eye < getBlinkThreshold()) eyeLightClosedAt = now;
        if (fresh && eye !== null && blinkTest.observe(eye, baselineEAR)) {
            learnBlinkLine(blinkTest.low);
            blinkTestDoneAt = now;
            calibrationStatus.innerText = 'Got it ✓';
            calibrationHint.innerText = 'Your blinks come through clearly.';
            setEyeLight('seen', '✅ Blink seen');
            if (soundEnabled) audioManager.playTick?.();
            haptics.fire('pop');
        } else if (now - blinkTestStart >= BLINK_TEST_MS) {
            // No clear blink seen: start anyway with the usual line, and ask again next round.
            blinkTestStart = null;
            finishCalibration();
            return;
        } else {
            const closed = now - eyeLightClosedAt < 300;
            setEyeLight(closed ? 'closed' : 'open', closed ? '😌 Eyes closed' : '👁️ Watching for your blink');
        }
    } else if (now - blinkTestDoneAt >= 700) {
        finishCalibration();
        blinkTestStart = null;
        return;
    }
    calibrationFrameId = requestAnimationFrame(updateCalibrationLoop);
}

function measureBaseline() {
    const calibrationData = calibration.values();
    if (calibrationData.length > 0) {
        // Sort and trim the top/bottom 10% to remove noise/outliers
        calibrationData.sort((a, b) => a - b);
        const trimCount = Math.floor(calibrationData.length * 0.1);
        const validData = calibrationData.slice(trimCount, calibrationData.length - trimCount);
        
        const sum = validData.length > 0 ? validData.reduce((a, b) => a + b, 0) : calibrationData.reduce((a, b) => a + b, 0);
        const avg = sum / (validData.length > 0 ? validData.length : calibrationData.length);
        
        baselineEAR = avg;
        setFaceBaseline(faceBaseline.value());
        // A fixed 0.18 floor could exceed a person's open-eye baseline and
        // immediately end a round. Keep the threshold relative to their eyes.
        setBlinkThreshold(Math.min(avg * (learnedLine ?? DEFAULT_LINE), 0.35));
        return true;
    }
    return false;
}
// Only a player's first solo round asks for the test; party turns and challenges skip it.
function wantsBlinkTest() {
    return learnedLine === null && !party && !activeChallenge && !twoPlayers(currentMode);
}

function finishCalibration() {
    if (blinkTestStart === null) measureBaseline();

    calibrationScreen.classList.add('hidden');
    calibrationScreen.classList.remove('active');
    // Flash and Blink Beat use green to mean "blink now", so no green GO there.
    // Blink Rush opens with its first game's name in the same spot.
    if (!['FLASH', 'BEAT', 'RUSH', 'SHARPEYE', 'SAFE'].includes(currentMode)) showGo();

    // Start Audio Drone
    startGameAudio();

    if (currentMode === 'DAILY') container.classList.add(dailyTwist().cls);
    resetGlance();

    // Reset blink detection state before starting game
    resetBlinkState();
    tracking.reset(clock());

    if (currentMode === 'BALLOON') {
        startBalloonRound();
    } else if (currentMode === 'RUSH') {
        startRushRound();
    } else if (POINT_GAMES[currentMode]) {
        startArcade();
    } else if (currentMode === 'FLASH' || currentMode === 'BEAT') {
        startQuickRound(currentMode);
    } else if (currentMode === 'ENDURANCE') {
        startEnduranceMode();
    } else {
        gameState = 'PLAYING';
        startTime = Date.now(); // Ensure this is set right before the loop starts
        if (currentMode === 'SURPRISE') surpriseRound = createSurpriseRound();
        if (currentMode === 'MIDNIGHT') startMidnight();

        gameHud.classList.remove('hidden');
        gameHud.classList.add('active');

        // Ensure World Record is visible if in Classic Mode
        if (currentMode === 'CLASSIC') {
            worldRecordDisplay.classList.toggle('hidden', wrValue.innerText === 'None yet');
        }

        updateGameLoop();
    }
}

const enduranceLeft = document.getElementById('endurance-left');
function startEnduranceMode() {
    gameState = 'ENDURANCE';
    startTime = Date.now();

    enduranceScreen.classList.remove('hidden');
    enduranceScreen.classList.add('active');


    uploadProgress.style.width = '0%';

    updateEnduranceLoop();
}

function updateEnduranceLoop() {
    if (gameState === 'ENDURANCE') {
        if (glanceAwayOver(clock())) {
            endGame('DISQUALIFIED');
            return;
        }
        if (awaySince !== null) { animationFrameId = requestAnimationFrame(updateEnduranceLoop); return; }
        const elapsed = (Date.now() - startTime) / 1000;
        const duration = 30; // 30 seconds
        const progress = Math.min((elapsed / duration) * 100, 100);

        uploadProgress.style.width = `${progress}%`;
        if (enduranceLeft) enduranceLeft.textContent = String(Math.max(0, Math.ceil(duration - elapsed)));

        updateEyeMeter();

        if (elapsed >= duration) {
            endGame('WIN_ENDURANCE');
        } else {
            animationFrameId = requestAnimationFrame(updateEnduranceLoop);
        }
    }
}

function showMenu() {
    closeShareSheet();
    renderDailyCard();
    renderMidnightCard();
    dailyBox?.classList.add('hidden');
    resetGlance();
    social.reset();
    activeChallenge = null;
    lastResult = null;
    document.getElementById('challenge-status').textContent = '';
    document.getElementById('challenge-input').value = '';
    demoRound?.cancel();
    demoRound = null;
    cancelAnimationFrame(demoFrameId);
    demoScreen.classList.add('hidden');
    surpriseRound = null;
    surpriseOverlay.classList.add('hidden');
    stopGameAudio();
    wakeLock.off();
    clearSelfie();
    clearClip();
    clip.clear?.(); // the frame pool is about 30 MB: give it back on the menu
    endParty();
    hideJoke();
    versusMatch = null;
    partyScreen.classList.add('hidden');
    partyScreen.classList.remove('active');
    partyOptions.classList.add('hidden');
    olympicsOptions.classList.add('hidden');
    scoreboardOptions?.classList.add('hidden');
    dareBox.classList.add('hidden');
    partyNextBtn.classList.add('hidden');
    gameOverScreen.classList.remove('versus-result', 'party-turn');
    restartBtn.innerText = 'Play again';
    gameOverCameraStop.cancel();
    gameState = 'MENU';
    cancelAnimationFrame(animationFrameId);
    cancelAnimationFrame(calibrationFrameId);
    stopCameraAndDetection({ keepWarm: true });
    skinPickScreen.classList.add('hidden');
    skinPickScreen.classList.remove('active');
    // The camera has stopped: clear its last frame so the menu sits on a clean background.
    try { canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height); } catch { /* display only */ }
    calibrationScreen.classList.add('hidden');
    calibrationScreen.classList.remove('active');
    enduranceScreen.classList.add('hidden');
    enduranceScreen.classList.remove('active');
    precisionOptions.classList.add('hidden');
    surpriseOptions.classList.add('hidden');
    document.querySelector('.mode-selection').classList.remove('hidden');
    faceLoss.reset();
    resetBlinkState();

    // Hide face status
    faceStatus.classList.add('hidden');

    gameHud.classList.add('hidden');
    gameHud.classList.remove('active');

    gameOverScreen.classList.add('hidden');
    gameOverScreen.classList.remove('active');

    menuScreen.classList.remove('hidden');
    menuScreen.classList.add('active');


    // Reset Chaos
    container.className = 'container';

    hideLoading();
    updateHomeFab();
    reloadForUpdate();
}

// Leaving the page (a call, another app, a locked screen) always lets go of the camera. It
// must not throw away what you did: a solo score so far goes to the results screen, and
// results, photo and clip are still there when you come back from posting them.
const AWAY_ENGINE_MS = 30000;
let hiddenAt = null;
let interrupted = null; // what cut this round short: 'left' (the player left the page) or 'camera'
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        // Phones can take the tracker's graphics memory while the page is away: start fresh
        // after a long absence instead of discovering it in the middle of a round.
        const away = hiddenAt === null ? 0 : performance.now() - hiddenAt;
        hiddenAt = null;
        if (away >= AWAY_ENGINE_MS && !videoElement.srcObject) tracker.drop();
        if (clipMaking && !clipEncoding && clip.ready) makeClip();
        return;
    }
    hiddenAt = performance.now();
    stopGameAudio();
    wakeLock.off();
    flushPhoto();
    pauseClip();
    const starting = loadingMsg.style.display === 'block';
    if (gameState === 'GAME_OVER' && !starting) {
        gameOverCameraStop.cancel();
        stopCameraAndDetection();
    } else if (party) {
        // Mid-party, the turn starts over but the party and its scores are kept.
        if (videoElement.srcObject || gameState !== 'PARTY' || starting) returnToParty();
    } else if (keepsScoreWhenCut()) {
        endCutShort('left');
    } else if (videoElement.srcObject || gameState !== 'MENU' || starting) showMenu();
    releaseWarmCamera();
});
// The camera went away by itself (unplugged, or taken by the phone). Same promise as leaving the
// page: a solo score so far goes to the results screen, and a party keeps its scores.
function cameraCutOut() {
    const starting = loadingMsg.style.display === 'block';
    if (gameState === 'GAME_OVER' && !starting) {
        gameOverCameraStop.cancel();
        stopCameraAndDetection();
    } else if (party) {
        const who = partyTurn && party.current() ? `${party.current()}'s turn` : 'this round';
        returnToParty();
        partyMessage.textContent = `The camera cut out, so ${who} starts over. The scores so far are safe.`;
    } else if (keepsScoreWhenCut()) {
        endCutShort('camera');
    } else {
        showMenu();
        showCameraProblem('Camera disconnected. Check your camera and try again.');
    }
}
function endCutShort(why) {
    interrupted = why;
    if (gameState === 'BALLOON') endBalloon(true);
    else if (gameState === 'BEAT') endQuick(true);
    else if (gameState === 'RUSH') endRush(true);
    else if (gameState === 'ARCADE') endArcade(true);
    else endGame('DISQUALIFIED');
    interrupted = null;
    gameOverCameraStop.cancel();
    stopCameraAndDetection();
}
function keepsScoreWhenCut() {
    if (gameState === 'ARCADE') return arcade.round?.score > 0;
    if (['BALLOON', 'BEAT', 'RUSH'].includes(gameState)) return ((gameState === 'BALLOON' ? balloonRound : gameState === 'RUSH' ? rushRound : quickRound)?.score || 0) > 0;
    return ['PLAYING', 'ENDURANCE'].includes(gameState) && TIMED_MODES.includes(currentMode) && Date.now() - startTime >= 1000;
}

function onResults(results, session) {
    // A retired instance cannot borrow the current send's identity, even after its send settles.
    if (session !== resultSession || session !== cameraSession || !videoElement.srcObject) return;
    const now = clock();
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);

    const landmarks = faceLock.pick(results.multiFaceLandmarks, now);
    // Display canvas only; detection reads the video element, never these drawings.
    try { drawSkinOverlay(canvasCtx, currentSkin, results.multiFaceLandmarks, canvasElement.width, canvasElement.height, now); }
    catch (err) { console.warn('Skin overlay skipped:', err); }
    lastFrameAt = now;
    try { captureClipFrame(now); } catch (err) { console.warn('Clip frame skipped:', err); }
    if (gameState === 'VERSUS_CALIBRATING' || gameState === 'VERSUS') {
        handleVersusFrame(results.multiFaceLandmarks || [], now);
        canvasCtx.restore();
        return;
    }
    const eye = landmarks ? checkBlink(landmarks, now, videoElement.videoWidth, videoElement.videoHeight) : null;
    if (debugTrace) { debugTrace.push(now, gameState, eye, getBlinkLine()); updateDebugButton(); }
    if (gameState === 'BALLOON') {
        handleBalloonEye(eye, now);
        canvasCtx.restore();
        return;
    }
    if (gameState === 'ARCADE') {
        if (currentMode === 'DUO') handleArcadeFaces(results.multiFaceLandmarks || [], now);
        else handleArcadeEye(eye, landmarks, now);
        canvasCtx.restore();
        return;
    }
    if (gameState === 'RUSH') {
        handleRushEye(eye, now);
        canvasCtx.restore();
        return;
    }
    // The New Year is here: blink all you like while the fireworks play.
    if (gameState === 'PLAYING' && currentMode === 'MIDNIGHT' && newYearAt !== null) {
        tracking.reset(now);
        canvasCtx.restore();
        return;
    }
    if (gameState === 'FLASH' || gameState === 'BEAT') {
        handleQuickEye(eye, now);
        canvasCtx.restore();
        return;
    }
    if (gameState === 'SKIN_PICK') {
        observeReadyEye(eye, now);
        canvasCtx.restore();
        return;
    }
    if (gameState === 'CALIBRATING') {
        calibrationLastFrame = now;
        calibrationLastEye = eye && Number.isFinite(eye.minEar) && eye.minEar > 0 ? eye.minEar : null;
        calibration.observe(calibrationLastEye ?? NaN, now);
        // The calm mouth, from the same open-eyed frames, for telling laughs from blinks.
        if (calibrationLastEye !== null && calibrationLastEye >= 0.14 && calibrationLastEye <= 0.6) faceBaseline.observe(eye);
    }
    if (eye && Number.isFinite(eye.minEar) && eye.minEar > 0 && eye.minEar <= 1) {
        if ((gameState === 'PLAYING' || gameState === 'ENDURANCE') && awaySince !== null) tracking.reset(now);
        if ((gameState === 'PLAYING' || gameState === 'ENDURANCE') && !tracking.observe(now)) {
            endGame('DISQUALIFIED');
            canvasCtx.restore();
            return;
        }
        faceLoss.observe(true, now);

        // Update face tracking status
        if (gameState === 'PLAYING' || gameState === 'ENDURANCE') {
            faceStatus.classList.remove('hidden', 'not-detected');
            const line = currentMode === 'MIDNIGHT' ? "Don't blink!" : gameState === 'PLAYING' && currentMode === 'PRECISION' && (Date.now() - startTime) / 1000 >= PRECISION_CLOCK_SHOWN_S ? 'Clock hidden. Count it in your head' : party && partyTurn ? `${party.current()}'s turn. Don't blink!` : '';
            faceStatus.classList.toggle('quiet', !line); // the face is on screen: no need to say it is seen
            if (line) faceStatusText.innerText = line;
        }

        // Visual Debug: Show if face is detected
        gameHud.classList.toggle('no-face', false);

        const { blinking, ear, minEar } = eye;
        currentEAR = ear;
        minEARValue = minEar;

        if (gameState === 'PLAYING' || gameState === 'ENDURANCE') {
            if (blinking) {
                endGame();
            }
        }
    } else {
        // No face detected
        resetBlinkState();
        if (gameState === 'PLAYING' || gameState === 'ENDURANCE') { // Changed condition
            faceStatus.classList.remove('hidden');
            faceStatus.classList.add('not-detected');
            faceStatusText.innerText = 'Face not detected – move closer & improve lighting';
        }

        // Visual Debug: Dim label when no face
        gameHud.classList.toggle('no-face', true);

        // Timed rounds: the frame loop's "come back" countdown decides (glanceAwayOver).
    }
    canvasCtx.restore();
}

// Which screen effect a long stare has reached. Classes change only when the stage does:
// touching them every frame made the phone restyle the whole page 60 times a second.
//   0-10 s calm, 10-20 s shake, 20-30 s calm, 30-50 s inverted, 50-60 s calm,
//   then 20 s of everything and 10 s of calm, over and over.
const STAGE_CLASSES = { shake: ['classic-stage-shake'], invert: ['classic-stage-invert'],
    void: ['classic-stage-invert', 'classic-stage-shake', 'classic-stage-void-plus'] };
function classicStage(seconds) {
    if (seconds < 60) return seconds >= 10 && seconds < 20 ? 'shake' : seconds >= 30 && seconds < 50 ? 'invert' : 'calm';
    return (seconds - 60) % 30 < 20 ? 'void' : 'calm';
}
let shownStage = 'calm';
function updateClassicVisualStage(elapsedSeconds) {
    const stage = classicStage(elapsedSeconds);
    if (stage === shownStage) return;
    shownStage = stage;
    container.classList.remove('classic-stage-shake', 'classic-stage-invert', 'classic-stage-void-plus');
    if (stage !== 'calm') container.classList.add(...STAGE_CLASSES[stage]);
}

// The eyes-open bar, green to yellow to red, with a soft red pulse close to the line.
let shownMeter = '';
function updateEyeMeter() {
    const meterFill = document.getElementById('eye-meter-fill');
    if (!meterFill) return;
    const line = getBlinkLine();
    const openness = Math.max(0, Math.min(100, ((minEARValue - line) / (baselineEAR - line)) * 100));
    meterFill.style.width = `${Math.round(openness)}%`;
    const level = openness > 55 ? 'high' : openness > 25 ? 'mid' : 'low';
    if (level === shownMeter) return;
    shownMeter = level;
    meterFill.dataset.level = level;
    container.classList.toggle('tension-active', level === 'low');
}

function updateGameLoop() {
    if (gameState === 'PLAYING') {
        const celebrating = currentMode === 'MIDNIGHT' && newYearAt !== null;
        if (!celebrating && glanceAwayOver(clock())) {
            endGame('DISQUALIFIED');
            return;
        }
        if (awaySince !== null) { animationFrameId = requestAnimationFrame(updateGameLoop); return; }
        const elapsed = (Date.now() - startTime) / 1000;
        if (currentMode === 'SURPRISE') {
            const surprise = surpriseRound.observe(elapsed * 1000);
            surpriseOverlay.classList[surprise.active ? 'remove' : 'add']('hidden');
            if (surprise.triggered && soundEnabled) audioManager.playSurprise();
            if (surprise.complete) {
                endGame('WIN_SURPRISE');
                return;
            }
        }
        // Precision: the clock shows for the first seconds, then you count in your head.
        if (currentMode === 'MIDNIGHT') {
            if (updateMidnight(elapsed)) return;
            if (newYearAt !== null) { animationFrameId = requestAnimationFrame(updateGameLoop); return; }
        } else if (currentMode === 'PUMP') {
            const shown = formatDollars(pumpDollars(elapsed));
            if (scoreDisplay.innerText !== shown) scoreDisplay.innerText = shown;
        } else if (currentMode === 'PRECISION' && elapsed >= PRECISION_CLOCK_SHOWN_S) {
            if (scoreDisplay.innerText !== '?.??s') scoreDisplay.innerText = '?.??s';
            if (faceStatusText.innerText !== 'Clock hidden. Count it in your head') faceStatusText.innerText = 'Clock hidden. Count it in your head';
        } else scoreDisplay.innerText = `${elapsed.toFixed(2)}s`;
        if (currentMode === 'DISTRACT') updateJokes(elapsed);

        updateEyeMeter();

        let beatInterval = Math.max(0.3, 1.0 - (elapsed * 0.02));
        if (currentMode === 'DAILY') beatInterval *= 0.7; // Faster heartbeat
        
        const now = Date.now() / 1000;
        if (!window.lastBeat || now - window.lastBeat > beatInterval) {
            if (soundEnabled) audioManager.playHeartbeat();
            
            // A heartbeat you can feel (a light tap each beat; none in Surprise).
            if (currentMode !== 'SURPRISE') haptics.fire('tick');
            
            window.lastBeat = now;
        }

        // Visual Stages (Classic Mode only)
        if (currentMode === 'CLASSIC') {
            updateClassicVisualStage(elapsed);
        } else if (!['DAILY', 'SURPRISE', 'DISTRACT', 'PUMP', 'MIDNIGHT'].includes(currentMode)) {
            if (elapsed > 10) container.classList.add('chaos-shake');
            if (elapsed > 20) container.classList.add('chaos-glitch');
            if (elapsed > 30) container.classList.add('chaos-invert');
        }

        animationFrameId = requestAnimationFrame(updateGameLoop);
    }
}

// Results that get the fanfare and confetti (plus any new personal best).
// How the round went. The results page takes its colours, and Buddy his face, from this.
function setTone(tone) { gameOverScreen.dataset.tone = tone; }
const WIN_TITLES = ['Perfect!', 'Exactly $10.00!', 'So close!', 'Theme unlocked', 'You made it', 'Balloon champion!', 'Rock star eyes!', 'Rush champion!', ...POINT_MODES.map(mode => POINT_GAMES[mode].titles[0][1])];
function leftText() {
    return interrupted === 'camera' ? 'The camera cut out, so the round stopped here'
        : interrupted ? 'You left the game, so the round stopped here' : 'Your face left the frame';
}
function endGame(reason = 'BLINK') {
    menuBtn.innerText = party ? 'Back to party' : 'Home';
    surpriseRound = null;
    surpriseOverlay.classList.add('hidden');
    hideJoke();
    gameOverScreen.classList.remove('versus-result', 'party-turn');
    dareBox.classList.add('hidden');
    partyNextBtn.classList.add('hidden');
    restartBtn.innerText = 'Play again';
    if (reason === 'MENU_EXIT') {
        showMenu();
        return;
    }
    clearSelfie();
    gameState = 'GAME_OVER';
    setTone('oops'); // each result below sets its own colour
    resetGlance();
    faceLoss.reset();
    resetBlinkState();
    cancelAnimationFrame(animationFrameId);

    // Don't stop camera immediately - let user retry quickly
    // Camera will auto-stop after 5 seconds of inactivity on Game Over screen
    gameOverCameraStop.schedule();

    // Hide face status
    faceStatus.classList.add('hidden');

    try {
        // Stop/Effect Audio
        stopGameAudio();
        // Win fanfare or losing buzzer is decided once the result is known (below).

        // Reset Chaos and Tension
        container.className = 'container';
        container.classList.remove('tension-active');


        const elapsed = (Date.now() - startTime) / 1000;
        let finalScoreText = '';
        let scoreToSave = 0;
        let noResult = false;

        // Reset Sub-details
        finalScoreSub.classList.add('hidden');
        gameOverWorldRecord.classList.add('hidden');

        if (reason === 'QUICK_OVER' && quickEnd) {
            scoreToSave = quickEnd.score;
            setTone('win');
            finalScoreSub.classList.remove('hidden');
            if (quickEnd.mode === 'FLASH' && quickEnd.score >= FLASH_TIMEOUT_MS) {
                // Every try timed out: there is no reaction time to save as a best.
                noResult = true;
                finalScoreText = '--';
                finalScoreLabel.innerText = 'No blink in time';
                gameOverTitle.innerText = 'Too slow';
                setTone('oops');
                finalScoreSub.innerText = quickEnd.faceLost ? leftText() : 'Blink as soon as the screen turns green';
            } else if (quickEnd.mode === 'FLASH') {
                finalScoreText = formatScore('FLASH', quickEnd.score);
                finalScoreLabel.innerText = 'Fastest blink';
                // Times include the camera's own delay (about a tenth of a second).
                gameOverTitle.innerText = quickEnd.score < 380 ? 'Lightning eyes!' : quickEnd.score < 520 ? 'Quick!' : 'Nice try';
                finalScoreSub.innerText = quickEnd.faceLost ? leftText() : `Your tries: ${quickEnd.times.map(ms => `${ms} ms`).join(' · ')}`;
            } else {
                finalScoreText = String(quickEnd.score);
                finalScoreLabel.innerText = quickEnd.score === 1 ? 'Note hit' : 'Notes hit';
                gameOverTitle.innerText = quickEnd.score >= 40 ? 'Rock star eyes!' : quickEnd.score >= 15 ? 'Nice beat!' : 'Good try!';
                finalScoreSub.innerText = quickEnd.faceLost ? leftText() : `Best streak: ${quickEnd.bestCombo} · Perfect: ${quickEnd.perfect}`;
            }
        } else if (reason === 'RUSH_OVER' && rushEnd) {
            scoreToSave = rushEnd.score;
            finalScoreText = String(rushEnd.score);
            finalScoreLabel.innerText = rushEnd.score === 1 ? 'Tiny game won' : 'Tiny games won';
            gameOverTitle.innerText = rushEnd.score >= 15 ? 'Rush champion!' : rushEnd.score >= 6 ? 'Nice rush!' : 'Good try!';
            setTone('win');
            finalScoreSub.innerText = `${rushEnd.timeUp ? "Time's up!\n" : rushEnd.faceLost ? `${leftText()}\n` : ''}${rushEnd.trail}`;
            finalScoreSub.classList.remove('hidden');
        } else if (reason === 'ARCADE_OVER' && arcadeEnd) {
            scoreToSave = arcadeEnd.score;
            finalScoreText = String(arcadeEnd.score);
            finalScoreLabel.innerText = arcadeEnd.mode === 'SAFE' ? (arcadeEnd.score ? 'You cracked safe' : 'Safes cracked') : arcadeEnd.score === 1 ? 'Point' : 'Points';
            gameOverTitle.innerText = pointTitle(arcadeEnd.mode, arcadeEnd.score);
            setTone('win');
            finalScoreSub.innerText = `${arcadeEnd.faceLost ? `${leftText()}\n` : ''}${arcadeEnd.line}`;
            if (arcadeEnd.mode === 'SAFE') restartBtn.innerText = arcadeEnd.all ? 'Go for more stars' : `Try safe ${arcadeEnd.next}${arcadeEnd.failed ? ' again' : ''}`;
            finalScoreSub.classList.remove('hidden');
        } else if (reason === 'WIN_MIDNIGHT') {
            scoreToSave = 10;
            finalScoreText = String(midnightYear());
            finalScoreLabel.innerText = 'Eyes open, straight into';
            gameOverTitle.innerText = 'Happy New Year!';
            setTone('win');
        } else if (reason === 'BALLOON_OVER' && balloonEnd) {
            scoreToSave = balloonEnd.score;
            finalScoreText = String(balloonEnd.score);
            finalScoreLabel.innerText = balloonEnd.score === 1 ? 'Balloon popped' : 'Balloons popped';
            gameOverTitle.innerText = balloonEnd.score >= 15 ? 'Balloon champion!' : balloonEnd.score >= 5 ? 'Nice popping!' : 'Good try!';
            setTone('win');
            finalScoreSub.innerText = balloonEnd.timeUp ? "Time's up!" : balloonEnd.faceLost ? leftText() : 'Out of lives';
            finalScoreSub.classList.remove('hidden');
        } else if (reason === 'WIN_SURPRISE') {
            scoreToSave = 30;
            finalScoreText = '30.00s';
            finalScoreLabel.innerText = 'Surprise survivor';
            gameOverTitle.innerText = 'You made it';
            setTone('win');
        } else if (reason === 'WIN_ENDURANCE') {
            scoreToSave = 30;
            finalScoreText = "30.00s";
            finalScoreLabel.innerText = "Eyes of steel";
            gameOverTitle.innerText = "Theme unlocked";
            setTone('win');

            // Unlock Theme
            document.body.classList.add('theme-purple');
            try {
                store.setItem('blink_theme_purple', 'true');
            } catch (err) {
                console.warn('Theme preference not saved:', err);
            }
        } else if (reason === 'DISQUALIFIED' && TIMED_MODES.includes(currentMode) && elapsed > 0) {
            // Show how far you got; a run that ended away from the camera isn't saved as a best.
            scoreToSave = 0;
            finalScoreText = `${Math.min(elapsed, ['ENDURANCE', 'SURPRISE'].includes(currentMode) ? 30 : Infinity).toFixed(2)}s`;
            finalScoreLabel.innerText = interrupted === 'camera' ? 'Then the camera cut out' : interrupted ? "Then you left the game" : "Then your face left the camera";
            gameOverTitle.innerText = "Round over";
            setTone('oops');
        } else if (reason === 'DISQUALIFIED') {
            scoreToSave = 0;
            finalScoreText = "Out";
            finalScoreLabel.innerText = "Your face left the camera";
            gameOverTitle.innerText = "Round over";
            setTone('oops');
        } else if (currentMode === 'CLASSIC') {
            scoreToSave = elapsed;
            finalScoreText = `${elapsed.toFixed(2)}s`;
            finalScoreLabel.innerText = "You survived";
            gameOverTitle.innerText = "You blinked!";

            setTone('oops');
            // The automatic best-score line below replaces the old saved-score line.
            gameOverWorldRecord.classList.add('hidden');

        } else if (currentMode === 'PRECISION') {
            const diff = Math.abs(precisionTarget - elapsed);
            scoreToSave = diff;

            // NEW: Show Actual Time as Primary Score
            // The score is how far off you were; the blink time is the detail.
            finalScoreText = `${diff.toFixed(2)}s`;
            finalScoreLabel.innerText = "Off the target by";
            finalScoreSub.classList.remove('hidden');
            finalScoreSub.innerText = `You blinked at ${elapsed.toFixed(2)}s · target ${precisionTarget.toFixed(0)}s`;

            if (diff < 0.1) {
                gameOverTitle.innerText = "Perfect!";
                setTone('win');
            } else {
                gameOverTitle.innerText = elapsed < precisionTarget ? "Too early" : "Too late";
                setTone('oops');
            }
        } else if (currentMode === 'PUMP') {
            const pumped = pumpDollars(elapsed);
            const miss = pumpMiss(elapsed);
            scoreToSave = miss;
            finalScoreText = `${formatDollars(miss)}`;
            finalScoreLabel.innerText = "Off $10.00 by";
            finalScoreSub.classList.remove('hidden');
            finalScoreSub.innerText = `You stopped the pump at ${formatDollars(pumped)}`;
            if (miss === 0) {
                gameOverTitle.innerText = "Exactly $10.00!";
                setTone('win');
            } else if (miss <= 0.1) {
                gameOverTitle.innerText = "So close!";
                setTone('win');
            } else {
                gameOverTitle.innerText = pumped < PUMP_TARGET ? "Stopped short" : "Overfilled";
                setTone('oops');
            }
        } else if (currentMode === 'MIDNIGHT') {
            const left = Math.max(0, countdown.seconds - elapsed);
            scoreToSave = Math.max(0, 10 - left);
            finalScoreText = `${left.toFixed(1)}s`;
            finalScoreLabel.innerText = 'Blinked with this much to go';
            gameOverTitle.innerText = `You missed ${midnightYear()}!`;
            setTone('oops');
        } else if (currentMode === 'ENDURANCE') {
            scoreToSave = elapsed;
            finalScoreText = `${elapsed.toFixed(2)}s`;
            finalScoreLabel.innerText = "Your eyes gave up at";
            gameOverTitle.innerText = "You blinked!";
            setTone('oops');
        } else if (currentMode === 'DAILY' || currentMode === 'SURPRISE' || currentMode === 'DISTRACT') {
            scoreToSave = elapsed;
            finalScoreText = `${elapsed.toFixed(2)}s`;
            finalScoreLabel.innerText = currentMode === 'SURPRISE' ? 'Surprise survival' : currentMode === 'DISTRACT' ? 'Jokes survived for' : 'Daily survival';
            gameOverTitle.innerText = "You blinked!";
            setTone('oops');
        }

        lastScore = reason === 'DISQUALIFIED' || noResult ? null : scoreToSave;
        if (lastScore !== null && ['ENDURANCE', 'SURPRISE'].includes(currentMode)) lastScore = Math.min(30, lastScore);
        lastResult = lastScore === null ? null : { mode: currentMode, score: lastScore, elapsed, target: precisionTarget };
        // What a friend needs to play this same run: its seed, and for balloons when each popped.
        if (lastResult && currentMode === 'BALLOON') {
            lastResult.race = encodeRace(roundSeed, runPops);
            if (dailyRun) lastResult.day = dailyDay;
        } else if (lastResult && RACE_MODES.includes(currentMode)) lastResult.race = encodeRace(roundSeed);
        updateDareButton();
        // The party result is recorded first, before the photo, clip and effects below, so a
        // failure in any of those can never skip it and make a player retake the turn.
        let partyName = null;
        if (party && partyTurn) {
            partyName = party.current();
            // Eyes open until the face left the picture still counts: no zero after a long stare.
            party.record(lastScore ?? (TIMED_MODES.includes(currentMode) ? elapsed : 0));
            savePartySnapshot(store, party);
            partyTurn = false;
            gameOverScreen.classList.add('party-turn');
            partyNextBtn.textContent = party.turnsDone() ? 'See who made the final' : `Next up: ${party.current()}`;
            partyNextBtn.classList.remove('hidden');
        }
        if (dailyRun && currentMode === 'BALLOON' && reason === 'BALLOON_OVER' && balloonEnd) {
            try { showDailyResult(balloonEnd.score); } catch (err) { console.warn('Daily result skipped:', err); }
        }
        // Your best in this mode, saved on this device; Precision's best is the smallest miss.
        const bestScoreEl = document.getElementById('best-score');
        let newBest = false;
        // A run that opened no safe says nothing about your best one.
        if (lastResult && currentMode !== 'MIDNIGHT' && !(currentMode === 'SAFE' && !lastScore)) {
            const bestKeyMode = currentMode === 'PRECISION' ? `PRECISION_${precisionTarget}` : currentMode;
            const { best, isNew, first } = recordBest(bestKeyMode, lastScore);
            newBest = isNew;
            bestScoreEl.innerText = isNew ? 'New best!' : first ? 'First score saved. Can you beat it?'
                : best === lastScore ? 'That ties your best!' : best !== null ? `Your best: ${formatScore(currentMode, best)}` : '';
            bestScoreEl.classList.toggle('new-best', isNew);
            bestScoreEl.classList.toggle('hidden', !bestScoreEl.innerText);
        } else bestScoreEl.classList.add('hidden');
        try { social.render(lastResult, activeChallenge, currentSkin); } catch (err) { console.warn('Share card skipped:', err); }
        finalScoreVal.innerText = finalScoreText;
        // Whole-number scores count up on the results screen.
        if (lastResult && ['BALLOON', 'BEAT', 'RUSH', ...POINT_MODES].includes(currentMode) && Number.isInteger(lastScore)) countUp(finalScoreVal, lastScore);
        // One sound and feeling for the result: a fanfare and confetti for a win or a new best,
        // a buzzer for a loss, the old glitch for a lost face.
        const won = WIN_TITLES.includes(gameOverTitle.innerText) || newBest;
        if (interrupted === 'left' || reason === 'WIN_MIDNIGHT') { /* nobody is looking, or the fanfare already played */ }
        else if (won) { if (soundEnabled) audioManager.playWin(); celebrate(); }
        else if (reason === 'DISQUALIFIED' || noResult) { if (soundEnabled) audioManager.playGlitch(); haptics.fire('warn'); }
        else { if (soundEnabled) audioManager.playBuzzer?.(); haptics.fire('fail'); }

        // Shareable photo: the last camera frame (with the skin's hat) in a themed frame.
        shareLine = inviteLine(lastResult, currentSkin);
        shareUrl = lastResult ? challengeUrl(lastResult, currentSkin) : PUBLIC_PLAY_URL;
        if (dailyRun && currentMode === 'BALLOON' && lastResult) {
            // A daily clip or photo points friends at today's run, not a random balloon round.
            shareLine = `Daily #${dailyNumber(dailyDay)}: I popped ${lastScore}. Same balloons for everyone today.`;
            shareUrl = DAILY_URL;
        } else if (lastResult && currentMode === 'MIDNIGHT') shareUrl = MIDNIGHT_URL;
        try { startClip(reason, elapsed, scoreToSave); } catch (err) { console.warn('Clip skipped:', err); }
        try {
            const frame = freezeFrame();
            const caption = selfieCaption({ reason, mode: currentMode, elapsed, target: precisionTarget, score: scoreToSave });
            photoLater(() => {
                social.drawCard?.();
                const photo = makeSelfie(caption, frame);
                if (partyName) addToReel(photo, partyName); // a party turn's photo joins the reel
            });
        } catch (err) { console.warn('Photo skipped:', err); }
        let namePrefill = '';
        if (partyName) {
            namePrefill = partyName.toUpperCase().slice(0, 10);
        }
        playerNameInput.value = namePrefill;
        playerNameInput.disabled = false;
        saveScoreBtn.disabled = lastScore === null;
        shareBtn.disabled = lastScore === null;
        demoBonusBtn.disabled = lastScore === null;
        selfieBtn.innerText = 'Share photo';
        saveScoreBtn.innerText = "Save";

        Leaderboard.render(currentMode);

    } catch (err) {
        console.error("Error in endGame:", err);
    }

    // Stop video if in endurance mode
    if (currentMode === 'ENDURANCE') {

        enduranceScreen.classList.add('hidden');
        enduranceScreen.classList.remove('active');
    }

    // Always update UI
    gameHud.classList.add('hidden');
    gameHud.classList.remove('active');

    gameOverScreen.classList.remove('hidden');
    gameOverScreen.classList.add('active');
}

// Resize canvas to match video
videoElement.addEventListener('loadedmetadata', () => {
    canvasElement.width = videoElement.videoWidth;
    canvasElement.height = videoElement.videoHeight;
});

// Check for unlocked theme on load; storage may be disabled by the browser.
try {
    if (store.getItem('blink_theme_purple') === 'true') {
        document.body.classList.add('theme-purple');
    }
} catch (err) {
    console.warn('Theme preference unavailable:', err);
}

// Home screen on load: today's daily card, a party to resume after a reload, and a
// playblinkstop.com/#daily link (from a shared daily score) points straight at the daily.
renderDailyCard();
renderMidnightCard();
offerPartyResume();
if (/^#midnight\b/.test(window.location?.hash || '') && midnightLinkOpen()) {
    midnightCard?.classList.remove('hidden');
    midnightCard?.classList.add('daily-linked');
    try { midnightCard?.scrollIntoView?.({ block: 'center' }); } catch { /* display only */ }
}
if (/^#daily\b/.test(window.location?.hash || '')) {
    const dailyBtn = document.querySelector('[data-mode="DAILY_POP"]');
    dailyBtn?.classList.add('daily-linked');
    try { dailyBtn?.scrollIntoView?.({ block: 'center' }); } catch { /* display only */ }
}

// Everything above ran: the page's own "didn't finish loading" note stays away (boot.js).
document.documentElement?.setAttribute?.('data-ready', '1');
document.getElementById('boot-problem')?.classList.add('hidden');
