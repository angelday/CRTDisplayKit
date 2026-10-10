// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {colorKey, ownColor} from "../Browser/src/import/shared.js";

assert.ok(process.argv[2], "usage: node Scripts/check-known-palette.mjs path/to/mapping-record.json");
const record = JSON.parse(await readFile(process.argv[2], "utf8"));
const catalog = JSON.parse(await readFile(new URL("../Palettes/known-palettes.json", import.meta.url), "utf8"));
const rows = record.mappings.map(row => ({sourceColor: ownColor(row.sourceColor), targetIndex: row.expectedTargetIndex}));
assert.ok(rows.length > 0 && rows.length <= 16);
assert.equal(new Set(rows.map(row => colorKey(row.sourceColor))).size, rows.length);
assert.equal(new Set(rows.map(row => row.targetIndex)).size, rows.length);
assert.ok(rows.every(row => Number.isInteger(row.targetIndex) && row.targetIndex >= 0 && row.targetIndex < 16));
const known = new Map();
for (const palette of catalog.palettes) {
  const lookup = new Map(palette.mappings.map(row => [colorKey(row.sourceColor), row.targetIndex]));
  const same = rows.filter(row => lookup.get(colorKey(row.sourceColor)) === row.targetIndex).length;
  const conflicts = rows.filter(row => lookup.has(colorKey(row.sourceColor)) && lookup.get(colorKey(row.sourceColor)) !== row.targetIndex).length;
  console.log(`${palette.id}: ${same}/${rows.length} confirmed entries already present; ${conflicts} conflicting identities${same === rows.length ? "; complete coverage, reuse this profile" : ""}`);
  for (const row of palette.mappings) {
    const key = colorKey(row.sourceColor);
    if (!known.has(key)) known.set(key, new Set());
    known.get(key).add(row.targetIndex);
  }
}
const added = rows.filter(row => !known.get(colorKey(row.sourceColor))?.has(row.targetIndex));
console.log(`${added.length} new RGB → index assignments`);
for (const row of added) console.log(`${row.sourceColor.r}, ${row.sourceColor.g}, ${row.sourceColor.b} → ${row.targetIndex}`);
