// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CANONICAL_PALETTE,
  prepareImageImport,
  prepareRelatedPhases,
  prepareMatchingRelatedPhases,
} from "../src/import.js";

const pixel = color => [color.r, color.g, color.b, 255];
const prepare = rgba => prepareImageImport({ width: rgba.length / 4, height: 1, rgba: Uint8Array.from(rgba) });
const mapping = accepted => new Map(accepted.sharedMappings.map(value => [JSON.stringify(value.sourceColor), value.targetIndex]));

test("matching phases ignore source order, frequency, and clear RGB", () => {
  const red = pixel(CANONICAL_PALETTE[2]);
  const blue = pixel(CANONICAL_PALETTE[6]);
  const a = prepare([...red, ...red, ...blue, 0, 0, 0, 0]);
  const b = prepare([...blue, 41, 72, 99, 0, ...red, ...blue]);
  const accepted = prepareMatchingRelatedPhases({ phaseA: a, phaseB: b }).accept();
  assert.deepEqual([...accepted.phaseA.indexedImage.indices], [2, 2, 6, 0]);
  assert.deepEqual([...accepted.phaseB.indexedImage.indices], [6, 0, 2, 6]);
  assert.deepEqual([...accepted.phaseA.transparentPixelMask], [0, 0, 0, 1]);
  assert.deepEqual([...accepted.phaseB.transparentPixelMask], [0, 1, 0, 0]);
});

test("matching phases reject known subsets and one-level source differences", () => {
  const red = pixel(CANONICAL_PALETTE[2]);
  const white = pixel(CANONICAL_PALETTE[1]);
  const a = prepare([...red, ...white]);
  const subset = prepare([...red, ...red]);
  const changed = prepare([red[0] + 1, ...red.slice(1), ...white]);
  for (const phaseB of [subset, changed]) {
    assert.throws(() => prepareMatchingRelatedPhases({ phaseA: a, phaseB }), { domain: "relatedPhase", code: "mismatchedPalettes" });
  }
  assert.doesNotThrow(() => prepareRelatedPhases({ phaseA: a, phaseB: subset }));
});

test("full shared palette keeps targets for colors discarded from intent", () => {
  const a = prepare(CANONICAL_PALETTE.flatMap(pixel));
  const b = prepare([...CANONICAL_PALETTE.slice(1), CANONICAL_PALETTE[0]].flatMap(pixel));
  const pair = prepareMatchingRelatedPhases({ phaseA: a, phaseB: b });
  const accepted = pair.accept();
  assert.deepEqual([...accepted.intent.usedCanonicalIndices], [1, 3, 5, 7, 9, 11, 13, 15]);
  assert.deepEqual([...accepted.phaseA.indexedImage.indices], Array.from({ length: 16 }, (_, i) => i));
  assert.deepEqual([...accepted.phaseB.indexedImage.indices], [...Array.from({ length: 15 }, (_, i) => i + 1), 0]);
  assert.equal(accepted.intent.sourcePaletteRecognition.kind, "canonical");
  assert.equal(accepted.intent.usesProposedMapping, true);
  const swapped = prepareMatchingRelatedPhases({ phaseA: b, phaseB: a, evenColumnPhase: "phaseA" }).accept();
  assert.deepEqual(mapping(accepted), mapping(swapped));
  assert.deepEqual(accepted.intent.indexedImage, swapped.intent.indexedImage);
  const state = pair.intent.makeMappingState();
  state.assign(state.sourceColors[0], 0);
  const edited = pair.accept(state);
  assert.equal(new Set(edited.sharedMappings.map(value => value.targetIndex)).size, 16);
  for (const image of [edited.intent, edited.phaseA, edited.phaseB]) {
    for (const value of image.acceptedMappings) assert.equal(mapping(edited).get(JSON.stringify(value.sourceColor)), value.targetIndex);
  }
});

test("unknown matching phases use one shared perceptual proposal", () => {
  const red = [124, 45, 52, 255];
  const white = [248, 248, 248, 255];
  const a = prepare([...red, ...white]);
  const b = prepare([...white, ...red]);
  const result = prepareMatchingRelatedPhases({ phaseA: a, phaseB: b }).accept();
  assert.equal(result.intent.sourcePaletteRecognition.kind, "inferred");
  const expected = new Map(a.proposedMappings.map(value => [JSON.stringify(value.sourceColor), value.targetIndex]));
  assert.deepEqual(mapping(result), expected);
});

test("matching phase errors preserve geometry, format, limits, and empty-intent validation", () => {
  const red = pixel(CANONICAL_PALETTE[2]);
  const a = prepare([...red, ...red]);
  assert.throws(() => prepareMatchingRelatedPhases({ phaseA: a, phaseB: prepare(red) }), { code: "mismatchedDimensions" });
  assert.throws(() => prepareMatchingRelatedPhases({ phaseA: a, phaseB: a, limits: { maximumPixelCount: 1, maximumDimension: 16 } }), { code: "imageTooLarge" });
  const tagged = prepareImageImport({ width: 2, height: 1, rgba: Uint8Array.from([...red, ...red]), colorSpace: "deviceRGB" });
  assert.throws(() => prepareMatchingRelatedPhases({ phaseA: a, phaseB: tagged }), { code: "incompatiblePixelFormat" });
  const clear = [0, 0, 0, 0];
  assert.throws(() => prepareMatchingRelatedPhases({ phaseA: prepare([...red, ...clear]), phaseB: prepare([...clear, ...red]) }), { code: "noVisiblePixels" });
});

test("the matching helper is exported without DOM or scheduling", async () => {
  assert.equal(typeof document, "undefined");
  const api = await import("@c64displaykit/canvas");
  assert.equal(api.prepareMatchingRelatedPhases, prepareMatchingRelatedPhases);
  assert.throws(() => api.prepareMatchingRelatedPhases({ phaseA: {}, phaseB: {} }), { code: "invalidPreparedImport" });
});
