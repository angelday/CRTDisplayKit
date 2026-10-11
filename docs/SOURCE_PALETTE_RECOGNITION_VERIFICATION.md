# Source Palette Recognition Verification

October 11, 2026. Status: implementation and automated checks passed. Prepared/accepted results expose the actual canonical/known/inferred matching path, agreeing IDs, original preparation, and whether current assignments retain the initial proposal. Matching values, validation, source pixels, masks, rendering math, and numerical gates remain unchanged. Consumer UI interaction acceptance remains separate.

## API And Ownership

Swift exposes C64SourcePaletteRecognition; browser values expose equivalent frozen recognition objects and ID arrays. Exact decoded canonical RGB reports canonical with no claimed profile origin. Successful registered matches report known with sorted agreeing IDs; all other proposals report inferred. The classification is created alongside the actual chosen mappings after validation and decoder association, rather than inferred later from a PNG declaration or filename.

Accepted imports retain preparedImport and usesProposedMapping. Edited accepted targets preserve source recognition but report false for usesProposedMapping; restoration of the initial proposal reports true again. Retained preparation makes on-demand review possible without decoding or reanalyzing source pixels. Current assignments are explicitly seeded from acceptedMappings when reopening an edited image. Swift values remain Equatable/Sendable; browser storage stays owned and immutable, with no reference cycle or runtime dependency.

## Automated Results

| Check | Result |
|---|---|
| Native package | 75 XCTest cases passed, zero failures/skips; unchanged renderer/Metal golden tests ran. |
| Node suite | 62 tests passed, zero failures/skips. |
| Recognition/edit contracts | Canonical, known, inferred, successful indexed association, rejected association, retained source, equivalent/current mappings, edit flags, and restoration pass in both implementations. |
| Browser/package | Chromium/WebKit, checkout and installed: 64 assertions per run pass across all eight fixtures, provenance, retained preparation, edited flags, accepted pixels, indexed export, convenience frames, and component frames. |
| Frozen import corpus | All 365 observations retain exact Node/browser/installed agreement; native baseline tests also pass without rewriting expectations. |
| Native Release | Library/CLI build passed in isolated scratch storage. |
| Native consumer | Isolated Release build passed; no app launch or interaction claim. |

Original-source/historical Canvas runs were not required for this additive import API. Renderer code and thresholds remain unchanged; the known Chromium historical limitation stays separately recorded. No package publication, source relicensing, or Git staging/commit occurred. All verification browsers and temporary servers closed.

## Reproduce

```sh
node --test Browser/test/*.test.js
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-known-palettes.mjs /tmp/c64displaykit-review-flow-browser
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-review-flow-core
```

Logs are /tmp/c64displaykit-review-flow-node.log, /tmp/c64displaykit-review-flow-native.log, and /tmp/c64displaykit-review-flow-release.log. Browser report.json files are in the output directories above. Consumer-owned manual checks should include opening known/inferred inputs, reopening at current assignments, Cancel/Accept, replacement during review, indexed export, and binary transparency.
