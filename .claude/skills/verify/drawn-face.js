// A made-up, drawn player for test runs and store pictures. No real person, no photo.
(function () {
  const PEOPLE = {
    mia: { skin: '#e9b48f', shade: '#c98a66', blush: '232,120,104', hair: '#4a2a1c', hairHi: '#6d4330', iris: '#5a3a22', lip: '#c4565a', top: '#2f8f83', long: true, room: ['#3a2f55', '#1d1a33'] },
    sam: { skin: '#a86f4a', shade: '#814f31', blush: '190,84,66', hair: '#1c1412', hairHi: '#3a2a24', iris: '#2f1c12', lip: '#8f423c', top: '#e0a63a', long: false, room: ['#24455a', '#13212f'] },
    leo: { skin: '#f1c7a6', shade: '#d49a76', blush: '236,130,112', hair: '#b5702f', hairHi: '#d9964f', iris: '#3f6a7d', lip: '#c96a63', top: '#4a63c9', long: false, room: ['#573246', '#26182a'] },
  };
  let grain = null;
  function drawFace(ctx, W, H, o = {}) {
    const p = PEOPLE[o.who || 'mia'], open = o.open ?? 1, smile = o.smile ?? 0.35, t = o.t || 0;
    const k = (o.scale || 1) * W / 480, cx = W / 2 + (o.dx || 0) * k, cy = H * (o.cy || 0.52) + (o.dy || 0) * k;
    const X = x => cx + x * k, Y = y => cy + y * k;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, p.room[0]); g.addColorStop(1, p.room[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Out-of-focus fairy lights in the room behind.
    const cols = ['255,190,92', '255,122,92', '120,214,190', '255,226,150'];
    for (let i = 0; i < 16; i++) {
      const bx = ((i * 0.618) % 1) * W, by = (0.05 + ((i * 0.37) % 1) * 0.55) * H, r = (14 + (i * 7) % 20) * W / 480;
      const b = ctx.createRadialGradient(bx, by, 0, bx, by, r); b.addColorStop(0, `rgba(${cols[i % 4]},.5)`); b.addColorStop(.7, `rgba(${cols[i % 4]},.32)`); b.addColorStop(1, `rgba(${cols[i % 4]},0)`);
      ctx.fillStyle = b; ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill();
    }
    const ell = (x, y, a, b, c, rot = 0) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(X(x), Y(y), a * k, b * k, rot, 0, 7); ctx.fill(); };
    const soft = (x, y, a, b, rgba0, rgba1) => { ctx.save(); ctx.translate(X(x), Y(y)); ctx.scale(a * k, b * k); const q = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, rgba0); q.addColorStop(1, rgba1); ctx.fillStyle = q; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore(); };
    // Hair behind
    if (p.long) { ctx.fillStyle = p.hair; ctx.beginPath(); ctx.moveTo(X(-112), Y(-40)); ctx.bezierCurveTo(X(-128), Y(-185), X(128), Y(-185), X(112), Y(-40)); ctx.bezierCurveTo(X(126), Y(60), X(140), Y(120), X(120), Y(175)); ctx.lineTo(X(-120), Y(175)); ctx.bezierCurveTo(X(-140), Y(120), X(-126), Y(60), X(-112), Y(-40)); ctx.fill(); }
    else ell(0, -45, 106, 108, p.hair);
    // Neck and shirt
    ctx.fillStyle = p.shade; ctx.fillRect(X(-38), Y(80), 76 * k, 110 * k);
    ctx.fillStyle = p.top; ctx.beginPath(); ctx.moveTo(X(-215), Y(330)); ctx.bezierCurveTo(X(-205), Y(190), X(-110), Y(170), X(-46), Y(152)); ctx.quadraticCurveTo(X(0), Y(200), X(46), Y(152)); ctx.bezierCurveTo(X(110), Y(170), X(205), Y(190), X(215), Y(330)); ctx.lineTo(X(215), H + 9); ctx.lineTo(X(-215), H + 9); ctx.fill();
    // Ears
    if (!p.long) for (const s of [-1, 1]) { ell(s * 96, 2, 15, 25, p.shade); ell(s * 95, 2, 9, 17, p.skin); }
    // Head
    const head = new Path2D(); head.moveTo(X(-94), Y(-30)); head.bezierCurveTo(X(-96), Y(-140), X(96), Y(-140), X(94), Y(-30)); head.bezierCurveTo(X(96), Y(50), X(62), Y(126), X(0), Y(128)); head.bezierCurveTo(X(-62), Y(126), X(-96), Y(50), X(-94), Y(-30));
    ctx.save(); ctx.clip(head);
    const hg = ctx.createRadialGradient(X(-18), Y(-20), 20 * k, X(0), Y(0), 150 * k); hg.addColorStop(0, p.skin); hg.addColorStop(.55, p.skin); hg.addColorStop(1, p.shade); ctx.fillStyle = hg; ctx.fillRect(X(-130), Y(-160), 260 * k, 320 * k);
    for (const s of [-1, 1]) { soft(s * 55, 38, 32, 24, `rgba(${p.blush},.5)`, `rgba(${p.blush},0)`); soft(s * 38, -18, 34, 22, 'rgba(90,45,35,.28)', 'rgba(90,45,35,0)'); }
    soft(-13, 18, 12, 40, 'rgba(90,45,30,.25)', 'rgba(90,45,30,0)'); soft(4, 12, 9, 38, 'rgba(255,238,220,.45)', 'rgba(255,238,220,0)');
    soft(0, 36, 22, 14, 'rgba(120,60,42,.32)', 'rgba(120,60,42,0)');
    ctx.restore();
    // Nose
    ell(-9, 42, 5, 3, 'rgba(80,36,28,.75)', .3); ell(9, 42, 5, 3, 'rgba(80,36,28,.75)', -.3);
    ctx.strokeStyle = 'rgba(110,55,40,.5)'; ctx.lineWidth = 2.4 * k; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(X(0), Y(34), 17 * k, .5, 2.64); ctx.stroke();
    // Fringe
    ctx.fillStyle = p.hair; ctx.beginPath(); ctx.moveTo(X(-100), Y(-22)); ctx.bezierCurveTo(X(-112), Y(-165), X(112), Y(-165), X(100), Y(-22)); ctx.bezierCurveTo(X(92), Y(-70), X(60), Y(-88), X(20), Y(-92)); ctx.bezierCurveTo(X(-30), Y(-90), X(-78), Y(-80), X(-100), Y(-22)); ctx.fill();
    ctx.strokeStyle = p.hairHi; ctx.lineWidth = 5 * k; ctx.beginPath(); ctx.moveTo(X(-62), Y(-104)); ctx.quadraticCurveTo(X(-10), Y(-136), X(52), Y(-112)); ctx.stroke();
    // Brows
    ctx.strokeStyle = p.hair; ctx.lineWidth = 7 * k; const bl = (1 - open) * 3;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(X(s * 17), Y(-43 + bl)); ctx.quadraticCurveTo(X(s * 38), Y(-56 + bl), X(s * 61), Y(-43 + bl)); ctx.stroke(); }
    // Eyes
    for (const s of [-1, 1]) {
      const ex = s * 38, ey = -16, a = 21, b = 11.5 * open;
      const lid = () => { ctx.beginPath(); ctx.moveTo(X(ex - a), Y(ey)); ctx.quadraticCurveTo(X(ex), Y(ey - 2 * b), X(ex + a), Y(ey)); ctx.quadraticCurveTo(X(ex), Y(ey + 1.7 * b), X(ex - a), Y(ey)); };
      if (open > .12) {
        ctx.save(); lid(); ctx.clip(); ctx.fillStyle = '#fbf8f4'; ctx.fillRect(X(ex - a), Y(ey - 24), 2 * a * k, 48 * k);
        const lx = Math.sin(t * .7) * 1.2; ell(ex + lx, ey - .5, 10.5, 10.5, p.iris); ell(ex + lx, ey - .5, 5, 5, '#0f0908'); ell(ex + lx - 3.5, ey - 4.5, 2.8, 2.8, '#fff');
        ctx.fillStyle = 'rgba(60,30,30,.25)'; ctx.fillRect(X(ex - a), Y(ey - 24), 2 * a * k, (24 - b * .55) * k); ctx.restore();
        ctx.strokeStyle = '#2a1712'; ctx.lineWidth = 3.6 * k; ctx.beginPath(); ctx.moveTo(X(ex - a - 1), Y(ey)); ctx.quadraticCurveTo(X(ex), Y(ey - 2 * b), X(ex + a + 1), Y(ey)); ctx.stroke();
        ctx.strokeStyle = 'rgba(110,55,45,.6)'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(X(ex - a), Y(ey)); ctx.quadraticCurveTo(X(ex), Y(ey + 1.7 * b), X(ex + a), Y(ey)); ctx.stroke();
      } else {
        ctx.strokeStyle = '#2a1712'; ctx.lineWidth = 3.8 * k; ctx.beginPath(); ctx.moveTo(X(ex - a), Y(ey)); ctx.quadraticCurveTo(X(ex), Y(ey + 5), X(ex + a), Y(ey)); ctx.stroke();
      }
    }
    // Mouth
    const m = 27 + smile * 8, lift = smile * 9;
    ctx.fillStyle = p.lip; ctx.beginPath(); ctx.moveTo(X(-m), Y(74 - lift)); ctx.quadraticCurveTo(X(-10), Y(68), X(0), Y(71)); ctx.quadraticCurveTo(X(10), Y(68), X(m), Y(74 - lift)); ctx.quadraticCurveTo(X(0), Y(94 + lift), X(-m), Y(74 - lift)); ctx.fill();
    ctx.strokeStyle = 'rgba(90,24,28,.85)'; ctx.lineWidth = 2.4 * k; ctx.beginPath(); ctx.moveTo(X(-m), Y(74 - lift)); ctx.quadraticCurveTo(X(0), Y(80 + lift * .7), X(m), Y(74 - lift)); ctx.stroke();
    // Camera grain, so two frames are never identical (the game treats a frozen picture as a stuck camera).
    if (!grain) { grain = document.createElement('canvas'); grain.width = grain.height = 160; const gc = grain.getContext('2d'), d = gc.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 9; } gc.putImageData(d, 0, 0); }
    const ox = (Math.random() * 160) | 0, oy = (Math.random() * 160) | 0; for (let y = -oy; y < H; y += 160) for (let x = -ox; x < W; x += 160) ctx.drawImage(grain, x, y);
  }
  window.labFace = { drawFace, PEOPLE };
})();
