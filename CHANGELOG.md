# Changelog

## Unreleased

### Added

- Added a browser drop-zone example for one PNG or two matching laced phases, with automatic color mapping, Pixels/Display, playback controls, and PNG downloads. prepareMatchingRelatedPhases adds the native strict visible-palette policy to the browser core.

- Native related-phase imports can now require exactly matching visible source colors with prepareMatchingPalettes. One proposal from the complete shared palette supplies colors for intent and both phases; mismatched sets report a structured error.

- Import results now report whether their source colors were canonical, recognized from a verified palette, or inferred. Accepted images retain their preparation and current assignments for reopening review.

- The verified source palette catalog now includes the canonical Pepto/Colodore defaults.

- Added the shared source palette from 54307.png, 9995178.png, and 233012.png. These images and their color subsets now reuse the confirmed assignments.

- Imports now recognize verified Hawkeye, Iron Lord, and Armalyte source palettes in Swift and the browser. Images using only part of a recognized palette retain the same C64 color assignments.

- Added the native C64DisplayKit library and CLI under GPL-2.0-or-later.
- Render canonical C64 color indices to RGBA with the CPU reference or Metal renderer. Metal also supports texture output and reusable sessions for changing images and display settings.
- Analyze decoded RGBA artwork, review or accept a C64 color mapping, and export canonical indexed PNG data, including binary transparency masks.
- Added a package-owned golden test suite for Colodore rendering, Metal textures and sessions, import mapping, and indexed PNG output. Run it with `swift test` on a Mac with Metal available.
- Added the `c64displaykit` command-line tool for PNG mapping, CRT export, palette swatches, and JSON configuration. The versioned configuration is also available through the library API.
- Added the native Colodore Lab example for inspecting fixtures, calibration, CPU/Metal output, and differences against captured references. Build its local app bundle with `Scripts/build-colodore-lab.sh`.
- Immutable RGB colors, source-color mappings, and palette proposals now support transfer between tasks through checked `Sendable` conformance.
- Added the initial browser indexed-image/settings contract, compatible with native version-1 configuration. The contract is also exported by the public browser package entry.
- Added the internal Colodore VIC-II Canvas pipeline and a local real-browser checker against the original renderer. The checker preserves the original source and compares actual browser Canvas pixels.
- The browser package now exports createColodoreRenderer for synchronous rendering to an owned or supplied canvas, independent RGBA snapshots through readback, and explicit disposal. Each render starts with public defaults and accepts the shared version-1 configuration through its settings helper.
- Browser rendering now preserves drawing-oriented Canvas interpolation, correcting the earlier readback allocation choice. Added repeatable Chromium/WebKit tests and explicit historical-reference results.
- Added the browser display lab with synthetic artwork, source/rendered comparison, live calibration and effect controls, 2x/3x/signal output, PNG export, and version-1 settings save/load. Run it locally with node Examples/Browser/serve.mjs.
- Open or drop a local PNG in the browser display lab to see a CRT-rendered result. The demo accepts up to sixteen colors, keeps its original dimensions, maps each source color to a distinct C64 color, and lets you compare the original colors or save the rendered PNG.
- Browser rendering now accepts variable-sized indexed rasters, including artwork with borders. Output dimensions follow the input for signal RGB and 2x/3x presentation.
- Added shared synthetic import fixtures covering palette mapping, transparency, PNG metadata, and native decoder behavior for future Swift/browser compatibility checks.
- Inspect native PNG dimensions, format, palette order, and transparency declarations through the public metadata API. Source-color ordering preserves indexed palette order while retaining encounter order for truecolor images.
- Prepare native image bytes or decoded RGBA into reusable import results with source metadata, proposed C64 mapping, and preserved transparency. Added native CGImage/CIImage conversion adapters and structured input errors.
- Edit C64 color assignments through a reusable mapping model, then accept one result for canonical preview, indexed PNG export, and display rendering. Palette swaps preserve distinct source colors and transparency.
- Canonical C64 color names are now available alongside the RGB palette in index order, so native consumers can use the same names and values for their own labels.
- Prepare related C64 phases, reconstruct their artistic intent without an intermediate PNG, and accept one shared mapping for intent and both phases. Intent edits remain fixed, while phase-only colors use distinct remaining C64 slots.
- Added DOM-free browser import/mapping and related-phase APIs for decoded RGBA, with native-compatible proposals, edits, accepted previews/indices/masks, structured errors, and PNG metadata facts. PNG adapters and the higher-level display APIs are available through their separate entries.
- Render a local PNG or decoded RGBA image with one call to renderColodore and receive a Canvas with the Colodore result. Reviewed mappings and caller-owned canvases are supported, with cancellation and preserved output on failure.
- Added public browser PNG preparation and indexed/rendered export adapters. The demo now uses native-compatible perceptual mapping, preserves binary transparency, rejects partial alpha, and offers Save indexed PNG alongside rendered export.
- Added createColodoreDisplay for live image and calibration updates on one canvas, with PNG exports, cancellation, and source replacement. Related C64 phases now have controller-managed intent/display modes and pause/resume playback.
- Display PNG artwork with `<c64-display>` after one module import. The component provides live calibration attributes, local image input, readiness/events, responsive styling, and automatic loading/laced-playback cleanup on removal and reinsertion.
- Added independent browser examples for color-mapping review, one-call Canvas rendering, and the c64-display component, including local PNG export and phase-file controls. The display lab now uses the managed controller; links to the examples are in its header.
