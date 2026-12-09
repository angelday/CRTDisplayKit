# Architecture

## Public Layers And Ownership

```text
PNG → C64 art? → preparation → proposed/edited mapping → accepted indices/mask → CRTPicture.c64 → renderer
             └→ RGB pixels + pixel aspect ─────────────────────────────────────→ CRTPicture.rgb → renderer
```

CRTDisplayKit puts RGB pixel art on an emulated CRT, C64 art first. The repository holds the Swift package, its command-line tool, the `<crt-display>` web component, and the products built on them: CRT View, the Safari extension in `SafariExtension/`, and later an Aseprite extension and a website. Other apps are consumers of the package and the component; the repository names none of them, and products reach them only through public, generic hooks.

The JavaScript package exposes only the web component; its renderer, controller, import, PNG, and configuration modules are internal. Core import/rendering has no UI, network loading, or scheduling. Native consumers own documents, review, file selection, cameras, galleries, and clocks. Browser PNG adapters own decoder scratch/URLs; the controller owns source replacement/playback; the component adds URL loading, attributes, readiness, connection cleanup, and an opt-in inspector. Pages own surrounding controls and downloads. See [Swift](../USAGE.md) and [JavaScript](../JavaScript/README.md) APIs.

## Consumer Boundary

The native public surface follows the pipeline. `CRTPicture` is the renderers' input: C64 art as accepted indices, or a `CRTRGBImage` in its own colors with a `CRTPixelAspect`. `CRTPicture(data:)` decides between them by the C64-art rule, at most sixteen visible C64 colors with binary alpha, and C64 import alone produces accepted indices and a transparency mask for review. `CRTRenderer` names the renderer with its settings and answers output sizes, display palettes, and renders to RGBA bytes; a picture's `defaultRenderer` is VICE for C64 art and CRT-Geom Deluxe for RGB. Both renderers run on the CPU and in Metal. Both renderers draw both kinds of picture. `CRTMetalRenderer` and its sessions can draw either renderer, and either kind of picture, into textures. Export writes indexed PNGs with a chosen palette and sRGB-tagged rendered images. The renderer implementations and resources are internal.

Rendering stops at pixels and textures. The library creates no views, windows, or layers, schedules no draws, keeps no caches across images, composites no layers, and presents no review. A native host owns:

- Views: the Metal layer, its sRGB tag, its size in points, and its drawable size from the backing scale.
- Time: when to draw, animation timelines, and laced alternation.
- Caches: which sessions and rendered images to keep for its documents.
- Documents: layers, compositing, overlays, and file formats beyond indexed PNG.
- C64 formats: bitmap mode rules such as cell color limits, clashes, and backgrounds, and hardware bitmap or executable export.
- Interface: settings controls and their mapping to renderer settings, import review, and error wording.

Renderer outputs and palettes are sRGB-encoded RGBA8, and the renderer applies no color management. `CRTRenderedImage.cgImage()` tags rendered output sRGB; Metal hosts tag their layers. The web component is the exception to the boundary: it owns its canvas, playback, and lifecycle.

## Pixel Aspect

An RGB picture carries its pixel aspect, the width over the height of one of its pixels on the machine that drew it, from 0.25 to 4. The presets derive from BT.601's square-pixel sampling rates, 7.375 MHz for PAL and 6 3/22 MHz for NTSC, divided by the machine's pixel clock; VGA's is 320x200 on a 4:3 screen. C64 art always uses VICE's 0.93650794. Presentation outputs apply the aspect as VICE's true aspect mode does: the window is `ceil(width * scale * aspect)` by `height * scale`. A square picture presents with the aspect off, so its presentation equals its square-pixel output. Square-pixel outputs keep the stored proportions. Both renderers use the same geometry, so a picture keeps its size when the renderer changes.

## CRT-Geom Deluxe

The native renderer adapts MAME 0.289's CRT-Geom Deluxe preset, in Metal and on the CPU. `CRTGeomDeluxeSettings` exposes its curvature, a function constant that selects the curved or flat final pipeline, and nine of the preset's sliders, which reach the passes as clamped parameters copied into the command stream at encoding: the blur width sets the halation Gaussian's taps, the CRT gamma reaches the phosphor and blur passes, and the rest reach the final pass. The other sliders keep the preset's values as shader constants. The renderer expands indices to RGB through the canonical C64 palette on the GPU and uses the same window and square-pixel geometry as VICE, with the picture's pixel aspect. `CRTRGBImage` supplies a premultiplied sRGB raster instead, copied into the same source-sized input texture, so an RGB picture takes the same passes and geometry.

Three color sliders recolor the picture before the passes, on the CPU for both backends, so CPU and Metal start from the same bytes. MAME applies screen brightness and contrast to every screen before its shader chain, through a per-channel table of `(value * contrast) + brightness - 1`, clamped and truncated to a byte (`apply_brightness_contrast_gamma` in `rendutil.h`, at its default gamma of 1), with the sliders held in thousandths. Saturation follows MAME's HLSL color pass (`fs_saturation`), which mixes each color with its Rec. 601 luma, and is rounded to a byte as a texture would keep it. C64 art takes the adjustment through its sixteen palette colors, which are also the renderer's `displayPalette`; an RGB picture takes it per pixel. At the defaults the adjustment is skipped, as MAME skips its table. [MAME screen adjustment](https://github.com/mamedev/mame/blob/mame0289/src/emu/rendutil.h) It is the default renderer for RGB pictures, in the library and the CLI. [MAME Deluxe preset](https://github.com/mamedev/mame/blob/mame0289/bgfx/chains/crt-geom-deluxe.json)

The shared Metal passes prepare source-sized textures with the low-pass response, steady-state phosphor color, and a separable Gaussian blur for halation. 8x8 reductions estimate image brightness for raster bloom; each sums its block's bytes as integers and rounds half to even, so the result does not depend on the order of floating-point sums. The final pass warps the sample coordinates for the curved tube, combines three scanlines with the glow, and applies the two-pixel aperture mask and sRGB transfer.

`CRTRenderer.render` draws the same passes on the CPU, as the reference for the shaders: in the same order, in single precision, with every working image rounded to eight bits per channel as the GPU's textures are, and with each fragment's `fwidth` taken from its neighbors in a 2x2 quad. The GPU differs only where its approximate math or texture filtering rounds a channel the other way, and where a pixel center lies within rounding of one of the final pass's own steps. Those steps come from summing the three scanlines nearest the sample, so a fourth enters and the farthest leaves as the sample crosses a source row; with the preset's narrow beam the farthest one contributes nothing visible. The CPU renderer uses no Metal, and its filter taps and reduction gains come from the same code as the shaders'.

## Browser Display

Both browser modes use the same output choices, `2x` and `3x` with `3x` the default, and independent `aspectCorrection` control (default `true`). Geometry is shared so switching between laced playback and reconstructed intent preserves dimensions: both modes use VICE's window geometry, and disabling correction uses source dimensions multiplied by the scale. Pixels converts indices directly through VICE's CRT-off palette for the current settings and samples at output-pixel centers with nearest-neighbor scaling, preserving binary transparency and bypassing spatial CRT processing. Display draws VICE's CRT frame. Canonical import identities and indexed export use the frozen VICE 3.10 8565 factory palette, which VICE's default settings reproduce. Canvas dimensions, readback, and rendered PNG export follow the selected scale and palette settings; indexed PNG export retains source dimensions and canonical colors. Both modes validate VICE's window size against the canvas limits before committing a frame.

VICE defaults to its factory settings, with 125% color and contrast. The component's settings are VICE's, named with a `vice` prefix, and `chipRevision`, which selects VICE's 8565 or 6569R1. The controller holds them in VICE's dialog units, converts them to resource integers at render time, and redraws only for changes to them and, for Display frames, the device scale.

The component's `displayPalette` property exposes a snapshot of VICE's calibrated sRGB palette for the current settings, the palette Pixels mode uses. Its `sourcePalette` property gives the visible image's own color for each index it uses, read from the controller's accepted mappings, so a page can show the source's colors in the order the display draws them.

## Frames And Readback

The controller renders a changed frame once and caches one still frame or two phase frames, which playback and repeated reads reuse without rendering again. Readback and rendered export come from the CPU's frame, rendered when first requested, so they never depend on a graphics driver. Disposal retains the stable output canvas and its last pixels.

## Preparation, Recognition, And Acceptance

Preparation owns decoded RGBA, validates dimensions/limits/binary alpha and <= 16 visible colors, orders source colors, and proposes distinct C64 targets. Empty visible images fail. Native decoding preserves NSImage → TIFF → Core Image → DeviceRGB; the browser uses its decoder and sRGB Canvas. Equivalent raw data must match; decoder RGB may differ.

[Known palettes](KNOWN_PALETTES.md) defines canonical → exact catalog → CIEDE2000/Hungarian priority, bounded indexed-PLTE association, aliases, and ambiguity. Metadata declarations never bypass pixel validation. The perceptual fallback matches against Pepto's palette, read from the catalog's `pepto-default` entry, and the canonical VICE palette and keeps the closer assignment.

Accepted results own mappings, indices, and masks. Canonical preview and indexed PNG use the same accepted data; clear renderer storage uses index 0, while PNG export alone may reserve transparent entry 16. Retained preparations support review without decoding again. Recognition identifies the source match independently of later edits or UI review status.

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
- An RGB picture enters at the per-entry tables: each distinct color becomes an entry whose luma and chroma invert VICE's CRT-off conversion at its factory contrast and saturation, so the pixel is read as a color of the canonical palette's space. The entries then scale with the settings as the measured colors do, and everything after the tables is shared. Odd lines get the same chroma as even lines, the VIC-II model is not used, and black equals index 0's signal. The CPU deduplicates the picture's colors into tables; Metal computes each pixel's signal in the channel kernel from coefficients in float arithmetic with contraction off, and matches the CPU byte for byte.
- The CRT filter reads neighbors from VICE's draw buffer, which holds the displayed raster lines back to back: pixels beyond a row's ends are the adjacent rows' pixels from the other end, and the lines around the frame hold index 0, whatever the border color. A frame starting on raster line 0 takes row 0's own sums as the line above.
- The row after the last repeats the last row with the next raster line's tables and gain, using the last row's own sums as its previous-row sums.
- Numerics follow VICE's: `f32` and `f64` where VICE uses them, decimal constants parsed with one correct rounding, 32-bit wrapping integers, channels wrapped to 16 bits, and floor means for interpolated columns.
- Presentation centers an image `W·sx` by `H·sy` device pixels in the view; each image edge samples half a point inside the texture, so at exactly twice the frame size the whole texture covers 1538x1090 device pixels from (-1, -1). The bicubic filter is Mitchell-Netravali with `B = C = 1/3`, applied separably in `f32`. VICE's window opens at its minimum size: the texture's size with the width multiplied by 0.93650794, or an RGB picture's pixel aspect, and rounded up in true mode. An RGB picture with square pixels presents with the aspect off.
- Outputs are VICE's window at a device scale, one pixel per point by default. VICE filters the frame directly into the device pixels, so at scale 2 every device row samples its own texel position and the half-point inset spreads over twice as many rows; the one-pixel-per-point output enlarged 2x by a compositor instead repeats each row with a 3:1 blend and loses the scanline contrast near the top and bottom, where the inset puts samples between texel rows. Square pixels at 2x are the frame itself only at scale 1.
- VICE rounds its true-aspect window width up to whole points, so the image is up to a point narrower than the window. At one pixel per point no pixel center falls in that slack. At higher device scales the outermost device columns can, as at 2x for 320x200 and 384x272 images, and VICE's own window shows its gray background there. The renderers leave those pixels transparent, so a host's background shows instead; `VICEPresentation.present(_:in:)` keeps VICE's gray or black backgrounds for views that stand for VICE's window.
- The CRT filter reaches two pixels to either side and one line up or down, so a multi-screen image renders whole, and any screen-sized part matches VICE's output for that part away from its edges.
- The browser component's VICE renderer is a JavaScript port of the same steps, on the CPU: `Math.fround` for each `f32` operation, `|0` and `Math.imul` for 32-bit integers, and the same presentation. Its output equals the native CPU renderer's byte for byte in Node, Chromium, and WebKit. Canvas `drawImage` scaling is not used for the presentation: it matched VICE's bicubic only when Chromium enlarged the frame, and WebKit filters more softly.
- Where the browser has WebGL 2, the component draws VICE's Display frames with it, in the Metal renderer's three passes as fragment shaders: channel rows into a signed 16-bit integer texture, the double-size frame into an unsigned 8-bit one, and the presentation into the drawing buffer. The integer passes wrap through unsigned arithmetic and write out arithmetic right shifts, as the Metal kernels do; textures are read with `texelFetch` only, and samplers are declared `highp`, since GLSL ES defaults them to low precision. The presentation takes the CPU's bicubic taps and unit weights as float textures and sums in the CPU's order. GLSL ES has no way to turn contraction off, and ANGLE's Metal backend compiles with fast math, which fused and reassociated even a multiplication by a uniform one, so each product passes through `floatBitsToUint` and an exclusive or with a uniform zero, which a compiler cannot see through. Rounding to bytes is written out as round half away from zero.
- Browsers allow only a few live WebGL contexts, so one context serves every element in the page. Its canvas only grows; each frame is drawn into its bottom-left corner and copied with `drawImage` into the element's own 2D canvas, so the public canvas stays a 2D canvas, and a lost context leaves the last frame in place. The first VICE draw creates the context and draws a 24x13 image that uses every index on both line parities, with settings away from the defaults on the 6569R1, at 3x, at 2x on two device pixels per point, and at 2x without aspect correction, and compares each with the CPU's output byte for byte. Any difference, a missing or lost context, a failed shader compile, or a frame beyond `MAX_TEXTURE_SIZE` or `MAX_VIEWPORT_DIMS` leaves the CPU to draw. Readback and rendered export always come from the CPU, which renders the CRT frame and presents it when first read. `state.display.accelerated` reports which path drew the visible frame; the controller's `webgl: false` option keeps VICE on the CPU.
- The element's `frameSize` gives the visible frame's size in CSS pixels, the size readback reports, without the CPU rendering readback would cost when WebGL drew the frame.
- The component draws VICE's Display frames at the window's device pixel ratio rounded to a whole number, as VICE's window scales are, and redraws when the ratio changes. The canvas then holds that many pixels per CSS pixel; the element takes the frame's CSS width as its intrinsic width through inline-size containment, so the canvas maps one to one onto device pixels while page CSS can still size the element. Readback and rendered export keep one pixel per CSS pixel, presented from the same CRT frame when first read. A device-scaled canvas beyond the output limits falls back to one pixel per CSS pixel. Pixels mode is unaffected.
- The Metal renderer runs the same steps as three compute passes: channel rows, the double-size frame, and the presentation, which filters each output pixel's four frame rows horizontally and then the results vertically, in the CPU's order. It wraps 32-bit integers through unsigned arithmetic, writes out arithmetic right shifts, takes the settings' tables as bytes at encoding, and compiles with safe math and floating-point contraction off, so its output equals the CPU's byte for byte.

Intentional differences from VICE:

| VICE | CRTDisplayKit |
|---|---|
| Nearest, linear, and bicubic presentation filters | Bicubic only, VICE's default |
| Off, custom, and true aspect modes | Off and true; true uses an RGB picture's pixel aspect in place of the C64's |
| Normal, full, debug, and none border modes | No border mode: images render at their own size, with VICE's raster lines for 384x272 and 408x293 screenshots and the display window's for everything else |
| Shows one screen of a larger image at a time | Renders an image larger than the full-border screen whole, at one vertical alignment |
| Presentation on the GPU | Presentation on the CPU, in Metal, or in the browser in JavaScript or WebGL, identical to each other and within 1 per channel of VICE's window on an Apple GPU |
| Gray window background in the slack around the image | Transparent in renderer outputs; VICE's backgrounds for `present(_:in:)` |

VICE's reference frames, the large test images, and `renderer-vectors.json`, which pins the outputs and palettes both the native and JavaScript renderers must produce, are test resources, not runtime resources. [Testing](TESTING.md#vice-renderer) describes the checks.

## Metal Sessions

`CRTMetalRenderer` compiles its pipelines once. A `CRTMetalSession` serves one image size and builds each renderer's working resources the first time it draws with that renderer. The session copies the result from VICE's buffer or CRT-Geom Deluxe's render target into the destination texture with a blit, so drawables need `framebufferOnly` off. Each renderer checks the destination's format and size before drawing.

The indices or RGB pixels the CPU writes for a render live in a pool of slots. Each encode takes a free slot, or makes one when all are in flight, and the command buffer's completed handler returns it, so encoding never waits for the GPU and never rewrites a buffer an earlier frame still reads. Buffers only the GPU writes, such as the channel rows, the double-size frame, and output buffers, are shared by a session's renders; Metal's hazard tracking orders their use across command buffers on one queue. The settings' tables are copied into the command stream as bytes at encoding.

## CRT View

CRT View is a Safari Web Extension in an app of its own. Its content scripts find artwork on supported sites, its background script fetches PNGs the page cannot read, and a committed classic-script build of `<crt-display>` renders them in the page's own world. The app only registers the extension and reports its state. The extension knows no other app: an **Inspect** link appears when LaunchServices finds an app for the `crtview-inspect` URL scheme, which the extension's native handler reports with the app's name, and the link carries only the site and the artwork's id. [Its README](../SafariExtension/README.md) covers the sites, the two JavaScript worlds, fetching, and releases.

## Resources And Distribution

Native shaders belong to the package bundle and compile when a `CRTMetalRenderer` is created; pipelines and sessions are reused. Test artwork is separate from runtime resources. The JavaScript source entry is `JavaScript/src/component.js`; supporting modules live under `src/internal/`. The build bundles and minifies its dependency graph into `dist/crt-display.js`, preserving the VICE credit. The package exports only that component entry and includes the bundle, package metadata, README, and license. Generated palette tables require no runtime JSON, checkout, or fetch. Source, tests, build tools, fixtures, examples, engines, and verification tools are excluded from the runtime archive. CRT View carries its own copy of the bundle, built as a classic script by `Scripts/crt-display-component.sh`, whose banner stamp lets its Xcode build warn when the JavaScript has moved past it.
