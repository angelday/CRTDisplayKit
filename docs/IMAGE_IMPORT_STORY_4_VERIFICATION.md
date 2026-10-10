# Image Import Story 4 Verification

Date: October 10, 2026. Status: native mapping edits/accepted outputs and automated gates passed. The consuming application's review/loading/export routes are unchanged. Stories 5–12 remain unstarted.

## Checkpoint: What Exists And What Is Next

The native library now has one single-image data path: bytes/RGBA → prepared import → editable mapping → accepted result → canonical preview/indexed PNG/display input. Earlier stories established frozen behavior, PNG facts/order, compatibility decoding, owned source pixels, masks, and proposals. This story adds edit semantics and accepted outputs without changing the UI.

Story 5 connects the existing native review, direct/legacy loading, Pixels/Display, and indexed Save to these results and retires duplicate processing after migration. Story 6 extracts laced phase preparation/shared mapping before browser work. Stories 7–12 bring the verified native contract to browser core APIs, PNG adapters, image → Canvas, a managed display controller, the web component, and independent examples. Layered composition and optional reusable native UI remain deferred.

## Delivered APIs

C64PaletteMappingState is a checked-Sendable value with stable sourceColors and source → canonical-index mappings. It exposes targetIndex(for:), sourceColor(assignedTo:), usedTargetIndices, unusedTargetIndices, targetPaletteIndices, and targetPalette. UI selection, gesture coordinates, hover, animations, and callbacks stay outside the model.

assign(_:to:) swaps assignments when the target is occupied. When the target is unused, it places the released target in that same unused row slot, preserving the supplied full-palette row behavior. swap(_:with:) exchanges source assignments. replaceMappings(_:) validates a complete replacement before changing state; still-unused rows retain order and newly released targets follow source order. resetToInitialMappings() restores the model's original assignments/presentation order. The complete sixteen-entry RGB row is derived, not the authoritative mapping representation.

Prepared imports expose makeMappingState(), accept(), accept(using:), and accept(mappings:). Explicit acceptance applies the existing validated mapping by source color; a missing/foreign/duplicate/invalid assignment throws rather than falling back to a nearest color. A state with matching source identities can be supplied in another listing order; acceptedMappings normalize to the prepared source order.

C64AcceptedImageImport is a complete immutable checked-Sendable result containing source pixels, PNG facts, ordered source colors, accepted mappings, the validated index plane, and its binary mask. indexedImage supplies the existing renderer contract. usedCanonicalIndices excludes masked black placeholders; unusedCanonicalIndices is the remaining canonical set. canonicalPreview() derives exact canonical RGBA with transparent RGB cleared and the established DeviceRGB/premultiplied native preview tagging. indexedPNGData() reuses the existing encoder with the same mask. Accepted snapshots remain independent of later state edits and caller array mutations.

Transparent locations remain index 0 in the renderer plane; canonical preview/export preserves their mask. Reserved index 16 appears only in the PNG container. The opaque renderer still treats its input as opaque, so passing indexedImage uses the established black-background behavior at masked locations. No layer composition, playback, matte option, decoder change, new quantizer, or renderer algorithm is introduced.

## Shared Validation And Provenance

The existing mapping dictionary validator changes only from private to package-internal visibility so the edit model can reuse it without running a full pixel pass on every gesture. Its body, error behavior, matcher, and legacy public APIs are unchanged. The model adds validation for duplicate/empty/over-capacity source lists before using that shared validator. Existing copyright/license notices are retained; new state/output/test/probe code is project-owned GPL-2.0-or-later.

[The source manifest](IMAGE_IMPORT_MAPPING_SOURCE_MANIFEST.json) records supplied edit-commit origins, the one-line visibility adaptation with old/new hashes, new file/test/probe hashes, and frozen-data hash. The native source inventory records this adaptation while retaining original source provenance. No baseline PNG/JSON, original reference material, or numerical threshold is changed.

## Verification

All 58 native XCTest tests pass: the previous fifty plus eight mapping/accepted-output methods. Zero tests skip, and the existing five positive Metal execution cases run. The auxiliary Swift Testing zero-test line is distinct from the XCTest result.

The new methods verify all six frozen occupied/unused/no-op commit models, stable source identity, a 128-operation assignment sequence, explicit swaps/replacements/reset, complete sixteen-target partitioning, unknown source/out-of-range/duplicate/missing/foreign mappings failing without changing state, and accepted values unaffected by later state/snapshot changes.

All twelve successful raw baseline imports preserve accepted index planes, masks, and exact default indexed PNG bytes. All nine valid prepared PNGs preserve frozen canonical preview pixels and exact indexed export bytes. The binary two-color fixture additionally matches both reviewed occupied and unused edits, including preview and PNG hashes. Similar near-black source colors remain distinct before and after edits; masked index-0 storage does not add black to the visible-used list. Actual detached tasks return mapping and accepted values without unchecked Sendable.

For output consistency, the tests inflate actual emitted IDAT data, unpack 4-bit/8-bit sample indices, and resolve the emitted palette/transparency. Those decoded PNG samples agree exactly with accepted indices/masks and canonical preview RGBA, including odd and border-inclusive geometry. This avoids treating the known native indexed-PNG RGB decoder drift as a new preview discrepancy; the test helper is not a public general PNG decoder. The native public-consumer probe additionally reopens the exported PNG through native preparation and passes accepted indices to CPU signal rendering.

The [independent accepted-import consumer](../Verification/AcceptedImportProbe/README.md) builds/runs in Release and passes ten checks using in-memory synthetic input, no application/test resources. The original pinned helper verifier still matches all 56 observations. Shared fixture integrity and all 31 browser Node tests pass. Browser implementations and pixels are unchanged; browser parity remains later work.

The independent native package and native consuming application both build in Release using isolated storage. The application source/project tree is unchanged and no native app was launched. The existing AppIntents metadata notice remains unrelated to these changes.

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build --filter AcceptedImageImportTests
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift run --package-path Verification/AcceptedImportProbe --scratch-path /tmp/c64displaykit-accepted-import-probe -c release accepted-import-probe
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node Verification/ImageImportBaseline/check-fixtures.mjs
node --test Browser/test/*.test.js
```

Evidence: /tmp/c64displaykit-import-story4-focused-tests.log, /tmp/c64displaykit-import-story4-native-tests.log, /tmp/c64displaykit-import-story4-package-build.log, /tmp/c64displaykit-import-story4-probe.log, /tmp/c64displaykit-import-story4-baseline-verify.log, /tmp/c64displaykit-import-story4-node-tests.log, and /tmp/c64displaykit-import-story4-consumer-build.log. The old verifier retains its documented partial-alpha TIFF diagnostics; expected data is never rewritten by tests.

## Handoff

The model and output APIs are ready for Story 5 integration; there is no changed native UI to exercise yet. If running a regression pass, ordinary import/review, occupied/unused palette swaps, indexed export/reopen with transparency, and Pixels/Display switching remain user-owned. Headless commit models and compile success do not verify pointer gestures or animation. No staging, commit, push, publication, native app launch, or persistent server occurred.
