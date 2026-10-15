// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {readFileSync} from "node:fs";

export const paletteFixtureRoot = new URL("../Tests/C64DisplayKitTests/Resources/PaletteMappings/", import.meta.url);
const cases = JSON.parse(readFileSync(new URL("cases.json", paletteFixtureRoot), "utf8"));
export const paletteFixtures = Object.entries(cases).map(([name, record]) => ({name, ...record,
  mappings: record.mappings.map(([rgb, expectedTargetIndex]) => ({
    sourceColor: {r: parseInt(rgb.slice(0, 2), 16), g: parseInt(rgb.slice(2, 4), 16), b: parseInt(rgb.slice(4, 6), 16)},
    expectedTargetIndex
  }))
}));
export const paletteFixture = name => {
  const fixture = paletteFixtures.find(record => record.name === name);
  if (!fixture) throw new Error("Unknown palette fixture: " + name);
  return fixture;
};
