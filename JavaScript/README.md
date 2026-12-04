# C64DisplayKit JavaScript Module

Display Commodore 64 PNG artwork on a webpage with `<c64-display>`. The component maps input colors to the C64's sixteen color indices and renders them with the PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10 or Pepto's [Colodore](https://www.colodore.com/) model. It supports still images, laced playback, reconstructed pixels, picture controls, and PNG export.

`c64-display.js` is a minified, self-contained ES module. Rendering, palette data, image loading, and playback are included; there are no additional runtime libraries or palette files to load. Your artwork stays separate.

## Quick Start

Place `c64-display.js` beside your page and serve both over HTTP:

```html
<c64-display src="./artwork.png" output="2x"></c64-display>

<script type="module">
  import "./c64-display.js";
</script>
```

Importing the module registers `<c64-display>` automatically. With the package installed, the equivalent import is `import "@c64displaykit/canvas"`. The package is not yet published to a registry.

Relative image URLs resolve against the page's base URL. Images on another origin must allow access through CORS. The browser needs ES modules, custom elements, and Canvas 2D.

## Module Exports

| Export | Description |
|---|---|
| `C64DisplayElement` | The registered custom element class. It is `null` when imported without a browser DOM, such as during server rendering. |
| `registerC64Display()` | Registers the component and returns its class. Repeated calls reuse a compatible registration. Requires a browser. |

There is no default export. A side-effect import, as in the quick start, is sufficient. Rendering, mapping, PNG, and playback helpers are implementation details and are not separately exported.

## Version And Builds

The element class reports the C64DisplayKit version it was built from as a static property, so a page can read it without importing the module itself:

```js
customElements.get("c64-display").version; // "0.3.0"
```

The package has a single version shared with the Swift library; see [Versioning](../README.md#versioning). Unbundled source, which only the package's own tests load, reports `"source"`.

`npm run build` writes the ES module to `dist/c64-display.js`. `node scripts/build.mjs` takes `--outfile=/absolute/path.js` to write elsewhere and `--format=iife` for a classic script, which registers `<c64-display>` when it runs, for contexts that cannot load modules. Both formats begin with a banner naming the version and the commit they were built from, as in `// C64DisplayKit 0.3.0 (3f6a7f7)`, with `, modified` when built from uncommitted changes, followed by the Colodore and VICE credits.

## Images And Color Mapping

Use `src` for a PNG URL, or assign a local `File`, `Blob`, `Uint8Array`, or `ArrayBuffer` containing PNG bytes to `image`:

```html
<input id="file" type="file" accept="image/png">
<c64-display id="picture" output="2x"></c64-display>

<script type="module">
  import "./c64-display.js";

  const picture = document.querySelector("#picture");
  document.querySelector("#file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    picture.image = file;
    try {
      await picture.ready;
    } catch (error) {
      console.error(error.domain, error.code);
    }
  });
</script>
```

You can also assign `{width, height, rgba}`. `rgba` must be a `Uint8Array` or `Uint8ClampedArray` containing tightly packed RGBA bytes, starting at the top-left pixel. The default interpretation is straight alpha and sRGB. Local input is processed in the browser and is not uploaded.

Images retain their original dimensions and must contain at most sixteen visible colors. Alpha must be either fully opaque or fully transparent; partially transparent and fully clear images are rejected. No quantization or resizing is performed during import. Exact canonical colors take priority, followed by known palette recognition and then a perceptual mapping proposal, which the component accepts automatically.

Input and output are limited to 16,384 pixels per side and 16,777,216 pixels in total. Rendering also needs intermediate surfaces within those limits, so a large input may not fit the requested output.

## Renderers

`renderer` selects how the artwork is drawn. `vice`, the default, shows it as VICE 3.10 does: its PAL CRT filter at double size, presented with the bicubic filter of VICE's GTK3 window. Its output equals the native `C64VICERenderer`'s byte for byte, in every browser. `colodore` uses Pepto's display model.

```html
<c64-display src="./artwork.png" renderer="colodore"></c64-display>
```

Each renderer has its own settings, whose names start with the renderer's name, and keeps them while the other renderer is selected: `colodore-brightness` changes nothing while VICE is drawing. `chip-revision` applies to both; VICE uses its 8565 for `vicii-normal` and its 6569R1 for `vicii-first`. VICE's settings use the units its settings dialog shows, so values can be copied from VICE, and they default to VICE's own.

VICE renders its CRT only at double size. `2x` is VICE's window at double size and `3x` the same frame enlarged with VICE's bicubic filter: for a 320x200 image, 600x400 and 900x600 with aspect correction, or 640x400 and 960x600 without. A 384x272 or 408x293 image is drawn as VICE's normal-border or full-border screen, which decides which rows fall on odd raster lines; any other size starts on the display window's first line. VICE has no `signal-rgb` output. Choosing it while VICE is selected, or choosing VICE while it is the output, reports `controller/unsupportedOutput` and keeps the previous value.

VICE renders in JavaScript on the CPU. A still image renders once per change, and a laced pair once per phase.

On a high-density display, VICE draws Display mode at the device pixel ratio, rounded to a whole number: VICE filters its frame directly into the display's pixels, so its window on a Retina display is not the standard-density window enlarged. The canvas then holds that many pixels per CSS pixel, 1200x800 for a 320x200 image at `2x` on a ratio-2 display, while the element keeps the 600x400 CSS size. The component redraws when the ratio changes, for example when the window moves to another display or the page is zoomed, with a `render` event whose reason is `devicePixelRatio`. Readback and rendered export keep one pixel per CSS pixel, so they do not depend on the display. Colodore and Pixels mode always draw one pixel per CSS pixel. VICE's window can be up to a CSS pixel wider than the image; at `2x` on a high-density display, the canvas's outermost device-pixel columns can fall outside the image, where VICE shows its gray window background, and the component leaves them transparent so `--c64-display-background` or the page shows there.

## Laced Artwork And Pixel View

Supply two related phase images instead of `src`:

```html
<c64-display
  src-a="./phase-a.png"
  src-b="./phase-b.png"
  output="2x">
</c64-display>
```

Both phases must have matching dimensions, valid image data, and at most sixteen distinct visible colors across the pair. The component shares one color mapping between them, detects which phase supplies the even columns, and alternates the images automatically. Inconclusive alignment requires `even-column-phase="phaseA"` or `"phaseB"`.

The default phase duration is 20 ms: a nominal 50 phase slots per second, or 40 ms for a complete A/B cycle. Browser scheduling and display refresh determine the visible timing; missed slots are skipped rather than queued.

Set `mode="pixels"` to show sharp pixels with the same scale and aspect correction as Display mode. For a laced pair, this shows the static reconstructed intent. Pixels mode uses the selected renderer's palette, adjusted by its brightness, contrast, and saturation, VICE's tint and gamma, and the chip revision. Spatial CRT effects apply only to `mode="display"`.

```html
<c64-display
  src-a="./phase-a.png"
  src-b="./phase-b.png"
  mode="pixels"
  output="2x">
</c64-display>
```

`output` selects the scale in both modes and defaults to `3x`. Pixel view uses nearest-neighbor sampling without blending colors. Its colors are the selected renderer's palette, adjusted by the picture controls. In this example, a 384x272 reconstruction produces a 720x544 canvas with the default aspect correction, or 720x543 with Colodore. Set `aspect-correction="false"` for square pixels at 768x544 with either renderer.

## Attributes And Matching Properties

| HTML attribute | JavaScript property | Values | Default |
|---|---|---|---|
| `src` | `src` | PNG URL | No source |
| `src-a`, `src-b` | `srcA`, `srcB` | Laced phase PNG URLs; both required | No source |
| `even-column-phase` | `evenColumnPhase` | `auto`, `phaseA`, `phaseB` | `auto` |
| `renderer` | `renderer` | `vice`, `colodore` | `vice` |
| `alt` | `alt` | Accessible image label; empty marks it decorative | Canvas label: "C64 artwork" |
| `output` | `output` | `2x`, `3x`; with Colodore also `signal-rgb` | `3x` |
| `mode` | `mode` | `display`, `pixels` | `display` |
| `aspect-correction` | `aspectCorrection` | Boolean | `true` |
| `playing` | `playing` | Boolean | `true` |

Each renderer's settings carry its name. The chip revision applies to both.

| HTML attribute | JavaScript property | Values | Default |
|---|---|---|---|
| `chip-revision` | `chipRevision` | `vicii-normal` for later revisions, `vicii-first` for the first revision; VICE uses its 8565 and 6569R1 | `vicii-normal` |

### Colodore Settings

The Colodore settings use the archived Colodore settings with Hanover bars off by default.

| HTML attribute | JavaScript property | Values | Default |
|---|---|---|---|
| `colodore-brightness` | `colodoreBrightness` | Number from 0 through 100 | `50` |
| `colodore-contrast` | `colodoreContrast` | Number from 0 through 100 | `100` |
| `colodore-saturation` | `colodoreSaturation` | Number from 0 through 100 | `50` |
| `colodore-scanlines` | `colodoreScanLines` | Boolean | `true` |
| `colodore-chroma-subsampling` | `colodoreChromaSubsampling` | Boolean; reduced color resolution creates color bleed | `true` |
| `colodore-hanover-bars` | `colodoreHanoverBars` | Boolean; alternating-line color effects | `false` |
| `colodore-delay-line` | `colodoreDelayLine` | Boolean; PAL color smoothing | `true` |
| `colodore-delay-type` | `colodoreDelayType` | `full-chroma`, `u-only-1084` | `u-only-1084` |

Brightness, contrast, and saturation apply in both modes. Scanlines, chroma subsampling, Hanover bars, and delay-line filtering apply only in Display mode.

### VICE Settings

| HTML attribute | JavaScript property | Values | Default |
|---|---|---|---|
| `vice-brightness` | `viceBrightness` | Percent from 0 through 200 | `100` |
| `vice-contrast` | `viceContrast` | Percent from 0 through 200 | `125` |
| `vice-saturation` | `viceSaturation` | Percent from 0 through 200 | `125` |
| `vice-tint` | `viceTint` | Percent from -25 through 25 | `0` |
| `vice-gamma` | `viceGamma` | Number from 0 through 4 | `1` |
| `vice-blur` | `viceBlur` | Percent from 0 through 100 | `50` |
| `vice-scanline-shade` | `viceScanlineShade` | Percent from 0 through 100; the brightness of the lines between scanlines | `75` |
| `vice-odd-line-offset` | `viceOddLineOffset` | Percent from -50 through 50 | `-12.5` |
| `vice-u-only-delay-line` | `viceUOnlyDelayLine` | Boolean; the 1084 monitor's U-only delay line instead of the full PAL delay line | `false` |

VICE's configuration stores these as integers, such as 1250 for 125% contrast and 908 for a tint of -2.3%; a value between two of those steps rounds to the nearer. Brightness, contrast, saturation, tint, and gamma apply in both modes. Blur, scanline shade, the odd-line offset, and the delay line apply only in Display mode. VICE's odd-line phase is left out because it has no effect in VICE's color model.

Boolean attributes accept bare/empty, `"true"`, or `"false"`, ignoring case and surrounding whitespace. For example, use `colodore-scanlines="false"` to disable Colodore's scanlines. Removing a control attribute restores its default.

JavaScript properties take typed numbers, booleans, or the listed strings. Assigning `null` or `undefined` to a control removes its attribute and restores its default. Invalid control attributes emit `error` and preserve the previous valid settings; invalid control property assignments also throw. Numeric values must be finite and enum strings must match exactly.

### Aspect Ratio And Size

Aspect correction is enabled by default in both modes. For a 320x200 input, VICE produces 600x400 pixels at `2x` and 900x600 at `3x`, the sizes of VICE's window; see [Renderers](#renderers). Colodore produces 600x399 and 900x598: its corrected size is `round(width * scale * 15 / 16)` by `(height - 1) * scale + 1`.

Set `aspect-correction="false"` or `picture.aspectCorrection = false` for square-pixel dimensions: 640x400 at `2x` or 960x600 at `3x`, with either renderer. This changes geometry in both modes; it does not disable CRT effects in Display mode or change the palette. Colodore's `signal-rgb` always keeps the input raster size, regardless of this setting. CSS can resize either view while preserving its intrinsic proportions.

Aspect correction belongs to presentation, independently of how the image is drawn. Keeping the same scale and proportions when switching modes lets you compare laced playback with reconstructed intent without the artwork changing size. Pixels mode still bypasses spatial CRT effects and retains the palette settings. Indexed PNG export always retains the original raster and canonical palette.

```js
const picture = document.querySelector("c64-display");
picture.mode = "pixels";          // Keep the current scale, proportions, and palette controls.
picture.aspectCorrection = false; // Optionally switch to square pixels in either mode.
```

## JavaScript Properties

The attribute table above also defines settable properties. Additional properties are:

| Property | Description |
|---|---|
| `image` | Local PNG input or decoded RGBA data. Assigning it clears all source URL attributes; assign `null` to clear the image. |
| `settings` | Frozen rendering settings. Assignment replaces all rendering settings, restoring omitted fields to defaults. |
| `displayPalette` | Read-only snapshot of the selected renderer's 16 calibrated sRGB colors in C64 index order. Each color is a `Uint8ClampedArray` of red, green, and blue. |
| `ready` | Read-only promise resolving to the canvas when the current image has loaded and rendered. |
| `canvas` | Read-only access to the component's current `HTMLCanvasElement`. The component owns its drawing and dimensions; with VICE in Display mode on a high-density display, it holds device pixels. |
| `state` | Read-only frozen snapshot containing `status`, `error`, and `display`. |

Change one property to preserve other settings, or assign `settings` to replace them:

```js
const picture = document.querySelector("c64-display");
await picture.ready;
picture.viceSaturation = 100;
picture.colodoreBrightness = 60;
picture.settings = {}; // Reset both renderers' settings to defaults.
```

`settings` uses the rendering property names from the tables, such as `colodoreScanLines`, `viceTint`, and `chipRevision`, and holds both renderers' settings. It does not include `renderer`, `output`, `mode`, `aspectCorrection`, or playback controls. Changing settings reuses the imported image without fetching or decoding it again.

`displayPalette` is available before an image loads. It returns the colors used by Pixels mode for the current renderer and settings, including while CRT effects are active. Each read returns independent RGB values.

Setting a nonempty `src` clears the phase URLs. Setting a nonempty phase URL clears `src`. Assigning the same URL attributes again does not reload them. Replacing an image cancels the previous pending load; the last successful image remains visible during loading and after a failed replacement.

Assign a source before awaiting its `ready` promise. Without a source, the initial promise waits. A newer source rejects an unfinished previous attempt with `component/superseded`; removal uses `component/disconnected`, and clearing the source uses `component/noSource`. Control errors are reported separately and do not replace source readiness.

`state.status` is `idle`, `loading`, `ready`, `error`, or `disconnected`. `state.error` holds the latest error or `null`. `state.display` is `null` while disconnected; otherwise it contains `hasImage`, `sourceKind` (`still`, `related`, or `null`), `renderer`, `settings` (equal to the `settings` property), `output`, `mode`, `aspectCorrection`, `playing`, `phase` (`phaseA`, `phaseB`, or `null`), `loading`, `animating`, and `disposed`. Use the top-level `status` for component readiness; `playing` records the preference, while `animating` reports active playback.

The canonical identity and indexed PNG palette is frozen to VICE 3.10's CRT-off 8565 colors at its factory color settings. Brightness, contrast, saturation, tint, and gamma are 1000, 1250, 1250, 1000, and 1000 on VICE's resource scales. These correspond to 100%, 125%, 125%, 0%, and 1.00. VICE's settings default to the same factory values. Indexed export uses the frozen factory palette independently of the selected renderer and calibration. Pepto's former canonical palette remains recognized as `pepto-default` with its original indices.

## Methods And Export

| Method | Result |
|---|---|
| `play()` | Enables laced playback in Display mode. |
| `pause()` | Pauses on the current phase. |
| `readback()` | Returns an owned `{width, height, rgba}` snapshot; `rgba` is a `Uint8ClampedArray`. |
| `exportRenderedPNG(options?)` | Returns a `Promise<Blob>` containing the current rendered frame as PNG. |
| `exportIndexedPNG(options?)` | Returns a `Promise<Blob>` containing canonical indexed PNG data, retaining transparency. |

Read/export methods require a connected element with a loaded image. Await `ready` first. For a laced pair in Display mode, export captures the current phase; in Pixels mode it captures the reconstructed intent. Export produces a single image, not an animation.

Readback and rendered export include the selected scale, aspect correction, and palette adjustments in both modes, at one pixel per CSS pixel whatever the display's density. Display mode also includes spatial CRT effects. Rendered export requires opaque pixels; a transparent pixel view rejects with `pngExport/nonOpaqueRenderedPixel`. Indexed export keeps the original raster dimensions and canonical colors, omitting picture controls, scaling, and display effects.

Both export methods accept `{signal, limits}`. `signal` is an `AbortSignal`; `limits` may set positive integer `maximumPixelCount` and `maximumDimension` values. Indexed export also accepts `transparentPixels`, a row-major `Uint8Array` or array with one 0/1 value per source pixel, where 1 marks a transparent pixel; omitting it preserves the image's mask.

```js
const picture = document.querySelector("c64-display");
await picture.ready;
const png = await picture.exportRenderedPNG();
const url = URL.createObjectURL(png);
const link = document.createElement("a");
link.href = url;
link.download = "c64-artwork.png";
document.body.append(link);
link.click();
link.remove();
setTimeout(() => URL.revokeObjectURL(url), 1000);
```

Switching to Pixels mode pauses animation while retaining the play preference. Returning to Display resumes if `playing` is true. Removing the component aborts loading and releases playback resources. Reinsertion retains its parameters and source, reusing prepared data where possible; laced pairs restart at phase A. No manual disposal call is needed.

## Events And Errors

| Event | `event.detail` |
|---|---|
| `loading` | `{status}` when an image load starts. |
| `ready` | `{status, canvas, state}` after the current source renders successfully. |
| `render` | `{status, canvas, state, reason}` after a frame changes; reason is `source`, `settings`, `renderer`, `output`, `mode`, `aspectCorrection`, `phase`, or `devicePixelRatio`. |
| `error` | `{status, error}` for loading, control, or playback failures. |

All events bubble across shadow boundaries. The `state` in ready/render events is the display snapshot described above. A `render` event can occur while loading; use `ready` or the `ready` event to detect successful source completion.

```js
const picture = document.querySelector("c64-display");
picture.addEventListener("error", event => {
  const {domain, code, details} = event.detail.error;
  console.error(domain, code, details);
});
```

Errors expose `domain`, `code`, and `details`, with an optional `cause`. Check those fields rather than parsing error messages. Examples include `component/httpError` with `details.status`, `component/sourceLoadFailed` for network/CORS failures, `component/incompletePhasePair`, `component/inconclusivePhaseAlignment`, and `controller/unsupportedOutput` for VICE with `signal-rgb`. Errors from PNG decoding, import, and export retain their own domains.

## Styling And Accessibility

The component fits its container and maintains its intrinsic proportions. Set a CSS width to resize it, or style the exposed shadow parts:

```css
c64-display {
  width: 720px;
  max-width: 100%;
}
c64-display::part(status) {
  color: #666;
}
```

Exposed parts are `canvas` and `status`. CSS variables are `--c64-display-background`, `--c64-display-status-color`, and `--c64-display-image-rendering`. Pixel view defaults to pixelated sampling. A child with `slot="fallback"` replaces the default status content.

The canvas has an image role and uses `alt` as its accessible label. An omitted label defaults to "C64 artwork"; `alt=""` marks it decorative. Loading sets `aria-busy`, and the status region uses polite announcements.

## License

Project-owned code is GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer; see [LICENSE](LICENSE).

The Colodore renderer's display model is based on an analysis of the JavaScript on Pepto's [Colodore](https://www.colodore.com/) page. colodore.com publishes no license. The project license covers C64DisplayKit's code, not Pepto's page. The archived copy of that page and the test fixtures are excluded from the runtime package.

The VICE renderer reproduces the VIC-II PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10, which is GPL-2.0-or-later; VICE's source is the reference for its behavior. Its measured VIC-II colors are data from VICE's color model, credited in the [project license notes](../README.md#license).
