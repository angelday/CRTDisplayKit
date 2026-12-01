// Draw indexed images through the CRT pipeline or a sharp palette-only preview.
import {
  createIndexedImage,
  normalizeSettings,
  outputDimensions,
  DEFAULT_OUTPUT,
} from "./contract.js";
import { createCanvasCore, createRGBPalette } from "./colodore-canvas-core.js";

function requireOptions(value, allowedKeys, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  for (const key of Object.keys(value)) {
    if (!allowedKeys.includes(key)) {
      throw new TypeError(`unknown ${label} key: ${key}`);
    }
  }
}

function outputCanvas(supplied) {
  if (supplied !== undefined) {
    // Use the canvas's own realm, allowing a real iframe-owned HTML canvas.
    const Canvas = supplied?.ownerDocument?.defaultView?.HTMLCanvasElement;
    if (!Canvas || !(supplied instanceof Canvas)) {
      throw new TypeError("canvas must be an HTMLCanvasElement");
    }
    return supplied;
  }
  if (typeof document === "undefined" || !document.createElement) {
    throw new Error("creating a Colodore renderer requires a browser document");
  }
  return document.createElement("canvas");
}

export function createColodoreRenderer(options = {}) {
  requireOptions(options, ["canvas"], "renderer options");
  let canvas = outputCanvas(options.canvas);
  let context = canvas.getContext("2d", { willReadFrequently: false });
  if (!context) {
    throw new Error("Colodore requires a Canvas 2D output context");
  }
  let core = null;
  let frame = null;
  let disposed = false;

  function requireActive() {
    if (disposed) {
      throw new Error("Colodore renderer is disposed");
    }
  }

  function render(input, options = {}) {
    requireActive();
    requireOptions(options, ["settings", "output", "aspectCorrection"], "render options");
    const image = createIndexedImage(input);
    const settings = normalizeSettings(options.settings);
    const output = options.output === undefined ? DEFAULT_OUTPUT : options.output;
    const size = outputDimensions(output, image, options.aspectCorrection);

    // Signal readback retains the original presentation pass topology. Validate
    // its scratch output too, before allocating or changing any canvas.
    if (output === "signal-rgb") {
      outputDimensions("3x", image, options.aspectCorrection);
    }

    // Only valid requests allocate scratch resources or alter output. The
    // existing core owns the source Canvas topology and filter operations.
    // Preserve the original drawing path. A readback-oriented context can
    // change interpolation, even though this API captures an owned byte frame.
    // Explicit false also prevents read-count-driven backing changes.
    core ??= createCanvasCore({ willReadFrequently: false });
    const stage = core.render(image, settings, output, options.aspectCorrection);
    const pixels = stage.getContext("2d").getImageData(0, 0, size.width, size.height);

    // Always reset output context state, including transforms, clipping, alpha,
    // and compositing. putImageData copies bytes without another resampling pass.
    canvas.width = size.width;
    canvas.height = size.height;
    context.putImageData(pixels, 0, 0);
    frame = pixels;
    return canvas;
  }

  function readback() {
    requireActive();
    if (!frame) {
      throw new Error("Colodore renderer has no rendered image");
    }
    // This returns the last generated frame, even if the caller later draws
    // onto its output canvas. Every readback owns independent RGBA bytes.
    return { width: frame.width, height: frame.height, rgba: new Uint8ClampedArray(frame.data) };
  }

  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    core?.dispose();
    core = null;
    frame = null;
    context = null;
    canvas = null;
    // Leave the output element, its dimensions, and last pixels with the caller.
  }

  return Object.freeze({ render, readback, dispose });
}

export function renderPixelFrame(input, options = {}) {
  requireOptions(
    options,
    ["settings", "output", "aspectCorrection", "transparentPixels"],
    "pixel render options",
  );
  const image = createIndexedImage(input),
    { output = DEFAULT_OUTPUT, transparentPixels } = options;
  const { width, height } = outputDimensions(output, image, options.aspectCorrection);
  return renderPixels(image, {
    palette: createRGBPalette(options.settings),
    width,
    height,
    transparentPixels,
  });
}

// Maps indices through a 16-color RGB palette at an output size, sampling source pixels nearest to each output
// pixel's center. Renderers supply their own palette and geometry.
export function renderPixels(input, { palette, width, height, transparentPixels }) {
  const image = createIndexedImage(input);
  if (transparentPixels !== undefined && transparentPixels.length !== image.indices.length) {
    throw new RangeError("pixel transparency mask must match the input raster");
  }
  const rowBytes = width * 4;
  const rgba = new Uint8ClampedArray(rowBytes * height);
  // Map indices through the palette without spatial CRT processing.
  // Sample output-pixel centers deterministically, including exact boundaries.
  for (let y = 0; y < height; y++) {
    const sourceY = Math.floor(((y + 0.5) * image.height) / height),
      row = y * rowBytes;
    for (let x = 0; x < width; x++) {
      const source = sourceY * image.width + Math.floor(((x + 0.5) * image.width) / width),
        target = row + x * 4;
      if (transparentPixels?.[source]) {
        continue;
      }
      const color = palette[image.indices[source]];
      rgba[target] = color[0];
      rgba[target + 1] = color[1];
      rgba[target + 2] = color[2];
      rgba[target + 3] = 255;
    }
  }
  return { width, height, rgba };
}
