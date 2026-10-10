// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Port of the native C64ImportMapping perceptual costs and assignment solver.

export function rgbToLab({r, g, b}) {
  const linear = c => { const n = c / 255; return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); };
  const rl = linear(r), gl = linear(g), bl = linear(b);
  const x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750;
  const z = rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041;
  const f = v => v > 0.008856 ? Math.pow(v, 1 / 3) : 7.787 * v + 16 / 116;
  const fx = f(x / 0.95047), fy = f(y), fz = f(z / 1.08883);
  return {L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz)};
}

export function ciede2000(lab1, lab2) {
  const c1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b), c2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
  const cBar = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt(Math.pow(cBar, 7) / (Math.pow(cBar, 7) + Math.pow(25, 7))));
  const a1 = lab1.a * (1 + g), a2 = lab2.a * (1 + g);
  const cp1 = Math.sqrt(a1 * a1 + lab1.b * lab1.b), cp2 = Math.sqrt(a2 * a2 + lab2.b * lab2.b);
  const hue = (a, b) => {
    if (a === 0 && b === 0) return 0;
    let h = Math.atan2(b, a) * 180 / Math.PI;
    if (h < 0) h += 360;
    return h;
  };
  const h1 = hue(a1, lab1.b), h2 = hue(a2, lab2.b);
  const dl = lab2.L - lab1.L, dc = cp2 - cp1;
  let dhComponent;
  if (cp1 * cp2 === 0) dhComponent = 0;
  else if (Math.abs(h2 - h1) <= 180) dhComponent = h2 - h1;
  else if (h2 - h1 > 180) dhComponent = h2 - h1 - 360;
  else dhComponent = h2 - h1 + 360;
  const dh = 2 * Math.sqrt(cp1 * cp2) * Math.sin(dhComponent * Math.PI / 360);
  const lBar = (lab1.L + lab2.L) / 2, cBarPrime = (cp1 + cp2) / 2;
  let hBar;
  if (cp1 * cp2 === 0) hBar = h1 + h2;
  else if (Math.abs(h1 - h2) <= 180) hBar = (h1 + h2) / 2;
  else if (h1 + h2 < 360) hBar = (h1 + h2 + 360) / 2;
  else hBar = (h1 + h2 - 360) / 2;
  const t = 1 - 0.17 * Math.cos((hBar - 30) * Math.PI / 180)
    + 0.24 * Math.cos(2 * hBar * Math.PI / 180)
    + 0.32 * Math.cos((3 * hBar + 6) * Math.PI / 180)
    - 0.20 * Math.cos((4 * hBar - 63) * Math.PI / 180);
  const theta = 30 * Math.exp(-Math.pow((hBar - 275) / 25, 2));
  const rc = 2 * Math.sqrt(Math.pow(cBarPrime, 7) / (Math.pow(cBarPrime, 7) + Math.pow(25, 7)));
  const lSquared = (lBar - 50) * (lBar - 50);
  const sl = 1 + 0.015 * lSquared / Math.sqrt(20 + lSquared), sc = 1 + 0.045 * cBarPrime, sh = 1 + 0.015 * cBarPrime * t;
  const rt = -Math.sin(2 * theta * Math.PI / 180) * rc;
  const dL = dl / sl, dC = dc / sc, dH = dh / sh;
  return Math.sqrt(dL * dL + dC * dC + dH * dH + rt * dC * dH);
}

// Ascending columns and strict '<' comparisons preserve native assignment ties.
export function hungarianAssignment(costs) {
  const n = costs.length;
  if (n === 0) return [];
  const m = costs[0].length;
  if (m < n) throw new RangeError("assignment requires at least as many columns as rows");
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1), p = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(m + 1).fill(Number.MAX_VALUE), used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Number.MAX_VALUE, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cost = costs[i0 - 1][j - 1] - u[i0] - v[j];
        if (cost < minv[j]) { minv[j] = cost; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0 !== 0);
  }
  const result = new Array(n).fill(0);
  for (let j = 1; j <= m; j++) if (p[j] > 0 && p[j] <= n) result[p[j] - 1] = j - 1;
  return result;
}
