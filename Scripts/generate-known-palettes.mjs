/*
Validates Palettes/known-palettes.json and generates the embedded runtime tables:
  Sources/CRTDisplayKit/C64/C64KnownPaletteData.swift
  JavaScript/src/internal/import/known-palette-data.js
  Cpp/Sources/C64/C64KnownPaletteData.cpp

Run from the repository root to overwrite all three outputs:
  node Scripts/generate-known-palettes.mjs

Validate and fail on stale outputs without writing:
  node Scripts/generate-known-palettes.mjs --check
*/

import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {CANONICAL_PALETTE, colorKey} from "../JavaScript/src/internal/import/shared.js";
import {pathToFileURL} from "node:url";
import {realpathSync} from "node:fs";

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

async function generateKnownPalettes() {
  const root = new URL("../", import.meta.url);
  const catalog = expandKnownPaletteCatalog(JSON.parse(await readFile(new URL("Palettes/known-palettes.json", root), "utf8")));
  assert.ok(Array.isArray(catalog.palettes));
  const ids = new Set();
  const canonical = new Map(CANONICAL_PALETTE.map((color, index) => [colorKey(color), index]));
  const grouped = palette => {
    const groups = new Map();
    for (const mapping of palette.mappings) {
      const key = colorKey(mapping.sourceColor);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mapping);
    }
    return groups;
  };
  for (const palette of catalog.palettes) {
    for (const id of [palette.id, ...palette.aliases ?? []]) {
      assert.match(id, /^[a-z][a-z0-9-]*$/);
      assert.ok(!ids.has(id), "duplicate palette id or alias");
      ids.add(id);
    }
    if (palette.allowsAmbiguousColors !== undefined) assert.equal(palette.allowsAmbiguousColors, true);
    assert.ok(palette.mappings.length > 0 && palette.mappings.length <= 16);
    const colors = new Set(), indices = new Set();
    for (const {sourceColor, targetIndex} of palette.mappings) {
      assert.ok([sourceColor.r, sourceColor.g, sourceColor.b].every(v => Number.isInteger(v) && v >= 0 && v <= 255));
      assert.ok(Number.isInteger(targetIndex) && targetIndex >= 0 && targetIndex < 16);
      const key = colorKey(sourceColor);
      assert.ok(!colors.has(key) || palette.allowsAmbiguousColors === true, "duplicate source RGB requires explicit ambiguity declaration");
      assert.ok(!indices.has(targetIndex), "duplicate C64 index");
      if (canonical.has(key)) assert.equal(targetIndex, canonical.get(key), "canonical RGB identity must remain authoritative");
      colors.add(key);
      indices.add(targetIndex);
    }
    if (palette.allowsAmbiguousColors) assert.ok(colors.size < palette.mappings.length, "ambiguity declaration requires repeated RGBs");
  }
  // The named default must remain the public canonical palette, not a second
  // independently drifting definition of the default RGB values.
  const defaultPalette = catalog.palettes.find(p => p.id === "vice-default");
  assert.ok(defaultPalette, "vice-default canonical profile is required");
  {
    assert.equal(defaultPalette.mappings.length, CANONICAL_PALETTE.length);
    for (const mapping of defaultPalette.mappings) {
      assert.equal(colorKey(mapping.sourceColor), colorKey(CANONICAL_PALETTE[mapping.targetIndex]), "vice-default must match canonical RGB values");
    }
  }

  // Redundant full/subset definitions do not add coverage. Shared entries in
  // distinct verified combinations may share existing entries.
  for (const palette of catalog.palettes) {
    const redundant = catalog.palettes.find(other => {
      if (other === palette) return false;
      const lookup = grouped(other);
      return [...grouped(palette)].every(([key, rows]) => {
        const targets = lookup.get(key)?.map(m => m.targetIndex).sort((a, b) => a - b);
        return targets && JSON.stringify(targets) === JSON.stringify(rows.map(m => m.targetIndex).sort((a, b) => a - b));
      });
    });
    assert.ok(!redundant, `${palette.id} is already covered by ${redundant?.id}; reuse the existing profile`);
  }
  const header = "// Generated from Palettes/known-palettes.json by Scripts/generate-known-palettes.mjs.\n// Edit the catalog, then regenerate the runtimes.\n\n";
  const js = header + "export const KNOWN_PALETTE_DATA = Object.freeze([\n" + catalog.palettes.map(p =>
    `  Object.freeze({\n    id: "${p.id}",\n` + (p.aliases ? `    aliases: Object.freeze(${JSON.stringify(p.aliases)}),\n` : "") +
    (p.allowsAmbiguousColors ? `    ambiguousColors: Object.freeze([${[...grouped(p)].filter(([, rows]) => rows.length > 1).map(([rgb]) => "0x" + rgb.toString(16).padStart(6, "0")).join(", ")}]),\n` : "") +
    "    entries: Object.freeze([\n" + [...grouped(p).values()].filter(rows => rows.length === 1).map(([m]) =>
      `      Object.freeze([0x${colorKey(m.sourceColor).toString(16).padStart(6, "0")}, ${m.targetIndex}]),`
    ).join("\n") + "\n    ])\n  }),"
  ).join("\n") + "\n]);\n";
  const swift = header + "enum C64KnownPaletteData {\n    static let palettes: [C64KnownPalette] = [\n" + catalog.palettes.map(p =>
    `        C64KnownPalette(id: "${p.id}", mappings: [\n` + [...grouped(p).values()].filter(rows => rows.length === 1).map(([m]) =>
      `            C64RGBColor(r: ${m.sourceColor.r}, g: ${m.sourceColor.g}, b: ${m.sourceColor.b}): ${m.targetIndex},`
    ).join("\n") + "\n        ]" +
    (p.aliases ? `, aliases: ${JSON.stringify(p.aliases)}` : "") +
    (p.allowsAmbiguousColors ? `, ambiguousColors: [${[...grouped(p).values()].filter(rows => rows.length > 1).map(([m]) => `C64RGBColor(r: ${m.sourceColor.r}, g: ${m.sourceColor.g}, b: ${m.sourceColor.b})`).join(", ")}]` : "") + "),"
  ).join("\n") + "\n    ]\n}\n";
  const cppColor = color => `{${color.r}, ${color.g}, ${color.b}}`;
  const cpp = header + "#include \"C64ImportInternal.hpp\"\n\nnamespace crtdisplaykit::c64import {\n\n" +
    "const std::vector<KnownPalette>& knownPalettes() {\n    static const std::vector<KnownPalette> palettes = {\n" +
    catalog.palettes.map(p =>
      `        {"${p.id}",\n         {\n` + [...grouped(p).values()].filter(rows => rows.length === 1).map(([m]) =>
        `             {${cppColor(m.sourceColor)}, ${m.targetIndex}},`
      ).join("\n") + "\n         },\n" +
      `         {${(p.aliases ?? []).map(alias => JSON.stringify(alias)).join(", ")}},\n` +
      `         {${[...grouped(p).values()].filter(rows => rows.length > 1).map(([m]) => cppColor(m.sourceColor)).join(", ")}}},`
    ).join("\n") + "\n    };\n    return palettes;\n}\n\n} // namespace crtdisplaykit::c64import\n";
  for (const [path, content] of [
    ["JavaScript/src/internal/import/known-palette-data.js", js],
    ["Sources/CRTDisplayKit/C64/C64KnownPaletteData.swift", swift],
    ["Cpp/Sources/C64/C64KnownPaletteData.cpp", cpp]
  ]) {
    const url = new URL(path, root);
    if (process.argv.includes("--check")) assert.equal(await readFile(url, "utf8"), content, path + " is stale");
    else await writeFile(url, content);
  }
  console.log(process.argv.includes("--check") ? "Known palette tables are current." : "Generated Swift, JavaScript, and C++ known palette tables.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  await generateKnownPalettes();
}
