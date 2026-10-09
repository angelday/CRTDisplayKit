// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";
import {pngDimensions, mapRGBAtoC64, MAX_PNG_PIXELS, MAX_PNG_COLORS} from "../../Examples/Browser/png-import.js";
import {CANONICAL_PALETTE, createSample, sourceRGBA} from "../../Examples/Browser/patterns.js";

function header(width, height) {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.set([73, 72, 68, 82], 12);
  const view = new DataView(bytes.buffer); view.setUint32(8, 13); view.setUint32(16, width); view.setUint32(20, height);
  return bytes;
}

test("PNG headers validate real dimensions before image decoding", () => {
  assert.deepEqual(pngDimensions(header(640, 400)), {width: 640, height: 400});
  assert.deepEqual(pngDimensions(header(4096, 4096)), {width: 4096, height: 4096});
  assert.equal(MAX_PNG_PIXELS, 4096 * 4096);
  for (const bytes of [new Uint8Array(8), header(0, 200), header(5000, 5000)]) assert.throws(() => pngDimensions(bytes));
  const bad = header(320, 200); bad[0] = 0; assert.throws(() => pngDimensions(bad), /valid PNG/);
  const wrongChunk = header(320, 200); wrongChunk[12] = 0; assert.throws(() => pngDimensions(wrongChunk), /valid PNG/);
});

test("canonical PNG colors preserve all C64 indices exactly", () => {
  const source = createSample("spectrum");
  const rgba = sourceRGBA(source); const mapped = mapRGBAtoC64(rgba, 320, 200);
  assert.deepEqual(mapped.image.indices, source.indices);
  assert.equal(mapped.changedPixels, 0);
  assert.equal(new Set(mapped.image.indices).size, 16);
  assert.deepEqual([...rgba.slice(0, 4)], [0, 0, 0, 255]);
});

function rgbaFor(colors) {
  return Uint8ClampedArray.from(colors.flatMap((color) => [...color, 255]));
}

test("rejects the seventeenth visible color before palette reduction", () => {
  const sixteen = rgbaFor(Array.from({length: 16}, (_, i) => [i + 1, 0, 0]));
  const mapped = mapRGBAtoC64(sixteen, 16, 1);
  assert.equal(MAX_PNG_COLORS, 16); assert.equal(mapped.sourceColorCount, 16);
  assert.equal(new Set(mapped.image.indices).size, 16);
  const seventeen = rgbaFor(Array.from({length: 17}, (_, i) => [i + 1, 0, 0]));
  const before = new Uint8ClampedArray(seventeen);
  assert.throws(() => mapRGBAtoC64(seventeen, 17, 1), /more than 16 colors/);
  assert.deepEqual(seventeen, before);
});

test("one-to-one mapping keeps similar source colors distinct and leaves source pixels intact", () => {
  const colors = [[1, 0, 0], [2, 0, 0], [3, 0, 0]];
  const rgba = rgbaFor([...colors, ...colors]); const before = new Uint8ClampedArray(rgba);
  const a = mapRGBAtoC64(rgba, 6, 1), b = mapRGBAtoC64(rgba, 6, 1);
  assert.deepEqual(a.image.indices, b.image.indices); assert.deepEqual(rgba, before);
  assert.equal(a.sourceColorCount, 3); assert.equal(new Set(a.image.indices).size, 3);
  assert.deepEqual(a.image.indices.slice(0, 3), a.image.indices.slice(3));
  assert.equal(a.changedPixels, 6);
  // Independent exhaustive check on a small palette problem: assignment must
  // have minimum total error among all distinct triples of canonical indices.
  const cost = (color, index) => color.reduce((sum, value, c) => sum + (value - CANONICAL_PALETTE[index][c]) ** 2, 0);
  let best = Infinity;
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) for (let k = 0; k < 16; k++) {
    if (i !== j && i !== k && j !== k) best = Math.min(best, cost(colors[0], i) + cost(colors[1], j) + cost(colors[2], k));
  }
  assert.equal(colors.reduce((sum, color, i) => sum + cost(color, a.image.indices[i]), 0), best);
});

test("color limit counts distinct pixels, ignores unused palette slots, and retains input validation", () => {
  const rgba = rgbaFor(Array.from({length: 100}, () => [255, 255, 255]));
  assert.ok(mapRGBAtoC64(rgba, 100, 1).image.indices.every((index) => index === 1));
  rgba[3] = 128; assert.throws(() => mapRGBAtoC64(rgba, 100, 1), /composited/);
  assert.throws(() => mapRGBAtoC64(new Uint8Array(4), 320, 200), RangeError);
});

test("mapping preserves nonstandard dimensions without resampling or margins", () => {
  const width = 101, height = 57;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([...CANONICAL_PALETTE[i % 16], 255], i * 4);
  const {image, changedPixels} = mapRGBAtoC64(rgba, width, height);
  assert.equal(image.width, width); assert.equal(image.height, height);
  assert.equal(image.indices.length, width * height); assert.equal(changedPixels, 0);
  assert.ok(image.indices.every((index, i) => index === i % 16));
  for (const [w, h] of [[0, 57], [101.5, 57], [NaN, 57], [101, 58]]) {
    assert.throws(() => mapRGBAtoC64(rgba, w, h), RangeError);
  }
});
