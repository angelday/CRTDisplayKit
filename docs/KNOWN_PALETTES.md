# Verified Source Palettes

Swift and browser imports share this priority:

1. Preserve exact canonical RGB identities.
2. Recognize an exact subset of a verified palette.
3. Propose distinct targets using CIEDE2000 costs and Hungarian assignment.

Recognition uses all visible source colors, independent of dimensions, frequency, encounter order, and filename. Every covering profile must agree on unique indices. Unknown colors, conflicting identities, or a covering table's ambiguous RGB send the whole input to fallback; partial matches reserve nothing. Explicit reviewed assignments remain authoritative. No calibration fitting or approximate fingerprints are used.

## Catalog

[Palettes/known-palettes.json](../Palettes/known-palettes.json) is authoring data. Schema version 2 uses `["rrggbb", index]` pairs: six lowercase hex digits and an explicit index `0...15`, grouped four per line. Optional `aliases` retain names for identical tables. `allowsAmbiguousColors: true` preserves repeated RGBs with different indices.

`Scripts/known-palette-catalog.mjs` expands it for comparison/generation. Generated Swift and JavaScript tables are embedded runtime source; the catalog, scripts, and fixtures are not runtime dependencies.

| Profiles | Evidence |
|---|---|
| `pepto-default` | Public canonical palette; generator checks it cannot drift |
| `hawkeye` | 15 confirmed identities; missing purple is not invented |
| `iron-lord` | 16 title-screen identities; castle reuses its nine-color subset |
| `armalyte` | 15 confirmed identities; Iron Lord variant with different light gray |
| `c64gfx` | Shared confirmed palette of 54307, 9995178, and 233012; 9988419-lace2 uses a 14-color subset |
| `aseprite` | 16 user-confirmed screenshot samples; label does not certify an upstream definition |
| `vice-*` | 27 pinned VICE 3.10 C64 files; 26 distinct tables, with The64 aliasing Colodore |

Total: 32 distinct tables and 33 IDs including the alias. The three VICE monochrome tables each have nine distinct RGBs for sixteen indices. Generated runtimes retain unique identities and mark collided colors as ambiguous. Unique-color subsets can match; PNG palette positions cannot recover collided identities.

## Indexed PNG Association And Review

Indexed PNGs may use original PLTE RGBs when each visible decoded color associates uniquely within squared RGB distance 48. Ties, collisions, or out-of-bound colors reject this route. Identical PLTE entries coalesce; unused entries do not add visible colors. Truecolor/raw input compares decoded RGB directly. Ordering alone retains encounter-order ties; recognition requires uniqueness.

Known noncanonical imports still have `needsMapping` status. `sourcePaletteRecognition` reports canonical/known/inferred and agreeing IDs. Accepted `preparedImport`, current mappings, and `usesProposedMapping` support review without decoding. Phase-only recognized targets must remain available after reserving intent assignments. See [Swift review](../USAGE.md#recognition-and-reopening-review) and [browser review](../Browser/README.md#source-recognition-and-retained-review).

## Fixture Evidence

`Tests/C64DisplayKitTests/Resources/PaletteMappings/cases.json` stores each PNG filename and independently confirmed `["rrggbb", index]` pairs. The tests check every imported pixel against those pairs. `129117.png` separately exercises general import without a verified palette. Aseprite and Pepto use small swatches.

VICE tests read the original `.vpl` files in [Palettes/VICE](../Palettes/VICE/NOTICE.md) directly, checking all sixteen slots, aliases, and repeated-color ambiguity. They need no PNG copies or duplicate mapping records.

## Adding A Palette

1. Keep a representative PNG or upstream table and independently confirm its RGB → C64 index assignments.
2. Run `node Scripts/check-known-palette.mjs Tests/C64DisplayKitTests/Resources/PaletteMappings/cases.json <case-name>` before editing the catalog. External records with `sourceColor` and `expectedTargetIndex` fields are also accepted without a case name. Reuse full/subset coverage; aliases handle identical tables. Add only verified combinations with distinct target indices. Repeated RGBs require explicit upstream evidence and `allowsAmbiguousColors`.
3. Run `node Scripts/generate-known-palettes.mjs`; include both generated runtime files. `--check` detects stale files. Validation rejects invalid IDs, canonical conflicts, undeclared collisions, and redundant profiles.
4. Verify existing fixtures, subsets, conflicting/unknown colors, edits, reserved phase targets, actual PNG decoding, and installed browser consumers using [Testing](TESTING.md). Preserve frozen expectations and rendering thresholds.
