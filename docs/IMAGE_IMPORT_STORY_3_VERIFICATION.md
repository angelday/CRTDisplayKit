# Image Import Story 3 Verification

Date: October 10, 2026. Status: native prepared-import APIs/adapters and automated gates passed. The native consumer's import routing/UI is unchanged. Stories 4–12 remain unstarted; laced preparation stays in the native sequence, with layered composition deferred.

## Delivered

Added C64DecodedRGBAImage, C64RGBAColorSpace, C64RGBAAlphaMode, C64ImagePreparationLimits, C64SourceColorCount, C64ImagePreparationError, C64PreparedImageImportStatus, C64PreparedImageImport, C64ImageImportPreparation, and C64NativeImageConversion. The pure preparation/value types use Foundation; native conversion has its own implementation file importing AppKit/Core Image/ImageIO. No native image object is stored in a transferable result, and no unchecked Sendable conformance is added.

C64DecodedRGBAImage owns tightly packed RGBA8 values in top-row-first raster order, tagged sRGB or DeviceRGB and straight or premultiplied alpha. It checks positive dimensions, multiplication overflow, exact byte count, and premultiplied layout validity. Partial alpha can exist in a decoded value for general conversion, but import preparation rejects it.

prepare(_:metadata:diagnosticColorLimit:limits:) validates the supplied raster, scans visible colors using the existing analyzer, applies the existing palette-order association, classifies exact canonical decoded values, and constructs the existing mapping proposal. It does not change the low-level analyzer, matcher, encoder, renderer, or metadata API. Both statuses retain source pixels, metadata, proposal, ordered source colors, mask, and transparency information. Canonical results additionally expose a memoized canonical index plane through canonicalImage. Noncanonical proposals use the existing CIEDE2000/Hungarian implementation. RGB bytes tagged DeviceRGB are interpreted by the same existing sRGB-based matcher without a new color-space conversion.

prepare(data:) reads strict PNG facts when a PNG signature is present, runs the native conversion pipeline once, and prepares the resulting owned raster. Native decode/conversion uses the supplied NSImage → TIFF → Core Image → DeviceRGB RGBA path so the frozen rounding, profiles, orientation, and row behavior remain unchanged. This means one preparation conversion pipeline, not literally one internal codec operation: preserving the TIFF intermediate is intentional. Header inspection can reject ordinary oversized raster data before the legacy decode; final extent validation occurs before RGBA allocation. PNG metadata dimensions remain declared dimensions while sourceImage dimensions describe the decoded/oriented raster.

Native adapters also provide CGImage/CIImage → RGBA and RGBA → CGImage/CIImage without scaling. Source conversion does not alter owned bytes; straight alpha is premultiplied for native preview construction, and an invalid premultiplied declaration is rejected when constructing the decoded value. Finite positive integral raster extents are required for CIImage conversion.

## Validation And Explicit Policy

- Fixed capacity: sixteen visible colors. Fully transparent pixels do not add colors; partial alpha is rejected before any proposal is returned. No color reduction, dithering, or source fitting is introduced.
- Diagnostic budget: 256 by default, configurable to at least sixteen. Near-limit failures carry exact counts; an early stopped scan reports exceeds(budget), rather than pretending it counted the entire image. A later partial-alpha pixel may remain unseen after an exceeded scan, but the import already fails.
- Empty visible input: the new preparation API returns noVisiblePixels, following the existing analyzer's noPixels behavior. It does not reproduce the legacy empty review result or accept a canonical-container shortcut without pixel validation. This resolves the prepared-API policy while leaving existing app entry points unchanged until integration.
- Geometry: default input limits are 16,777,216 pixels and 16,384 per dimension, configurable by the caller. Invalid limits, byte counts, overflow, unsupported extents, and oversized images throw structured errors. No resizing is used to make an input fit; these are explicit new-API allocation bounds, not a claim that the previous consumer imposed them.
- Source failures: unreadable native image data and malformed PNG metadata have distinct errors. PNG declarations do not bypass visible color/alpha checks. Canonical indexed input that decodes with drift retains the drift and reports needsMapping alongside its canonical palette declaration; exact canonical decoded input reports alreadyCanonical.

The factory returns only a complete prepared result or an error. Acceptance/edit-state, unified accepted preview/export helpers, consumer integration, and phase-only mapping policy belong to later stories. The current proposal's existing accept/revise functions remain usable with the prepared mask.

## Verification

All 50 native XCTest tests pass: the existing 42 cases and eight prepared-import methods. There are zero skips; the five positive Metal execution cases still run. The auxiliary Swift Testing zero-test output is separate from the XCTest result.

The new methods compare all nineteen raw baseline cases, including invalid input/error policies, with frozen index/proposal outcomes. Native image decoding matches all ten frozen decoded raster observations, including the fully transparent raster before preparation rejects it. All nine successfully prepared PNGs match frozen source order, proposal palette, accepted indices, geometry, and transparency. Cases cover indexed drift, PLTE order, unused entries, binary alpha, sRGB/linear-gamma input, eXIf rotation, and canonical/noncanonical classification. No expected data was regenerated.

Additional checks cover all eight rejected PNG cases (partial alpha, canonical partial tRNS, empty visible pixels, over-limit/exceeded diagnostics, corrupt/truncated input), structured size/overflow/parameter errors, canonical masks and owned snapshots, indexed export retaining reserved alpha, finite/infinite CI extents, CG/CI row-preserving round-trip, straight-alpha conversion/source preservation, premultiplied validity, TIFF input without invented PNG metadata, and actual detached-task preparation/transfer.

[The independent public consumer](../Verification/PreparedImportProbe/README.md) builds/runs in Release and performs eight checks from synthetic in-memory input without an app or test fixtures. The original pinned-helper verifier still reproduces all 56 observations; those legacy observations remain evidence even where the new prepared policy intentionally rejects empty input. Shared fixture integrity and all 31 browser Node tests pass. Browser implementation and pixel behavior are unchanged; browser preparation parity remains a later story.

The native package's isolated Release build and the consuming application's separate Release build both succeed. The consumer source/project remains unchanged and the app was not launched. The existing AppIntents metadata notice is not a new compile issue. No manual runtime acceptance follows from these builds.

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build --filter PreparedImageImportTests
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift run --package-path Verification/PreparedImportProbe --scratch-path /tmp/c64displaykit-prepared-import-probe -c release prepared-import-probe
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node Verification/ImageImportBaseline/check-fixtures.mjs
node --test Browser/test/*.test.js
```

Evidence: /tmp/c64displaykit-import-story3-focused-tests.log, /tmp/c64displaykit-import-story3-native-tests.log, /tmp/c64displaykit-import-story3-package-build.log, /tmp/c64displaykit-import-story3-probe.log, /tmp/c64displaykit-import-story3-baseline-verify.log, /tmp/c64displaykit-import-story3-node-tests.log, and /tmp/c64displaykit-import-story3-consumer-build.log. The old verifier's two partial-alpha TIFF diagnostics remain documented rather than suppressed. [The source manifest](IMAGE_IMPORT_PREPARATION_SOURCE_MANIFEST.json) pins adaptation origins, new source/test/probe hashes, and unchanged baseline data.

## Handoff

There is no changed native UI path yet. Usual import/review, palette edits, transparency export/reopen, and laced playback remain user-owned checks if doing a regression pass. Story 4 can now build the mapping-edit model and complete accepted outputs on this prepared data. Story 5 will connect the existing review and loading/export paths. No staging, commit, push, publication, native app launch, or persistent web server occurred.
