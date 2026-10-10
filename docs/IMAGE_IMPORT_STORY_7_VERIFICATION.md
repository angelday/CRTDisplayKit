# Image Import Story 7: Browser Core Parity

October 10, 2026. Status: the public decoded-RGBA import/phase core, exact Swift/Node/Chromium/WebKit data gates, ownership/edit/error checks, packed consumption, native regressions, and renderer compatibility checks pass. Browser PNG decoding/export, example importer migration, image → Canvas convenience, managed display/controller/component, and final examples remain Stories 8–12. No native app was launched.

## Delivered Boundary

The default browser entry and @c64displaykit/canvas/import now export createDecodedRGBAImage, prepareImageImport, readPNGMetadata, source scanning/order, perceptual proposals, createPaletteMappingState, canonical names/palette, accepted preview/indices/masks, and related-phase alignment/reconstruction/shared acceptance. No DOM, network, Canvas allocation, element registration, decoder, encoder, or clock is required by this core. Existing low-level indexed/settings/configuration/output APIs remain compatible.

[Browser/README.md](../Browser/README.md) documents the public shape, ownership, edit operations, tags, limits, masks, and structured errors. Owned decoded/accepted buffers live behind private stores; typed-array getters return snapshots. Color/mapping arrays and validated metadata facts are immutable. Editable models preserve unused-row swap/replacement/reset semantics and validate before committing. Fully clear pixels do not count; partial alpha, empty visible palettes, and excess colors fail before any CRT matte treatment. No color reduction or geometry fitting is added.

The metadata reader ports bounded chunk structure and metadata CRC rules without decoding/checksumming IDAT. Preparation requires parser-produced metadata, so mutable JSON declarations are not accepted as verified facts. Canonical declarations never bypass pixel/alpha validation. The ordering threshold remains squared RGB distance 48; truecolor source order remains encounter order.

The native sRGB/CIELAB/CIEDE2000 and Hungarian implementation is ported with the same operation order, ascending target columns, and strict '<' minimum comparisons. Equal assignment costs keep first-column decisions. The related-phase policy preserves reviewed intent choices and matches RGB-sorted phase-only identities jointly into ascending unused targets. The combined palette remains limited to sixteen. The frozen [1,1] collision is corrected to [1,15] in both languages; phase data has no playback loop. [The phase policy](RELATED_PHASE_POLICY.md) is unchanged from Story 6.

JavaScript dimensions/byte counts require safe integers; the supported bounded import range matches native defaults. JavaScript-specific invalid buffers, tags, roles, or forged/mutable object shapes have extra typed errors where Swift cannot construct those shapes. Supported cross-language cases share exact domain/code/details. Preview/renderer mask semantics match native: clear locations use index 0 in opaque renderer input, while canonical preview clears RGBA and retains the mask.

## Exact Data Evidence

[The versioned corpus and tools](../Verification/BrowserImportParity/README.md) contain 365 observations. Inputs extend the unchanged baseline with actual native-decoded bytes for nine valid synthetic PNGs, all raw/scanning/PNG facts/source order/alignment cases, mapping edits/acceptance/construction errors, geometry/limits/alpha/phase-capacity cases, and 256 deterministic varied, gray, and near-canonical palettes with masks. A separate SwiftPM executable calls the actual public native APIs to generate expected results. The browser protocol calls only public browser APIs; it contains no copied engine logic.

Every proposal, source order, row/mapping edit, accepted index, mask, preview byte, metadata fact, phase result, and structured error matches exactly in Node, Chromium 151.0.7922.34, and WebKit 26.5. No numeric/channel/index tolerance is used; missing/extra cases also fail. Both original arbitrary-cost tie matrices pass the ported solver test. Native production sources and the original 56-observation fixture data are unchanged. Captured native RGBA is shared as input, so this is data-core parity, not a claim that browser PNG decoders match native profiles/orientation/rounding. Story 8 tests real decoding separately.

All 41 browser Node tests pass: the prior 31 plus ten new core behavioral/integrity methods. Additional assertions verify DOM-free/default/subpath imports, caller/getter buffer ownership, deep immutable metadata, initial snapshots surviving later edits, occupied/unused row order, invalid edit atomicity, a 128-operation partition sequence, alpha/capacity rejection, language-specific layout/tag/limit errors, canonical constants/ties, canonical partial-tRNS facts followed by pixel validation, and shared phase-only assignments across role swaps/edits.

The actual npm archive installs offline into a clean consumer whose directory includes its content hash. It imports the real default/import entries without a DOM and passes all 365 observations. Runtime contents include only the contract/renderer/import modules and package license/readme/notices, with no Swift, fixtures, test tools, or application files. No publication or remote configuration occurs.

## Renderer And Native Regression Evidence

The established actual-Canvas source gate passes in Chromium and WebKit at device pixel ratios 1 and 2, with complete engine coverage. This explicitly selected source-only gate still measures historical PNGs: the known Chromium historical-reference differences remain outside the unchanged limit, while WebKit matches historical captures. [The existing acceptance](BROWSER_COMPATIBILITY_ACCEPTANCE.md) remains applicable; no threshold is widened and no full historical pass is claimed. Renderer/core/contract production bytes are unchanged; only the default entry adds import exports.

The existing visual example/packed Canvas consumer suite passes sixteen checks and five packed-versus-checkout frame comparisons in each engine. Its earlier squared-RGB PNG helper and import UI remain unchanged until Story 8. The package-owned HTML/artwork reference bytes stay pinned. The fixture-integrity helper's final message now points to the separate behavioral parity tool rather than implying parity is still unimplemented.

All 66 native XCTest tests pass with zero skips, including the five positive Metal execution cases and existing CPU golden/import/configuration/phase tests. The native package/CLI still builds independently in Release. Consumer-specific builds/version work and commands belong to that consumer's checkout. Manual native/example interactions remain user-owned.

## Provenance And Reproducibility

New core, parser, tests, parity/oracle tools, and fixture data are project-owned GPL-2.0-or-later with native notices retained. [The browser import manifest](IMAGE_IMPORT_BROWSER_SOURCE_MANIFEST.json) records source/derived hashes, public-entry before/after hashes, adaptations, and frozen baseline hash. The Colodore public-entry hash record is updated for the reexport, while original-source spans, derived renderer, source fixture, and renderer wrapper remain unchanged. Browser/NOTICE.md separates project-owned import work from existing original-renderer terms.

```sh
node --test Browser/test/*.test.js
node Verification/BrowserImportParity/check.mjs /tmp/c64displaykit-browser-import-current.json
swift run --package-path Verification/BrowserImportParity/Native --scratch-path /tmp/c64displaykit-browser-import-oracle -c release native-import-parity Verification/BrowserImportParity/Fixtures/v1/input.json /tmp/c64displaykit-native-import-current.json
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-browser-example-check
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

Logs/reports: /tmp/c64displaykit-import-story7-oracle.log, /tmp/c64displaykit-import-story7-node-tests.log, /tmp/c64displaykit-import-story7-browser-core/report.json, /tmp/c64displaykit-import-story7-renderer/summary.json, /tmp/c64displaykit-import-story7-example/example-verification.json, /tmp/c64displaykit-import-story7-native-tests.log. The first browser invocation omitted the configured cache path and failed engine discovery; the successful runs use the pinned cache, with no downloads or skipped engines. All verification servers close automatically.

## Next Story And Manual Boundaries

Story 8 adds File/Blob/PNG byte decoding/export adapters and migrates the demo to public core APIs, with real decoder differences reported separately. Stories 9–12 add convenience, controller, web component, and independent examples. The browser component/controller will own future phase presentation; native clocks remain consumer-owned. Layered document extraction remains deferred. No new visual workflow is available in the demo from this data-only story; existing visual interaction and native playback/export checks remain the user's responsibility.
