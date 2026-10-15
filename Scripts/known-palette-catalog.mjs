// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

// Compact authoring format only; generated runtimes keep their existing shapes.
export function expandKnownPaletteCatalog(catalog) {
  assert.equal(catalog.schemaVersion, 2, "known palette catalog requires schemaVersion 2");
  assert.ok(Array.isArray(catalog.palettes), "catalog palettes must be an array");
  return {...catalog, palettes: catalog.palettes.map(palette => {
    assert.ok(Array.isArray(palette.mappings), "palette mappings must be an array");
    return {...palette, mappings: palette.mappings.map(pair => {
      assert.ok(Array.isArray(pair) && pair.length === 2, "mapping must be [hexRGB, C64 index]");
      const [rgb, targetIndex] = pair;
      assert.equal(typeof rgb, "string", "RGB must be a six-digit lowercase hex string");
      assert.match(rgb, /^[0-9a-f]{6}$/, "RGB must be a six-digit lowercase hex string");
      assert.ok(Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < 16, "C64 index must be in 0...15");
      return {sourceColor: {r: parseInt(rgb.slice(0, 2), 16), g: parseInt(rgb.slice(2, 4), 16), b: parseInt(rgb.slice(4, 6), 16)}, targetIndex};
    })};
  })};
}

export async function readKnownPaletteCatalog(url) {
  return expandKnownPaletteCatalog(JSON.parse(await readFile(url, "utf8")));
}
