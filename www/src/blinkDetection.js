// Blink Detection Logic using Eye Aspect Ratio (EAR)
import { createBlinkDetector, createLaughGuard, measureEyeOpenness } from './gameRules.mjs';

// The initial threshold is replaced by each player's open-eye calibration.
let blinkThreshold = 0.22;

// Blink state tracking
const detector = createBlinkDetector(blinkThreshold);
// Tells a laugh or a big smile from a blink (see LAUGH in gameRules.mjs).
const laughGuard = createLaughGuard();

// The player's calm mouth from calibration ({ mouth, smile }), or null to turn the guard off.
export function setFaceBaseline(value) {
    laughGuard.setBaseline(value);
}

// Allow dynamic threshold adjustment
export function setBlinkThreshold(value) {
    blinkThreshold = value;
    detector.setThreshold(value);
    console.log(`Blink threshold set to: ${blinkThreshold}`);
}

// The line the round actually uses right now (it follows the eyes' open level a little).
export function getBlinkLine() {
    return detector.line();
}

export function getBlinkThreshold() {
    return blinkThreshold;
}

// Reset blink detection state
export function resetBlinkState() {
    detector.reset();
    laughGuard.reset();
}

/**
 * Check if the user is blinking: two frames under the line in a row, or one frame well
 * under it (see createBlinkDetector)
 * @param {Array} landmarks - Array of 468 face landmarks
 * @returns {Object} - { blinking: boolean, ear: number }
 */
export function checkBlink(landmarks, now = performance.now(), width = 1, height = 1) {
    const measurement = measureEyeOpenness(landmarks, width, height);
    if (!measurement) {
        detector.reset();
        return { blinking: false, ear: 0, minEar: 0 };
    }

    const { ear: avgEAR, minEar: minEAR, maxEar, left, right, mouth, smile } = measurement;
    const { laughing, fastClose } = laughGuard.observe(measurement, detector.line(), now);

    const isBlinking = detector.observe(minEAR, { maxEar, laughing, fastClose });

    return {
        blinking: isBlinking,
        ear: avgEAR,
        minEar: minEAR,
        maxEar, left, right, mouth, smile, laughing, fastClose
    };
}
