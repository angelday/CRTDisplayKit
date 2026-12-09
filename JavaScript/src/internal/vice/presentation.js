// VICE's GTK3 window presentation of a double-size frame, as VICEPresentation
// computes it: aspect mode, centered image with its texture inset, and the
// Mitchell-Netravali bicubic filter applied separably in float32.

const f = Math.fround;

export const PAL_PIXEL_ASPECT = Math.fround(0.93650794);

// VICE's window drawing area, in points, for a texture at an output scale: the texture's size times scale / 2, with
// the width multiplied by the pixel aspect, the PAL C64's or a picture's own, and rounded up in true mode.
export function windowSize(textureWidth, textureHeight, scale, aspectMode, pixelAspect = PAL_PIXEL_ASPECT) {
  const width = Math.trunc((textureWidth * scale) / 2);
  const height = Math.trunc((textureHeight * scale) / 2);
  if (aspectMode === "off") {
    return { width, height };
  }
  return { width: Math.ceil(f(width * pixelAspect)), height };
}

// The device pixel columns or rows whose centers lie inside [start, end).
function centers(start, end, limit) {
  const first = Math.min(limit, Math.max(0, Math.ceil(f(start - 0.5))));
  const last = Math.min(limit, Math.max(first, Math.ceil(f(end - 0.5))));
  return { first, count: last - first };
}

// Where the frame lands in a view of viewWidth x viewHeight points with deviceScale device pixels per point, and which
// texel coordinate each device pixel samples.
function geometry(textureWidth, textureHeight, viewWidth, viewHeight, aspectMode, deviceScale, pixelAspect) {
  const deviceWidth = viewWidth * deviceScale;
  const deviceHeight = viewHeight * deviceScale;
  const viewAspect = f(viewWidth / viewHeight);
  const aspect = f(f(textureWidth / textureHeight) * pixelAspect);
  let sx = 1;
  let sy = 1;
  if (aspectMode === "true") {
    if (aspect < viewAspect) {
      sx = f(aspect / viewAspect);
    } else {
      sy = f(viewAspect / aspect);
    }
  }
  const x0 = f(f(deviceWidth * f(1 - sx)) / 2);
  const x1 = f(f(deviceWidth * f(1 + sx)) / 2);
  const y0 = f(f(deviceHeight * f(1 - sy)) / 2);
  const y1 = f(f(deviceHeight * f(1 + sy)) / 2);
  // Image edges sample half a point, not half a device pixel, inside the texture edges.
  const coordinate = (center, start, end, points, texels) => {
    const t = f(f(center - start) / f(end - start));
    return f(f(f(0.5 + f(t * (points - 1))) / points) * texels);
  };
  return {
    width: deviceWidth,
    height: deviceHeight,
    columns: centers(x0, x1, deviceWidth),
    rows: centers(y0, y1, deviceHeight),
    textureX: (x) => coordinate(f(x + 0.5), x0, x1, viewWidth, textureWidth),
    textureY: (y) => coordinate(f(y + 0.5), y0, y1, viewHeight, textureHeight),
  };
}

const B = f(1 / 3);
const C = f(1 / 3);
const NEAR = [f(f(12 - f(9 * B)) - f(6 * C)), f(f(-18 + f(12 * B)) + f(6 * C)), f(6 - f(2 * B))];
const FAR = [f(-B - f(6 * C)), f(f(6 * B) + f(30 * C)), f(f(-12 * B) - f(48 * C)), f(f(8 * B) + f(24 * C))];

// The Mitchell-Netravali cubic with B = C = 1/3.
function mitchellNetravali(x) {
  const ax = Math.abs(x);
  if (ax < 1) {
    return f(f(f(f(f(f(NEAR[0] * ax) * ax) * ax) + f(f(NEAR[1] * ax) * ax)) + NEAR[2]) / 6);
  }
  if (ax < 2) {
    const cubic = f(f(f(FAR[0] * ax) * ax) * ax);
    return f(f(f(f(cubic + f(f(FAR[1] * ax) * ax)) + f(FAR[2] * ax)) + FAR[3]) / 6);
  }
  return 0;
}

// The four texels and normalized weights each output position samples along one axis: texels n - 2 through n + 1
// with n = floor(p + 0.5), clamped to the texture.
function taps(coordinates, texels) {
  const index = new Int32Array(coordinates.length * 4);
  const weight = new Float32Array(coordinates.length * 4);
  coordinates.forEach((p, c) => {
    const shifted = f(p + 0.5);
    const n = Math.floor(shifted);
    const fraction = f(shifted - n);
    const w = [
      mitchellNetravali(f(fraction + 1)),
      mitchellNetravali(fraction),
      mitchellNetravali(f(1 - fraction)),
      mitchellNetravali(f(2 - fraction)),
    ];
    const sum = f(f(f(w[0] + w[1]) + w[2]) + w[3]);
    for (let k = 0; k < 4; k++) {
      index[c * 4 + k] = Math.min(Math.max(n - 2 + k, 0), texels - 1);
      weight[c * 4 + k] = f(w[k] / sum);
    }
  });
  return { index, weight };
}

// Byte values as float32 units, the inputs to the bicubic filter.
export const UNIT = Float32Array.from({ length: 256 }, (_, v) => f(v / 255));

function toByte(value) {
  return Math.round(f(255 * Math.min(1, Math.max(0, value))));
}

// Scale 2 with aspect off at one pixel per point shows the frame itself, unfiltered.
export function isUnfiltered(scale, aspectMode, deviceScale) {
  if (!Number.isSafeInteger(deviceScale) || deviceScale < 1) {
    throw new RangeError(`invalid device scale: ${deviceScale}`);
  }
  return scale === 2 && aspectMode === "off" && deviceScale === 1;
}

// The presentation of a frame of frame.width x frame.height texels: the output's size in device pixels, the columns
// and rows the image covers, and the four texels and weights each of those columns and rows samples. The CPU
// presentation and the WebGL one share them, so both filter with the same float32 values.
export function presentationTaps(frame, scale, aspectMode, deviceScale = 1, pixelAspect = PAL_PIXEL_ASPECT) {
  const view = windowSize(frame.width, frame.height, scale, aspectMode, pixelAspect);
  const g = geometry(frame.width, frame.height, view.width, view.height, aspectMode, deviceScale, pixelAspect);
  const { columns, rows } = g;
  const empty = columns.count === 0 || rows.count === 0;
  return {
    width: g.width,
    height: g.height,
    columns,
    rows,
    columnTaps: empty
      ? null
      : taps(Array.from({ length: columns.count }, (_, i) => g.textureX(columns.first + i)), frame.width),
    rowTaps: empty ? null : taps(Array.from({ length: rows.count }, (_, i) => g.textureY(rows.first + i)), frame.height),
  };
}

// Presents a double-size frame as VICE's window shows it at an output scale on a display with deviceScale device
// pixels per point, with the PAL C64's pixel aspect or a picture's own. VICE filters the frame directly into the
// device pixels, so the output has deviceScale times the window's size on each side. Scale 2 with aspect off at one
// pixel per point is the frame itself.
//
// VICE rounds its true-aspect window width up to whole points, so at device scales above one the outermost columns
// can fall outside the image, where VICE shows its window background. They are transparent here, as in the Swift
// renderers, so the page's background shows there; every other pixel is opaque.
export function presentVICEFrame(frame, scale, aspectMode, deviceScale = 1, pixelAspect = PAL_PIXEL_ASPECT) {
  if (isUnfiltered(scale, aspectMode, deviceScale)) {
    return frame;
  }
  const { width, height, columns, rows, columnTaps, rowTaps } =
    presentationTaps(frame, scale, aspectMode, deviceScale, pixelAspect);
  // Transparent until the image's pixels are written.
  const rgba = new Uint8ClampedArray(width * height * 4);
  if (columns.count === 0 || rows.count === 0) {
    return { width, height, rgba };
  }
  const imageWidth = columns.count;
  const source = frame.rgba;

  // Horizontal pass over every texture row into unit RGB values.
  const horizontal = new Float32Array(frame.height * imageWidth * 3);
  for (let y = 0; y < frame.height; y++) {
    const sourceRow = y * frame.width * 4;
    let o = y * imageWidth * 3;
    for (let j = 0; j < imageWidth; j++, o += 3) {
      let r = 0;
      let gr = 0;
      let b = 0;
      for (let k = j * 4; k < j * 4 + 4; k++) {
        const w = columnTaps.weight[k];
        const i = sourceRow + columnTaps.index[k] * 4;
        r = f(r + f(w * UNIT[source[i]]));
        gr = f(gr + f(w * UNIT[source[i + 1]]));
        b = f(b + f(w * UNIT[source[i + 2]]));
      }
      horizontal[o] = r;
      horizontal[o + 1] = gr;
      horizontal[o + 2] = b;
    }
  }

  // Vertical pass into the image's pixels.
  for (let row = 0; row < rows.count; row++) {
    let o = ((rows.first + row) * width + columns.first) * 4;
    for (let x = 0; x < imageWidth; x++, o += 4) {
      let r = 0;
      let gr = 0;
      let b = 0;
      for (let k = row * 4; k < row * 4 + 4; k++) {
        const w = rowTaps.weight[k];
        const i = (rowTaps.index[k] * imageWidth + x) * 3;
        r = f(r + f(w * horizontal[i]));
        gr = f(gr + f(w * horizontal[i + 1]));
        b = f(b + f(w * horizontal[i + 2]));
      }
      rgba[o] = toByte(r);
      rgba[o + 1] = toByte(gr);
      rgba[o + 2] = toByte(b);
      rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}
