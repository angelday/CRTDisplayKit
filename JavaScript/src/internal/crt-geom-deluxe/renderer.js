// MAME 0.289's CRT-Geom Deluxe preset on the CPU, as CRTGeomDeluxeRenderer draws it: the passes of the shader in the
// same order, with the same float32 arithmetic through Math.fround, and with eight bits per channel between passes, as
// the GPU's textures keep. It is what readback and export report, and the reference the WebGL renderer is checked
// against. It agrees with the Swift renderer within the tolerance its vectors state, since the platforms' sine,
// cosine, power and exponential functions may round differently.
import { CANONICAL_PALETTE } from "../import.js";
import {
  FLOAT_PI,
  UNIT,
  byte,
  colorAdjustment,
  crtGeomDeluxeParameters,
  gaussianTaps,
  lightTable,
  lowpassTaps,
  phosphorTables,
  reductions,
  roundEven,
} from "./parameters.js";

const f = Math.fround;
const LARGEST_FRACTION = f(1 - 2 ** -24);

// IEEE maximum and minimum, which return the number when the other operand is not one, as Swift's Float.maximum and
// Float.minimum do.
const maximum = (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.max(a, b));
const minimum = (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.min(a, b));
const clamp = (value) => minimum(maximum(value, 0), 1);
// SIMD pointwiseMin: the second operand when it is smaller.
const smaller = (a, b) => (b < a ? b : a);

// The picture as the input texture holds it: C64 indices through the canonical palette, or a full-color picture's
// premultiplied bytes, through the color adjustment. RGB bytes, row by row.
export function inputPlane(picture, settings) {
  const { width, height } = picture;
  const adjust = colorAdjustment(settings);
  const rgb = new Uint8Array(width * height * 3);
  if (picture.rgba) {
    const { rgba } = picture;
    for (let i = 0, o = 0; o < rgb.length; i += 4, o += 3) {
      if (adjust) adjust(rgba[i], rgba[i + 1], rgba[i + 2], rgb, o);
      else [rgb[o], rgb[o + 1], rgb[o + 2]] = [rgba[i], rgba[i + 1], rgba[i + 2]];
    }
  } else {
    const palette = new Uint8Array(48);
    CANONICAL_PALETTE.forEach(({ r, g, b }, index) => {
      if (adjust) adjust(r, g, b, palette, index * 3);
      else palette.set([r, g, b], index * 3);
    });
    for (let i = 0, o = 0; i < picture.indices.length; i++, o += 3) {
      const entry = picture.indices[i] * 3;
      rgb[o] = palette[entry];
      rgb[o + 1] = palette[entry + 1];
      rgb[o + 2] = palette[entry + 2];
    }
  }
  return { width, height, rgb };
}

// The canonical palette through the color adjustment: the sixteen colors the renderer draws C64 indices in without
// its CRT effects.
export function crtGeomDeluxeDisplayPalette(settings) {
  const plane = inputPlane({ width: 16, height: 1, indices: Uint8Array.from({ length: 16 }, (_, i) => i) }, settings);
  return Array.from({ length: 16 }, (_, i) => ({ r: plane.rgb[i * 3], g: plane.rgb[i * 3 + 1], b: plane.rgb[i * 3 + 2] }));
}

// The horizontal low-pass filter, with black beyond the picture's sides.
function lowpass({ width, height, rgb }, taps) {
  const output = new Uint8Array(rgb.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 3; channel++) {
        const value = (column) => (column < 0 || column >= width ? 0 : UNIT[rgb[(row + column) * 3 + channel]]);
        let color = f(value(x) * taps[0]);
        for (let offset = 1; offset <= 7; offset++) {
          color = f(color + f(value(x - offset) * taps[offset]));
          color = f(color + f(value(x + offset) * taps[offset]));
        }
        output[(row + x) * 3 + channel] = byte(color);
      }
    }
  }
  return { width, height, rgb: output };
}

// The 8x8 averaging passes down to one pixel: the picture's mean brightness. Each pass sums the bytes of 8x8 blocks
// exactly and rounds their scaled sum half to even.
function meanBrightness(plane) {
  let level = plane;
  for (const reduction of reductions(plane.width, plane.height)) {
    const input = level;
    const scale = f(reduction.gain / 64);
    const output = new Uint8Array(reduction.width * reduction.height * 3);
    for (let y = 0; y < reduction.height; y++) {
      for (let x = 0; x < reduction.width; x++) {
        for (let channel = 0; channel < 3; channel++) {
          let sum = 0;
          for (let sourceY = y * 8; sourceY < Math.min(y * 8 + 8, input.height); sourceY++) {
            for (let sourceX = x * 8; sourceX < Math.min(x * 8 + 8, input.width); sourceX++) {
              sum += input.rgb[(sourceY * input.width + sourceX) * 3 + channel];
            }
          }
          const mean = roundEven(f(sum * scale));
          output[(y * reduction.width + x) * 3 + channel] = Math.min(mean, 255);
        }
      }
    }
    level = { width: reduction.width, height: reduction.height, rgb: output };
  }
  return f(f(f(UNIT[level.rgb[0]] + UNIT[level.rgb[1]]) + UNIT[level.rgb[2]]) / 3);
}

// A held frame's light with its phosphors' afterglow.
function phosphor({ width, height, rgb }, gamma) {
  const { redGreen, blue } = phosphorTables(gamma);
  const output = new Uint8Array(rgb.length);
  for (let o = 0; o < rgb.length; o += 3) {
    output[o] = redGreen[rgb[o]];
    output[o + 1] = redGreen[rgb[o + 1]];
    output[o + 2] = blue[rgb[o + 2]];
  }
  return { width, height, rgb: output };
}

// The halation blur along one axis, in linear light, repeating the edge pixels.
function gaussian({ width, height, rgb }, vertical, taps, gamma) {
  const light = lightTable(gamma);
  const inverse = f(1 / gamma);
  const output = new Uint8Array(rgb.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let offset = -8; offset <= 8; offset++) {
          const sourceX = vertical ? x : Math.min(Math.max(x + offset, 0), width - 1);
          const sourceY = vertical ? Math.min(Math.max(y + offset, 0), height - 1) : y;
          sum = f(sum + f(light[rgb[(sourceY * width + sourceX) * 3 + channel]] * taps[Math.abs(offset)]));
        }
        output[(y * width + x) * 3 + channel] = byte(f(Math.pow(f(sum * taps[9]), inverse)));
      }
    }
  }
  return { width, height, rgb: output };
}

// Each picture's source-sized passes for the settings they depend on, the colors, the tube's gamma, and the blur's
// width, so the other sliders and the output change only the final pass.
const planeCache = new WeakMap();

// The source-sized passes: the picture as the final pass samples it, its blurred glow, and its mean brightness, with
// the final pass's parameters.
export function crtGeomDeluxePlanes(picture, settings) {
  const parameters = crtGeomDeluxeParameters(settings);
  const key = JSON.stringify([settings.brightness, settings.contrast, settings.saturation, settings.crtGamma, settings.blurWidth]);
  let cached = planeCache.get(picture);
  if (cached?.key !== key) {
    const gamma = parameters.tubeGamma;
    const input = inputPlane(picture, settings);
    const taps = lowpassTaps(input.width);
    const signal = taps ? lowpass(input, taps) : input;
    const [horizontalTaps, verticalTaps] = gaussianTaps(input.width, input.height, parameters.blurWidth);
    const image = phosphor(signal, gamma);
    const blur = gaussian(gaussian(image, false, horizontalTaps, gamma), true, verticalTaps, gamma);
    cached = { key, image, blur, meanBrightness: meanBrightness(signal) };
    planeCache.set(picture, cached);
  }
  return { parameters, image: cached.image, blur: cached.blur, meanBrightness: cached.meanBrightness };
}

const VIEW_DISTANCE = 2;
const TUBE_ASPECT_Y = f(0.75);

function projectTube(u, v, radius) {
  const r = maximum(f(Math.sqrt(f(f(u * u) + f(v * v)))), f(1e-5));
  const k = f(f(Math.sin(f(r / radius))) / r);
  const z = f(1 - f(Math.cos(f(r / radius))));
  const d = f(f(VIEW_DISTANCE / radius) + z);
  return [f(f(VIEW_DISTANCE * f(u * k)) / d), f(f(VIEW_DISTANCE * f(v * k)) / d)];
}

// The constants of the final pass that the settings and the mean brightness fix for the whole picture.
export function finalPassConstants(parameters, meanBrightness) {
  const rasterBloom = f(1 - f(parameters.rasterBloom * f(meanBrightness - 0.5)));
  const edgeX = projectTube(0.5, 0, parameters.radius)[0];
  const edgeY = projectTube(0, f(0.5 * TUBE_ASPECT_Y), parameters.radius)[1];
  const spanX = f(f(2 * edgeX) / 1);
  const spanY = f(f(2 * edgeY) / TUBE_ASPECT_Y);
  const stretch = spanY >= spanX ? spanY : spanX;
  const maxWidth = f(parameters.spotSize + parameters.spotGrowth);
  const beamNorm = f(maxWidth / f(1 + f(Math.exp(f(-1 / f(maxWidth * maxWidth))))));
  return { rasterBloom, stretch, beamNorm };
}

// The tube's picture coordinates at an output pixel's center, before raster bloom; NaN off a curved tube.
function tubeCoordinates(x, y, width, height, curvature, parameters, stretch, out) {
  const u = f(f(x + 0.5) / width);
  const v = f(f(y + 0.5) / height);
  if (!curvature) {
    out[0] = f(f(f(u - 0.5) / parameters.overscan) + 0.5);
    out[1] = f(f(f(v - 0.5) / parameters.overscan) + 0.5);
    return;
  }
  const radius = parameters.radius;
  const distance = VIEW_DISTANCE;
  const xx = f(f(f(u - 0.5) * 1) * stretch);
  const xy = f(f(f(v - 0.5) * TUBE_ASPECT_Y) * stretch);
  const a = f(f(f(xx * xx) + f(xy * xy)) + f(distance * distance));
  const b = f(-2 * f(f(radius * distance) + f(distance * distance)));
  const c = f(f(distance * distance) + f(f(2 * radius) * distance));
  const t = f(f(f(-b) - f(Math.sqrt(f(f(b * b) - f(f(4 * a) * c))))) / f(2 * a));
  const sx = f(f(t * xx) / radius);
  const sy = f(f(t * xy) / radius);
  const r = maximum(Math.abs(f(radius * f(Math.acos(f(Math.sqrt(f(1 - f(f(sx * sx) + f(sy * sy))))))))), f(1e-5));
  const s = f(Math.sin(f(r / radius)));
  out[0] = f(f(f(f(sx * r) / s) / 1) + 0.5);
  out[1] = f(f(f(f(sy * r) / s) / TUBE_ASPECT_Y) + 0.5);
}

function roundedCorner(u, v) {
  const size = f(0.01);
  const dx = f(smaller(u, f(1 - u)) * 1);
  const dy = f(smaller(v, f(1 - v)) * TUBE_ASPECT_Y);
  const ix = f(size - smaller(dx, size));
  const iy = f(size - smaller(dy, size));
  return clamp(f(f(size - f(Math.sqrt(f(f(ix * ix) + f(iy * iy))))) * 1000));
}

function lanczosTap(phase) {
  const p = maximum(Math.abs(f(phase * FLOAT_PI)), f(1e-5));
  return f(f(f(2 * f(Math.sin(p))) * f(Math.sin(f(p * 0.5)))) / f(p * p));
}

// A raster coordinate's integer part, kept in range for coordinates far outside the picture.
const integer = (value) => Math.trunc(minimum(maximum(value, -1e6), 1e6));

// The final pass over every output pixel, at width x height: the beam, glow, mask, and tube. A fragment's fwidth
// differences its neighbors in a 2x2 quad, so the rows are shaded in pairs, from the tube coordinates of both rows,
// including the column past the right edge that an odd width leaves in the last quads.
export function renderCRTGeomDeluxeFrame({ parameters, image, blur, meanBrightness }, curvature, width, height) {
  const { rasterBloom, stretch, beamNorm } = finalPassConstants(parameters, meanBrightness);
  const gamma = parameters.tubeGamma;
  const { spotSize, spotGrowth, halation, maskStrength, maskBrightBoost } = parameters;
  const blurScale = f(parameters.blurWidth / 320);
  const maskFloor = f(1 - f(maskStrength * f(1 - maskBrightBoost)));
  const maskAverage = f(maskFloor + f(f(1 - maskFloor) * 0.5));
  const brightGain = f(maskAverage / 0.5);
  const darkGain = f(1 - maskStrength);
  const boost = f(maskStrength * maskBrightBoost);
  const encodeThreshold = f(0.0031308);
  const linearGain = f(12.92);
  const encodeGain = f(1.055);
  const encodeOffset = f(0.055);
  const encodeExponent = f(1 / f(2.4));
  const edgeCoefficient = f(0.1749);
  const imageWidth = image.width;
  const imageHeight = image.height;
  const rasterHeight = f(imageHeight);

  const rgba = new Uint8Array(width * height * 4).fill(255);
  const quadWidth = width + (width % 2);
  const tubeX = new Float32Array(quadWidth * 2);
  const tubeY = new Float32Array(quadWidth * 2);
  const rasterY = new Float32Array(quadWidth * 2);
  const point = [0, 0];
  const taps = [0, 0, 0, 0];
  const lines = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const color = [0, 0, 0];
  const glow = [0, 0, 0];

  // The four-tap scanline y in linear light, with black beyond the picture, into target.
  const scanline = (x, y, target) => {
    for (let channel = 0; channel < 3; channel++) {
      let sum = 0;
      for (let tap = 0; tap < 4; tap++) {
        const column = x - 1 + tap;
        const value =
          column >= 0 && y >= 0 && column < imageWidth && y < imageHeight
            ? UNIT[image.rgb[(y * imageWidth + column) * 3 + channel]]
            : 0;
        sum = tap === 0 ? f(value * taps[0]) : f(sum + f(value * taps[tap]));
      }
      target[channel] = f(Math.pow(clamp(sum), gamma));
    }
  };

  const beam = (distance, width) => {
    const offset = f(distance / width);
    return f(f(beamNorm * f(Math.exp(f(-offset * offset)))) / width);
  };

  // Three beam samples of one scanline across the output pixel's footprint.
  const oversampled = (line, step, value) => {
    const width = f(spotSize + f(spotGrowth * f(Math.pow(value, 3))));
    const sum = f(f(f(beam(line, width) + beam(f(line + step), width)) / 3) + f(beam(f(line - step), width) / 3));
    return f(value * sum);
  };

  const blurPixel = (x, y, channel) => UNIT[blur.rgb[(y * blur.width + x) * 3 + channel]];
  const index = (coordinate, count) => (coordinate <= 0 ? 0 : coordinate >= count - 1 ? count - 1 : Math.trunc(coordinate));

  const edge = (distance) => {
    const g = f(Math.exp(f(-distance * distance)));
    return f(f(f((distance < 0 ? -0.5 : 0.5) * f(Math.sqrt(f(1 - g)))) * f(1 + f(edgeCoefficient * g))) + 0.5);
  };

  const encoded = (value) =>
    value < encodeThreshold ? f(linearGain * value) : f(f(encodeGain * f(Math.pow(value, encodeExponent))) - encodeOffset);

  for (let top = 0; top < height; top += 2) {
    for (let row = 0; row < 2; row++) {
      for (let x = 0; x < quadWidth; x++) {
        const i = row * quadWidth + x;
        tubeCoordinates(x, top + row, width, height, curvature, parameters, stretch, point);
        tubeX[i] = point[0];
        tubeY[i] = point[1];
        rasterY[i] = f(f(f(f(point[1] - 0.5) * rasterBloom) + 0.5) * rasterHeight);
      }
    }
    for (let row = 0; row < 2 && top + row < height; row++) {
      for (let x = 0; x < width; x++) {
        const here = row * quadWidth + x;
        const left = row * quadWidth + (x & ~1);
        const across = f(rasterY[left + 1] - rasterY[left]);
        const down = f(rasterY[quadWidth + x] - rasterY[x]);
        const offset = ((top + row) * width + x) * 4;
        const tu = tubeX[here];
        const tv = tubeY[here];
        if (!Number.isFinite(tu) || !Number.isFinite(tv)) {
          rgba[offset] = 0;
          rgba[offset + 1] = 0;
          rgba[offset + 2] = 0;
          continue;
        }
        const footprint = f(f(Math.abs(across) + Math.abs(down)) / 3);

        // The pixel's color before the mask.
        const corner = roundedCorner(tu, tv);
        const u = f(f(f(tu - 0.5) * rasterBloom) + 0.5);
        const v = f(f(f(tv - 0.5) * rasterBloom) + 0.5);
        const rasterX = f(f(u * imageWidth) - 0.5);
        const rasterYHere = f(f(v * imageHeight) - 0);
        const flooredX = Math.floor(rasterX);
        const flooredY = Math.floor(rasterYHere);
        const fractionX = minimum(f(rasterX - flooredX), LARGEST_FRACTION);
        const fractionY = minimum(f(rasterYHere - flooredY), LARGEST_FRACTION);
        const sourceX = integer(flooredX);
        const sourceY = integer(flooredY);
        taps[0] = lanczosTap(f(1 + fractionX));
        taps[1] = lanczosTap(fractionX);
        taps[2] = lanczosTap(f(1 - fractionX));
        taps[3] = lanczosTap(f(2 - fractionX));
        const tapSum = f(f(f(taps[0] + taps[1]) + taps[2]) + taps[3]);
        for (let tap = 0; tap < 4; tap++) taps[tap] = f(taps[tap] / tapSum);
        const line = f(fractionY - 0.5);
        scanline(sourceX, sourceY, lines[0]);
        scanline(sourceX, sourceY - 1, lines[1]);
        scanline(sourceX, sourceY + 1, lines[2]);

        // The blurred glow, sampled bilinearly with the edge pixels repeated.
        const texelX = f(f(u * blur.width) - 0.5);
        const texelY = f(f(v * blur.height) - 0.5);
        const baseX = Math.floor(texelX);
        const baseY = Math.floor(texelY);
        const glowFractionX = f(texelX - baseX);
        const glowFractionY = f(texelY - baseY);
        const x0 = index(baseX, blur.width);
        const x1 = index(f(baseX + 1), blur.width);
        const y0 = index(baseY, blur.height);
        const y1 = index(f(baseY + 1), blur.height);

        const distanceX = f(f(smaller(u, f(1 - u)) * 1) / blurScale);
        const distanceY = f(f(smaller(v, f(1 - v)) * TUBE_ASPECT_Y) / blurScale);
        const edges = f(edge(distanceX) * edge(distanceY));
        const dim = f(corner * rasterBloom);

        for (let channel = 0; channel < 3; channel++) {
          let value = f(
            f(oversampled(line, footprint, lines[0][channel]) + oversampled(f(line + 1), footprint, lines[1][channel])) +
              oversampled(f(line - 1), footprint, lines[2][channel]),
          );
          const p00 = blurPixel(x0, y0, channel);
          const p10 = blurPixel(x1, y0, channel);
          const p01 = blurPixel(x0, y1, channel);
          const p11 = blurPixel(x1, y1, channel);
          const glowTop = f(p00 + f(f(p10 - p00) * glowFractionX));
          const glowBottom = f(p01 + f(f(p11 - p01) * glowFractionX));
          glow[channel] = f(Math.pow(f(glowTop + f(f(glowBottom - glowTop) * glowFractionY)), gamma));
          value = f(value + f(f(f(glow[channel] * edges) - value) * halation));
          color[channel] = f(value * dim);
        }

        // The aperture mask, then sRGB encoding.
        const even = (x & 1) === 0;
        for (let channel = 0; channel < 3; channel++) {
          const c = color[channel];
          const dark = f(f(darkGain * c) + f(f(boost * c) * c));
          const bright = f(f(brightGain * c) - f(f(f(1 / 0.5) - 1) * dark));
          const mask = (channel === 1) === even ? 0 : 1;
          rgba[offset + channel] = byte(encoded(f(dark + f(f(bright - dark) * mask))));
        }
      }
    }
  }
  return { width, height, rgba };
}

// Renders a picture at width x height output pixels: C64 indices, or a full-color picture's premultiplied rgba bytes.
// Every output pixel is opaque.
export function renderCRTGeomDeluxe(picture, settings, width, height) {
  return renderCRTGeomDeluxeFrame(crtGeomDeluxePlanes(picture, settings), settings.curvature, width, height);
}

// Display mode's frame on the CPU: width, height and rgba are the window at one pixel per point, which readback and
// export report, and device holds the same window at deviceScale device pixels per point for the canvas, which the
// final pass draws at that size. At a device scale above one, the one-pixel-per-point pixels are drawn when first read.
export function renderCRTGeomDeluxeDisplay(picture, { settings, width, height, deviceScale }) {
  const planes = crtGeomDeluxePlanes(picture, settings);
  if (deviceScale === 1) {
    return renderCRTGeomDeluxeFrame(planes, settings.curvature, width, height);
  }
  const device = renderCRTGeomDeluxeFrame(planes, settings.curvature, width * deviceScale, height * deviceScale);
  let points = null;
  return {
    width,
    height,
    device,
    get rgba() {
      points ??= renderCRTGeomDeluxeFrame(planes, settings.curvature, width, height);
      return points.rgba;
    },
  };
}
