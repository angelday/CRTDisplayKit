// Pixel aspects and the window both renderers draw a picture in, as CRTPixelAspect and VICERenderer.renderedSize
// compute them: VICE's window at 2x or 3x, at the picture's pixel aspect. Unlike the native library, a caller may give C64
// art another pixel aspect than the PAL C64's.
import { validateOutput } from "./contract.js";
import { PAL_PIXEL_ASPECT, windowSize } from "./vice/presentation.js";

const f = Math.fround;

// The pixel aspect presets, by the names the command-line tool takes, as float32 like the presentation geometry. The
// presets for other systems divide the square-pixel rate of a 240- or 288-line picture on a 4:3 tube by the mode's
// pixel clock; VGA's is 320x200 on a 4:3 monitor.
export const PIXEL_ASPECT_PRESETS = Object.freeze({
  square: 1,
  c64: PAL_PIXEL_ASPECT,
  "amiga-pal": f(7.375 / 7.09379),
  "amiga-ntsc": f(6 / 7),
  snes: f(8 / 7),
  "mega-drive": f(32 / 35),
  "neo-geo": f(45 / 44),
  vga: f(5 / 6),
});

// The default choice: the PAL C64's pixels for C64 art and square pixels for a picture in its own colors.
export const DEFAULT_PIXEL_ASPECT = "auto";

// The preset or number a kind of picture, "c64" or "rgb", is drawn at for a choice.
export function activePixelAspect(value, pictureKind) {
  return value !== "auto" ? value : pictureKind === "c64" ? "c64" : "square";
}

// "auto", a preset's name, or a width-over-height number from 1/4 to 4, as the float32 the geometry uses for a kind of
// picture.
export function pixelAspectValue(choice, pictureKind) {
  const value = activePixelAspect(choice, pictureKind);
  if (typeof value === "string" && Object.hasOwn(PIXEL_ASPECT_PRESETS, value)) {
    return PIXEL_ASPECT_PRESETS[value];
  }
  const aspect = typeof value === "number" ? f(value) : NaN;
  if (!Number.isFinite(aspect) || aspect < 0.25 || aspect > 4) {
    throw new RangeError(`pixel aspect must be auto, ${Object.keys(PIXEL_ASPECT_PRESETS).join(", ")}, or a number from 0.25 through 4`);
  }
  return aspect;
}

// VICE renders its CRT only at double size, so the outputs are scales 2 and 3 of its window.
export function outputScale(output) {
  return validateOutput(output) === "2x" ? 2 : 3;
}

// How a picture of width x height pixels is drawn at an output: the scale, VICE's aspect mode, the pixel aspect, and
// the window in CSS pixels. Aspect correction applies the pixel aspect; square pixels, or turning it off, present the
// picture with the aspect off.
export function outputGeometry(output, { width, height }, aspectCorrection, pixelAspect = PAL_PIXEL_ASPECT) {
  const scale = outputScale(output);
  const aspectMode = aspectCorrection && pixelAspect !== 1 ? "true" : "off";
  return { scale, aspectMode, pixelAspect, ...windowSize(2 * width, 2 * height, scale, aspectMode, pixelAspect) };
}
