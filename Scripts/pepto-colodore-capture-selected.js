// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

/*
Capture PNGs for the currently selected built-in VIC-II image on https://www.colodore.com/.

Usage:
1. Open https://www.colodore.com/.
2. Select the VIC-II image you want to capture.
3. Select Triple size if you want the final Pepto reference to be 900x598.
4. Keep the display settings at the values you want to capture.
5. Open DevTools Console, paste this whole file, and press Enter.
6. If the browser blocks multiple downloads, allow multiple downloads for colodore.com
   and run the script again.

Downloads:
- <slug>-canonical-source-<width>x200.png
  Pepto's stored logical source rendered through the canonical default RGB palette.
  Built-in multicolor-style images may be stored as 160x200 here.

- <slug>-canonical-display-input-320x200.png
  The source expanded to Pepto's 320x200 display buffer width. This is the right
  input fixture for the current ColodoreLab renderer.

- pepto-colodore-<slug>-display-rgb-320x200.png
  Pepto's internal display_rgb stage, after Colodore signal/display effects and
  before final presentation scaling and scanlines.

- pepto-colodore-<slug>-<display-canvas-size>.png
  The final visible Colodore display canvas, usually 900x598 in Triple mode.

Future-us note:
Pepto stores some built-in VIC-II images as 160x200 logical color cells and expands
them horizontally into a 320x200 display buffer with widthScale = displayWidth / image.width.
Our current lab consumes the expanded 320x200 canonical display-input PNG. The public
renderer should eventually model the distinction explicitly so it can accept either
160x200 logical multicolor input or already-expanded 320x200 display input.
*/

(() => {
  const palette = [
    [0x00, 0x00, 0x00], [0xff, 0xff, 0xff], [0x81, 0x33, 0x38], [0x75, 0xce, 0xc8],
    [0x8e, 0x3c, 0x97], [0x56, 0xac, 0x4d], [0x2e, 0x2c, 0x9b], [0xed, 0xf1, 0x71],
    [0x8e, 0x50, 0x29], [0x55, 0x38, 0x00], [0xc4, 0x6c, 0x71], [0x4a, 0x4a, 0x4a],
    [0x7b, 0x7b, 0x7b], [0xa9, 0xff, 0x9f], [0x70, 0x6d, 0xeb], [0xb2, 0xb2, 0xb2],
  ];

  function requireColodoreVICIIPage() {
    const required = [
      "images",
      "currentChip",
      "currentImage",
      "decodeImage",
      "renderPalette",
      "renderImage",
      "displayWidth",
      "displayHeight",
    ];

    for (const name of required) {
      if (!(name in window)) {
        throw new Error(`This does not look like the Colodore page: missing ${name}.`);
      }
    }

    if (window.currentChip !== "vic2") {
      throw new Error(`Expected VIC-II, currently ${window.currentChip}. Select VIC-II first.`);
    }
  }

  function slugFrom(value) {
    const slug = String(value || "selected")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    return slug || "selected";
  }

  function currentImage() {
    const image = window.images?.[window.currentChip]?.[window.currentImage];
    if (!image) {
      throw new Error(`Could not find current image ${window.currentChip}/${window.currentImage}.`);
    }
    return image;
  }

  function ensureDecodedAndRendered() {
    window.decodeImage();
    window.renderPalette();
    window.renderImage();
  }

  function sourceIndexAt(row, x, y) {
    const value = row?.charAt(x);
    const index = Number.parseInt(value, 16);
    if (!Number.isInteger(index) || index < 0 || index > 15) {
      throw new Error(`Invalid C64 color index at ${x},${y}: ${value}`);
    }
    return index;
  }

  function putPixel(imageData, width, x, y, index) {
    const [r, g, b] = palette[index];
    const offset = (y * width + x) * 4;
    imageData.data[offset] = r;
    imageData.data[offset + 1] = g;
    imageData.data[offset + 2] = b;
    imageData.data[offset + 3] = 255;
  }

  function canonicalSourceCanvas(image) {
    const sourceWidth = image.width || 320;
    const sourceHeight = window.displayHeight || 200;
    const canvas = document.createElement("canvas");
    canvas.width = sourceWidth;
    canvas.height = sourceHeight;

    const context = canvas.getContext("2d");
    const imageData = context.createImageData(sourceWidth, sourceHeight);

    for (let y = 0; y < sourceHeight; y++) {
      const row = window.currentImageData[y];
      for (let x = 0; x < sourceWidth; x++) {
        putPixel(imageData, sourceWidth, x, y, sourceIndexAt(row, x, y));
      }
    }

    context.putImageData(imageData, 0, 0);
    return canvas;
  }

  function canonicalDisplayInputCanvas(image) {
    const sourceWidth = image.width || 320;
    const outputWidth = window.displayWidth || 320;
    const outputHeight = window.displayHeight || 200;
    const widthScale = Math.max(1, Math.floor(outputWidth / sourceWidth));
    const canvas = document.createElement("canvas");
    canvas.width = outputWidth;
    canvas.height = outputHeight;

    const context = canvas.getContext("2d");
    const imageData = context.createImageData(outputWidth, outputHeight);

    for (let y = 0; y < outputHeight; y++) {
      const row = window.currentImageData[y];
      for (let x = 0; x < sourceWidth; x++) {
        const index = sourceIndexAt(row, x, y);
        for (let repeat = 0; repeat < widthScale; repeat++) {
          const outputX = x * widthScale + repeat;
          if (outputX < outputWidth) {
            putPixel(imageData, outputWidth, outputX, y, index);
          }
        }
      }
    }

    context.putImageData(imageData, 0, 0);
    return canvas;
  }

  function displayRGBStageCanvas() {
    const sourceCanvas = document.getElementById("display_rgb");
    const context = window.context_rgb || sourceCanvas?.getContext("2d");
    if (!context) {
      throw new Error("display_rgb context not found.");
    }

    const width = window.displayWidth || 320;
    const height = window.displayHeight || 200;
    const imageData = window.nativeGetImageData
      ? window.nativeGetImageData(context, 0, 0, width, height)
      : context.getImageData(0, 0, width, height);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").putImageData(imageData, 0, 0);
    return canvas;
  }

  function downloadCanvas(canvas, filename, delayMs) {
    window.setTimeout(() => {
      canvas.toBlob((blob) => {
        if (!blob) {
          throw new Error(`Could not create PNG blob for ${filename}.`);
        }

        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, "image/png");
    }, delayMs);
  }

  requireColodoreVICIIPage();
  ensureDecodedAndRendered();

  const image = currentImage();
  const title = image.title || window.currentImage || "selected";
  const slug = slugFrom(title);
  const sourceWidth = image.width || 320;
  const sourceHeight = window.displayHeight || 200;
  const displayWidth = window.displayWidth || 320;
  const displayHeight = window.displayHeight || 200;
  const finalCanvas = document.getElementById("display");

  if (!finalCanvas) {
    throw new Error("Final display canvas not found.");
  }

  downloadCanvas(
    canonicalSourceCanvas(image),
    `${slug}-canonical-source-${sourceWidth}x${sourceHeight}.png`,
    0
  );

  downloadCanvas(
    canonicalDisplayInputCanvas(image),
    `${slug}-canonical-display-input-${displayWidth}x${displayHeight}.png`,
    350
  );

  downloadCanvas(
    displayRGBStageCanvas(),
    `pepto-colodore-${slug}-display-rgb-${displayWidth}x${displayHeight}.png`,
    700
  );

  downloadCanvas(
    finalCanvas,
    `pepto-colodore-${slug}-${finalCanvas.width}x${finalCanvas.height}.png`,
    1050
  );

  console.log(`Capturing ${title}`);
  console.log(`Stored logical source: ${sourceWidth}x${sourceHeight}`);
  console.log(`Expanded display input: ${displayWidth}x${displayHeight}`);
  console.log(`Final display canvas: ${finalCanvas.width}x${finalCanvas.height}`);
})();
