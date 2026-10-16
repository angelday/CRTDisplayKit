// Original VIC-II renderer: Pepto, https://www.colodore.com/.
// Adapted from the pinned July 24, 2026 HTML by Jozsef Schaffer, 2026.
// Original source terms are unresolved; no GPL grant is asserted for that code.
// Project-owned integration scaffolding is GPL-2.0-or-later.
// See JavaScript/README.md#license.

import { createIndexedImage, normalizeSettings, outputDimensions } from "./contract.js";

// The fixed expert defaults and operation order are retained from the source.
const GAMMA_SOURCE = 2.8;
const GAMMA_TARGET = 2.2;
const PHASE = 0;
const HANOVER_PHASE = 360 / 16;
const SCANLINE_ALPHA = 1 / 3;
const SCANLINE_OFFSET = 256 / 4;
const CONTRAST_BOOST = 1 / 5;

function gamma(value) {
  value = Math.min(Math.max(value, 0), 255);
  let factor = Math.pow(255, 1 - GAMMA_SOURCE);
  value = Math.min(Math.max(factor * Math.pow(value, GAMMA_SOURCE), 0));
  factor = Math.pow(255, 1 - 1 / GAMMA_TARGET);
  return Math.min(Math.max(factor * Math.pow(value, 1 / GAMMA_TARGET), 0), 255);
}

function red(y, v) {
  return Math.min(Math.max(y + 1.14 * v, 0), 255);
}

function green(y, u, v) {
  return Math.min(Math.max(y - 0.396 * u - 0.581 * v, 0), 255);
}

function blue(y, u) {
  return Math.min(Math.max(y + 2.029 * u, 0), 255);
}

function luma(value) {
  return value * (256 / 32);
}

function angle(value, phase) {
  const factor = 360 / 16;
  const degree = Math.PI / 180;
  const rotate = factor / 2 + phase;
  return (value * factor + rotate) * degree;
}

function palettes(settings) {
  const con = settings.contrast / 100 + CONTRAST_BOOST;
  const sat = settings.saturation / 1.25;
  const bri = settings.brightness - 50;
  const lumas =
    settings.chipRevision === "vicii-first"
      ? [0, 32, 8, 24, 16, 16, 8, 24, 16, 8, 16, 8, 16, 24, 16, 24]
      : [0, 32, 10, 20, 12, 16, 8, 24, 12, 8, 16, 10, 15, 24, 15, 20];
  const angles = [
    undefined,
    undefined,
    4,
    4 + 8,
    2,
    2 + 8,
    7 + 8,
    7,
    5,
    6,
    4,
    undefined,
    undefined,
    2 + 8,
    7 + 8,
    undefined,
  ];
  const plain = [];
  const even = [];
  const odd = [];
  for (let i = 0; i < 16; i++) {
    let y = luma(lumas[i]);
    let u = 0;
    let v = 0;
    if (angles[i] !== undefined) {
      u = sat * Math.cos(angle(angles[i], PHASE));
      v = sat * Math.sin(angle(angles[i], PHASE));
    }
    y *= con;
    u *= con;
    v *= con;
    y += bri;
    plain[i] = [y, u, v];
  }
  const oddCos = Math.cos((HANOVER_PHASE * Math.PI) / 180);
  const oddSin = Math.sin((HANOVER_PHASE * Math.PI) / 180);
  for (let i = 0; i < plain.length; i++) {
    const [y, u, v] = plain[i];
    even[i] = [y, u * oddCos - v * oddSin, v * oddCos + u * oddSin];
    odd[i] = [y, u * oddCos - v * oddSin * -1, v * oddCos + u * oddSin * -1];
  }
  return { plain, even, odd };
}

export function createRGBPalette(settings = {}) {
  return palettes(normalizeSettings(settings)).plain.map(([y, u, v]) =>
    Uint8ClampedArray.of(
      Math.round(gamma(red(y, v))),
      Math.round(gamma(green(y, u, v))),
      Math.round(gamma(blue(y, u))),
    ),
  );
}

// The public wrapper owns its output; this core owns only scratch canvases.
export function createCanvasCore({ willReadFrequently = null } = {}) {
  function buffer(width, height) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext(
      "2d",
      willReadFrequently === null ? undefined : { willReadFrequently },
    );
    canvas.width = width;
    canvas.height = height;
    if (!context) {
      throw new Error("Colodore requires a Canvas 2D context");
    }
    return context;
  }

  const yContext = buffer(320, 200);
  const uContext = buffer(320, 200);
  const vContext = buffer(320, 200);
  const uScaled = buffer(160, 200);
  const vScaled = buffer(160, 200);
  const rgbContext = buffer(320, 200);
  const maskContext = buffer(320, 200);
  const maskScaled = buffer(320, 399);
  const display = buffer(300, 150);

  let disposed = false;

  function render(input, settingsInput, output, aspectCorrection = true) {
    if (disposed) {
      throw new Error("Colodore Canvas core is disposed");
    }
    // Invalid input cannot partially overwrite an earlier render.
    const image = createIndexedImage(input);
    const settings = normalizeSettings(settingsInput);
    const { width, height } = image;
    const size = outputDimensions(output === "signal-rgb" ? "3x" : output, image, aspectCorrection);
    // Resize only when geometry changes, preserving the original 320x200
    // context history. Every new raster fully replaces the previous buffers.
    for (const context of [yContext, uContext, vContext, rgbContext, maskContext]) {
      if (context.canvas.width !== width) {
        context.canvas.width = width;
      }
      if (context.canvas.height !== height) {
        context.canvas.height = height;
      }
    }
    for (const context of [uScaled, vScaled]) {
      if (context.canvas.height !== height) {
        context.canvas.height = height;
      }
    }
    if (maskScaled.canvas.width !== width) {
      maskScaled.canvas.width = width;
    }
    const palette = palettes(settings);
    const yData = yContext.createImageData(width, height);
    const maskData = maskContext.createImageData(width, height);
    let uData = uContext.createImageData(width, height);
    let vData = vContext.createImageData(width, height);
    const rgbData = rgbContext.createImageData(width, height);
    const chromaWidth = settings.chromaSubsampling ? Math.max(1, Math.floor(width / 2)) : width;

    // The source resets these widths on every render, clearing both buffers
    // and their context state before the self-copy delay-line operation.
    uScaled.canvas.width = chromaWidth;
    vScaled.canvas.width = chromaWidth;
    for (let row = 0; row < height; row++) {
      const linePalette = settings.hanoverBars
        ? row % 2 === 0
          ? palette.even
          : palette.odd
        : palette.plain;
      for (let column = 0; column < width; column++) {
        const color = linePalette[image.indices[row * width + column]];
        const offset = (row * width + column) * 4;
        yData.data[offset] = color[0];
        yData.data[offset + 3] = 255;
        if (settings.scanLines) {
          maskData.data[offset + 3] = 255 - color[0] + SCANLINE_OFFSET;
        }
        uData.data[offset + 1] = color[1] + 128;
        uData.data[offset + 3] = 255;
        vData.data[offset + 2] = color[2] + 128;
        vData.data[offset + 3] = 255;
      }
    }
    yContext.putImageData(yData, 0, 0);
    uContext.putImageData(uData, 0, 0);
    vContext.putImageData(vData, 0, 0);

    // Keep Canvas filtering and source-over rounding, rather than replacing
    // these draws with a mathematical filter or a different scaler.
    uScaled.drawImage(uContext.canvas, 0, 0, chromaWidth, height);
    vScaled.drawImage(vContext.canvas, 0, 0, chromaWidth, height);
    if (settings.delayLine) {
      uScaled.globalAlpha = 0.5;
      uScaled.drawImage(uScaled.canvas, 0, 1, chromaWidth, height);
      uScaled.globalAlpha = 1;
      if (settings.delayType === "full-chroma") {
        vScaled.globalAlpha = 0.5;
        vScaled.drawImage(vScaled.canvas, 0, 1, chromaWidth, height);
        vScaled.globalAlpha = 1;
      }
    }
    uContext.drawImage(uScaled.canvas, 0, 0, width, height);
    vContext.drawImage(vScaled.canvas, 0, 0, width, height);
    uData = uContext.getImageData(0, 0, width, height);
    vData = vContext.getImageData(0, 0, width, height);
    for (let offset = 0; offset < rgbData.data.length; offset += 4) {
      const y = Math.max(yData.data[offset], 0.000000000000000001);
      const u = uData.data[offset + 1] - 128;
      const v = vData.data[offset + 2] - 128;
      rgbData.data[offset] = gamma(red(y, v));
      rgbData.data[offset + 1] = gamma(green(y, u, v));
      rgbData.data[offset + 2] = gamma(blue(y, u));
      rgbData.data[offset + 3] = 255;
    }
    rgbContext.putImageData(rgbData, 0, 0);

    if (display.canvas.width !== size.width) {
      display.canvas.width = size.width;
    }
    if (display.canvas.height !== size.height) {
      display.canvas.height = size.height;
    }
    const shift = output === "2x" ? 0 : 1;
    display.drawImage(rgbContext.canvas, 0, (shift + 1) / -2, size.width, size.height + shift + 1);
    if (settings.scanLines) {
      maskContext.putImageData(maskData, 0, 0);
      if (maskScaled.canvas.height !== size.height) {
        maskScaled.canvas.height = size.height;
      }
      maskScaled.clearRect(0, 0, width, maskScaled.canvas.height);
      maskScaled.drawImage(
        maskContext.canvas,
        0,
        (shift + 1) / -2,
        width,
        maskScaled.canvas.height + shift + 1,
      );
      for (let row = 0; row < maskScaled.canvas.height; row += 2 + shift) {
        maskScaled.clearRect(0, row, width, 1);
      }
      display.globalAlpha = SCANLINE_ALPHA;
      display.drawImage(maskScaled.canvas, 0, 0, size.width, size.height);
      display.globalAlpha = 1;
    }
    // Match the original topology: signal readback is from the RGB stage,
    // while presentation has still been rendered on the reusable display.
    return output === "signal-rgb" ? rgbContext.canvas : display.canvas;
  }

  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    for (const context of [
      yContext,
      uContext,
      vContext,
      uScaled,
      vScaled,
      rgbContext,
      maskContext,
      maskScaled,
      display,
    ]) {
      context.canvas.width = 0;
      context.canvas.height = 0;
    }
  }

  return { render, dispose };
}
