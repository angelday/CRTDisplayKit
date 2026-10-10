// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {proposeMappings, prepareImageImport, prepareRelatedPhases} from "../src/import.js";
import {recognizeKnownPalette} from "../src/import/known-palettes.js";
import {KNOWN_PALETTE_DATA} from "../src/import/known-palette-data.js";

const root = new URL("../../", import.meta.url);
const color = value => ({r: value >> 16, g: (value >> 8) & 255, b: value & 255});
const targets = Array.from({length: 16}, (_, i) => i);

test("both generated runtimes exactly reflect the authoritative catalog", () => {
  const result = spawnSync(process.execPath, [new URL("Scripts/generate-known-palettes.mjs", root).pathname, "--check"], {encoding: "utf8"});
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("known palettes retain identities for every nonempty subset and reversed order", () => {
  for (const palette of KNOWN_PALETTE_DATA) {
    for (let mask = 1; mask < 2 ** palette.entries.length; mask++) {
      const entries = palette.entries.filter((_, index) => mask & (1 << index)).reverse();
      assert.deepEqual(proposeMappings(entries.map(([rgb]) => color(rgb))).map(m => m.targetIndex), entries.map(([, target]) => target), palette.id + "/" + mask);
    }
  }
});

test("stored full-image expectations are independent of the old observed assignments", () => {
  for (const name of ["hawkeye", "iron-lord-title", "iron-lord-castle"]) {
    const record = JSON.parse(readFileSync(new URL("Tests/C64DisplayKitTests/Resources/PaletteMappings/" + name + ".json", root)));
    assert.deepEqual(proposeMappings(record.mappings.map(row => row.sourceColor)).map(m => m.targetIndex), record.mappings.map(row => row.expectedTargetIndex));
  }
});

test("recognition rejects conflicting profiles, unknown colors, duplicate targets, and reserved indices", () => {
  const a = color(0x010203), b = color(0x040506);
  const first = {id: "a", entries: [[0x010203, 2], [0x040506, 10]]};
  const conflict = {id: "b", entries: [[0x010203, 8], [0x040506, 10]]};
  assert.equal(recognizeKnownPalette([a], targets, [first, conflict]), null);
  assert.deepEqual(recognizeKnownPalette([b], targets, [first, conflict]), [10]);
  assert.equal(recognizeKnownPalette([a, color(0x070809)], targets, [first]), null);
  assert.equal(recognizeKnownPalette([a, a], targets, [first]), null);
  assert.equal(recognizeKnownPalette([a], targets.filter(i => i !== 2), [first]), null);
  assert.equal(recognizeKnownPalette([], targets, [first]), null);
  assert.deepEqual(recognizeKnownPalette([a, b], targets, [{id: "partial", entries: [[0x010203, 8]]}, first]), [2, 10]);
});

test("known recognition respects binary masks, reviewed edits, and reserved phase targets", () => {
  const brown = {r: 127, g: 83, b: 7}, orange = {r: 216, g: 156, b: 91};
  const rgba = colors => Uint8Array.from(colors.flatMap(c => [c.r, c.g, c.b, 255]));
  const prepared = prepareImageImport({width: 2, height: 1, rgba: Uint8Array.of(127, 83, 7, 255, 1, 2, 3, 0)});
  assert.deepEqual([...prepared.accept().indexedImage.indices], [9, 0]);
  assert.deepEqual([...prepared.accept().transparentPixelMask], [0, 1]);
  const state = prepared.makeMappingState();
  state.assign(brown, 6);
  assert.deepEqual([...prepared.accept(state).indexedImage.indices], [6, 0]);
  const pair = prepareRelatedPhases({
    phaseA: prepareImageImport({width: 2, height: 1, rgba: rgba([orange, brown])}),
    phaseB: prepareImageImport({width: 2, height: 1, rgba: rgba([brown, brown])})
  });
  assert.equal(pair.accept().phaseOnlyMappings[0].targetIndex, 8);
  const reviewed = pair.intent.makeMappingState();
  reviewed.assign(brown, 8);
  const accepted = pair.accept(reviewed);
  assert.deepEqual([...accepted.intent.indexedImage.indices], [8, 8]);
  assert.notEqual(accepted.phaseOnlyMappings[0].targetIndex, 8);
  assert.equal(new Set(accepted.sharedMappings.map(m => m.targetIndex)).size, accepted.sharedMappings.length);
});
