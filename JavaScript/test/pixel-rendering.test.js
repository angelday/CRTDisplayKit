import test from "node:test";
import assert from "node:assert/strict";
import {renderPixels} from "../src/internal/pixels.js";
import {createVICEPalette} from "../src/internal/vice/palette.js";
import {DEFAULT_VICE_SETTINGS, viceResourceSettings} from "../src/internal/vice/settings.js";
import {viceOutputDimensions} from "../src/internal/vice/renderer.js";

const palette = createVICEPalette(viceResourceSettings(DEFAULT_VICE_SETTINGS, "vicii-normal"));
const opaque = index => [...palette[index], 255];
const colors = {A: opaque(2), B: opaque(3), C: [0, 0, 0, 0], D: opaque(1)};
const samples = grid => Uint8ClampedArray.from([...grid.join("")].flatMap(key => colors[key]));
const image = () => ({width: 2, height: 2, indices: Uint8Array.of(2, 3, 0, 1)});
const transparentPixels = Uint8Array.of(0, 0, 1, 0);

test("pixel rendering repeats exact colors and transparency at each scale", () => {
  for (const [scale, grid] of [
    [1, ["AB", "CD"]],
    [2, ["AABB", "AABB", "CCDD", "CCDD"]],
    [3, ["AAABBB", "AAABBB", "AAABBB", "CCCDDD", "CCCDDD", "CCCDDD"]],
  ]) {
    const size = {width: 2 * scale, height: 2 * scale};
    assert.deepEqual(renderPixels(image(), {palette, ...size, transparentPixels}), {...size, rgba: samples(grid)});
  }
});

test("pixel rendering owns its output bytes and leaves its input alone", () => {
  const source = image(), frame = renderPixels(source, {palette, width: 2, height: 2, transparentPixels});
  source.indices.fill(0);
  assert.deepEqual([...frame.rgba.slice(0, 4)], colors.A);
  frame.rgba.fill(0);
  const again = image();
  renderPixels(again, {palette, width: 2, height: 2});
  assert.deepEqual(again, image());
  assert.throws(() => renderPixels(image(), {palette, width: 2, height: 2, transparentPixels: Uint8Array.of(0, 1)}), RangeError);
});

test("pixels at VICE's window size take the nearest source pixel without mixing colors", () => {
  const columns = {width: 16, height: 1, indices: Uint8Array.from({length: 16}, (_, i) => i)};
  // VICE's window narrows the double-size frame by its pixel aspect and rounds the width up: 30 for 32.
  const size = viceOutputDimensions("2x", columns, true);
  assert.deepEqual(size, {width: 30, height: 2});
  const row = [0, 0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15];
  assert.deepEqual(Array.from(renderPixels(columns, {palette, ...size}).rgba), [...row, ...row].flatMap(opaque));
});
