// A made-up 3D head, drawn in code (no real person): known turn, tilt, place and eyes, so the
// real eye tracker's answers can be checked against the truth.
(function (root) {
  const G = (x, s) => Math.exp(-(x * x) / (s * s));
  function height(x, y) {
    const e = 1 - (x / 78) ** 2 - ((y + (y > 0 ? 0 : 0)) / 122) ** 2; if (e <= 0) return null;
    let z = 96 * Math.pow(e, 0.42);
    // nose
    const ny = y < -14 ? 0 : y < 26 ? (y + 14) / 40 : Math.max(0, 1 - (y - 26) / 9);
    z += 26 * Math.pow(ny, 1.1) * G(x, 9 + ny * 5);
    z += 5 * G(y + 20, 14) * G(x, 8);
    for (const s of [-1, 1]) { z -= 9 * G(x - s * 32, 17) * G(y + 16, 12); z += 5 * G(x - s * 32, 11) * G(y + 16, 8); z += 5 * G(x - s * 32, 22) * G(y + 36, 7); z += 5 * G(x - s * 45, 18) * G(y - 16, 18); z += 5 * G(x - s * 12, 7) * G(y - 27, 6); }
    z += 6 * G(x, 26) * G(y - 52, 9) + 7 * G(x, 22) * G(y - 88, 14);
    return z;
  }
  function color(x, y, o) {
    let c = [226, 178, 146];
    const cheek = Math.max(...[-1, 1].map(s => G(x - s * 44, 20) * G(y - 24, 18))); c = [c[0] - 4 * cheek, c[1] - 26 * cheek, c[2] - 22 * cheek];
    const hairline = -86 + (x / 60) ** 2 * 26; if (y < hairline || Math.abs(x) > 74 - Math.max(0, y + 20) * 0.02 && y < 20) c = [62, 40, 30];
    for (const s of [-1, 1]) {
      const dx = x - s * 32, bow = -36 - 5 * G(dx + s * 2, 14); if (Math.abs(dx) < 19 && Math.abs(y - bow) < 3.4 - Math.abs(dx) * 0.06) c = [70, 46, 34];
      const w = 15, h = Math.max(0.5, 6.2 * o.open), t = 1 - (dx / w) ** 2;
      if (t > 0) { const cy = -14, up = -h * Math.pow(t, 0.6) + (1 - o.open) * 4.5 * t, dn = 4.2 * Math.pow(t, 0.7) * 1; const yy = y - cy;
        if (yy > up && yy < dn && o.open > 0.12) { const r = Math.hypot(dx - (o.gx || 0) * 4, yy + 1 - (o.gy || 0) * 3); c = r < 2.6 ? [15, 12, 14] : r < 6 ? [78, 54, 36] : [240, 236, 232]; }
        if (Math.abs(yy - Math.min(up, dn - 0.6)) < 1.5) c = [48, 30, 26];
        if (yy <= up && yy > -9 * t) c = [c[0] * 0.93, c[1] * 0.9, c[2] * 0.9]; }
      if (Math.hypot((x - s * 7) / 4, (y - 32) / 2) < 1) c = [110, 66, 56];
    }
    const mw = 25 + (o.smile || 0) * 7, m = 1 - (x / mw) ** 2; if (m > 0) { const top = 52 - 7 * m + (o.smile ? -(1 - m) * 6 * o.smile : 0), bot = 52 + 8 * m - (o.smile ? (1 - m) * 6 * o.smile : 0); if (y > top && y < bot) c = Math.abs(y - 52 + (o.smile ? (1 - m) * 6 * o.smile : 0)) < 1 ? [120, 50, 52] : [196, 98, 98]; }
    return c;
  }
  // o: yaw, pitch, roll (degrees), open 0..1, dx, dy, dz (mm), noise, seed
  function render(W, H, o) {
    const px = new Uint8ClampedArray(W * H * 4), zb = new Float32Array(W * H).fill(1e9); let seed = (o.seed || 1) >>> 0;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0, k = 0.5 + 0.5 * Math.sin(x / 37) * Math.cos(y / 53); px[i * 4] = 86 + 30 * k; px[i * 4 + 1] = 96 + 22 * k; px[i * 4 + 2] = 118 + 14 * k; px[i * 4 + 3] = 255; }
    const f = o.f || 490 * H / 640, D = 360 + (o.dz || 0), r = Math.PI / 180, cy = Math.cos(o.yaw * r), sy = Math.sin(o.yaw * r), cp = Math.cos(o.pitch * r), sp = Math.sin(o.pitch * r), cr = Math.cos((o.roll || 0) * r), sr = Math.sin((o.roll || 0) * r);
    const put = (x, y, z, c, size) => { // head turns about a point below and behind the ears (the neck)
      let Y = y - 60, Z = z + 20, X = x; let X1 = X * cy + Z * sy, Z1 = -X * sy + Z * cy; let Y2 = Y * cp + Z1 * sp, Z2 = -Y * sp + Z1 * cp; let X3 = X1 * cr - Y2 * sr, Y3 = X1 * sr + Y2 * cr;
      const depth = D + 76 - Z2, sx = W / 2 + f * (X3 + (o.dx || 0)) / depth, syy = H * 0.5 + f * (Y3 + 60 + (o.dy || 0)) / depth; const ix = Math.round(sx), iy = Math.round(syy);
      for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) { const xx = ix + a, yy = iy + b; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const i = yy * W + xx; if (depth < zb[i]) { zb[i] = depth; px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; } } };
    // shirt, neck, hair behind
    for (let y = 95; y < 330; y += 1.2) for (let x = -230; x < 230; x += 1.2) { const n = Math.abs(x) < 46 && y < 165, sh = y > 150 + Math.abs(x) * 0.18; if (!n && !sh) continue; const d = D + 110 - 20 * Math.cos(x / 80), sx = Math.round(W / 2 + f * (x + (o.dx || 0)) / d), syy = Math.round(H / 2 + f * (y + (o.dy || 0)) / d); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const i = (syy + b) * W + sx + a; if (sx < 0 || sx + a >= W || syy < 0 || syy + b >= H) continue; zb[i] = Math.min(zb[i], 5000); const c = sh ? [58, 124, 116] : [186, 138, 110]; px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; } }
    const st = 0.55; for (let y = -121; y <= 121; y += st) for (let x = -77.5; x <= 77.5; x += st) { const z = height(x, y); if (z === null) continue; const zx = (height(x + 1, y) ?? z - 6) - z, zy = (height(x, y + 1) ?? z - 6) - z, n = Math.hypot(zx, zy, 1); let nx = -zx / n, ny = -zy / n, nz = 1 / n; const wx = nx * cy + nz * sy, wz = -nx * sy + nz * cy; const l = 0.5 + 0.5 * Math.max(0, wx * -0.25 + ny * -0.45 + wz * 0.86) + 0.05; const c = color(x, y, o); put(x, y, z, [c[0] * l, c[1] * l, c[2] * l], 2); }
    // cranium
    for (let a = 0; a < 360; a += 0.5) for (let b = -90; b < 45; b += 0.8) { const A = a * r, B = b * r, x = 83 * Math.cos(B) * Math.sin(A), z = 84 * Math.cos(B) * Math.cos(A) - 22, y = 112 * Math.sin(B) - 14; if (z > 34 - Math.max(0, y + 70) * 0.4 && y > -92) continue; put(x, y, z, [54 + 14 * Math.sin(a / 3), 36, 28], 3); }
    const nz = o.noise ?? 6; if (nz) for (let i = 0; i < W * H; i++) { const g = (rnd() + rnd() + rnd() - 1.5) * nz; px[i * 4] += g; px[i * 4 + 1] += g; px[i * 4 + 2] += g * 1.1; }
    return px;
  }
  root.labHead = { render };
})(typeof window === 'undefined' ? globalThis : window);
