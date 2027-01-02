// Runs inside the page, before the game does. Gives the game a camera that shows a drawn player
// (no real person) and lets the check open and shut the player's eyes, turn the head, take the
// face away, refuse the camera or unplug it. Nothing here changes the game's own code.
(() => {
    const cfg = window.checkConfig;
    const p = window.player = { open: 1, open2: 1, two: false, none: false, yaw: 0, pitch: 0, smile: 0, camera: cfg.camera || 'ok', auto: null, stream: null, sends: 0 };

    // ---------- The camera ----------
    // 'face' is a flat drawing and looks best in pictures. 'head' is a drawn 3D head that the real
    // eye tracker can follow; its pictures are drawn once per pose and then reused.
    const poses = new Map();
    const pose = (yaw, pitch, open, smile, take) => {
        const key = [yaw, pitch, open, smile, take].join('|');
        if (!poses.has(key)) poses.set(key, new ImageData(labHead.render(480, 640, { yaw, pitch, open, smile, noise: 7, seed: 1 + poses.size * 7919 }), 480, 640));
        return poses.get(key);
    };
    p.warm = (aiming = false) => {
        for (let take = 0; take < 3; take++) for (const open of [1, 0.03]) pose(0, 0, open, 0, take);
        for (const open of [1, 0.6, 0.45]) for (let take = 0; take < 3; take++) pose(0, 0, open, 1, take);
        if (aiming) for (let y = -14; y <= 14; y += 2) for (let t = -12; t <= 12; t += 3) for (const open of [1, 0.03]) pose(y, t, open, 0, 0);
        return poses.size;
    };
    const step = (v, by, max) => Math.max(-max, Math.min(max, Math.round(v / by) * by)) + 0;
    let canvas = null, frame = 0;
    function paint() {
        const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, t = performance.now() / 1000;
        frame++;
        if (p.none) {
            ctx.fillStyle = '#4a4660'; ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#6b6488'; ctx.fillRect(40 + (frame % 9), 60, 120, 160); // an empty room is never perfectly still
        } else if (cfg.face === 'head') {
            const yaw = step(p.yaw, 2, 14), pitch = step(p.pitch, 3, 12), centred = yaw === 0 && pitch === 0;
            const open = p.smile ? (p.open > 0.8 ? 1 : p.open > 0.5 ? 0.6 : 0.45) : p.open > 0.5 ? 1 : 0.03;
            ctx.putImageData(pose(yaw, pitch, open, p.smile ? 1 : 0, centred ? frame % 3 : 0), 0, 0);
            ctx.fillStyle = `rgb(${90 + frame % 40},100,120)`; ctx.fillRect(0, 0, 12, 12);
        } else if (p.two) {
            [['sam', -82, p.open, 0], ['leo', 82, p.open2, 240]].forEach(([who, dx, open, x]) => {
                ctx.save(); ctx.beginPath(); ctx.rect(x, 0, 240, 640); ctx.clip();
                labFace.drawFace(ctx, 480, 640, { t, who, open, smile: 0.5, scale: 0.66, dx: dx / 0.66 }); ctx.restore();
            });
        } else labFace.drawFace(ctx, W, H, { t, scale: W === 960 ? 0.62 : 1, who: 'mia', open: p.open, smile: 0.4 + p.smile * 0.6, dx: p.yaw * 2.4, dy: Math.sin(t * 1.4) * 1.2 + p.pitch * 2 });
    }
    const refuse = (name, text) => { throw new DOMException(text, name); };
    async function getUserMedia() {
        p.asked = (p.asked || 0) + 1;
        if (p.camera === 'refused') refuse('NotAllowedError', 'Permission denied');
        if (p.camera === 'none') refuse('NotFoundError', 'Requested device not found');
        if (p.camera === 'busy') refuse('NotReadableError', 'Could not start video source');
        if (p.camera === 'waiting') return new Promise(() => {}); // the permission question is still up
        if (!canvas) {
            canvas = document.createElement('canvas');
            const wide = innerWidth > innerHeight && cfg.face !== 'head';
            canvas.width = wide ? 960 : 480; canvas.height = wide ? 720 : 640;
            paint(); setInterval(paint, 33);
        }
        return (p.stream = canvas.captureStream(30));
    }
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {} });
    if (window.MediaDevices) MediaDevices.prototype.getUserMedia = getUserMedia;
    navigator.mediaDevices.getUserMedia = getUserMedia;
    // Pulling the camera out: a stopped track says nothing by itself, so say it as a browser would.
    p.unplug = () => p.stream.getTracks().forEach(track => { track.stop(); track.dispatchEvent(new Event('ended')); });

    // Nothing the check does may leave the page: sharing only notes what would have been shared.
    try { localStorage.setItem('blink_share', 'on'); } catch { /* blocked */ }
    try { navigator.share = async data => { p.shared = data; }; navigator.canShare = () => true; } catch { /* read only here */ }
    window.confirm = () => true;

    // ---------- Another app comes to the front, then the game again ----------
    p.leave = () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); };
    p.comeBack = () => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); };

    // ---------- A player who is good at the game ----------
    // Reads what the round shows (window.blinkGameState, there only with #debug in the address) and
    // answers with eyes and head, never by touching the score.
    let shutUntil = 0, restUntil = 0, startedAt = null, beats = 0;
    const shut = (ms, rest) => { const now = performance.now(); if (now < restUntil) return; shutUntil = now + ms; restUntil = shutUntil + rest; };
    setInterval(() => {
        if (!p.auto) { startedAt = null; beats = 0; return; }
        const now = performance.now(), s = window.blinkGameState?.(), slow = p.auto.shut || 130;
        if (p.auto.beat) { // Blink Beat: the first note lands 2.6 s in, then one beat every 909 ms
            startedAt ??= now;
            if (now - startedAt >= 2600 + beats * (60000 / 66) - 60) { beats++; shut(slow, 100); }
        } else if (s) {
            if (s.kind === 'BALLOON') { if (s.good) shut(slow, 160); }
            else if (s.kind === 'NINJA') { if (s.signal === 'GO' && s.up === s.fruit) shut(slow, 220); }
            else if (s.kind === 'SHARPEYE') {
                const target = s.targets.slice().sort((a, b) => b.age - a.age)[0], gentle = cfg.face === 'head' ? 3 : 9, most = cfg.face === 'head' ? 0.7 : 1;
                if (target && s.aim && now >= shutUntil) {
                    p.yaw = Math.max(-14, Math.min(14, p.yaw + Math.max(-most, Math.min(most, (s.aim.x - target.x) * gentle))));
                    p.pitch = Math.max(-12, Math.min(12, p.pitch + Math.max(-most, Math.min(most, (target.y - s.aim.y) * gentle))));
                    if (s.on && target.age > 400) shut(slow, 350);
                }
            } else if (s.phase === 'PLAY' && s.kind !== 'STARE' && s.good && s.t > 0.45) shut(Math.max(slow, 180), 120);
        }
        p.open = now < shutUntil ? 0 : 1;
    }, 25);

    // ---------- How smoothly the screen moves ----------
    p.frames = 0;
    const count = () => { p.frames++; requestAnimationFrame(count); };
    requestAnimationFrame(count);
})();
