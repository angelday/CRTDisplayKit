// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {CANONICAL_PALETTE} from "./patterns.js";

export const MAX_PNG_COLORS = 16;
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

// Minimum-cost one-to-one assignment, adapted from the project's native
// Hungarian implementation. This demo uses squared RGB distance, not the
// native analyzer's CIEDE2000 metric or palette-review workflow.
function assignPalette(costs) {
  const rows = costs.length, columns = CANONICAL_PALETTE.length;
  const rowPotential = new Float64Array(rows + 1), columnPotential = new Float64Array(columns + 1);
  const matching = new Int32Array(columns + 1), previous = new Int32Array(columns + 1);
  for (let row = 1; row <= rows; row++) {
    matching[0] = row;
    let column = 0;
    const minimum = new Float64Array(columns + 1).fill(Infinity);
    const used = new Uint8Array(columns + 1);
    do {
      used[column] = 1;
      const currentRow = matching[column];
      let delta = Infinity, next = 0;
      for (let candidate = 1; candidate <= columns; candidate++) {
        if (used[candidate]) continue;
        const cost = costs[currentRow - 1][candidate - 1] - rowPotential[currentRow] - columnPotential[candidate];
        if (cost < minimum[candidate]) { minimum[candidate] = cost; previous[candidate] = column; }
        if (minimum[candidate] < delta) { delta = minimum[candidate]; next = candidate; }
      }
      for (let candidate = 0; candidate <= columns; candidate++) {
        if (used[candidate]) { rowPotential[matching[candidate]] += delta; columnPotential[candidate] -= delta; }
        else minimum[candidate] -= delta;
      }
      column = next;
    } while (matching[column] !== 0);
    do {
      const next = previous[column]; matching[column] = matching[next]; column = next;
    } while (column !== 0);
  }
  const assignment = new Uint8Array(rows);
  for (let column = 1; column <= columns; column++) {
    if (matching[column]) assignment[matching[column] - 1] = column - 1;
  }
  return assignment;
}

export function mapRGBAtoC64(rgba, width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      width * height > MAX_PNG_PIXELS ||
      !(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray) || rgba.length !== width * height * 4) {
    throw new RangeError("Expected RGBA pixels matching the PNG dimensions.");
  }
  // Count decoded visible colors before assigning any palette indices. Stop
  // at the first excess color instead of reducing a truecolor image to sixteen.
  const sourceColors = [], sourceIndex = new Map();
  for (let offset = 0; offset < rgba.length; offset += 4) {
    if (rgba[offset + 3] !== 255) throw new Error("PNG transparency must be composited before color mapping.");
    const key = (rgba[offset] << 16) | (rgba[offset + 1] << 8) | rgba[offset + 2];
    if (!sourceIndex.has(key)) {
      if (sourceColors.length === MAX_PNG_COLORS) {
        throw new Error("This PNG has more than 16 colors. Choose an image with at most 16 colors.");
      }
      sourceIndex.set(key, sourceColors.length);
      sourceColors.push([rgba[offset], rgba[offset + 1], rgba[offset + 2]]);
    }
  }
  const costs = sourceColors.map(([r, g, b]) => CANONICAL_PALETTE.map(([pr, pg, pb]) =>
    (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2));
  const assignment = assignPalette(costs);
  const indices = new Uint8Array(width * height);
  let changedPixels = 0;
  for (let i = 0; i < indices.length; i++) {
    const p = i * 4, r = rgba[p], g = rgba[p + 1], b = rgba[p + 2];
    const index = assignment[sourceIndex.get((r << 16) | (g << 8) | b)];
    indices[i] = index;
    const color = CANONICAL_PALETTE[index];
    if (r !== color[0] || g !== color[1] || b !== color[2]) changedPixels++;
  }
  return {image: {width, height, indices}, changedPixels, sourceColorCount: sourceColors.length};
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
