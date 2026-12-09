// The values CRT-Geom Deluxe's passes take from the settings and the picture's size, as CRTGeomDeluxeParameters and
// CRTGeomDeluxeColorAdjustment compute them in float32. Both browser renderers take them from here.

const f = Math.fround;

// Swift's Float.pi, which is rounded toward zero.
export const FLOAT_PI = 3.141592502593994;

// Each byte's unit value, as an eight-bit texture reads it.
export const UNIT = Float32Array.from({ length: 256 }, (_, v) => f(v / 255));

// Round half to even, for the non-negative values the passes round.
export function roundEven(value) {
  const rounded = Math.round(value);
  return rounded - value === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded;
}

// A unit value written to an eight-bit texture: clamped, rounded to the nearest byte, and 0 for not a number.
export function byte(value) {
  if (!(value > 0)) return 0;
  if (!(value < 1)) return 255;
  return roundEven(f(value * 255));
}

// The settings as the shader's float32 parameters, with the flat picture's overscan.
export function crtGeomDeluxeParameters(settings) {
  return {
    radius: f(settings.radius),
    tubeGamma: f(settings.crtGamma),
    spotSize: f(settings.spotSize),
    spotGrowth: f(settings.spotGrowth),
    maskStrength: f(settings.maskStrength),
    maskBrightBoost: f(settings.maskBrightBoost),
    halation: f(settings.halation),
    blurWidth: f(settings.blurWidth),
    rasterBloom: f(settings.rasterBloom),
    overscan: 1,
  };
}

// MAME's screen brightness and contrast, through a byte table per channel, then the saturation of MAME's HLSL color
// pass, with eight bits per channel after each. Null when every color stays as it is.
export function colorAdjustment(settings) {
  // MAME's sliders hold thousandths, which `float(newval) * 0.001F` turns into the screen's settings.
  const brightness = f(f(Math.round(settings.brightness * 1000)) * f(0.001));
  const contrast = f(f(Math.round(settings.contrast * 1000)) * f(0.001));
  let levels = null;
  if (brightness !== 1 || contrast !== 1) {
    const step = f(1 / 255);
    levels = Uint8Array.from({ length: 256 }, (_, value) => {
      const unit = f(value * step);
      const adjusted = Math.min(Math.max(f(f(f(unit * contrast) + brightness) - 1), 0), 1);
      return Math.trunc(f(adjusted * 255));
    });
  }
  const saturation = settings.saturation === 1 ? null : f(settings.saturation);
  if (!levels && saturation === null) return null;
  const [kr, kg, kb] = [f(0.299), f(0.587), f(0.114)];
  return (r, g, b, target, offset) => {
    if (levels) [r, g, b] = [levels[r], levels[g], levels[b]];
    if (saturation === null) {
      target[offset] = r;
      target[offset + 1] = g;
      target[offset + 2] = b;
      return;
    }
    const [red, green, blue] = [UNIT[r], UNIT[g], UNIT[b]];
    const grey = f(f(f(red * kr) + f(green * kg)) + f(blue * kb));
    target[offset] = byte(f(grey + f(f(red - grey) * saturation)));
    target[offset + 1] = byte(f(grey + f(f(green - grey) * saturation)));
    target[offset + 2] = byte(f(grey + f(f(blue - grey) * saturation)));
  };
}

// The horizontal low-pass filter's center tap and its taps 1 to 7 pixels away on either side, or null for a picture
// narrower than 960 pixels, below which the entire transition is above Nyquist.
export function lowpassTaps(width) {
  if (width < 960) return null;
  const halfCutoff = f(500 / width);
  const halfTransition = f(40 / width);
  const start = f(halfCutoff - f(0.5 * halfTransition));
  const end = f(halfCutoff + f(0.5 * halfTransition));
  const overNyquist = Math.max(0, f(end - 0.5));
  const taps = [f(f(end + start) - f(f(overNyquist * overNyquist) / f(end - start)))];
  const twoPi = f(2 * FLOAT_PI);
  for (let offset = 1; offset <= 7; offset++) {
    const angle = f(twoPi * offset);
    const difference = f(f(Math.cos(f(angle * start))) - f(Math.cos(f(angle * Math.min(end, 0.5)))));
    taps.push(f(f(2 * difference) / f(f(angle * angle) * f(end - start))));
  }
  return Float32Array.from(taps);
}

// The halation blur's nine taps along each axis, then their normalization: the Gaussian is blurWidth / 320 of the
// tube's width wide, so the vertical one is scaled by the tube's 0.75 aspect.
export function gaussianTaps(width, height, blurWidth) {
  return [f(width), f(f(height) / f(0.75))].map((extent) => {
    const radius = f(f(blurWidth * extent) / 320);
    const taps = Array.from({ length: 9 }, (_, i) => f(Math.exp(f(f(-(i * i) / radius) / radius))));
    let sum = 0;
    for (let i = 1; i <= 8; i++) sum = f(sum + taps[i]);
    taps.push(f(1 / f(1 + f(2 * sum))));
    return Float32Array.from(taps);
  });
}

// The sizes of the 8x8 averaging passes that reduce the picture to one pixel, with each pass's gain: 1, except for
// the last, which turns the sums of the partial blocks along the edges into the picture's mean.
export function reductions(width, height) {
  const passes = [];
  let reducedWidth = width;
  let reducedHeight = height;
  let normalization = f(1 / (width * height));
  do {
    reducedWidth = Math.trunc((reducedWidth + 7) / 8);
    reducedHeight = Math.trunc((reducedHeight + 7) / 8);
    normalization = f(normalization * 64);
    const last = reducedWidth === 1 && reducedHeight === 1;
    passes.push({ width: reducedWidth, height: reducedHeight, gain: last ? normalization : 1 });
  } while (reducedWidth > 1 || reducedHeight > 1);
  return passes;
}

// The phosphor pass as two byte tables: a held frame's light with its phosphors' afterglow, the blue channel's with
// its stored age bits cleared.
export function phosphorTables(gamma) {
  const inverse = f(1 / gamma);
  const decay = f(0.04);
  const light = (color, previous) =>
    byte(f(Math.pow(f(f(Math.pow(color, gamma)) + f(decay * f(Math.pow(previous, gamma)))), inverse)));
  return {
    redGreen: Uint8Array.from({ length: 256 }, (_, v) => light(UNIT[v], UNIT[v])),
    blue: Uint8Array.from({ length: 256 }, (_, v) => light(UNIT[v], UNIT[v & 252])),
  };
}

// Each byte's light at the tube's gamma, which the halation blur sums.
export function lightTable(gamma) {
  return Float32Array.from(UNIT, (unit) => f(Math.pow(unit, gamma)));
}
