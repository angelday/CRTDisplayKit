# C64DisplayKit Usage

The library renders canonical C64 color indices through the Colodore display model. Import mapping, rendering, presentation, and file export have separate interfaces.

```text
decoded RGBA → reviewed/accepted mapping → canonical indices → Colodore output
```

## Library Input And Output

```swift
import C64DisplayKit

let image = C64IndexedImage(width: 320, height: 200, indices: indices)
let settings = C64DisplaySettings.default
let renderer = C64DisplayCPUReferenceRenderer()
let rendered = try renderer.render(image, settings: settings, output: .presentation3x)
// 900x598 opaque RGBA bytes in rendered.rgba.
```

Each source pixel is an index from `0...15` in canonical order: black, white, red, cyan, purple, green, blue, yellow, orange, brown, light red, dark gray, gray, light green, light blue, light gray. Dimensions must be positive and the index count must equal `width * height`.

Outputs are `.signalRGB`, `.presentation2x`, `.presentation3x`, `.presentation(scale:)`, and `.squarePixels(scale:)`. For 320x200 input, signal RGB is 320x200, 2x presentation is 600x399, 3x presentation is 900x598, and square-pixel 3x is 960x600. Signal RGB excludes presentation scanlines. Border-inclusive artwork is a larger indexed raster; the renderer does not add an emulator border.

Public defaults are 50 brightness, 100 contrast, 50 saturation, scanlines on, Hanover bars off, chroma subsampling on, delay line on, full-chroma delay, and normal VIC-II revision. Source/target gamma and phase remain Colodore compatibility internals in the normal rendering contract.

## Metal And Reusable Sessions

`C64DisplayMetalRenderer` accepts the same image/settings/output values as the CPU renderer. Its byte-returning `render` call is useful for export and comparisons. `renderTexture` returns a GPU texture without image-object construction:

```swift
let metal = C64DisplayMetalRenderer()
let texture = try metal.renderTexture(image, settings: settings, output: .presentation3x)
```

Callers with a frame loop can use `makeTexture` and `encodeRender(... into:commandBuffer:)`. `makeSession(for:)` keeps index, palette, and intermediate resources alive across draws. `session.update(image:)` accepts a new same-sized indexed image; session rendering accepts new settings and output geometry.

The caller owns synchronization with in-flight GPU work. Do not update resources still being read by the GPU; wait for completion or use a small ring of sessions. The supplied probe demonstrates completion before updating and restoring a session.

Shader source belongs to the package and is compiled when creating a renderer; its pipelines are reused afterward. The normal initializer uses the package bundle. An explicit `libraryBundle` may instead supply a compiled `default.metallib`. Keep the package resource bundle with a deployed consumer. Missing Metal, resource loading, or pipeline creation is reported through the existing backend error path.

## Import And Indexed Export

```swift
let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba, width: width, height: height)

switch analysis {
case .alreadyCanonical(let image):
    let png = try C64IndexedPNGEncoder.encode(image)
case .needsMapping(let proposal):
    let image = try proposal.acceptedImage()
    let png = try C64IndexedPNGEncoder.encode(image)
}
```

The caller may use `proposal.indexedImage(applying:)` for a revised explicit mapping. Mapping review UI and image file decoding belong to the consumer. The analyzer accepts at most 16 visible colors and does not silently quantize photographs. Partially transparent pixels are rejected. Fully transparent pixels are outside the canonical index plane; keep their binary mask when exporting with `C64IndexedPNGEncoder.encode(_:transparentPixels:)`. The PNG-only transparency entry is index 16, which never enters the renderer.

## Native Prepared Import And Image Adapters

```swift
let prepared = try C64ImageImportPreparation.prepare(data: imageData)
let source = prepared.sourceImage
let metadata = prepared.pngMetadata
let proposedImage = try prepared.mappingProposal.acceptedImage()
let png = try C64IndexedPNGEncoder.encode(proposedImage,
                                        transparentPixels: prepared.transparentPixelMask)
```

Preparation does not accept a proposal on the reader's behalf. A consumer may show review, accept the existing proposal, or call proposal.indexedImage(applying:) with revised assignments. prepared.status describes exact decoded canonical colors versus needsMapping; metadata declarations remain separate. Both statuses retain their source, proposal, and binary mask. canonicalImage provides the index plane for exact canonical input; complete accepted-result/edit-state helpers follow in a later story.

For decoded input, construct C64DecodedRGBAImage(width:height:rgba:colorSpace:alphaMode:) and call prepare(_:metadata:diagnosticColorLimit:limits:). Bytes are tightly packed RGBA8, top-row-first, with explicit sRGB/DeviceRGB and straight/premultiplied interpretation. The value checks dimensions, overflow, byte count, and premultiplied validity. The matcher keeps its existing sRGB-based interpretation of supplied bytes, including the compatibility DeviceRGB path; preparation performs no additional color conversion or source resampling.

Visible input is limited to sixteen colors. Transparent pixels are excluded from counting and retained in the mask; partial alpha fails. Fully transparent input fails with C64ImagePreparationError.noVisiblePixels, following the existing analyzer rather than the legacy empty-review shortcut. The default diagnostic budget is 256 (minimum sixteen): tooManyColors carries exact(count) or exceeds(budget). This never quantizes input to make it fit.

C64ImagePreparationLimits defaults to 16,777,216 pixels and 16,384 per dimension; callers can choose positive alternative limits. Invalid limits, byte counts, overflow, oversized images, unreadable data, malformed PNG facts, partial alpha, and empty input have structured errors. A factory returns a complete result or throws. PNG header facts never bypass decoded validation, and oriented source dimensions may differ from declared metadata dimensions.

C64NativeImageConversion.decode(_:) preserves the existing NSImage → TIFF → Core Image → DeviceRGB pipeline once per preparation, including its observed rounding/profile/orientation behavior. The TIFF codec step remains intentional; this is not a new decoder. rgba(from:) accepts CGImage/CIImage; cgImage(from:) and ciImage(from:) construct unscaled native previews, premultiplying straight alpha without modifying source bytes. Finite integral CI extents and valid premultiplied data are required. These native objects stay local; checked Sendable decoded/prepared values can return from Task.detached.

[The independent prepared-import probe](Verification/PreparedImportProbe/README.md) consumes the public product using synthetic in-memory input without application resources. The existing CLI and consuming application's routes remain unchanged in this story.

## Mapping Edits And Accepted Outputs

```swift
let prepared = try C64ImageImportPreparation.prepare(data: imageData)
var mapping = try prepared.makeMappingState()
try mapping.assign(prepared.sourceColors[0], to: 6)
let accepted = try prepared.accept(using: mapping)
let preview = try accepted.canonicalPreview()
let png = try accepted.indexedPNGData()
let display = try renderer.render(accepted.indexedImage, output: .presentation3x)
```

C64PaletteMappingState keeps stable sourceColors and authoritative source → canonical-index assignments. assign(_:to:) swaps with an occupied target or exchanges with an unused slot; swap(_:with:) exchanges two sources. replaceMappings(_:) validates a full replacement before any change. resetToInitialMappings() restores its initial state. Invalid edits throw C64ImageImportError and leave the state intact. usedTargetIndices is sorted; unusedTargetIndices preserves row order; targetPaletteIndices and targetPalette derive the full sixteen-slot row. Gestures, selection, hover, and animation belong to the consumer.

prepared.accept() uses the existing proposal. accept(using:) or accept(mappings:) applies reviewed explicit assignments, retaining exact source identities; there is no nearest-color/default fallback for missing mappings. An accepted result contains the owned original source, PNG facts, accepted mappings, index plane, and mask. Later edits do not change it. Both the state and accepted value have checked Sendable conformance.

canonicalPreview() generates exact unfiltered canonical RGBA in the native DeviceRGB/premultiplied layout, clearing transparent RGB. indexedPNGData() encodes the same plane and mask with the existing canonical encoder. indexedImage supplies the opaque renderer contract, with masked positions stored as canonical black index 0; reserved transparent index 16 belongs only to the exported PNG. usedCanonicalIndices reports visible used targets and excludes masked black placeholders. The RGB pixel decoder may apply the already documented indexed rounding; emitted PNG sample indices/palette/mask remain exact.

[The independent accepted-import probe](Verification/AcceptedImportProbe/README.md) checks public edits, output/round-trip, CPU display input, atomic errors, reset, and task transfer. Review/loading/export integration in the native app remains the next story.

## Native PNG Metadata And Source Order

```swift
let metadata = try C64PNGMetadata.read(from: pngData)
let encounteredColors = try C64ImageImportAnalyzer.sourceColors(in: rgba)
let orderedColors = C64SourcePaletteOrdering.orderedColors(encounteredColors, metadata: metadata)
let mappings = C64ImageImportAnalyzer.proposedMappings(for: orderedColors)
```

This reads facts and proposes a mapping; callers still decode pixels, enforce the sixteen-color limit, validate alpha, and accept or revise the proposal. C64PNGColorType describes grayscale, RGB, indexed, grayscale+alpha, or RGBA without UI labels. Metadata width/height are IHDR declarations, which may differ from an oriented decoded raster. PNG interlaceMethod is unrelated to alternating C64 phases.

palette contains every PLTE entry, including unused entries. transparencyBytes preserves raw tRNS; indexedPaletteAlpha fills omitted indexed entries with 255 and is nil for non-indexed formats. canonicalPaletteLayout is sixteenColors or sixteenColorsAndTransparency when the corresponding canonical declaration is present. declaresCanonicalC64Palette is not a decoded-image validation result; hasPartialPaletteTransparency reports partial declared entries, which may be unused. Pixel analysis remains authoritative for visible colors and alpha.

The reader bounds chunk/header/palette/transparency access and validates metadata CRC/order/shape. It throws C64PNGMetadataError for malformed input. It does not decompress or validate IDAT, validate ignored ancillary contents, or inspect bytes after IEND; successful metadata is not proof of a decodable PNG. Non-PNG input can omit these facts by using try? before calling the native decoder.

Ordering follows indexed PLTE entries using the established squared RGB association limit of 48, retaining encounter-order ties and appending unmatched colors. Truecolor input, including a suggested PLTE, and missing metadata retain encounter order. Ordering never changes RGB values or reduces color count. The extracted utility is native-only at this stage; browser parity is planned separately.

## Shared JSON Configuration

`C64DisplayConfiguration` is the public version-1 configuration type. The CLI and library share its schema and validation:

```swift
let configuration = try JSONDecoder().decode(C64DisplayConfiguration.self, from: data)
let settings = try configuration.displaySettings()
let saved = try JSONEncoder().encode(C64DisplayConfiguration(settings: settings))
let defaults = try C64DisplayConfiguration.defaultJSON()
```

Decoding enforces field presence/types and rejects unknown keys. Call `displaySettings()` to validate version, finite calibration values in `0...100`, and the delay/chip values. Encoding an instance is serialization, not a substitute for validating settings received from an untrusted source.

```json
{
  "brightness": 50,
  "chip_revision": "vicii-normal",
  "chroma_subsampling": true,
  "contrast": 100,
  "delay_line": true,
  "delay_type": "full-chroma",
  "hanover_bars": false,
  "saturation": 50,
  "scan_lines": true,
  "version": 1
}
```

Delay values are `full-chroma` and `u-only-1084`; chip values are `vicii-normal` and `vicii-first`. `C64DisplayConfigurationError` provides configuration validation diagnostics. Output scale remains a separate rendering decision.

## Command-Line Tool

Build and locate the executable from the repository root:

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release --product c64displaykit
cli_bin="$(swift build --scratch-path /tmp/c64displaykit-agent-build -c release --show-bin-path)/c64displaykit"
```

Default output maps a decoded PNG to a canonical indexed PNG. The output path is optional; without one, the tool writes `<input>-c64-indexed.png` in the current working directory. Fully transparent pixels use the separate transparent palette entry.

```sh
"$cli_bin" Tests/C64DisplayKitTests/Resources/ImportPNGs/129117.png /tmp/c64-indexed.png
"$cli_bin" --render 2x Tests/C64DisplayKitTests/Resources/ImportPNGs/129117.png /tmp/c64-2x.png
"$cli_bin" --render 3x Tests/C64DisplayKitTests/Resources/ImportPNGs/129117.png /tmp/c64-3x.png
"$cli_bin" --render 3x --square-pixels Tests/C64DisplayKitTests/Resources/ImportPNGs/129117.png /tmp/c64-square.png
"$cli_bin" --palette /tmp/c64-palette.png --brightness 55 --contrast 95 --saturation 60
"$cli_bin" config > /tmp/display.json
"$cli_bin" --render 3x --config /tmp/display.json Tests/C64DisplayKitTests/Resources/ImportPNGs/129117.png /tmp/c64-configured.png
```

CRT output uses the CPU reference renderer. It requires opaque input. If its output path is omitted, the tool writes `<input>-displaykit-2x.png` or `<input>-displaykit-3x.png` in the current working directory.

Render options are `--square-pixels`, `--brightness`, `--contrast`, `--saturation`, `--vicii-first-revision`, `--scanlines`/`--no-scanlines`, `--hanover-bars`/`--no-hanover-bars`, `--chroma-subsampling`/`--no-chroma-subsampling`, `--delay-line`/`--no-delay-line`, and `--delay-type full-chroma|u-only-1084`. Explicit render options override a supplied configuration. `--config` is accepted only with `--render`. Palette export accepts calibration and chip revision, with no image-dependent spatial effects. Use `--help` for argument details.

`--preview input.png` opens the input unchanged in a native macOS window. It does not map colors or render Colodore effects. Preview is an interactive path and is not part of the automated CLI verification.

## Native Lab Example

The separate package in `Examples/ColodoreLab` depends on the public library product. Its fixed fixture picker uses package-owned copies of the golden images, with credits and provenance in [the fixture notes](docs/FIXTURES.md) and [tools manifest](docs/TOOLS_SOURCE_MANIFEST.json). These assets belong only to the optional example, not the library or CLI runtime.

Compile the example without launching it:

```sh
swift build --package-path Examples/ColodoreLab \
  --scratch-path /tmp/c64displaykit-lab-build -c release --product colodore-lab
```

Build a runnable app bundle with its resources and sandbox entitlements:

```sh
Scripts/build-colodore-lab.sh
```

The default output is `/tmp/c64displaykit-lab-app/Colodore Lab.app`, signed ad hoc for local development. The script does not launch it. Its optional arguments are output directory and scratch directory. The bundle version is a fixed example-development value, independent of library releases. It is not a notarized distribution.

For source editing and running in Xcode, open the example's Package.swift and select the `colodore-lab` executable scheme. The packaged app is also available for user launch. Keep both package resource bundles inside its Contents/Resources directory when moving the bundle.

The user should exercise:

1. Startup and all three fixtures: Strikeforce, Deus Ex Machina Intro, and Chroma Stress.
2. Space to switch original input and CPU-rendered preview.
3. Signal RGB, 900x598 presentation, and AR Correction off for 960x600 square pixels.
4. Calibration, scanlines, Hanover bars, subsampling, and both delay types; Reset restores the lab calibration values.
5. Metal preview with public calibration and Canvas Bilinear, then Metal Diff and Pepto Diff with the applicable presentation geometry. Expert gamma/phase and other scaler paths use CPU compatibility helpers.
6. Rendered PNG and amplified diff export. Save to a user-selected location and check dimensions and content.

The lab's initial settings match the Pepto references, with Hanover bars on and U-only delay. They are deliberately different from the library defaults. Compilation and resource inspection are not verification of those interactions.

## Verification And Reference Capture Tools

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build
python3 Verification/CLI/verify_cli.py "$cli_bin" --output-directory /tmp/c64displaykit-cli-check
```

The CLI checker uses Python 3's standard library and never invokes `--preview`. It checks indexed and rendered output, palette/configuration, override precedence, transparency and rejection paths, and import samples. `--reference-executable` optionally compares exported pixels and defaults with a supplied reference binary. The generated verification.json records the cases and pixel hashes.

`Scripts/pepto-colodore-capture-selected.js` captures the currently selected VIC-II image on colodore.com. `Scripts/colodore-inject-chroma-stress.js` lets the user select the synthetic canonical PNG and capture the original site's signal and presentation output. Their file headers describe the manual DevTools workflow. Preserve raw captures and settings when updating fixtures; helper syntax checks do not verify a live browser capture. These helpers do not contain a packaged copy of Pepto's renderer.

## Browser Canvas Port

[Browser/README.md](Browser/README.md) documents the initial ES-module data contract and its dependency-free Node tests. It shares the existing version-1 configuration schema and public defaults. The Canvas implementation accepts opaque canonical indices at the supplied raster dimensions, with signal RGB and 2x/3x presentation outputs. outputDimensions(output, image) derives their size; standard 320x200 input still produces 320x200, 600x399, or 900x598 respectively. Import createColodoreRenderer from the browser package entry, call render(image, {settings?, output?}), readback(), and dispose(). The public API uses JavaScript/Canvas 2D with drawing-oriented context allocation and performs no scheduling. The browser may accelerate Canvas internally; this is not a WebGPU implementation. [Browser/README.md](Browser/README.md) documents ownership, validation, snapshots, configuration helpers, and the automated real-browser API checker. [The Canvas plan](docs/CANVAS_PORT_PLAN.md) tracks remaining browser golden and example work.

[Verification/Browser/Runner/README.md](Verification/Browser/Runner/README.md) documents repeatable Chromium/WebKit numerical tests, both device densities, and the explicitly separate source/historical gates. The strict historical comparison still fails on Chromium with unchanged tolerances/reference files. [The user accepted the measured variation](docs/BROWSER_COMPATIBILITY_ACCEPTANCE.md) as a documented compatibility limitation, closing Story 4's project acceptance gate.

## One-Shot Browser Rendering

Import renderColodore from @c64displaykit/canvas or @c64displaykit/canvas/convenience, pass PNG File/Blob/bytes or decoded RGBA, and await a rendered canvas. The function automatically accepts the valid proposed C64 mapping; prepared values with explicit mapping or accepted values support a separate review flow. Settings/output use the existing defaults, and a supplied canvas is updated only after preparation/rendering succeeds. AbortSignal prevents late commits at preparation/render boundaries. Internal resources are released while returned pixels stay in place. [Browser/README.md](Browser/README.md) documents input/option types, ownership, errors, cancellation, and examples; [Story 9](docs/IMAGE_IMPORT_STORY_9_VERIFICATION.md) records the real-browser checks. This returns an opaque rendered image surface, with no continuous playback or URL fetching.

## Managed Browser Display

Use createColodoreDisplay from @c64displaykit/canvas or @c64displaykit/canvas/controller for a stable canvas with setImage, partial updateSettings/resetSettings, setOutput/setMode, owned readback, indexed/rendered PNG exports, and disposal. The controller retains accepted indices, keeps current parameters during source replacement, and aborts/supersedes pending requests. Prepared/accepted related-phase pairs use shared mapping; Pixels shows canonical intent, while Display owns phase alternation, pause/resume, and timing. No page-written frame loop is required. [Browser/README.md](Browser/README.md) has the full API/state/event table and timing/resource policy; [Story 10 verification](docs/IMAGE_IMPORT_STORY_10_VERIFICATION.md) records real-engine/installed-package checks. The c64-display component now wraps this controller with automatic source and connection lifecycle.

## Declarative Browser Display

Import @c64displaykit/canvas/component (or the served Browser/src/component.js file) and use `<c64-display src="/artwork.png" brightness="55" alt="C64 artwork"></c64-display>`. The optional component loads PNGs, exposes typed image/settings properties, ready/events, live display attributes, exports, and automatic connection/laced lifecycle. File/Blob or accepted input uses element.image without uploading. Await element.ready after source selection; controls/review/download UI remain page-owned. [Browser/README.md](Browser/README.md) has the complete attribute/property/event/style table and teardown policy; [Story 11](docs/IMAGE_IMPORT_STORY_11_VERIFICATION.md) records real-browser/packed verification. Core imports remain DOM-free and do not register elements. Independent examples for mapping review, one-call rendering, and the component are available under Examples/Browser/Core, Convenience, and Component.

## Visual Browser Example

From the repository root, run `node Examples/Browser/serve.mjs`, then open http://127.0.0.1:8765/Examples/Browser/. Choose a synthetic sample or open/drop a local PNG, compare Source/Colodore, adjust display controls, and save the rendered PNG or version-1 settings. PNGs keep their original dimensions and must have at most sixteen visible colors. Binary transparency is preserved, partial alpha is rejected, and the shared perceptual proposal maps each visible source color to a distinct C64 index. Failed imports preserve the current image/settings. Source retains original RGB/alpha over a checkerboard; indexed export preserves the accepted palette/mask. [Examples/Browser/README.md](Examples/Browser/README.md) documents the UI, public-module import, owned RGBA → PNG export, actual packed-consumer check, and specific user acceptance paths. The example uses the public browser entry and requires no native app or artwork fixture bundle.

## Canonical Color Names

C64ImageImportAnalyzer.canonicalColorNames provides the sixteen lowercase US-spelled names in the same index order as canonicalPalette, including dark gray, gray, and light gray. Consumers may capitalize or format labels; the names and RGB values have one native package authority.

## Prepare And Accept A Related Phase Pair

Prepare each phase through the normal native factory, then optionally measure which owns the even columns. Ambiguous alignment returns nil, leaving filename/manual ordering to the consumer. Equal dimensions and matching color/alpha interpretation are required. Phase roles are explicit; the default convention is phase B for even columns. PNG interlace metadata does not identify this temporal phase relationship.

```swift
let a = try C64ImageImportPreparation.prepare(data: phaseAData)
let b = try C64ImageImportPreparation.prepare(data: phaseBData)
let measured = C64RelatedPhasePreparation.evenColumnPhaseIndex(a.sourceImage, b.sourceImage)
let pair = try C64RelatedPhasePreparation.prepare(
    phaseA: a, phaseB: b, evenColumnPhase: measured == 0 ? .phaseA : .phaseB
)
var mapping = try pair.intent.makeMappingState()
// Optional user edits to the intent mapping go here.
let accepted = try pair.accept(using: mapping)
let intentPNG = try accepted.intent.indexedPNGData()
let phasePNG = try accepted.phaseA.indexedPNGData()
let frame = try C64DisplayCPUReferenceRenderer().render(accepted.phaseA.indexedImage, output: .signalRGB)
```

C64RelatedPhasePreparation.reconstructIntent(evenColumns:oddColumns:limits:) copies whole RGBA pixels directly, including odd-width tails, retaining their tags and alpha. No PNG encoding/decoding occurs. The low-level copying helper can carry partial alpha; normal import preparation still rejects partial alpha and empty visible palettes. evenColumnPairingBias(_:) and evenColumnPhaseIndex(_:_:) expose the established adjacent-RGBA equality score and 0.02 decision threshold without views or scheduling.

For native laced workflows requiring identical source palettes, use C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA:phaseB:evenColumnPhase:limits:) instead of prepare. Equality means exactly equal sets of visible decoded RGB triples, regardless of source order or pixel counts. A one-level RGB change or a missing color throws C64RelatedPhaseError.mismatchedPalettes, including different subsets of a recognized palette. Clear pixels do not contribute colors. One full-palette proposal supplies intent and phase-only targets; indexed decoder recognition is retained through validated metadata association. Intent edits remain authoritative; if they occupy a phase-only target, displaced colors use distinct remaining slots. Retain the prepared pair and accepted result to reopen review without decoding the originals. The general prepare API still allows different color sets up to sixteen combined colors, and browser preparation retains that existing policy.

C64PreparedRelatedPhases retains both prepared inputs, the prepared intent, the even-column role, and stable RGB-sorted phaseOnlyColors. accept() uses the intent proposal; accept(using:) preserves a complete validated intent mapping. Colors visible only in discarded phase columns are matched jointly with CIEDE2000/Hungarian into remaining canonical indices in ascending index order. They cannot reuse an intent target, collapse into one another, or differ between phases. They may move to another remaining slot when the intent is edited. More than sixteen combined visible source colors throws C64RelatedPhaseError.tooManySourceColors; geometry/format mismatches have their own structured errors. The old accidental phase-only target collision is intentionally corrected rather than retained.

C64AcceptedRelatedPhases contains intent, phaseA, phaseB, sharedMappings, phaseOnlyMappings, and the even-column role as immutable checked-Sendable values. Each image independently supplies canonicalPreview(), indexedPNGData(), and indexedImage using its own mask but the shared assignments. Renderer planes still use black index 0 for clear locations; preview/export keeps transparency. The consumer owns filename order, tab labels, document composition, phase alternation, pause/resume, and native clocks. The browser controller/component handles its own presentation lifecycle; this native data API remains free of scheduling.

## Independent Browser Consumers

From the C64DisplayKit repository root, run node Examples/Browser/serve.mjs. Open http://127.0.0.1:8765/Examples/Browser/Core/ for proposal review/edit/indexed export, /Examples/Browser/Convenience/ for one-call rendering, or /Examples/Browser/Component/ for a declarative display with defaults and optional phase controls. The lab stays at /Examples/Browser/. [The example guide](Examples/Browser/README.md) describes copying only the chosen page/runtime helpers/sample and resolving imports through the actual installed package. [Story 12 verification](docs/IMAGE_IMPORT_STORY_12_VERIFICATION.md) is the final gate table; native/browser manual acceptance and original-source publication terms remain explicit.

## Known Source Palette Recognition

Ordinary Swift and browser preparation automatically recognizes exact subsets of verified palettes before using the existing perceptual matcher. The pepto-default catalog entry is the existing public canonical RGB palette; canonical decoded input still uses its direct indexing fast path. The Iron Lord title and castle share one sixteen-color profile; Hawkeye and Armalyte use their fifteen mappings confirmed by the user. The c64gfx profile covers the shared sixteen-color palette of 54307.png, 9995178.png, and 233012.png, whose existing assignments the user approved. Indexed PNG preparation also recognizes exact declared palettes through the existing bounded decoder association, so small decoding shifts do not require duplicate palette profiles. Callers keep using the same prepare/review/accept/render APIs. Source pixels, renderer settings, and explicit reviewed mappings retain their existing meaning. [Known palettes](docs/KNOWN_PALETTES.md) describes the authoritative catalog, shared fixtures, exact-match and ambiguity policy, and regeneration command.

## Recognition And Reopening Review

Read prepared.sourcePaletteRecognition or accepted.sourcePaletteRecognition for the canonical/known/inferred result and agreeing palette IDs. isRecognized identifies canonical or verified matching; source declaration, opacity, and validation remain separate. accepted.preparedImport retains the original validated source, while accepted.acceptedMappings supplies current assignments and usesProposedMapping identifies whether those assignments still match the initial proposal. Seed a mapping state from the accepted assignments when reopening an edited image. [Recognition and retained review](docs/SOURCE_PALETTE_RECOGNITION.md) describes both Swift and browser semantics.
