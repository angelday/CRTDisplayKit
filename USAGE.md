# C64DisplayKit Swift API And CLI

Requires macOS 15+ and a Swift 6.0-compatible toolchain. Add `.package(path: "../C64DisplayKit")` with `.product(name: "C64DisplayKit", package: "c64displaykit")`, or link the local library product in Xcode. Keep `C64DisplayKit_C64DisplayKit.bundle` with deployed consumers; it contains the package-owned Metal shaders.

## Native Prepared Import And Image Adapters

```swift
import C64DisplayKit

let prepared = try C64ImageImportPreparation.prepare(data: imageData)
let accepted = try prepared.accept()
let indexedPNG = try accepted.indexedPNGData()
let rendered = try C64DisplayCPUReferenceRenderer().render(
    accepted.indexedImage, output: .presentation3x
)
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

## Mapping Edits And Accepted Outputs

```swift
var mapping = try prepared.makeMappingState()
try mapping.assign(prepared.sourceColors[0], to: 6)
let edited = try prepared.accept(using: mapping)
let preview = try edited.canonicalPreview()
let png = try edited.indexedPNGData()
```

`C64PaletteMappingState` preserves distinct source → index assignments. `assign(_:to:)` swaps occupied targets or exchanges an unused slot; `swap(_:with:)` exchanges sources. `replaceMappings(_:)` validates atomically; `resetToInitialMappings()` restores the proposal. `usedTargetIndices` is sorted; `unusedTargetIndices` retains row order; `targetPaletteIndices`/`targetPalette` expose the sixteen-slot row.

`accept(using:)` and `accept(mappings:)` require a complete valid mapping. Accepted snapshots retain `sourceImage`, `pngMetadata`, `acceptedMappings`, `indexedImage`, and `transparentPixelMask`. Subsequent edits do not alter them. `canonicalPreview()` provides canonical DeviceRGB/premultiplied pixels; `indexedPNGData()` preserves indices and binary transparency. Clear renderer storage uses index 0; PNG export alone may reserve index 16. `usedCanonicalIndices` excludes masked placeholders. Decoded export RGB can reflect native rounding; stored PNG indices/palette/mask remain exact.

The canonical identity and indexed PNG palette is frozen to VICE 3.10's CRT-off 8565 colors at its factory color settings. Brightness, contrast, saturation, tint, and gamma are 1000, 1250, 1250, 1000, and 1000 on VICE's resource scales. These correspond to 100%, 125%, 125%, 0%, and 1.00. VICE's settings default to the same factory values. Indexed export uses the frozen factory palette independently of the selected renderer and calibration. Pepto's former canonical palette remains recognized as `pepto-default` with its original indices.

### Recognition And Reopening Review

`sourcePaletteRecognition` reports canonical/known/inferred, agreeing `paletteIDs`, and `isRecognized`. It describes the source match independently of later edits or whether a review dialog is needed. `usesProposedMapping` compares accepted assignments with the proposal; `preparedImport` retains the original preparation.

A fresh `makeMappingState()` starts from the proposal. Reopen an edited result with its current assignments:

```swift
var current = try C64PaletteMappingState(
    sourceColors: edited.sourceColors, mappings: edited.acceptedMappings
)
let updated = try edited.preparedImport.accept(using: current)
```

## Library Input And Output

```swift
let image = C64IndexedImage(width: 320, height: 200, indices: indices)
let renderer = C64DisplayCPUReferenceRenderer()
let output = try renderer.render(image, settings: .default, output: .presentation3x)
```

Each pixel is an index in `0...15`; the count must equal `width * height`. `C64ImageImportAnalyzer.canonicalPalette` and `canonicalColorNames` share this fixed order: black, white, red, cyan, purple, green, blue, yellow, orange, brown, light red, dark gray, gray, light green, light blue, light gray.

| Output | Standard 320x200 input |
|---|---|
| `.signalRGB` | 320x200, without presentation scanlines |
| `.presentation2x` / `.presentation3x` | 600x399 / 900x598 |
| `.presentation(scale:)` | Integer-scale aspect-correct presentation |
| `.squarePixels(scale: 3)` | 960x600 |

Output contains opaque `rgba` bytes. Border-inclusive rasters keep their size without adding a border. Brightness, contrast, and saturation default to 50, 100, and 50. Scanlines, chroma subsampling, and the 1084S U-only delay line are enabled by default. Hanover bars default to off, and the VIC-II defaults to the normal revision. Gamma and phase remain model internals in the normal display contract.

### Metal And Reusable Sessions

`C64DisplayMetalRenderer` accepts the same images/settings/outputs. `renderTexture` returns a Metal texture; `makeTexture` and `encodeRender(... into:commandBuffer:)` support caller-owned command buffers. `makeSession(for:)` reuses intermediate resources; `session.update(image:)` requires the same image size.

Callers synchronize in-flight GPU work before updating resources. Shader source is compiled when creating the renderer and pipelines are reused. The default initializer uses the package bundle; `libraryBundle` can supply a compiled `default.metallib`. Missing devices, resources, or pipelines report backend errors. See [the public-product probe](Verification/NativePackageProbe) and [Testing](docs/TESTING.md).

## VICE Renderer

`C64VICERenderer` renders the same indices with VICE 3.10's VIC-II PAL CRT emulation: x64sc with the CRT filter at double size, and the window presentation of VICE's GTK3 frontend. It has its own settings on VICE's resource scales. `C64VICEMetalRenderer` renders the same output on the GPU.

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
| `.signalRGB` | Unsupported; throws `C64VICERendererError.unsupportedOutput` | — |

`C64VICERenderer.renderedSize(for:width:height:)` gives these sizes. The 3x output is softer than a renderer that draws its scanlines at 3x, as VICE is. The presentation matched VICE's window on an Apple GPU within 1 per channel.

On a display with more than one device pixel per point, VICE filters its frame directly into the device pixels, so its window on a Retina display is not the one-pixel-per-point window enlarged. Pass the display's scale, such as `NSWindow.backingScaleFactor`, as `deviceScale` to `render(_:settings:output:deviceScale:)` and `renderedSize(for:width:height:deviceScale:)`: the output has the window's size in points times `deviceScale` on each side, 1200x800 for `.presentation2x` of a 320x200 image at scale 2, and matches VICE's Retina window. Show it with one output pixel per device pixel, for example as a drawable of that size in a view of the window's size in points. Square pixels at 2x are then presented with the aspect off rather than returned as the frame itself. The default, 1, keeps the outputs above.

VICE rounds its true-aspect window width up to whole points, so the image can be up to a point narrower than the window. At device scales above one, the outermost device columns can fall outside the image, as at `.presentation2x` for 320x200 and 384x272 images; VICE's window shows its gray background there. Renderer outputs leave those pixels transparent, so show them over your own background; every other pixel is opaque, and outputs at one pixel per point have no transparent pixels.

```swift
let scale = Int(window.backingScaleFactor.rounded())
let retina = try renderer.render(image, output: .presentation2x, deviceScale: scale)
```

Images render as they are: no border is added, removed, or cropped. A 320x200 picture renders without a border, and a screenshot with its border keeps it. Multicolor artwork comes as 320x200 with paired pixels. Odd and even raster lines render differently, so `C64VICERenderer.firstRasterLine(width:height:)` derives the first row's raster line from the size:

| Image | First row on raster line | Equals VICE's output for |
|---|---|---|
| 384x272 | 16 | A screenshot in normal border mode |
| 408x293 | 8 | A screenshot in full border mode |
| Any other size | 51, the display window's first line | A 320x200 image in border mode none |

An image larger than the 408x293 full-border screen (`fitsVICEScreen(width:height:)` is false), such as a multi-screen picture, renders whole. VICE shows such an image one screen at a time; any screen-sized part of the whole render matches VICE's output for that part except at its edges, at the whole render's vertical alignment.

`C64VICESettings` holds brightness, contrast, saturation, tint, gamma, blur, scanline shade, odd-line phase, and odd-line offset as integers on VICE's resource scales, the U-only delay line, and the VIC-II model. `.default` is VICE's factory settings, with 125% color and contrast, and x64sc's default model, the 8565. `C64VICESettings.Setting` lists each integer setting's range and VICE's display format. The odd-line phase is accepted but, as in VICE, has no effect. `C64VICEModel` offers x64sc's PAL models: `.mos6569R1` (the first revision, with five luminance levels), `.mos6569`, and `.mos8565`.

`displayPalette()` gives the sixteen colors VICE draws with its CRT filter off, and writes into its screenshots, for the settings' model, brightness, contrast, saturation, tint, and gamma. It suits a sharp view of the same artwork beside the CRT output; the other settings apply only to the CRT filter.

`C64VICEConfiguration` is a separate versioned JSON configuration in snake_case: the nine integer settings, `delay_line` (`full` or `u-only`), and `vicii_model` (`6569r1`, `6569`, or `8565`). Decode it with `JSONDecoder` and call `settings()` to validate the version, ranges, and values; unknown keys fail with `C64VICEConfigurationError`. `defaultJSON()` supplies the defaults. The shared JSON configuration is unchanged.

For a live view, render the frame once and present it with `C64VICEPresentation.present(_:in:aspectMode:background:)`, which draws the whole view as VICE's window does for a `C64VICEView` of whole points with a device scale. `C64VICEPresentationGeometry` gives the image rectangle and each device pixel's texel coordinate, and `C64VICEPresentation.windowSize(textureWidth:textureHeight:scale:aspectMode:)` gives VICE's window size at a scale. The background is `windowBackground` (gray 128) in a window and `fullScreenBackground` (black) in full screen; nil leaves it transparent, as the renderers' outputs do. [The proof-of-concept app](VICECRT/README.md) uses this API.

### VICE On Metal

`C64VICEMetalRenderer` produces `C64VICERenderer`'s outputs, sizes, and errors on the GPU, byte for byte: the CRT filter is integer arithmetic and table lookups, and the presentation applies the same bicubic taps in the same order without fused multiply-adds. Its API mirrors `C64DisplayMetalRenderer` with `C64VICESettings`: `render`, `renderFrame`, `renderTexture`, `makeTexture`, `encodeRender(... into:commandBuffer:)` for caller-owned command buffers, and `makeSession(for:)`. `render`, `renderTexture`, `makeTexture`, and both `encodeRender` methods take the same `deviceScale` as the CPU renderer. A session keeps its buffers, each output size and device scale's bicubic taps, and the tables of the settings it rendered last. Tables reach the GPU as bytes copied when a render is encoded, so a settings change never alters a render already in flight; `update(image:)` requires the session's image size, and as with Colodore sessions the caller synchronizes it with in-flight work. The shader source compiles with safe math when the renderer is created, unless `libraryBundle` supplies a `default.metallib` holding the VICE kernels. Metal renders VICE's window at the output's size and device scale; for other view sizes, `C64VICEPresentation` presents on the CPU.

## Import And Indexed Export

For decoded bytes without a retained preparation, use `C64ImageImportAnalyzer.analyze(rgba:width:height:)`. It returns `.alreadyCanonical(image)` or `.needsMapping(proposal)`. Use `proposal.acceptedImage()` or `proposal.indexedImage(applying:)`, then `C64IndexedPNGEncoder.encode(_:transparentPixels:)`; retain the proposal's mask for transparent export.

## Bitmap Cell Analysis

`C64BitmapAnalyzer` measures canonical indices before palette calibration or CRT filtering. It reports per-cell canonical `colorIndices` in index order, maximum color usage, counts and total excess above two-color hires and four-color multicolor limits, pixel pairing, and background evidence. Results and cell/region values are `Codable`, `Equatable`, and `Sendable`. It does not classify artwork, choose document layers, infer screen borders, or search for a grid origin.

```swift
let analysis = try C64BitmapAnalyzer.analyze(
    indexedImage, layout: .pairedPixels,
    region: C64BitmapAnalysisRegion(x: 32, y: 36, width: 320, height: 200)
)
let hiresCompatible = analysis.cellsOverHiresLimit == 0
let bestBackground = analysis.backgroundIndex
let validCandidates = analysis.validBackgroundCandidates
let clashes = analysis.multicolorClashes
```

The default region is the full image; an explicit region anchors the cell grid at its source-coordinate origin. `.pairedPixels` uses 8x8 cells and compares horizontal pairs relative to that origin; `.logicalPixels` uses 4x8 cells without imposing pairing. Hires inspection uses 8x8 cells; unequal pairs are measured independently and do not invalidate hires artwork. Region edges and image edges clip cells while retaining grid phase, including for negative origins. Empty, nonintersecting, or overflowing regions throw `C64BitmapAnalysisError.invalidRegion`. Cell rectangles use absolute input-image coordinates, not coordinates relative to the region.

`backgroundIndex` is the best estimate; `backgroundCandidates` contains equally best candidates before tie-breaking. Selection minimizes cells needing more than three colors after removing the candidate, using complete cells when available and clipped cells otherwise. Pixel frequency over the analyzed area, then lowest canonical index, breaks ties. `backgroundIncompatibleCellCount` exposes that minimum cost. `hasValidBackground` means the cost is zero, and `validBackgroundCandidates` is empty otherwise; a nonzero cost still yields a best estimate for clash reporting. Partial edge cells can still clash even when all complete scoring cells admit the selected background. A nonempty candidate array alone does not establish a unique or globally compatible background.

`multicolorClashes` reports cells with more than four colors, four colors missing the selected background, or unequal pairs in paired layout. It uses the same cells as the statistics and includes source rectangles, color counts, and separate `excessiveColors`, `missingBackground`, and `splitPixels` flags. Consumers own classification, layer selection, geometry/alignment policy, UI, and update timing. These are bitmap constraints, not character, sprite, or raster-effect validation.

## Native PNG Metadata And Source Order

`C64PNGMetadata.read(from:)` exposes IHDR dimensions/type/interlace, PLTE entries, raw `transparencyBytes`, `indexedPaletteAlpha`, canonical layout, and partial-alpha declarations. `canonicalPaletteLayout` can be `.sixteenColors` or `.sixteenColorsAndTransparency`; a canonical declaration does not establish valid decoded pixels.

The reader validates bounded chunk structure, ordering, and relevant CRCs, throwing `C64PNGMetadataError`. It does not decode/check IDAT, ignored ancillary contents, or trailing data after IEND. Oriented decoded dimensions can differ from IHDR. PNG interlace is unrelated to laced C64 phases.

`C64SourcePaletteOrdering.orderedColors(_:metadata:)` follows indexed PLTE association within squared RGB distance 48, retains encounter-order ties, and appends unmatched colors. Truecolor or absent metadata retains encounter order. It neither changes RGB nor reduces color count. Swift and browser preparation share the policy; [known-palette recognition](docs/KNOWN_PALETTES.md) additionally rejects ambiguous declaration associations.

## Prepare And Accept A Related Phase Pair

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

Accepted `intent`/`phaseA`/`phaseB` expose previews, indexed PNGs, and renderer input, with shared assignments and individual masks. `sharedMappings` and `phaseOnlyMappings` remain available. Native consumers own ordering, composition, and playback clocks. [Architecture](docs/ARCHITECTURE.md#related-phases) defines the shared policy; the browser controller owns its playback lifecycle.

## Hardware Bitmap And Executable PRG Export

```swift
let bitmap = try C64BitmapEncoder.encode(
    accepted.indexedImage, mode: .multicolor, pixelWidth: 1
)
let program = try C64PRGEncoder.encode(bitmap, borderColor: 6)
try program.write(to: outputURL, options: .atomic)
```

`C64BitmapEncoder` consumes canonical indices before calibration or rendering. Hires requires 320x200 with `pixelWidth: 2` (the default) and at most two colors per native 8x8 cell. Multicolor requires 160x200 logical input with `pixelWidth: 1` or 320x200 paired input with `pixelWidth: 2`; the analyzer's inferred shared background, four-color limit, and intact pairs must all be valid. Invalid dimensions and cell clashes throw `C64BitmapEncodingError`, with source-coordinate cells and reason flags for clashes. No resizing, quantization, cropping, or transparency policy is applied: callers resolve transparency before supplying the opaque indexed image.

`C64EncodedBitmap` contains 8000 bitmap bytes, 1000 screen bytes, 1000 Color RAM bytes, and the background index. Hires Color RAM and global background are zero placeholders. Cell colors are assigned deterministically in canonical-index order; unused slots are harmless duplicates. The PRG encoder accepts only an encoder-produced immutable bitmap and a border index in 0...15. It writes the $0801 load header, BASIC `10 SYS 2080` launcher, three parameter bytes at $0810, and a literal original 6510 viewer at $0820. Screen data resides at $0C00, Color RAM staging at $1000, and bitmap data at $2000; the viewer selects VIC bank 0 and copies Multicolor staging into $D800. No assembler, checkout-dependent resources, or raster timing assumptions are needed. Load and RUN; the viewer disables interrupts and holds the image until reset. Returning to BASIC, compression, animation, and CRT emulation are outside this format's current scope.

## Shared JSON Configuration

`C64DisplayConfiguration` uses schema version 1. Decode with `JSONDecoder`, then call `displaySettings()` to validate; encode `C64DisplayConfiguration(settings:)` with `JSONEncoder`. `defaultJSON()` supplies defaults. Required fields/types, unknown keys, finite calibration values in `0...100`, version, delay, and chip values are checked; serialization alone does not validate external settings.

```json
{"version":1,"brightness":50,"contrast":100,"saturation":50,"scan_lines":true,"hanover_bars":false,"chroma_subsampling":true,"delay_line":true,"delay_type":"u-only-1084","chip_revision":"vicii-normal"}
```

Delay values are `full-chroma`/`u-only-1084`; chip values are `vicii-normal`/`vicii-first`. Errors use `C64DisplayConfigurationError`. Output geometry is separate.

## Command-Line Tool

```sh
swift build --scratch-path /tmp/c64displaykit-build -c release --product c64displaykit
cli_bin="$(swift build --scratch-path /tmp/c64displaykit-build -c release --show-bin-path)/c64displaykit"
"$cli_bin" input.png /tmp/indexed.png
"$cli_bin" --render 3x input.png /tmp/display.png
"$cli_bin" --render 3x --square-pixels input.png /tmp/square.png
"$cli_bin" --palette /tmp/palette.png --brightness 55
"$cli_bin" --check-prg hires input.png --prg-report /tmp/eligibility.json
"$cli_bin" --export-prg hires input.png /tmp/picture.prg --border-color 6
"$cli_bin" --export-prg multicolor logical.png /tmp/picture-mc.prg --bitmap-pixel-width 1
"$cli_bin" config > /tmp/settings.json
"$cli_bin" --version
"$cli_bin" --render 2x --config /tmp/settings.json input.png /tmp/configured.png
"$cli_bin" --render 2x --multicolor-report /tmp/clashes.json --multicolor-pixel-width 1 input.png /tmp/display.png
"$cli_bin" --render 3x --renderer vice input.png /tmp/vice-3x.png
"$cli_bin" --render 2x --renderer vice --square-pixels --vicii-model 6569r1 input.png /tmp/vice-frame.png
"$cli_bin" config --renderer vice > /tmp/vice.json
"$cli_bin" --render 2x --renderer vice --config /tmp/vice.json input.png /tmp/vice-configured.png
```

Default operation exports indexed PNG with the frozen VICE 3.10 factory palette, including binary transparency. CPU-rendered output requires opaque input. Omitted paths write `<input>-c64-indexed.png`, `<input>-displaykit-2x.png`/`-3x.png`, or with the VICE renderer `<input>-vice-2x.png`/`-3x.png` in the working directory.

`--renderer vice` renders with [the VICE renderer](#vice-renderer) instead of the default `colodore`: `--render 2x` and `3x` write VICE's presentations, and `--square-pixels` at 2x writes the double-size frame itself. Its settings come from a VICE configuration (`config --renderer vice` prints the defaults) passed with `--config`, and `--vicii-model 6569r1|6569|8565`; `--vicii-first-revision` selects the 6569r1. The Colodore calibration and effect options are rejected with it. Reports work with either renderer.

`--bitmap-report FILE.json` adds a version-1 object containing `analysis`, the complete `C64BitmapAnalysis` in snake_case keys, to the render. It exposes per-cell color identities, pairing, region/layout, and background evidence so callers can apply hires or multicolor policy. `--bitmap-pixel-width 1|2` selects logical 4x8 or native 8x8 cells (default `2`); hires callers use `2` and ignore pair mismatches. It requires `--render` and a JSON path distinct from input and output. Choose one report format per invocation; report generation leaves rendered pixels unchanged.

`--multicolor-report FILE.json` adds a version-1 JSON sidecar to a render using the same mapped canonical input. Keys use snake_case; `clashes` contains source-coordinate rectangles and reason flags. `--multicolor-pixel-width 1|2` selects logical or paired pixels (default `2`) and requires a report. The report requires `--render` and a JSON path distinct from input and output; it does not alter rendered pixels.

`--check-prg hires|multicolor input.png --prg-report FILE.json` maps and validates an opaque source without writing a PRG. The version-1 snake_case report contains `mode`, `can_export`, `reason`, and `clash_count`. An incompatible source is a successful check with `can_export: false`; malformed command options or an unwritable report fail the command. `--export-prg hires|multicolor input.png output.prg` repeats mapping/validation and atomically writes the executable only on success, preserving an existing destination on validation failure. It optionally accepts the same report path. Both commands accept `--bitmap-pixel-width 1|2` (default `2`) and `--border-color 0...15` (default `0`), reject transparent input, and use no renderer settings. Report paths must be JSON and distinct from input/output; executable output must have a `.prg` extension and be distinct from input.

`--version` prints the package version, the same value as `C64DisplayKitVersion.current` in the library and the browser component's `version`; see [Versioning](README.md#versioning). Options include calibration, chip revision, scanlines, Hanover bars, chroma subsampling, delay, and `--square-pixels`; see `--help`. Explicit flags override configuration. `--config` requires `--render`; palette export uses calibration/chip settings without spatial effects. `--preview input.png` opens the unchanged source in a native window and requires manual testing.

## Known Source Palette Recognition

The catalog contains eight verified tables, including Aseprite, the user-reviewed palettes from `56f2.180821.png` and `249805.png`, and the public canonical palette. Canonical/verified identity, ambiguity, decoder association, and the addition workflow are documented once in [Known palettes](docs/KNOWN_PALETTES.md). Recognition does not require a review dialog; explicit accepted mappings remain authoritative.
