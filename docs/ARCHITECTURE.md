# Architecture

## Public Layers And Ownership

```text
PNG/RGBA → preparation → proposed/edited mapping → accepted indices/mask → renderer
```

The JavaScript package exposes only the web component; its renderer, controller, import, PNG, and configuration modules are internal. Core import/rendering has no UI, network loading, or scheduling. Native consumers own documents, review, file selection, cameras, galleries, and clocks. Browser PNG adapters own decoder scratch/URLs; convenience rendering commits one frame; the controller owns source replacement/playback; the component adds URL loading, attributes, readiness, and connection cleanup. Pages own controls and downloads. See [Swift](../USAGE.md) and [JavaScript](../JavaScript/README.md) APIs.

## Display Pipeline

```text
indices → VIC-II luma/chroma → byte-buffered signal planes → chroma resampling/delay
→ gamma/RGB reconstruction → presentation scaling + separately scaled scanline mask
```

Numerical invariants:

- Luma is quantized before RGB reconstruction; scanlines use separate raw palette luma.
- Preserve chroma sampling, edges, compositing, gamma/clamp order, and rounding. Canvas uses actual `drawImage` resampling/self-copy blending; arithmetic substitutes need pixel evidence.
- Defaults disable Hanover bars and use full-chroma delay; Pepto reference captures enable Hanover bars and U-only 1084 delay.
- Presentation at scale `s` is `round(width * s * 15 / 16)` by `(height - 1) * s + 1`, including the original crop/stretch. Odd-width chroma uses `max(1, floor(width / 2))`.

The browser renderer implements only the VIC-II pipeline analyzed from the pinned original HTML, excluding page/gallery/UI dependencies and other-chip branches. Variable geometry is a project extension.

Both browser modes use the same output choices, `3x` default, and independent `aspectCorrection` control (default `true`). Geometry is shared so switching between laced playback and reconstructed intent preserves dimensions. Disabling correction uses source dimensions multiplied by the scale in either mode. Brightness, contrast, saturation, and VIC-II revision share the Colodore palette calculation. Pixels converts indices directly through that RGB palette and samples at output-pixel centers with nearest-neighbor scaling, preserving binary transparency and bypassing spatial CRT processing. Display retains its existing filtering and scanline order at the selected geometry. Default settings reproduce the canonical palette. `signal-rgb` retains source dimensions in either mode. Canvas dimensions, readback, and rendered PNG export follow the selected scale and palette settings; indexed PNG export retains source dimensions and canonical colors. Both modes validate corrected or square output limits before committing a frame.

## Canvas Allocation And Readback

Drawing-oriented contexts use `willReadFrequently: false`. Readback-oriented allocation and repeated reads can alter interpolation; original/port comparisons must use matching hints/history. Capture once per render and return owned cached snapshots.

The controller generates changed frames with fresh renderer cores, then caches one still frame or two phase frames. Reusing a core across long parameter sequences produced a one-level Chromium difference; scratch reuse requires pixel/lifecycle verification. Disposal retains the stable output canvas and its last pixels.

The independent oracle checks the archived hash and runs the unchanged inline script in an isolated realm with canvases and a ready shim. It bypasses startup/external fetches. Geometry probes alter globals, never archived function bodies. [Testing](TESTING.md#browser-compatibility) separates source parity from historical captures.

## Preparation, Recognition, And Acceptance

Preparation owns decoded RGBA, validates dimensions/limits/binary alpha and <= 16 visible colors, orders source colors, and proposes distinct C64 targets. Empty visible images fail. Native decoding preserves NSImage → TIFF → Core Image → DeviceRGB; the browser uses its decoder and sRGB Canvas. Equivalent raw data must match; decoder RGB may differ.

[Known palettes](KNOWN_PALETTES.md) defines canonical → exact catalog → CIEDE2000/Hungarian priority, bounded indexed-PLTE association, aliases, and ambiguity. Metadata declarations never bypass pixel validation. There is no quantization, calibration fitting, or black matte.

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

## Resources And Distribution

Native shaders belong to the package bundle and compile on renderer initialization; pipelines/sessions are reused. Test artwork is separate from runtime resources. The JavaScript source entry is `JavaScript/src/component.js`; supporting modules live under `src/internal/`. The build bundles and minifies its dependency graph into `dist/c64-display.js`, preserving the Colodore credit. The package exports only that component entry and includes the bundle, package metadata, README, and license. Generated palette tables require no runtime JSON, checkout, or fetch. Source, tests, build tools, reference HTML, fixtures, examples, engines, and verification tools are excluded from the runtime archive.
