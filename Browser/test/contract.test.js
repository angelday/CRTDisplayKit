// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";
import {
  createIndexedImage, outputDimensions, normalizeSettings,
  configurationFromSettings, settingsFromConfiguration,
  DEFAULT_SETTINGS, COLODORE_REFERENCE_SETTINGS,
} from "../src/contract.js";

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

test("signal and presentation geometry match the reference display buffers", () => {
  assert.deepEqual(outputDimensions("signal-rgb"), {width: 320, height: 200});
  assert.deepEqual(outputDimensions("presentation-2x"), {width: 600, height: 399});
  assert.deepEqual(outputDimensions("presentation-3x"), {width: 900, height: 598});
  for (const mode of [undefined, "presentation-4x", "square-pixels", "3x"]) {
    assert.throws(() => outputDimensions(mode), RangeError);
  }
});

test("public defaults and Pepto's source profile stay distinct", () => {
  assert.deepEqual(normalizeSettings(), DEFAULT_SETTINGS);
  assert.equal(DEFAULT_SETTINGS.hanoverBars, false);
  assert.equal(DEFAULT_SETTINGS.delayType, "full-chroma");
  assert.equal(COLODORE_REFERENCE_SETTINGS.hanoverBars, true);
  assert.equal(COLODORE_REFERENCE_SETTINGS.delayType, "u-only-1084");
});

test("partial settings accept endpoints and fractional controls without mutating defaults", () => {
  assert.equal(normalizeSettings({brightness: 0}).brightness, 0);
  assert.equal(normalizeSettings({contrast: 100}).contrast, 100);
  assert.equal(normalizeSettings({saturation: 37.5}).saturation, 37.5);
  assert.equal(normalizeSettings({chipRevision: "vicii-first"}).chipRevision, "vicii-first");
  assert.equal(DEFAULT_SETTINGS.saturation, 50);
  assert.throws(() => { normalizeSettings().brightness = 0; }, TypeError);
});

test("controls reject coercion, non-finite numbers, and out-of-range settings", () => {
  for (const name of ["brightness", "contrast", "saturation"]) {
    for (const value of [NaN, Infinity, -Infinity, -0.01, 100.01, "50", null, undefined]) {
      assert.throws(() => normalizeSettings({[name]: value}), RangeError);
    }
  }
  for (const name of ["scanLines", "hanoverBars", "chromaSubsampling", "delayLine"]) {
    for (const value of [0, 1, "true", null, undefined]) {
      assert.throws(() => normalizeSettings({[name]: value}), TypeError);
    }
    assert.equal(normalizeSettings({[name]: false})[name], false);
  }
});

test("unsupported options fail explicitly rather than disappearing", () => {
  for (const settings of [null, [], "defaults", {gamma: 2.8}, {chip: "ted"}, {scan_lines: true}]) {
    assert.throws(() => normalizeSettings(settings), TypeError);
  }
  assert.throws(() => normalizeSettings({delayType: "u-only"}), RangeError);
  assert.throws(() => normalizeSettings({chipRevision: "VIC"}), RangeError);
});

test("version-1 configuration round-trips every supported setting", () => {
  const settings = normalizeSettings({brightness: 0, contrast: 74.25, saturation: 100,
    scanLines: false, hanoverBars: true, chromaSubsampling: false,
    delayLine: false, delayType: "u-only-1084", chipRevision: "vicii-first"});
  const configuration = configurationFromSettings(settings);
  assert.deepEqual(settingsFromConfiguration(JSON.parse(JSON.stringify(configuration))), settings);
  assert.equal(configuration.scan_lines, false);
  assert.equal(configuration.chip_revision, "vicii-first");
});

test("configuration rejects missing keys, unknown keys, wrong types, and unsupported versions", () => {
  const valid = configurationFromSettings();
  for (const key of Object.keys(valid)) {
    const incomplete = {...valid}; delete incomplete[key];
    assert.throws(() => settingsFromConfiguration(incomplete));
  }
  assert.throws(() => settingsFromConfiguration({...valid, extra: true}), /unknown configuration key/);
  for (const version of [0, 2, "1", NaN]) {
    assert.throws(() => settingsFromConfiguration({...valid, version}), RangeError);
  }
  assert.throws(() => settingsFromConfiguration({...valid, scan_lines: 1}), TypeError);
  assert.throws(() => settingsFromConfiguration({...valid, brightness: "50"}), RangeError);
});


test("the package contract export imports in Node without document or Canvas", async () => {
  assert.equal(typeof document, "undefined");
  const contract = await import("@c64displaykit/canvas/contract");
  assert.deepEqual(contract.configurationFromSettings(), configurationFromSettings());
  assert.equal(contract.createIndexedImage, createIndexedImage);
});

test("variable raster dimensions derive output geometry and retain every index", () => {
  for (const [width, height] of [[100, 100], [384, 272], [101, 57], [160, 200], [1, 1], [2, 1], [1, 5]]) {
    const image = createIndexedImage({width, height, indices: new Uint8Array(width * height)});
    assert.equal(image.indices.length, width * height);
    assert.deepEqual(outputDimensions("signal-rgb", image), {width, height});
    for (const [mode, scale] of [["presentation-2x", 2], ["presentation-3x", 3]]) {
      assert.deepEqual(outputDimensions(mode, image), {width: Math.round(width * scale * 15 / 16), height: (height - 1) * scale + 1});
    }
  }
  for (const size of [{width: 0, height: 10}, {width: 1, height: -1}, {width: 16385, height: 1}, {width: 4097, height: 4096}]) {
    assert.throws(() => outputDimensions("signal-rgb", size), RangeError);
  }
  assert.throws(() => outputDimensions("presentation-3x", {width: 4096, height: 4096}), RangeError);
});
