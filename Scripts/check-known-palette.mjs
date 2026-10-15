// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {colorKey, ownColor} from "../Browser/src/import/shared.js";
import {readKnownPaletteCatalog} from "./known-palette-catalog.mjs";

assert.ok(process.argv[2], "usage: node Scripts/check-known-palette.mjs path/to/mapping-record.json [case-name]");
const input = JSON.parse(await readFile(process.argv[2], "utf8"));
const record = process.argv[3] ? input[process.argv[3]] : input;
assert.ok(record?.mappings, "No mapping record found");
const catalog = await readKnownPaletteCatalog(new URL("../Palettes/known-palettes.json", import.meta.url));
const rows = record.mappings.map(row => {
  if (!Array.isArray(row)) return {sourceColor: ownColor(row.sourceColor), targetIndex: row.expectedTargetIndex};
  const [hex, targetIndex] = row;
  assert.match(hex, /^[0-9a-f]{6}$/);
  return {sourceColor: {r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16)}, targetIndex};
});
assert.ok(rows.length > 0 && rows.length <= 16);
assert.ok(record.allowsAmbiguousColors === true || new Set(rows.map(row => colorKey(row.sourceColor))).size === rows.length);
assert.equal(new Set(rows.map(row => row.targetIndex)).size, rows.length);
assert.ok(rows.every(row => Number.isInteger(row.targetIndex) && row.targetIndex >= 0 && row.targetIndex < 16));
const known = new Map();
const requested = new Map();
for (const row of rows) {
  const key = colorKey(row.sourceColor);
  if (!requested.has(key)) requested.set(key, new Set());
  requested.get(key).add(row.targetIndex);
}
for (const palette of catalog.palettes) {
  const lookup = new Map();
  for (const row of palette.mappings) {
    const key = colorKey(row.sourceColor);
    if (!lookup.has(key)) lookup.set(key, new Set());
    lookup.get(key).add(row.targetIndex);
  }
  const same = rows.filter(row => lookup.get(colorKey(row.sourceColor))?.has(row.targetIndex)).length;
  const conflicts = rows.filter(row => lookup.has(colorKey(row.sourceColor)) && !lookup.get(colorKey(row.sourceColor)).has(row.targetIndex)).length;
  const covered = [...requested].every(([rgb, targets]) => lookup.get(rgb)?.size === targets.size && [...targets].every(index => lookup.get(rgb).has(index)));
  console.log(`${palette.id}: ${same}/${rows.length} confirmed entries already present; ${conflicts} conflicting identities${covered ? "; complete coverage, reuse this profile" : ""}`);
  for (const row of palette.mappings) {
    const key = colorKey(row.sourceColor);
    if (!known.has(key)) known.set(key, new Set());
    known.get(key).add(row.targetIndex);
  }
}
const added = rows.filter(row => !known.get(colorKey(row.sourceColor))?.has(row.targetIndex));
console.log(`${added.length} new RGB → index assignments`);
for (const row of added) console.log(`${row.sourceColor.r}, ${row.sourceColor.g}, ${row.sourceColor.b} → ${row.targetIndex}`);
