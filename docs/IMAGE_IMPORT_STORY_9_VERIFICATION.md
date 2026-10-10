# Image Import Story 9: One-Shot Image → Canvas

October 10, 2026. Status: renderColodore and its automated gates are complete. Manual artwork/embedding acceptance remains user-owned. Stories 10–12 (managed controller, component, final examples) remain planned; no app was launched and no package was published.

## Delivered Contract

The default package entry and @c64displaykit/canvas/convenience expose asynchronous renderColodore(input, options?). PNG File/Blob/Uint8Array/ArrayBuffer and decoded RGBA use the existing public preparation and automatically accept the valid proposed mapping. Prepared values accept an explicit mapping state/array; accepted values reuse their reviewed indices directly. No URL fetching, palette reduction, source fitting, scheduling, or component registration is introduced. [Browser/README.md](../Browser/README.md) documents all options, input/error types, cancellation, review, and ownership; [USAGE.md](../USAGE.md) includes the simple consumer path.

Settings/output/defaults, variable geometry, import limits, CIEDE2000 proposals, source order, visible-color/alpha policy, and existing renderer operations are preserved. Internal WeakMap identities distinguish same-package reviewed values without accepting lookalike objects. Raw input/settings/limits/mapping choices and output ownership are snapshotted before asynchronous work. A successful call returns a new detached canvas or the caller's supplied canvas with its ID/CSS/placement intact; temporary render/decode resources are released. This is the complete opaque rendered image surface, not a transparent CSS overlay. Binary-transparent input retains canonical index-0 renderer storage; indexed preview/export still preserves its mask.

Failures are structured C64ImportError rejections, preserving preparation/mapping/PNG stage identity. Convenience validation/render errors use render domain and retain unexpected cause. Offscreen rendering completes before any supplied-output resize/copy, preserving prior dimensions/pixels/drawing state on tested validation/preparation/render failures and cancellation. Signal checks prevent late commits; decoded/reviewed calls yield before rendering, making immediate cancellation effective. Synchronous Canvas work is not interrupted mid-operation. Requests to the same canvas remain caller-ordered in this one-shot API; replacement and playback management belong to Story 10.

## Actual Browser And Installed-Package Checks

Chromium 151.0.7922.34 and WebKit 26.5 each pass 108 assertions and 71 exact frame comparisons per checkout/installed-package run at device pixel ratios 1 and 2. All eight matrix runs pass. Frames match explicit prepare → accept → createColodoreRenderer.render byte-for-byte within each engine; frame SHA-256 values also match between an independently installed actual npm archive and checkout output. The archive contains fifteen intentional source/notice/license/document files and no runtime dependencies or fixtures; installed default/convenience entries import in Node without allocating DOM state.

Pixel checks cover canonical and noncanonical decoded RGBA, owned/prepared/accepted input, reviewed mapping state/array, all three output modes, both chip revisions, representative calibration/scanline/Hanover/subsampling/delay combinations, odd and one-column/one-row dimensions, and 384x272 border-inclusive input. Nine pinned valid PNG fixtures are exercised through Uint8Array, ArrayBuffer, Blob, and File. Browser output uses each engine's actual decoded source bytes rather than assuming native decoder identity. Binary-alpha rendering remains opaque as required by the renderer contract.

Failure checks preserve a painted, transformed, partially alpha-configured supplied canvas on invalid settings/output/options, partial alpha, excess colors, malformed PNG, incompatible accepted remapping, oversized presentation, injected scratch-render failure, immediate decoded-input cancellation, in-flight PNG decode cancellation, and cancellation immediately before final output. Successful output resets drawing state and retains canvas identity/CSS/placement, including iframe-owned output. Raw-source/settings/option/mapping-state mutation cannot alter a pending request. Independent output retains its pixels. Instrumented Canvas/URL checks establish that only a newly returned output keeps backing storage; supplied-output success and failed/canceled work release all new scratch canvases and decoder URLs. An incompatible WebGL output context rejects when that context is available.

## Regression And Build Gates

All 45 Node tests pass with zero skips, including DOM-free convenience imports and structured option/pre-abort rejections. The 365-case frozen Swift oracle still matches the browser core exactly in Node, Chromium, WebKit, and an installed package. The internal identity additions do not change decoded ownership, editable mapping behavior, accepted pixels, phase operations, or errors.

Both engines pass the existing nineteen visual-demo/packed-renderer checks and five installed-versus-checkout frames. The actual-Canvas original-source/API gate passes at densities 1 and 2 with complete engine coverage. Historical Chromium measurements retain the four previously accepted differences (maximum channel difference 5 versus the unchanged limit 4); WebKit retains exact historical matches. [The accepted compatibility condition](BROWSER_COMPATIBILITY_ACCEPTANCE.md) and strict command/thresholds remain unchanged. Story 8's separately recorded native/browser PNG-decoder differences remain applicable; this story makes no cross-decoder equality claim.

All 66 native XCTest tests pass with zero skips, including five positive Metal execution cases. Standalone package/CLI Release compilation and an isolated native consumer Release build pass. Native sources and renderer resources are unchanged. Consumer-specific commands/logs remain outside this repository's documentation; compilation is not native interaction evidence. The first consumer build attempt lacked sandbox access to compiler/SwiftPM caches; the same isolated build succeeded with authorized cache access.

## Provenance And Reproduction

[The convenience source manifest](IMAGE_IMPORT_CONVENIENCE_SOURCE_MANIFEST.json) records new implementation/tests/harness hashes, changed internal import identities/public entries/package inventory, and unchanged original/renderer/PNG/math/fixture boundaries. New code is project-owned GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. Existing source attribution, archived HTML, artwork, synthetic fixtures, and native source bytes are preserved. The prior story manifests retain their historical hashes; this manifest records the later identity/entry adaptation.

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-convenience.mjs /tmp/c64displaykit-convenience
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-browser-example-check
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

Reports: /tmp/c64displaykit-import-story9-convenience/report.json, /tmp/c64displaykit-import-story9-core/report.json, /tmp/c64displaykit-import-story9-example/example-verification.json, /tmp/c64displaykit-import-story9-renderer/summary.json. Logs: /tmp/c64displaykit-import-story9-node-tests.log, /tmp/c64displaykit-import-story9-native-tests.log, /tmp/c64displaykit-import-story9-build.log. Automated runners close their ephemeral servers/browsers; no persistent user server is left running.

## User Checks Still Pending

Embed a returned canvas with chosen opaque/binary-transparent C64 PNGs; confirm displayed size and calibration, both chip revisions, and signal/2x/3x output. Reuse a supplied canvas, cancel a pending import, and try partial-alpha/excess-color files to confirm the prior picture remains visible in the consuming UI. Exercise explicit reviewed mappings if that UI offers review. The existing browser lab remains available through node Examples/Browser/serve.mjs from the repository root, at http://127.0.0.1:8765/Examples/Browser/; stop it with Ctrl+C. Its live controls still use the established explicit renderer path. Managed laced playback and c64-display are future stories, not features delivered here.
