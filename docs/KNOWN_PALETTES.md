# Verified Source Palettes

Automatic import first preserves canonical RGB identities, then recognizes exact subsets of verified source palettes, then falls back to the existing CIEDE2000/Hungarian matcher. Both Swift and browser APIs use this policy, including PNG preparation, automatic acceptance, the CLI, browser convenience/controller/component layers, and related-phase preparation. Canonical index order, source pixels, alpha rules, display settings, renderer math, and review/edit APIs retain their existing contracts.

## Disk Layout

- `Palettes/known-palettes.json` is the authoritative source RGB → canonical C64 index catalog. It contains mapping data only, with stable profile IDs. The current IDs label the example artwork used for confirmation; they do not identify the original palette generator.
- `Tests/C64DisplayKitTests/Resources/PaletteMappings/` holds the original PNGs and adjacent JSON records for Hawkeye, Iron Lord title, and Iron Lord castle. Each record contains the filename and source RGB → previously observed index → user-confirmed expected index. Observed indices preserve the pre-recognition baseline; current imports are checked against expected indices.
- `Sources/C64DisplayKit/Import/C64KnownPaletteData.swift` and `Browser/src/import/known-palette-data.js` are generated runtime tables. The browser archive includes its generated table and recognizer, but excludes the source catalog, artwork, tests, and generation script. Swift also embeds its table directly; neither runtime reads the checkout or performs a network fetch.
- `docs/PALETTE_MAPPING_CASES.md` is the readable mapping record. Artwork provenance remains in `docs/FIXTURES.md` and `docs/PROVENANCE.md`.

## Recognition Rules

Every visible decoded RGB color must occur exactly in a registered profile. A full palette and any nonempty subset use the same identities, independent of image dimensions, pixel counts, color encounter order, or filename. Hawkeye records the fifteen identities supplied by the user; its absent purple RGB value is not invented. Iron Lord records all sixteen assignments confirmed from the title screen; the nine-color castle scene uses the corresponding subset.

If several profiles cover the entire visible palette, all must agree on every used C64 identity. A disagreement, an unknown source color, or a nonunique target assignment returns to the existing matcher for the whole input. Partial profile matches do not reserve individual colors. Recognition does not use RGB tolerances, approximate palette fingerprints, brightness normalization, frequency weighting, or image-specific routes. A one-color image can be recognized when all covering profiles agree on its identity.

Recognized noncanonical imports retain needs-mapping status and their editable proposals. Review edits and explicit accepted mappings remain authoritative. For phase-only colors, recognized targets must all be available after reserving the reviewed intent targets; otherwise the existing constrained matcher handles those colors. No registered entry can override a reviewed intent target or introduce a duplicate target.

## Adding A Palette

1. Copy a representative original PNG into PaletteMappings and record its source RGB values, observed proposal, and independently confirmed expected assignments. Preserve the source bytes and record artwork provenance separately from the code license.
2. Add a profile to Palettes/known-palettes.json using those confirmed identities. Include only verified source RGB values, with unique colors and target indices in 0...15. Reuse an existing profile for subset images instead of adding a second copy.
3. Run `node Scripts/generate-known-palettes.mjs` and commit both generated runtime tables with the catalog. The generator validates entries and canonical RGB identities; `--check` detects stale generated files.
4. Add the case to native and browser fixture checks. Run the existing regression corpus as well as exact subset, conflicting-profile, unknown-color, manual-edit, and phase-target checks. Confirm real PNG decoding and installed browser consumers before accepting the change.

## Verification

[The verification record](KNOWN_PALETTES_VERIFICATION.md) separates automated mapping/export/render checks from user-owned visual acceptance. Existing frozen import baselines and rendering thresholds remain unchanged.
