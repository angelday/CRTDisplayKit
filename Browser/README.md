# C64DisplayKit Canvas Port

This private ES-module package is the browser portion of C64DisplayKit. The package exports a reusable Colodore VIC-II Canvas renderer, its indexed-image/settings contract, and native-compatible import/phase data operations. It has no page-library dependencies. The import core, indexed renderer, and one-shot API perform no scheduling; the optional managed controller owns laced presentation. [The five-story plan](../docs/CANVAS_PORT_PLAN.md) records its original-source comparisons, remaining historical-browser compatibility and example acceptance.

The renderer requires a browser document and HTML Canvas 2D. Importing the package creates no DOM state; Node can use its data contract and complete decoded-RGBA import/phase core. Requirements for Node tests: Node.js 22 or later. The Node minimum is a test-tool requirement, not a claim about browser compatibility.

```sh
cd Browser
npm test
```

No npm install is needed: there are no dependencies. No package is published and the package remains private. Its initial 0.1.0 manifest version is independent of the native library or a consuming app's version.

## Image And Component APIs

[The image import and browser display plan](../docs/IMAGE_IMPORT_AND_BROWSER_DISPLAY_PLAN.md) extends the verified native model into three browser layers: core import/mapping/rendering, image → Canvas convenience APIs, and c64-display with managed lifecycle. Stories 1–7 are complete, including the DOM-free browser import/phase core. PNG decoding/export adapters and the example migration are complete in Story 8; image → Canvas convenience is complete in Story 9. The managed controller is complete in Story 10. The component is complete in Story 11; independent examples and final consumer verification are complete in Story 12. Manual usability remains user-owned. The current public renderer is described below.

## Public Import Core

The default entry and @c64displaykit/canvas/import expose data operations without DOM, network, Canvas, registration, or scheduling. The separate @c64displaykit/canvas/png entry provides decoding and PNG encoding; readPNGMetadata itself reads facts only. The visual demo now consumes those public adapters instead of its earlier squared-RGB helper.

```js
import {createDecodedRGBAImage, prepareImageImport, readPNGMetadata} from "@c64displaykit/canvas/import";

const decoded = createDecodedRGBAImage({width, height, rgba});
const prepared = prepareImageImport(decoded, {
  metadata: pngBytes ? readPNGMetadata(pngBytes) : null,
});
const mapping = prepared.makeMappingState();
// Optional edits: mapping.assign(mapping.sourceColors[0], 6);
const accepted = prepared.accept(mapping);
const canonicalRGBA = accepted.canonicalPreview().rgba;
// A browser caller can pass accepted.indexedImage to createColodoreRenderer.
```

createDecodedRGBAImage({width,height,rgba,colorSpace?,alphaMode?}) owns tightly packed top-row-first RGBA8. Uint8Array, Uint8ClampedArray, and Node Buffer input are accepted. Tags are sRGB/deviceRGB and straight/premultiplied; defaults are sRGB/straight. Premultiplied RGB must not exceed alpha. Geometry uses positive JavaScript safe integers; byte counts must also be safely representable. Valid import limits match native defaults: 16,777,216 pixels and 16,384 per dimension, configurable through limits with positive safe-integer maximumPixelCount/maximumDimension. Sources are not resized. Unsupported JavaScript shapes/tags have additional language-specific errors; native-equivalent cases share domain/code/details.

prepareImageImport accepts a decoded value or the same raw object shape. Options are metadata, diagnosticColorLimit (default 256, at least 16), and limits. Metadata must be an immutable value returned by readPNGMetadata; arbitrary mutable JSON is not treated as verified PNG facts. This preserves declaration ownership and keeps declarations separate from pixel acceptance. Decoded alpha is validated before any matte: fully clear pixels do not count, partial alpha and empty visible palettes fail, and more than sixteen visible colors fails without reduction. Source order follows indexed PLTE association under the native squared-distance limit 48 or encounter order otherwise. The matching proposal uses native sRGB → CIELAB → CIEDE2000/Hungarian math; exact canonical decoded colors retain their indices.

Prepared values expose sourceImage, pngMetadata, sourceColors/sourceColorCount, status (alreadyCanonical/needsMapping), proposedMappings/proposedTargetPalette, canonicalImage when applicable, transparentPixelMask, hasTransparency, makeMappingState(), and accept(). accept() takes the proposal; accept(state) or accept(mappingArray) applies a complete checked source → canonical index assignment. Missing/foreign/duplicate sources, duplicate targets, or targets outside 0...15 fail instead of silently rematching.

createPaletteMappingState({sourceColors,mappings}) also constructs an independent edit model. assign(color,index) swaps occupied assignments or places the released target into the same unused row slot. swap(first,second), replaceMappings(array), and resetToInitialMappings() match native behavior; invalid edits do not partially commit. sourceColors, mappings, usedTargetIndices, unusedTargetIndices, targetPaletteIndices, and targetPalette expose the model; targetIndexFor(color) and sourceColorAssignedTo(index) return a value or null. UI selection, gestures, transitions, and callbacks remain outside it.

Accepted values expose sourceImage/pngMetadata/sourceColors, acceptedMappings, indexedImage, transparentPixelMask/hasTransparency, usedCanonicalIndices/unusedCanonicalIndices, and canonicalPreview(). Mask values are Uint8Array 0/1 (1 means clear). Clear renderer storage uses index 0; preview clears all four channels and preserves transparency. Used-color information excludes masked placeholders. Preview tags are deviceRGB/premultiplied, matching the native unfiltered preview contract. Typed-array getters return independent snapshots; mutating inputs or returned buffers cannot change held prepared/accepted values. RGB/mapping arrays and metadata facts are deeply immutable. Editable model methods mutate only their private state.

CANONICAL_PALETTE and CANONICAL_COLOR_NAMES provide fixed index-order RGB values and lowercase US-spelled names. scanSourceColors(rgba,{stoppingAfter}) and orderSourceColors(colors,metadata) expose bounded encounter scanning and listing order. proposeMappings(colors) exposes the checked perceptual proposal helper. C64ImportError carries domain, code, and details for handling validation failures without parsing display text. PNG metadata errors are in pngMetadata; preparation, mapping, and relatedPhase identify their own stages.

readPNGMetadata(bytes) checks bounded PNG chunks and IHDR/PLTE/tRNS/IEND checksums. It exposes declared dimensions, bitDepth/colorType/interlaceMethod, palette and transparencyBytes, indexed alpha facts, and canonicalPaletteLayout/declaresCanonicalC64Palette. It does not decompress or checksum IDAT, decode pixels, normalize profiles/orientation, or prove a valid image. A canonical declaration can still carry partial alpha and never bypasses preparation validation.

## Related Phase Core

```js
import {prepareRelatedPhases, evenColumnPhaseIndex} from "@c64displaykit/canvas/import";
const measured = evenColumnPhaseIndex(phaseA.sourceImage, phaseB.sourceImage);
const pair = prepareRelatedPhases({phaseA, phaseB, evenColumnPhase: measured === 0 ? "phaseA" : "phaseB"});
const acceptedPair = pair.accept(pair.intent.makeMappingState());
// acceptedPair.intent / phaseA / phaseB each supply indexedImage and canonicalPreview().
```

Phase inputs are prepared values. Explicit roles default to phaseB owning even columns; filename roles and manual overrides remain consumer-owned. evenColumnPairingBias/evenColumnPhaseIndex match the adjacent-RGBA/0.02 native measurement; inconclusive, incompatible, or different-size inputs return null. reconstructIntent({evenColumns,oddColumns,limits?}) copies complete pixels, including an odd-width even-owner tail, with matching geometry/tags required. Low-level copying preserves partial alpha; preparation still rejects it.

The prepared pair owns intent and both inputs, evenColumnPhase, and RGB-sorted phaseOnlyColors. accept(state?) locks the intent choices and jointly maps phase-only colors into ascending unused targets. Both phases share assignments; no independent fallback/collision occurs. More than sixteen combined visible source RGB identities fails. The accepted pair exposes intent/phaseA/phaseB, sharedMappings, phaseOnlyMappings, and evenColumnPhase. [The native phase policy](../docs/RELATED_PHASE_POLICY.md) applies in both languages. No phase loop is started; the managed controller now owns browser presentation, with the component providing its declarative lifecycle wrapper.

## Known Source Palettes

Canonical decoded RGB retains its direct indexing fast path. The same sixteen public canonical values are also registered as pepto-default. Noncanonical proposals first check exact subsets of the verified source RGB → C64 index catalog. Hawkeye uses its fifteen user-confirmed assignments; Iron Lord uses the complete title palette, so the castle scene inherits the same nine identities. Armalyte adds a verified fifteen-color variant with a different light gray RGB value. The shared c64gfx profile recognizes 54307.png, 9995178.png, and 233012.png using their user-approved existing assignments. Every visible color must match, and all covering profiles must agree. Indexed preparation can recognize the exact declared PLTE colors through a unique decoder association under the existing squared-distance 48 bound; ties, collisions, and out-of-bound colors retain the fallback. Unknown colors, conflicting identities, or caller-reserved phase targets retain the existing perceptual fallback. Manual mapping edits and accepted inputs remain authoritative. [The catalog guide](../docs/KNOWN_PALETTES.md) describes storage, generated Swift/browser tables, and adding cases. Recognition is synchronous and requires no network fetch or runtime JSON import.

## Import Core Verification

[Story 7](../docs/IMAGE_IMPORT_STORY_7_VERIFICATION.md) records 365 exact Swift/Node/Chromium/WebKit observations, ownership/edit/error tests, and a clean installed-package consumer. The corpus replays actual native-decoded bytes for nine synthetic PNGs; it does not claim browser PNG decoder parity. [The verification tools](../Verification/BrowserImportParity/README.md) regenerate or compare the native public-engine oracle without widening numerical gates.

## Public PNG Adapters

The default entry and @c64displaykit/canvas/png export readPNGSource, decodePNG, preparePNG, encodeIndexedPNG/encodeIndexedPNGBytes, and encodeRenderedPNG. Importing either entry allocates no DOM state. Reading PNG facts and encoding work in Node with Blob support; actual decoding needs a browser document and Image/Canvas.

```js
import {preparePNG, encodeIndexedPNG, encodeRenderedPNG} from "@c64displaykit/canvas/png";
import {createColodoreRenderer} from "@c64displaykit/canvas";

const prepared = await preparePNG(file, {signal: abortController.signal});
const accepted = prepared.accept();
const indexedBlob = await encodeIndexedPNG(accepted);
const renderer = createColodoreRenderer();
const canvas = renderer.render(accepted.indexedImage);
const renderedBlob = await encodeRenderedPNG(renderer.readback());
// Place canvas and download blobs in your application's own UI.
renderer.dispose();
```

readPNGSource accepts File/Blob, Uint8Array (including Node Buffer), ArrayBuffer, or a previously read source. It returns an immutable owned source with metadata and snapshot bytes. File/Blob IHDR signature/checksum/dimensions/limits are inspected from the first 33 bytes before reading the full file. Full metadata is then checked once; passing that source to preparePNG reuses the owned bytes/facts. No URL fetching occurs. Options are signal and limits, with the core's default bounds.

decodePNG returns {image,metadata}. It uses a decoder-owned local blob URL and an unscaled sRGB Canvas readback, preserving straight decoded RGBA/alpha without a black matte. Declared and decoded dimensions are bounded separately, allowing decoder orientation to swap dimensions. It revokes URLs and releases scratch canvas/image state on success, failure, or cancellation. Signal cancellation rejects with C64ImportError pngAdapter/aborted and prevents a late result; underlying file reads may finish after the caller stops waiting. PNG checksum/metadata failures keep the pngMetadata domain; image decode/conversion failures use pngAdapter. A browser decoder that produces an empty raster from corrupt image data is rejected by the core's noVisiblePixels rule.

preparePNG adds the core preparation policy and diagnosticColorLimit option (default 256, at least 16). It returns the same prepared value as prepareImageImport, with actual decoded source order/metadata/mask and a perceptual proposal. Browser decoding is not forced to reproduce native decoder color management. In the pinned engine checks, two indexed fixtures differ from native by one RGB level; dimensions/alpha agree, and equivalent raw bytes still match exactly through the core. [Story 8](../docs/IMAGE_IMPORT_STORY_8_VERIFICATION.md) records those distinct gates.

encodeIndexedPNG accepts an accepted import or {width,height,indices}, with an optional transparentPixels override. It returns an image/png Blob; encodeIndexedPNGBytes returns Uint8Array. Opaque output uses canonical sixteen-entry PLTE, four-bit row packing, and zero odd-tail padding. Binary transparency uses eight-bit indexed samples, canonical entries 0...15 plus transparent entry 16, and tRNS marking only that reserved entry clear. Renderer indices never contain 16. Dimensions, index count/range, and mask shape/0-or-1 values are validated; inputs are snapshotted before asynchronous compression. No palette is inferred during export.

encodeRenderedPNG accepts an owned opaque sRGB RGBA8 frame such as renderer.readback() and returns a truecolor RGB PNG Blob with an sRGB tag. It rejects nonopaque pixels instead of silently compositing them. Both encoders accept signal/limits, need no Canvas, and use built-in deflate when available and smaller, with valid stored-zlib blocks as fallback. Compression bytes can differ from native; decoded palette samples/pixels/alpha must agree. They create no object URLs, place no DOM nodes, and trigger no downloads. Pages own download URLs, filenames, and controls. No runtime codec dependency is added.

## One-Shot Image → Canvas

The default entry and @c64displaykit/canvas/convenience export renderColodore(input, options?). It returns a `Promise<HTMLCanvasElement>`. Supply a local PNG File/Blob, Uint8Array/ArrayBuffer containing PNG bytes, an owned decoded image, or {width,height,rgba,colorSpace?,alphaMode?} using the import core's decoded-RGBA contract. Prepared and accepted import values from the same package instance are also accepted. URL strings and related-phase pairs are not one-shot inputs; choose an accepted intent/phase explicitly when rendering a still frame.

```js
import {renderColodore} from "@c64displaykit/canvas";

const canvas = await renderColodore(file, {
  settings: {brightness: 55, scanLines: true},
  output: "presentation-3x",
});
document.querySelector("#artwork").replaceChildren(canvas);
```

PNG input follows preparePNG; decoded RGBA follows prepareImageImport. Both automatically accept the valid proposed mapping, including exact known-palette recognition followed by the existing CIEDE2000 fallback for noncanonical colors. More than sixteen visible colors, partial alpha, and fully clear images still fail; no color reduction or source fitting is added. A prepared value can be supplied with mapping as its edited PaletteMappingState or complete mapping array. An accepted value renders its accepted indices directly, without decoding/preparing/rematching; supplying mapping alongside it fails. Callers wanting review should use preparePNG/prepareImageImport → makeMappingState/edit → accept → renderColodore rather than autoaccept.

```js
import {preparePNG, renderColodore} from "@c64displaykit/canvas";

const prepared = await preparePNG(file);
const mapping = prepared.makeMappingState();
// Review/edit mapping through your own UI, then choose either form:
const canvas = await renderColodore(prepared, {mapping});
const reviewedCanvas = await renderColodore(prepared.accept(mapping));
```

Options are canvas, settings, output, mapping, signal, limits, and diagnosticColorLimit. Unknown keys fail. settings and output use the unchanged public defaults/contracts: each call starts from defaults, output defaults to presentation-3x, and original raster dimensions determine output geometry. limits and diagnosticColorLimit use the preparation policy; limits also validate reviewed input dimensions. Output/scratch geometry retains the renderer's fixed Canvas bounds. Raw pixels, PNG bytes, settings, limits, and mapping choices are snapshotted before asynchronous work can observe caller mutations. Prepared/accepted values already own their source data.

Omitting canvas returns a new detached HTMLCanvasElement with its final rendered pixels. Supplying a real HTMLCanvasElement, including an iframe-owned canvas, returns that same element; it needs an available 2D context. Rendering finishes on a temporary surface before committing output. Preparation, validation, decoder/render failures, or observed cancellation preserve a supplied canvas's dimensions/pixels/drawing state. Successful rendering resets dimensions and drawing state for an exact pixel copy, retaining its ID, CSS, attributes, and DOM placement. Internal renderer/decoder/scratch resources and decode URLs are released after completion; the returned canvas remains owned by the caller and needs no renderer disposal. Returned canvases from independent calls do not share output state.

Failures reject with C64ImportError carrying domain, code, and details. Existing preparation/mapping/pngMetadata/pngAdapter errors retain their stage identity. The render domain covers invalidOptions, invalidSignal, invalidSettings, invalidOutput, invalidCanvas, contextUnavailable, invalidMapping, invalidInput, browserUnavailable, aborted, and renderFailed; unexpected exceptions retain cause. signal accepts AbortSignal and is checked before preparation and immediately before final output. Decoded/reviewed requests yield once before rendering so immediate cancellation also prevents a commit. PNG cancellation retains pngAdapter/aborted; cancellation at convenience boundaries uses render/aborted. Underlying file reads may complete after rejection, and synchronous Canvas math is not interrupted mid-operation. Callers own request ordering for concurrent calls to the same canvas; the managed controller below owns automatic replacement and playback.

The output is the complete opaque rendered image surface. It replaces or accompanies the source image rather than providing a transparent CSS overlay; binary-transparent source pixels retain the existing renderer's canonical index-0 storage behavior. DOM placement, sizing, controls, downloads, and review UI remain page-owned. Importing either entry creates no DOM state; calling the function requires a browser document and Canvas. No URL fetch, component registration, animation loop, runtime dependency, or low-level renderer change is introduced. [Story 9 verification](../docs/IMAGE_IMPORT_STORY_9_VERIFICATION.md) records actual per-engine/packed pixel comparisons, failure preservation, cancellation, and cleanup.

## Managed Colodore Display

The default entry and @c64displaykit/canvas/controller export createColodoreDisplay(options?). It creates a controller with one stable canvas. Factory options are canvas, settings, output, mode, playing, and phaseDurationMilliseconds. Missing settings/output use existing public defaults and presentation-3x; mode defaults to display, playing to true, and phase duration to 20 ms. Invalid options fail before rendering. Importing the entry creates no DOM or playback; construction requires a browser document, real HTMLCanvasElement/2D context, and its owning window's requestAnimationFrame.

```js
import {createColodoreDisplay} from "@c64displaykit/canvas";

const display = createColodoreDisplay({output: "presentation-3x"});
container.replaceChildren(display.canvas);
await display.setImage(file);
display.updateSettings({brightness: 55});
display.updateSettings({scanLines: false}); // Brightness stays 55.
display.setOutput("presentation-2x");
const frame = display.readback();
const renderedPNG = await display.exportRenderedPNG();
// On teardown: stop work, release data/scratch, and retain canvas pixels/DOM.
display.dispose();
```

| Method/property | Contract |
|---|---|
| canvas | Stable caller-owned output element, also readable after disposal. Omit factory canvas to create a detached output. |
| state | Frozen snapshot: hasImage, sourceKind (still/related/null), frozen settings, output, mode, playing, phase (phaseA/phaseB/null), phaseDurationMilliseconds, loading, animating, disposed. |
| setImage(input, options?) | Promise resolving to canvas after success. Same PNG/raw/owned/prepared/accepted still inputs as renderColodore, plus prepared/accepted related-phase pairs from the same package instance. Source options are mapping, signal, limits, diagnosticColorLimit. |
| updateSettings(patch) | Synchronous partial update of current settings. Validate the full merged settings and render before publishing them. Empty/unchanged patches do not render. |
| resetSettings() | Restore public setting defaults; retain output/mode/source/playback choices. |
| setOutput(output) | Synchronous validated signal/2x/3x display geometry change; retain settings. |
| setMode(pixels or display) | Synchronous mode change. Pixels is canonical intent RGBA at original raster dimensions; Display is Colodore output using current settings/output. |
| play() / pause() | Change the playback preference. Pause holds the current phase; play resumes it after a fresh full interval. Only related input in Display mode schedules a loop. |
| setPhaseDuration(milliseconds) | Set a finite value of at least 1 ms and start a fresh interval. Default is 20 ms. |
| readback() | Owned width/height/Uint8ClampedArray RGBA snapshot of the last generated frame, independent of canvas edits or later updates. |
| exportIndexedPNG(options?) | Promise of indexed PNG Blob for currently visible accepted phase in Display, or intent for Pixels/still input. Preserves the accepted mask. |
| exportRenderedPNG(options?) | Promise of RGB PNG Blob from owned current readback; uses the existing opaque-only encoder policy. |
| addEventListener / removeEventListener | Listen for render, statechange, or asynchronous playback error. Event detail contains a frozen state snapshot. |
| dispose() | Idempotently abort pending preparation, cancel the loop, release retained image/frame/scratch state, and leave output pixels/dimensions/CSS/DOM intact. |

The controller owns accepted indices and reuses them for controls; settings/output updates do not decode or rematch. Prepared still imports accept explicit mapping state/arrays. Prepared related pairs use shared acceptance; an explicit mapping state/array reviews the reconstructed intent while preserving phase-only matching policy. Accepted values already carry their mapping and reject an additional mapping option. Raw bytes/settings/review choices are owned snapshots. Image replacement retains current settings, output, mode, timing, and playing preference, starting a new related source at phase A.

After source options validate, a new setImage call aborts/supersedes the previous pending source request. Superseded requests reject controller/superseded; canceled current requests reject controller/aborted; disposed requests reject controller/disposed. Failed source validation, PNG preparation, render geometry, cancellation, or stale completion cannot overwrite the old accepted output. Old laced playback continues while a replacement prepares and after replacement failure. Valid setting/output/mode changes during loading update the current image and apply to the eventual latest source. Invalid settings/source options leave valid parameters/output intact; invalid source options do not replace an already pending request. Source/render work finishes offscreen before committing canvas pixels. Calling setters after disposal fails; state/canvas and listener removal remain available.

Pixels mode shows the accepted canonical intent, including binary transparency, at its natural width/height. Display mode shows the existing opaque CRT surface and follows output geometry. Settings/output remain stored in Pixels mode for a return to Display. readback before the first source fails with controller/noImage. Indexed/rendered export snapshots remain independent during playback/replacement/disposal. Rendered export retains pngExport/nonOpaqueRenderedPixel for transparent Pixels frames; use indexed export to preserve their mask. Export options/errors remain those of the public PNG encoders; no download UI or URL is created.

```js
import {preparePNG, prepareRelatedPhases} from "@c64displaykit/canvas";

const phaseA = await preparePNG(fileA);
const phaseB = await preparePNG(fileB);
const pair = prepareRelatedPhases({phaseA, phaseB, evenColumnPhase: "phaseB"});
await display.setImage(pair); // Shared proposal acceptance; phase A shown first.
display.pause();
display.setMode("pixels"); // Reconstructed intent, with no loop.
display.setMode("display");
display.play(); // Controller owns phase A/B presentation.
```

The loop uses the canvas's owning window and requestAnimationFrame timestamps. It starts with phase A, advances at elapsed phase-duration boundaries, and skips missed slots by parity rather than replaying a burst. The browser can pause callbacks while hidden, and its refresh rate limits visible phase changes; this is presentation timing, not a promise of physical PAL refresh. Pixels mode cancels scheduling while retaining the play preference. Return to Display resumes the held phase with a fresh interval if playing. Pause/replacement/disposal leave at most one scheduled callback per active controller. Still images have no loop. A synchronous phase-render failure pauses playback, keeps the last frame, and emits error; play can resume after the condition is corrected.

render events occur after successful source/settings/output/mode/phase draws, with detail.reason identifying the trigger. statechange covers loading, parameter, play/pause, timing, and disposal changes. Method failures throw/reject structured C64ImportError; core/PNG stage errors keep their domain, and controller validation/lifecycle failures use controller with code/details and optional cause. Asynchronous loop failures arrive through error with detail.error. Pages/components own labels, controls, DOM attachment/removal, and event forwarding. Removing a canvas alone does not dispose its controller; the component below handles connection/disconnection cleanup.

For exact equivalence to the one-shot path, each newly generated Display frame uses a fresh renderer core and releases its scratch surfaces immediately, while retaining accepted input indices and one stable output element. The controller caches at most one still frame or two related phase frames for the current settings/output. Stable laced playback copies cached frames; source or parameter changes regenerate them without decoding/rematching. A retained Chromium core produced a one-level difference after a long calibration/output/revision sequence; the isolated diagnostic reproduces that with the unchanged low-level renderer. No renderer math, allocation hints, historical threshold, or source reference is changed. This initial managed implementation allocates Canvas scratch when generating a new parameter result; stable playback reuses its two cached phase outputs. Later scratch-reuse optimization needs the same pixel/lifecycle gates. [Story 10 verification](../docs/IMAGE_IMPORT_STORY_10_VERIFICATION.md) records the diagnostic and both deterministic/real-clock tests.

## c64-display Web Component

Import @c64displaykit/canvas/component explicitly to register c64-display. Default/core/PNG/convenience/controller imports do not register an element or allocate DOM state. The component entry exports C64DisplayElement and registerC64Display(); repeated registration or another copy of this component contract returns the first registered constructor, while an unrelated existing c64-display fails with component/registrationConflict. In Node/SSR, importing the entry is safe, C64DisplayElement is null, and calling registerC64Display throws component/browserUnavailable. Client registration runs in the browser; no framework or build tool is required when importing the served ES-module file directly.

```html
<c64-display
  src="/artwork.png"
  brightness="55"
  output="presentation-3x"
  alt="C64 artwork through Colodore"
></c64-display>
<script type="module">
  import "./Browser/src/component.js";
</script>
```

Only src is required: `<c64-display src="/artwork.png"></c64-display>` renders automatically using all public defaults, including Display mode and presentation-3x output. Every display attribute/property is optional.

With an installed package/import map/bundler, the import is @c64displaykit/canvas/component. The direct file path above assumes the page is served from the repository root. Serve PNG/module files over HTTP; opening a module page through file:// is subject to normal browser fetch restrictions. The example uses the actual PNG raster size with no fitting or palette reduction. src must decode as a supported PNG under the existing visible-color/alpha policy. It follows normal fetch/CORS behavior, resolves against the element's current document base URI, and reports HTTP/network/PNG/preparation failures. File/Blob input through image remains local and creates no upload.

| Attribute | Property | Values and missing default |
|---|---|---|
| src | src | PNG URL; absent/empty means no selected source. |
| alt | alt | Accessible image label; absent uses "C64 artwork", empty makes the canvas decorative. |
| brightness | brightness | Finite number 0...100; 50. |
| contrast | contrast | Finite number 0...100; 100. |
| saturation | saturation | Finite number 0...100; 50. |
| scanlines | scanLines | Boolean; true. |
| hanover-bars | hanoverBars | Boolean; false. |
| chroma-subsampling | chromaSubsampling | Boolean; true. |
| delay-line | delayLine | Boolean; true. |
| delay-type | delayType | full-chroma or u-only-1084; full-chroma. |
| chip-revision | chipRevision | vicii-normal or vicii-first; vicii-normal. |
| output | output | signal-rgb, presentation-2x, presentation-3x; presentation-3x. |
| mode | mode | display or pixels; display. |
| playing | playing | Boolean playback preference; true. Only related input in Display schedules a loop. |
| phase-duration | phaseDurationMilliseconds | Finite milliseconds at least 1; 20. |
| None | image | PNG File/Blob/Uint8Array/ArrayBuffer, decoded RGBA, or same-package owned/prepared/accepted still/related values. |
| None | settings | Frozen effective settings; assignment replaces settings using public defaults for omitted fields and reflects all setting attributes. |
| None | ready | Promise of the current source attempt's output canvas. |
| None | canvas | Current internal output HTMLCanvasElement; also exposed as the canvas CSS part. |
| None | state | Frozen snapshot of status, last error, and current controller state (or null while disconnected). |

Boolean attributes accept a bare attribute, an empty string, or true as true, and false as false (case-insensitive, surrounding whitespace allowed). Removing any display attribute restores its library default. Enum values use the exact strings in the table; empty numeric attributes and invalid ranges/types fail. Individual properties use typed numbers/booleans/strings and reflect attributes; null/undefined removes a display attribute and restores its default. Invalid attributes emit error and retain the last valid effective value/output; the invalid text remains in the DOM until corrected. Invalid programmatic display properties/settings emit error and throw a structured error. A later successful source or setting change clears the visible error. Host id, class, style, and ordinary attributes remain page-owned.

```js
const element = document.querySelector("c64-display");
element.addEventListener("error", event => console.log(event.detail.error));
element.image = file; // Replaces src; no upload or caller-written PNG plumbing.
const canvas = await element.ready;
element.settings = {brightness: 60, scanLines: false};
element.output = "presentation-2x";
const pixels = element.readback();
const renderedPNG = await element.exportRenderedPNG();
```

The latest src/image assignment chooses the source. image removes src; setting src selects URL input. Assignment owns byte/raw-RGBA snapshots immediately, including before connection, and getters do not expose mutable internal input bytes. Native Blobs from another document are normalized without reading their payload before PNG preflight. Prepared/accepted inputs keep their core ownership and reviewed mapping. Component preparation automatically accepts the valid proposal; review UIs can supply an accepted value. Changing display parameters reuses prepared indices without refetch/decode. The component caches the successfully prepared source for reconnection; URL cache reuse requires the same resolved address, so moving to a different document/base can refetch a relative source.

Before a source is selected, ready waits for the first source attempt. src/image assignment establishes readiness synchronously; await element.ready after assigning a source or appending a preconfigured element. Subsequent source selection supersedes/rejects the previous pending ready promise with component/superseded. Disconnect rejects pending readiness with component/disconnected and reconnect creates a fresh attempt. Clearing image or src stops work/playback, clears output, and rejects that selection with component/noSource. Identical attribute values do not reload. Method/property failures are distinct from source readiness: invalid parameter changes emit/throw while ready continues to describe the latest source attempt. The component internally observes rejected promises so attribute-only pages need no catch handler; callers awaiting ready still receive the rejection.

| Event | Detail and timing |
|---|---|
| loading | status after a connected source attempt starts; host aria-busy is true. |
| render | canvas, committed controller state, reason (source/settings/output/mode/phase), and component status; after a successful draw. |
| ready | canvas, controller state, and ready status after the latest source succeeds; ready is resolved. |
| error | Structured C64ImportError in detail.error and error status for source/parameter/playback failures. |

Events bubble and cross shadow boundaries. Source errors preserve the core/PNG domain/code/details; URL HTTP errors use component/httpError with status/url, transport/CORS uses component/sourceLoadFailed, and component input/registration/lifecycle errors use component. Failed/superseded preparation cannot commit stale output. The previous valid picture or laced playback remains while loading and after failure. Settings changed during loading affect current output and the eventual latest source. DOM labels, controls, review, download URLs/filenames, and event interpretation remain consumer-owned.

The open shadow root contains a responsive canvas part and a status part. Use ::part(canvas), ::part(status), and --c64-display-background, --c64-display-status-color, or --c64-display-image-rendering for styling. A named fallback slot replaces the default idle/loading/error message with page-owned content. Default canvas CSS uses width 100%/height auto inside a host constrained to max-width 100%; CSS sizing does not change intrinsic rendered pixels. Pixels mode defaults to pixelated CSS sampling and Display to auto. The output canvas has an accessible img role and alt-derived label, with a separate polite status region and host aria-busy. The component applies no global page styles or chooser/gallery UI.

```css
c64-display { width: 640px; }
c64-display::part(canvas) { border-radius: 4px; }
c64-display { --c64-display-background: #222; }
```

Related-phase input is supplied through image as a prepared pair or reviewed accepted pair. mode pixels shows canonical reconstructed intent at original dimensions; display alternates shared accepted phases through the controller. playing/phaseDurationMilliseconds and play()/pause() delegate to the same controller clock, missed-slot, cached-frame, and error policy described above. Indexed export selects intent or the current Display phase; rendered export snapshots the visible frame and retains the opaque-only PNG policy for transparent Pixels input. The component owns start/disconnect/reconnect scheduling; pages supply data and optional playback controls without a frame loop. Layered documents remain deferred.

```js
// pair comes from prepareRelatedPhases; acceptedPair may carry reviewed choices.
element.image = acceptedPair;
await element.ready;
element.pause();
element.mode = "pixels";
element.mode = "display";
element.play();
// Removing the element aborts pending loading, disposes its controller, and
// cancels phase callbacks. Reinsert it to create a controller from cached data.
element.remove();
```

Removal preserves the detached canvas's last pixels while releasing controller/frame/scheduling resources. Reinsertion keeps current parameters and play preference, reuses prepared source where possible, and starts a related source at phase A. Document adoption recreates the canvas in the new document's realm and resolves relative URLs there; canvas identity can change on adoption, so read canvas after ready or use the CSS part. readback()/exportIndexedPNG()/exportRenderedPNG() delegate to the connected controller with owned snapshots; while disconnected they fail with component/disconnected. Decoder abort cleanup settles asynchronously after readiness rejection, with no late output commit. [Story 11 verification](../docs/IMAGE_IMPORT_STORY_11_VERIFICATION.md) records exact engine/package pixels, lifecycle, CORS/HTTP failures, registration, and pending user checks.

## Public Renderer

Use the package entry with a bundler/import map, or import its ES-module file directly from a locally served checkout:

```js
import {createColodoreRenderer} from "./src/index.js";

const renderer = createColodoreRenderer();
const image = {width: 320, height: 200, indices: new Uint8Array(320 * 200)};
const canvas = renderer.render(image); // 900x598, public default settings
// Append canvas where your application wants it displayed.

renderer.render(image, {
  output: "presentation-2x",
  settings: {brightness: 55, scanLines: false},
});
const {width, height, rgba} = renderer.readback();
renderer.dispose();
```

createColodoreRenderer({canvas}) accepts a caller-owned HTMLCanvasElement; omit it to create a detached output element. A real iframe-owned canvas is accepted. The same element is returned from every successful render, including output mode changes. The renderer owns its 2D rendering state while drawing; each successful render resets output dimensions, transforms, clipping, alpha, and compositing before an exact byte copy. DOM placement, ID, data attributes, and CSS remain caller-owned. Use a distinct output canvas for each independent renderer.

render(image, {settings?, output?}) is synchronous. It snapshots and validates the indexed input, settings, and output mode before changing the supplied canvas. Each call begins with public defaults; omitted settings do not inherit a previous render. The default output is presentation-3x. No page IDs, sliders, remote images, gallery state, or animation loop are required.

readback() returns {width, height, rgba}, with an owned Uint8ClampedArray containing the last generated opaque sRGB RGBA frame. Repeated snapshots do not share bytes. Subsequent renders, input mutation, output-canvas edits, and mutation of another snapshot do not alter a held snapshot. Editing the output canvas also does not alter the renderer's last generated frame. readback before the first render throws.

dispose() is idempotent. It resets/releases the nine internal scratch canvases and drops the cached frame/output references. It leaves the output element, its dimensions, and its last visible pixels in place. render and readback after disposal throw; create a new renderer to resume. There is no scheduling to stop.

The public API requests drawing-oriented Canvas contexts with willReadFrequently=false to preserve the original interpolation, while still capturing an owned byte frame on every render. Story 4 corrected the earlier readback-oriented choice after WebKit golden comparisons demonstrated that it changed output. The browser controls the underlying implementation of that hint. Original/port parity is tested in the same engine and allocation mode; exact equivalence to historical captures or every browser engine is not claimed. The internal core's source-default and drawing-oriented diagnostics remain separate verification paths. The public configuration contains no Canvas allocation option.

## Data Contract

```js
import {
  createIndexedImage,
  normalizeSettings,
  settingsFromConfiguration,
  outputDimensions,
  COLODORE_REFERENCE_SETTINGS,
} from "./src/contract.js";

const image = createIndexedImage({
  width: 320,
  height: 200,
  indices: new Uint8Array(320 * 200),
});
const settings = normalizeSettings({brightness: 55});
const referenceSettings = normalizeSettings(COLODORE_REFERENCE_SETTINGS);
const outputSize = outputDimensions("presentation-3x");
// The same data helpers are exported from ./src/index.js.
```

Input contains exactly width * height canonical indices 0...15 in row-major order. createIndexedImage snapshots the caller's bytes. Its returned indices remain a mutable typed array; render also snapshots inputs at its boundary. Inputs keep their original positive integer width/height, including border-inclusive rasters. A 160x200 raster is rendered as 160x200; logical multicolor cell expansion and RGB mapping remain caller-owned. INPUT_WIDTH/INPUT_HEIGHT are standard 320x200 convenience defaults, not validation requirements.

normalizeSettings accepts partial camelCase settings, rejects unknown keys and invalid types/ranges, and returns a frozen settings object. Public defaults match native DisplayKit: Hanover bars off and full-chroma delay. COLODORE_REFERENCE_SETTINGS enables Hanover bars and U-only 1084 delay to match the original page/captures. Other public settings are brightness/contrast/saturation 0...100, scanLines, chromaSubsampling, delayLine, and chipRevision vicii-normal|vicii-first.

settingsFromConfiguration accepts the complete version-1 native JSON schema; configurationFromSettings exports it. Unknown/missing keys, unsupported versions, and wrong values fail explicitly. outputDimensions(output, image) derives geometry from the raster; omitting image uses standard 320x200 defaults. signal-rgb keeps width/height. Presentation at scale 2 or 3 is round(width * scale * 15 / 16) by (height - 1) * scale + 1; standard output remains 600x399 or 900x598. No fitting, padding, or cropping is added to the input. Square-pixel output and expert source sliders remain unsupported.

Input and output canvases are bounded by MAX_CANVAS_DIMENSION (16,384 per side) and MAX_CANVAS_PIXELS (16,777,216 total); invalid or oversized geometry is rejected before changing the output. Signal readback retains the original internal 3x presentation pass, so that scratch output must also fit these limits. Chroma subsampling uses max(1, floor(width / 2)) columns, including odd-width and one-column inputs. Scratch resources resize when geometry changes; readback ownership and disposal are unchanged.

## Source And License

The public entry/wrapper, contract, and tests are new GPL-2.0-or-later project code. The internal renderer adapts Pepto's original VIC-II code and retains its separate attribution and unresolved source terms. [NOTICE.md](NOTICE.md) distinguishes those terms from the project grant; package metadata points to that notice. The pinned HTML and artwork stay outside the package's files list. [The source audit](../docs/COLODORE_CANVAS_SOURCE_AUDIT.md) records the extraction boundary and browser-specific behavior to preserve.

## Internal Canvas Verification

The verification page runs numerical tests automatically when opened in a real browser. It is a test harness, not the public example or manual UI acceptance.

From the repository root:

```sh
node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-story2-report.json 8765
```

Open http://127.0.0.1:8765/Verification/Browser/story2.html, wait for its pass/fail result, then check the saved report in another terminal:

```sh
node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-story2-report.json
```

The server binds only to loopback and serves verification code, the pinned reference, its manifest, and existing package-owned golden PNGs. It does not fetch the live site or install browser dependencies. Stop it with Ctrl+C after checking. The page requires a real browser's Canvas 2D and a local secure context for source hashing; Node contract tests do not replace it.

Default execution preserves the original context attributes, pipeline, and RGB-stage/display topology. Optional diagnostic pages use ?mode=cpu (willReadFrequently=true) or ?mode=drawing (willReadFrequently=false) identically in the original and port. These are internal test settings, not public display configuration keys. Canvas allocation hints can change sampling/compositing results, so comparisons are exact within an engine/mode and historical capture metrics are reported separately.

The 729-comparison suite covers four synthetic inputs, 58 setting profiles, three output modes, three existing artwork inputs, and consecutive renders with scanlines/settings/size changes. Its primary gate requires exact RGBA against the original. The six original → historical PNG comparisons are baseline measurements; discrepancies stay explicit for the later browser-golden story and do not broaden its thresholds. [The Story 2 record](../docs/CANVAS_STORY_2_VERIFICATION.md) records tested engine versions and limits.

## Public API Verification

From the repository root, serve the Story 3 page and save its report:

```sh
node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-story3-report.json 8765
```

Open http://127.0.0.1:8765/Verification/Browser/story3.html, wait for the result, then run:

```sh
node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-story3-report.json
```

The public suite checks 1,458 exact original/port comparisons across owned and supplied output canvases, plus snapshot/context/lifecycle pixel checks and nine lifecycle gates. The original uses the same drawing-oriented Canvas attributes as the public API. [Story 3 verification](../docs/CANVAS_STORY_3_VERIFICATION.md) records the actual engine and results. This automated page is separate from the visible example and user interaction acceptance.

## Cross-Engine And Historical Golden Verification

[The pinned test runner](../Verification/Browser/Runner/README.md) executes actual Chromium and WebKit at 1x/2x device density without changing the renderer's runtime dependencies. Both engines reproduce the pinned original exactly. WebKit also matches all historical PNGs exactly; Chromium retains four historical-capture comparisons outside the unchanged maximum-difference limit. The full strict command fails for those differences, while the explicitly selected source-only gate passes. [Story 4 verification](../docs/CANVAS_STORY_4_VERIFICATION.md) records the measurements; [the user acceptance](../docs/BROWSER_COMPATIBILITY_ACCEPTANCE.md) closes project acceptance for this known limitation without changing the strict numerical result.

## Visual Example And Packed Consumer

Run `node Examples/Browser/serve.mjs` from the repository root and open http://127.0.0.1:8765/Examples/Browser/. [The example guide](../Examples/Browser/README.md) covers local PNG selection/drop and generated artwork, live calibration, source comparison, 2x/3x/signal output, revision/effect controls, PNG export, and version-1 settings save/load. No dependency install is needed for the visual example.

The pinned test-only runner's verify-example.mjs creates an actual renderer npm archive, installs it offline in an independent temporary consumer, and compares browser output with checkout output. The archive keeps only intentional source and license/notice files. The example, test/source reference assets, and verification tools are not runtime package resources. [Story 5 verification](../docs/CANVAS_STORY_5_VERIFICATION.md) records the automated checks. User experience remains pending; Story 4's measured variation has separate explicit acceptance.

The visual consumer accepts local PNGs through the public preparation/export adapters. It preserves original dimensions and binary transparency, rejects partial alpha and more than sixteen visible colors, and uses the shared perceptual proposal. [Story 8 verification](../docs/IMAGE_IMPORT_STORY_8_VERIFICATION.md) records that policy; the earlier [strict palette](../docs/STRICT_PNG_PALETTE_VERIFICATION.md) and [PNG demo](../docs/PNG_DEMO_VERIFICATION.md) records remain historical evidence.

## Original-Size Geometry Verification

The original-size follow-up has its own [verification record](../docs/ORIGINAL_SIZE_CANVAS_VERIFICATION.md). Run node Verification/Browser/Runner/verify-geometry.mjs with the pinned browser environment to compare even-width variable rasters against the unchanged original function bodies with page geometry globals supplied by the adapter. Odd widths and degenerate edges are extensions, checked separately for output geometry, opacity, exact flat-white signal, fresh/reused equality, and oversized-input preservation. Historical 320x200 source/PNG gates remain separate and unchanged.

## Independent Three-Layer Examples

Run node Examples/Browser/serve.mjs from the repository root and use /Examples/Browser/Core/ for editable mapping review/indexed export, /Examples/Browser/Convenience/ for one-call image → Canvas, or /Examples/Browser/Component/ for src-only display plus optional file/phase controls. The existing lab now consumes createColodoreDisplay while keeping its original-color Source preview and controls. [The example guide](../Examples/Browser/README.md) explains setup/copying and sample provenance. [Story 12](../docs/IMAGE_IMPORT_STORY_12_VERIFICATION.md) records equivalent decisions/pixels through the actual installed entries, expanded archive/license inventory, and final automated/manual gates. The package remains private and is not published by these checks.

## Source Recognition And Retained Review

Prepared and accepted values expose sourcePaletteRecognition as a frozen {kind, paletteIDs, isRecognized} object. kind is canonical, known, or inferred, based on the actual validated matching path. paletteIDs is a frozen sorted array of agreeing profiles for known matches, or empty otherwise. Accepted values additionally expose preparedImport and usesProposedMapping, preserving original source data and distinguishing edited targets from the initial proposal. The default import APIs, controller, and component still accept/render the same indices; page-owned review can use the retained preparation and current acceptedMappings. [The shared API guide](../docs/SOURCE_PALETTE_RECOGNITION.md) defines ownership and edit behavior.
