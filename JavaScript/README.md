# CRTDisplayKit JavaScript Engine

CRTDisplayKit's engine for the browser: C64 import and color mapping, and the VICE and CRT-Geom Deluxe renderers on the CPU and in WebGL 2, behind one display controller that draws into a canvas. C64 art maps to the C64's sixteen color indices and renders by default with the PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10. Any other picture renders in its own colors, at the pixel aspect of the machine it came from, by default with MAME 0.289's CRT-Geom Deluxe preset. Either renderer draws both, and a caller who knows what a picture is can say so instead of having it recognized.

The engine has no user interface. Products build theirs on it: the `<crt-monitor>` web component in the [CRT Monitor](https://github.com/angelday/crt-monitor) repository is one, and keeps a built copy of this engine.

## Quick Start

```sh
git clone --branch 0.4.0 https://github.com/angelday/CRTDisplayKit.git
cd CRTDisplayKit
npm ci --prefix JavaScript
npm run build --prefix JavaScript
```

The build writes `dist/crtdisplaykit.js`, one self-contained, unminified ES module with the palettes and shaders inside. Import it from a page or bundle it into your own build:

```js
import { createDisplayController } from "./crtdisplaykit.js";

const display = createDisplayController({ renderer: "vice", output: "2x" });
document.body.append(display.canvas);

const response = await fetch("./artwork.png");
await display.setImage(new Uint8Array(await response.arrayBuffer()), { kind: "c64" });
```

For a picture in its own colors, use `renderer: "crt-geom-deluxe"`, a `pixelAspect` such as `"snes"`, and `kind: "rgb"`. Both choices can be left to the picture's colors:

```js
const display = createDisplayController();
await display.setImage(pngBytes);
display.state.pictureKind;    // "c64" for C64 art, "rgb" for anything else
display.state.activeRenderer; // "vice" for C64 art, "crt-geom-deluxe" for anything else
```

With the package installed, the import is `import { createDisplayController } from "crtdisplaykit"`. The package is private and not published to a registry. The browser needs ES modules and Canvas 2D; WebGL 2 is used when present.

## Exports

| Export | What it is |
|---|---|
| `createDisplayController(options?)` | A display that prepares a picture, renders it into a canvas, and plays laced pairs and animations; see [The Display Controller](#the-display-controller). |
| `preparePicture(input, options?)` | Prepares decoded RGBA, or `{width, height, rgba}`, as the `kind` in the options: `"c64"` for C64 art or `"rgb"` for its own colors. Without one, as C64 art when it is and in its own colors otherwise. The prepared picture's `hasC64Colors` tells whether C64 art's colors are C64 colors, and is `null` for a picture in its own colors. See [Pictures And Color Mapping](#pictures-and-color-mapping). |
| `preparePNGPicture(input, options?)` | The same for PNG bytes, a `Blob`, or an `ArrayBuffer`. Async. |
| `prepareGIFAnimation(input, options?)` | Decodes GIF bytes, a `Blob`, or an `ArrayBuffer` into an animation of one `kind` across every frame, with each frame's picture and timing and how many times it plays. Async. See [Animations](#animations). |
| `prepareImageFile(input, options?)` | Prepares PNG or GIF bytes, a `Blob`, or an `ArrayBuffer` by their signature: a PNG as `preparePNGPicture` does and a GIF as `prepareGIFAnimation` does. Async. |
| `preparePNG(input, options?)` | Decodes a PNG and prepares it for C64 import review, with its proposed mapping, palette recognition, and mapping state. Async. |
| `createDecodedRGBAImage({width, height, rgba, colorSpace?, alphaMode?})` | A checked, owned copy of decoded pixels. |
| `prepareRelatedPhases({phaseA, phaseB, evenColumnPhase?, limits?})` | Joins two prepared C64 imports into a laced pair with one shared mapping and a reconstructed intent. |
| `evenColumnPhaseIndex(first, second)` | `0` or `1` for the decoded phase that holds the even columns, or `null` when the pair does not say. |
| `C64ImportError` | The class of every error the engine throws, with `domain`, `code`, and `details`. |
| `validateLimits(width, height, limits?)` | Throws `preparation/imageTooLarge` for a size beyond the limits. |
| `importValueKind(value)` | `"decoded"`, `"picture"`, `"animation"`, `"prepared"`, `"mapping"`, `"accepted"`, `"relatedPrepared"`, or `"relatedAccepted"` for a value the engine made, and `undefined` for anything else. |
| `RENDERERS`, `DEFAULT_RENDERER` | `["auto", "vice", "crt-geom-deluxe"]` and `"auto"`. |
| `activeRenderer(renderer, pictureKind)` | The renderer that draws a `"c64"` or `"rgb"` picture for a choice. |
| `displayPalette(settings, renderer?)` | The sixteen colors a renderer draws C64 indices in with its CRT effects off, which Pixels mode uses. |
| `OUTPUTS`, `DEFAULT_OUTPUT`, `validateOutput(output)` | `["2x", "3x"]`, `"2x"`, and its check. |
| `DEFAULT_DISPLAY_SETTINGS`, `normalizeDisplaySettings(overrides?)` | Every renderer setting at its default, and a complete, checked settings object from a partial one. |
| `DEFAULT_CRT_GEOM_DELUXE_SETTINGS` | CRT-Geom Deluxe's defaults under their own names. |
| `PIXEL_ASPECT_PRESETS`, `DEFAULT_PIXEL_ASPECT` | The pixel aspect presets and `"auto"`. |
| `activePixelAspect(pixelAspect, pictureKind)` | The preset or number a `"c64"` or `"rgb"` picture is drawn at for a choice: for `"auto"`, `"c64"` or `"square"`. |
| `pixelAspectValue(pixelAspect, pictureKind)` | The number that choice stands for. |
| `version` | The package version the bundle was built from, or `"source"` from unbundled source. |

Nothing else is exported; files under `src/internal/` are not part of the interface.

## The Display Controller

`createDisplayController(options)` returns a display that owns its canvas, the picture it shows, rendered frames, and the clock for laced pairs and animations. It throws `controller/browserUnavailable` outside a browser.

| Option | Values | Default |
|---|---|---|
| `canvas` | An `HTMLCanvasElement` to draw into; it stays a 2D canvas. | A new canvas. |
| `renderer` | `auto`, `vice`, or `crt-geom-deluxe` | `auto`: VICE for C64 art, CRT-Geom Deluxe otherwise |
| `settings` | A partial settings object; see [Settings](#settings). | `DEFAULT_DISPLAY_SETTINGS` |
| `output` | `2x` or `3x` | `2x` |
| `mode` | `display`, with the CRT, or `pixels`, sharp pixels at the same size | `display` |
| `aspectCorrection` | `true` draws pixels at their aspect; `false` draws square pixels. | `true` |
| `pixelAspect` | `auto`, a preset name, or a ratio from 0.25 to 4 | `auto`: the PAL C64's for C64 art, square pixels otherwise |
| `deviceScale` | Device pixels per CSS pixel that Display frames are drawn at | `1` |
| `playing` | Whether a laced pair alternates its phases and an animation plays | `true` |
| `phaseDurationMilliseconds` | How long each phase of a laced pair shows, at least 1 | `20` |
| `webgl` | `false` keeps Display frames on the CPU. | `true` |

| Member | What it does |
|---|---|
| `setImage(input, options?)` | Prepares, accepts, and draws a picture, and resolves with the canvas. The previous frame stays visible until then. `input` is PNG or GIF bytes (`Uint8Array`, `ArrayBuffer`, `Blob`), `{width, height, rgba}` or a decoded image, a prepared picture or animation, a prepared or accepted C64 import, or a prepared or accepted laced pair. Options are `kind` (`"c64"` or `"rgb"`, what an encoded or decoded picture is; without it, its colors decide, and a prepared one has its kind already), `mapping` (a mapping state or `[{sourceColor, targetIndex}]`, for C64 art only, covering every frame of an animation), `signal`, `limits`, and `diagnosticColorLimit`. A newer call supersedes an older one, which rejects with `controller/superseded`. |
| `updateSettings(patch)`, `replaceSettings(settings?)`, `resetSettings()` | Change some settings, replace all of them with omitted ones at their defaults, or restore the defaults. |
| `setRenderer`, `setOutput`, `setMode`, `setAspectCorrection`, `setPixelAspect`, `setDeviceScale` | Change one parameter. A change the visible frame depends on redraws it. |
| `play()`, `pause()`, `setPhaseDuration(milliseconds)` | Control playback. `play()` also starts an animation that has ended again from its first frame. The phase duration is a laced pair's; an animation keeps its frames' own. |
| `setFrameIndex(index)` | Shows an animation's frame, from `0` to `frameCount - 1`. Playback, when playing, continues from it within the current play, so an animation that has ended plays on to its last frame again; pause first to step through frames. Throws `controller/noAnimation` without an animation and `controller/invalidFrameIndex` for an index outside it. |
| `readback()` | An owned `{width, height, rgba}` copy of the visible frame at one pixel per CSS pixel; `rgba` is a `Uint8ClampedArray`. |
| `dispose()` | Stops playback, aborts loading, and releases the picture. Any later call throws `controller/disposed`. |
| `canvas`, `state`, `frameSize`, `sourceSize`, `sourcePalette` | The canvas; a frozen snapshot of the parameters, `hasImage`, `sourceKind` (`"still"`, `"related"`, or `"animation"`), `pictureKind`, `hasC64Colors`, `activeRenderer`, `activePixelAspect`, `phase`, an animation's `frameIndex`, `frameCount`, and `ended`, `loading`, `animating`, `accelerated`, and `disposed`; the visible frame's size in CSS pixels; the picture's size; and, for C64 art, the picture's own color at each of the sixteen indices, or `null` for an index it does not use. |
| `addEventListener(type, listener)`, `removeEventListener` | `render` after the visible frame changes, with `detail.reason`: `source`, `settings`, `renderer`, `output`, `mode`, `aspectCorrection`, `pixelAspect`, `phase`, `frame`, or `devicePixelRatio`. `statechange` after `state` changes, including when an animation ends. `error` when playback fails, with `detail.error`. Every `detail` carries `state`. |

The canvas holds `deviceScale` device pixels per CSS pixel in Display mode; size it with CSS at `frameSize`. A display that should stay sharp on a high-density screen passes `Math.round(devicePixelRatio)` and updates it with `setDeviceScale` when the ratio changes.

For a laced pair in Display mode, readback captures the current phase; in Pixels mode, the reconstructed intent. For an animation, it captures the current frame in either mode.

### Errors

Every error is a `C64ImportError` with `domain`, `code`, `details`, and sometimes `cause`. Check the fields, not the message. The controller's own are in the `controller` domain, such as `invalidOptions`, `invalidSettings`, `invalidInput`, `invalidMapping`, `aborted`, `superseded`, `noImage`, `noAnimation`, `invalidFrameIndex`, `renderFailed`, and `disposed`. Errors from PNG and GIF decoding (`pngMetadata`, `pngAdapter`, `gifAdapter`) and import (`preparation`, `mapping`, `relatedPhase`) keep their own domains. GIF decoding fails with `gifAdapter/invalidGIF` for bytes that are not a GIF, `unreadableImage` for one cut short before its first frame, `noFrames` for one without an image, `animationTooLarge` past the animation limit, `invalidGIFInput`, and `aborted`.

## Pictures And Color Mapping

A picture keeps its dimensions; import performs no quantization or resizing. It is C64 art when it has at most sixteen visible colors, no partially transparent pixel, and C64 colors: canonical colors, a known palette's, or each within a CIEDE2000 distance of 22 of the C64 color the mapping proposal gives it. Every known C64 palette is within that distance; sixteen-color palettes of other machines, such as EGA, PICO-8, and the ZX Spectrum, are not. `hasC64Colors` reports that color test. C64 art maps to C64 indices: exact canonical colors take priority, followed by [known palette recognition](../docs/KNOWN_PALETTES.md) and then the perceptual one-to-one proposal. `setImage` accepts the proposal unless given a mapping.

Any other picture keeps its own colors and is drawn at its pixel aspect. Display mode draws it over black, and Pixels mode keeps its alpha. A picture without a visible pixel is rejected either way. `{width, height, rgba}` takes tightly packed RGBA bytes from the top-left pixel, straight alpha and sRGB unless `createDecodedRGBAImage` says otherwise.

That recognition serves a caller who doesn't know what a picture is. One who does names the kind, and the picture's colors no longer decide it:

```js
await display.setImage(bytes, { kind: "c64" }); // C64 indices, whatever the colors
await display.setImage(bytes, { kind: "rgb" }); // its own colors, even C64 art's
```

`"c64"` maps unfamiliar colors with the perceptual proposal, and fails with `preparation/tooManyColors` or `preparation/partiallyTransparentPixel` for a picture the import can't map. The picture's `hasC64Colors`, and `state.hasC64Colors` once it is on screen, still tell whether its colors looked like the C64's.

To review a C64 mapping before showing it, prepare the import yourself:

```js
const prepared = await preparePNG(bytes);
prepared.sourcePaletteRecognition; // {isRecognized, kind, paletteIDs, ...}
const mapping = prepared.makeMappingState();
mapping.assign(prepared.sourceColors[0], 1);
await display.setImage(prepared, { mapping });
```

A laced pair is C64 art in two phases with matching dimensions and at most sixteen visible colors between them. Prepare each phase, find the phase with the even columns, and join them:

```js
const [phaseA, phaseB] = await Promise.all([preparePNG(first), preparePNG(second)]);
const even = evenColumnPhaseIndex(phaseA.sourceImage, phaseB.sourceImage); // null: ask the user
const pair = prepareRelatedPhases({ phaseA, phaseB, evenColumnPhase: even === 0 ? "phaseA" : "phaseB" });
await display.setImage(pair);
```

The display alternates the phases every 20 ms by default, a nominal 50 phase slots per second; the browser's scheduling and display refresh decide the visible timing, and missed slots are skipped rather than queued. Pixels mode shows the pair's static reconstructed intent.

Input and output are limited to 16,384 pixels per side and 16,777,216 pixels in total, and an animation's frames to 33,554,432 pixels together, about 320 frames of a 384x272 screen. Rendering also needs intermediate surfaces within those limits, so a large input may not fit the requested output.

### Animations

A GIF is an animation. `prepareGIFAnimation` decodes it in JavaScript, not through the browser, so every browser gets the same bytes and the palette's colors reach the import exactly. Each frame is the GIF's logical screen as browsers show it after that frame is drawn: offset frames, transparent indices, and local color tables composited, and disposal 2 clearing the frame's rectangle and 3 restoring the screen as it was before the frame. Pixels no frame has drawn yet are clear. A GIF cut short keeps the frames it completed.

The frames decide their kind together, from the colors of every frame: when those are at most sixteen, with no partially transparent pixel, and C64 colors, the whole animation is C64 art with one mapping, so a color maps to the same index in every frame, including colors only later frames use. Otherwise every frame keeps its own colors. Either way, the renderer and pixel aspect stay the same throughout. A named `kind` decides it as it does for a picture. A frame may be fully clear; the animation needs a visible pixel.

```js
const animation = await prepareGIFAnimation(bytes);
animation.kind;          // "c64" or "rgb", for every frame
animation.frames;        // [{picture, delayMilliseconds, durationMilliseconds}]
animation.iterations;    // Infinity, or how many times it plays
await display.setImage(animation);
```

A frame shows for its delay, except that a delay of 10 ms or less shows for 100 ms, as browsers show it. Without a loop count the animation plays once; a loop count of zero repeats it forever, and any other count repeats it that many times after the first play. The display plays it in both modes, skipping frames and whole plays it missed rather than catching up, and a finite animation ends on its last frame. `pause` and `setFrameIndex` step through it a frame at a time. A GIF with one frame draws as a still. The display keeps an animation's recently shown Display frames, up to 128 MiB of pixels, so later plays reuse them.

## Rendering

Both renderers draw at the same window size, so switching renderers does not resize the artwork, and each keeps its own settings. `2x` and `3x` are VICE's window sizes: for a 320x200 image, 600x400 and 900x600 with aspect correction, or 640x400 and 960x600 without. Every picture gets its proportions from its pixel aspect at the same scales: with `pixelAspect: "auto"`, the PAL C64's for C64 art and square pixels otherwise. A chosen aspect applies to C64 art too, which the native library always draws with the PAL C64's.

### VICE

VICE shows artwork as VICE 3.10 does: its PAL CRT filter at double size, presented with the bicubic filter of VICE's GTK3 window, so `3x` is the double-size frame enlarged. Its output equals the native `VICERenderer`'s byte for byte, in every browser. A picture in its own colors goes through the same filter, as the native renderer draws it, with each color's luminance and chroma in place of a C64 color's. A 384x272 or 408x293 image is drawn as VICE's normal-border or full-border screen, which decides which rows fall on odd raster lines; any other size starts on the display window's first line.

### CRT-Geom Deluxe

CRT-Geom Deluxe draws MAME 0.289's CRT-Geom Deluxe preset as the native `CRTRenderer.crtGeomDeluxe` does: the picture's colors through MAME's screen brightness and contrast and its HLSL saturation, then the preset's passes, flat or on a curved tube with rounded corners. C64 art draws in the canonical palette. The tube is flat until `crtGeomDeluxeCurvature` curves it, as everywhere in CRTDisplayKit. The JavaScript renderer is checked against the native CPU renderer's test vectors within the tolerance below, since platforms may round sines, powers, and exponentials differently; in Node on macOS it matches all of them byte for byte.

### WebGL And The CPU

Display mode draws with WebGL 2 where the browser has it, so a slider can change its settings at the display's frame rate, and in JavaScript on the CPU otherwise. The first time each renderer draws, the engine draws small test pictures with WebGL and compares them with the CPU's output. VICE must match byte for byte. CRT-Geom Deluxe computes its source-sized passes on the CPU, once per picture and color setting, and draws its final pass on the GPU, which must stay within the tolerance the native Metal renderer meets: every channel within 1 with the preset's nine CRT sliders, curved or flat, with any colors; otherwise at most 0.1% of pixels more than 1 apart in some channel and a mean difference of at most 0.03 per channel. A renderer that fails its check draws on the CPU, as both do when WebGL 2 is missing, its context is lost, or a frame is larger than the GPU's textures. `readback()` always comes from the CPU, which renders it when first requested, so it never depends on a graphics driver. `state.accelerated` reports whether the visible frame was drawn with WebGL. One WebGL context serves every display and both renderers in the page. Pixels mode draws on the CPU, one pixel per CSS pixel. On the CPU, a still image renders once per change, and a laced pair once per phase.

At a device scale above 1, VICE filters its frame directly into the display's pixels, so its window on a Retina display is not the standard-density window enlarged, and CRT-Geom Deluxe draws its tube at the display's resolution. VICE's window can be up to a CSS pixel wider than the image; the canvas's outermost device-pixel columns can then fall outside the image, and the engine leaves them transparent.

## Settings

The settings are one flat object. VICE's use the names and units of VICE's settings dialog, so values can be copied from VICE, and default to VICE's own; `chipRevision` selects VICE's 8565 (`vicii-normal`) or its 6569R1 (`vicii-first`). CRT-Geom Deluxe's carry a `crtGeomDeluxe` prefix, use MAME's units and ranges, and default to MAME's preset with its colors unchanged, flat.

| Renderer | Settings and defaults |
|---|---|
| VICE | `chipRevision: "vicii-normal"`, `brightness: 100`, `contrast: 125`, `saturation: 125`, `tint: 0`, `gamma: 1`, `blur: 50`, `scanlineShade: 75`, `oddLineOffset: -12.5`, `uOnlyDelayLine: false` |
| CRT-Geom Deluxe | `crtGeomDeluxeCurvature: false`, `crtGeomDeluxeBrightness: 1`, `crtGeomDeluxeContrast: 1`, `crtGeomDeluxeSaturation: 1`, and the preset's `MaskStrength: 0.4`, `MaskBrightBoost: 0.4`, `SpotSize: 0.3`, `SpotGrowth: 0.1`, `RasterBloom: 0.01`, `Halation: 0.1`, `BlurWidth: 2`, `Radius: 3.5`, `CrtGamma: 2.4`, each with the same prefix |

Pixels mode draws C64 art in the drawing renderer's palette, `displayPalette(settings, renderer)`: VICE's with the CRT off, adjusted by brightness, contrast, saturation, tint, gamma, and the chip revision, or the canonical palette through CRT-Geom Deluxe's brightness, contrast, and saturation. A picture in its own colors goes through CRT-Geom Deluxe's color settings when it draws, and is unchanged with VICE.

## Version And Builds

The package has one version shared with the Swift library and the C++ code; see [Versioning](../README.md#versioning). `version` reports it, and unbundled source, which only the package's own tests load, reports `"source"`.

`npm run build` writes `dist/crtdisplaykit.js`; `node scripts/build.mjs --outfile=/absolute/path.js` writes it elsewhere. Every build begins with a banner naming the version and the commit it was built from, as in `// CRTDisplayKit 0.4.0 (3f6a7f7)`, with `, modified` when built from uncommitted changes, followed by the VICE and CRT-Geom Deluxe credits. A product that keeps a copy of the bundle can compare that commit with a checkout to tell whether its copy is behind.

## License

Project-owned code is GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer; see [LICENSE](LICENSE).

The VICE renderer reproduces the VIC-II PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10, which is GPL-2.0-or-later; VICE's source is the reference for its behavior. Its measured VIC-II colors are data from VICE's color model, credited in the [project license notes](../README.md#license). The CRT-Geom Deluxe renderer adapts the GPL-2.0-or-later shaders by cgwg, Themaister, and DOLLS from MAME 0.289 and reproduces the two-pixel pattern of MAME's CC0 default aperture mask. The bundle's banner credits both.
