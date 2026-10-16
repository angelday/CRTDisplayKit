import { colorKey } from "./shared.js";
import { KNOWN_PALETTE_DATA } from "./known-palette-data.js";

// Every visible color must belong to a profile. Multiple covering profiles
// must agree on all used identities; partial matches never reserve targets.
export function recognizeKnownPalette(colors, available, palettes = KNOWN_PALETTE_DATA) {
  return matchKnownPalette(colors, available, palettes)?.targets ?? null;
}

export function matchKnownPalette(colors, available, palettes = KNOWN_PALETTE_DATA) {
  if (colors.length === 0) {
    return null;
  }
  const ids = [];
  let agreed = null;

  for (const palette of palettes) {
    const lookup = new Map(palette.entries);
    const ambiguous = new Set(palette.ambiguousColors ?? []);
    if (!colors.every((color) => lookup.has(colorKey(color)) || ambiguous.has(colorKey(color)))) {
      continue;
    }
    if (colors.some((color) => ambiguous.has(colorKey(color)))) {
      return null;
    }
    const targets = colors.map((color) => lookup.get(colorKey(color)));
    if (targets.some((target) => target === undefined)) {
      continue;
    }
    if (new Set(targets).size !== targets.length) {
      return null;
    }
    if (agreed && targets.some((target, index) => target !== agreed[index])) {
      return null;
    }
    agreed = targets;
    ids.push(palette.id);
    ids.push(...(palette.aliases ?? []));
  }

  if (!agreed) {
    return null;
  }
  const permitted = new Set(available);
  return agreed.every((target) => permitted.has(target))
    ? { targets: agreed, paletteIDs: ids.sort() }
    : null;
}

// Associate decoder RGB with an indexed PNG's original RGB declarations using
// the existing squared-distance 48 bound. Ties and collisions are rejected.
export function associateDeclaredColors(colors, palette) {
  const unique = [...new Map(palette.map((color) => [colorKey(color), color])).values()];
  const selected = [],
    used = new Set();
  for (const color of colors) {
    let nearest = null,
      minimum = Infinity,
      tied = false;
    for (const entry of unique) {
      const distance =
        (color.r - entry.r) ** 2 + (color.g - entry.g) ** 2 + (color.b - entry.b) ** 2;
      if (distance < minimum) {
        nearest = entry;
        minimum = distance;
        tied = false;
      } else if (distance === minimum) {
        tied = true;
      }
    }
    if (!nearest || minimum > 48 || tied || used.has(colorKey(nearest))) {
      return null;
    }
    selected.push(nearest);
    used.add(colorKey(nearest));
  }
  return selected;
}

export function recognizeDeclaredPalette(colors, metadata) {
  return matchDeclaredPalette(colors, metadata)?.targets ?? null;
}

export function matchDeclaredPalette(colors, metadata) {
  if (!metadata?.isIndexed || !metadata.palette) {
    return null;
  }
  const declared = associateDeclaredColors(colors, metadata.palette);
  return declared
    ? matchKnownPalette(
        declared,
        Array.from({ length: 16 }, (_, i) => i),
      )
    : null;
}
