// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

export const defaultRoot = fileURLToPath(new URL("../../Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/", import.meta.url));
export function expandPixels(value) {
  assert.ok(Array.isArray(value.colors) && Array.isArray(value.runs));
  value.colors.forEach((color) => {
    assert.equal(color.length, 4);
    color.forEach((byte) => assert.ok(Number.isInteger(byte) && byte >= 0 && byte <= 255));
  });
  const rgba = [];
  for (const [index, count] of value.runs) {
    assert.ok(Number.isInteger(index) && index >= 0 && index < value.colors.length);
    assert.ok(Number.isInteger(count) && count > 0);
    for (let i = 0; i < count; i++) rgba.push(...value.colors[index]);
  }
  return new Uint8Array(rgba);
}
export async function checkFixtures(root = defaultRoot) {
  const read = async (name) => JSON.parse(await readFile(resolve(root, name), "utf8"));
  const [input, expected, manifest, schema] = await Promise.all([read("cases.json"), read("expected.json"), read("manifest.json"), read("schema.json")]);
  for (const value of [input, expected, manifest]) assert.equal(value.schemaVersion, 1);
  assert.equal(schema.$defs.input.properties.schemaVersion.const, 1);
  const files = manifest.files.map((entry) => entry.path);
  assert.equal(new Set(files).size, files.length);
  for (const entry of manifest.files) {
    assert.ok(!entry.path.includes("..") && !entry.path.startsWith("/"));
    const bytes = await readFile(resolve(root, entry.path));
    assert.equal(bytes.length, entry.bytes); assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256);
  }
  let cases = 0;
  for (const [group, count] of Object.entries(manifest.counts)) {
    assert.equal(input[group].length, count); assert.equal(expected[group].length, count);
    const ids = input[group].map((entry) => entry.id);
    assert.equal(new Set(ids).size, count); assert.deepEqual(expected[group].map((entry) => entry.id), ids);
    cases += count;
  }
  for (const entry of input.rawCases) {
    const rgba = expandPixels(entry.pixels);
    const observation = expected.rawCases.find((value) => value.id === entry.id);
    if (!["invalid-byte-count", "invalid-dimensions"].includes(entry.id)) assert.equal(rgba.length, entry.width * entry.height * 4);
    if (observation.indices) assert.equal(observation.indices.reduce((sum, run) => sum + run[1], 0), entry.width * entry.height);
    if (observation.status === "needsMapping") {
      assert.equal(new Set(observation.targetIndices).size, observation.sourceColors.length);
      assert.equal(observation.proposedPalette.length, 16);
    }
  }
  for (const entry of input.pngCases) assert.ok(files.includes(entry.path));
  return {schemaVersion: 1, cases, files: files.length, input, expected, manifest};
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await checkFixtures(process.argv[2]);
  console.log(`Shared import fixture integrity passed: ${report.cases} cases; ${report.files} pinned files. This is an integrity check; BrowserImportParity verifies the current browser/native behavior.`);
}
