// Renderer reproducing VICE 3.10's VIC-II PAL CRT emulation, https://vice-emu.sourceforge.io/

// The same model as Sources/CRTDisplayKit/VICE: VICEColorModel, VICETables,
// VICEFrame, and VICERenderEngine. Float32 steps go through Math.fround and
// Int32 steps through |0 and Math.imul, so the output matches the Swift
// renderer, and VICE's own frames, byte for byte.

const f = Math.fround;
const F = (decimal) => Math.fround(Number(decimal));

const M = (luminance, evenAngle, evenAmplitude, oddAngle, oddAmplitude, sign) => ({
  luminance,
  evenAngle,
  evenAmplitude,
  oddAngle,
  oddAmplitude,
  sign,
});

// Measured values in index order, kept as decimal text so each converts with one rounding.
const MEASUREMENTS_6569 = [
  M("0.000", "0", "0.000", "0", "0.000", 0),
  M("1.000", "0", "0.000", "0", "0.000", 0),
  M("0.306", "89.00", "0.202", "102.00", "0.232", 1),
  M("0.639", "89.25", "0.191", "101.75", "0.228", -1),
  M("0.363", "-131.50", "0.226", "-120.50", "0.211", -1),
  M("0.500", "235.45", "0.222", "247.95", "0.205", 1),
  M("0.237", "-372.40", "0.234", "3.60", "0.200", 1),
  M("0.763", "-11.40", "0.231", "2.60", "0.191", -1),
  M("0.363", "-58.00", "0.213", "-45.50", "0.221", -1),
  M("0.237", "140.00", "0.226", "153.00", "0.202", 1),
  M("0.500", "89.00", "0.202", "102.00", "0.232", 1),
  M("0.306", "0", "0.000", "0", "0.000", 0),
  M("0.461", "0", "0.000", "0", "0.000", 0),
  M("0.763", "-124.55", "0.222", "-112.05", "0.205", 1),
  M("0.461", "-372.40", "0.234", "3.60", "0.200", 1),
  M("0.639", "0", "0.000", "0", "0.000", 0),
];

// The 8565's luminances and signs equal the 6569's; its angles and amplitudes differ.
const MEASUREMENTS_8565 = [
  M("0.000", "0", "0.000", "0", "0.000", 0),
  M("1.000", "0", "0.000", "0", "0.000", 0),
  M("0.306", "93.50", "0.212", "111.50", "0.215", 1),
  M("0.639", "93.00", "0.215", "110.00", "0.217", -1),
  M("0.363", "-137.00", "0.214", "-121.00", "0.213", -1),
  M("0.500", "231.70", "0.216", "245.70", "0.212", 1),
  M("0.237", "-384.40", "0.215", "-5.40", "0.213", 1),
  M("0.763", "-10.40", "0.215", "-19.40", "0.214", -1),
  M("0.363", "-60.00", "0.211", "-48.00", "0.215", -1),
  M("0.237", "146.50", "0.212", "145.50", "0.213", 1),
  M("0.500", "93.50", "0.212", "111.50", "0.215", 1),
  M("0.306", "0", "0.000", "0", "0.000", 0),
  M("0.461", "0", "0.000", "0", "0.000", 0),
  M("0.763", "-128.30", "0.216", "-114.30", "0.212", 1),
  M("0.461", "-384.40", "0.215", "-5.40", "0.213", 1),
  M("0.639", "0", "0.000", "0", "0.000", 0),
];

// The 6569R1's chroma equals the 6569's; it has five luminance levels.
const R1_LUMINANCES = ["0.000", "1.000", "0.237", "0.763", "0.500", "0.500", "0.237", "0.763",
  "0.500", "0.237", "0.500", "0.237", "0.500", "0.763", "0.500", "0.763"];

const MEASUREMENTS = {
  "6569R1": MEASUREMENTS_6569.map((m, i) => ({ ...m, luminance: R1_LUMINANCES[i] })),
  "6569": MEASUREMENTS_6569,
  "8565": MEASUREMENTS_8565,
};

export const VICE_MODELS = Object.freeze(Object.keys(MEASUREMENTS));

// One color's luminance Y and chroma P, Q in 0...255 units for one line kind.
function lineColor(m, odd) {
  const y = f(Number(m.luminance) * 256);
  const amplitude = f(Number(odd ? m.oddAmplitude : m.evenAmplitude) * 256);
  const a = f(amplitude / F("1.75"));
  const t = f(F(odd ? m.oddAngle : m.evenAngle) + (odd ? 180 : 0));
  const radiansPerDegree = Math.PI / 180;
  const u = f(a * Math.cos(t * radiansPerDegree));
  const v = f(a * Math.sin(t * radiansPerDegree));
  let p = f(u / F("0.493111"));
  let q = f(v / F("0.877283"));
  if (m.sign === 0) {
    p = 0;
    q = 0;
  } else if (m.sign === -1) {
    p = -p;
    q = -q;
  }
  return { y, p, q };
}

const LINES = Object.fromEntries(
  Object.entries(MEASUREMENTS).map(([model, measurements]) => [
    model,
    {
      even: measurements.map((m) => lineColor(m, false)),
      odd: measurements.map((m) => lineColor(m, true)),
    },
  ]),
);

// Even-line colors (phase 0) in index order.
export function evenLineColors(model) {
  return LINES[model].even;
}

// Rounds toward zero; non-finite or out-of-range values, unreachable within the settings ranges, saturate.
export function truncated(x) {
  if (Number.isNaN(x)) return 0;
  if (x === Infinity) return 2147483647;
  if (x === -Infinity) return -2147483648;
  const t = Math.trunc(x);
  if (t >= 2147483648) return 2147483647;
  if (t < -2147483648) return -2147483648;
  return t;
}

// The tone curve G shared by picture and between-line rows and the palette.
export function toneCurve(s) {
  const brightness = f((s.brightness - 1000) * F("0.128"));
  const contrast = f(s.contrast / 1000);
  const gamma = f(s.gamma / 1000);
  const shade = f(s.scanlineShade / 1000);
  const factor = Math.pow(255, f(1 - gamma));
  const g = (x) => {
    const x1 = f(f(x + brightness) * contrast);
    if (x1 <= 0) return 0;
    return Math.max(0, f(factor * Math.pow(x1, gamma)));
  };
  return { g, shade };
}

// How a full-color pixel enters the filter, as VICEFullColor computes it: at the point where an index's measured color
// would, as luminance Y and the color differences P and Q, read as a color of the canonical palette's space. The
// coefficients invert that palette's conversion, BT.601 with VICE's factory 125% contrast and 125% saturation.
const FULL_COLOR = (() => {
  const contrast = 1250 / 1000;
  const saturation = 1250 / 1000;
  const [kr, kg, kb] = [0.299, 0.587, 0.114];
  const p = contrast * 1.772 * saturation;
  const q = contrast * 1.402 * saturation;
  return Object.freeze({
    yR: f(kr / contrast), yG: f(kg / contrast), yB: f(kb / contrast),
    pR: f(-kr / p), pG: f(-kg / p), pB: f((1 - kb) / p),
    qR: f((1 - kr) / q), qG: f(-kg / q), qB: f(-kb / q),
  });
})();

// The color of a pixel's red, green and blue bytes, its sums in this order without fused multiply-adds.
export function fullColorLineColor(r, g, b) {
  const k = FULL_COLOR;
  return {
    y: f(f(f(k.yR * r) + f(k.yG * g)) + f(k.yB * b)),
    p: f(f(f(k.pR * r) + f(k.pG * g)) + f(k.pB * b)),
    q: f(f(f(k.qR * r) + f(k.qG * g)) + f(k.qB * b)),
  };
}

const fullColorPictures = new WeakMap();

// A full-color picture's distinct colors as table entries, black first, which the cleared lines around the frame
// read as they read index 0, and each pixel's entry. The picture's bytes are premultiplied RGBA; alpha is ignored.
// Kept for each picture, whose bytes do not change.
export function fullColorEntries(picture) {
  let result = fullColorPictures.get(picture);
  if (!result) {
    result = Object.freeze(entriesOf(picture));
    fullColorPictures.set(picture, result);
  }
  return result;
}

function entriesOf({ width, height, rgba }) {
  const entries = new Uint32Array(width * height);
  const entryOfColor = new Map([[0, 0]]);
  const colors = [fullColorLineColor(0, 0, 0)];
  for (let i = 0, o = 0; i < entries.length; i++, o += 4) {
    const key = rgba[o] | (rgba[o + 1] << 8) | (rgba[o + 2] << 16);
    let entry = entryOfColor.get(key);
    if (entry === undefined) {
      entry = colors.length;
      entryOfColor.set(key, entry);
      colors.push(fullColorLineColor(rgba[o], rgba[o + 1], rgba[o + 2]));
    }
    entries[i] = entry;
  }
  return { entries, colors };
}

// Values derived from one settings change; settings are VICE resource integers. The WebGL renderer uploads them. With
// fullColor, the entries are a full-color picture's colors rather than the model's sixteen, each the same on both
// line kinds, so the odd-line chroma equals the even-line chroma; the odd-line gain still applies.
export function makeTables(s, fullColor = null) {
  const chromaScale = f(f(s.saturation * F("0.256")) * F("1.75"));
  const tint = truncated(f(f(s.tint * F("0.025")) - 25));
  const ws = Math.trunc((64 * s.blur) / 1000) | 0;
  const oddLineGain = truncated(f(f(f(s.oddLineOffset * F("0.00075")) + F("0.25")) * 32));
  const { even, odd } = fullColor ? { even: fullColor, odd: null } : LINES[s.model];
  const luma = Int32Array.from(even, (c) => truncated(f(c.y * 256)));
  const curve = toneCurve(s);
  const picture = new Uint8Array(768);
  for (let k = -256; k <= 511; k++) {
    picture[k + 256] = Math.min(255, truncated(curve.g(k)));
  }
  const between = new Uint8Array(1536);
  for (let n = -512; n <= 1023; n++) {
    between[n + 512] = Math.min(255, truncated(f(curve.g(f(n / 2)) * curve.shade)));
  }
  const evenU = Int32Array.from(even, (c) => truncated(f(c.p * chromaScale)));
  const evenV = Int32Array.from(even, (c) => truncated(f(f(c.q + tint) * chromaScale)));
  return {
    chromaScale,
    tint,
    sideWeight: ws,
    centerWeight: (255 - 2 * ws) | 0,
    side: luma.map((l) => Math.imul(l, ws)),
    center: luma.map((l) => Math.imul(l, (255 - 2 * ws) | 0)),
    evenU,
    evenV,
    oddU: odd ? Int32Array.from(odd, (c) => (0 - truncated(f(c.p * chromaScale))) | 0) : evenU,
    oddV: odd ? Int32Array.from(odd, (c) => (0 - truncated(f(f(c.q - tint) * chromaScale))) | 0) : evenV,
    oddLineGain,
    picture,
    between,
  };
}

// The raster line VICE shows an image's first row on: line 16 for its normal-border screen (384x272), line 8 for
// its full-border screen (408x293), and line 51, the display window's first line, for anything else.
export function firstRasterLine(width, height) {
  if (width === 384 && height === 272) return 16;
  if (width === 408 && height === 293) return 8;
  return 51;
}

// VICE's double-size CRT output, 2W x 2H opaque RGBA: each source pixel becomes two output columns, and each source
// line a picture row followed by a between-line row. `settings` holds VICE resource integers and the model. A picture
// with rgba bytes is in its own colors, which enter the filter as fullColorLineColor describes, on the raster lines an
// indexed image of its size lies on; the model has no effect on it.
export function renderVICEFrame(picture, settings, rasterLine = firstRasterLine(picture.width, picture.height)) {
  const { width, height } = picture;
  const fullColor = picture.rgba ? fullColorEntries(picture) : null;
  const t = makeTables(settings, fullColor?.colors);
  const isOdd = (y) => ((rasterLine + y) & 1) !== 0;

  // VICE's draw buffer: rows back to back, so pixels beyond a row's ends are the adjacent rows', with two lines of
  // entry 0 before and after for the raster lines VICE clears and does not draw, and two more entries beyond those,
  // which the filter reaches on a frame one pixel wide. Entry 0 is index 0, or a full-color picture's black.
  const margin = 2 * width + 2;
  const pixels = new (fullColor ? Uint32Array : Uint8Array)(width * height + 2 * margin);
  if (fullColor) {
    pixels.set(fullColor.entries, margin);
  } else {
    for (let i = 0; i < picture.indices.length; i++) pixels[margin + i] = Math.min(picture.indices[i], 15);
  }
  const start = (y) => (y + 2) * width + 2;

  const outputWidth = 2 * width;
  const rgba = new Uint8ClampedArray(outputWidth * 2 * height * 4);
  const luma = new Int32Array(width + 1);
  const u = new Int32Array(width + 1);
  const v = new Int32Array(width + 1);

  // The 4-pixel chroma sums of one row for columns 0...W, using that row's parity tables.
  function chromaSums(y, odd, sumU, sumV) {
    const uTable = odd ? t.oddU : t.evenU;
    const vTable = odd ? t.oddV : t.evenV;
    const s0 = start(y);
    for (let x = 0; x <= width; x++) {
      let a = 0;
      let b = 0;
      for (let k = s0 + x - 2; k <= s0 + x + 1; k++) {
        a = (a + uTable[pixels[k]]) | 0;
        b = (b + vTable[pixels[k]]) | 0;
      }
      sumU[x] = a;
      sumV[x] = b;
    }
  }

  // The channel values of one source row at every output column.
  function channelRow(y, sumU, sumV, previousU, previousV, odd, row) {
    const s0 = start(y);
    const q = odd ? t.oddLineGain : 32;
    for (let x = 0; x <= width; x++) {
      luma[x] =
        (((t.side[pixels[s0 + x - 1]] + t.center[pixels[s0 + x]]) | 0) + t.side[pixels[s0 + x + 1]]) | 0;
      u[x] = Math.imul((sumU[x] + previousU[x]) | 0, q);
      v[x] = settings.uOnlyDelayLine
        ? Math.imul((sumV[x] + sumV[x]) | 0, q)
        : Math.imul((sumV[x] + previousV[x]) | 0, q);
    }
    // Two samples per column, the second the floor mean of this column and the next.
    for (let j = 0; j < outputWidth; j++) {
      const x = j >> 1;
      let L, U, V;
      if ((j & 1) === 0) {
        L = luma[x];
        U = u[x];
        V = v[x];
      } else {
        L = ((luma[x] + luma[x + 1]) | 0) >> 1;
        U = ((u[x] + u[x + 1]) | 0) >> 1;
        V = ((v[x] + v[x + 1]) | 0) >> 1;
      }
      row.r[j] = wrap16(((L + V) | 0) >> 16);
      row.b[j] = wrap16(((L + U) | 0) >> 16);
      row.g[j] = wrap16(((L - (((Math.imul(50, U) + Math.imul(130, V)) | 0) >> 8)) | 0) >> 16);
    }
  }

  function writeRows(y, current, next) {
    let o = 2 * y * outputWidth * 4;
    for (let j = 0; j < outputWidth; j++, o += 4) {
      rgba[o] = t.picture[clamp(current.r[j], -256, 511) + 256];
      rgba[o + 1] = t.picture[clamp(current.g[j], -256, 511) + 256];
      rgba[o + 2] = t.picture[clamp(current.b[j], -256, 511) + 256];
      rgba[o + 3] = 255;
    }
    for (let j = 0; j < outputWidth; j++, o += 4) {
      rgba[o] = t.between[clamp((current.r[j] + next.r[j]) | 0, -512, 1023) + 512];
      rgba[o + 1] = t.between[clamp((current.g[j] + next.g[j]) | 0, -512, 1023) + 512];
      rgba[o + 2] = t.between[clamp((current.b[j] + next.b[j]) | 0, -512, 1023) + 512];
      rgba[o + 3] = 255;
    }
  }

  const sums = () => new Int32Array(width + 1);
  const channels = () => ({
    r: new Int32Array(outputWidth),
    g: new Int32Array(outputWidth),
    b: new Int32Array(outputWidth),
  });
  let previousU = sums();
  let previousV = sums();
  let currentU = sums();
  let currentV = sums();
  // Row 0's previous-row sums come from the raster line above the frame; on raster line 0, from row 0 itself.
  chromaSums(rasterLine > 0 ? -1 : 0, isOdd(-1), previousU, previousV);

  let current = channels();
  let next = channels();
  for (let y = 0; y <= height; y++) {
    const odd = isOdd(y);
    if (y < height) {
      chromaSums(y, odd, currentU, currentV);
      channelRow(y, currentU, currentV, previousU, previousV, odd, next);
      [previousU, currentU] = [currentU, previousU];
      [previousV, currentV] = [currentV, previousV];
    } else {
      // The row after the last repeats the last row with the next raster line's tables and gain, using the last
      // row's own sums as its previous-row sums.
      chromaSums(y - 1, odd, currentU, currentV);
      channelRow(y - 1, currentU, currentV, previousU, previousV, odd, next);
    }
    if (y > 0) writeRows(y - 1, current, next);
    [current, next] = [next, current];
  }
  return { width: outputWidth, height: 2 * height, rgba };
}

// Int32(Int16(truncatingIfNeeded:)).
function wrap16(value) {
  return (value << 16) >> 16;
}

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}
