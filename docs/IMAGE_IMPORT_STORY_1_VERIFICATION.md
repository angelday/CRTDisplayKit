# Image Import Story 1 Verification

Date: October 9, 2026. Status: baseline capture and automated acceptance gates passed. Production code and native application behavior are unchanged. Stories 2–12 have not started. User-owned runtime acceptance is not claimed by this record.

## Delivered

Added 56 synthetic input/observation cases in a versioned shared JSON format, seventeen real/malformed PNG files, schema documentation, a SHA-256/byte-count manifest, and frozen outputs captured from the unchanged native analyzer plus a verification-only snapshot of the supplied import helpers. The [format guide](IMAGE_IMPORT_BASELINE_FORMAT.md) separates raw RGBA algorithm expectations from environment-specific decoder observations and from UI-independent commit/route models.

The standalone Verification/ImageImportBaseline package can compare all observations without another application's checkout at runtime. Its captured source is excluded from production library targets. The [source inventory](IMAGE_IMPORT_BASELINE_SOURCE_MANIFEST.json) pins source revision 32a8f1050920b4f3be29fbc08536dfe5c57c20ad, original file/span hashes, notices, snapshot adaptations, current native algorithm hash, and fixture-manifest hash. The supplied source tree was clean at capture; no consumer source was edited.

Four new XCTest methods compare production import, bounded scanning, revised mappings, and indexed encoding against frozen expectations and audit the fixture hashes/coverage. Two Node tests independently read/check shared data, coordinates, and transparent source RGB. They do not implement or claim browser CIEDE2000 parity.

## Coverage

- Raw canonical/noncanonical input at one/sixteen/seventeen colors, exact nineteen-color diagnostics, a 257-color exceeded-budget scan, repeated colors, invalid dimensions/count, partial/binary/fully transparent pixels, similar colors that must receive distinct targets, source encounter order, caller-revised mappings, duplicate-target rejection, odd dimensions, 2x2 row order, and 384x272 geometry.
- Canonical indexed and truecolor PNGs, the reserved transparent entry 16, partial tRNS, a fully transparent canonical PNG, reordered PLTE with decoder drift, unused declared entries, seventeen/nineteen/excessive color input, binary/partial truecolor alpha, corrupt/truncated input, sRGB/gAMA profiles, and eXIf orientation.
- Declared palette association with unmatched-color fallback and the exact squared-distance 48/49 boundary; truecolor encounter order; equal-cost 2x2/rectangular assignment matrices.
- Occupied and unused target swaps for click/drag commit models, unused-to-unused selection, same-slot cancellation, and actual current preview/export helper output after occupied/unused edits on binary-alpha input.
- Reversed/clear/ambiguous phase alignment, odd-width reconstruction, dimension mismatch, binary/partial-alpha raster copying, shared mapping inheritance, and a phase-only fallback collision.

## Findings To Carry Forward

| Observation | Current evidence | Owning follow-up |
|---|---|---|
| Indexed decoding changes RGB values | Canonical indexed red becomes [130,51,56]; its truecolor counterpart stays [129,51,56]. Declared palette association restores source order under the existing threshold. | Preserve decoder/order behavior in Stories 2–3; investigate any intentional decoder change separately. |
| Profiles and orientation affect decoded input | Linear gAMA changes the supplied pixel values; sRGB retains them. The 2x3 eXIf-oriented input decodes to 3x2 with rotated pixel order. | Native adapters must specify and preserve the measured behavior before browser comparison. |
| Canonical container shortcut and validation are separate | A canonical sixteen-entry palette with partial tRNS qualifies for the current shortcut, while reviewed preparation rejects partial transparency; the legacy index/export helper returns no indexed output. | Apply agreed alpha validation consistently when integrating prepared imports in Story 5. The app's actual direct-load interaction was not run. |
| Fully transparent input has differing outcomes | The analyzer reports noPixels. Reviewed preparation swallows noPixels into an empty result with no preview and hasTransparency=false. Canonical PNG metadata still qualifies for the direct shortcut. | Settle the empty-import policy before the complete prepared-result integration; keep this evidence rather than silently selecting a new outcome. |
| Review and fallback use different source listing order | Reviewed PNG import preserves used PLTE order or encounter order; the active legacy helper sorts by luminance. | Preserve or explicitly reconcile listing behavior during Story 5; do not remove active helpers early. |
| Phase-only fallback can duplicate a target | Intent red assigned to white plus a phase-only white fallback yields [1,1], despite each individual proposal being one-to-one. | Settle shared-mapping/phase-only policy before Story 6 integration. |
| Phase raster helpers are not import validators | The partial-alpha copy case retains alpha 128; reviewed input preparation rejects partial alpha separately. | Preserve stage responsibilities; validation belongs before accepted phase processing. |

These observations do not change the current package contract or apply fixes in Story 1. The plan already selects strict native alpha/color rules for the eventual shared engine. Empty input and phase-only handling remain explicit decisions before their owning integrations. Route labels and edit models are characterized branching/commit rules, not manual application evidence.

## Checks Performed

The independent native package builds in Release with isolated storage. The full XCTest suite passes all 35 tests: the original 23 golden/import/PNG cases, eight configuration cases, and four baseline methods. There are zero skips; all five positive GPU execution cases run, alongside the unavailable-backend negative test. The auxiliary Swift Testing runner's zero-test message does not replace the XCTest result.

The pinned-helper verifier matches all 56 frozen observations without rewriting them. Final review strengthened the binary PNG fixture to two visible colors, proving the occupied swap exchanges two actual mappings; the other 55 observations remained identical. The four baseline tests were rerun after that fixture refinement. The fixture audit passes all 20 pinned files and group/id integrity. All 31 browser Node tests pass, including the two new shared-data tests; no browser renderer or input implementation changed, so real-Canvas parity was not rerun for this data-only story.

The native consuming application's isolated Release build succeeds. Its build emits the existing AppIntents metadata-extraction notice because that framework is not a dependency; there are no compile errors introduced by this story. No application was launched or manually tested. Its source/project working tree remains unchanged.

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift test --scratch-path /tmp/c64displaykit-agent-build
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node Verification/ImageImportBaseline/check-fixtures.mjs
node --test Browser/test/*.test.js
swift test --scratch-path /tmp/c64displaykit-agent-build --filter ImageImportBaselineTests
```

Temporary evidence: /tmp/c64displaykit-import-story1-capture.log, /tmp/c64displaykit-import-story1-final-capture.log, /tmp/c64displaykit-import-story1-verify.log, /tmp/c64displaykit-import-story1-native-tests.log, /tmp/c64displaykit-import-story1-package-build.log, /tmp/c64displaykit-import-story1-node-tests.log, and /tmp/c64displaykit-import-story1-consumer-build.log. Decoder environment is recorded in the fixture manifest. Native helper capture logs retain the two observed partial-alpha TIFF diagnostics described in the capture guide.

## Remaining User Checks And Next Story

There is no new runtime feature in Story 1. If doing a native regression pass, exercise ordinary import/review, a palette swap, transparent indexed export/reopen, and a laced import; these remain user-owned interactions. Build success and headless helper checks do not mark them verified. No persistent web server, app launch, commit, push, publication, or author contact occurred.

Story 2 can now extract PNG metadata and source ordering against the pinned cases. This record closes Story 1's baseline/automated gates, not the later extraction or browser convenience/component stories.
