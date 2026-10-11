// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {CANONICAL_PALETTE, colorKey} from "../Browser/src/import/shared.js";

const root = new URL("../", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("Palettes/known-palettes.json", root), "utf8"));
assert.equal(catalog.schemaVersion, 1);
assert.ok(Array.isArray(catalog.palettes));
const ids = new Set();
const canonical = new Map(CANONICAL_PALETTE.map((color, index) => [colorKey(color), index]));
for (const palette of catalog.palettes) {
  assert.match(palette.id, /^[a-z][a-z0-9-]*$/);
  assert.ok(!ids.has(palette.id), "duplicate palette id");
  ids.add(palette.id);
  assert.ok(palette.mappings.length > 0 && palette.mappings.length <= 16);
  const colors = new Set(), indices = new Set();
  for (const {sourceColor, targetIndex} of palette.mappings) {
    assert.ok([sourceColor.r, sourceColor.g, sourceColor.b].every(v => Number.isInteger(v) && v >= 0 && v <= 255));
    assert.ok(Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < 16);
    const key = colorKey(sourceColor);
    assert.ok(!colors.has(key), "duplicate source RGB");
    assert.ok(!indices.has(targetIndex), "duplicate C64 index");
    if (canonical.has(key)) assert.equal(targetIndex, canonical.get(key), "canonical RGB identity must remain authoritative");
    colors.add(key);
    indices.add(targetIndex);
  }
}
// The named default must remain the public canonical palette, not a second
// independently drifting definition of the default RGB values.
const defaultPalette = catalog.palettes.find(p => p.id === "pepto-default");
if (defaultPalette) {
  assert.equal(defaultPalette.mappings.length, CANONICAL_PALETTE.length);
  for (const mapping of defaultPalette.mappings) {
    assert.equal(colorKey(mapping.sourceColor), colorKey(CANONICAL_PALETTE[mapping.targetIndex]), "pepto-default must match canonical RGB values");
  }
}

// Redundant full/subset definitions do not add coverage. Shared entries in
// distinct verified combinations may share existing entries.
for (const palette of catalog.palettes) {
  const redundant = catalog.palettes.find(other => {
    if (other === palette) return false;
    const lookup = new Map(other.mappings.map(m => [colorKey(m.sourceColor), m.targetIndex]));
    return palette.mappings.every(m => lookup.get(colorKey(m.sourceColor)) === m.targetIndex);
  });
  assert.ok(!redundant, `${palette.id} is already covered by ${redundant?.id}; reuse the existing profile`);
}
const header = "// SPDX-License-Identifier: GPL-2.0-or-later\n// Copyright (C) 2026 Jozsef Schaffer\n// Generated from Palettes/known-palettes.json by Scripts/generate-known-palettes.mjs.\n// Edit the catalog, then regenerate both runtimes.\n\n";
const js = header + "export const KNOWN_PALETTE_DATA = Object.freeze([\n" + catalog.palettes.map(p =>
  `  Object.freeze({\n    id: "${p.id}",\n    entries: Object.freeze([\n` + p.mappings.map(m =>
    `      Object.freeze([0x${colorKey(m.sourceColor).toString(16).padStart(6, "0")}, ${m.targetIndex}]),`
  ).join("\n") + "\n    ])\n  }),"
).join("\n") + "\n]);\n";
const swift = header + "enum C64KnownPaletteData {\n    static let palettes: [C64KnownPalette] = [\n" + catalog.palettes.map(p =>
  `        C64KnownPalette(id: "${p.id}", mappings: [\n` + p.mappings.map(m =>
    `            C64RGBColor(r: ${m.sourceColor.r}, g: ${m.sourceColor.g}, b: ${m.sourceColor.b}): ${m.targetIndex},`
  ).join("\n") + "\n        ]),"
).join("\n") + "\n    ]\n}\n";
for (const [path, content] of [
  ["Browser/src/import/known-palette-data.js", js],
  ["Sources/C64DisplayKit/Import/C64KnownPaletteData.swift", swift]
]) {
  const url = new URL(path, root);
  if (process.argv.includes("--check")) assert.equal(await readFile(url, "utf8"), content, path + " is stale");
  else await writeFile(url, content);
}
console.log(process.argv.includes("--check") ? "Known palette tables are current." : "Generated Swift and JavaScript known palette tables.");
