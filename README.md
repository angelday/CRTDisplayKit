# C64DisplayKit

C64DisplayKit is an independent macOS library for rendering canonical Commodore 64 color indices through the Colodore display model.

Its rendering contract is:

```text
canonical C64 indices + display settings + output mode → rendered image
```

## Current Status

The package provides the native public contract, CPU reference renderer, Metal renderer, reusable GPU sessions, import analysis/mapping, and indexed PNG encoder in one `C64DisplayKit` Swift package product. The library builds independently and includes its own shader resources.

The package has an independent 23-test XCTest golden suite and a separate synthetic rendering probe. The CLI and native lab arrive in Story 4. Pepto's JavaScript canvas renderer follows the native stories. No browser or VICE implementation is included.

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

`C64ImageImportAnalyzer.analyze(rgba:width:height:)` accepts decoded RGBA pixels. Canonical palette input returns an indexed image directly; other input with up to 16 visible colors produces a deterministic mapping proposal that callers can accept or revise. Partial transparency and images with more than 16 visible colors are rejected. Fully transparent pixels are tracked separately from the canonical index plane; the opaque CRT renderer has no alpha-mask input.

`C64IndexedPNGEncoder.encode` writes canonical indexed PNG data, with a separate overload for a binary transparency mask. `C64DisplaySettings.displayPalette()` returns the 16 calibrated colors before image-dependent display effects.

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

## Golden Tests

`C64DisplayKitTests` owns its fixture bundle and resolves PNGs through `Bundle.module`. The suite covers CPU/Pepto signal and presentation, Metal/CPU signal and presentation, texture readback, session setting updates, output geometry, 2x/3x scanline cadence, public defaults, import/mapping, alpha handling, and indexed PNG encoding. The five GPU-execution tests require a working Metal device; missing Metal or a command queue fails rather than skipping them. A separate negative test verifies the unavailable-device error.

| Comparison | Established acceptance |
|---|---|
| CPU → Pepto captures | Maximum RGB channel difference <= 4; mean <= 0.600 |
| Metal signal → CPU | Exact RGBA bytes |
| Metal presentation → CPU | Maximum RGB channel difference <= 1; mean <= 0.020 |
| Metal scanline presentation → CPU | Maximum RGB channel difference <= 2; mean <= 0.020 |
| Metal textures/sessions → Metal byte renderer | Exact RGBA bytes |

The fixtures cover Strikeforce, Deus Ex Machina Intro, Chroma Stress, and three import samples. PNGs are test-only resources, with individual source hashes, credits, and unresolved permission details recorded in [the fixture notes](docs/FIXTURES.md) and [manifest](docs/FIXTURE_MANIFEST.json). Tests do not depend on a consuming application's checkout or image assets.

The full suite was run in Debug and in Release from an isolated package copy on Apple M1. All 23 XCTest tests passed, with zero skips. The auxiliary Swift Testing runner reports zero tests because this suite uses XCTest; that is not the golden-suite result. [Story 3 verification](docs/STORY_3_VERIFICATION.md) records the commands and limits.

## Ownership

| Concern | Owner |
|---|---|
| Canonical indexed images, settings, output geometry, and renderer errors | C64DisplayKit |
| Colodore CPU reference and Metal rendering, including shader resources | C64DisplayKit |
| Non-visual import analysis, palette mapping, and indexed PNG encoding | C64DisplayKit |
| Renderer configuration, CLI, golden tests, and renderer examples | C64DisplayKit |
| Application UI, documents, import review, and playback scheduling | Consuming applications |
| Future browser package and Colodore canvas renderer | C64DisplayKit |

The dependency direction is consuming application → C64DisplayKit. The library builds independently; consumers can use a local Swift package dependency during development. The public interface and releases belong to this project.

## Repository Layout

```text
Package.swift                       One native C64DisplayKit library product
Sources/C64DisplayKit/Core/         Public image, settings, output, and error types
Sources/C64DisplayKit/Metal/        Metal renderer and reusable sessions
Sources/C64DisplayKit/Resources/    Package-owned Metal shader source
Sources/C64DisplayKit/              CPU, Colodore, import/mapping, and PNG implementation
Tests/C64DisplayKitTests/           XCTest suite and test-only PNG resources
Verification/NativePackageProbe/    Separate synthetic package consumer
AGENTS.md                           Repository working agreement
CHANGELOG.md                        Library changes
LICENSE                             Official GNU GPL version 2 text
docs/EXTRACTION_PLAN.md              Five native stories and their acceptance gates
docs/PROVENANCE.md                   Licensing scope and source/fixture inventory
docs/NATIVE_SOURCE_MANIFEST.json     Native source revision, hashes, and packaging changes
docs/STORY_1_VERIFICATION.md         Foundation checks
docs/STORY_2_VERIFICATION.md         Native package checks
docs/STORY_3_VERIFICATION.md         Independent golden-suite checks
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
