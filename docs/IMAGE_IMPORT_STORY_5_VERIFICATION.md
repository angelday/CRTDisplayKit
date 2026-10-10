# Image Import Story 5: Native Consumer Integration

October 10, 2026. Status: integration, automated data checks, package tests, and isolated Release compilation pass. Native interaction checks remain user-owned. No app was launched. Story 6 is next; Stories 7–12 remain unstarted.

## Checkpoint

The package supplies a complete native single-image path: source data/RGBA → prepared import → editable mapping → accepted result → canonical preview/indexed PNG/renderer input. The native consumer now adopts that path in review, direct single-image loading, and ordinary export. Canonical palette RGB values and lowercase names have one package authority. Laced phase preparation/shared mapping moves next, followed by browser core parity, PNG adapters, image → Canvas, managed display, the component, and independent examples.

The user agreed that the planned browser controller/component should handle laced presentation and its lifecycle. Browser core preparation follows Story 6 data behavior; the controller owns the frame loop, and the element delegates to it. Native presentation clocks remain consumer-owned. This story records that boundary without implementing browser APIs early. Layered document extraction remains deferred.

## Integration Delivered

The review wrapper retains C64PreparedImageImport and an initial C64AcceptedImageImport. Review state holds C64PaletteMappingState and the current immutable accepted snapshot. The consumer's RGB row adapter translates one complete click/drag swap into a checked library assignment, preserving occupied/unused swapping and unused-row order. Selection, hover, gesture geometry, comparison transitions, source format labels, filenames, alerts, and save panels remain consumer UI.

Preview, review Save, and Accept reuse the current accepted snapshot. Loading carries that complete result through the existing fade queue. Ordinary Pixels uses canonicalPreview(), Display receives indexedImage, and current-document indexed Save calls indexedPNGData() on the loaded accepted result. No second decoding or mapping inference occurs after ordinary acceptance. Unreviewed gallery/single-file loads also prepare/accept through the library on a background task. Latest-result guards cover preparation, queued replacement, and asynchronous remap completion.

Canonical indexed declarations and exact canonical decoded colors still skip review, after pixel/alpha validation. Trusted single images still auto-accept the same proposal the review would show. Related pairs retain review and consumer-owned document/playback behavior. Canonical partial-alpha containers now fail the same preparation rule as other files; completely transparent images report the documented empty-visible-palette error. Frozen legacy observations are preserved rather than rewritten to hide these agreed corrections. Existing decoded color/profile/orientation/source-order behavior is unchanged.

Migrated duplicates are retired: consumer PNG parsing/source-order scan, ordinary extraction, perceptual color science/Hungarian assignment, used-color rematching, and ordinary index/export reconstruction. The remaining document/phase remap, nearest-source/index construction, phase alignment/intent PNG round-trip, analysis/blackout, and layer/animation export helpers still have active document callers. They are explicitly retained and named as document helpers, rather than removed before their phase/document contracts migrate. Consumer-specific inventory and runtime paths live in its own integration record.

## Package Change And Provenance

C64ImageImportAnalyzer.canonicalColorNames adds the sixteen lowercase canonical names in index order, with US gray spelling. Consumers own capitalization/label formatting. [The integration source manifest](IMAGE_IMPORT_INTEGRATION_SOURCE_MANIFEST.json) pins its supplied origin and before/after hash. Existing notices remain; no matcher, validator, accepted-output, decoder, encoder, renderer, resource, baseline JSON/PNG, or tolerance changes were made.

## Automated Verification

- All 58 native XCTest tests pass, with zero skips. The five positive Metal execution tests run alongside CPU golden, import/PNG, configuration, and native preparation/mapping tests. The auxiliary Swift Testing zero-test line is not the XCTest result.
- Seven native-consumer integration test methods compile the actual review adapter. They cover all six frozen click/drag commits; occupied/unused edits with exact frozen preview pixels and emitted PNG hashes; the native preview bridge; invalid/duplicate/no-op edits; all nine valid prepared PNGs with frozen source order/preview/export; canonical declarations followed by alpha/color/empty validation; snapshot ownership; and canonical name/index order. They do not drive a UI.
- The pinned independent helper verifier matches all 56 original observations. No fixture is changed.
- The independent native library/CLI Release build and the native consumer's isolated Xcode Release build succeed. Consumer-specific commands/logs are recorded in the consumer checkout. Compilation establishes source/packaging correctness, not interaction behavior.
- All 31 browser Node tests pass. Browser source/output is unchanged, so no new Canvas pixel claim is made. The accepted Chromium historical-capture limitation and strict thresholds remain unchanged.

Package commands and logs:

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node --test Browser/test/*.test.js
```

Logs: /tmp/c64displaykit-import-story5-tests.log, /tmp/c64displaykit-import-story5-build.log, /tmp/c64displaykit-import-story5-baseline.log, /tmp/c64displaykit-import-story5-node-tests.log.

## Manual Gates Still Pending

The user checks single-image review, Original/Remapped comparison, occupied/unused click and drag, transparent checkerboards, reviewed/current-document indexed export and reopen, Pixels/Display mapping agreement, canonical shortcuts, trusted import, replacement during preparation/fade, clear partial/over-limit/empty/malformed/oversized errors, laced tabs/order/per-tab Save/playback, and retained layer/animation composition/export. These checks remain separate from exact data tests and compile success.
