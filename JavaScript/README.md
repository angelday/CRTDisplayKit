# C64DisplayKit JavaScript API

Canvas 2D Colodore rendering, image import/mapping, PNG export, and laced playback without runtime dependencies. The private local package is `@c64displaykit/canvas`; it is not published to a registry.

## Choose An API

| Need | API / package entry |
|---|---|
| Declarative PNG display | [`c64-display`](#c64-display-web-component) / `/component` |
| Live settings and playback | [`createColodoreDisplay`](#managed-colodore-display) / `/controller` |
| Image → one canvas | [`renderColodore`](#one-shot-image--canvas) / `/convenience` |
| Mapping review | [Import core](#public-import-core) / `/import` |
| PNG decode/export | [PNG adapters](#public-png-adapters) / `/png` |
| Indexed image → Canvas | [`createColodoreRenderer`](#public-renderer) / default entry |

The default entry exports rendering, import, PNG, and controller functions; component registration is separate. Core operations work in Node; decoding/rendering require a browser document and Canvas 2D. Imports allocate no DOM or scheduling state. Serve modules/images over HTTP. [Examples](../Examples/Browser/README.md) need no build step.

## c64-display Web Component

```html
<c64-display src="./artwork.png" alt="C64 artwork"></c64-display>
<script type="module">
  import "./JavaScript/src/component.js";
</script>
```

The path assumes a page served from the repository root. Installed consumers import `@c64displaykit/canvas/component`. Only `src` is needed; display attributes are optional. URL loading follows the document base URI and normal HTTP/CORS rules. Local input through `image` stays local.

| Attribute | Property | Values; default |
|---|---|---|
| `src` | `src` | PNG URL; absent means no source |
| `alt` | `alt` | Accessible label; "C64 artwork"; empty is decorative |
| `brightness` | `brightness` | 0...100; 50 |
| `contrast` | `contrast` | 0...100; 100 |
| `saturation` | `saturation` | 0...100; 50 |
| `scanlines` | `scanLines` | Boolean; true |
| `hanover-bars` | `hanoverBars` | Boolean; false |
| `chroma-subsampling` | `chromaSubsampling` | Boolean; true |
| `delay-line` | `delayLine` | Boolean; true |
| `delay-type` | `delayType` | `full-chroma` / `u-only-1084`; `full-chroma` |
| `chip-revision` | `chipRevision` | `vicii-normal` / `vicii-first`; `vicii-normal` |
| `output` | `output` | `signal-rgb` / `presentation-2x` / `presentation-3x`; 3x |
| `mode` | `mode` | `display` / `pixels`; `display` |
| `playing` | `playing` | Boolean; true |
| `phase-duration` | `phaseDurationMilliseconds` | Finite number >= 1 ms; 20 |

Boolean attributes accept bare/empty/`true` and `false`, ignoring case/outer whitespace. Removing a display attribute restores its default. Properties use typed values; null/undefined removes the attribute. Invalid attributes emit `error` and preserve the last valid output/settings; invalid programmatic assignments also throw. Numeric values must be finite and enums exact.

| Property | Contract |
|---|---|
| `image` | PNG bytes/File/Blob, decoded RGBA, or same-package prepared/accepted still/pair; assigning it replaces `src` |
| `settings` | Frozen effective settings; assignment replaces them, defaults omitted fields, and reflects attributes |
| `ready` | Promise for the current source attempt's canvas |
| `canvas` | Current internal Canvas; also the `canvas` CSS part |
| `state` | Frozen status/error/controller snapshot; controller is null while disconnected |

```js
const element = document.querySelector("c64-display");
element.addEventListener("error", event => console.log(event.detail.error));
element.image = file;
await element.ready;
element.settings = {brightness: 60, scanLines: false};
const png = await element.exportRenderedPNG();
```

Inputs are snapshotted immediately. Prepared proposals are automatically accepted; accepted inputs preserve reviewed mappings. Settings changes reuse indices without refetch/decode. The latest `src`/`image` wins; identical attributes do not reload. Previous output/playback survives loading and failure.

`ready` waits for a source, and source assignment establishes its promise synchronously. Await it after assignment or connection. New sources reject pending attempts with `component/superseded`; disconnect uses `component/disconnected`; clearing a source clears output/playback and uses `component/noSource`. Parameter errors do not replace source readiness. Internally observed rejections still reject a caller's awaited promise.

| Event | `detail` |
|---|---|
| `loading` | Loading status; `aria-busy` is true |
| `render` | Canvas, controller state, component status, and reason: source/settings/output/mode/phase |
| `ready` | Canvas, controller state, and ready status |
| `error` | Structured error; source/parameter/playback failure |

Events bubble across shadow boundaries. Source errors retain their original domain; URL failures use `component/httpError` or `component/sourceLoadFailed`. Stale/failed operations cannot commit output. Changes during loading apply to the current view and eventual successful source.

`readback()`, `exportIndexedPNG()`, `exportRenderedPNG()`, `play()`, and `pause()` delegate to the controller. Supply a prepared/accepted pair through `image`; Pixels shows intent, Display alternates phases. Removal aborts work, disposes playback, and retains detached pixels. Reinsertion retains parameters/play preference and reuses the prepared source where possible; pairs restart at phase A. Adoption recreates the canvas and resolves URLs in the new document. Disconnected read/export calls fail; decoder cleanup may finish after readiness rejects.

Style `::part(canvas)`, `::part(status)`, `--c64-display-background`, `--c64-display-status-color`, or `--c64-display-image-rendering`. The named `fallback` slot replaces default status content. Responsive CSS preserves intrinsic dimensions; Pixels uses pixelated sampling. Canvas has an accessible image role/alt label and a polite status region.

The component entry exports `C64DisplayElement` and `registerC64Display()`. Registration is idempotent for compatible copies; unrelated existing definitions fail with `component/registrationConflict`. Node/SSR import is safe with a null element class; registration requires a browser. Other entries do not register the component.

## Managed Colodore Display

```js
import {createColodoreDisplay} from "@c64displaykit/canvas";

const display = createColodoreDisplay({output: "presentation-3x"});
container.replaceChildren(display.canvas);
await display.setImage(file);
display.updateSettings({brightness: 55});
const frame = display.readback();
// Dispose when the page no longer uses this display.
display.dispose();
```

Factory options are `canvas`, `settings`, `output`, `mode`, `playing`, and `phaseDurationMilliseconds`. Defaults match the component table. Construction requires an HTMLCanvasElement/2D context and its window's `requestAnimationFrame`; omitting `canvas` creates a detached one.

| Method/property | Contract |
|---|---|
| `canvas` | Stable output canvas, retained after disposal |
| `state` | Frozen source/settings/output/mode/playback/loading/disposal state |
| `setImage(input, options?)` | Promise of canvas; still/pair inputs; options: mapping, signal, limits, diagnosticColorLimit |
| `updateSettings(patch)` / `resetSettings()` | Merge a validated patch / restore defaults; preserve source and output |
| `setOutput(output)` / `setMode(mode)` | Synchronous validated change; Pixels is canonical intent, Display is opaque rendered output |
| `play()` / `pause()` | Resume with a fresh interval / hold the phase |
| `setPhaseDuration(ms)` | Finite value >= 1; resets the interval |
| `readback()` | Owned `{width, height, rgba}` frame snapshot |
| `exportIndexedPNG()` | PNG Blob of intent in Pixels, or current phase in Display; preserves mask |
| `exportRenderedPNG()` | PNG Blob of the opaque current frame |
| `addEventListener` / `removeEventListener` | `render`, `statechange`, asynchronous `error` |
| `dispose()` | Idempotent abort, callback cancellation, and resource release; retains visible canvas pixels |

Raw bytes/settings/mappings are owned snapshots. Prepared input can take reviewed mappings; accepted input rejects an extra mapping. Image replacement retains controls and starts pairs at phase A. Validated new requests supersede pending ones; invalid options do not. Cancellation/failure preserves previous output/playback. Errors include `controller/superseded`, `aborted`, `disposed`, and `noImage`; core/PNG errors retain their domains. Methods after disposal fail except state/canvas access and listener removal.

Playback uses elapsed `requestAnimationFrame` time, skipping missed slots by parity. Only playing pairs in Display schedule callbacks. Pixels cancels playback while retaining preference; returning to Display resumes the held phase. Browser scheduling/display refresh determine visible timing. A render failure pauses playback, preserves the frame, and emits `error`. Removing the canvas alone does not dispose its controller.

The controller reuses accepted indices, caches one still frame or two phase frames, and regenerates frames only for source/settings/output changes. Render events carry committed state and a reason; statechange also covers loading and playback. [Architecture](../docs/ARCHITECTURE.md#canvas-allocation-and-readback) explains renderer allocation constraints.

## One-Shot Image → Canvas

```js
import {renderColodore} from "@c64displaykit/canvas";
const canvas = await renderColodore(file, {
  settings: {brightness: 55}, output: "presentation-3x"
});
container.replaceChildren(canvas);
```

`renderColodore(input, options?)` accepts PNG File/Blob/Uint8Array/ArrayBuffer, decoded RGBA, or same-package prepared/accepted still values. URLs and pairs are not accepted. Options are `canvas`, `settings`, `output`, `mapping`, `signal`, `limits`, and `diagnosticColorLimit`; unknown options fail. Each call starts from public defaults and returns a `Promise<HTMLCanvasElement>`.

Raw/prepared inputs automatically accept their proposal unless `mapping` supplies a complete mapping or mapping state. Accepted input retains its assignments and rejects `mapping`. Supplied canvases, including iframe canvases, retain dimensions/pixels/state on failure or cancellation. Successful rendering commits offscreen output, resetting drawing state while retaining DOM identity/styles. Internal scratch resources are released; the returned canvas needs no disposal.

`AbortSignal` is checked before preparation and commit. Decoded/reviewed input yields before rendering to allow immediate cancellation; synchronous Canvas work cannot be interrupted. PNG cancellation uses `pngAdapter/aborted`, convenience cancellation uses `render/aborted`. Callers coordinate concurrent calls to one canvas; use the controller for automatic replacement.

## Public Import Core

```js
import {preparePNG} from "@c64displaykit/canvas/png";
const prepared = await preparePNG(file);
const mapping = prepared.makeMappingState();
mapping.assign(prepared.sourceColors[0], 6);
const accepted = prepared.accept(mapping);
const pixels = accepted.canonicalPreview();
```

For raw bytes, `createDecodedRGBAImage({width,height,rgba,colorSpace?,alphaMode?})` and `prepareImageImport(input, options?)` work without DOM. RGBA8 is tightly packed and top-row-first; Uint8Array, Uint8ClampedArray, and Buffer are supported. Tags are `sRGB`/`deviceRGB` and `straight`/`premultiplied`; defaults are sRGB/straight. Premultiplied RGB must not exceed alpha.

Input requires positive safe-integer dimensions, matching byte counts, <= 16 visible colors, and binary alpha. Partial alpha and fully clear images fail; no resizing/quantization occurs. Default limits are 16,777,216 pixels and 16,384 per dimension; positive overrides use `maximumPixelCount`/`maximumDimension`. Preparation options are `metadata`, `limits`, and `diagnosticColorLimit` (256 by default, minimum 16). Metadata must come from `readPNGMetadata`.

| Value | Main members |
|---|---|
| Prepared | `sourceImage`, `pngMetadata`, `sourceColors`/`sourceColorCount`, `status`, `proposedMappings`/`proposedTargetPalette`, `canonicalImage`, `transparentPixelMask`, `hasTransparency`, `makeMappingState()`, `accept()` |
| Mapping state | `assign`, `swap`, atomic `replaceMappings`, `resetToInitialMappings`, source/target palettes, used/unused indices, `targetIndexFor`, `sourceColorAssignedTo` |
| Accepted | Original source/metadata/colors, `acceptedMappings`, `indexedImage`, `transparentPixelMask`, used/unused canonical indices, `canonicalPreview()` |

Status is `alreadyCanonical` or `needsMapping`; the latter does not require UI review. `accept()` uses the proposal; `accept(state)`/`accept(mappingArray)` requires complete distinct assignments in `0...15`. Assigning an occupied target swaps it. Invalid edits leave the state intact. Owned arrays/snapshots prevent later caller mutation from changing results.

Masks are Uint8Array 0/1, with 1 meaning clear. Clear storage uses index 0; previews clear RGBA and use deviceRGB/premultiplied tags. Used canonical indices exclude masked placeholders. `CANONICAL_PALETTE`/`CANONICAL_COLOR_NAMES`, `scanSourceColors`, `orderSourceColors`, `proposeMappings`, and `createPaletteMappingState` are also exported. [Recognition](../docs/KNOWN_PALETTES.md) defines ordering, decoder association, and fallback.

### Source Recognition And Retained Review

Prepared/accepted `sourcePaletteRecognition` is frozen `{kind, paletteIDs, isRecognized}`. Kind is `canonical`, `known`, or `inferred`; known IDs include agreeing aliases. Accepted `preparedImport` and `usesProposedMapping` retain the source and distinguish edited assignments. To reopen review, seed a fresh mapping state with `acceptedMappings` via `replaceMappings`; otherwise it starts from the original proposal.

## Related Phase Core

```js
import {preparePNG, prepareRelatedPhases, evenColumnPhaseIndex} from "@c64displaykit/canvas";
const phaseA = await preparePNG(fileA);
const phaseB = await preparePNG(fileB);
const role = evenColumnPhaseIndex(phaseA.sourceImage, phaseB.sourceImage);
const pair = prepareRelatedPhases({phaseA, phaseB, evenColumnPhase: role === 0 ? "phaseA" : "phaseB"});
await display.setImage(pair);
```

Inputs are prepared images with matching dimensions/tags. Phase B owns even columns by default. Alignment uses adjacent RGBA equality and a 0.02 threshold; inconclusive/incompatible input returns null. `reconstructIntent({evenColumns,oddColumns,limits?})` copies full pixels including odd-width tails; preparation still validates alpha.

A pair retains `intent`, inputs, even-column role, and RGB-sorted `phaseOnlyColors`. `accept(state?)` locks intent mappings and assigns phase-only colors to distinct remaining slots. Accepted pairs expose `intent`/`phaseA`/`phaseB`, `sharedMappings`, `phaseOnlyMappings`, and the role. General preparation permits different color sets within sixteen combined visible colors. These data APIs schedule no playback.

### Strict Matching Phase Palettes

`prepareMatchingRelatedPhases({phaseA,phaseB,evenColumnPhase?,limits?})` requires exactly equal visible RGB sets, regardless of order/counts/clear pixels. Missing colors or a one-level difference raises `relatedPhase/mismatchedPalettes`. One full-palette proposal seeds intent and phase-only mappings; reviewed intent edits remain authoritative. It matches native `prepareMatchingPalettes` and is used by the [drop viewer](../Examples/Browser/README.md#drop-zone).

## Public PNG Adapters

| Function | Result |
|---|---|
| `readPNGSource(input, options?)` | Owned PNG bytes and metadata; input may also be a previously read source |
| `decodePNG(input, options?)` | `{image, metadata}` from browser decoding |
| `preparePNG(input, options?)` | Prepared import using decoded pixels and PNG facts |
| `encodeIndexedPNG(input, options?)` / `encodeIndexedPNGBytes` | PNG Blob / Uint8Array from accepted input or `{width,height,indices}` |
| `encodeRenderedPNG(frame, options?)` | Truecolor PNG Blob from opaque sRGB RGBA8 |

PNG inputs are File/Blob/Uint8Array/ArrayBuffer. Read/decode/encode options support `signal` and `limits`; preparation adds `diagnosticColorLimit`. Indexed encoding accepts a `transparentPixels` override. Encoders and metadata reading work in Node with Blob support; decoding requires a browser.

File/Blob preflight reads the first 33 bytes before the full payload. `readPNGMetadata` validates bounded IHDR/PLTE/tRNS/IEND structure and relevant CRCs; it does not validate/decompress IDAT or prove decoded validity. Facts include dimensions/type/interlace, palette/alpha, and canonical layout. Actual decoding uses an unscaled sRGB Canvas, owns blob URLs/scratch, and releases them on success, failure, or cancellation. Oriented dimensions are checked separately. JavaScript/native RGB decoding can differ even when equivalent raw core inputs match exactly.

Opaque indexed export uses canonical PLTE, 4-bit samples, and zero odd-tail padding. Binary transparency uses 8-bit samples and transparent entry 16. Rendered export requires opaque pixels (`pngExport/nonOpaqueRenderedPixel` on failure) and adds an sRGB tag. Compression bytes may differ between runtimes; decoded indices/palette/mask must agree. Encoders create no download URLs or UI.

## Public Renderer

```js
import {createColodoreRenderer} from "@c64displaykit/canvas";
const renderer = createColodoreRenderer();
const canvas = renderer.render({width: 320, height: 200, indices});
const frame = renderer.readback();
renderer.dispose();
```

`createColodoreRenderer({canvas}?)` uses an owned or supplied HTMLCanvasElement, including iframe canvases. Synchronous `render(image, {settings?,output?})` validates/snapshots before changing output; defaults restart each call. Successful rendering resets drawing state, retains canvas identity, and produces opaque pixels. `readback()` returns an independent `{width,height,rgba}` snapshot unaffected by future renders or external canvas edits. Reading before a render fails. Idempotent `dispose()` releases scratch while retaining visible output; subsequent render/readback calls fail.

Drawing-oriented contexts use `willReadFrequently: false`. Changing that hint/readback history can affect interpolation. [Architecture](../docs/ARCHITECTURE.md#canvas-allocation-and-readback) records the constraints; [Testing](../docs/TESTING.md#browser-compatibility) records engine differences.

## Data Contract

`createIndexedImage` owns exactly `width * height` indices in `0...15`; its returned typed array is mutable, and render snapshots it again. Dimensions stay unchanged, including borders; consumers perform logical multicolor expansion. `INPUT_WIDTH`/`INPUT_HEIGHT` are 320x200 conveniences.

`normalizeSettings` validates partial camelCase settings and returns a frozen value. Defaults are listed in the component table. `COLODORE_REFERENCE_SETTINGS` enables Hanover bars and U-only delay for captured references. `settingsFromConfiguration`/`configurationFromSettings` use the complete native [version-1 configuration](../USAGE.md#shared-json-configuration), rejecting missing/unknown keys and invalid values.

`outputDimensions(output, image?)` defaults to standard input when no image is given. Signal retains raster size. Presentation dimensions are `round(width * scale * 15 / 16)` by `(height - 1) * scale + 1`; standard 2x/3x is 600x399/900x598. Browser square-pixel output and expert source sliders are unsupported.

Canvas/scratch bounds are 16,384 per side and 16,777,216 pixels. Signal rendering also requires its internal 3x presentation surface to fit. Odd-width chroma uses `max(1, floor(width / 2))`. Oversized output fails before modifying the canvas.

## Errors, Source, And Examples

`C64ImportError` carries `domain`, `code`, `details`, and optional cause. Domains identify preparation, mapping, related phases, metadata, PNG adapters, rendering, controller, or component. Public operations preserve lower-layer error identities; handle fields rather than parsing messages.

Run `node Examples/Browser/serve.mjs` for the [examples](../Examples/Browser/README.md). [Testing](../docs/TESTING.md) documents actual engines, installed packages, and manual checks. [Known palettes](../docs/KNOWN_PALETTES.md) is the shared catalog reference.

## License

Project-owned code is GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer; see [LICENSE](LICENSE).

The Canvas renderer adapts Pepto's [Colodore](https://www.colodore.com/) code, whose original distribution terms remain unresolved; the project license does not relicense it. VICE 3.10 palette tables use GPL-2.0-or-later; original headers, credits, and the release grant are retained in [Palettes/VICE](../Palettes/VICE/NOTICE.md). Reference HTML and artwork retain separate terms and are excluded from the runtime package.
