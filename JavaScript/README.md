# C64DisplayKit JavaScript Module

Display Commodore 64 PNG artwork on a webpage with `<c64-display>`. The component maps input colors to the C64's sixteen color indices and renders them using Pepto's [Colodore](https://www.colodore.com/) model. It supports still images, laced playback, reconstructed pixels, picture controls, and PNG export.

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
customElements.get("c64-display").version; // "0.1.0"
```

The package has a single version shared with the Swift library; see [Versioning](../README.md#versioning). Unbundled source, which only the package's own tests load, reports `"source"`.

`npm run build` writes the ES module to `dist/c64-display.js`. `node scripts/build.mjs` takes `--outfile=/absolute/path.js` to write elsewhere and `--format=iife` for a classic script, which registers `<c64-display>` when it runs, for contexts that cannot load modules. Both formats begin with a banner naming the version and the commit they were built from, as in `// C64DisplayKit 0.1.0 (3f6a7f7)`, with `, modified` when built from uncommitted changes.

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

Set `mode="pixels"` to show sharp pixels with the same scale and aspect correction as Display mode. For a laced pair, this shows the static reconstructed intent. Brightness, contrast, saturation, and VIC-II revision affect the palette in both modes. Spatial CRT effects apply only to `mode="display"`.

```html
<c64-display
  src-a="./phase-a.png"
  src-b="./phase-b.png"
  mode="pixels"
  output="2x">
</c64-display>
```

`output` selects the scale in both modes and defaults to `3x`. Pixel view uses nearest-neighbor sampling without blending colors. Its default palette is canonical; picture controls adjust those colors. In this example, a 384x272 reconstruction produces a 720x543 canvas with the default aspect correction. Set `aspect-correction="false"` for square pixels at 768x544.

## Attributes And Matching Properties

| HTML attribute | JavaScript property | Values | Default |
|---|---|---|---|
| `src` | `src` | PNG URL | No source |
| `src-a`, `src-b` | `srcA`, `srcB` | Laced phase PNG URLs; both required | No source |
| `even-column-phase` | `evenColumnPhase` | `auto`, `phaseA`, `phaseB` | `auto` |
| `alt` | `alt` | Accessible image label; empty marks it decorative | Canvas label: "C64 artwork" |
| `output` | `output` | `signal-rgb`, `2x`, `3x` | `3x` |
| `mode` | `mode` | `display`, `pixels` | `display` |
| `aspect-correction` | `aspectCorrection` | Boolean | `true` |
| `playing` | `playing` | Boolean | `true` |

The following controls expose Colodore's rendering model:

| HTML attribute | JavaScript property | Values | Default |
|---|---|---|---|
| `brightness` | `brightness` | Number from 0 through 100 | `50` |
| `contrast` | `contrast` | Number from 0 through 100 | `100` |
| `saturation` | `saturation` | Number from 0 through 100 | `50` |
| `scanlines` | `scanLines` | Boolean | `true` |
| `chroma-subsampling` | `chromaSubsampling` | Boolean; reduced color resolution creates color bleed | `true` |
| `hanover-bars` | `hanoverBars` | Boolean; alternating-line color effects | `false` |
| `delay-line` | `delayLine` | Boolean; PAL color smoothing | `true` |
| `delay-type` | `delayType` | `full-chroma`, `u-only-1084` | `full-chroma` |
| `chip-revision` | `chipRevision` | `vicii-normal` for later revisions, `vicii-first` for the first revision | `vicii-normal` |

Brightness, contrast, saturation, and chip revision apply in both modes. Scanlines, chroma subsampling, Hanover bars, and delay-line filtering apply only in Display mode.

Boolean attributes accept bare/empty, `"true"`, or `"false"`, ignoring case and surrounding whitespace. For example, use `scanlines="false"` to disable scanlines. Removing a control attribute restores its default.

JavaScript properties take typed numbers, booleans, or the listed strings. Assigning `null` or `undefined` to a control removes its attribute and restores its default. Invalid control attributes emit `error` and preserve the previous valid settings; invalid control property assignments also throw. Numeric values must be finite and enum strings must match exactly.

### Aspect Ratio And Size

Aspect correction is enabled by default in both modes. For a 320x200 input, `2x` produces 600x399 pixels and `3x` produces 900x598. More generally, corrected size is `round(width * scale * 15 / 16)` by `(height - 1) * scale + 1`.

Set `aspect-correction="false"` or `picture.aspectCorrection = false` for square-pixel dimensions: 640x400 at `2x` or 960x600 at `3x`. This changes geometry in both modes; it does not disable CRT effects in Display mode or change the palette. `signal-rgb` always keeps the input raster size, regardless of this setting. CSS can resize either view while preserving its intrinsic proportions.

Aspect correction belongs to presentation, independently of how the image is drawn. Keeping the same scale and proportions when switching modes lets you compare laced playback with reconstructed intent without the artwork changing size. Pixels mode still bypasses spatial CRT effects and retains brightness, contrast, saturation, and VIC-II revision. Indexed PNG export always retains the original raster and canonical palette.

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
| `ready` | Read-only promise resolving to the canvas when the current image has loaded and rendered. |
| `canvas` | Read-only access to the component's current `HTMLCanvasElement`. The component owns its drawing and dimensions. |
| `state` | Read-only frozen snapshot containing `status`, `error`, and `display`. |

Change one property to preserve other settings, or assign `settings` to replace them:

```js
const picture = document.querySelector("c64-display");
await picture.ready;
picture.brightness = 60;
picture.saturation = 65;
picture.settings = {}; // Reset picture controls to defaults.
```

`settings` uses the rendering property names from the table, including `scanLines`, `delayType`, and `chipRevision`. It does not include `output`, `mode`, `aspectCorrection`, or playback controls. Changing settings reuses the imported image without fetching or decoding it again.

Setting a nonempty `src` clears the phase URLs. Setting a nonempty phase URL clears `src`. Assigning the same URL attributes again does not reload them. Replacing an image cancels the previous pending load; the last successful image remains visible during loading and after a failed replacement.

Assign a source before awaiting its `ready` promise. Without a source, the initial promise waits. A newer source rejects an unfinished previous attempt with `component/superseded`; removal uses `component/disconnected`, and clearing the source uses `component/noSource`. Control errors are reported separately and do not replace source readiness.

`state.status` is `idle`, `loading`, `ready`, `error`, or `disconnected`. `state.error` holds the latest error or `null`. `state.display` is `null` while disconnected; otherwise it contains `hasImage`, `sourceKind` (`still`, `related`, or `null`), `settings`, `output`, `mode`, `aspectCorrection`, `playing`, `phase` (`phaseA`, `phaseB`, or `null`), `loading`, `animating`, and `disposed`. Use the top-level `status` for component readiness; `playing` records the preference, while `animating` reports active playback.

## Methods And Export

| Method | Result |
|---|---|
| `play()` | Enables laced playback in Display mode. |
| `pause()` | Pauses on the current phase. |
| `readback()` | Returns an owned `{width, height, rgba}` snapshot; `rgba` is a `Uint8ClampedArray`. |
| `exportRenderedPNG(options?)` | Returns a `Promise<Blob>` containing the current rendered frame as PNG. |
| `exportIndexedPNG(options?)` | Returns a `Promise<Blob>` containing canonical indexed PNG data, retaining transparency. |

Read/export methods require a connected element with a loaded image. Await `ready` first. For a laced pair in Display mode, export captures the current phase; in Pixels mode it captures the reconstructed intent. Export produces a single image, not an animation.

Readback and rendered export include the selected scale, aspect correction, and palette adjustments in both modes. Display mode also includes spatial CRT effects. Rendered export requires opaque pixels; a transparent pixel view rejects with `pngExport/nonOpaqueRenderedPixel`. Indexed export keeps the original raster dimensions and canonical colors, omitting picture controls, scaling, and display effects.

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
| `render` | `{status, canvas, state, reason}` after a frame changes; reason is `source`, `settings`, `output`, `mode`, `aspectCorrection`, or `phase`. |
| `error` | `{status, error}` for loading, control, or playback failures. |

All events bubble across shadow boundaries. The `state` in ready/render events is the display snapshot described above. A `render` event can occur while loading; use `ready` or the `ready` event to detect successful source completion.

```js
const picture = document.querySelector("c64-display");
picture.addEventListener("error", event => {
  const {domain, code, details} = event.detail.error;
  console.error(domain, code, details);
});
```

Errors expose `domain`, `code`, and `details`, with an optional `cause`. Check those fields rather than parsing error messages. Examples include `component/httpError` with `details.status`, `component/sourceLoadFailed` for network/CORS failures, `component/incompletePhasePair`, and `component/inconclusivePhaseAlignment`. Errors from PNG decoding, import, and export retain their own domains.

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

The renderer's display model is based on an analysis of the JavaScript on Pepto's [Colodore](https://www.colodore.com/) page. colodore.com publishes no license. The project license covers C64DisplayKit's code, not Pepto's page. The archived copy of that page and the test fixtures are excluded from the runtime package.
