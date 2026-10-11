# C64DisplayKit

C64DisplayKit is an independent project for rendering canonical Commodore 64 color indices through the Colodore display model. Its native macOS library and three browser Canvas API layers are implemented and verified for local development. Manual application/example acceptance remains user-owned.

Its rendering contract is:

```text
canonical C64 indices + display settings + output mode → rendered image
```

The checkout directory and project name use `C64DisplayKit`. The command-line executable remains `c64displaykit`, and SwiftPM uses that lowercase normalized dependency identity.

## Current Status

The package provides the native public contract, CPU reference renderer, Metal renderer, reusable GPU sessions, import analysis/mapping, and indexed PNG encoder in one `C64DisplayKit` Swift package product. The library builds independently and includes its own shader resources.

The package includes the `c64displaykit` CLI, a separate native Colodore lab example, a public versioned JSON configuration, and verification tools. Its XCTest suite contains 23 golden/import/PNG tests, eight configuration compatibility tests, four shared import-baseline tests, seven PNG metadata/order tests, eight prepared-import tests, eight mapping/accepted-output tests, fourteen related-phase tests, and nine verified-palette tests. The browser import core exposes owned decoded-RGBA preparation, metadata, perceptual proposals, editable/accepted outputs, and related-phase data operations; 365 observations match native in Node and both real browser engines. The browser package now exports renderColodore for PNG/decoded-RGBA → Canvas, createColodoreDisplay for live updates/laced playback, and createColodoreRenderer, its indexed-image/settings contract, and version-1 configuration helpers. Its public API supports an owned or supplied canvas, independent readback snapshots, and explicit disposal, backed by real-browser original-source comparisons. Cross-engine verification now runs in pinned Chromium and WebKit. WebKit matches the historical captures exactly. Chromium's documented historical-reference variation is accepted as a compatibility limitation, with strict numerical results and thresholds preserved. The browser renderer accepts variable-sized indexed rasters. The visual example accepts local PNGs with up to sixteen visible colors and binary transparency at their original dimensions alongside synthetic artwork, with live calibration, original/CRT comparison, and PNG/settings export; user interaction acceptance remains pending. [The Canvas plan](docs/CANVAS_PORT_PLAN.md) defines five verified stories; [Browser/README.md](Browser/README.md) describes the current contract. The optional browser component displays PNGs through c64-display with automatic loading/cleanup. No VICE implementation is included.

## Next Work

[The image import and browser display plan](docs/IMAGE_IMPORT_AND_BROWSER_DISPLAY_PLAN.md) defines twelve stories, with all twelve import stories completed: complete native import/model extraction and consumer integration first, then browser import parity, image → Canvas convenience APIs, a declarative c64-display component, and independent package examples. The browser import core, PNG adapters, one-shot renderColodore API, managed controller, and optional c64-display component are available; independent examples are available for all three layers. The existing indexed renderer remains the underlying engine. [Story 1](docs/IMAGE_IMPORT_STORY_1_VERIFICATION.md) pins current native preparation/mapping behavior through 56 synthetic cases without changing production paths; [Story 2](docs/IMAGE_IMPORT_STORY_2_VERIFICATION.md) adds public native PNG facts and source-order utilities; [Story 3](docs/IMAGE_IMPORT_STORY_3_VERIFICATION.md) adds owned native prepared results and decoding adapters; [Story 4](docs/IMAGE_IMPORT_STORY_4_VERIFICATION.md) adds editable mappings and accepted preview/export/display data; [Story 5](docs/IMAGE_IMPORT_STORY_5_VERIFICATION.md) connects a native consumer to those results and retires migrated duplicates; [Story 6](docs/IMAGE_IMPORT_STORY_6_VERIFICATION.md) adds related-phase alignment, direct RGBA intent reconstruction, and shared acceptance; [Story 7](docs/IMAGE_IMPORT_STORY_7_VERIFICATION.md) adds the DOM-free browser import/phase contract with exact shared-data parity; [Story 8](docs/IMAGE_IMPORT_STORY_8_VERIFICATION.md) adds real PNG preparation/export and migrates the demo; [Story 9](docs/IMAGE_IMPORT_STORY_9_VERIFICATION.md) adds image → Canvas rendering with reviewed-input reuse, cancellation, and preserved output on failure; [Story 10](docs/IMAGE_IMPORT_STORY_10_VERIFICATION.md) adds the managed controller with retained indices, live updates, exports, latest-source replacement, and laced presentation; [Story 11](docs/IMAGE_IMPORT_STORY_11_VERIFICATION.md) adds c64-display with declarative controls, source loading, readiness/events, and managed connection/laced lifecycle; [Story 12](docs/IMAGE_IMPORT_STORY_12_VERIFICATION.md) provides independent examples, managed lab integration, installed-package convergence, and the final automated/manual gate table. The browser controller owns laced presentation, while native consumers retain their playback clocks.

## Render An Indexed Image

Each input pixel is a canonical C64 color index from `0...15`, with exactly `width * height` entries. RGB import is a separate step before rendering.

```swift
import C64DisplayKit

let image = C64IndexedImage(
    width: 320,
    height: 200,
    indices: indices
)

let cpu = C64DisplayCPUReferenceRenderer()
let reference = try cpu.render(image, output: .presentation3x)

let metal = C64DisplayMetalRenderer()
let rendered = try metal.render(image, output: .presentation3x)
// rendered.width == 900, rendered.height == 598
// rendered.rgba contains opaque RGBA bytes.
```

Metal rendering requires an available Metal device. Renderer failures are reported through `C64DisplayRendererError`; use the CPU reference explicitly when a CPU result is desired.

For live GPU display, `renderTexture` returns a Metal texture. Callers that own their command queue can use `makeTexture`, `encodeRender`, or `makeSession` to reuse the index and intermediate buffers. Session updates must be synchronized with in-flight GPU work; the verification probe waits for completion before replacing image indices or settings.

## Settings And Output

Defaults are brightness `50`, contrast `100`, saturation `50`, scanlines on, Hanover bars off, chroma subsampling on, delay line on, full-chroma delay, and normal VIC-II revision. Pepto reference captures use explicit fixture settings, including Hanover bars on and U-only delay, rather than these public defaults.

| Output mode | Standard 320x200 input |
|---|---|
| `.signalRGB` | 320x200, before presentation scaling and scanlines |
| `.presentation2x` | 600x399 |
| `.presentation3x` | 900x598 |
| `.presentation(scale:)` | Aspect-correct output at the requested integer scale |
| `.squarePixels(scale: 3)` | 960x600 |

Aspect-correct dimensions are `round(width * scale * 15 / 16)` by `(height - 1) * scale + 1`. The established renderer preserves byte-buffered luma before RGB reconstruction, separate raw-luma scanline-mask generation, and the existing chroma/delay sampling order.

AppKit image helpers remain available for native compatibility. The renderer starts from indices and does not decode arbitrary image files or infer a C64 color mapping inside the rendering call.

## Import And Indexed PNG

`C64ImageImportAnalyzer.analyze(rgba:width:height:)` accepts decoded RGBA pixels. Canonical palette input returns an indexed image directly; other input with up to 16 visible colors produces a deterministic mapping proposal that callers can accept or revise. Exact subsets of verified source palettes reuse their confirmed identities; unknown or ambiguous palettes retain the perceptual matcher. [Known palettes](docs/KNOWN_PALETTES.md) documents the shared catalog, fixture layout, and update workflow. Partial transparency and images with more than 16 visible colors are rejected. Fully transparent pixels are tracked separately from the canonical index plane; the opaque CRT renderer has no alpha-mask input.

`C64RGBColor`, `C64SourceColorMapping`, and `C64PaletteMappingProposal` are immutable, checked `Sendable` values, so callers can prepare mappings in a background task and transfer the result to their UI. Low-level analyzer callers supply decoded pixels; C64ImageImportPreparation supplies native decoding for the prepared API. Consumers synchronize mutable renderer sessions.

C64ImageImportAnalyzer.canonicalPalette and canonicalColorNames expose RGB values and lowercase names in canonical index order; consumers own label formatting. `C64IndexedPNGEncoder.encode` writes canonical indexed PNG data, with a separate overload for a binary transparency mask. `C64DisplaySettings.displayPalette()` returns the 16 calibrated colors before image-dependent display effects.

## Native Prepared Import

C64ImageImportPreparation.prepare(data:) prepares native image bytes into an owned source raster, PNG facts, ordered source colors, canonical/needs-mapping status, mapping proposal, and transparency mask. The same factory accepts C64DecodedRGBAImage for already-decoded input. C64NativeImageConversion supplies compatibility decoding and CG/CI bridges; no native image objects are transferred in the prepared result. [USAGE.md](USAGE.md) documents the API, explicit input limits, alpha/error policy, and review/accept separation. Native review/loading/export integration is verified in [Story 5](docs/IMAGE_IMPORT_STORY_5_VERIFICATION.md); user interaction checks remain consumer-owned.

## Editable Mapping And Accepted Outputs

Prepared imports create C64PaletteMappingState for one-to-one edits and accept it into C64AcceptedImageImport. The accepted result owns the source, metadata, mapping, canonical indices, and transparency mask; canonicalPreview(), indexedPNGData(), and indexedImage all derive from that result. Used-color information excludes masked placeholder pixels. [USAGE.md](USAGE.md) documents assignments, swaps, replacement/reset, and output ownership. The native consumer now carries the accepted snapshot through review, loading, preview, renderer input, and ordinary indexed Save; document composition/phase helpers remain with that consumer until their separate migration.

## Native Related Phases

C64RelatedPhasePreparation measures even-column alignment and reconstructs an intent raster from two equal-size decoded phases. prepare(phaseA:phaseB:evenColumnPhase:) produces C64PreparedRelatedPhases; accept(using:) returns accepted intent/phaseA/phaseB snapshots with one shared mapping. Intent edits stay fixed; phase-only colors are jointly assigned to unused targets rather than colliding or being rematched per phase. The combined visible source palette is limited to sixteen. Filename roles, order overrides, composition, and native playback remain consumer-owned. [USAGE.md](USAGE.md) documents the data API and policy; [Story 6 verification](docs/IMAGE_IMPORT_STORY_6_VERIFICATION.md) records exact reconstruction/PNG comparisons and consumer checks.

## PNG Facts And Source Ordering

C64PNGMetadata.read(from:) exposes declared PNG dimensions/format, PLTE order, raw tRNS bytes, normalized indexed alpha, and canonical-palette layout facts without decoding pixels. C64SourcePaletteOrdering.orderedColors(_:metadata:) preserves used indexed-PNG palette order and native decoder association; truecolor input retains encounter order. The metadata does not validate decoded colors/alpha or accept an image. [USAGE.md](USAGE.md) documents the public native APIs; complete prepared import and consumer integration remain later stories.

## Metal Shader Resources

The package copies `C64DisplayShaders.metal` into its own resource bundle. The default renderer locates that bundle with `Bundle.module` and compiles the shader source when the renderer is initialized; frame rendering reuses the resulting pipelines. This does not require a command-line Metal compiler installation.

The existing `init(device:libraryBundle:)` API also accepts an explicitly supplied bundle containing `default.metallib`. Shader code, sampling, and GPU passes are otherwise unchanged. A missing resource or shader compilation failure reports an unavailable backend through the existing rendering API. Renderer initialization has a source-compilation cost that repeated use of the same renderer/session avoids; precompiled package resources can be considered later.

## Build And Verify

Requirements: macOS 15 or later and a Swift 6.0-compatible toolchain. The manifest uses Swift 5 language mode. Additional platforms are not promised.

```sh
swift package --scratch-path /tmp/c64displaykit-agent-build dump-package
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift test --scratch-path /tmp/c64displaykit-agent-build
swift run --package-path Verification/NativePackageProbe \
  --scratch-path /tmp/c64displaykit-probe-build \
  -c release native-package-probe
```

The probe is a separate package consuming only the public library product. It generates synthetic indexed input, compares CPU and Metal output, reads back textures, updates a session's image/settings and restores them, and exercises import, PNG, and palette APIs. Metal absence is a failure, not a skipped check. This is a packaging execution check, not the full golden suite or manual application testing.

## Native Consumer Integration

The native library has been integrated into a consuming application through a local package dependency, with duplicate renderer ownership retired and package-owned resources bundled. A fresh signed Release build and numerical/support tests passed. Manual application and native lab interaction checks remain user-owned. [The integration guide](docs/CONSUMER_INTEGRATION.md) covers local package linking, resource ownership, and verification; [Story 5](docs/STORY_5_VERIFICATION.md) records the evidence and pending gates.

## CLI, Configuration, And Native Lab

The `c64displaykit` product maps PNG input to canonical indexed PNGs, renders opaque artwork at 2x/3x, and exports calibrated palette swatches. Its `config` command emits the same version-1 schema exposed by the public `C64DisplayConfiguration` type. [USAGE.md](USAGE.md) documents the API, all command-line paths, configuration validation, and the example's manual checks.

The separate package in `Examples/ColodoreLab` uses the public library and its own image bundle. `Scripts/build-colodore-lab.sh` compiles it, includes image/shader resources, and creates an ad-hoc-signed app at `/tmp/c64displaykit-lab-app/Colodore Lab.app`. The script does not launch the app. The example has been compiled and packaged; its preview, controls, and export interactions await user testing.

## Golden Tests

`C64DisplayKitTests` owns its fixture bundle and resolves PNGs through `Bundle.module`. The suite covers CPU/Pepto signal and presentation, Metal/CPU signal and presentation, texture readback, session setting updates, output geometry, 2x/3x scanline cadence, public defaults, import/mapping, alpha handling, and indexed PNG encoding. The five GPU-execution tests require a working Metal device; missing Metal or a command queue fails rather than skipping them. A separate negative test verifies the unavailable-device error.

| Comparison | Established acceptance |
|---|---|
| CPU → Pepto captures | Maximum RGB channel difference <= 4; mean <= 0.600 |
| Metal signal → CPU | Exact RGBA bytes |
| Metal presentation → CPU | Maximum RGB channel difference <= 1; mean <= 0.020 |
| Metal scanline presentation → CPU | Maximum RGB channel difference <= 2; mean <= 0.020 |
| Metal textures/sessions → Metal byte renderer | Exact RGBA bytes |

The fixtures cover Strikeforce, Deus Ex Machina Intro, Chroma Stress, and three import samples. The test PNGs are test-target resources; the optional lab bundles its own golden copies. Individual source hashes, credits, and unresolved permission details are recorded in [the fixture notes](docs/FIXTURES.md) and [manifest](docs/FIXTURE_MANIFEST.json). Tests do not depend on a consuming application's checkout or image assets.

The golden suite passed in Debug and isolated Release on Apple M1. With the shared configuration added, all 31 XCTest tests passed in both modes with zero skips. The auxiliary Swift Testing runner reports zero tests because this suite uses XCTest; that is not the golden-suite result. [Story 3 verification](docs/STORY_3_VERIFICATION.md) records the commands and limits.

## Ownership

| Concern | Owner |
|---|---|
| Canonical indexed images, settings, output geometry, and renderer errors | C64DisplayKit |
| Colodore CPU reference and Metal rendering, including shader resources | C64DisplayKit |
| Non-visual import analysis, palette mapping, and indexed PNG encoding | C64DisplayKit |
| Renderer configuration, CLI, golden tests, and renderer examples | C64DisplayKit |
| Application UI, documents, import review, and playback scheduling | Consuming applications |
| Browser contract and Colodore Canvas port | C64DisplayKit |

The dependency direction is consuming application → C64DisplayKit. The library builds independently; consumers can use a local Swift package dependency during development. The public interface and releases belong to this project.

## Repository Layout

```text
Package.swift                       One native C64DisplayKit library product
Sources/C64DisplayKit/Core/         Public image, settings, output, and error types
Sources/C64DisplayKit/Metal/        Metal renderer and reusable sessions
Sources/C64DisplayKit/Resources/    Package-owned Metal shader source
Sources/C64DisplayKit/              CPU, Colodore, import/mapping, and PNG implementation
Sources/C64DisplayKitCLI/           PNG import/render/palette/configuration CLI
Examples/ColodoreLab/               Separate native example package and image resources
Examples/Browser/                  Visual browser display lab with generated indexed artwork
Scripts/                           Lab bundle builder and reference capture helpers
Tests/C64DisplayKitTests/           Golden and configuration tests with PNG resources
Verification/NativePackageProbe/    Separate synthetic package consumer
Verification/CLI/                   Non-UI CLI compatibility checker
Browser/                            Public browser renderer, contract, Canvas core, and tests
ReferenceFixtures/Colodore/         Pinned original HTML, excluded from runtime resources
Verification/Browser/               Configuration and original/port Canvas verification
AGENTS.md                           Repository working agreement
CHANGELOG.md                        Library changes
LICENSE                             Official GNU GPL version 2 text
docs/EXTRACTION_PLAN.md              Five native stories and their acceptance gates
docs/PROVENANCE.md                   Licensing scope and source/fixture inventory
docs/NATIVE_SOURCE_MANIFEST.json     Native source revision, hashes, and packaging changes
docs/STORY_1_VERIFICATION.md         Foundation checks
docs/STORY_2_VERIFICATION.md         Native package checks
docs/STORY_3_VERIFICATION.md         Independent golden-suite checks
docs/STORY_4_VERIFICATION.md         Tools/example checks and pending user testing
USAGE.md                           Public API, CLI, configuration, and lab usage
docs/FIXTURE_MANIFEST.json          Test source and individual fixture provenance
docs/FIXTURES.md                    Fixture credits, settings, and permission status
```

## License

C64DisplayKit's own code is licensed under the GNU General Public License, version 2 or, at your option, any later version (`GPL-2.0-or-later`). Copyright (C) 2026 Jozsef Schaffer.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE) for the full terms.

Third-party code and artwork retain their own terms. The repository license does not grant permissions for Pepto's JavaScript or captured artwork. See [the provenance record](docs/PROVENANCE.md) before copying or distributing those materials.

## Project Documents

- [Native implementation plan](docs/EXTRACTION_PLAN.md)
- [Provenance and licensing](docs/PROVENANCE.md)
- [Native source manifest](docs/NATIVE_SOURCE_MANIFEST.json)
- [Story 1 verification](docs/STORY_1_VERIFICATION.md)
- [Story 2 verification](docs/STORY_2_VERIFICATION.md)
- [Fixture notes](docs/FIXTURES.md)
- [Fixture manifest](docs/FIXTURE_MANIFEST.json)
- [Story 3 verification](docs/STORY_3_VERIFICATION.md)
- [Usage](USAGE.md)
- [Tools source manifest](docs/TOOLS_SOURCE_MANIFEST.json)
- [Story 4 verification](docs/STORY_4_VERIFICATION.md)
- [Consumer integration guide](docs/CONSUMER_INTEGRATION.md)
- [Story 5 verification](docs/STORY_5_VERIFICATION.md)
- [Colodore Canvas port plan](docs/CANVAS_PORT_PLAN.md)
- [Canvas source audit](docs/COLODORE_CANVAS_SOURCE_AUDIT.md)
- [Original Colodore source manifest](docs/COLODORE_SOURCE_MANIFEST.json)
- [Canvas Story 1 verification](docs/CANVAS_STORY_1_VERIFICATION.md)
- [Canvas Story 2 verification](docs/CANVAS_STORY_2_VERIFICATION.md)
- [Canvas Story 3 verification](docs/CANVAS_STORY_3_VERIFICATION.md)
- [Browser test runner](Verification/Browser/Runner/README.md)
- [Canvas Story 4 verification](docs/CANVAS_STORY_4_VERIFICATION.md)
- [Visual browser example](Examples/Browser/README.md)
- [Canvas Story 5 verification](docs/CANVAS_STORY_5_VERIFICATION.md)
- [Browser compatibility acceptance](docs/BROWSER_COMPATIBILITY_ACCEPTANCE.md)
- [PNG demo verification](docs/PNG_DEMO_VERIFICATION.md)

## Source Palette Recognition

Prepared and accepted imports expose sourcePaletteRecognition: canonical, known, or inferred, with agreeing known palette IDs and isRecognized. Classification follows the actual validated matching path rather than a PNG header alone. Accepted values also retain preparedImport and usesProposedMapping for consumers that reopen review using original pixels and current assignments. [The recognition API](docs/SOURCE_PALETTE_RECOGNITION.md) documents ownership and edit semantics.

## Matching Phase Palettes

Native consumers can use C64RelatedPhasePreparation.prepareMatchingPalettes for a strict laced import: both prepared sources must contain exactly the same visible decoded RGB colors. Encounter/palette order, color frequency, and fully transparent pixels are ignored; different subsets of the same verified palette are rejected. Geometry, pixel interpretation, alpha, and import limits retain their normal checks. The complete shared source palette supplies the proposal for reconstructed intent and both phases, including colors absent from intent. This additive native API leaves the general prepare API and browser related-phase behavior unchanged. [The verification record](docs/MATCHING_PHASE_PALETTES_VERIFICATION.md) covers the strict policy and shared output checks.
