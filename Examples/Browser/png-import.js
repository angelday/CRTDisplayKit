// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {CANONICAL_PALETTE} from "./patterns.js";

export const MAX_PNG_PIXELS = 16_777_216;
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export function pngDimensions(header) {
  if (!(header instanceof Uint8Array) || header.length < 33 ||
      !SIGNATURE.every((byte, i) => header[i] === byte) ||
      String.fromCharCode(...header.subarray(12, 16)) !== "IHDR") {
    throw new Error("Choose a valid PNG image.");
  }
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  if (view.getUint32(8) !== 13) throw new Error("The PNG header is invalid.");
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height) throw new Error("The PNG has invalid dimensions.");
  if (width * height > MAX_PNG_PIXELS) {
    throw new Error("This demo supports PNG images up to 16 megapixels.");
  }
  return {width, height};
}

// Demo-owned RGB conversion, not the native import analyzer's one-to-one
// mapping proposal. Arbitrary PNG colors choose their nearest canonical RGB.
export function mapRGBAtoC64(rgba, width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      width * height > MAX_PNG_PIXELS ||
      !(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray) || rgba.length !== width * height * 4) {
    throw new RangeError("Expected RGBA pixels matching the PNG dimensions.");
  }
  const indices = new Uint8Array(width * height);
  const cache = new Map();
  let changedPixels = 0;
  for (let i = 0; i < indices.length; i++) {
    const p = i * 4;
    if (rgba[p + 3] !== 255) throw new Error("PNG transparency must be composited before color mapping.");
    const r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
    const key = (r << 16) | (g << 8) | b;
    let index = cache.get(key);
    if (index === undefined) {
      let distance = Infinity;
      for (let candidate = 0; candidate < CANONICAL_PALETTE.length; candidate++) {
        const [pr, pg, pb] = CANONICAL_PALETTE[candidate];
        const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
        if (d < distance) { index = candidate; distance = d; }
      }
      cache.set(key, index);
    }
    indices[i] = index;
    const color = CANONICAL_PALETTE[index];
    if (r !== color[0] || g !== color[1] || b !== color[2]) changedPixels++;
  }
  return {image: {width, height, indices}, changedPixels};
}

export async function decodePNGFile(file) {
  const dimensions = pngDimensions(new Uint8Array(await file.slice(0, 33).arrayBuffer()));
  const url = URL.createObjectURL(file);
  try {
    const decoded = new Image(); decoded.src = url;
    try { await decoded.decode(); } catch { throw new Error("The PNG could not be decoded. Try a different file."); }
    if (decoded.naturalWidth !== dimensions.width || decoded.naturalHeight !== dimensions.height) {
      throw new Error("The PNG dimensions do not match its decoded image.");
    }
    const {width, height} = dimensions;
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d", {willReadFrequently: true});
    context.fillStyle = "#000000"; context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = false;
    context.drawImage(decoded, 0, 0);
    const rgba = context.getImageData(0, 0, width, height).data;
    return {...mapRGBAtoC64(rgba, width, height), rgba, sourceWidth: width, sourceHeight: height};
  } finally { URL.revokeObjectURL(url); }
}
