# Image Import Story 8: Browser PNG Adapters

October 10, 2026. Status: public PNG source/preparation/export and visual-demo migration are implemented and automated browser/core/native/build gates pass. Manual example usability and native app interactions remain user-owned. Story 9, one-shot image → Canvas, is next; controller/component/final examples remain Stories 10–12. No native app was launched and no package was published.

## Delivered

The default entry and @c64displaykit/canvas/png export readPNGSource, decodePNG, preparePNG, encodeIndexedPNGBytes/encodeIndexedPNG, and encodeRenderedPNG. Importing remains DOM-free. PNG facts and encoded output are available without Canvas; image decoding requires a browser document and Image/Canvas. [Browser/README.md](../Browser/README.md) documents arguments, ownership, masks, cancellation, and limits.

Blob/File header preflight inspects only the first 33 bytes before full file reading. Full PNG metadata and declared bounds are checked before decode allocation; actual decoded dimensions are checked separately, including orientation swaps. Source bytes/facts are owned and reusable. Browser decoding produces unscaled straight sRGB RGBA, preserving alpha and applying no black matte. Core preparation retains visible-color/source-order/CIEDE2000 policies: clear pixels do not count, partial alpha and empty visible palettes fail, and more than sixteen visible colors fails without reduction. Decoder URL/image/scratch resources are released on success, failure, and abort; cancellation rejects without a late result. File reads can complete after the caller stops waiting.

Indexed PNG export snapshots accepted indices/masks without rematching. Opaque output uses canonical sixteen-entry PLTE and four-bit scanlines with zero odd-tail padding. Binary alpha uses eight-bit samples, palette entries 0...15 unchanged, and reserved PNG-only entry 16 with tRNS. Rendered export snapshots opaque RGBA and writes RGB with an sRGB tag; nonopaque frames fail instead of being composited. Encoders use built-in zlib deflate when useful and a valid stored-block fallback, with no codec dependencies or Canvas export plumbing. Compressed bytes need not match native; pixel/sample/alpha semantics must.

The demo now consumes those public APIs. Its private PNG helper, duplicated squared-RGB Hungarian matcher/header parser/decoder, black-matte input treatment, and rendered-export scratch Canvas are retired. Palette values derive from the public core. Source shows original alpha over a checkerboard; Display keeps opaque renderer behavior at clear index-0 locations. Save indexed PNG is available beside Save rendered PNG. The example still owns file chooser/drop, controls, labels, filenames, download URLs, request revisions/AbortController, and UI error copy. New imports commit only after validation; failed or superseded requests preserve the prior source/display/settings.

## Actual Decoder And Export Checks

Chromium 151.0.7922.34 and WebKit 26.5 each pass 98 PNG adapter assertions on the seventeen pinned synthetic PNG inputs. Nine valid canonical/noncanonical/indexed/truecolor/profile/gamma/orientation/unused-palette/binary-alpha files pass. Partial alpha, canonical partial-tRNS, fully transparent sources, seventeen/nineteen/excess-budget colors, and malformed files fail with structured results. Core acceptance on decoded data matches explicit preparation; exports reopen at original dimensions with exact canonical preview colors/alpha, and rendered exports reopen with exact readback bytes.

The real-engine suite additionally checks in-flight cancellation, URL cleanup after success/failure/abort, Blob limits before a full read, and stored-zlib odd-row/mask pixels. Both engines can turn unambiguously damaged compressed PNG data into an empty raster rather than reject Image.decode itself; the core then rejects noVisiblePixels. The gate requires a rejected preparation with no accepted result and no leaked URL, recording the actual diagnosis rather than inventing a decoder error.

Decoder comparisons are separate from exact data-core parity. In both engines, canonical-indexed and ordered-indexed-drift differ from the captured native RGBA by at most one RGB level; the other seven valid fixtures are exact. All nine have matching dimensions and alpha, including the orientation fixture. No threshold is widened and no browser/native PNG decoder identity claim is made. Browser exports agree exactly with each engine's accepted canonical result.

## Demo, Packaging, And Regression Checks

Both engines pass nineteen visual-example/installed-Canvas checks and five packed-versus-checkout renderer frame comparisons. The checks cover selection/drop, canonical output, original-size binary transparency, live settings/output geometry, rendered PNG/settings downloads, excess-color/corrupt/oversized failure preservation, partial-alpha failure preservation, indexed Save/reopen with exact accepted colors/alpha, in-flight source replacement, responsive layout, and packed rendering. These are scripted data/interactions; personal artwork, slider feel, and opening exports remain user-owned.

All 42 browser Node tests pass. The six old demo-helper tests are retired with that helper; seven encoder/source-boundary methods replace them. They check actual zlib inflation and sample packing, masks/odd tails, stored blocks across 64K boundaries, RGB samples, snapshots, invalid masks/indices/alpha, abort, early Blob-read limits, ArrayBuffer/Buffer input, and DOM-free imports/encoding. The existing 365-case exact core corpus still passes in Node, real Chromium/WebKit, and a clean installed archive; the installed consumer additionally imports the PNG subpath and encodes canonical PNG metadata without a DOM.

The actual-Canvas source gate passes in both engines at device pixel ratios 1 and 2, preserving complete engine coverage. Historical Chromium capture differences remain separately outside the unchanged limit; WebKit retains exact historical matches. [The accepted compatibility condition](BROWSER_COMPATIBILITY_ACCEPTANCE.md) and strict thresholds remain unchanged. Renderer/contract/original-derived core and reference material are unchanged.

All 66 native XCTest tests pass with zero skips, including the five positive Metal execution cases. Native package/CLI and the consuming application's isolated Release compilation pass; consumer-specific commands/logs remain outside the library documentation. Compilation is not native interaction evidence.

## Provenance And Records

[The PNG source manifest](IMAGE_IMPORT_PNG_SOURCE_MANIFEST.json) records the native encoder origin, metadata prefix adaptation, new source/test/harness hashes, public entry changes, retired helper origin, and unchanged baseline/core fixture hashes. New adapters/encoder/verification code are project-owned GPL-2.0-or-later with native notices retained. The current example inventory points to public adapters. Earlier [PNG demo](PNG_DEMO_VERIFICATION.md), [strict palette](STRICT_PNG_PALETTE_VERIFICATION.md), and [geometry](ORIGINAL_SIZE_CANVAS_VERIFICATION.md) records retain their measurements and link to this superseding policy. No third-party material is changed or added.

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-png.mjs /tmp/c64displaykit-png-adapters
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-browser-example-check
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

Reports/logs: /tmp/c64displaykit-import-story8-png/report.json, /tmp/c64displaykit-import-story8-example/example-verification.json, /tmp/c64displaykit-import-story8-core/report.json, /tmp/c64displaykit-import-story8-renderer/summary.json, /tmp/c64displaykit-import-story8-node-tests.log, /tmp/c64displaykit-import-story8-native-tests.log. The earlier automatic-review usage interruption was resolved by the user's retry request. A harness-only initial WebKit failure blocked blob URLs; the corrected allowlist permits local/decoder URLs and still blocks external requests. Old assertions for matted pixels and loose headers were updated to the new validated policy rather than changing pixel gates. All ephemeral servers close automatically.

## User Checks Still Pending

Open/drop chosen opaque and binary-transparent C64 PNGs, compare Source/Colodore, check checkerboards and calibrated output, save/reopen both indexed and rendered exports, try partial alpha and excess colors, replace a pending import, and check controls/mobile layout. No persistent server is started for the user. Run node Examples/Browser/serve.mjs from the repository root, point the browser to http://127.0.0.1:8765/Examples/Browser/, and stop it with Ctrl+C. One-shot convenience and the web component remain future work; this pass keeps the demo as a public-API consumer.
