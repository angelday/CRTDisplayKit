# Armalyte Palette Verification

October 10, 2026. Status: implementation and automated checks passed; visual acceptance remains user-owned. The user confirmed all fifteen source RGB → C64 index assignments in the screenshot. Fourteen were already present in Iron Lord, with no conflicting identities; the new assignment is (239,249,231) → light gray 15. No existing profile covered the complete combination, so a distinct Armalyte profile was added without changing Iron Lord's original light gray. The original PNG and minimal observed/expected mapping record are stored beside the other shared fixtures.

## Indexed PNG Boundary

The PNG is 384x282, indexed at four bits, with sixteen declared entries and fifteen visible colors. The final (0,0,0) palette entry is unused. Native decoding changes some channels by one; declaration recognition matches exact registered PLTE values after a unique decoder association under the established squared-distance bound of 48. Ties, collisions, and out-of-bound colors reject this route. The native fixture expectation reads original indexed samples and their RGB table directly through ImageIO, independently of that association. Source pixels, alpha validation, perceptual fallback, rendering settings, and renderer math remain unchanged.

## Duplicate Checks

Scripts/check-known-palette.mjs reports existing RGB → index entries, conflicting identities, and full/subset coverage for a confirmed mapping record. Run it before every catalog addition, as required by AGENTS.md and the catalog guide. Scripts/generate-known-palettes.mjs rejects redundant full/subset profiles already covered by another profile. Distinct verified combinations may share entries. A negative test proves a redundant subset profile is rejected; the catalog and generated Swift/browser tables pass the consistency check.

## Automated Results

| Check | Result |
|---|---|
| Node suite | 59 tests passed, zero failures/skips. |
| Native package suite | 72 XCTest cases passed, zero failures/skips; unchanged CPU/Pepto and Metal/CPU goldens ran. |
| Stronger declaration assertions | All six KnownPaletteTests passed again after adding the explicit recognition assertion. |
| Palette subsets | All 131,069 nonempty subsets of the three profiles retain their confirmed identities in Swift and JavaScript, including reversed order. |
| PNG/browser/package checks | All four original PNG fixtures pass in Chromium 151.0.7922.34 and WebKit 26.5, checkout and installed package: 20 assertions per run cover assignments, accepted indices, indexed PNG round trips, convenience frames, and component frames. |
| Frozen shared corpus | Rebuilt current Swift oracle, Node, Chromium/WebKit, and installed browser core preserve all 365 observations exactly. Expectations were not rewritten. |
| Native Release package | Library/CLI build passed in isolated scratch storage. |
| Native consumer | Isolated Release build passed; no application launch or manual UI test. |
| Source fixture | Copied PNG matches the supplied bytes exactly; the fixture inventory and generated tables validate. |

No original-source Canvas/history gate was rerun for this import/catalog change. The renderer and numerical thresholds remain unchanged; the existing accepted Chromium historical-reference limitation remains recorded separately. Native renderer goldens and new browser expected-index → frame comparisons passed.

## Reproduce

From the repository root:

```sh
node Scripts/check-known-palette.mjs Tests/C64DisplayKitTests/Resources/PaletteMappings/armalyte.json
node Scripts/generate-known-palettes.mjs --check
node --test Browser/test/*.test.js
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-known-palettes.mjs /tmp/c64displaykit-armalyte-browser
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-armalyte-core
```

Logs: /tmp/c64displaykit-armalyte-node.log, /tmp/c64displaykit-armalyte-native.log, /tmp/c64displaykit-armalyte-targeted.log, /tmp/c64displaykit-armalyte-release.log, and /tmp/c64displaykit-armalyte-native-corpus.log. Browser report.json files are in the corresponding output directories above. All verification browsers and temporary servers closed after completion. No commit or publication was performed.

## User Check

Open the original Armalyte PNG in the native application and browser examples; confirm the fifteen proposed identities, inspect Pixels/Display, and export/reopen the image. The imported 384x282 raster is preserved without fitting it to 320x200.
