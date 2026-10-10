# Image Import Story 11: c64-display Web Component

October 10, 2026. Status: optional component implementation and automated gates are complete. Manual artwork/style/control/playback acceptance remains user-owned. Story 12 (independent three-layer examples and final readiness) remains planned. No native app was launched, package published, or Git commit made by the agent.

## Delivered Interface

Import @c64displaykit/canvas/component or its served ES-module file to register c64-display. The component wraps the existing controller with PNG URL/local/decoded/reviewed input, declarative settings/output/mode/playback, ready/events, shadow Canvas/status UI, and connection/adoption lifecycle. Default/core entries still allocate no DOM and register nothing. The component entry also imports safely in Node/SSR, exporting null for C64DisplayElement there; registration requires a browser. Duplicate compatible component modules reuse the first registered constructor; conflicting existing tags reject. [Browser/README.md](../Browser/README.md) supplies the complete attribute/property/event/style/ownership contract and runnable HTML/JavaScript examples.

Display attributes cover brightness/contrast/saturation, scanlines, Hanover bars, chroma subsampling, delay line/type, chip revision, output, Pixels/Display mode, playing preference, and phase duration. Missing attributes use public defaults; boolean attributes distinguish bare/true/false, and invalid values preserve effective settings/pixels with structured error events. Typed individual properties reflect attributes; settings assignment replaces the full setting set using defaults for omitted fields. Host ID/class/style remain ordinary page attributes. Pre-registration image/settings properties are upgraded through actual setters.

src resolves against the element's document/base and uses normal fetch/CORS/HTTP behavior. File/Blob/PNG bytes or decoded/core values use image without uploads; the latest src/image selects the source, owning byte snapshots even before connection. Actual preparation uses public PNG/import APIs and the controller's shared acceptance. Reconnection reuses successfully prepared source while resolved URL identity still agrees. Native Blobs crossing document realms are normalized without reading their payload ahead of PNG preflight.

ready describes the latest source attempt, resolving to the current output canvas. Source replacement, disconnect, or clearing reject pending readiness with component/superseded, disconnected, or noSource. Rejected promises are internally observed for attribute-only pages while preserving rejection for awaiters. loading/ready/error/render events bubble across shadow boundaries. HTTP/network/PNG/mapping failures preserve prior valid output; settings changed during loading affect the latest result. Parameter errors emit/throw separately from source readiness.

The open shadow tree provides canvas/status CSS parts, theme variables, a page-owned fallback slot, responsive CSS without intrinsic pixel changes, alt labeling/decorative empty alt, a polite status region, and host aria-busy. Pages keep controls, palette review, labels, downloads, and styling choices. Removing the element aborts pending preparation and disposes its controller/clock while retaining detached canvas pixels. Reinsertion creates a controller from retained parameters/prepared data. Adoption creates the output in the new document's Canvas realm and invalidates a relative-URL cache when its resolved address changes.

Related preparation/acceptance enters through image. Pixels shows canonical reconstructed intent; Display delegates shared phase output, cached-frame playback, pause/resume/timing/errors, and indexed active-phase export to the controller. There is no page-written frame loop. Disconnect/reconnect owns timing cleanup; reconnection starts phase A. Native playback clocks and layered documents remain outside this browser wrapper. Rendered export retains the opaque-only policy for transparent Pixels frames.

## Actual Component Matrix

Chromium 151.0.7922.34 and WebKit 26.5 each pass 96 assertions and 23 exact frame comparisons per checkout/installed-package run at device pixel ratios 1 and 2. All eight runs pass, as do independent conflicting-registration checks. Component readback and visible Canvas bytes match explicit core rendering; PNG component output also matches the actual one-shot API. Packed/checkout frame SHA-256 values agree. The eighteen-file actual npm archive exposes the optional component entry in an independently installed Node/browser consumer, with no framework/runtime dependency or fixture inclusion.

Checks cover pre-registration property upgrades, default/full/partial attribute controls, removed defaults, bare/false booleans, invalid-parameter state preservation, typed settings reflection/replacement, readiness/busy/fallback events, accessible/decorative labels, responsive intrinsic geometry, and independent elements. File input decodes once; parameter changes retain prepared indices. Actual rendered/indexed exports reopen with matching frame/canonical samples. Input ownership protects bytes assigned before connection and byte snapshots returned by the image getter. Default raw-raster bounds reject oversized input before snapshot allocation while preserving the previous output.

Transport checks use real loopback HTTP and a distinct-origin endpoint with no CORS grant. Relative PNG URLs load correctly; 404, malformed PNG, excess colors, and denied CORS produce structured readiness failures without replacing the valid picture. Changes during a delayed fetch apply to its result; a newer image supersedes a delayed fetch. Disconnect during a held decode rejects readiness and releases its URL once abort-finally microtasks settle, preserving pixels. Reinsertion reuses prepared PNGs without another decode. Document adoption and readoption preserve pixels; a relative URL moved under a different base loads the correct new resource.

Both prepared and explicitly reviewed accepted phase pairs are exercised. Shared phase A, Pixels intent, paused settings, actual requestAnimationFrame phase output, reflected pause, disconnect/reconnect, and initial-phase reset match the core. Previous laced playback advances while another URL prepares, and survives a failed latest source that supersedes the pending fetch. All component-owned controllers are disposed and all temporary decoder URLs are revoked at teardown.

WebKit reports the deliberately denied CORS fixture as a page diagnostic in addition to the rejected fetch. The harness records only that precise transport message/server/path as expected; every other page error and repeated unexpected diagnostic fails. This does not relax any pixel gate. The initial immediate-cleanup assertion was corrected to wait for asynchronous decoder abort-finally microtasks; no late commit is allowed. A later adoption check exposed a real foreign-Blob instanceof mismatch; native Blob normalization resolves it while retaining header preflight. The final matrix passes with those conditions explicit.

## Regression And Compilation

All 51 Node tests pass with zero skips, including component SSR/default isolation, attribute defaults, boolean parsing, and numeric/enum rejection diagnostics. The 365-case native/browser core corpus remains exact in Node, Chromium, WebKit, and an installed package. The one-shot suite retains 108 assertions/71 exact frames per engine/density/package run. The managed controller retains 201 assertions/35 exact frames per run, including full-size laced output, cache reuse, source races, and resource cleanup. The existing lab retains nineteen demo/packed assertions and five packed-versus-checkout frames per engine.

Actual Canvas original-source/API parity passes with complete engine coverage at both densities. Historical Chromium differences remain the four accepted maximum-5 comparisons against the unchanged limit 4; WebKit historical matches remain exact. [The accepted compatibility condition](BROWSER_COMPATIBILITY_ACCEPTANCE.md), strict command, source fixtures, and numerical thresholds are preserved. Browser/native decoder variation remains the separate Story 8 observation.

All 66 native XCTest tests pass with zero skips, including five positive Metal cases. Independent library/CLI Release compilation and an isolated native consumer Release build pass. Native source/resources/configuration/versioning are unchanged. Consumer-specific commands/logs remain outside this project's documentation; compilation does not establish native interactions.

## Provenance And Reproduction

[The component source manifest](IMAGE_IMPORT_COMPONENT_SOURCE_MANIFEST.json) records new implementation/attribute/test/harness hashes, before/after export/notice/archive updates, and unchanged default/core/PNG/convenience/controller/renderer/reference/fixture boundaries. New sources are project-owned GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. No third-party source/artwork/framework or native code is incorporated or modified. Existing original-renderer terms and historical manifests remain intact.

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-component.mjs /tmp/c64displaykit-component
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-controller.mjs /tmp/c64displaykit-controller
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-convenience.mjs /tmp/c64displaykit-convenience
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-browser-example-check
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

Reports: /tmp/c64displaykit-import-story11-component/report.json, /tmp/c64displaykit-import-story11-controller/report.json, /tmp/c64displaykit-import-story11-convenience/report.json, /tmp/c64displaykit-import-story11-core/report.json, /tmp/c64displaykit-import-story11-example/example-verification.json, /tmp/c64displaykit-import-story11-renderer/summary.json. Logs: /tmp/c64displaykit-import-story11-node-tests.log, /tmp/c64displaykit-import-story11-native-tests.log, /tmp/c64displaykit-import-story11-build.log. All ephemeral servers/browser processes close automatically; no persistent server is started for the user.

## User Checks Still Pending

Embed c64-display with real opaque/binary-transparent PNGs and desired alt labels; adjust calibration/output/revision, CSS size/background/parts/fallback, and inspect mobile layout/accessibility. Replace/cancel sources while loading, try invalid attributes and unsupported palettes/alpha, and confirm the page's controls interpret events/readiness correctly. Supply a reviewed related pair, compare intent/Display, pause/resume, remove/reinsert, and assess flicker at actual refresh rates with real artwork. Save/reopen indexed/rendered exports and check transparent Pixels restrictions. The existing lab still runs through node Examples/Browser/serve.mjs at http://127.0.0.1:8765/Examples/Browser/; its conversion to the final three-layer examples remains Story 12. Stop a user-started server with Ctrl+C.

## Src-Only Defaults Follow-Up

October 10, 2026. Confirmed that only src is required after registering the component: missing display attributes already use public defaults, Display mode, and presentation-3x. No runtime change is needed. An explicit src-only HTTP PNG case now checks every default setting plus output/mode/play preference and exact visible/readback pixels against the core renderer. Chromium/WebKit at densities 1 and 2 pass 99 assertions and 24 exact frames in both checkout and installed-package copies. The new report is /tmp/c64displaykit-component-src-only/report.json; [Browser/README.md](../Browser/README.md) now states the minimal markup explicitly. Earlier 96/23 measurements above retain their historical result. Native code and prior build/golden evidence are unchanged; this follow-up reruns the affected component matrix only.
