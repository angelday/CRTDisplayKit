// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

export const CANONICAL_PALETTE = [
  [0, 0, 0], [255, 255, 255], [129, 51, 56], [117, 206, 200],
  [142, 60, 151], [86, 172, 77], [46, 44, 155], [237, 241, 113],
  [142, 80, 41], [85, 56, 0], [196, 108, 113], [74, 74, 74],
  [123, 123, 123], [169, 255, 159], [112, 109, 235], [178, 178, 178],
];
export const SAMPLES = Object.freeze([
  {id: "night-drive", name: "Night drive", description: "A sunset skyline and neon road, drawn with C64 color indices."},
  {id: "spectrum", name: "Spectrum", description: "All sixteen colors, gray steps, and ordered color transitions."},
  {id: "chroma", name: "Chroma", description: "Fine alternating colors that reveal chroma sampling and delay effects."},
  {id: "edges", name: "Edges", description: "Sharp boundaries, fine stripes, and one-pixel details."},
]);

export function createSample(id) {
  if (!SAMPLES.some((sample) => sample.id === id)) throw new RangeError(`unknown sample: ${id}`);
  const width = 320, height = 200;
  const indices = new Uint8Array(width * height);
  function pixel(x, y, color) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && x < width && y >= 0 && y < height) indices[y * width + x] = color;
  }
  function rectangle(x, y, w, h, color) {
    for (let yy = Math.max(0, y); yy < Math.min(height, y + h); yy++) {
      for (let xx = Math.max(0, x); xx < Math.min(width, x + w); xx++) pixel(xx, yy, color);
    }
  }
  function line(x0, y0, x1, y1, color) {
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let error = dx + dy;
    for (;;) {
      pixel(x0, y0, color);
      if (x0 === x1 && y0 === y1) break;
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x0 += sx; }
      if (twice <= dx) { error += dx; y0 += sy; }
    }
  }
  if (id === "night-drive") {
    rectangle(0, 0, 320, 45, 6); rectangle(0, 45, 320, 38, 4);
    rectangle(0, 83, 320, 27, 10); rectangle(0, 110, 320, 90, 0);
    for (let y = 21; y < 85; y++) {
      for (let x = 198; x < 263; x++) {
        if ((x - 230) ** 2 + (y - 52) ** 2 < 29 ** 2) pixel(x, y, y < 51 ? 7 : y < 65 ? 10 : 8);
      }
      if (y > 55 && y % 7 >= 4) line(198, y, 263, y, 4);
    }
    for (let i = 0; i < 39; i++) pixel((i * 47 + 11) % 320, (i * 13 + 4) % 43, i % 3 ? 15 : 1);
    for (let i = 0; i < 15; i++) {
      const x = i * 23 - 5, h = 19 + ((i * 17 + 7) % 42), w = 13 + (i % 3) * 4;
      rectangle(x, 111 - h, w, h, i % 2 ? 0 : 11);
      for (let y = 116 - h; y < 107; y += 7) {
        for (let xx = x + 3; xx < x + w - 2; xx += 5) {
          if ((xx + y + i) % 4) rectangle(xx, y, 2, 3, [3, 7, 13, 10][i % 4]);
        }
      }
    }
    line(0, 110, 319, 110, 10);
    for (let y = 111; y < 200; y++) {
      const extent = Math.floor((y - 110) * 1.32);
      rectangle(160 - extent, y, extent * 2 + 1, 1, 11);
    }
    for (const y of [114, 121, 133, 151, 177, 198]) line(0, y, 319, y, 4);
    for (let x = -90; x <= 410; x += 45) line(160, 111, x, 199, 6);
    line(160, 111, 40, 199, 14); line(160, 111, 280, 199, 14);
    for (const [y, w, h] of [[123, 1, 3], [136, 2, 5], [154, 3, 8], [183, 5, 13]]) rectangle(160 - w, y, w * 2, h, 7);
    rectangle(131, 151, 58, 17, 0); rectangle(136, 143, 48, 11, 2);
    rectangle(142, 145, 36, 7, 14); rectangle(147, 145, 26, 3, 3);
    rectangle(133, 155, 54, 8, 2); rectangle(136, 157, 11, 4, 7); rectangle(173, 157, 11, 4, 7);
    rectangle(148, 157, 24, 4, 9); line(134, 164, 186, 164, 10);
    rectangle(136, 166, 8, 4, 0); rectangle(176, 166, 8, 4, 0);
    for (const y of [173, 178, 186]) { line(133, y, 147, y, 8); line(173, y, 187, y, 8); }
  } else if (id === "spectrum") {
    for (let i = 0; i < 16; i++) rectangle(i * 20, 0, 20, 128, i);
    for (let y = 136; y < 166; y++) for (let x = 0; x < 320; x++) pixel(x, y, ((x + y) % 4 < 2) ? Math.floor(x / 20) : (Math.floor(x / 20) + 1) % 16);
    [0, 11, 12, 15, 1].forEach((color, i) => rectangle(i * 64, 174, 64, 26, color));
  } else if (id === "chroma") {
    const pairs = [[4, 5], [2, 3], [6, 7], [10, 14], [8, 13]];
    for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) {
      const pair = pairs[Math.floor(y / 40)];
      const period = x < 80 ? 1 : x < 160 ? 2 : x < 240 ? 4 : 8;
      pixel(x, y, pair[(Math.floor(x / period) + (y % 2)) % 2]);
    }
  } else {
    rectangle(0, 0, 320, 200, 1);
    for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) {
      if (x < 160 && y < 100) pixel(x, y, (x + y) % 2 ? 0 : 1);
      else if (x >= 160 && y < 100) pixel(x, y, Math.floor(x / 4) % 2 ? 6 : 7);
      else if (x < 160) pixel(x, y, Math.floor(y / 4) % 2 ? 2 : 3);
      else pixel(x, y, (x + y) % 11 === 0 ? 4 : 0);
    }
    line(0, 0, 319, 0, 10); line(0, 199, 319, 199, 13);
    line(0, 0, 0, 199, 3); line(319, 0, 319, 199, 7);
  }
  return {width, height, indices};
}

export function sourceRGBA(image) {
  const rgba = new Uint8ClampedArray(image.width * image.height * 4);
  for (let i = 0; i < image.indices.length; i++) {
    const [r, g, b] = CANONICAL_PALETTE[image.indices[i]];
    rgba.set([r, g, b, 255], i * 4);
  }
  return rgba;
}
