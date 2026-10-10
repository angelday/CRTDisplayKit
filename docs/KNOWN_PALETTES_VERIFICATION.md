# Known Palette Recognition Verification

This is the historical verification of the initial Hawkeye/Iron Lord catalog. The later [Armalyte record](ARMALYTE_PALETTE_VERIFICATION.md) covers the expanded catalog, indexed declaration recognition, and current checks.

October 10, 2026. Status: implementation and automated checks passed. User-owned native/browser visual acceptance remains pending. No application was launched, package published, or Git content staged/committed.

## Delivered

Palettes/known-palettes.json is the authoritative catalog. Hawkeye contains the fifteen assignments supplied in the user's screenshot; Iron Lord contains all sixteen title-screen assignments confirmed by the user. The castle's nine expected assignments reuse that profile. Original PNGs and adjacent source RGB → historical observed index → expected index records share Tests/C64DisplayKitTests/Resources/PaletteMappings. The artwork bytes are unchanged. The original Iron Lord files were moved from ImportPNGs, with the package test loader and fixture inventory updated.

The generator writes checked Swift and JavaScript runtime tables. Ordinary and constrained proposal paths now recognize exact, fully covered source palettes before the unchanged CIEDE2000/Hungarian fallback. Conflicting profiles, unknown colors, duplicate identities, and reserved phase targets retain the fallback. Explicit review edits remain authoritative. No renderer, shader, palette calibration, output geometry, archived source, existing frozen observation, or numerical threshold changed.

## Automated Checks

| Check | Result |
|---|---|
| Generated table consistency | Both runtimes exactly reflect the JSON catalog; --check passes. |
| Node regression suite | 56 tests passed, zero failures/skips. |
| Native package suite | 71 XCTest cases passed, zero failures/skips; renderer golden comparisons and positive Metal execution cases ran. |
| Known palette subsets | All 98,302 nonempty subsets across the two profiles retain expected identities in both Swift and JavaScript, including reversed source order. |
| Original PNG fixtures | Hawkeye, Iron Lord title, and Iron Lord castle map every accepted pixel to the confirmed index in native and real browser preparation. |
| Browser/package fixture checks | Chromium 151.0.7922.34 and WebKit 26.5, checkout and installed package: 15 checks per run, covering assignments, accepted pixels, indexed PNG round trips, convenience frames, and component frames. |
| Existing shared import corpus | All 365 frozen observations retain exact Node/native-baseline/Chromium/WebKit agreement; installed-package core check passes. |
| Existing three-layer examples | Chromium/WebKit at DPR 1/2, checkout and installed: 22 assertions and 8 recorded frames per run pass. |
| Browser runtime archive | 20 intended files, seven unchanged public entry paths, zero runtime dependencies; source catalog/artwork/tests excluded. |
| Native Release library/CLI | Build passed in isolated storage. |
| Native consuming application | Isolated Release build passed; compilation does not establish UI behavior. |
| Fixture/storage audit | Shared PNGs match their supplied/original bytes; current fixture hashes/paths, expected mappings, and catalog generation checked. |

The shared corpus remains a historical regression/parity baseline. The new confirmed mapping records are independent correctness expectations, not generated expected outputs from the new matcher. Exhaustive subset checks retain those catalog identities; separate tests exercise conflicting/agreed profile overlaps, incomplete coverage, empty/duplicate input, binary masks, manual edits, and reviewed intent targets during phase-only fallback.

No low-level rendering changes required a new original-source/historical PNG comparison run. Native renderer goldens ran unchanged; browser fixture checks compare frames produced from inferred indices with frames from the independent expected indices through the unchanged renderer. The existing accepted Chromium historical-reference limitation remains recorded separately in BROWSER_COMPATIBILITY_ACCEPTANCE.md; no claim that those strict comparisons now pass is made here.

## Reproduction

From the repository root:

```sh
node Scripts/generate-known-palettes.mjs --check
node --test Browser/test/*.test.js
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-known-palettes.mjs /tmp/c64displaykit-known-palettes-browser
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-known-palettes-import-core
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-readiness.mjs /tmp/c64displaykit-known-palettes-readiness
```

Native/Node logs are in /tmp/c64displaykit-known-palettes-native.log, /tmp/c64displaykit-known-palettes-node.log, and /tmp/c64displaykit-known-palettes-release.log. Browser report.json files are in the corresponding three output directories above. All verification browsers and temporary servers closed after completion.

## User Checks

Open each of the three PNGs in the native import review and browser examples. Confirm the proposed colors visually, compare Pixels/Display output, edit and accept a mapping, and export/reopen an indexed PNG. Existing laced import/playback remains worth checking with real artwork; automated phase tests verify reserved-target and shared-assignment behavior, not the visual experience. Exact recognition intentionally covers only registered RGB values; modified or unknown palettes still use the existing matcher.
