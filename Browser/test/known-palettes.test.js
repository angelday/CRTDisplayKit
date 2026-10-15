// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync, writeFileSync, mkdirSync, copyFileSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {proposeMappings, prepareImageImport, prepareRelatedPhases, readPNGMetadata, CANONICAL_PALETTE} from "../src/import.js";
import {recognizeKnownPalette, recognizeDeclaredPalette, associateDeclaredColors} from "../src/import/known-palettes.js";
import {KNOWN_PALETTE_DATA} from "../src/import/known-palette-data.js";
import {paletteFixtures, paletteFixture} from "../../Verification/palette-fixtures.mjs";
import {expandKnownPaletteCatalog} from "../../Scripts/known-palette-catalog.mjs";

const root = new URL("../../", import.meta.url);
const color = value => ({r: value >> 16, g: (value >> 8) & 255, b: value & 255});
const targets = Array.from({length: 16}, (_, i) => i);
const viceManifest = JSON.parse(readFileSync(new URL("Palettes/VICE/manifest.json", root)));
const vicePalettes = viceManifest.files.map(entry => {
  const bytes = readFileSync(new URL("Palettes/VICE/" + entry.file, root));
  const colors = bytes.toString().split(/\r?\n/).map(line => line.split("#")[0].trim().split(/\s+/))
    .filter(fields => fields.length >= 3 && fields.slice(0, 3).every(v => /^[\da-f]{1,2}$/i.test(v)))
    .map(fields => ({r: parseInt(fields[0], 16), g: parseInt(fields[1], 16), b: parseInt(fields[2], 16)}));
  return {...entry, bytes, colors, id: "vice-" + entry.file.slice(0, -4).toLowerCase().replaceAll("_", "-")};
});

test("compact catalog preserves explicit indices, aliases, and repeated RGBs", () => {
  const metadata = {id: "test", aliases: ["alias"], allowsAmbiguousColors: true};
  const compact = {schemaVersion: 2, palettes: [{...metadata, mappings: [["0102ff", 15], ["0102ff", 2]]}]};
  assert.deepEqual(expandKnownPaletteCatalog(compact), {schemaVersion: 2, palettes: [{...metadata, mappings: [
    {sourceColor: {r: 1, g: 2, b: 255}, targetIndex: 15},
    {sourceColor: {r: 1, g: 2, b: 255}, targetIndex: 2}
  ]}]});
  assert.deepEqual(compact.palettes[0].mappings, [["0102ff", 15], ["0102ff", 2]]);
  for (const pair of [["#0102ff", 2], ["0102f", 2], ["0102gg", 2], ["0102ff", 16], ["0102ff", 1.5], ["0102ff", "2"], ["0102ff", 2, 3], [123, 2]]) {
    assert.throws(() => expandKnownPaletteCatalog({schemaVersion: 2, palettes: [{id: "invalid", mappings: [pair]}]}));
  }
  assert.throws(() => expandKnownPaletteCatalog({...compact, schemaVersion: 1}), /requires schemaVersion 2/);
});

test("both generated runtimes exactly reflect the authoritative catalog", () => {
  const result = spawnSync(process.execPath, [new URL("Scripts/generate-known-palettes.mjs", root).pathname, "--check"], {encoding: "utf8"});
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("known palettes preserve full, sparse, and missing-color subsets in either order", () => {
  // Swift exhausts every subset. Here cover the boundaries and every pair
  // without repeating millions of identical cross-language assertions.
  for (const palette of KNOWN_PALETTE_DATA) {
    const entries = palette.entries;
    const subsets = [entries, ...entries.map(entry => [entry]),
      ...entries.map((_, index) => entries.filter((_, other) => index !== other))];
    for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) subsets.push([entries[i], entries[j]]);
    }
    for (const subset of subsets) {
      for (const selected of [subset, [...subset].reverse()]) {
        assert.deepEqual(proposeMappings(selected.map(([rgb]) => color(rgb))).map(m => m.targetIndex),
          selected.map(([, target]) => target), palette.id);
      }
    }
  }
});

test("stored mappings preserve independently confirmed indices", () => {
  for (const record of paletteFixtures) {
    assert.deepEqual(proposeMappings(record.mappings.map(row => row.sourceColor)).map(m => m.targetIndex), record.mappings.map(row => row.expectedTargetIndex));
    if (record.paletteID) {
      const prepared = prepareImageImport({width: record.mappings.length, height: 1,
        rgba: Uint8Array.from(record.mappings.flatMap(({sourceColor: c}) => [c.r, c.g, c.b, 255]))});
      assert.deepEqual(prepared.sourcePaletteRecognition, {kind: "known", isRecognized: true, paletteIDs: [record.paletteID]});
    }
  }
});

test("VICE tables match upstream indices and aliases", () => {
  const notice = readFileSync(new URL("Browser/VICE-NOTICE.md", root), "utf8");
  assert.equal(vicePalettes.length, 27);
  for (const entry of vicePalettes) {
    assert.equal(createHash("sha256").update(entry.bytes).digest("hex"), entry.sha256);
    assert.ok(notice.includes(entry.bytes.toString().replace(/\r\n/g, "\n").trim()));
    assert.equal(entry.colors.length, 16);
    const profile = KNOWN_PALETTE_DATA.find(p => [p.id, ...p.aliases ?? []].includes(entry.id));
    assert.ok(profile, entry.id);
    for (const [index, c] of entry.colors.entries()) {
      const rgb = c.r << 16 | c.g << 8 | c.b;
      const matches = entry.colors.filter(other => other.r === c.r && other.g === c.g && other.b === c.b);
      if (matches.length > 1) {
        assert.ok(profile.ambiguousColors.includes(rgb));
        assert.equal(recognizeKnownPalette([c], targets), null);
      } else assert.ok(profile.entries.some(([value, target]) => value === rgb && target === index));
    }
    const prepared = prepareImageImport({width: 16, height: 1, rgba: Uint8Array.from(entry.colors.flatMap(c => [c.r, c.g, c.b, 255]))});
    if (entry.distinctRGBs === 16) {
      assert.deepEqual(prepared.sourcePaletteRecognition, {kind: "known", isRecognized: true, paletteIDs: [profile.id, ...profile.aliases ?? []].sort()});
      assert.deepEqual([...prepared.accept().indexedImage.indices], targets);
    } else {
      assert.equal(prepared.sourcePaletteRecognition.kind, "inferred");
      assert.equal(prepared.sourceColors.length, entry.distinctRGBs);
    }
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


test("indexed declaration recognition bounds decoder drift and rejects ambiguity/collisions", () => {
  const black = color(0), white = color(0xffffff);
  assert.deepEqual(associateDeclaredColors([{r: 4, g: 4, b: 4}], [black]), [black]);
  assert.equal(associateDeclaredColors([{r: 7, g: 0, b: 0}], [black]), null);
  assert.equal(associateDeclaredColors([{r: 1, g: 0, b: 0}], [black, color(0x020000)]), null);
  assert.equal(associateDeclaredColors([black, {r: 1, g: 0, b: 0}], [black]), null);
  assert.deepEqual(associateDeclaredColors([black], [black, black]), [black]);
  assert.equal(recognizeDeclaredPalette([black], {isIndexed: false, palette: [black]}), null);
  assert.equal(recognizeDeclaredPalette([{r: 1, g: 2, b: 3}], {isIndexed: true, palette: [color(0x010203)]}), null);
  assert.deepEqual(recognizeDeclaredPalette([{r: 1, g: 1, b: 1}, white], {isIndexed: true, palette: [black, white]}), [0, 1]);
});

test("indexed preparation reuses exact declared identities without altering decoded pixels", () => {
  const record = paletteFixture("armalyte");
  const png = readFileSync(new URL("Tests/C64DisplayKitTests/Resources/PaletteMappings/" + record.source, root));
  const metadata = readPNGMetadata(png);
  const source = record.mappings.map(row => ({r: Math.min(255, row.sourceColor.r + 1), g: Math.min(255, row.sourceColor.g + 1), b: Math.min(255, row.sourceColor.b + 1)}));
  const rgba = Uint8Array.from(source.flatMap(c => [c.r, c.g, c.b, 255]));
  const prepared = prepareImageImport({width: source.length, height: 1, rgba}, {metadata});
  assert.deepEqual([...prepared.accept().indexedImage.indices], record.mappings.map(row => row.expectedTargetIndex));
  assert.deepEqual(prepared.sourceImage.rgba, rgba);
  assert.deepEqual(recognizeDeclaredPalette(prepared.sourceColors, metadata), prepared.proposedMappings.map(row => row.targetIndex));
});


test("catalog generation rejects redundant profiles, undeclared collisions, and alias reuse", () => {
  const directory = mkdtempSync(join(tmpdir(), "c64displaykit-palette-duplicate-"));
  try {
    mkdirSync(join(directory, "Scripts"));
    mkdirSync(join(directory, "Palettes"));
    mkdirSync(join(directory, "Browser/src/import"), {recursive: true});
    writeFileSync(join(directory, "package.json"), JSON.stringify({private: true, type: "module"}));
    copyFileSync(new URL("Scripts/generate-known-palettes.mjs", root), join(directory, "Scripts/generate-known-palettes.mjs"));
    copyFileSync(new URL("Scripts/known-palette-catalog.mjs", root), join(directory, "Scripts/known-palette-catalog.mjs"));
    copyFileSync(new URL("Browser/src/import/shared.js", root), join(directory, "Browser/src/import/shared.js"));
    const catalog = JSON.parse(readFileSync(new URL("Palettes/known-palettes.json", root)));
    const duplicate = structuredClone(catalog.palettes[0]);
    duplicate.id = "hawkeye-copy";
    duplicate.mappings = duplicate.mappings.slice(0, 3);
    catalog.palettes.push(duplicate);
    writeFileSync(join(directory, "Palettes/known-palettes.json"), JSON.stringify(catalog));
    const result = spawnSync(process.execPath, [join(directory, "Scripts/generate-known-palettes.mjs"), "--check"], {encoding: "utf8"});
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /hawkeye-copy is already covered by hawkeye/);
    catalog.palettes.pop();
    const monochrome = catalog.palettes.find(p => p.allowsAmbiguousColors);
    delete monochrome.allowsAmbiguousColors;
    writeFileSync(join(directory, "Palettes/known-palettes.json"), JSON.stringify(catalog));
    const collision = spawnSync(process.execPath, [join(directory, "Scripts/generate-known-palettes.mjs"), "--check"], {encoding: "utf8"});
    assert.notEqual(collision.status, 0);
    assert.match(collision.stderr, /duplicate source RGB requires explicit ambiguity declaration/);
    monochrome.allowsAmbiguousColors = true;
    catalog.palettes[0].aliases = [catalog.palettes[1].id];
    writeFileSync(join(directory, "Palettes/known-palettes.json"), JSON.stringify(catalog));
    const alias = spawnSync(process.execPath, [join(directory, "Scripts/generate-known-palettes.mjs"), "--check"], {encoding: "utf8"});
    assert.notEqual(alias.status, 0);
    assert.match(alias.stderr, /duplicate palette id or alias/);
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
});


test("pepto-default is the public canonical palette and retains the canonical fast path", () => {
  const profile = KNOWN_PALETTE_DATA.find(p => p.id === "pepto-default");
  assert.ok(profile);
  const ordered = [...profile.entries].sort((a, b) => a[1] - b[1]);
  assert.deepEqual(ordered.map(([rgb]) => color(rgb)), CANONICAL_PALETTE);
  const rgba = Uint8Array.from(CANONICAL_PALETTE.flatMap(c => [c.r, c.g, c.b, 255]));
  const prepared = prepareImageImport({width: 16, height: 1, rgba});
  assert.equal(prepared.status, "alreadyCanonical");
  assert.deepEqual([...prepared.accept().indexedImage.indices], targets);
});


test("recognition describes the actual proposal and survives editable accepted snapshots", () => {
  const source = {r: 198, g: 146, b: 50};
  const prepared = prepareImageImport({width: 1, height: 1, rgba: Uint8Array.of(198, 146, 50, 255)});
  assert.deepEqual(prepared.sourcePaletteRecognition, {kind: "known", isRecognized: true, paletteIDs: ["hawkeye"]});
  assert.ok(Object.isFrozen(prepared.sourcePaletteRecognition));
  assert.ok(Object.isFrozen(prepared.sourcePaletteRecognition.paletteIDs));
  const original = prepared.accept();
  assert.equal(original.preparedImport, prepared);
  assert.equal(original.usesProposedMapping, true);
  const state = prepared.makeMappingState();
  state.assign(source, 1);
  const edited = prepared.accept(state);
  assert.equal(edited.preparedImport, prepared);
  assert.equal(edited.usesProposedMapping, false);
  assert.equal(edited.sourcePaletteRecognition, prepared.sourcePaletteRecognition);
  const current = edited.preparedImport.makeMappingState();
  current.replaceMappings(edited.acceptedMappings);
  assert.deepEqual([...edited.preparedImport.accept(current).indexedImage.indices], [1]);
  state.resetToInitialMappings();
  assert.equal(prepared.accept(state).usesProposedMapping, true);
  const inferred = prepareImageImport({width: 1, height: 1, rgba: Uint8Array.of(1, 2, 3, 255)});
  assert.deepEqual(inferred.sourcePaletteRecognition, {kind: "inferred", isRecognized: false, paletteIDs: []});
  const canonical = prepareImageImport({width: 1, height: 1, rgba: Uint8Array.of(0, 0, 0, 255)});
  assert.deepEqual(canonical.sourcePaletteRecognition, {kind: "canonical", isRecognized: true, paletteIDs: []});
});

test("indexed decoder association reports a verified profile without trusting arbitrary declarations", () => {
  const record = paletteFixture("armalyte");
  const metadata = readPNGMetadata(readFileSync(new URL("Tests/C64DisplayKitTests/Resources/PaletteMappings/" + record.source, root)));
  const rgba = Uint8Array.from(record.mappings.flatMap(row => [Math.min(255, row.sourceColor.r + 1), Math.min(255, row.sourceColor.g + 1), Math.min(255, row.sourceColor.b + 1), 255]));
  const prepared = prepareImageImport({width: record.mappings.length, height: 1, rgba}, {metadata});
  assert.deepEqual(prepared.sourcePaletteRecognition, {kind: "known", isRecognized: true, paletteIDs: ["armalyte"]});
  const unrelated = prepareImageImport({width: 1, height: 1, rgba: Uint8Array.of(40, 3, 7, 255)}, {metadata});
  assert.equal(unrelated.sourcePaletteRecognition.kind, "inferred");
});
