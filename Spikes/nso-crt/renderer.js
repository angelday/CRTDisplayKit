// CPU renderer for the spike: a consumer-TV look fitted to one 1080p capture of a
// 256x224 SNES picture. See README.md for how each parameter was measured.
//
// Per source line, in gamma space:
//   horizontal blur, exp(-0.5 |d/sigma|^blurShape), each source value spreading wider the brighter it is
//   + cross-color (luma detail demodulated by a carrier whose phase steps 1/3 cycle per source pixel
//     and per line, added as I,Q)
//   → divide by whiteLevel, so values above it read as full
// Per output pixel:
//   → light (power inputGamma)
//   → beams of the nearest lines, exp(-0.5 |d/sigma|^beamPower), sigma rising with each channel's value
//   → gain, 3-pixel RGB aperture grille; off its stripe a channel also gets spill of the light above spillKnee
//   → highlight fill: blend toward the unmasked picture as its light rises from fillStart to fillEnd
//   → clamp → power 1/outputGamma

export const FITTED = Object.freeze({
  blur: 0.599,             // horizontal sigma for a black value, source pixels, gamma space
  blurGrowth: 0.140,       // sigma grows by this fraction at full value (sigma = blur * (1 + blurGrowth * value))
  blurShape: 2.090,        // horizontal profile exponent; 2 is a Gaussian
  crossColor: 0.132,       // cross-color strength
  carrierPeriod: 3,        // carrier period, source pixels
  carrierLineStep: 1 / 3,  // carrier phase step per line, cycles
  carrierPhase: 0.618,     // carrier phase at the first pixel of the first line, cycles
  crossColorDetail: 0.846, // luma detail = luma minus its Gaussian blur of this sigma, source pixels
  crossColorSmooth: 0.347, // Gaussian sigma of the demodulated I,Q, source pixels
  whiteLevel: 0.970,       // value that reads as full; values above it clip
  inputGamma: 2.543,       // value → light
  outputGamma: 2.2,        // light → output value
  beamMin: 0.265,          // beam sigma for a black channel, in lines
  beamMax: 0.367,          // beam sigma for a full channel, in lines
  beamShape: 0.385,        // sigma = beamMin + (beamMax - beamMin) * light^beamShape
  beamPower: 2.385,        // beam profile exponent; 2 is a Gaussian
  gain: 1.570,             // light multiplier for the beams
  maskDim: 0.679,          // the two other channels' level on each grille stripe
  spill: 1.119,            // share of a channel's light above spillKnee that also lights the other stripes
  spillKnee: 0.857,        // beam light where the spill starts
  maskPeriod: 3,           // output pixels per R,G,B triad
  maskPhase: 1,            // output x where a red stripe starts, modulo the period
  fillStart: 0.101,        // highlight fill starts at this light of the unmasked picture...
  fillEnd: 0.942,          // ...and replaces the CRT pattern completely here
  fillGain: 0.943,         // light multiplier for the unmasked picture
  fillSoftness: 0.499,     // vertical Gaussian sigma of the unmasked picture, lines
});

// Where the 256x224 picture sits in the 1920x1080 reference capture.
export const CAPTURE_GEOMETRY = Object.freeze({
  width: 1920, height: 1080, x0: 292.63, y0: 0.09, sx: 5.1959, sy: 4.5798,
});

// Measured picture height over frame height, and pixel aspect, from the same capture.
export const CAPTURE_SCREEN_HEIGHT = 1025.9 / 1080;
export const CAPTURE_PIXEL_ASPECT = 5.1959 / 4.5798;

// Centers a picture of srcW x srcH in an outW x outH frame, screenHeight of the frame tall.
export function fitGeometry(srcW, srcH, outW, outH, pixelAspect, screenHeight) {
  let sy = (outH * screenHeight) / srcH;
  let sx = sy * pixelAspect;
  if (sx * srcW > outW) {
    const k = outW / (sx * srcW);
    sx *= k;
    sy *= k;
  }
  return {
    width: outW, height: outH,
    x0: (outW - srcW * sx) / 2, y0: (outH - srcH * sy) / 2, sx, sy,
  };
}

const RGB2YIQ = [
  [0.299, 0.587, 0.114],
  [0.596, -0.274, -0.322],
  [0.211, -0.523, 0.312],
];
const YIQ2RGB = invert3(RGB2YIQ);

function invert3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

// Gaussian kernel of sigma (source pixels) sampled at n samples per pixel.
function gaussKernel(sigma, n) {
  if (sigma <= 1e-3) return new Float64Array([1]);
  const r = Math.ceil(4 * sigma * n);
  const k = new Float64Array(2 * r + 1);
  let sum = 0;
  for (let t = -r; t <= r; t++) {
    const x = t / n / sigma;
    sum += k[t + r] = Math.exp(-0.5 * x * x);
  }
  for (let t = 0; t < k.length; t++) k[t] /= sum;
  return k;
}

// Same-length convolution with edge replication.
function convolve(a, k, out) {
  const n = a.length, r = k.length >> 1;
  for (let s = 0; s < n; s++) {
    let acc = 0;
    for (let t = 0; t < k.length; t++) {
      let q = s + t - r;
      q = q < 0 ? 0 : q >= n ? n - 1 : q;
      acc += k[t] * a[q];
    }
    out[s] = acc;
  }
  return out;
}

// rgba: source pixels (Uint8 or Uint8Clamped, RGBA, srcW*srcH*4).
// Returns Uint8ClampedArray RGBA of geom.width x geom.height.
export function render(rgba, srcW, srcH, geom, params = FITTED) {
  const p = { ...FITTED, ...params };
  const W = geom.width, H = geom.height;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;

  // Output columns covered by the picture.
  const xa = Math.max(0, Math.floor(geom.x0));
  const xb = Math.min(W, Math.ceil(geom.x0 + srcW * geom.sx));
  const n = Math.max(0, xb - xa);
  if (n === 0) return out;

  // Horizontal spread: each source value spreads with its own sigma, wider when brighter,
  // as exp(-0.5 |d / sigma|^blurShape); taps beyond 4 sigma + 1 source pixels are dropped.
  const hSig = new Float64Array(256), hReach = new Float64Array(256);
  for (let v = 0; v < 256; v++) {
    hSig[v] = 1 / Math.max(p.blur * (1 + (p.blurGrowth * v) / 255), 1e-3);
    hReach[v] = 4 / hSig[v] + 1;
  }
  const H_RES = 1024, H_MAX = 8;
  const hLUT = new Float64Array(H_MAX * H_RES + 2);
  for (let i = 0; i < hLUT.length; i++) hLUT[i] = Math.exp(-0.5 * Math.pow(i / H_RES, p.blurShape));
  hLUT[hLUT.length - 1] = 0;
  const hWeight = (t) => {
    const f = t * H_RES;
    if (f >= H_MAX * H_RES) return 0;
    const i = f | 0;
    return hLUT[i] + (hLUT[i + 1] - hLUT[i]) * (f - i);
  };
  const radius = Math.ceil(4 * Math.max(p.blur, 1e-3) * (1 + Math.max(p.blurGrowth, 0)) + 1);
  const stride = 2 * radius + 2;
  const tapStart = new Int32Array(n);
  const tapCount = new Int32Array(n);
  const tapDx = new Float32Array(n * stride);
  const inside = new Uint8Array(n);
  const N = 4; // cross-color samples per source pixel
  const samplePos = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const u = (xa + k + 0.5 - geom.x0) / geom.sx;
    inside[k] = u >= 0 && u < srcW ? 1 : 0;
    samplePos[k] = Math.min(Math.max(u * N - 0.5, 0), srcW * N - 1);
    const i0 = Math.max(0, Math.floor(u - 0.5) - radius);
    const i1 = Math.min(srcW - 1, Math.floor(u - 0.5) + radius + 1);
    for (let i = i0; i <= i1; i++) tapDx[k * stride + i - i0] = Math.abs(u - (i + 0.5));
    tapStart[k] = i0;
    tapCount[k] = i1 - i0 + 1;
  }

  // Cross-color working buffers, one source line at a time.
  const S = srcW * N;
  const kDetail = gaussKernel(p.crossColorDetail, N);
  const kSmooth = gaussKernel(p.crossColorSmooth, N);
  const lumaS = new Float64Array(S), lowS = new Float64Array(S);
  const iMod = new Float64Array(S), qMod = new Float64Array(S);
  const iS = new Float64Array(S), qS = new Float64Array(S);

  // Per source line and output column: linear value and 1/sigma per channel.
  const lin = new Float32Array(srcH * n * 3);
  const invSig = new Float32Array(srcH * n * 3);
  const sigLUT = new Float32Array(1025);
  for (let i = 0; i <= 1024; i++) {
    const s = p.beamMin + (p.beamMax - p.beamMin) * Math.pow(i / 1024, p.beamShape);
    sigLUT[i] = 1 / Math.max(s, 1e-3);
  }
  const g = new Float64Array(3), gw = new Float64Array(3);
  for (let j = 0; j < srcH; j++) {
    const row = j * srcW * 4;
    if (p.crossColor !== 0) {
      for (let s = 0; s < S; s++) {
        const o = row + Math.min((s / N) | 0, srcW - 1) * 4;
        lumaS[s] = (RGB2YIQ[0][0] * rgba[o] + RGB2YIQ[0][1] * rgba[o + 1] + RGB2YIQ[0][2] * rgba[o + 2]) / 255;
      }
      convolve(lumaS, kDetail, lowS);
      for (let s = 0; s < S; s++) {
        const phi = 2 * Math.PI * (((s + 0.5) / N) / p.carrierPeriod + p.carrierLineStep * j + p.carrierPhase);
        const d = 2 * (lumaS[s] - lowS[s]);
        iMod[s] = d * Math.cos(phi);
        qMod[s] = d * Math.sin(phi);
      }
      convolve(iMod, kSmooth, iS);
      convolve(qMod, kSmooth, qS);
    }
    for (let k = 0; k < n; k++) {
      g[0] = g[1] = g[2] = 0;
      gw[0] = gw[1] = gw[2] = 0;
      const base = k * stride, i0 = tapStart[k];
      for (let t = 0; t < tapCount[k]; t++) {
        const dx = tapDx[base + t], o = row + (i0 + t) * 4;
        for (let c = 0; c < 3; c++) {
          const v = rgba[o + c];
          if (dx > hReach[v]) continue;
          const w = hWeight(dx * hSig[v]);
          g[c] += w * v;
          gw[c] += w;
        }
      }
      for (let c = 0; c < 3; c++) g[c] = gw[c] > 0 ? g[c] / gw[c] / 255 : 0;
      if (p.crossColor !== 0) {
        const pos = samplePos[k], s0 = pos | 0, s1 = Math.min(s0 + 1, S - 1), f = pos - s0;
        const I = (iS[s0] * (1 - f) + iS[s1] * f) * p.crossColor;
        const Q = (qS[s0] * (1 - f) + qS[s1] * f) * p.crossColor;
        for (let c = 0; c < 3; c++) g[c] += I * YIQ2RGB[c][1] + Q * YIQ2RGB[c][2];
      }
      const o = (j * n + k) * 3;
      for (let c = 0; c < 3; c++) {
        const h = Math.pow(Math.min(Math.max(g[c] / p.whiteLevel, 0), 1), p.inputGamma);
        lin[o + c] = h;
        invSig[o + c] = sigLUT[Math.round(h * 1024)];
      }
    }
  }

  // Beam profile exp(-0.5 t^beamPower) for t = |d| / sigma in [0, 8), linearly interpolated.
  const BEAM_RES = 1024, BEAM_MAX = 8;
  const beamLUT = new Float32Array(BEAM_MAX * BEAM_RES + 2);
  for (let i = 0; i < beamLUT.length; i++) beamLUT[i] = Math.exp(-0.5 * Math.pow(i / BEAM_RES, p.beamPower));
  beamLUT[beamLUT.length - 1] = 0;
  const beam = (t) => {
    const f = t * BEAM_RES;
    if (f >= BEAM_MAX * BEAM_RES) return 0;
    const i = f | 0;
    return beamLUT[i] + (beamLUT[i + 1] - beamLUT[i]) * (f - i);
  };

  // Grille per column: stripe channel for each output column.
  const period = Math.max(1, Math.round(p.maskPeriod));
  const stripe = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const ph = (((xa + k - Math.round(p.maskPhase)) % period) + period) % period;
    stripe[k] = Math.min(2, Math.floor((ph * 3) / period));
  }

  // Output transfer: light 0..1 → byte, through a table above 1/64 where the curve is gentle.
  const LUT_N = 16384;
  const outLUT = new Uint8ClampedArray(LUT_N + 1);
  const invGamma = 1 / p.outputGamma;
  for (let i = 0; i <= LUT_N; i++) outLUT[i] = Math.round(255 * Math.pow(i / LUT_N, invGamma));
  const encode = (L) => (L < 1 / 64 ? Math.round(255 * Math.pow(L, invGamma)) : outLUT[Math.round(L * LUT_N)]);

  const fillSpan = Math.max(p.fillEnd - p.fillStart, 1e-3);
  const fillSig = Math.max(p.fillSoftness, 1e-3);
  const acc = new Float64Array(3), fill = new Float64Array(3), fw = new Float64Array(4);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5 - geom.y0) / geom.sy;
    if (v < -2 || v > srcH + 2) continue;
    const j0 = Math.floor(v - 0.5);
    // Vertical weights of the unmasked picture; lines outside the picture count as black.
    let fwSum = 0;
    for (let dj = -1; dj <= 2; dj++) {
      const d = (v - (j0 + dj + 0.5)) / fillSig;
      fwSum += fw[dj + 1] = Math.exp(-0.5 * d * d);
    }
    for (let k = 0; k < n; k++) {
      if (!inside[k]) continue;
      acc[0] = acc[1] = acc[2] = 0;
      fill[0] = fill[1] = fill[2] = 0;
      for (let dj = -1; dj <= 2; dj++) {
        const j = j0 + dj;
        if (j < 0 || j >= srcH) continue;
        const d = Math.abs(v - (j + 0.5));
        const o = (j * n + k) * 3;
        const w = fw[dj + 1];
        for (let c = 0; c < 3; c++) {
          acc[c] += lin[o + c] * beam(d * invSig[o + c]);
          fill[c] += lin[o + c] * w;
        }
      }
      const s = stripe[k];
      const q = (y * W + xa + k) * 4;
      for (let c = 0; c < 3; c++) {
        const beamLight = acc[c] * p.gain;
        // Off its stripe a channel shows maskDim of its light, plus a share of the light above spillKnee.
        const crt = c === s ? beamLight : beamLight * p.maskDim + p.spill * Math.max(beamLight - p.spillKnee, 0);
        const F = (fill[c] / fwSum) * p.fillGain;
        let t = Math.min(Math.max((F - p.fillStart) / fillSpan, 0), 1);
        t = t * t * (3 - 2 * t);
        out[q + c] = encode(Math.min(1, Math.max(0, crt + (F - crt) * t)));
      }
    }
  }
  return out;
}
