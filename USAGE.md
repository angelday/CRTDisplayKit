# C64DisplayKit Swift API And CLI

The library imports a picture as C64 color indices, renders the indices with VICE's PAL CRT emulation or MAME's CRT-Geom Deluxe, and exports indices or rendered pixels. [`Examples/Swift`](Examples/Swift) holds runnable versions of the code below.

## Install

Requires macOS 15+ and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add `.package(path: "../C64DisplayKit")` with `.product(name: "C64DisplayKit", package: "c64displaykit")`, or link the local library product in Xcode. Keep `C64DisplayKit_C64DisplayKit.bundle` with deployed consumers; it contains the package-owned Metal shaders.

## Import

```swift
import C64DisplayKit

let prepared = try C64ImageImportPreparation.prepare(data: imageData)
let accepted = try prepared.accept()
let image = accepted.indexedImage
```

Preparation validates input and proposes a mapping; `accept()` applies it. `status` is `.alreadyCanonical` or `.needsMapping`; both retain source pixels, PNG metadata, proposal, and binary mask. `canonicalImage` is available for canonical input. [Recognition policy](docs/KNOWN_PALETTES.md) is shared with the browser.

For raw input, use `C64DecodedRGBAImage(width:height:rgba:colorSpace:alphaMode:)` and `prepare(_:metadata:diagnosticColorLimit:limits:)`. Bytes are tightly packed, top-row-first RGBA8, tagged sRGB/DeviceRGB and straight/premultiplied; premultiplied RGB must not exceed alpha. Preparation does not resample or apply additional color conversion.

| Constraint | Behavior |
|---|---|
| Visible colors | At most 16; clear pixels do not count |
| Alpha | 0 or 255; partial alpha and no visible pixels fail |
| Geometry | Positive dimensions, exact byte count, checked overflow |
| Default limits | 16,777,216 pixels; 16,384 per dimension; configurable positive limits |
| Diagnostic color budget | Default 256, minimum 16; errors distinguish exact counts from an exceeded budget |

Failures use structured `C64ImagePreparationError`/`C64ImageImportError` values. Metadata never bypasses pixel validation. The native decoder preserves the compatibility path NSImage → TIFF → Core Image → DeviceRGB, including rounding, profiles, and orientation. `C64NativeImageConversion.rgba(from:)` accepts CGImage/CIImage; `cgImage(from:)` and `ciImage(from:)` create unscaled premultiplied previews. CI extents must be finite integral rectangles. Native image objects stay local; decoded/prepared/accepted data supports checked `Sendable` transfer.

### Mapping Edits And Accepted Outputs

```swift
var mapping = try prepared.makeMappingState()
try mapping.assign(prepared.sourceColors[0], to: 6)
let edited = try prepared.accept(using: mapping)
let preview = try edited.canonicalPreview()
let png = try edited.indexedPNGData()
```

`C64PaletteMappingState` preserves distinct source → index assignments. `assign(_:to:)` swaps occupied targets or exchanges an unused slot; `swap(_:with:)` exchanges sources. `replaceMappings(_:)` validates atomically; `resetToInitialMappings()` restores the proposal. `usedTargetIndices` is sorted; `unusedTargetIndices` retains row order; `targetPaletteIndices`/`targetPalette` expose the sixteen-slot row.

`accept(using:)` and `accept(mappings:)` require a complete valid mapping. Accepted snapshots retain `sourceImage`, `pngMetadata`, `acceptedMappings`, `indexedImage`, and `transparentPixelMask`. Subsequent edits do not alter them. `canonicalPreview()` provides canonical DeviceRGB/premultiplied pixels; `indexedPNGData()` preserves indices and binary transparency. Clear renderer storage uses index 0; PNG export alone may reserve index 16. `usedCanonicalIndices` excludes masked placeholders. Decoded export RGB can reflect native rounding; stored PNG indices/palette/mask remain exact.

### Recognition And Reopening Review

`sourcePaletteRecognition` reports canonical/known/inferred, agreeing `paletteIDs`, and `isRecognized`. It describes the source match independently of later edits or whether a review dialog is needed. `usesProposedMapping` compares accepted assignments with the proposal; `preparedImport` retains the original preparation.

`hasC64Colors` tells whether the source colors are C64 colors at all: canonical, a known palette's, or each within `C64ImageImportAnalyzer.c64ColorTolerance`, a CIEDE2000 distance of 22, of the color the proposal maps it to. Every known C64 palette is within it, and so are black and white or a few grays. Sixteen-color palettes of other machines, such as EGA, PICO-8, and the ZX Spectrum, move some color by more than 31. Preparation proposes a mapping either way. A consumer can instead show a picture whose colors are not C64 colors in its own colors, as a [full-color picture](#full-color-pictures). `C64PaletteMappingProposal` reports the same test, without recognition, as `hasC64Colors` and `largestProposedColorDistance`.

A fresh `makeMappingState()` starts from the proposal. Reopen an edited result with its current assignments:

```swift
var current = try C64PaletteMappingState(
    sourceColors: edited.sourceColors, mappings: edited.acceptedMappings
)
let updated = try edited.preparedImport.accept(using: current)
```

### Decoded Bytes Without Preparation

For decoded bytes without a retained preparation, use `C64ImageImportAnalyzer.analyze(rgba:width:height:)`. It returns `.alreadyCanonical(image)` or `.needsMapping(proposal)`. Use `proposal.acceptedImage()` or `proposal.indexedImage(applying:)`, then `C64IndexedPNGEncoder.encode(_:transparentPixels:palette:)`; retain the proposal's mask for transparent export.

### PNG Metadata And Source Order

`C64PNGMetadata.read(from:)` exposes IHDR dimensions/type/interlace, PLTE entries, raw `transparencyBytes`, `indexedPaletteAlpha`, canonical layout, and partial-alpha declarations. `canonicalPaletteLayout` can be `.sixteenColors` or `.sixteenColorsAndTransparency`; a canonical declaration does not establish valid decoded pixels.

The reader validates bounded chunk structure, ordering, and relevant CRCs, throwing `C64PNGMetadataError`. It does not decode/check IDAT, ignored ancillary contents, or trailing data after IEND. Oriented decoded dimensions can differ from IHDR. PNG interlace is unrelated to laced C64 phases.

`C64SourcePaletteOrdering.orderedColors(_:metadata:)` follows indexed PLTE association within squared RGB distance 48, retains encounter-order ties, and appends unmatched colors. Truecolor or absent metadata retains encounter order. It neither changes RGB nor reduces color count. Swift and browser preparation share the policy; [known-palette recognition](docs/KNOWN_PALETTES.md) additionally rejects ambiguous declaration associations.

### Known Source Palette Recognition

The catalog contains eight verified tables, including Aseprite, the user-reviewed palettes from `56f2.180821.png` and `249805.png`, and the public canonical palette. Canonical/verified identity, ambiguity, decoder association, and the addition workflow are documented once in [Known palettes](docs/KNOWN_PALETTES.md). Recognition does not require a review dialog; explicit accepted mappings remain authoritative.

## Render

```swift
let renderer = C64Renderer.vice(.default)
let size = try renderer.renderedSize(for: .presentation3x, of: image)
let output = try renderer.render(image, output: .presentation3x)
```

`C64Renderer` names the renderer and carries its settings. `.vice(C64VICESettings)` uses the supplied settings, and `.default` uses VICE 3.10 at its factory settings. `.crtGeomDeluxe(C64CRTGeomDeluxeSettings)` draws the canonical C64 palette through MAME 0.289's CRT-Geom Deluxe preset. `curvature` is on by default, as in the preset; off draws the picture flat. Nine of MAME's sliders are settings too, in MAME's units with the preset as defaults: shadow mask strength and brightness boost, spot size minimum and dilation, raster bloom, halation amplitude and blur width, radius of curvature, and the simulated CRT's gamma. `C64CRTGeomDeluxeSettings.Setting` lists them with MAME's names, ranges, and steps, and the renderer clamps each to its range, as MAME's slider menu does. Both renderers accept the same output sizes, report their own display palette, and also draw [full-color pictures](#full-color-pictures). `render` runs VICE on the CPU and CRT-Geom Deluxe on Metal. `C64MetalRenderer` runs both renderers on the GPU. [VICE Renderer](#vice-renderer) covers VICE's outputs and geometry.

A `C64IndexedImage` holds one index in `0...15` per pixel; the count must equal `width * height`. `C64ImageImportAnalyzer.canonicalPalette` and `canonicalColorNames` share this fixed order: black, white, red, cyan, purple, green, blue, yellow, orange, brown, light red, dark gray, gray, light green, light blue, light gray.

| Output | 320x200 input |
|---|---|
| `.presentation2x` / `.presentation3x` | 600x400 / 900x600, VICE's window with true aspect |
| `.presentation(scale:)` | VICE's window at that scale |
| `.squarePixels(scale: 2)` / `.squarePixels(scale: 3)` | 640x400, the double-size frame itself / 960x600 |

`C64RenderedImage.rgba` holds tightly packed, top-row-first RGBA8 pixels. Output is opaque, except that VICE leaves its window's outermost device columns transparent at device scales above 1. Border-inclusive rasters keep their size without adding a border.

### Device Scale

`deviceScale` is the display's device pixels per point, such as `NSWindow.backingScaleFactor` rounded. VICE filters its frame directly into device pixels, so its output grows with the scale: 1200x800 for `.presentation2x` of a 320x200 image at scale 2, matching VICE's Retina window. Frame a view at `renderedSize(for:of:)` in points and give it a drawable of `renderedSize(for:of:deviceScale:)` pixels.

### Pixels

```swift
let pixels = try image.pixels(palette: renderer.displayPalette, transparentPixels: accepted.transparentPixelMask)
```

A sharp view of the same artwork draws each index through the renderer's `displayPalette`. VICE supplies its calibrated VIC-II palette and CRT-Geom Deluxe supplies the canonical palette. `pixels(palette:transparentPixels:)` returns that image at the source size with masked pixels transparent. Enlarge it with nearest-neighbor sampling. The default palette is the canonical one.

### Color

Rendered output and palettes are sRGB-encoded. `C64NativeImageConversion.cgImage(from:)` wraps rendered output in a `CGImage` tagged sRGB without changing its bytes. Show Metal output in a layer whose `colorspace` is sRGB.

## Metal

```swift
let metal = C64MetalRenderer()  // one per app
let session = try metal.makeSession(width: image.width, height: image.height)

// In the view's draw:
let commandBuffer = queue.makeCommandBuffer()!
try session.encodeRender(image, renderer: renderer, output: .presentation2x, deviceScale: scale,
                         into: drawable.texture, commandBuffer: commandBuffer)
commandBuffer.present(drawable)
commandBuffer.commit()
```

`C64MetalRenderer` reproduces VICE's CPU results byte for byte and draws CRT-Geom Deluxe at the requested device scale. Creating one compiles its shaders, so create one for the app, off the main thread if the first frame must not wait, and keep it. When a renderer's device or shaders are unavailable, rendering throws `C64RendererError.backendUnavailable`. The package bundle supplies the shader source. `libraryBundle` can supply a compiled `default.metallib` holding the VICE kernels, compiled with fast math off to keep the output exact. `render(_:renderer:output:deviceScale:)` renders and waits, for one-off use.

A `C64MetalSession` renders any image of its size, with any settings, into a caller's command buffer; an image of another size throws `invalidDimensions`. It keeps its buffers between renders, so keep a session for each image size on screen. The destination must be an `.rgba8Unorm` texture of `renderer.renderedSize(for:of:deviceScale:)`: a drawable of a layer with `framebufferOnly` off, since the render copies into it, or a private texture from `makeTexture(renderer:output:width:height:deviceScale:)` for your own shaders to read. Anything else throws `invalidDestination(expected:)` with the size it needs.

Encoding copies the image's indices or the picture's pixels into buffers no command buffer in flight still reads, and the settings' tables into the command stream, so the next frame can be encoded while earlier ones draw, with a different image or settings, without waiting. Use a session from one thread at a time, encode its renders on one command queue, and commit every command buffer you encode into: one that is never committed keeps the buffers it was given.

A view showing rendered output sets the pixel format to `.rgba8Unorm`, turns `framebufferOnly` off, tags its layer sRGB, sizes its drawable itself, and draws again when its content or its window's backing scale changes. [`metal-viewer`](Examples/Swift/Sources/metal-viewer/C64DisplayView.swift) does this in an `MTKView` for SwiftUI.

### Full-Color Pictures

```swift
let picture = try C64FullColorImage(data: pngData)
let renderer = C64Renderer.vice(.default)
let size = try renderer.renderedSize(for: .squarePixels(scale: 3), width: picture.width, height: picture.height)
let output = try metal.render(picture, renderer: renderer, output: .squarePixels(scale: 3))
let cpuOutput = try renderer.render(picture, output: .squarePixels(scale: 3))
try session.encodeRender(picture, renderer: renderer, output: .squarePixels(scale: 3), deviceScale: scale,
                         into: drawable.texture, commandBuffer: commandBuffer)
```

Both renderers also draw a picture in its own colors, such as one that C64 import refuses for having more than sixteen colors or partial transparency. `C64FullColorImage` holds sRGB RGBA8 bytes with premultiplied alpha, so its color channels are the picture over black. `init(data:)` decodes any format ImageIO reads and `init(cgImage:)` draws an image, both converting its colors to sRGB within `C64ImagePreparationLimits`. `C64NativeImageConversion.cgImage(from:)` returns the picture as a sharp sRGB image with its alpha. The renderers ignore alpha and their output is opaque, except for VICE's transparent outermost columns at device scales above 1. Sizes follow `renderer.renderedSize(for:width:height:deviceScale:)`: `.squarePixels(scale:)` keeps the picture's proportions, and the presentation outputs apply the C64's PAL aspect. A session encodes pictures of its size into the same destinations as indexed images.

VICE takes each pixel into its PAL filter where an index's measured color would enter, and the pixel goes through the same blur, delay line, tone curve, and scanlines. It reads a pixel as a color of the canonical palette's space, VICE's CRT-off colors at its factory settings. At those settings a canonical color comes out close to its index's CRT-off color, and the settings move a picture's colors as they move the C64's. The VIC-II model has no effect, since its measured colors are the sixteen indices'. Odd lines get the same color as even lines. Black renders exactly as index 0. `C64Renderer.render(_:output:deviceScale:)` and `C64VICERenderer` draw VICE on the CPU, which for a photo is much slower than Metal. CRT-Geom Deluxe requires Metal.

## Export

```swift
let indexedPNG = try accepted.indexedPNGData()
let calibratedPNG = try accepted.indexedPNGData(palette: renderer.displayPalette)
```

Indexed PNGs keep the indices and the binary transparency mask. The palette defaults to the frozen canonical colors, which import recognizes exactly; pass a renderer's `displayPalette` to write the colors a Pixels view shows instead, with every other chunk unchanged. The canonical colors are VICE 3.10's CRT-off 8565 colors at its factory settings; Pepto's former canonical palette remains recognized as `pepto-default` with its original indices. `C64IndexedPNGEncoder.encode(_:transparentPixels:palette:)` does the same for an image without an accepted import. For rendered pixels, write `C64NativeImageConversion.cgImage(from:)` with ImageIO, as [`render-png`](Examples/Swift/Sources/render-png/main.swift) does.

## Laced Phases

```swift
let a = try C64ImageImportPreparation.prepare(data: phaseAData)
let b = try C64ImageImportPreparation.prepare(data: phaseBData)
let measured = C64RelatedPhasePreparation.evenColumnPhaseIndex(a.sourceImage, b.sourceImage)
let pair = try C64RelatedPhasePreparation.prepare(
    phaseA: a, phaseB: b, evenColumnPhase: measured == 0 ? .phaseA : .phaseB
)
let acceptedPair = try pair.accept()
let intentPNG = try acceptedPair.intent.indexedPNGData()
let phasePNG = try acceptedPair.phaseA.indexedPNGData()
```

Inputs require matching dimensions and color/alpha tags. Phase B owns even columns by default; inconclusive alignment returns `nil`. `evenColumnPairingBias(_:)`/`evenColumnPhaseIndex(_:_:)` use adjacent RGBA equality and a 0.02 threshold. `reconstructIntent(evenColumns:oddColumns:limits:)` copies complete pixels, including odd-width tails, without PNG conversion. Copying can retain partial alpha; normal preparation still rejects it.

General `prepare` permits different phase palettes within sixteen combined visible colors. `prepareMatchingPalettes(phaseA:phaseB:evenColumnPhase:limits:)` requires exactly equal visible decoded RGB sets; missing colors or a one-level change throws `.mismatchedPalettes`. Counts, order, and clear pixels do not affect equality.

The prepared pair retains inputs, `intent`, even-column role, and RGB-sorted `phaseOnlyColors`. `accept(using:)` locks reviewed intent assignments; phase-only colors are recognized or jointly matched into distinct remaining slots. Both phases share the result. Strict preparation seeds it from the full common palette. Structured errors cover geometry/tags and too many combined colors.

Accepted `intent`/`phaseA`/`phaseB` expose previews, indexed PNGs, and renderer input, with shared assignments and individual masks. `sharedMappings` and `phaseOnlyMappings` remain available. To play a pair natively, encode each phase's image on the same `C64MetalSession` and alternate them on your own clock; the web component alternates every 20 ms, as a PAL C64 refreshes at 50 Hz. Show `intent` through `pixels(palette:transparentPixels:)` for the reconstructed still. Native consumers own ordering, composition, and playback clocks. [Architecture](docs/ARCHITECTURE.md#related-phases) defines the shared policy; the browser controller owns its playback lifecycle.

## Settings And Configuration

`C64VICESettings` holds brightness, contrast, saturation, tint, gamma, blur, scanline shade, odd-line phase, and odd-line offset as integers on VICE's resource scales, the U-only delay line, and the VIC-II model. `.default` is VICE's factory settings, with 125% color and contrast, and x64sc's default model, the 8565. `C64VICESettings.Setting` lists each integer setting's range and VICE's display format. The odd-line phase is accepted but, as in VICE, has no effect. `C64VICEModel` offers x64sc's PAL models: `.mos6569R1` (the first revision, with five luminance levels), `.mos6569`, and `.mos8565`.

`displayPalette()` gives the sixteen colors VICE draws with its CRT filter off, and writes into its screenshots, for the settings' model, brightness, contrast, saturation, tint, and gamma. It suits a sharp view of the same artwork beside the CRT output; the other settings apply only to the CRT filter.

`C64VICEConfiguration` is the versioned JSON configuration, schema version 1, also read by the CLI, in snake_case: the nine integer settings, `delay_line` (`full` or `u-only`), and `vicii_model` (`6569r1`, `6569`, or `8565`). Decode it with `JSONDecoder` and call `settings()` to validate the version, ranges, and values; unknown keys fail with `C64VICEConfigurationError`. Encode `C64VICEConfiguration(settings:)` with `JSONEncoder`; `defaultJSON()` supplies the defaults. Serialization alone does not validate external settings, and output geometry is separate.

```json
{"version":1,"brightness":1000,"contrast":1250,"saturation":1250,"tint":1000,"gamma":1000,"blur":500,"scanline_shade":750,"odd_line_phase":1250,"odd_line_offset":750,"delay_line":"full","vicii_model":"8565"}
```

## VICE Renderer

The VICE renderer reproduces VICE 3.10's VIC-II PAL CRT emulation: x64sc with the CRT filter at double size, and the window presentation of VICE's GTK3 frontend. `C64VICERenderer` adds the frame itself and its raster geometry to what `C64Renderer.vice(_:)` offers. `renderFrame(_:settings:)` and `render(_:settings:output:deviceScale:)` also take a `C64FullColorImage`, with the same sizes and raster lines as an indexed image of its size.

```swift
let renderer = C64VICERenderer()
let output = try renderer.render(image, settings: .default, output: .presentation3x)
let frame = try renderer.renderFrame(image, settings: C64VICESettings(contrast: 1000, saturation: 1000))
```

`renderFrame` returns VICE's double-size CRT output, `2 * width` by `2 * height`, which matches VICE's output byte for byte. VICE renders its CRT only at double size; `render(_:settings:output:)` presents that frame as VICE's window shows it, one pixel per point:

| Output | Standard 320x200 input | VICE equivalent |
|---|---|---|
| `.squarePixels(scale: 2)` | 640x400 | The double-size frame itself |
| `.presentation2x` | 600x400 | The window VICE opens with at double size, true aspect |
| `.presentation3x` | 900x600 | The same frame in a window enlarged to 3x, scaled up with VICE's bicubic filter |
| `.presentation(scale:)` | `ceil(width * scale * 0.93650794)` by `height * scale` | A window enlarged to that scale |
| `.squarePixels(scale:)` | `width * scale` by `height * scale` | A window of that size with the aspect off |

`C64Renderer.vice(_:)` and `C64VICERenderer.renderedSize(for:width:height:)` give these sizes. The 3x output is softer than a renderer that draws its scanlines at 3x, as VICE is. The presentation matched VICE's window on an Apple GPU within 1 per channel.

On a display with more than one device pixel per point, VICE filters its frame directly into the device pixels, so its window on a Retina display is not the one-pixel-per-point window enlarged. Pass the display's scale, such as `NSWindow.backingScaleFactor`, as `deviceScale` to `render(_:settings:output:deviceScale:)` and `renderedSize(for:width:height:deviceScale:)`: the output has the window's size in points times `deviceScale` on each side, 1200x800 for `.presentation2x` of a 320x200 image at scale 2, and matches VICE's Retina window. Show it with one output pixel per device pixel, for example as a drawable of that size in a view of the window's size in points. Square pixels at 2x are then presented with the aspect off rather than returned as the frame itself. The default, 1, keeps the outputs above.

VICE rounds its true-aspect window width up to whole points, so the image can be up to a point narrower than the window. At device scales above one, the outermost device columns can fall outside the image, as at `.presentation2x` for 320x200 and 384x272 images; VICE's window shows its gray background there. Renderer outputs leave those pixels transparent, so show them over your own background; every other pixel is opaque, and outputs at one pixel per point have no transparent pixels.

Images render as they are: no border is added, removed, or cropped. A 320x200 picture renders without a border, and a screenshot with its border keeps it. Multicolor artwork comes as 320x200 with paired pixels. Odd and even raster lines render differently, so `C64VICERenderer.firstRasterLine(width:height:)` derives the first row's raster line from the size:

| Image | First row on raster line | Equals VICE's output for |
|---|---|---|
| 384x272 | 16 | A screenshot in normal border mode |
| 408x293 | 8 | A screenshot in full border mode |
| Any other size | 51, the display window's first line | A 320x200 image in border mode none |

An image larger than the 408x293 full-border screen (`fitsVICEScreen(width:height:)` is false), such as a multi-screen picture, renders whole. VICE shows such an image one screen at a time; any screen-sized part of the whole render matches VICE's output for that part except at its edges, at the whole render's vertical alignment.

For a live view, render the frame once and present it with `C64VICEPresentation.present(_:in:aspectMode:background:)`, which draws the whole view as VICE's window does for a `C64VICEView` of whole points with a device scale. `C64VICEPresentationGeometry` gives the image rectangle and each device pixel's texel coordinate, and `C64VICEPresentation.windowSize(textureWidth:textureHeight:scale:aspectMode:)` gives VICE's window size at a scale. The background is `windowBackground` (gray 128) in a window and `fullScreenBackground` (black) in full screen; nil leaves it transparent, as the renderers' outputs do. [The proof-of-concept app](VICECRT/README.md) uses this API.

### VICE On Metal

On the GPU, VICE produces the CPU renderer's outputs, sizes, and errors byte for byte: the CRT filter is integer arithmetic and table lookups, and the presentation applies the same bicubic taps in the same order without fused multiply-adds. A session keeps each output size and device scale's bicubic taps and the tables of the settings it rendered last; tables reach the GPU as bytes copied when a render is encoded. Metal renders VICE's window at the output's size and device scale; for other view sizes, `C64VICEPresentation` presents on the CPU.

## Command-Line Tool

```sh
swift build --scratch-path /tmp/c64displaykit-build -c release --product c64displaykit
cli_bin="$(swift build --scratch-path /tmp/c64displaykit-build -c release --show-bin-path)/c64displaykit"
"$cli_bin" input.png /tmp/indexed.png
"$cli_bin" --render 3x input.png /tmp/display.png
"$cli_bin" --render 3x --renderer crt-geom-deluxe input.png /tmp/crt-geom-deluxe.png
"$cli_bin" --render 3x --no-curvature input.png /tmp/crt-geom-deluxe-flat.png
"$cli_bin" --render 3x photo.png /tmp/photo-crt.png
"$cli_bin" --render 2x --square-pixels --vicii-model 6569r1 input.png /tmp/frame.png
"$cli_bin" config > /tmp/vice.json
"$cli_bin" --render 2x --config /tmp/vice.json input.png /tmp/configured.png
"$cli_bin" --palette /tmp/palette.png --config /tmp/vice.json
"$cli_bin" --version
```

Default operation exports indexed PNG with the frozen VICE 3.10 factory palette, including binary transparency. Renders of C64 pictures require opaque input. Omitted paths write `<input>-c64-indexed.png` or `<input>-<renderer>-2x.png`/`-3x.png` in the working directory, where the renderer is `vice` or `crt-geom-deluxe`; a flat CRT-Geom Deluxe render adds `-flat` before the scale.

`--render 2x` and `3x` write a C64 picture through VICE by default: [the VICE renderer's](#vice-renderer) presentations, or square pixels with `--square-pixels`. Pass a VICE configuration with `--config` when rendering through VICE or exporting a palette. `config` prints the defaults. `--vicii-model 6569r1|6569|8565` overrides the configuration's model. `--palette` writes the display palette for the same configuration and model, 16x20 pixels per color, which at VICE's defaults is the canonical palette.

`--renderer crt-geom-deluxe` draws the same picture through CRT-Geom Deluxe in the same output sizes, and `--no-curvature` draws it flat. A renderer's own options also choose it: `--config` and `--vicii-model` select VICE, and `--no-curvature` selects CRT-Geom Deluxe. Combining options of both renderers is an error. CRT-Geom Deluxe requires Metal.

A picture that C64 import refuses for having more than sixteen colors or partial transparency is full-color input, and so for `--render` is one whose colors are not C64 colors (`hasC64Colors`); indexed export still maps such a picture. The tool draws the PNG's own sRGB colors, composited over black, through VICE by default or CRT-Geom Deluxe on request, at the selected scale with square pixels, and writes an opaque sRGB PNG. VICE reads the colors as colors of the canonical palette's space (see [Full-Color Pictures](#full-color-pictures)), so `--config` applies and `--vicii-model` has no effect. The CRT-Geom Deluxe preset includes halation, raster bloom, and horizontal low-pass filtering on sources wider than 960 pixels. The phosphors are modeled at steady state for the supplied image. [MAME Deluxe preset](https://github.com/mamedev/mame/blob/mame0289/bgfx/chains/crt-geom-deluxe.json)

`--version` prints the package version, the same value as `C64DisplayKitVersion.current` in the library and the browser component's `version`; see [Versioning](README.md#versioning). `--preview input.png` opens the unchanged source in a native window and requires manual testing.
