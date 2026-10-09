# Canvas Story 5 Verification

Date: October 9, 2026. Status: visual example and actual packed-consumer implementation/automated gates passed. User-owned example usability and opening exported files remain pending. The user explicitly requested Story 5 for visuals while Story 4's Chromium historical-reference gate remains open; that was the state during implementation. The user subsequently [accepted the measured Chromium variation](BROWSER_COMPATIBILITY_ACCEPTANCE.md); manual example acceptance remains separate.

## Starting State And Delivered Example

The independent repository was clean at 4637a96, Canvas Story 4. This story adds Examples/Browser as a visual consumer of the public browser API. Renderer production source, signal math, context allocation, calibration defaults, configuration schema, native code/shaders, original reference HTML, and historical fixture PNGs remain unchanged.

The example contains responsive HTML/CSS, an ES-module UI, and four deterministic indexed artwork generators: Night drive, Spectrum, Chroma, and Edges. All input images are opaque 320x200 Uint8Array indices 0...15. No external artwork, framework, font, or page-library dependency is introduced. The example manifest records project-owned source hashes, authorship/license, and the synthetic input boundary. New example/verification code carries GPL-2.0-or-later headers; original renderer attribution/terms remain separate.

The demo imports only @c64displaykit/canvas through its public entry. Its local checkout import map resolves that entry to the package source. It owns its requestAnimationFrame event coalescing, controls, canonical source preview, file selection/downloads, and DOM. The library performs display rendering. The visual example can be served with one Node command and does not need npm installation or the native app.

Controls include Source/Colodore comparison, Color/Contrast/Brightness, DisplayKit defaults/Pepto reference/Custom, 2x/3x/signal RGB output, normal/early revision, scanlines, Hanover bars, chroma subsampling, delay on/off and mode, and Reset settings. Signal RGB disables its presentation-only scanline control. Delay mode is disabled when delay is off. Reset restores settings while retaining the current image/output selection. Source view remains canonical and uses the selected display geometry.

Save rendered PNG always captures renderer.readback into an independent export canvas before asynchronous encoding. Later input/output changes cannot replace that captured frame or filename. Save settings writes the complete native-compatible version-1 JSON schema. Load settings validates before applying; an invalid file shows an error and preserves the existing settings/output. The example displays no developer backend options or verification failures as product controls.

## Actual Packed Consumer

Verification/Browser/Runner/verify-example.mjs creates an actual local npm archive with npm pack, installs it offline under /tmp into an independent private consumer, and imports both @c64displaykit/canvas and @c64displaykit/canvas/contract there in Node. The consumer source is copied from Verification/Browser/Consumer; its package imports resolve to its installed node_modules, not to this checkout.

A separate loopback server serves only that consumer and the installed archive's library files. It has no repository-relative runtime resource route or sibling checkout dependency. In each real browser, five packed-consumer frames (default 3x, 2x, signal RGB, calibrated early revision, and restored defaults) have identical dimensions and SHA-256 RGBA hashes to a separately served checkout control using the same public consumer code. Default restoration and output identity/opacity/disposal are also checked.

The archive contains exactly LICENSE, NOTICE.md, README.md, package.json, src/contract.js, src/index.js, src/renderer.js, and the internal core. Original HTML, artwork fixtures, example/generator code, tests, verification tools, browser binaries, and reports are excluded. The package remains private. No archive or code was published, staged, committed, pushed, or sent to an author.

## Automated Visual/Interaction Checks

Real full headless Chromium 151.0.7922.34 and WebKit 26.5 each pass nine example/package checks:

1. Initial rendered output and all four sample choices.
2. Sample/output switching, including the disabled scanline control for signal RGB.
3. Source/rendered visibility comparison.
4. Live controls, preset selection, early revision, delay dependency, and exact default-image restoration after Reset.
5. Rendered PNG download and 900x598 IHDR dimensions.
6. Decoded downloaded PNG pixels match the rendered frame exactly.
7. Version-1 settings download/load, fractional calibration, and invalid-version rejection without replacing current settings.
8. Responsive desktop/mobile layout, including no horizontal overflow at 390 pixels wide.
9. Independent packed-consumer rendering matches checkout output for all five frames.

All 18 engine/check executions passed with no page errors. The actual packed public entries also imported successfully in Node without a DOM. Screenshots were saved at desktop 1400x1000 and mobile 390x844 viewports and visually inspected for layout; they are artifact previews, not manual usability acceptance. Automated browser interactions do not replace the user's controls/export experience.

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-canvas-story5
npm --prefix Browser test
swift test --scratch-path /tmp/c64displaykit-agent-build -c release
```

The final example/package runner passed both engines after documentation and export checks were finalized. All 22 Node tests passed with zero failures/skips, including synthetic artwork contract/determinism/opaque-source checks. All 31 native XCTest tests passed in isolated Release with zero failures/skips, including the five actual GPU-execution cases. No Swift compiler warnings were emitted. The auxiliary zero-test Swift Testing line is separate from the XCTest result.

The cross-engine numerical runner was also rerun with the explicitly selected source gate:

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-canvas-story5-source --source-only
```

That run checks both engines at device densities 1 and 2 and retains separate historical results. Source parity and lifecycle coverage pass; full historical compatibility remains failed for the same four Chromium pairs. No fixture, tolerance, or renderer code is changed by the visual story. Source-only success is not described as full historical acceptance.

## Run And User Acceptance

```sh
node Examples/Browser/serve.mjs
```

Open http://127.0.0.1:8765/Examples/Browser/. The server binds to loopback and serves only example/library files. An optional numeric argument selects another port. Stop with Ctrl+C after using it. The current development demo server is left running for the user's requested visuals, and its visible browser tab is retained as the task's deliverable.

User checks still needed: slider feel and visible calibration, Source/Colodore comparison, both output scales/signal mode, normal/early revision, scanlines/Hanover/chroma/delay choices, Reset, and opening the saved PNG and settings files. [The example guide](../Examples/Browser/README.md) explains exact behavior. There is no consuming application migration or native app runtime testing in this story.

## Evidence And Remaining Gates

Temporary artifacts under /tmp/c64displaykit-canvas-story5 include example-verification.json, the actual renderer archive/independent consumer, per-engine exported PNG/settings JSON, and desktop/mobile screenshots. Additional logs are /tmp/c64displaykit-canvas-story5-example-run.log, /tmp/c64displaykit-canvas-story5-node-tests.log, /tmp/c64displaykit-canvas-story5-native-tests.log, and /tmp/c64displaykit-canvas-story5-source-run.log. Source-run reports are under /tmp/c64displaykit-canvas-story5-source. None is a library runtime resource or tracked reference replacement.

Story 5's implementation and automated gates are ready. Manual example acceptance, original-source publication terms, and existing native manual acceptance remain explicit separate gates. Story 4's measured Chromium variation was subsequently [accepted by the user](BROWSER_COMPATIBILITY_ACCEPTANCE.md), with its numerical results and regression boundaries preserved. No publication/readiness claim is made from the example or package install check.
