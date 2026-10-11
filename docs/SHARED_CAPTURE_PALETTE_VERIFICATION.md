# Shared Capture Palette Verification

October 10, 2026. Status: implementation and automated checks passed. The user approved the existing matcher assignments for 54307.png, 9995178.png, and 233012.png. One catalog profile, c64gfx, now recognizes their shared sixteen-color palette and its subsets. The three original PNGs and minimal observed/expected records are stored with the other palette fixtures. The user selected the internal ID c64gfx after comparing 9988419-lace2.png: its fourteen visible/declared colors are an exact subset, omitting green (92,152,92) and gray (118,118,118), with no new colors. Original image titles and palette generator remain unidentified. The rename changes no RGB → index assignments.

## Catalog Check And Scope

Before addition, Scripts/check-known-palette.mjs found no covering full/subset profile and no conflicting identities. Black and white already occurred in Hawkeye; the other fourteen RGB → index assignments were new. One shared profile was added instead of three copies. All three files contain the same sixteen visible RGB values and the same declared PNG palette order. Each original 384x272, four-bit indexed PNG was copied unchanged.

Runtime changes are limited to the authoritative catalog and regenerated Swift/browser tables. Matcher, indexed declaration association, source pixels, renderer, settings, and numerical bounds remain unchanged. The confirmed mappings were frozen before inserting the profile, so verification does not generate expectations from the new recognizer. Full-image mappings remain the same as before; recognition now supplies them without perceptual inference.

The later identifier-only rename to c64gfx was checked with generated-table consistency, all 59 Node tests, and the fourteen declared colors of 9988419-lace2.png. The native/browser/build results below precede that rename; all mapping values are unchanged.

## Automated Checks

| Check | Result |
|---|---|
| Duplicate/catalog generation | No previous profile covered the new palette; regenerated tables pass --check and redundant-profile checks. |
| Node suite | 59 tests passed, zero failures/skips; all 365 frozen import observations remain exact. |
| Native package suite | 72 XCTest cases passed, zero failures/skips, including existing renderer/Metal goldens and all seven original palette PNGs. |
| Registered subsets | All 196,604 nonempty subsets of the four profiles retain their expected identities in Swift and JavaScript, including reversed source order. |
| Browser/package fixture checks | Chromium/WebKit, checkout and installed package: 35 assertions per run cover all seven PNGs, accepted pixels, indexed PNG round trips, convenience frames, and component frames. |
| Shared browser import corpus | All 365 frozen observations retain exact agreement in both engines and the installed package. Expectations were not rewritten. |
| Release package | Native library and CLI build passed in isolated storage. |
| Native consumer | Isolated Release build passed; no application launch or manual UI test. |
| Fixture inventory | All original byte copies and current inventory paths/hashes validated. |

The renderer and thresholds did not change; no new original-source/historical browser gate was required. The documented Chromium historical-reference limitation remains separate. Artwork stays in test resources and outside native/browser runtime archives. No Git staging/commit, publication, or author contact occurred.

## Reproduce

From the repository root:

```sh
node Scripts/check-known-palette.mjs Tests/C64DisplayKitTests/Resources/PaletteMappings/54307.json
node Scripts/generate-known-palettes.mjs --check
node --test Browser/test/*.test.js
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-known-palettes.mjs /tmp/c64displaykit-shared-captures-browser
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-shared-captures-core
```

Logs: /tmp/c64displaykit-shared-captures-node.log, /tmp/c64displaykit-shared-captures-native.log, and /tmp/c64displaykit-shared-captures-release.log. Browser report.json files live in the corresponding two output directories. All verification browsers and temporary servers closed after completion.

## User Check

Open the three PNGs in the native application and browser examples, inspect the proposed mappings and Pixels/Display output, and export/reopen an indexed PNG. Their full-image assignments should remain the same; the catalog now also preserves those identities for subsets.
