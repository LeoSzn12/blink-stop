// Scratch only: plays the bundled game inside the simulated iPhone with a drawn player.
(function () {
  const S = window.LAB || { name: 'none' };
  if (S.date) { const Real = Date, gap = new Real(S.date).getTime() - Real.now(); window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + gap); } static now() { return Real.now() + gap; } }; }
  const say = (k, v) => console.log(`LAB ${S.name} ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => document.querySelector(s);
  const shown = s => { const e = $(s); return !!e && !e.classList.contains('hidden') && e.getClientRects().length > 0; };
  const until = async (fn, ms, what) => { const end = performance.now() + ms; while (performance.now() < end) { try { const v = fn(); if (v) return v; } catch {} await sleep(40); } throw new Error('timed out: ' + what); };
  let shots = 0; // the computer answers through a file in the app folder once the picture is taken
  const tell = async (line, ms = 20000) => { const id = ++shots; console.log(`${line} ${id}`); const end = performance.now() + ms; while (performance.now() < end) { try { if (+(await (await fetch('lab/ack.txt?' + performance.now(), { cache: 'no-store' })).text()) >= id) return; } catch {} await sleep(60); } };
  const shot = async (n, hold = 0) => { await tell(`LABSHOT ${S.name}-${n}`); if (hold) await sleep(hold / 5); };
  const taps = []; // run by the app itself, so they count as real taps
  window.__tap = () => { const n = taps.length; for (const f of taps.splice(0)) f(); return n; };
  const click = sel => new Promise(res => { let done = false; const go = () => { if (done) return; done = true; $(sel).click(); res(); }; taps.push(go); setTimeout(() => { if (!done) { go(); } }, 2500); });
  const errors = [];
  addEventListener('error', e => { errors.push(e.message || `${e.target?.tagName} ${e.target?.src || e.target?.href}`); say('ERROR', errors.at(-1)); }, true);
  addEventListener('unhandledrejection', e => { errors.push('promise ' + (e.reason?.message || e.reason)); say('ERROR', errors.at(-1)); });
  addEventListener('securitypolicyviolation', e => say('CSP', e.violatedDirective + ' ' + e.blockedURI));
  window.confirm = () => true;

  const eye = window.labEye = { open: 1, who: S.who || 'mia', two: false, yaw: 0, pitch: 0, smile: .5, dx: 0, dy: S.dy || 0, scale: S.scale || 1 };
  if (S.seed) { localStorage.clear(); for (const [k, v] of Object.entries(S.seed)) localStorage.setItem(k, v === 'YESTERDAY' ? JSON.stringify({ lastDay: new Date(Date.now() - 864e5).toISOString().slice(0, 10), streak: 6, longest: 6, bestDay: null, best: 0, plays: 6 }) : v); }
  window.__poses = new Map(); window.__card = data => { const c = document.createElement('canvas'); c.width = 480; c.height = 640; c.getContext('2d').putImageData(new ImageData(data, 480, 640), 0, 0); return c; };
  if (S.camera !== 'real' && navigator.mediaDevices) {
    let canvas = null;
    const start = () => {
      canvas = document.createElement('canvas'); canvas.width = S.camW || 480; canvas.height = S.camH || 640;
      const ctx = canvas.getContext('2d'), side = document.createElement('canvas'); side.width = canvas.width / 2; side.height = canvas.height; const sctx = side.getContext('2d');
      const poses = window.__poses, ctxHead = S.head && canvas.getContext('2d');
      const step = (v, by, max) => Math.max(-max, Math.min(max, Math.round(v / by) * by)) + 0;
      const pose = (yaw, pitch, open) => { const k = [yaw, pitch, open].join(); if (!poses.has(k)) poses.set(k, __card(labHead.render(480, 640, { yaw, pitch, open, smile: 0, noise: 5, seed: 7 }))); return poses.get(k); };
      if (S.head) { canvas.width = 480; canvas.height = 640; window.__pose = pose; }
      const paint = () => {
        if (S.head) { ctxHead.drawImage(pose(step(eye.yaw, 2, 14), step(eye.pitch, 3, 12), eye.open > .5 ? 1 : .03), Math.sin(performance.now() / 700) * 2, Math.sin(performance.now() / 500) * 1.5); ctxHead.fillStyle = `rgb(${90 + (performance.now() / 33 | 0) % 40},100,120)`; ctxHead.fillRect(0, 0, 12, 12); return; }
        const t = performance.now() / 1000, W = canvas.width, H = canvas.height, o = { t, smile: eye.smile, dx: eye.dx + eye.yaw * 2.4 + Math.sin(t) * 2, dy: eye.dy + Math.sin(t * 1.4) * 1.5 };
        if (eye.two) { labFace.drawFace(ctx, W, H, { ...o, who: eye.who, scale: .6, dx: (S.close ? -76 : -115) / .6, open: eye.open }); labFace.drawFace(sctx, W / 2, H, { ...o, who: eye.other || 'sam', scale: 1.2, dx: S.close ? -74 : 0, open: eye.open2 ?? 1 }); ctx.drawImage(side, W / 2, 0); }
        else labFace.drawFace(ctx, W, H, { ...o, who: eye.who, open: eye.open, scale: eye.scale });
      };
      paint(); setInterval(paint, 33);
    };
    MediaDevices.prototype.getUserMedia = async () => {
      if (S.camera === 'denied') throw new DOMException('Permission denied', 'NotAllowedError');
      if (!canvas) start();
      return canvas.captureStream(30);
    };
  }
  async function blink(ms = 170, seen = null) { eye.open = 0; const t = performance.now(); if (seen) while (!seen() && performance.now() - t < 1500) await sleep(15); else await sleep(ms); eye.open = 1; }
  async function begin(sel, skin) {
    if (/SHARPEYE|NINJA|FLASH|BEAT|DISTRACT|VERSUS/.test(sel) && !shown(sel)) { await click('[data-mode="OLYMPICS"]'); await sleep(900); if (S.shotMore) await shot('more'); }
    await click(sel);
    await until(() => shown('#skin-pick-screen'), 40000, 'look picker');
    if (skin) { await click(`#skin-pick-screen [data-skin="${skin}"]`); await sleep(700); }
    if (S.look && shown(`[data-look="${S.look}"]`)) { await click(`[data-look="${S.look}"]`); await sleep(500); }
    if (S.shotPick) await shot('pick');
    await start();
  }
  // Blink twice to start, the new way in; Play is there too.
  async function start() {
    const ready = $('#ready-prompt');
    if (S.press || !ready || !shown('#ready-prompt')) { await click('#skin-pick-play'); return calibrate(); }
    const t0 = performance.now();
    await until(() => ready.dataset.state === 'ready', 60000, 'eyes found, says: ' + $('#ready-text').innerText);
    say('eyes found, ms', Math.round(performance.now() - t0)); if (S.shotReady) await shot('ready');
    for (let i = 0; i < 8 && !shown('#game-hud') && ready.dataset.state !== 'go'; i++) { // the simulator is slow, so the game's clock waits between the two blinks
      const was = ready.dataset.state; await blink(0, () => ready.dataset.state !== was); if (ready.dataset.state === 'one' && window.__holdAt === null) window.__holdAt = window.__now();
      await sleep(500);
    }
    if (window.__holdAt !== null) { window.__held += window.__now() - window.__holdAt; window.__holdAt = null; }
    await until(() => shown('#game-hud'), 15000, 'round start after two blinks'); say('started by blinking twice', true);
  }
  async function calibrate() {
    const t0 = performance.now();
    const hud = () => shown('#game-hud');
    await until(() => hud() || /blink once/i.test($('#calibration-status').innerText), 45000, 'eyes found: ' + $('#calibration-status').innerText);
    if (!hud()) { if (S.shotCal) await shot('blink-check', 900); await sleep(300); await blink(0, () => /got it/i.test($('#calibration-status').innerText)); await until(hud, 15000, 'round start'); }
    say('eyes found and round started, ms', Math.round(performance.now() - t0));
  }
  let popping = false;
  async function autopop() { // blinks whenever a balloon is well inside the zone
    popping = true; let last = 0;
    while (popping) {
      const r = window.__lab.balloon;
      if (r && !r.over && performance.now() - last > 520 && r.balloons.some(b => !b.poppedAt && !b.escaped && b.y > r.zone.top + .1 && b.y < r.zone.bottom - .03)) { const n = r.score, m = r.misses; await blink(0, () => r.score !== n || r.misses !== m || r.over); last = performance.now();  }
      await sleep(20);
    }
  }
  const over = ms => until(() => shown('#game-over-screen'), ms, 'results');
  const home = async () => { await click($('#menu-btn').offsetParent ? '#menu-btn' : '#home-btn'); await until(() => shown('#menu-screen'), 8000, 'home'); await sleep(700); };

  const runs = {
    async facts() {
      await sleep(1500); await shot('home'); say('files from', [...document.scripts].map(s => s.src.replace(location.origin, '')).filter(s => /src/.test(s)).join(' ')); say('page width', document.documentElement.scrollWidth + ' of ' + innerWidth);
      say('page', { origin: location.origin, secure: isSecureContext, native: !!window.Capacitor?.isNativePlatform?.(), platform: window.Capacitor?.getPlatform?.(), ready: document.documentElement.dataset.ready, font: document.documentElement.style.fontSize || 'default', probe: getComputedStyle(document.body).fontSize, vw: innerWidth, vh: innerHeight, safeTop: getComputedStyle($('#home-btn')).top });
      say('ua', navigator.userAgent);
      say('has', { serviceWorker: 'serviceWorker' in navigator, wakeLock: !!navigator.wakeLock, audioSession: !!navigator.audioSession, recorder: typeof MediaRecorder, mp4: typeof MediaRecorder === 'function' && MediaRecorder.isTypeSupported('video/mp4'), gUM: !!navigator.mediaDevices?.getUserMedia, vibrate: typeof navigator.vibrate });
      say('banner hidden', { app: !shown('#app-banner'), boot: !shown('#boot-problem'), desk: !shown('.desk-panel'), appLinks: [...document.querySelectorAll('a[href*="apps.apple"]')].filter(a => a.getClientRects().length).length });
      try { const l = await new Promise((ok, no) => taps.push(() => navigator.wakeLock.request('screen').then(ok, no))); say('wake lock', 'granted'); await sleep(5000); say('wake lock still held', !l.released); await l.release(); await sleep(2500); say('wake lock', 'released'); } catch (e) { say('wake lock', 'FAILED ' + e.name + ' ' + e.message); }
      try { const n = await import(new URL('vendor/native.js', location.href).href); await n.Haptics.impact({ style: 'LIGHT' }); await n.Haptics.notification({ type: 'SUCCESS' }); say('haptics bridge', 'ok'); say('share plugin', await n.Share.canShare()); } catch (e) { say('haptics bridge', 'FAILED ' + e.message); }
      await until(() => /ready/i.test($('#eye-tracking-status').textContent) || $('#eye-tracking-status').textContent === '', 40000, 'tracker'); await sleep(4500);
      const outside = performance.getEntriesByType('resource').map(r => r.name).filter(u => !u.startsWith(location.origin) && !/^(blob|data):/.test(u));
      say('requests that leave the app', outside); say('files loaded', performance.getEntriesByType('resource').length);
      for (const p of ['privacy.html', 'support.html', 'tos.html', 'how-to-play.html', 'notices.html']) { const r = await fetch(p); say('page ' + p, r.status + ' ' + (await r.text()).length); }
    },
    async denied() {
      await sleep(1500); await click('[data-mode="BALLOON"]'); await until(() => shown('#camera-problem'), 15000, 'camera problem');
      say('message', $('#camera-error').textContent); say('settings button', shown('#camera-settings-btn')); await shot('problem');
      await click('#camera-settings-btn'); console.log('LABLATER ' + S.name + '-after-settings-tap 0'); await sleep(9000);
    },
    async realcam() {
      await sleep(1500);
      try { const d = await navigator.mediaDevices.enumerateDevices(); say('devices', d.map(x => x.kind)); } catch (e) { say('devices', e.name); }
      await click('[data-mode="BALLOON"]'); await sleep(6000); say('state', window.__lab.state); say('problem', shown('#camera-problem') ? $('#camera-error').textContent : 'none'); await shot('camera');
    },
    async balloon() {
      await sleep(1200); await begin(S.daily ? '[data-mode="DAILY_POP"]' : '[data-mode="BALLOON"]', S.skin); autopop();
      const goal = S.goal || 24; let n = 0; const t0 = performance.now(), s0 = window.__lab.sends;
      while (window.__lab.balloon && !window.__lab.balloon.over && window.__lab.balloon.score < goal) {
        const r = window.__lab.balloon;
        if (r.score >= (S.from || 9) && (r.balloons.filter(b => !b.escaped).length >= 2 || Math.random() < .15) && n < (S.burst || 8)) { n++; await shot(`play${n}`); await sleep(500); }
        await sleep(30);
        if (performance.now() - t0 > (S.patience || 150000)) break;
      }
      say('screen kept on in the round', window.__lab.awake); say('score', window.__lab.balloon?.score ?? $('#final-score-val').innerText); say('looks per second', +((window.__lab.sends - s0) / ((performance.now() - t0) / 1000)).toFixed(1));
      if (S.background) { await tell('LABBG x', 40000); await sleep(3000); say('after coming back', { results: shown('#game-over-screen'), score: $('#final-score-val').innerText, sub: $('#final-score-sub').innerText }); await shot('back'); popping = false; return; }
      popping = false; await over(150000); say('result', { score: $('#final-score-val').innerText, sub: $('#final-score-sub').innerText }); await sleep(2500); await shot('results');
      await media();
    },
    async stare() {
      await sleep(1200); await begin('[data-mode="CLASSIC"]', S.skin); const t0 = performance.now();
      await sleep((S.hold || 12) * 500); await shot('play1', 1500); await sleep(Math.max(0, (S.hold || 12) * 1000 - (performance.now() - t0))); await shot('play2', 1200);
      await blink(0, () => shown('#game-over-screen')); await over(8000); say('result', $('#final-score-val').innerText); await sleep(1500); await shot('results'); await media();
    },
    async party() {
      await sleep(1200); await click('[data-mode="PARTY"]'); await sleep(600); $('#party-names').value = (S.names || ['Mia', 'Sam', 'Leo']).join('\n'); await shot('setup'); await click('#party-start-btn');
      const who = ['mia', 'sam', 'leo'];
      for (let i = 0; i < 3; i++) {
        await until(() => shown('#party-go-btn'), 15000, 'turn ' + i); eye.who = who[i]; await sleep(500); if (i === 1) await shot('turn'); await click('#party-go-btn'); await sleep(400);
        if (shown('#skin-pick-screen')) { if (S.skin) await click(`#skin-pick-screen [data-skin="${S.skin}"]`); await sleep(400); await start(); } else await calibrate();
        autopop(); const goal = (S.goals || [3, 5, 2])[i]; await until(() => !window.__lab.balloon || window.__lab.balloon.over || window.__lab.balloon.score >= goal, 150000, 'pops');
        if (i === 1) await shot('play', 1200); popping = false; await over(150000); say('turn ' + i, $('#final-score-val').innerText); await sleep(900); if (i === 1) await shot('turn-over');
        if (S.kill && i === 1) { say('saved party', localStorage.getItem('blink_party')); return; }
        await click('#party-next-btn'); await sleep(700);
      }
      await shot('standings'); say('standings', $('#party-standings').innerText.replace(/\s+/g, ' '));
      eye.who = 'sam'; eye.other = 'mia'; eye.two = true; await click('#party-go-btn'); await sleep(400); if (shown('#skin-pick-screen')) await click('#skin-pick-play');
      await until(() => window.__lab.state === 'VERSUS', 45000, 'final starts, status: ' + $('#calibration-status').innerText); await sleep(3500); await shot('final', 1500); await shot('final2', 1500);
      eye.open2 = 0; await sleep(450); eye.open2 = 1; await sleep(3500); await shot('after-final'); if (shown('#party-next-btn')) { await click('#party-next-btn'); await sleep(1500); } await shot('champion'); say('champion', $('#party-title').innerText + ' ' + $('#party-message').innerText);
    },
    async resume() { await sleep(1800); say('offered', shown('#party-resume')); await shot('offer'); await click('#party-resume-btn'); await sleep(1000); say('standings', $('#party-standings').innerText.replace(/\s+/g, ' ')); await shot('resumed'); },
    async moregames() { await sleep(1200); await begin('[data-mode="OLYMPICS"]', null).catch(() => {}); },
    async beat() { await sleep(1200); await begin(`#olympics-options [data-mode="${S.game || 'BEAT'}"]`, S.skin); for (let i = 1; i <= (S.burst || 5); i++) { await sleep(1500); await shot('play' + i, 900); } },
    async homeshot() { await until(() => $('#eye-tracking-status').textContent === '', 60000, 'tracker').catch(() => {}); await sleep(5500); await shot('home'); },
    async rush() {
      await sleep(1200); await begin('[data-mode="RUSH"]', S.skin); let n = 0, seen = ''; const t0 = performance.now();
      const hold = () => { if (window.__holdAt === null) window.__holdAt = window.__now(); };
      const go = () => { if (window.__holdAt !== null) { window.__held += window.__now() - window.__holdAt; window.__holdAt = null; } };
      const goal = S.goal || 10, max = S.burst || 10; let wins = 0;
      while (window.__lab.rush && !window.__lab.rush.over && performance.now() - t0 < (S.patience || 200000)) {
        const r = window.__lab.rush, key = r.number + r.phase;
        if (r.phase === 'RESULT' && key !== seen && r.score > wins && r.t > 200) { seen = key; wins = r.score; if (n < max) { hold(); await sleep(120); await shot(`${r.kind.toLowerCase()}${r.number}-won`); go(); } continue; }
        if (r.score < goal && r.good && r.t > 420) {
          hold(); const a = r.score, m = r.misses, k = r.blinks;
          if (n < max && r.blinks === 0) { n++; await sleep(120); await shot(`${r.kind.toLowerCase()}${r.number}`); }
          await blink(0, () => { const q = window.__lab.rush; return !q || q.phase !== 'PLAY' || q.score !== a || q.misses !== m || q.blinks !== k; });
          go(); await sleep(320); continue;
        }
        await sleep(15);
      }
      say('won', window.__lab.rush?.score); await over(150000); say('result', $('#game-over-title').innerText + ' / ' + $('#final-score-val').innerText); await sleep(3500); await shot('results');
      say('dare button', $('#dare-friend-btn').innerText); await click('#dare-friend-btn'); await sleep(4000); await shot('dare-sheet');
    },
    async race() {
      await sleep(1200); await begin('[data-mode="BALLOON"]', S.skin); autopop(); await until(() => !window.__lab.balloon || window.__lab.balloon.over || window.__lab.balloon.score >= (S.first || 6), 150000, 'first run'); popping = false; await over(200000); await sleep(1500);
      eye.who = 'sam'; await click('#friend-turn-btn'); await sleep(1200); await shot('banner'); if (shown('#challenge-banner-play')) await click('#challenge-banner-play');
      await until(() => shown('#skin-pick-screen') || shown('#game-hud') || shown('#calibration-screen'), 20000, 'friend start'); if (shown('#skin-pick-screen')) { await sleep(500); await start(); } else await calibrate(); autopop(); for (let i = 1; i <= (S.burst || 6); i++) { await sleep(S.gap || 5000); if (!shown('#game-hud')) break; await shot('play' + i); } popping = false; await over(200000); await sleep(2500); await shot('results'); say('outcome', $('#challenge-outcome').innerText);
    },
    async arcade() { // Sharpeye and Blink Slice
      if (S.head) { // drawn a few at a time, so the eye tracker can start meanwhile
        const t1 = performance.now(); for (let y = -14; y <= 14; y += 2) for (let t = -12; t <= 12; t += 3) for (const o of [1, .03]) { const k = [y + 0, t + 0, o].join(); __poses.set(k, __card(labHead.render(480, 640, { yaw: y, pitch: t, open: o, smile: 0, noise: 5, seed: 7 }))); await sleep(5); }
        say('head drawn, ms', Math.round(performance.now() - t1)); setInterval(() => say('looks so far', window.__lab.sends + ' ' + $('#ready-text').innerText), 15000);
      }
      await sleep(1200); await begin(`#olympics-options [data-mode="${S.game}"]`, S.skin); const t0 = performance.now(); let n = 0, last = 0, lastShot = 0;
      const hold = () => { if (window.__holdAt === null) window.__holdAt = window.__now(); }, go = () => { if (window.__holdAt !== null) { window.__held += window.__now() - window.__holdAt; window.__holdAt = null; } };
      const picture = async name => { if (n >= (S.burst || 8)) return; n++; hold(); await sleep(120); await shot(name + n); go(); };
      while (window.__lab.arcade && shown('#game-hud') && performance.now() - t0 < (S.patience || 200000)) {
        const s = window.__lab.arcade; if (!s) break;
        if (s.score >= (S.goal || 999)) { await sleep(60); continue; }
        if (s.kind === 'NINJA') {
          if (s.boom || s.signal === 'BOMB') { if (performance.now() - last > 2500 && s.up) { last = performance.now(); await picture('bomb'); } await sleep(20); continue; }
          if (s.signal === 'GO' && s.up === s.fruit) { hold(); if (s.up > 1 || s.score < 2) { if (n < (S.burst || 8)) { n++; await sleep(120); await shot('fruit' + n); } } const a = s.score, l = s.lives; await blink(0, () => { const q = window.__lab.arcade; return !q || q.score !== a || q.lives !== l; }); go(); if (s.up > 1 && n < (S.burst || 8)) { await sleep(140); await picture('sliced'); } await sleep(250); }
        } else {
          const target = s.targets.slice().sort((x, y) => y.age - x.age)[0];
          if (target && s.aim) {
            const gain = S.gain || .9; eye.yaw = Math.max(-14, Math.min(14, eye.yaw + Math.max(-gain, Math.min(gain, (s.aim.x - target.x) * 4)))); eye.pitch = Math.max(-12, Math.min(12, eye.pitch + Math.max(-gain, Math.min(gain, (target.y - s.aim.y) * 4))));
            if (s.on && target.age > 400) { const k = s.shots; if (!S.told && performance.now() - lastShot > 4000) await picture('aim'); await blink(0, () => { const q = window.__lab.arcade; return !q || q.shots !== k; }); if (S.told || performance.now() - lastShot > 4000) { lastShot = performance.now(); if (S.told) await sleep(S.wait || 0); await picture('hit'); } await sleep(300); }
          }
        }
        await sleep(25);
      }
      say('screen kept on in the round', window.__lab.awake); await over(150000); await sleep(3500); say('result', $('#game-over-title').innerText + ' / ' + $('#final-score-val').innerText + ' / ' + $('#final-score-sub').innerText.replace(/\n/g, ' ')); await shot('results'); if (S.media) await media();
    },
    async midnight() {
      await sleep(2500); say('on home', shown('#midnight-card')); await shot('home'); await begin('[data-mode="MIDNIGHT"]', 'NEWYEAR'); await sleep(2500); await shot('count1'); await sleep(2500); await shot('count2');
      await until(() => /Happy/.test($('#face-status-text').innerText), 40000, 'new year'); await shot('happy'); await over(20000); say('result', $('#game-over-title').innerText); await sleep(2500); await shot('results');
    },
    async pages() { await sleep(1000); location.href = S.list[0]; await sleep(60000); },
    async seed() { localStorage.setItem('blink_best_BALLOON', '31'); localStorage.setItem('blink_best_CLASSIC', '12.5'); localStorage.setItem('blink_skin', 'CHRISTMAS'); localStorage.setItem('blink_lb_BALLOON', JSON.stringify([{ name: 'Dad', score: 31, date: Date.now() }])); await sleep(3000); say('seeded, script', [...document.scripts].map(s => s.src.split('/').pop()).join(' ')); await shot('old-home'); },
    async upgraded() { await sleep(2500); say('kept', { best: localStorage.getItem('blink_best_BALLOON'), stare: localStorage.getItem('blink_best_CLASSIC'), board: localStorage.getItem('blink_lb_BALLOON'), daily: !!$('[data-mode="DAILY_POP"]') }); await shot('home'); await click('#scoreboard-btn'); await sleep(700); await shot('scoreboard'); },
    async text() { await sleep(2000); say('font', { root: document.documentElement.style.fontSize || 'default', overflow: document.documentElement.scrollWidth - innerWidth }); await shot('home'); await click('[data-mode="PARTY"]'); await sleep(600); await shot('party'); say('party overflow', document.documentElement.scrollWidth - innerWidth); await click('#party-back-btn'); await sleep(700); await begin('[data-mode="BALLOON"]', 'CHRISTMAS'); await sleep(2500); await shot('play', 1200); await over(150000); await sleep(1500); await shot('results'); await click('#share-open-btn'); await sleep(800); await shot('share'); },
  };
  async function media() {
    if (S.media === false) return;
    await until(() => shown('#quick-share') && !$('#quick-share-btn').disabled, 20000, 'photo').catch(() => {});
    await until(() => $('#clip-preview').src, 30000, 'clip').then(() => say('clip', $('#clip-preview').src.slice(0, 5) + ' ' + $('#quick-share-btn').innerText)).catch(e => say('clip', e.message));
    await click('#share-open-btn'); await sleep(900); await shot('share-options');
    const pick = S.share || 'selfie'; const btn = { selfie: '#selfie-btn', clip: '#clip-btn', card: '#share-card-btn', text: '#share-btn' }[pick]; say('sharing', pick + ' ' + $(btn).innerText); await click(btn); await sleep(4500); await shot('share-sheet-' + pick); say('button after', $(btn).innerText);
  }
  addEventListener('load', async () => {
    try { await sleep(300); await until(() => window.__lab, 15000, 'game code'); say('start', S); await runs[S.run || S.name](); say('finished', 'ok'); }
    catch (e) { say('FAILED', `${e.message} state=${window.__lab?.state} status=${$('#calibration-status')?.innerText} face=${$('#face-status-text')?.innerText}`); await shot('failed'); }
    say('errors', errors); console.log('LABDONE');
  });
})();
