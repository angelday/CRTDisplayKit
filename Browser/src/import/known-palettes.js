// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {colorKey} from "./shared.js";
import {KNOWN_PALETTE_DATA} from "./known-palette-data.js";

// Every visible color must belong to a profile. Multiple covering profiles
// must agree on all used identities; partial matches never reserve targets.
export function recognizeKnownPalette(colors, available, palettes = KNOWN_PALETTE_DATA) {
  if (colors.length === 0) return null;
  let agreed = null;

  for (const palette of palettes) {
    const lookup = new Map(palette.entries);
    const targets = colors.map(color => lookup.get(colorKey(color)));
    if (targets.some(target => target === undefined)) continue;
    if (new Set(targets).size !== targets.length) return null;
    if (agreed && targets.some((target, index) => target !== agreed[index])) return null;
    agreed = targets;
  }

  if (!agreed) return null;
  const permitted = new Set(available);
  return agreed.every(target => permitted.has(target)) ? agreed : null;
}
