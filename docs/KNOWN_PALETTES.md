# Verified Source Palettes

Swift, browser, and C++ imports share this priority:

1. Preserve exact canonical RGB identities.
2. Recognize an exact subset of a verified palette.
3. Propose distinct targets using CIEDE2000 costs and Hungarian assignment against two references, Pepto's palette from the `pepto-default` entry and the canonical VICE palette, and keep the assignment with the lower total cost; a tie keeps Pepto's. A source near one family is placed by that family's reference: Pepto's alone sends VICE's purple to light blue and misplaces VICE palettes at other settings, and VICE's alone moves Pepto's grays down a step. Swift, JavaScript, and C++ sum the costs in source order, so they break ties the same way.

The canonical profile uses VICE 3.10 factory brightness 1000, contrast 1250, saturation 1250, tint 1000, and gamma 1000 with the 8565. These factory values come from `src/video/video-resources.c`, including its VICII-specific contrast and saturation overrides. `VICESettings.default` and the JavaScript defaults are the same factory values. Canonical RGBs are literal constants and tests compare them with `VICESettings.displayPalette()` at explicit factory settings and with JavaScript.

Recognition uses all visible source colors, independent of dimensions, frequency, encounter order, and filename. Every covering profile must agree on unique indices. Unknown colors, conflicting identities, or a covering table's ambiguous RGB send the whole input to fallback; partial matches reserve nothing. Explicit reviewed assignments remain authoritative. No calibration fitting or approximate fingerprints are used.

## Catalog

[Palettes/known-palettes.json](../Palettes/known-palettes.json) is authoring data. Schema version 2 uses `["rrggbb", index]` pairs: six lowercase hex digits and an explicit index `0...15`, grouped four per line. Optional `aliases` retain names for identical tables. `allowsAmbiguousColors: true` preserves repeated RGBs with different indices.

`Scripts/generate-known-palettes.mjs` validates the catalog and generates the runtime tables. Generated Swift, JavaScript, and C++ tables are embedded runtime source; the catalog, scripts, and fixtures are not runtime dependencies.

| Profiles | Evidence |
|---|---|
| `vice-default` | Frozen public canonical palette from the 8565 CRT-off color model at VICE 3.10 factory settings; the generator checks its literal RGBs against the JavaScript engine's canonical palette, and `KnownPaletteTests` against the Swift package's |
| `pepto-default` | Pepto's palette, the former canonical palette, retained for exact legacy recognition and as the perceptual fallback's second reference |
| `hawkeye` | 15 identities from the Hawkeye loading screen and purple `bf6efb` from `247914.png`, which uses the same fifteen; the purple was confirmed by comparing every source pixel with the user's corrected indexed PNG |
| `iron-lord` | 16 title-screen identities; castle reuses its nine-color subset |
| `armalyte` | 15 confirmed identities; Iron Lord variant with different light gray |
| `c64gfx` | Shared confirmed palette of 54307, 9995178, and 233012; 9988419-lace2 uses a 14-color subset |
| `aseprite` | 16 user-confirmed screenshot samples; label does not certify an upstream definition |
| `source-56f2` | 16 identities from `56f2.180821.png`, confirmed by comparing every source pixel with the user's corrected indexed PNG; shares thirteen identities with Hawkeye but has different green/light green and a confirmed purple |
| `source-249805` | 7 identities from `249805.png`, confirmed by comparing every source pixel with the user's corrected indexed PNG; its medium gray `9a9a9a` is nearer light gray in CIEDE2000, so fallback alone proposes the wrong gray |

Total: nine distinct tables. No current table repeats an RGB. For a future table that does, generated runtimes retain its unique identities and mark the collided colors as ambiguous: unique-color subsets can match, and PNG palette positions cannot recover collided identities.

## Indexed PNG Association And Review

Indexed PNGs may use original PLTE RGBs when each visible decoded color associates uniquely within squared RGB distance 48. Ties, collisions, or out-of-bound colors reject this route. Identical PLTE entries coalesce; unused entries do not add visible colors. Truecolor/raw input compares decoded RGB directly. Ordering alone retains encounter-order ties; recognition requires uniqueness.

Known noncanonical imports still have `needsMapping` status. `sourcePaletteRecognition` reports canonical/known/inferred and agreeing IDs. Accepted `preparedImport`, current mappings, and `usesProposedMapping` support review without decoding. Phase-only recognized targets must remain available after reserving intent assignments. See [Swift review](../USAGE.md#recognition-and-reopening-review). In the browser, `preparePNG` offers the same review, and the display controller accepts the proposed mapping unless given another.

## Fixture Evidence

`Tests/CRTDisplayKitTests/Resources/PaletteMappings/cases.json` stores each PNG filename and independently confirmed `["rrggbb", index]` pairs. The tests check every imported pixel against those pairs. `129117.png` separately exercises general import without a verified palette. Aseprite and Pepto use small swatches. Pepto imports report known recognition with `pepto-default`; the new VICE identities use the canonical fast path. Canonical PNG layout detection describes the new VICE PLTE, while old Pepto PLTE values continue through verified recognition.

## Adding A Palette

1. Keep a representative PNG or upstream table and independently confirm its RGB → C64 index assignments.
2. Compare with existing catalog entries and reuse full/subset coverage; aliases handle identical tables. Add independently verified mappings to the catalog with distinct target indices. Repeated RGBs require explicit upstream evidence and `allowsAmbiguousColors`.
3. Check that the table is within `C64ImageImportAnalyzer.c64ColorTolerance` of its indices' colors, which `C64ColorMatchTests` asserts for every entry; a table beyond it is a C64 palette the C64-color test would refuse when the table is not recognized. Run `node Scripts/generate-known-palettes.mjs`; include all three generated runtime files, in Swift, JavaScript, and C++. `--check` detects stale files. Validation rejects invalid IDs, canonical conflicts, undeclared collisions, and redundant profiles.
4. Verify existing fixtures, subsets, conflicting/unknown colors, edits, reserved phase targets, actual PNG decoding, and installed browser consumers using [Testing](TESTING.md). Preserve frozen expectations and rendering thresholds.
