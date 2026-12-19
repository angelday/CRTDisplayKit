import assert from "node:assert/strict";
import {test} from "node:test";
import {createIndexedImage, validateOutput, OUTPUTS, DEFAULT_OUTPUT} from "../src/internal/contract.js";

function input() {
  return {width: 320, height: 200, indices: new Uint8Array(320 * 200)};
}

test("row-major canonical indices preserve all sixteen colors and own their input", () => {
  const source = input();
  for (let i = 0; i < source.indices.length; i++) source.indices[i] = i % 16;
  const prepared = createIndexedImage(source);
  assert.deepEqual(prepared.indices, source.indices);
  source.indices.fill(15);
  assert.equal(prepared.indices[0], 0);
  assert.equal(prepared.indices[321], 1);
});

test("input rejects malformed geometry, encoding, count, and late invalid indices", () => {
  for (const [width, height] of [[160, 200], [320, 199], [0, 200], [320.5, 200], [NaN, 200]]) {
    assert.throws(() => createIndexedImage({...input(), width, height}), RangeError);
  }
  for (const indices of [[], new Uint16Array(64000), null]) {
    assert.throws(() => createIndexedImage({...input(), indices}), TypeError);
  }
  assert.throws(() => createIndexedImage({...input(), indices: new Uint8Array(63999)}), RangeError);
  for (const index of [16, 255]) {
    const source = input(); source.indices[63999] = index;
    assert.throws(() => createIndexedImage(source), /offset 63999/);
  }
});

test("variable raster dimensions retain every index within the canvas limits", () => {
  for (const [width, height] of [[100, 100], [384, 272], [101, 57], [160, 200], [1, 1], [2, 1], [1, 5]]) {
    const image = createIndexedImage({width, height, indices: new Uint8Array(width * height)});
    assert.equal(image.indices.length, width * height);
  }
  for (const [width, height] of [[16385, 1], [4097, 4096]]) {
    assert.throws(() => createIndexedImage({width, height, indices: new Uint8Array(width * height)}), RangeError);
  }
});

test("outputs are VICE's 2x and 3x windows, 2x by default", () => {
  assert.deepEqual(OUTPUTS, ["2x", "3x"]);
  assert.equal(DEFAULT_OUTPUT, "2x");
  for (const output of OUTPUTS) assert.equal(validateOutput(output), output);
  for (const output of [undefined, "signal-rgb", "4x", "square-pixels", "presentation-2x", "presentation-3x"]) {
    assert.throws(() => validateOutput(output), RangeError);
  }
});

test("the internal contract imports in Node without document or Canvas", async () => {
  assert.equal(typeof document, "undefined");
  const contract = await import("../src/internal/contract.js");
  assert.equal(contract.createIndexedImage, createIndexedImage);
});
