# C64DisplayKit Canvas Port

This private ES-module package is the browser portion of C64DisplayKit. The package exports a reusable Colodore VIC-II Canvas renderer and its indexed-image/settings contract. It has no page-library dependencies and performs no playback or rendering scheduling. [The five-story plan](../docs/CANVAS_PORT_PLAN.md) records its original-source comparisons, remaining historical-browser compatibility and example acceptance.

The renderer requires a browser document and HTML Canvas 2D. Importing the package creates no DOM state; Node can use its data contract. Requirements for Node tests: Node.js 22 or later. The Node minimum is a test-tool requirement, not a claim about browser compatibility.

```sh
cd Browser
npm test
```

No npm install is needed: there are no dependencies. No package is published and the package remains private. Its initial 0.1.0 manifest version is independent of the native library or a consuming app's version.

## Planned Image And Component APIs

[The image import and browser display plan](../docs/IMAGE_IMPORT_AND_BROWSER_DISPLAY_PLAN.md) extends the verified native model into three browser layers: core import/mapping/rendering, image → Canvas convenience APIs, and c64-display with managed lifecycle. Its native baseline and PNG metadata/order stories are complete; the other ten stories and those new browser APIs/exports remain unimplemented. The current public renderer is described below.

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

The visual consumer also accepts local PNGs through demo-owned RGB conversion. That helper preserves the PNG raster dimensions, composites alpha onto black, rejects more than sixteen decoded colors, and maps valid palettes one-to-one to distinct C64 indices. It stays outside the renderer package; the renderer accepts variable-sized canonical indexed rasters. [Strict PNG palette verification](../docs/STRICT_PNG_PALETTE_VERIFICATION.md) records the color boundary, distinct assignments, and file-selection/drop error preservation; the initial [PNG demo record](../docs/PNG_DEMO_VERIFICATION.md) remains historical evidence.

## Original-Size Geometry Verification

The original-size follow-up has its own [verification record](../docs/ORIGINAL_SIZE_CANVAS_VERIFICATION.md). Run node Verification/Browser/Runner/verify-geometry.mjs with the pinned browser environment to compare even-width variable rasters against the unchanged original function bodies with page geometry globals supplied by the adapter. Odd widths and degenerate edges are extensions, checked separately for output geometry, opacity, exact flat-white signal, fresh/reused equality, and oversized-input preservation. Historical 320x200 source/PNG gates remain separate and unchanged.
