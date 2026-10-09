// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createIndexedImage, normalizeSettings, outputDimensions} from "./contract.js";
import {createCanvasCore} from "./internal/colodore-canvas-core.js";

function requireOptions(value, allowedKeys, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  for (const key of Object.keys(value)) {
    if (!allowedKeys.includes(key)) throw new TypeError(`unknown ${label} key: ${key}`);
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
  let context = canvas.getContext("2d", {willReadFrequently: false});
  if (!context) throw new Error("Colodore requires a Canvas 2D output context");
  let core = null;
  let frame = null;
  let disposed = false;

  function requireActive() {
    if (disposed) throw new Error("Colodore renderer is disposed");
  }

  function render(input, options = {}) {
    requireActive();
    requireOptions(options, ["settings", "output"], "render options");
    const image = createIndexedImage(input);
    const settings = normalizeSettings(options.settings);
    const output = options.output === undefined ? "presentation-3x" : options.output;
    const size = outputDimensions(output, image);

    // Signal readback retains the original presentation pass topology. Validate
    // its scratch output too, before allocating or changing any canvas.
    if (output === "signal-rgb") outputDimensions("presentation-3x", image);

    // Only valid requests allocate scratch resources or alter output. The
    // existing core owns the source Canvas topology and filter operations.
    // Preserve the original drawing path. A readback-oriented context can
    // change interpolation, even though this API captures an owned byte frame.
    // Explicit false also prevents read-count-driven backing changes.
    core ??= createCanvasCore({willReadFrequently: false});
    const stage = core.render(image, settings, output);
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
    if (!frame) throw new Error("Colodore renderer has no rendered image");
    // This returns the last generated frame, even if the caller later draws
    // onto its output canvas. Every readback owns independent RGBA bytes.
    return {width: frame.width, height: frame.height,
      rgba: new Uint8ClampedArray(frame.data)};
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    core?.dispose();
    core = null;
    frame = null;
    context = null;
    canvas = null;
    // Leave the output element, its dimensions, and last pixels with the caller.
  }

  return Object.freeze({render, readback, dispose});
}
