// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

export function require(condition, message) { if (!condition) throw new Error(message); }
export function readback(canvas) {
  const {width, height} = canvas;
  return {width, height, rgba: new Uint8ClampedArray(canvas.getContext("2d").getImageData(0, 0, width, height).data)};
}
export function difference(actual, expected) {
  require(actual.width === expected.width && actual.height === expected.height, "output dimensions differ");
  require(actual.rgba.length === expected.rgba.length, "RGBA lengths differ");
  let maximumRGB = 0, maximumAlpha = 0, totalRGB = 0, differingPixels = 0;
  let firstMismatch = null;
  let hash = 2166136261;
  for (let offset = 0; offset < actual.rgba.length; offset += 4) {
    let different = false;
    for (let channel = 0; channel < 4; channel++) {
      const actualByte = actual.rgba[offset + channel];
      const expectedByte = expected.rgba[offset + channel];
      const delta = Math.abs(actualByte - expectedByte);
      if (channel === 3) maximumAlpha = Math.max(maximumAlpha, delta);
      else { maximumRGB = Math.max(maximumRGB, delta); totalRGB += delta; }
      different ||= delta !== 0;
      if (delta && firstMismatch === null) firstMismatch = {pixel: offset / 4, channel, actual: actualByte, expected: expectedByte};
      hash = Math.imul(hash ^ actualByte, 16777619);
    }
    if (different) differingPixels++;
  }
  return {width: actual.width, height: actual.height, maximumRGB,
    meanRGB: totalRGB / (actual.width * actual.height * 3), maximumAlpha,
    differingPixels, firstMismatch, actualHash: (hash >>> 0).toString(16).padStart(8, "0")};
}
export function imageFromPattern(name) {
  const indices = new Uint8Array(320 * 200);
  for (let y = 0; y < 200; y++) {
    for (let x = 0; x < 320; x++) {
      let value;
      switch (name) {
        case "all-color-bands": value = Math.floor(x / 20); break;
        case "alternating-chroma": value = ((x & 1) ? 4 : 5) + ((y % 3 === 0) ? 8 : 0); break;
        case "edges": value = x === 0 || x === 319 || y === 0 || y === 199
          ? (x + y) % 16 : (x < 160 ? 1 : 0); break;
        case "impulses": value = (x % 17 === 0 && y % 19 === 0) ||
          (x === 159 && y === 99) || (x === 160 && y === 100) ||
          (x === 319 && y === 199) ? ((x + y) % 15 + 1) : 0; break;
        default: throw new Error(`unknown synthetic pattern: ${name}`);
      }
      indices[y * 320 + x] = value;
    }
  }
  return {width: 320, height: 200, indices};
}
export async function png(filename) {
  const image = new Image();
  image.src = `/Tests/C64DisplayKitTests/Resources/Goldens/${filename}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d").drawImage(image, 0, 0);
  return readback(canvas);
}
export function canonicalIndices(decoded) {
  const palette = [0x000000, 0xffffff, 0x813338, 0x75cec8, 0x8e3c97, 0x56ac4d, 0x2e2c9b, 0xedf171,
    0x8e5029, 0x553800, 0xc46c71, 0x4a4a4a, 0x7b7b7b, 0xa9ff9f, 0x706deb, 0xb2b2b2];
  require(decoded.width === 320 && decoded.height === 200, "golden input must be expanded 320x200");
  const indices = new Uint8Array(320 * 200);
  for (let offset = 0; offset < decoded.rgba.length; offset += 4) {
    const color = (decoded.rgba[offset] << 16) | (decoded.rgba[offset + 1] << 8) | decoded.rgba[offset + 2];
    const index = palette.indexOf(color);
    require(index >= 0 && decoded.rgba[offset + 3] === 255, `noncanonical golden input at ${offset / 4}`);
    indices[offset / 4] = index;
  }
  return {width: 320, height: 200, indices};
}
