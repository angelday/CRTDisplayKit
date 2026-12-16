# Testing

Run from the repository root with build products/reports outside the checkout. Native GPU checks require macOS and Metal; browser tooling requires Node.js 22+; the C++ checks require CMake and a Vulkan driver. Missing Metal, required browser engines, or a Vulkan device fails verification. Builds and automated checks do not replace manual interaction testing.

## Native Suite And CLI

```sh
swift build --scratch-path /tmp/crtdisplaykit-build -c release
swift test --scratch-path /tmp/crtdisplaykit-build -c release
cli_bin="$(swift build --scratch-path /tmp/crtdisplaykit-build -c release --show-bin-path)/crtdisplaykit"
python3 Verification/CLI/verify_cli.py "$cli_bin" --output-directory /tmp/crtdisplaykit-cli-check
```

XCTest covers the shared package version, configuration, import, PNGs, phases, and native rendering. `PictureInputTests` checks the pixel aspect presets and limits, presentation sizes for each aspect, that a square picture presents as its square pixels, that VICE's CPU, Metal, and session outputs are equal at each aspect, and the C64-art rule: canonical art is C64 art, seventeen colors and the full EGA palette are RGB at the given aspect, partial alpha is not C64 art, and an empty picture fails. `PublicRenderingAPITests` checks VICE's CPU and Metal bytes, RGB pictures through both renderers on the CPU, in Metal, and in sessions, each picture's default renderer, CRT-Geom Deluxe's indexed and RGB inputs with curvature on and off, RGB decoding to premultiplied sRGB and its `CRTImageError`s, shared geometry, device-scaled textures, sessions with frames in flight across both renderers, destination and image-size errors, Pixels images, sRGB `CGImage` wrapping, and indexed PNGs written with display palettes. `CRTGeomDeluxeSettingsTests` pins the twelve sliders to MAME's preset, names, ranges, and steps, checks that each one changes the picture on the CPU and in Metal (except the radius of a flat tube), and that out-of-range and not-a-number values render as clamped on both. It checks the color sliders' arithmetic against MAME's in the display palette (brightness and contrast truncated to a byte, saturation 0 as luma, the defaults as the canonical palette), and that C64 art and an RGB picture with the color sliders moved render exactly as their adjusted colors do with the sliders at their defaults, on the CPU and in Metal. `C64ColorMatchTests` checks that every known palette is within the C64-color tolerance, that black and white and four grays are C64 colors, and that EGA, PICO-8, and ZX Spectrum palettes are not. `VICEFullColorTests` checks that RGB pixels enter as colors of the canonical palette's space, that black renders as index 0, that the model does not apply and saturation 0 is gray, and that Metal frames and presentations match the CPU across a settings sweep, raster-line layouts, and one-pixel-wide pictures. CLI verification checks VICE configurations and models, indexed and rendered outputs, palettes, PAM outputs against the PNGs' pixels, transparency and color-count rejection, renderer selection, pixel aspects, and invalid arguments, including the retired `--preview` option. Use the XCTest result if the auxiliary Swift Testing runner reports zero tests. `--reference-executable` optionally compares another binary.

| Comparison | Required result |
|---|---|
| VICE Metal frames and presentations → CPU | Exact RGBA |
| VICE RGB Metal frames and presentations → CPU, at every tested pixel aspect | Exact RGBA |
| VICE RGB black → index 0 | Exact RGBA |
| RGB pixel → VICE's factory CRT-off conversion of its signal | Within 1 per channel of the pixel |
| Square RGB presentation → square-pixel output | Exact RGBA |
| CRT-Geom Deluxe indexed render → canonical RGB render, on the CPU and in Metal | Exact RGBA |
| CRT-Geom Deluxe RGB session → Metal RGB render | Exact RGBA |
| Metal textures/sessions → Metal bytes | Exact RGBA |
| Session frames in flight across images, renderers, and settings → synchronous renders | Exact RGBA |

The CRT-Geom Deluxe CLI checks execute the CPU renderer. With `--renderer crt-geom-deluxe` a C64 picture keeps VICE's sizes at both scales and with square pixels, drawn flat by default; `--no-curvature` draws the same flat picture, `--curvature` curves it, and either alone selects CRT-Geom Deluxe. MAME's brightness, contrast, and saturation options change the colors, leave them as they are at 1, select CRT-Geom Deluxe on their own, and reject values outside MAME's ranges. A stripe test checks halation beyond the source edge. Sixteen EGA colors render as RGB through CRT-Geom Deluxe while still exporting as indexed C64 pixels, and four grays render as C64 art through VICE, or in their own colors through CRT-Geom Deluxe with `--full-color`, which also lets C64 art take `--pixel-aspect` and needs `--render`. RGB input with more than sixteen colors or partial transparency renders through CRT-Geom Deluxe by default and through VICE on request, ignoring the VIC-II model. Those checks verify the output dimensions, opacity, sRGB tagging, VICE's darker between-line rows, rounded corners, flat geometry, and the phase of the alternating aperture mask. `--pixel-aspect` checks cover the sizes for `snes`, `neo-geo`, `c64`, 0.5, and `square` at 2x and 3x through both renderers, `--square-pixels` overriding the aspect, and rejection of invalid values and of the option for C64 art. Options of both renderers together are rejected.

Preserve fixture bytes, thresholds, and frozen answers. Canonical-palette tests compare the frozen VICE RGBs with the 8565 factory calculation and JavaScript constants, and pin Pepto's palette, which import reads from the catalog. Historical import assertions translate canonical preview/target RGBs and identity metadata to the new palette while retaining their original source, mapping, index, mask, and error expectations. PNG hash assertions first check the new PLTE, then restore only its historical RGBs and CRC for comparison with the frozen hash.

## Independent Native Consumers

Run `swift run --package-path <package> --scratch-path <isolated-directory> -c release <executable>`:

| Package | Executable | Coverage |
|---|---|---|
| `Verification/NativePackageProbe` | `native-package-probe` | Public `CRTRenderer` and `CRTMetalRenderer` rendering, device scale, a session with frames in flight, Pixels, palette PNGs, and sRGB images |
| `Verification/PreparedImportProbe` | `prepared-import-probe` | Decode/preparation/metadata/alpha/task transfer |
| `Verification/AcceptedImportProbe` | `accepted-import-probe` | Edits, atomic failures, accepted output/export |
| `Verification/RelatedPhaseProbe` | `related-phase-probe` | Intent, shared mappings, roles, export/task transfer |

Probes use the public product and synthetic data without launching apps.

## Swift Examples

```sh
swift build --package-path Examples/Swift --scratch-path /tmp/crtdisplaykit-examples-build
"$(swift build --package-path Examples/Swift --scratch-path /tmp/crtdisplaykit-examples-build --show-bin-path)/render-png" Examples/hawkeye.png /tmp/crtdisplaykit-render-png.png
```

The build compiles both examples against the public product. `render-png` writes the same pixels as `"$cli_bin" --render 3x` for the same input, tagged sRGB. Building `metal-viewer` does not test it; running it is a manual check.

## Import Baselines And Cross-Language Parity

```sh
node Verification/ImageImportBaseline/check-fixtures.mjs
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/crtdisplaykit-image-import-baseline image-import-baseline verify Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1 Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
swift run --package-path Verification/BrowserImportParity/Native --scratch-path /tmp/crtdisplaykit-browser-import-oracle -c release native-import-parity Verification/BrowserImportParity/Fixtures/v1/input.json /tmp/crtdisplaykit-native-import-current.json
node Verification/BrowserImportParity/check.mjs /tmp/crtdisplaykit-browser-import-current.json
```

[The frozen baseline](IMPORT_BASELINE.md) characterizes supplied helper behavior. The separate 365-case parity corpus covers current public APIs, including native-decoded pixels, edits/errors, phase policy, and solver ties. The native command writes candidate observations; the Node checker compares browser results with the pinned native corpus. Investigate differences in cases, indices, masks, ordering, or errors; browser PNG decoding is checked separately.

## Browser Data Tests And Setup

```sh
npm ci --prefix JavaScript
npm run build --prefix JavaScript
npm test --prefix JavaScript
npm ci --prefix Verification/Browser/Runner --ignore-scripts
export PLAYWRIGHT_BROWSERS_PATH=/tmp/crtdisplaykit-playwright-browsers
node Verification/Browser/Runner/node_modules/playwright/cli.js install chromium webkit
```

Keep that browser-storage environment for all runners below. Playwright and esbuild are pinned development tools; runtime code has no npm dependencies. The Node suite builds the component, checks that former package subpaths are unavailable, and checks that both bundle formats carry the package version in their banner and on the registered element. Checks use full headless Chromium and Playwright WebKit at device pixel ratios 1 and 2. WebKit automation does not establish shipping Safari behavior.

## Browser Integration Runners

Run `node Verification/Browser/Runner/<runner> /tmp/<report-directory>` with the configured browser-storage environment. Component and palette runners compare source with the installed single-module package; the example runner compares the local build with the installed bundle and verifies that the page loads no source modules. All runners clean up their servers and browsers. Lower-layer runners exercise internal implementation code in the checkout; those modules are no longer public package entries.

| Runner | Coverage |
|---|---|
| `verify-import-core.mjs` | Internal native/browser data parity, ownership, mappings, errors |
| `verify-png.mjs` | Preflight/actual decoding, alpha, export, cancellation cleanup |
| `verify-controller.mjs` | Settings/replacement, cached frames and phases/timing, Pixels palette controls against VICE's CRT-off palette, shared aspect correction, nearest-neighbor previews, scaling/defaults, rendered/indexed export geometry, VICE window sizes over the canvas limits rejected with the previous frame kept, tick failures, disposal; pictures in their own colors drawn by CRT-Geom Deluxe by default and by VICE on request, readback equal to the CPU's frame and the canvas within the tolerance with WebGL or exact on the CPU, at a pixel aspect preset and square pixels and at device scale 2, redraws only for the drawing renderer's settings, Pixels mode through CRT-Geom Deluxe's color sliders, C64 art through either renderer at the PAL pixel aspect, PNG bytes prepared as C64 art or in their own colors, no source palette or indexed export for a picture in its own colors, and the renderer and pixel aspect errors; it logs both renderers' WebGL checks |
| `verify-component.mjs` | Registration/SSR, inspector opt-in and focus, settings isolation across multiple images, Original and CRT views, desktop filename controls and compact layout, still/phase URLs, alignment, attributes/events, `2x`/`3x` scaling, shared aspect correction, mode-switch geometry, and default reset in both modes, PNG geometry, HTTP/CORS, accessibility, connection/adoption, Colodore's attributes ignored and `renderer="colodore"`, Colodore settings, and `signal-rgb` rejected; seventeen colors drawn in their own colors; the inspector's CRT-Geom Deluxe sliders, hidden palette, pixel-aspect title, and renderer-specific reset for a picture in its own colors; CRT-Geom Deluxe's attributes and properties, their ranges, `pixel-aspect` presets and numbers, Pixels mode, VICE on request, and C64 art through CRT-Geom Deluxe, each readback equal to the CPU's and each canvas within the tolerance or exact; Strikeforce frames at 384x272 and 320x200 against the hashes in `renderer-vectors.json`, at DPR 2 a canvas of device pixels that equals the pinned device-scale outputs at the frame's CSS size while readback keeps one pixel per CSS pixel, a simulated device pixel ratio change, settings attributes in dialog units, the Pixels palette and geometry, a default display palette equal to the canonical palette, the source palette's colors and unused indices for canonical, off-canonical, and laced sources, and laced phases and intent; the WebGL check's output against the CPU's, which fails the run on any difference although the component would fall back to the CPU, `state.display.accelerated` for Display and Pixels, `frameSize` against readback, and six settings variants, most at their range ends, on both chips at `2x` and `3x` with and without aspect correction, each canvas equal to the CPU's device pixels |
| `verify-example.mjs` | Palette comparison rows, the fourth example after the other C64 ones, with input/default VICE CRT rendering and static palette swatches at 2x, inline RGB inputs, exact 2x/3x still and phase/intent outputs, with VICE's canvases in device pixels at DPR 2, three aligned sliders/glyphs/reset; three Neo Geo and three SNES screenshots at 2x through CRT-Geom Deluxe with their pixel aspect presets, each readback equal to the CPU's and each canvas within the tolerance or exact; CRT-Geom Deluxe's Color, Contrast, and Brightness sliders with their glyphs and reset, each slider changing the frame; checkout/installed parity, code aligned with each output image's top on the right on desktop and stacked on mobile |
| `verify-known-palettes.mjs` | Confirmed PNG indices, round trips, internal VICE/component frames |

Palette data tests independently check upstream hashes/index order. Swift exhausts all nonempty subsets; Node checks full palettes, singletons, every pair, missing-color subsets, and reversed order. Monochrome subsets containing collided identities must reject recognition. PNG runners retain decoder differences; raw core parity uses identical bytes. Odd/one-column/one-row geometry is a project extension. The component CORS test permits only its scoped expected WebKit diagnostic; other page errors fail.

## CRT-Geom Deluxe In The Browser

`CRTGeomDeluxeVectorTests` in the native suite states the tolerance every other CRT-Geom Deluxe renderer must meet against the CPU's: every channel within 1 when the shader's nine CRT sliders are at the preset, curved or flat, with any colors; otherwise at most 0.1% of pixels more than 1 apart in some channel and a mean difference of at most 0.03 per channel. It holds Metal to it for C64 art, the 320x200 Strikeforce screen, a 40x25 gradient at the SNES pixel aspect, and a 960x6 strip, each with the preset, the flat tube, the color sliders, every slider moved, and each range's ends, at 2x, 3x, square 2x, and 2x on two device pixels per point. It also checks that `Resources/CRTGeomDeluxe/renderer-vectors.json`, twelve CPU outputs for the JavaScript renderer, and `Resources/VICE/rgb-renderer-vectors.json`, VICE's outputs for a picture in its own colors, still equal the Swift renderers' outputs. Set `CRTDISPLAYKIT_WRITE_VECTORS` to the repository's path to write both files again, only for an intentional, reviewed change to the Swift renderers.

The Node suite's `crt-geom-deluxe.test.js` holds the JavaScript renderer to the vectors within the tolerance and reports how many match byte for byte, and checks the display palette, the settings' ranges and validation, and the tolerance's arithmetic. `vice.test.js` holds the JavaScript VICE renderer to the RGB vectors exactly. `picture.test.js` repeats `C64ColorMatchTests` for the browser's C64-art rule. The controller and component runners check WebGL's output against the CPU's in Chromium and WebKit at both device pixel ratios; they fail when the CRT-Geom Deluxe check exceeds the tolerance, although the component would fall back to the CPU.

## VICE Renderer

The VICE renderer's tests run in the native suite above, in `Tests/CRTDisplayKitTests/VICE`, with VICE's reference frames and the large test images in `Tests/CRTDisplayKitTests/Resources/VICE`. The proof-of-concept app builds separately:

```sh
swift test --scratch-path /tmp/crtdisplaykit-build -c release --filter VICE
xcodebuild -project VICECRT/App/VICECRTPoC.xcodeproj -scheme VICECRTPoC -configuration Release -derivedDataPath /tmp/crtdisplaykit-vicecrt-build/xcode build
"$cli_bin" --render 3x Examples/129117.png /tmp/crtdisplaykit-vice-3x.png
```

`renderer-vectors.json` pins nine presented outputs, across both window sizes and aspect modes, three models, both delay lines, and two image sizes, five more at device scales 2 and 3, and five CRT-off palettes, all produced by the Swift renderer. XCTest renders them again from the file, and the Node suite's `vice.test.js` checks the JavaScript renderer against the same file, against VICE's eighteen conformance hashes, and for the dialog-unit settings' conversion to resource integers, so the two renderers cannot drift apart unnoticed. Regenerate the file only for an intentional, reviewed change to the Swift renderer.

XCTest checks eighteen conformance vectors of VICE's double-size output for the 6569 and the 8565, and three 6569R1 vectors whose output matched VICE's window byte for byte. The Strikeforce vectors must match VICE's hashes exactly. The random vectors must match their reference frames everywhere except the columns at the row ends, where the reference frames read index 0 instead of the adjacent rows as VICE's draw buffer does, and their whole output must match recorded hashes. A mismatch reports the differing pixels against the matching frame in `Resources/VICE/Reference`, and a separate test confirms that those frames decode to their hashes. Large-image tests render the three multi-screen test images whole against recorded hashes and check that screen-sized parts of a whole render match the same parts rendered alone, away from their edges, with either delay line. Palette tests compare `displayPalette()` with VICE's own palette functions, compiled unchanged, for each model's defaults, for other settings, and as a hash over a grid of 11,250 settings. Renderer tests cover the output sizes and their mapping to VICE's window, device-scale outputs as VICE's window filtered into device pixels rather than enlarged, invalid-scale errors, the settings' model, and the VICE JSON configuration's round trip and validation. Other tests cover rendering images as they are, the draw buffer's row ends and the index 0 lines around the frame, odd-line phase independence for both models, the 8565 as the default model, derived values, VICE's display format, the first raster line each image size implies, VICE's window geometry and window sizes at 2x and 3x in each aspect mode, the whole texture's overscan in each device pixel's texel coordinate, and uniform images in both aspect modes. Metal tests compare the VICE Metal renderer with the CPU renderer byte for byte: every conformance vector against its hash, each model with every setting at its limits and either delay line on five frame sizes, a multi-screen test image, six outputs at four image sizes, and four outputs at device scales 2 and 3. They also compare textures, sessions, and caller-owned command buffers with the Metal bytes at device scales 1 and 2, take a session through settings, output-size, device-scale, and image changes, and cover the scale, missing-device, texture-size, and index errors. The xcodebuild command only compiles the app.

## C++ And Vulkan

```sh
sh Cpp/Scripts/check.sh /tmp/crtdisplaykit-cpp-build
Cpp/Scripts/remote-check.sh <ssh host>
```

On Windows, `powershell -ExecutionPolicy Bypass -File Cpp\Scripts\check.ps1` runs the same checks with MSVC. `check.sh` runs on Linux; `remote-check.sh` copies the C++ code, its vectors, pictures, and scripts, and the example pictures from a Mac to a Windows machine and runs both there, in WSL and on Windows. [The C++ README](../Cpp/README.md) covers their requirements and environment variables.

`VICEStageVectorTests` in the native suite pins `Resources/VICE/stage-vectors.json`, the VICE renderer's intermediate values: each VIC-II model's line colors, the pictures the cases render, including `renderer-vectors.json`'s Strikeforce screens as the Swift import receives them, so that the C++ renderer tests do not depend on the import, each case's tables and full-color parameters, each presentation's bicubic taps, SHA-256 hashes of the CPU renderer's frames and presentations, and the frames of the eighteen conformance vectors. Its six cases are a 40x25 picture of C64 indices at the 8565's defaults and on the 6569R1 at stress settings with the U-only delay line, a one-column picture, the 384x272 Strikeforce screen, which starts on an even raster line, on the 6569 at the first proof-of-concept settings, and a 40x25 picture in its own colors with square pixels at the defaults and at the SNES pixel aspect at stress settings with the U-only delay line, with seventeen outputs in all at 2x and 3x, square 3x, and device scale 2. XCTest computes the file's contents again and compares; set `CRTDISPLAYKIT_WRITE_VECTORS` to the repository's path to write it again, only for an intentional, reviewed change to the Swift renderer.

`C64ImportVectorTests` pins `Resources/C64Import/import-vectors.json` the same way, with the same variable, for an intentional, reviewed change to the Swift import. It prepares and analyzes the nineteen raw RGBA cases of `ImageImportBaseline/v1`, whose inputs it reuses and whose frozen answers it does not, and reads, decodes, and prepares the forty-four PNGs of that fixture, `PaletteMappings`, and `Examples`, recording each file's metadata, the native decoder's pixels as a hash, and for small files the pixels themselves, and whether it is C64 art. It prepares 279 one-row swatches: each known palette whole, reversed, shuffled, in subsets, drifted, and under its own indexed palette, canonical colors under shuffled and partial palettes, tied and repeated palette entries, other machines' palettes, and random colors, and proposes indices for forty random sets among restricted targets. It edits 30 mapping states through twelve random assignments, swaps, replacements, and resets each, with eight invalid states, and prepares, edits, and accepts 30 related-phase pairs, the five of the fixture and random ones, through both preparations. Every prepared import records its colors, proposal, recognition, C64-color decision, largest CIEDE2000 distance, target palette, and acceptance, with hashes of the index plane and preview and the indexed PNG's chunks and inflated scanlines.

The C++ renderer test needs no GPU. It requires the C++ VICE renderer to reproduce the stage vectors exactly, from the color model through the tables and taps to every frame and presentation, the eighteen conformance frames, the fourteen outputs and five palettes of `renderer-vectors.json`, and the seven outputs of `rgb-renderer-vectors.json`. It holds the C++ CRT-Geom Deluxe renderer to `Resources/CRTGeomDeluxe/renderer-vectors.json` within the CRT-Geom Deluxe tolerance and reports how many outputs match byte for byte: all twelve with Apple's libm and with MSVC's, and ten with glibc 2.39, whose `float` functions round two outputs differently by at most 1. It also checks that both renderers' default palettes are the canonical palette and that the C++ PNG decoder reads the fixtures' bytes as the Swift tests do. Reordering one sum of the bicubic weights fails the taps and 28 VICE outputs, and Swift's `Float.pi` replaced by the nearest `float` changes two CRT-Geom Deluxe outputs.

The Vulkan renderer test is the renderer test built to render every frame and output through `CRTVulkanRenderer`: VICE's must be exact and CRT-Geom Deluxe's within the CRT-Geom Deluxe tolerance, and it reports how many of the latter match byte for byte: five of the twelve on an Apple M1 through MoltenVK, four through Mesa 26.3's KosmicKrisp and lavapipe, and three on an NVIDIA RTX 2060 SUPER and on Mesa 25.2's lavapipe, with no channel of the others more than 1 off. It also records a VICE render into its own command buffer with a background color and requires the CPU's output with that color where the CPU leaves pixels transparent. It fails without a Vulkan device.

The C++ stage test runs every stage-vector case through the Vulkan stages and requires each frame and presentation to hash exactly as the file says; it fails without a Vulkan device. With `CRTDISPLAYKIT_VULKAN_VALIDATION=1` and the Khronos validation layer installed, any validation error fails it too. Without `precise` in the shaders, MoltenVK on an Apple GPU fuses the presentation's products and two of the seventeen outputs differ, so the vectors catch contraction; Mesa's lavapipe does not fuse. When `glslangValidator` is installed, `check.sh` also checks that the committed SPIR-V header is what the shaders compile to.

The C++ import test needs no GPU. It requires every value of `import-vectors.json` exactly, except CIEDE2000 distances, which must agree within 1e-9 relative, since each platform rounds its own sines, cosines, powers, and exponentials, and it reports the largest difference. A PNG is prepared from its bytes when C++ decodes the same pixels as the Swift package's native decoder. C++ decodes stored values, and the native decoder moves an indexed PNG's palette colors a little and applies gamma, color profiles, and orientation, so for an indexed PNG without color-management chunks the test requires the import's colors to be the palette entries the native decoder's colors associate with and everything else but the distances to match, and for any file whose pixels differ it prepares the native decoder's pixels when the vectors carry them. Any other difference fails. It also requires the confirmed mappings of `PaletteMappings/cases.json` for every pixel of the twelve real pictures, the known palettes they name, and exports that declare the canonical palette, and the assignment solver's choice among equal costs.

The `cli` test runs `Verification/CLI/verify_cli.py`, the Swift tool's checks, against the C++ tool; CMake skips it when it cannot find Python 3. On a Mac, building the C++ code with CMake and passing the Swift tool as `--reference-executable` also requires every render, export, and palette to decode to the same pixels as the Swift tool's, and every PAM to be the Swift tool's byte for byte. Refused imports are worded differently and indexed PNGs are compressed differently, as [the C++ README](../Cpp/README.md#command-line-tool) says, so their messages and file sizes are not compared.

The job runner test runs on Windows only. It checks that `crtdisplaykit-jobs.exe` is a GUI program, so that it opens no console. In a folder whose name holds letters outside the ANSI code page, `%PATH%`, `&`, and parentheses, it runs a 2x render, an indexed export, a palette, a missing input, and an invalid scale through the runner, and checks each status, message, reported path, and PNG. A job without `end` must be answered with status 64. A start job starts a second runner on a folder whose name has spaces and ends in a backslash, which must reach it as one argument, so the second runner answers a job there; a start job for a missing program must be answered with status 1 naming it, and a start line after the first line with status 64. Finally it submits 24 jobs and starts 8 runners at once: every job must be answered once, and nothing may be left in the folder.

| Comparison | Required result |
|---|---|
| C++ VICE color model, tables, taps, frames, presentations, and palettes → Swift | Exact |
| C++ CRT-Geom Deluxe CPU → Swift CPU vectors | The CRT-Geom Deluxe tolerance |
| VICE Vulkan frames and presentations, from the Swift tables and taps → CPU | Exact RGBA |
| `CRTVulkanRenderer` VICE frames and outputs → Swift vectors | Exact |
| `CRTVulkanRenderer` CRT-Geom Deluxe outputs → Swift CPU vectors | The CRT-Geom Deluxe tolerance |
| C++ C64 import → `import-vectors.json` and `PaletteMappings/cases.json` | Exact; CIEDE2000 distances within 1e-9 relative |
| C++ CLI → `verify_cli.py` | Every case passes |
| C++ CLI → Swift CLI, with `--reference-executable` on a Mac | Same decoded pixels in every case |
| Windows job runner → the console tool's statuses, messages, and files, and started programs' arguments | Exact, each job answered once |
| Committed SPIR-V header → shaders compiled with the glslang version it records | Identical file |

The checks build `crtdisplaykit-viewer` but do not run it. The user verifies it at a desktop: opening a picture and dropping one on the window, each key, including G on both renderers, the window's size at display scales of 100%, 150%, and 200%, moving the window between displays with different scales, and the picture's sharpness at one output pixel per device pixel.

## CRT View

```sh
CRTView/Scripts/vendor-component.sh
Scripts/crt-display-component.sh check CRTView/WebExtension/crt-display.js
CRTView/Safari/Scripts/compile-check.sh
```

The vendor script rebuilds the extension's component; the check prints a warning for each way the copy is behind the checkout, and always one while the JavaScript has uncommitted changes. The compile check only compiles the app and the extension, Release by default or the configuration given as its argument, into `/tmp/crtview-agent-build`. Xcode registers what it builds with LaunchServices, so the check prefixes both bundle identifiers with `compilecheck.`, signs nothing, and unregisters and deletes the built products when the build ends, so Safari never takes a test build for the installed extension. It prints the build's errors, warnings, and result, including the Check Component warnings. There are no automated checks of the extension's scripts against the live sites, and none in Chromium, which has no build yet.

## Reference And Manual Checks

The user compares the VICE CRT app's exact frame and VICE view with VICE side by side, with the same VIC-II model and display settings in both, and VICE in the border mode that matches the image, and checks its launch, open panel, sliders, presets, display controls, resizing, full screen, display color, VICE view's 2x, 3x, and Fill sizes, the Samples menu, and scrolling the VICE view and the exact frame over the multi-screen samples.

The user runs `metal-viewer`, with and without a picture argument, and checks Display and Pixels, the VIC-II model, the settings sliders and reset, and moving its window between displays of different scales.

The user installs CRT View, turns it on in Safari, and checks C64GFX stills and laced pairs, CSDb releases, MobyGames screenshot pages and galleries, and Lemon64 galleries and popups, the CRT effect switch, the toolbar popup's status and filtering switch, the setup window, and the **Inspect** link with and without an app registered for `crtview-inspect`, including the app name it shows.

The user verifies the example's RGB inputs, laced playback alongside static reconstructed intent, the screenshots' CRT-Geom Deluxe look, live VICE and CRT-Geom Deluxe controls/reset, input/output order, code placement beside images, mode switching with aspect correction enabled/disabled, and narrow-screen layout in shipping Safari. Automated browser checks do not establish physical PAL refresh.
