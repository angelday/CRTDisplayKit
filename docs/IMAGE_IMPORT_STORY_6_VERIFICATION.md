# Image Import Story 6: Native Related Phases

October 10, 2026. Status: native phase data operations, shared acceptance, consumer integration, automated checks, and Release builds pass. Manual native interactions remain user-owned. Story 7, browser core import/related-phase parity, is next. Browser convenience/controller/component work remains planned; layered extraction is deferred.

## Delivered

C64RelatedPhasePreparation exposes evenColumnPairingBias, evenColumnPhaseIndex, reconstructIntent, and prepare(phaseA:phaseB:evenColumnPhase:limits:). These operate on owned RGBA/prepared values with no native view, document, filename, or clock dependency. The 0.02 measurement and complete-pixel interleaving follow the pinned helper. Explicit roles preserve consumer ordering and override behavior. Different-size/tagged inputs have defined errors, odd widths retain the even-owner tail, and helper alpha copying remains distinct from strict import alpha validation.

C64PreparedRelatedPhases retains both sources and a directly prepared intent. Acceptance reserves reviewed intent choices and extends them with one joint constrained CIEDE2000/Hungarian match for RGB-sorted phase-only colors and ascending unused targets. C64AcceptedRelatedPhases provides accepted intent/A/B snapshots, shared assignments, phase-only assignments, and even-column role. [The phase policy](RELATED_PHASE_POLICY.md) records the combined sixteen-color capacity and intentional correction of the frozen [1,1] collision to [1,15], without rewriting old observations.

The perceptual cost/solver implementation is reused through an internal target-column helper. The existing public matcher still supplies all sixteen targets in the same order, and its frozen ordinary outputs are unchanged. No renderer, encoder, decoder, fixture, or numerical tolerance changes occur. [The source manifest](IMAGE_IMPORT_PHASE_SOURCE_MANIFEST.json) records supplied helper origins, matcher adaptation, new files/probe hashes, and frozen-data hashes. New source/test/probe code is project-owned GPL-2.0-or-later with original notices retained.

The native consumer measures owned phase data, prepares intent in a background task with latest-order/disconnection guards, and no longer encodes/decodes an intermediate PNG. Its phase tabs and per-tab Save use accepted phase snapshots. Accept carries canonical intent/phase previews and index planes into the existing document compositor/playback system. Canonical accepted phases bypass the old intent-only remap during layer analysis/reload/playback/export. The consumer still owns filename naming, tab labels, phase-order override, UI gestures, document assembly, and clocks. Remaining raw layered-document helpers stay consumer-owned; consumer-specific paths/commands/runtime checks are recorded there.

## Numerical And Packaging Checks

All 66 native XCTest tests pass with zero skips: the previous 58 plus eight related-phase methods. The five positive Metal execution cases run. The separate Swift Testing zero-test line is not the XCTest result.

The new methods match all five frozen alignment/reconstruction cases: clear/reversed alignment, ambiguous flat input, mismatched dimensions, odd-width binary alpha, and partial-alpha copying. Additional cases cover one/two/three-column limits, multiple rows, incompatible tags, allocation limits, empty reconstructed intent, import alpha rejection, a seventeen-color union, foreign mappings, repeated edits, swapped role invariance, and checked-Sendable task/snapshot ownership.

Direct RGBA matches the test-only pinned reconstruction → PNG → native decode path exactly for three valid small frozen rasters, 320x200 and 384x272 synthetic rasters using all sixteen canonical colors, a 7x3 raster, and all nine valid prepared PNG decoder fixtures replayed as phase inputs. The latter include indexed drift/order, gamma/profile tags, orientation, and binary alpha. Comparisons assert decoded RGBA, accepted indices, masks, canonical preview bytes, and actual indexed PNG bytes; no difference/tolerance allowance is introduced. Partial-alpha helper copying is verified against frozen bytes separately because it is intentionally rejected by import preparation.

The source-only shared-mapping tests preserve intent choices and unique targets in both phases, including the corrected collision and stable phase-only assignments across role swaps. The native consumer's ten headless integration methods include the existing seven import checks and three new actual document-compositor/error checks. They assert accepted intent/A/B RGB/index agreement on nonuniform two-row pixels, phase-only collision output, binary coverage/masks, missing-result failure, and specific phase error diagnoses. They do not drive a UI or certify playback timing.

[The independent public phase consumer](../Verification/RelatedPhaseProbe/README.md) builds/runs in Release and passes nine checks using synthetic data only, including PNG metadata, CPU renderer input, role swaps, and detached transfer. The original pinned helper verifier still matches all 56 observations. The library/CLI Release build and isolated native-consumer Release build succeed; consumer-specific command/log details live in its checkout. All 31 browser Node tests pass; browser implementations/pixels remain unchanged, with strict historical gates and the existing Chromium acceptance preserved.

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift run --package-path Verification/RelatedPhaseProbe --scratch-path /tmp/c64displaykit-related-phase-probe -c release related-phase-probe
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node --test Browser/test/*.test.js
```

Logs: /tmp/c64displaykit-import-story6-focused.log, /tmp/c64displaykit-import-story6-tests.log, /tmp/c64displaykit-import-story6-build.log, /tmp/c64displaykit-import-story6-probe.log, /tmp/c64displaykit-import-story6-baseline.log, /tmp/c64displaykit-import-story6-node.log. No app was launched.

## User Gates Still Pending

Check laced input in either file order, ambiguous/manual order override, rapid swapping/replacement, all Original/Remapped tabs, occupied/unused intent edits reaching both phases, per-tab indexed Save/reopen, Accept, Pixels intent versus Display A/B playback, transparency, calibration/scale/color blackout, and existing gallery/layer/animation exports. Check mismatched sizes and over-capacity pairs show a clear reason. Compile and exact data comparisons do not establish UI behavior or display cadence.
