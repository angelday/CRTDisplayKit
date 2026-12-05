# Architecture

## Public Layers And Ownership

```text
PNG/RGBA → preparation → proposed/edited mapping → accepted indices/mask → renderer
```

The JavaScript package exposes only the web component; its renderer, controller, import, PNG, and configuration modules are internal. Core import/rendering has no UI, network loading, or scheduling. Native consumers own documents, review, file selection, cameras, galleries, and clocks. Browser PNG adapters own decoder scratch/URLs; the controller owns source replacement/playback; the component adds URL loading, attributes, readiness, connection cleanup, and an opt-in inspector. Pages own surrounding controls and downloads. See [Swift](../USAGE.md) and [JavaScript](../JavaScript/README.md) APIs.

## Consumer Boundary

The native public surface follows the pipeline. Import produces accepted indices and a transparency mask. `C64Renderer` names a renderer with its settings and answers output sizes, display palettes, and CPU renders. `C64MetalRenderer` and its sessions render the same on the GPU. Export writes indexed PNGs with a chosen palette, sRGB-tagged rendered images, and PRGs. Each renderer's reference model, its Metal implementation, and their resources are internal, so either renderer can change inside without changing consumers.

Rendering stops at pixels and textures. The library creates no views, windows, or layers, schedules no draws, keeps no caches across images, composites no layers, and presents no review. A native host owns:

- Views: the Metal layer, its sRGB tag, its size in points, and its drawable size from the backing scale.
- Time: when to draw, animation timelines, and laced alternation.
- Caches: which sessions and rendered images to keep for its documents.
- Documents: layers, compositing, overlays, and file formats beyond indexed PNG and PRG.
- Interface: settings controls and their mapping to renderer settings, import review, and error wording.

Renderer outputs and palettes are sRGB-encoded RGBA8, and the renderers apply no color management. `C64NativeImageConversion.cgImage(from:)` tags rendered output sRGB; Metal hosts tag their layers. The web component is the exception to the boundary: it owns its canvas, playback, and lifecycle.

## Display Pipeline

```text
indices → VIC-II luma/chroma → byte-buffered signal planes → chroma resampling/delay
→ gamma/RGB reconstruction → presentation scaling + separately scaled scanline mask
```

Numerical invariants:

- Luma is quantized before RGB reconstruction; scanlines use separate raw palette luma.
- Preserve chroma sampling, edges, compositing, gamma/clamp order, and rounding.
- Colodore defaults use the 1084S U-only delay with Hanover bars off.
- Presentation at scale `s` is `round(width * s * 15 / 16)` by `(height - 1) * s + 1`, including the original crop/stretch. Odd-width chroma uses `max(1, floor(width / 2))`.

The Colodore renderer implements only the VIC-II pipeline analyzed from the pinned original HTML, excluding page/gallery/UI dependencies and other-chip branches. Variable geometry is a project extension. The browser component does not include it and draws only with VICE.

Both browser modes use the same output choices, `2x` and `3x` with `3x` the default, and independent `aspectCorrection` control (default `true`). Geometry is shared so switching between laced playback and reconstructed intent preserves dimensions: both modes use VICE's window geometry, and disabling correction uses source dimensions multiplied by the scale. Pixels converts indices directly through VICE's CRT-off palette for the current settings and samples at output-pixel centers with nearest-neighbor scaling, preserving binary transparency and bypassing spatial CRT processing. Display draws VICE's CRT frame. Canonical import identities and indexed export use the frozen VICE 3.10 8565 factory palette, which VICE's default settings reproduce. Canvas dimensions, readback, and rendered PNG export follow the selected scale and palette settings; indexed PNG export retains source dimensions and canonical colors. Both modes validate VICE's window size against the canvas limits before committing a frame.

VICE defaults to its factory settings, with 125% color and contrast. The component's settings are VICE's, named with a `vice` prefix, and `chipRevision`, which selects VICE's 8565 or 6569R1. The controller holds them in VICE's dialog units, converts them to resource integers at render time, and redraws only for changes to them and, for Display frames, the device scale.

The component's `displayPalette` property exposes a snapshot of VICE's calibrated sRGB palette for the current settings, the palette Pixels mode uses. Its `sourcePalette` property gives the visible image's own color for each index it uses, read from the controller's accepted mappings, so a page can show the source's colors in the order the display draws them.

## Frames And Readback

The controller renders a changed frame once and caches one still frame or two phase frames, which playback and repeated reads reuse without rendering again. Readback and rendered export come from the CPU's frame, rendered when first requested, so they never depend on a graphics driver. Disposal retains the stable output canvas and its last pixels.

## Preparation, Recognition, And Acceptance

Preparation owns decoded RGBA, validates dimensions/limits/binary alpha and <= 16 visible colors, orders source colors, and proposes distinct C64 targets. Empty visible images fail. Native decoding preserves NSImage → TIFF → Core Image → DeviceRGB; the browser uses its decoder and sRGB Canvas. Equivalent raw data must match; decoder RGB may differ.

[Known palettes](KNOWN_PALETTES.md) defines canonical → exact catalog → CIEDE2000/Hungarian priority, bounded indexed-PLTE association, aliases, and ambiguity. Metadata declarations never bypass pixel validation. The perceptual fallback matches against Pepto's palette and the canonical VICE palette and keeps the closer assignment.

Accepted results own mappings, indices, and masks. Canonical preview and indexed PNG use the same accepted data; clear renderer storage uses index 0, while PNG export alone may reserve transparent entry 16. Retained preparations support review without decoding again. Recognition identifies the source match independently of later edits or UI review status.

## Bitmap Cell Analysis

`C64BitmapAnalyzer` owns per-cell canonical color identities, two-color hires and four-color multicolor limit statistics, horizontal pairing, and shared-background inference. Consumers select the input composite, logical 4x8 or paired 8x8 layout, and optional source-coordinate region whose origin anchors the grid. Edge clipping retains the supplied phase. The result distinguishes a best-estimate background from zero-cost valid candidates and derives multicolor clash rectangles from the same cell facts. Complete cells determine background costs when available; frequency over all analyzed pixels and canonical index provide deterministic ties. Classification, document layer roles, capture geometry, origin search/ranking, and presentation remain consumer policy. The CLI calls `C64BitmapAnalyzer` directly and serializes either a versioned bitmap-report wrapper around the complete analysis or the existing multicolor-report payload containing the background and clash rectangles; library consumers use the bitmap analysis result directly.

## Hardware Bitmap Export

Native bitmap encoding reuses the cell analyzer on full hardware dimensions, preserving canonical identities before calibration or rendering. Hires assigns independent two-color cells; Multicolor requires a valid shared background, local color slots, and paired or logical input. Encoding failures retain source-cell coordinates and reason flags. The immutable result owns bitmap/screen/Color RAM bytes and the background index. The PRG writer adds a fixed BASIC launcher and original literal 6510 viewer, patches mode/border/background parameters, and places payloads at fixed addresses. It has no assembler or external template dependency. Consumers own source composition, transparency resolution, output paths, and UI; CLI check/export commands share the same import and encoding path, with a versioned eligibility report and atomic output on success.

## Related Phases

Equal-size, equally tagged rasters supply alternating whole pixel columns; the even owner supplies an odd-width tail. Adjacent RGBA equality with a bias difference >= 0.02 identifies alignment; inconclusive input leaves ordering to the caller. PNG interlace metadata is unrelated. Empty reconstructed intent fails even if discarded columns contain visible pixels.

General preparation permits different palettes within sixteen combined visible RGBs. Reviewed intent targets are fixed; phase-only colors are recognized or jointly matched into distinct remaining targets in stable RGB/canonical-index order. Both phases share assignments.

Native `prepareMatchingPalettes` and browser `prepareMatchingRelatedPhases` additionally require exactly equal visible decoded RGB sets, ignoring order, counts, and clear pixels. A missing color or one-level difference fails. A full common-palette proposal seeds all mappings; intent edits can displace phase-only colors into remaining slots.

Native consumers own roles, composition, and timing. The browser component accepts phase URLs, detects column roles unless explicitly supplied, and prepares one shared mapping. Inconclusive automatic alignment requires an explicit role. Browser Pixels shows intent; Display alternates phases. The internal controller uses elapsed animation-frame time to skip missed slots by parity. Only playing pairs in Display mode schedule callbacks; Pixels cancels playback while retaining the play preference. Removing the component releases playback resources.

## VICE Renderer

The VICE renderer reproduces VICE 3.10's VIC-II PAL CRT emulation (x64sc, CRT filter, double size) and the window presentation of its GTK3 frontend. VICE's source is the reference for its behavior; the code was written to reproduce VICE's output, and tests compare it with VICE's own frames.

```text
indices → per-line luma and chroma tables (VIC-II model, settings) → 3-tap luma blur and 4-pixel chroma sums
→ PAL delay line and odd-line gain → integer color matrix → picture row and shaded between-line row → 2x RGBA
→ presentation: aspect mode, centered image with inset texture, bicubic filter
```

- Images render at their own size with nothing added or removed. Odd and even raster lines use different chroma tables and gains, so the first row's raster line follows from the size: 384x272 starts on line 16 (normal borders), 408x293 on line 8 (full borders), and anything else on line 51 (the display window, border mode none).
- The CRT filter reads neighbors from VICE's draw buffer, which holds the displayed raster lines back to back: pixels beyond a row's ends are the adjacent rows' pixels from the other end, and the lines around the frame hold index 0, whatever the border color. A frame starting on raster line 0 takes row 0's own sums as the line above.
- The row after the last repeats the last row with the next raster line's tables and gain, using the last row's own sums as its previous-row sums.
- Numerics follow VICE's: `f32` and `f64` where VICE uses them, decimal constants parsed with one correct rounding, 32-bit wrapping integers, channels wrapped to 16 bits, and floor means for interpolated columns.
- Presentation centers an image `W·sx` by `H·sy` device pixels in the view; each image edge samples half a point inside the texture, so at exactly twice the frame size the whole texture covers 1538x1090 device pixels from (-1, -1). The bicubic filter is Mitchell-Netravali with `B = C = 1/3`, applied separably in `f32`. VICE's window opens at its minimum size: the texture's size with the width multiplied by 0.93650794 and rounded up in true mode.
- Outputs are VICE's window at a device scale, one pixel per point by default. VICE filters the frame directly into the device pixels, so at scale 2 every device row samples its own texel position and the half-point inset spreads over twice as many rows; the one-pixel-per-point output enlarged 2x by a compositor instead repeats each row with a 3:1 blend and loses the scanline contrast near the top and bottom, where the inset puts samples between texel rows. Square pixels at 2x are the frame itself only at scale 1.
- VICE rounds its true-aspect window width up to whole points, so the image is up to a point narrower than the window. At one pixel per point no pixel center falls in that slack. At higher device scales the outermost device columns can, as at 2x for 320x200 and 384x272 images, and VICE's own window shows its gray background there. The renderers leave those pixels transparent, so a host's background shows instead; `C64VICEPresentation.present(_:in:)` keeps VICE's gray or black backgrounds for views that stand for VICE's window.
- The CRT filter reaches two pixels to either side and one line up or down, so a multi-screen image renders whole, and any screen-sized part matches VICE's output for that part away from its edges.
- The browser component's VICE renderer is a JavaScript port of the same steps, on the CPU: `Math.fround` for each `f32` operation, `|0` and `Math.imul` for 32-bit integers, and the same presentation. Its output equals the native CPU renderer's byte for byte in Node, Chromium, and WebKit. Canvas `drawImage` scaling is not used for the presentation: it matched VICE's bicubic only when Chromium enlarged the frame, and WebKit filters more softly.
- Where the browser has WebGL 2, the component draws VICE's Display frames with it, in the Metal renderer's three passes as fragment shaders: channel rows into a signed 16-bit integer texture, the double-size frame into an unsigned 8-bit one, and the presentation into the drawing buffer. The integer passes wrap through unsigned arithmetic and write out arithmetic right shifts, as the Metal kernels do; textures are read with `texelFetch` only, and samplers are declared `highp`, since GLSL ES defaults them to low precision. The presentation takes the CPU's bicubic taps and unit weights as float textures and sums in the CPU's order. GLSL ES has no way to turn contraction off, and ANGLE's Metal backend compiles with fast math, which fused and reassociated even a multiplication by a uniform one, so each product passes through `floatBitsToUint` and an exclusive or with a uniform zero, which a compiler cannot see through. Rounding to bytes is written out as round half away from zero.
- Browsers allow only a few live WebGL contexts, so one context serves every element in the page. Its canvas only grows; each frame is drawn into its bottom-left corner and copied with `drawImage` into the element's own 2D canvas, so the public canvas stays a 2D canvas, and a lost context leaves the last frame in place. The first VICE draw creates the context and draws a 24x13 image that uses every index on both line parities, with settings away from the defaults on the 6569R1, at 3x, at 2x on two device pixels per point, and at 2x without aspect correction, and compares each with the CPU's output byte for byte. Any difference, a missing or lost context, a failed shader compile, or a frame beyond `MAX_TEXTURE_SIZE` or `MAX_VIEWPORT_DIMS` leaves the CPU to draw. Readback and rendered export always come from the CPU, which renders the CRT frame and presents it when first read. `state.display.accelerated` reports which path drew the visible frame; the controller's `webgl: false` option keeps VICE on the CPU.
- The element's `frameSize` gives the visible frame's size in CSS pixels, the size readback reports, without the CPU rendering readback would cost when WebGL drew the frame.
- The component draws VICE's Display frames at the window's device pixel ratio rounded to a whole number, as VICE's window scales are, and redraws when the ratio changes. The canvas then holds that many pixels per CSS pixel; the element takes the frame's CSS width as its intrinsic width through inline-size containment, so the canvas maps one to one onto device pixels while page CSS can still size the element. Readback and rendered export keep one pixel per CSS pixel, presented from the same CRT frame when first read. A device-scaled canvas beyond the output limits falls back to one pixel per CSS pixel. Pixels mode is unaffected.
- The Metal renderer runs the same steps as three compute passes: channel rows, the double-size frame, and the presentation, which filters each output pixel's four frame rows horizontally and then the results vertically, in the CPU's order. It wraps 32-bit integers through unsigned arithmetic, writes out arithmetic right shifts, takes the settings' tables as bytes at encoding, and compiles with safe math and floating-point contraction off, so its output equals the CPU's byte for byte.

Intentional differences from VICE:

| VICE | C64DisplayKit |
|---|---|
| Nearest, linear, and bicubic presentation filters | Bicubic only, VICE's default |
| Off, custom, and true aspect modes | Off and true; no custom aspect ratio |
| Normal, full, debug, and none border modes | No border mode: images render at their own size, with VICE's raster lines for 384x272 and 408x293 screenshots and the display window's for everything else |
| Shows one screen of a larger image at a time | Renders an image larger than the full-border screen whole, at one vertical alignment |
| Presentation on the GPU | Presentation on the CPU, in Metal, or in the browser in JavaScript or WebGL, identical to each other and within 1 per channel of VICE's window on an Apple GPU |
| Gray window background in the slack around the image | Transparent in renderer outputs; VICE's backgrounds for `present(_:in:)` |

VICE's reference frames, the large test images, and `renderer-vectors.json`, which pins the outputs and palettes both the native and JavaScript renderers must produce, are test resources, not runtime resources. [Testing](TESTING.md#vice-renderer) describes the checks.

## Metal Sessions

`C64MetalRenderer` compiles both renderers' pipelines once. A `C64MetalSession` serves one image size and builds each renderer's resources the first time that renderer draws. Both renderers compute into buffers and copy the result into the destination texture with a blit, so drawables need `framebufferOnly` off. The destination's format and size are checked before anything is encoded.

Buffers the CPU writes for a render, the indices for both renderers and Colodore's palette and signal rows, live in a pool of slots. Each encode takes a free slot, or makes one when all are in flight, and the command buffer's completed handler returns it, so encoding never waits for the GPU and never rewrites a buffer an earlier frame still reads. Colodore's slots keep the settings they last held and rewrite their palette and signal rows only when the settings differ. Buffers only the GPU writes, such as signal planes, the double-size frame, and output buffers, are shared by a session's renders; Metal's hazard tracking orders their use across command buffers on one queue. VICE's settings tables are copied into the command stream as bytes at encoding.

## Resources And Distribution

Native shaders belong to the package bundle and compile when a `C64MetalRenderer` is created; pipelines and sessions are reused. Test artwork is separate from runtime resources. The JavaScript source entry is `JavaScript/src/component.js`; supporting modules live under `src/internal/`. The build bundles and minifies its dependency graph into `dist/c64-display.js`, preserving the VICE credit. The package exports only that component entry and includes the bundle, package metadata, README, and license. Generated palette tables require no runtime JSON, checkout, or fetch. Source, tests, build tools, reference HTML, fixtures, examples, engines, and verification tools are excluded from the runtime archive.
