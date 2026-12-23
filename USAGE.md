# CRTDisplayKit Swift API And CLI

The library takes a picture as C64 art, in C64 color indices, or as RGB pixels with a pixel aspect, renders it with VICE's PAL CRT emulation or MAME's CRT-Geom Deluxe, and exports indices or rendered pixels. [`Examples/Swift`](Examples/Swift) holds runnable versions of the code below.

## Install

Requires macOS 15+ and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add the package at a version, and its product to your target; in Xcode, **File → Add Package Dependencies** takes the same URL:

```swift
.package(url: "https://github.com/angelday/CRTDisplayKit.git", .upToNextMinor(from: "0.4.0"))
```

```swift
.product(name: "CRTDisplayKit", package: "CRTDisplayKit")
```

To work on an app and the engine together, use a checkout instead: `.package(name: "CRTDisplayKit", path: "../CRTDisplayKit")`. Naming the package keeps the dependency's identity independent of the checkout's folder name. Keep `CRTDisplayKit_CRTDisplayKit.bundle` with deployed consumers; it contains the package-owned Metal shaders.

## Pictures

```swift
let art = try CRTPicture(data: c64Data, kind: .c64)
let screenshot = try CRTPicture(data: pngData, kind: .rgb, pixelAspect: .amigaPAL)
```

A `CRTPicture` is what the renderers draw: `.c64(C64IndexedImage)`, C64 art as color indices, or `.rgb(CRTRGBImage)`, pixels in their own colors. `init(data:kind:pixelAspect:limits:)` decodes any format ImageIO reads, and `kind` says which it becomes:

| Kind | What the picture becomes |
|---|---|
| `.c64` | C64 art, whatever its colors, imported with the proposed mapping as [C64 import](#c64-import) describes. One the import can't map, with more than sixteen visible colors or partial transparency, throws a `C64ImagePreparationError`. |
| `.rgb` | A picture in its own colors, even C64 art's, with the given pixel aspect. |
| `.automatic`, the default | C64 art when it has at most sixteen visible colors, no partial transparency, and C64 colors (`hasC64Colors`, see [Recognition](#recognition-and-reopening-review)), and RGB otherwise. |

When a picture could be either, let its colors decide and ask what it became:

```swift
let picture = try CRTPicture(data: pngData)
switch picture {
case .c64(let image): print("C64 art, \(image.width)x\(image.height)")
case .rgb(let image): print("RGB at pixel aspect \(image.pixelAspect.value)")
}
let renderer = picture.defaultRenderer
```

Build either case yourself from pixels you already have or from a reviewed import. A picture without any visible pixel fails with `C64ImagePreparationError.noVisiblePixels`, and RGB decoding fails with `CRTImageError`.

`defaultRenderer` is VICE at its factory settings for C64 art and CRT-Geom Deluxe at its defaults, the preset's settings drawn flat, for RGB. Either renderer draws either kind of picture.

`CRTPixelAspect` is a picture's pixel width over its height, from 0.25 to 4; `CRTPixelAspect(_:)` returns nil outside that range. C64 art always uses `.c64PAL`, VICE's 0.93650794. RGB pictures default to `.square`, and the presets give the shape of other machines' pixels in their usual modes, from the machine's pixel clock and BT.601's square-pixel rates of 7.375 MHz for PAL and 6 3/22 MHz for NTSC:

| Preset | CLI and web name | Machine and mode | Aspect |
|---|---|---|---|
| `.square` | `square` | Square pixels, the default | 1 |
| `.c64PAL` | `c64` | Commodore 64 on PAL, which C64 art always uses | 0.93650794, VICE's |
| `.amigaPAL` | `amiga-pal` | Amiga low resolution, 320 pixels wide, on PAL | 7.375 / 7.09379, about 1.0396 |
| `.amigaNTSC` | `amiga-ntsc` | Amiga low resolution, 320 pixels wide, on NTSC | 6/7, against the 7.15909 MHz pixel clock |
| `.snes` | `snes` | Super NES, 256 pixels wide, and the Mega Drive's 256-pixel mode | 8/7, against the 5.36932 MHz pixel clock |
| `.megaDrive` | `mega-drive` | Mega Drive, 320 pixels wide | 32/35, against the 6.71165 MHz pixel clock |
| `.neoGeo` | `neo-geo` | Neo Geo, 320 pixels wide | 45/44, against the 6 MHz pixel clock |
| `.vga` | `vga` | VGA's 320x200 mode | 5/6, 320x200 on a 4:3 screen |

`CRTPixelAspect.presets` lists them with their CLI names, which the JavaScript engine's `pixelAspect` also takes. A mode with twice as many pixels per line, such as Amiga high resolution, has half the low-resolution aspect; pass it as a number, as in `CRTPixelAspect(CRTPixelAspect.amigaPAL.value / 2)`. `CRTImageLimits` bounds decoding: 16,777,216 pixels and 16,384 per dimension by default.

## C64 Import

```swift
import CRTDisplayKit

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

Failures use structured `C64ImagePreparationError`/`C64ImageImportError` values. Metadata never bypasses pixel validation. The native decoder preserves the compatibility path NSImage → TIFF → Core Image → DeviceRGB, including rounding, profiles, and orientation. `C64NativeImageConversion.rgba(from:)` accepts CGImage/CIImage; `cgImage(from:)` and `ciImage(from:)` create unscaled premultiplied previews of decoded images. CI extents must be finite integral rectangles. Native image objects stay local; decoded/prepared/accepted data supports checked `Sendable` transfer.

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

`hasC64Colors` tells whether the source colors are C64 colors at all: canonical, a known palette's, or each within `C64ImageImportAnalyzer.c64ColorTolerance`, a CIEDE2000 distance of 22, of the color the proposal maps it to. Every known C64 palette is within it, and so are black and white or a few grays. Sixteen-color palettes of other machines, such as EGA, PICO-8, and the ZX Spectrum, move some color by more than 31. Preparation proposes a mapping either way. A consumer can instead show a picture whose colors are not C64 colors in its own colors, as an [RGB picture](#rgb-pictures); `CRTPicture(data:)` does so unless its `kind` is `.c64`. `C64PaletteMappingProposal` reports the same test, without recognition, as `hasC64Colors` and `largestProposedColorDistance`.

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

The catalog contains nine verified tables, including Aseprite, the user-reviewed palettes from `56f2.180821.png` and `249805.png`, and the public canonical palette. Canonical/verified identity, ambiguity, decoder association, and the addition workflow are documented once in [Known palettes](docs/KNOWN_PALETTES.md). Recognition does not require a review dialog; explicit accepted mappings remain authoritative.

## Render

```swift
let picture = CRTPicture.c64(accepted.indexedImage)
let renderer = CRTRenderer.vice()
let size = try renderer.renderedSize(for: .presentation3x, of: picture)
let output = try renderer.render(picture, output: .presentation3x)
```

`CRTRenderer` names the renderer and carries its settings. `.vice(VICESettings)` uses the supplied settings; `.vice()` is VICE 3.10 at its factory settings. `.crtGeomDeluxe(CRTGeomDeluxeSettings)` draws through MAME 0.289's CRT-Geom Deluxe preset, C64 art in the canonical C64 palette. `curvature` is off by default, which draws the picture flat; on draws it on the preset's curved tube with rounded corners. It is the one setting whose default departs from the preset, deliberately, and the command-line tool and the JavaScript engine share that default. Nine of MAME's sliders are settings too, in MAME's units with the preset as defaults: shadow mask strength and brightness boost, spot size minimum and dilation, raster bloom, halation amplitude and blur width, radius of curvature, and the simulated CRT's gamma. Three color sliders adjust the picture before the CRT: MAME's screen `brightness` and `contrast`, which MAME applies to every screen before its shader, and `saturation` from MAME's HLSL color pass. Each defaults to 1, which leaves the colors as they are. `CRTGeomDeluxeSettings.Setting` lists all twelve with MAME's names, ranges, and steps, and the renderer clamps each to its range, as MAME's slider menu does. Both renderers accept the same output sizes, report their own display palette, and draw both C64 art and [RGB pictures](#rgb-pictures). `render` runs either renderer on the CPU, and `CRTMetalRenderer` runs both on the GPU. [VICE Renderer](#vice-renderer) covers VICE's outputs and geometry.

A `C64IndexedImage` holds one index in `0...15` per pixel; the count must equal `width * height`. `C64ImageImportAnalyzer.canonicalPalette` and `canonicalColorNames` share this fixed order: black, white, red, cyan, purple, green, blue, yellow, orange, brown, light red, dark gray, gray, light green, light blue, light gray.

| Output | 320x200 C64 art |
|---|---|
| `.presentation2x` / `.presentation3x` | 600x400 / 900x600, VICE's window with true aspect |
| `.presentation(scale:)` | VICE's window at that scale |
| `.squarePixels(scale: 2)` / `.squarePixels(scale: 3)` | 640x400, the double-size frame itself / 960x600 |

The presentations apply the picture's pixel aspect: `ceil(width * scale * aspect)` by `height * scale`, so 320x200 at `.snes` presents as 732x400 at 2x. A square picture's presentation equals its square-pixel output. `renderedSize(for:of:deviceScale:)` gives the size for a picture, and `renderedSize(for:width:height:pixelAspect:deviceScale:)` for a size and aspect alone.

`CRTRenderedImage.rgba` holds tightly packed, top-row-first RGBA8 pixels. Output is opaque, except that VICE leaves its window's outermost device columns transparent at device scales above 1. Border-inclusive rasters keep their size without adding a border.

### Device Scale

`deviceScale` is the display's device pixels per point, such as `NSWindow.backingScaleFactor` rounded. VICE filters its frame directly into device pixels, so its output grows with the scale: 1200x800 for `.presentation2x` of a 320x200 image at scale 2, matching VICE's Retina window. Frame a view at `renderedSize(for:of:)` in points and give it a drawable of `renderedSize(for:of:deviceScale:)` pixels.

### Pixels

```swift
let pixels = try accepted.indexedImage.pixels(palette: renderer.displayPalette, transparentPixels: accepted.transparentPixelMask)
```

A sharp view of the same artwork draws each index through the renderer's `displayPalette`. VICE supplies its calibrated VIC-II palette and CRT-Geom Deluxe supplies the canonical palette through its color sliders. `pixels(palette:transparentPixels:)` returns that image at the source size with masked pixels transparent. Enlarge it with nearest-neighbor sampling. The default palette is the canonical one.

### Color

Rendered output and palettes are sRGB-encoded. `CRTRenderedImage.cgImage()` wraps rendered output in a `CGImage` tagged sRGB without changing its bytes. Show Metal output in a layer whose `colorspace` is sRGB.

## Metal

```swift
let metal = CRTMetalRenderer()  // one per app
let session = try metal.makeSession(width: picture.width, height: picture.height)

// In the view's draw:
let commandBuffer = queue.makeCommandBuffer()!
try session.encodeRender(picture, renderer: renderer, output: .presentation2x, deviceScale: scale,
                         into: drawable.texture, commandBuffer: commandBuffer)
commandBuffer.present(drawable)
commandBuffer.commit()
```

`CRTMetalRenderer` reproduces VICE's CPU results byte for byte, and CRT-Geom Deluxe's closely but not exactly: the GPU's approximate math and texture filtering can round a channel the other way, and the shader's own steps can fall on either side of a pixel. It draws both at the requested device scale. Creating one compiles its shaders, so create one for the app, off the main thread if the first frame must not wait, and keep it. When a renderer's device or shaders are unavailable, rendering throws `CRTRendererError.backendUnavailable`. The package bundle supplies the shader source. `libraryBundle` can supply a compiled `default.metallib` holding the VICE kernels, compiled with fast math off to keep the output exact. `render(_:renderer:output:deviceScale:)` renders and waits, for one-off use.

A `CRTMetalSession` renders any picture of its size, C64 art or RGB, with any renderer and settings, into a caller's command buffer; a picture of another size throws `invalidDimensions`. It keeps its buffers between renders, so keep a session for each picture size on screen. The destination must be an `.rgba8Unorm` texture of `renderer.renderedSize(for:of:deviceScale:)`: a drawable of a layer with `framebufferOnly` off, since the render copies into it, or a private texture from `CRTMetalRenderer.makeTexture(for:renderer:output:deviceScale:)` for your own shaders to read. Anything else throws `invalidDestination(expected:)` with the size it needs.

Encoding copies the picture's indices or pixels into buffers no command buffer in flight still reads, and the settings' tables into the command stream, so the next frame can be encoded while earlier ones draw, with a different image or settings, without waiting. Use a session from one thread at a time, encode its renders on one command queue, and commit every command buffer you encode into: one that is never committed keeps the buffers it was given.

A view showing rendered output sets the pixel format to `.rgba8Unorm`, turns `framebufferOnly` off, tags its layer sRGB, sizes its drawable itself, and draws again when its content or its window's backing scale changes. [`metal-viewer`](Examples/Swift/Sources/metal-viewer/CRTDisplayView.swift) does this in an `MTKView` for SwiftUI.

### RGB Pictures

```swift
let image = try CRTRGBImage(data: pngData, pixelAspect: .megaDrive)
let picture = CRTPicture.rgb(image)
let renderer = CRTRenderer.crtGeomDeluxe()
let size = try renderer.renderedSize(for: .presentation3x, of: picture)
let output = try metal.render(picture, renderer: renderer, output: .presentation3x)
try session.encodeRender(picture, renderer: .vice(), output: .presentation3x, deviceScale: scale,
                         into: drawable.texture, commandBuffer: commandBuffer)
```

Both renderers draw a picture in its own colors, such as a screenshot of another machine, or C64 art that C64 import refuses for having more than sixteen colors or partial transparency. `CRTRGBImage` holds sRGB RGBA8 bytes with premultiplied alpha, so its color channels are the picture over black, and its `pixelAspect`. `init(data:pixelAspect:limits:)` decodes any format ImageIO reads and `init(cgImage:pixelAspect:limits:)` draws an image, both converting its colors to sRGB within `CRTImageLimits`, and `init(width:height:rgba:pixelAspect:)` takes bytes as they are; they throw `CRTImageError`. `cgImage()` returns the picture as a sharp sRGB image with its alpha. The renderers ignore alpha and their output is opaque, except for VICE's transparent outermost columns at device scales above 1. `.squarePixels(scale:)` keeps the picture's stored proportions, and the presentation outputs apply its pixel aspect. A session encodes RGB pictures of its size into the same destinations as C64 art.

VICE takes each pixel into its PAL filter where an index's measured color would enter, and the pixel goes through the same blur, delay line, tone curve, and scanlines. It reads a pixel as a color of the canonical palette's space, VICE's CRT-off colors at its factory settings. At those settings a canonical color comes out close to its index's CRT-off color, and the settings move a picture's colors as they move the C64's. The VIC-II model has no effect, since its measured colors are the sixteen indices'. Odd lines get the same color as even lines. Black renders exactly as index 0. `CRTRenderer.render(_:output:deviceScale:)` and `VICERenderer` draw VICE on the CPU, which for a large picture is much slower than Metal. So is CRT-Geom Deluxe on the CPU.

## Export

```swift
let indexedPNG = try accepted.indexedPNGData()
let calibratedPNG = try accepted.indexedPNGData(palette: renderer.displayPalette)
```

Indexed PNGs keep the indices and the binary transparency mask. The palette defaults to the frozen canonical colors, which import recognizes exactly; pass a renderer's `displayPalette` to write the colors a Pixels view shows instead, with every other chunk unchanged. The canonical colors are VICE 3.10's CRT-off 8565 colors at its factory settings; Pepto's former canonical palette remains recognized as `pepto-default` with its original indices. `C64IndexedPNGEncoder.encode(_:transparentPixels:palette:)` does the same for an image without an accepted import. For rendered pixels, write `CRTRenderedImage.cgImage()` with ImageIO, as [`render-png`](Examples/Swift/Sources/render-png/main.swift) does.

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

Accepted `intent`/`phaseA`/`phaseB` expose previews, indexed PNGs, and renderer input, with shared assignments and individual masks. `sharedMappings` and `phaseOnlyMappings` remain available. To play a pair natively, encode each phase's image, as `.c64`, on the same `CRTMetalSession` and alternate them on your own clock; the JavaScript display controller alternates every 20 ms by default, as a PAL C64 refreshes at 50 Hz. Show `intent` through `pixels(palette:transparentPixels:)` for the reconstructed still. Native consumers own ordering, composition, and playback clocks. [Architecture](docs/ARCHITECTURE.md#related-phases) defines the shared policy; the browser controller owns its playback lifecycle.

## Settings And Configuration

`VICESettings` holds brightness, contrast, saturation, tint, gamma, blur, scanline shade, odd-line phase, and odd-line offset as integers on VICE's resource scales, the U-only delay line, and the VIC-II model. `.default` is VICE's factory settings, with 125% color and contrast, and x64sc's default model, the 8565. `VICESettings.Setting` lists each integer setting's range and VICE's display format. The odd-line phase is accepted but, as in VICE, has no effect. `VICIIModel` offers x64sc's PAL models: `.mos6569R1` (the first revision, with five luminance levels), `.mos6569`, and `.mos8565`.

`displayPalette()` gives the sixteen colors VICE draws with its CRT filter off, and writes into its screenshots, for the settings' model, brightness, contrast, saturation, tint, and gamma. It suits a sharp view of the same artwork beside the CRT output; the other settings apply only to the CRT filter.

`VICEConfiguration` is the versioned JSON configuration, schema version 1, also read by the CLI, in snake_case: the nine integer settings, `delay_line` (`full` or `u-only`), and `vicii_model` (`6569r1`, `6569`, or `8565`). Decode it with `JSONDecoder` and call `settings()` to validate the version, ranges, and values; unknown keys fail with `VICEConfigurationError`. Encode `VICEConfiguration(settings:)` with `JSONEncoder`; `defaultJSON()` supplies the defaults. Serialization alone does not validate external settings, and output geometry is separate.

```json
{"version":1,"brightness":1000,"contrast":1250,"saturation":1250,"tint":1000,"gamma":1000,"blur":500,"scanline_shade":750,"odd_line_phase":1250,"odd_line_offset":750,"delay_line":"full","vicii_model":"8565"}
```

## VICE Renderer

The VICE renderer reproduces VICE 3.10's VIC-II PAL CRT emulation: x64sc with the CRT filter at double size, and the window presentation of VICE's GTK3 frontend. `VICERenderer` adds the frame itself and its raster geometry to what `CRTRenderer.vice(_:)` offers. `renderFrame(_:settings:)` and `render(_:settings:output:deviceScale:)` take a `CRTPicture`; an RGB picture has the same frame size and raster lines as C64 art of its size, and presents at its own pixel aspect.

```swift
let renderer = VICERenderer()
let output = try renderer.render(picture, settings: .default, output: .presentation3x)
let frame = try renderer.renderFrame(picture, settings: VICESettings(contrast: 1000, saturation: 1000))
```

`renderFrame` returns VICE's double-size CRT output, `2 * width` by `2 * height`, which matches VICE's output byte for byte. VICE renders its CRT only at double size; `render(_:settings:output:)` presents that frame as VICE's window shows it, one pixel per point:

| Output | Standard 320x200 input | VICE equivalent |
|---|---|---|
| `.squarePixels(scale: 2)` | 640x400 | The double-size frame itself |
| `.presentation2x` | 600x400 | The window VICE opens with at double size, true aspect |
| `.presentation3x` | 900x600 | The same frame in a window enlarged to 3x, scaled up with VICE's bicubic filter |
| `.presentation(scale:)` | `ceil(width * scale * 0.93650794)` by `height * scale`, or the RGB picture's aspect in place of 0.93650794 | A window enlarged to that scale |
| `.squarePixels(scale:)` | `width * scale` by `height * scale` | A window of that size with the aspect off |

`CRTRenderer.vice(_:)` and `VICERenderer.renderedSize(for:width:height:pixelAspect:deviceScale:)` give these sizes. An RGB picture with square pixels presents with the aspect off, so its 2x presentation is the frame itself. The 3x output is softer than a renderer that draws its scanlines at 3x, as VICE is. The presentation matched VICE's window on an Apple GPU within 1 per channel.

On a display with more than one device pixel per point, VICE filters its frame directly into the device pixels, so its window on a Retina display is not the one-pixel-per-point window enlarged. Pass the display's scale, such as `NSWindow.backingScaleFactor`, as `deviceScale` to `render(_:settings:output:deviceScale:)` and `renderedSize(for:width:height:pixelAspect:deviceScale:)`: the output has the window's size in points times `deviceScale` on each side, 1200x800 for `.presentation2x` of a 320x200 image at scale 2, and matches VICE's Retina window. Show it with one output pixel per device pixel, for example as a drawable of that size in a view of the window's size in points. Square pixels at 2x are then presented with the aspect off rather than returned as the frame itself. The default, 1, keeps the outputs above.

VICE rounds its true-aspect window width up to whole points, so the image can be up to a point narrower than the window. At device scales above one, the outermost device columns can fall outside the image, as at `.presentation2x` for 320x200 and 384x272 images; VICE's window shows its gray background there. Renderer outputs leave those pixels transparent, so show them over your own background; every other pixel is opaque, and outputs at one pixel per point have no transparent pixels.

Images render as they are: no border is added, removed, or cropped. A 320x200 picture renders without a border, and a screenshot with its border keeps it. Multicolor artwork comes as 320x200 with paired pixels. Odd and even raster lines render differently, so `VICERenderer.firstRasterLine(width:height:)` derives the first row's raster line from the size:

| Image | First row on raster line | Equals VICE's output for |
|---|---|---|
| 384x272 | 16 | A screenshot in normal border mode |
| 408x293 | 8 | A screenshot in full border mode |
| Any other size | 51, the display window's first line | A 320x200 image in border mode none |

An image larger than the 408x293 full-border screen (`fitsVICEScreen(width:height:)` is false), such as a multi-screen picture, renders whole. VICE shows such an image one screen at a time; any screen-sized part of the whole render matches VICE's output for that part except at its edges, at the whole render's vertical alignment.

For a live view, render the frame once and present it with `VICEPresentation.present(_:in:aspectMode:pixelAspect:background:)`, which draws the whole view as VICE's window does for a `VICEView` of whole points with a device scale. `VICEPresentationGeometry` gives the image rectangle and each device pixel's texel coordinate, and `VICEPresentation.windowSize(textureWidth:textureHeight:scale:aspectMode:pixelAspect:)` gives VICE's window size at a scale. `pixelAspect` defaults to the C64's. The background is `windowBackground` (gray 128) in a window and `fullScreenBackground` (black) in full screen; nil leaves it transparent, as the renderers' outputs do.

### VICE On Metal

On the GPU, VICE produces the CPU renderer's outputs, sizes, and errors byte for byte: the CRT filter is integer arithmetic and table lookups, and the presentation applies the same bicubic taps in the same order without fused multiply-adds. A session keeps each output size and device scale's bicubic taps and the tables of the settings it rendered last; tables reach the GPU as bytes copied when a render is encoded. Metal renders VICE's window at the output's size and device scale; for other view sizes, `VICEPresentation` presents on the CPU.

## Command-Line Tool

```sh
swift build --scratch-path /tmp/crtdisplaykit-build -c release --product crtdisplaykit
cli_bin="$(swift build --scratch-path /tmp/crtdisplaykit-build -c release --show-bin-path)/crtdisplaykit"
"$cli_bin" input.png /tmp/indexed.png
"$cli_bin" --render 3x --renderer vice --kind c64 art.png /tmp/art-vice.png
"$cli_bin" --render 3x --renderer crt-geom-deluxe --kind rgb --pixel-aspect snes screenshot.png /tmp/screenshot-crt.png
"$cli_bin" --render 3x input.png /tmp/display.png
"$cli_bin" --render 3x --renderer crt-geom-deluxe input.png /tmp/crt-geom-deluxe.png
"$cli_bin" --render 3x --curvature input.png /tmp/crt-geom-deluxe-curved.png
"$cli_bin" --render 3x --crt-geom-deluxe-brightness 1.1 --crt-geom-deluxe-saturation 1.3 input.png /tmp/crt-geom-deluxe-colors.png
"$cli_bin" --render 3x --renderer vice --pixel-aspect 1.2 screenshot.png /tmp/screenshot-vice.png
"$cli_bin" --render 2x --square-pixels --vicii-model 6569r1 input.png /tmp/frame.png
"$cli_bin" config > /tmp/vice.json
"$cli_bin" --render 2x --config /tmp/vice.json input.png /tmp/configured.png
"$cli_bin" --palette /tmp/palette.png --config /tmp/vice.json
"$cli_bin" --version
```

Default operation exports indexed PNG of C64 art with the frozen VICE 3.10 factory palette, including binary transparency. Renders of C64 art require opaque input. Omitted paths write `<input>-c64-indexed.png` or `<input>-<renderer>-2x.png`/`-3x.png` in the working directory, where the renderer is `vice` or `crt-geom-deluxe`; a curved CRT-Geom Deluxe render adds `-curved` before the scale.

An output path ending in `.pam` writes a [Netpbm PAM](https://netpbm.sourceforge.net/doc/pam.html) instead of a PNG, for a program that reads the pixels without a PNG decoder: a text header with `WIDTH`, `HEIGHT`, `DEPTH`, `MAXVAL 255`, and `TUPLTYPE`, then 8-bit samples, top row first, uncompressed. Renders and palettes are `RGB_ALPHA`, the PNG's RGBA. Indexed export is `GRAYSCALE`, one sample per pixel: its canonical index, or 16 for a transparent pixel, the indices the indexed PNG holds. Omitted paths are always PNGs.

`--render 2x` and `3x` write C64 art through VICE by default: [the VICE renderer's](#vice-renderer) presentations, or square pixels with `--square-pixels`. Pass a VICE configuration with `--config` when rendering through VICE or exporting a palette. `config` prints the defaults. `--vicii-model 6569r1|6569|8565` overrides the configuration's model. `--palette` writes the display palette for the same configuration and model, 16x20 pixels per color, which at VICE's defaults is the canonical palette.

`--renderer crt-geom-deluxe` draws C64 art through CRT-Geom Deluxe in the same output sizes, flat unless `--curvature` curves the tube; `--no-curvature` asks for the flat default explicitly. `--crt-geom-deluxe-brightness`, `--crt-geom-deluxe-contrast`, and `--crt-geom-deluxe-saturation` set MAME's Screen Brightness, Screen Contrast, and Color Saturation, in MAME's units and ranges (0.1 to 2, 0.1 to 2, and 0 to 4), where 1 leaves the colors as they are; `<crt-monitor>` takes attributes of the same names. A renderer's own options also choose it: `--config` and `--vicii-model` select VICE, and `--curvature`, `--no-curvature`, and the three color options select CRT-Geom Deluxe. Combining options of both renderers is an error. The tool renders both on the CPU.

`--kind` says what a rendered picture is, as [`CRTPicture`'s `kind`](#pictures) does. `--kind c64` maps any picture of at most sixteen colors to C64 indices, whatever its colors, and fails for one the import can't map. `--kind rgb` renders any picture in its own colors, for art that only happens to use few colors close to the C64's, such as a grayscale or arcade picture, and `--full-color` is the same. Without either, the picture's colors decide, and anything that is not C64 art is an RGB picture: more than sixteen colors, partial transparency, or colors that are not C64 colors (`hasC64Colors`). Indexed export still maps a picture whose colors are not C64 colors. `--render` draws the PNG's own sRGB colors, composited over black, through CRT-Geom Deluxe by default or VICE with `--renderer vice`, and writes an opaque sRGB PNG. `--pixel-aspect` gives its pixel aspect as a preset name from [the table](#pictures) or a number from 0.25 to 4; the default is square, and C64 art rejects the option, since it always uses the C64's PAL aspect. The presentations apply the aspect, and `--square-pixels` ignores it. VICE reads the colors as colors of the canonical palette's space (see [RGB Pictures](#rgb-pictures)), so `--config` applies and `--vicii-model` has no effect. The CRT-Geom Deluxe preset includes halation, raster bloom, and horizontal low-pass filtering on sources wider than 960 pixels. The phosphors are modeled at steady state for the supplied image. [MAME Deluxe preset](https://github.com/mamedev/mame/blob/mame0289/bgfx/chains/crt-geom-deluxe.json)

`--version` prints the package version, the same value as `CRTDisplayKitVersion.current` in the library and the JavaScript engine's `version`; see [Versioning](README.md#versioning).

The C++ build of the tool for Windows and Linux takes the same arguments; [the C++ README](Cpp/README.md#command-line-tool) lists where its output differs and describes the Windows job runner.
