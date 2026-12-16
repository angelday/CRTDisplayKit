# CRTDisplayKit

CRTDisplayKit puts RGB pixel art on an emulated CRT. It has two renderers: the PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10 and MAME 0.289's CRT-Geom Deluxe preset. Either one draws any picture, and the caller picks. CRT-Geom Deluxe draws a flat tube by default, unlike MAME's preset, which curves it; curvature is a setting in every interface.

C64 art comes first. A picture with at most sixteen C64 colors maps to the C64's color indices and renders through VICE by default, as VICE shows a C64 screen. Any other picture, such as a screenshot from a 16-bit era machine, renders in its own colors through CRT-Geom Deluxe by default, at the pixel aspect of the machine it came from.

```text
PNG → C64 art?  yes → C64 indices → VICE (default) or CRT-Geom Deluxe → screen or PNG
                no  → RGB pixels and pixel aspect → CRT-Geom Deluxe (default) or VICE → screen or PNG
```

The same palettes and test vectors serve every way in: a Swift package for macOS with CPU and Metal rendering, a command-line tool, a self-contained `<crt-display>` web component, and CRT View, a Safari extension built on the component. VICE's output is the same bytes on the CPU, in Metal, and in the browser. CRT-Geom Deluxe runs on the CPU and in Metal in the native library, on the CPU in the command-line tool, and in JavaScript and WebGL in the web component, each within a stated tolerance of the native CPU renderer. CRT View still carries a build of the component that renders C64 art through VICE only.

## Swift

Requires macOS 15+ and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add `.package(name: "CRTDisplayKit", path: "../CRTDisplayKit")` and depend on `.product(name: "CRTDisplayKit", package: "CRTDisplayKit")`, or link the local package's library product in Xcode.

```swift
import CRTDisplayKit

let picture = try CRTPicture(data: pngData, pixelAspect: .snes)  // C64 art or RGB
let renderer = picture.defaultRenderer  // VICE for C64 art, CRT-Geom Deluxe otherwise
let output = try renderer.render(picture, output: .presentation3x)
let image = try output.cgImage()
```

For views, render on the GPU through one session per image size:

```swift
let metal = CRTMetalRenderer()  // one per app; compiles the shaders
let session = try metal.makeSession(width: picture.width, height: picture.height)
try session.encodeRender(picture, renderer: renderer, output: .presentation2x, deviceScale: 2,
                         into: drawable.texture, commandBuffer: commandBuffer)
```

[The Swift guide](USAGE.md) covers pictures and pixel aspect, C64 import review, rendering, Metal views, export, laced phases, settings, and the CLI. [`Examples/Swift`](Examples/Swift) holds two runnable examples: `render-png` renders a picture to a PNG, and `metal-viewer` is a small SwiftUI app with a Metal view and live settings.

## Command Line

```sh
swift build --scratch-path /tmp/crtdisplaykit-build -c release --product crtdisplaykit
/tmp/crtdisplaykit-build/release/crtdisplaykit --render 3x input.png display.png
```

The tool writes indexed PNGs of C64 art by default. `--render` draws C64 art through VICE and anything else through CRT-Geom Deluxe; `--renderer` chooses either. A picture that is not C64 art renders in its own colors, with square pixels unless `--pixel-aspect` names a machine preset or a number, and `--full-color` renders any picture that way. VICE takes a VICE configuration and CRT-Geom Deluxe takes MAME's brightness, contrast, and saturation. The tool also writes palettes and configurations, and writes any output as an uncompressed Netpbm PAM instead of a PNG when its path ends in `.pam`. See [the command-line section](USAGE.md#command-line-tool). `Cpp/` builds the same tool for Windows and Linux; see [the C++ README](Cpp/README.md#command-line-tool).

## Web

```html
<crt-display src="./artwork.png" alt="C64 artwork"></crt-display>
<script type="module">
  import "./crt-display.js";
</script>
```

The component loads, maps, renders, and plays laced pairs of C64 art by itself, and draws any other PNG in its own colors through CRT-Geom Deluxe, at the pixel aspect `pixel-aspect` names. Add the `inspector` attribute to give an artwork its own interactive display controls. To build it and see [the example page](Examples/index.html), run from the repository root:

```sh
npm ci --prefix JavaScript
npm run build --prefix JavaScript
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/Examples/`. [The JavaScript guide](JavaScript/README.md) covers attributes, properties, events, and packaging; the private local package is named `@crtdisplaykit/canvas` and is not published to a registry.

## Color

Rendered output is 8-bit RGBA encoded in sRGB, and the palettes are sRGB values. Tag what you show or save as sRGB: `CRTRenderedImage.cgImage()` does, and a Metal layer showing rendered textures needs an sRGB `colorspace`. Untagged, the system treats the bytes as the display's own color space, and colors shift on wide-gamut displays.

## Safari Extension

[CRT View](CRTView/README.md) is a Safari Web Extension in a small app of its own. It shows C64 artwork on C64GFX, CSDb, MobyGames, and Lemon64 through the web component, with a switch to compare it with the page's own image. When an installed app registers the `crtview-inspect` URL scheme, an **Inspect** link hands the artwork to it. Its web extension files are shared and browser-neutral, ready for a Chromium build beside the Safari one. Open `CRTView/Safari/CRT View.xcodeproj` to build it.

## What Your App Owns

CRTDisplayKit turns pictures into CRT pixels. A native app keeps everything around that:

- Views: the Metal view or layer, its sRGB tag, its size in points, and a drawable sized for the display's scale.
- Time: when to draw, animation clocks, and alternating laced phases.
- Caches: which sessions and rendered images to keep, and for which documents.
- Documents: layers, compositing, overlays, and file formats beyond indexed PNG.
- C64 formats: bitmap mode rules such as cell color limits and clashes, and hardware or executable export.
- Interface: settings controls, the import review, and the wording of errors.

The web component, unlike the native library, owns its presentation, playback, and lifecycle.

## Input And Output

`CRTPicture` is either C64 art, as C64 color indices, or RGB pixels with a pixel aspect. C64 art has at most sixteen visible colors, binary transparency, and C64 colors, each within CIEDE2000 22 of the C64 color it maps to; anything else, or anything given as RGB, is RGB. RGB pixels carry the aspect of the machine that drew them, as a pixel's width over its height: square by default, a preset, or any ratio from 0.25 to 4. C64 art always uses VICE's PAL aspect.

| Preset | Machine and mode | Pixel aspect | A typical picture at 2x |
|---|---|---|---|
| `square` | Square pixels, the default | 1 | 320x200 → 640x400 |
| `c64` | Commodore 64 on PAL, which C64 art always uses | 0.9365 | 320x200 → 600x400 |
| `amiga-pal` | Amiga low resolution on PAL | 1.0396 | 320x256 → 666x512 |
| `amiga-ntsc` | Amiga low resolution on NTSC | 6/7, 0.8571 | 320x200 → 549x400 |
| `snes` | Super NES, and the Mega Drive's 256-pixel mode | 8/7, 1.1429 | 256x224 → 586x448 |
| `mega-drive` | Mega Drive's 320-pixel mode | 32/35, 0.9143 | 320x224 → 586x448 |
| `neo-geo` | Neo Geo | 45/44, 1.0227 | 320x224 → 655x448 |
| `vga` | VGA's 320x200 mode on a 4:3 monitor | 5/6, 0.8333 | 320x200 → 534x400 |

The command-line tool takes these names with `--pixel-aspect`, the web component with `pixel-aspect`, and Swift as `CRTPixelAspect` presets. A machine's preset is BT.601's square-pixel rate, 7.375 MHz for PAL and 6 3/22 MHz for NTSC, divided by its pixel clock. A mode with twice as many pixels per line, such as Amiga high resolution, has half the low-resolution aspect; give it as a number.

C64 import keeps the source dimensions and accepts at most sixteen visible colors with binary transparency. Partial alpha and fully clear images fail. Import performs no quantization or resizing. Canonical RGB identities take priority, followed by exact [verified palette recognition](docs/KNOWN_PALETTES.md), then a perceptual one-to-one proposal. Callers can edit the mapping before acceptance.

The canonical identity and indexed PNG palette is frozen to VICE 3.10's CRT-off 8565 colors at its factory color settings. Brightness, contrast, saturation, tint, and gamma are 1000, 1250, 1250, 1000, and 1000 on VICE's resource scales. These correspond to 100%, 125%, 125%, 0%, and 1.00. VICE's settings default to the same factory values. Indexed export uses the frozen factory palette unless a caller passes a renderer's display palette. Pepto's former canonical palette remains recognized as `pepto-default` with its original indices.

The renderers consume indices `0...15` or RGB pixels and produce opaque output, except that VICE leaves its window's outermost device columns transparent at device scales above 1. A separate mask preserves transparency in canonical previews, Pixels images, and indexed PNGs. Related phases share one mapping; the web component plays them, while native apps supply their own clock.

| Standard 320x200 input | Size |
|---|---|
| 2x presentation | 600x400 |
| 3x presentation | 900x600 |

Presentation corrects C64 pixel proportions at VICE's own window sizes, and an RGB picture's proportions by its pixel aspect at the same scales. Native APIs also offer square-pixel output and other integer scales, and render into device pixels at a display's scale. In the browser, both modes and both renderers default to `3x` with aspect correction enabled. `aspect-correction="false"` selects square-pixel dimensions in either mode; Pixels mode uses nearest-neighbor sampling without spatial CRT effects. Shared geometry keeps artwork the same size when switching between playback and reconstructed intent. WebGPU, layered documents, and general animation timelines are outside the implemented scope.

## Versioning

CRTDisplayKit has one version for the whole package. The Swift library, the CLI, the browser component, and the C++ code share palette data and test vectors, so they are released together under one number, currently `0.3.0`. It is declared three times, as `CRTDisplayKitVersion.current` in Swift, as `version` in `JavaScript/package.json`, and as `CRTDisplayKitVersion::current` in `Cpp/Include/crtdisplaykit/Version.hpp`, and a Swift test fails when they differ. `crtdisplaykit --version` prints it, and the browser component reports it as `customElements.get("crt-display").version`.

Every bundle `JavaScript/scripts/build.mjs` writes begins with a banner: first the version and the commit it was built from, as in `// CRTDisplayKit 0.3.0 (3f6a7f7)`, then the VICE and CRT-Geom Deluxe credits. The commit carries `, modified` when the bundled sources had uncommitted changes, and is left out outside a git checkout. A copy of the bundle can therefore always be traced to the source it came from, and a consumer can compare that commit with a checkout to tell whether its copy is behind.

Change all three declarations together. Before 1.0, a change that consumers must adapt to raises the minor version, and anything else raises the patch version. Releases are tagged `v<version>`.

## Documentation

| Guide | Contents |
|---|---|
| [Swift API and CLI](USAGE.md) | Native integration and examples |
| [JavaScript API](JavaScript/README.md) | Web component attributes, methods, events, and packaging |
| [CRT View](CRTView/README.md) | The browser extension, its Safari app, the Inspect hook, and releases |
| [Example](Examples/index.html) | Declarative displays, reconstructed intent, live controls, and palette comparison |
| [Swift examples](Examples/Swift) | A CPU render to PNG and a SwiftUI Metal viewer |
| [Architecture](docs/ARCHITECTURE.md) | Ownership, rendering boundaries, and phase policy |
| [C++ and Vulkan](Cpp/README.md) | Both renderers, the C64 import, and the command-line tool in C++ for Windows and Linux, both renderers in Vulkan, the viewer, and their builds |
| [Testing](docs/TESTING.md) | Commands, numerical gates, browser limits, and manual checks |
| [Known palettes](docs/KNOWN_PALETTES.md) | Catalog format and verified additions |
| [VICE renderer app](VICECRT/README.md) | A macOS proof-of-concept app for comparing the VICE renderer with VICE side by side |

## License

Project-owned code is `GPL-2.0-or-later`, Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE). The [VICE renderer](USAGE.md#vice-renderer) reproduces the VIC-II PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10, which is GPL-2.0-or-later; VICE's source is the reference for its behavior. Its measured VIC-II colors are data from VICE's color model: VICE labels them as measurements of a 6569R5 and an 8565R2 by Tobias, uses the 6569's luminances for the 8565, and gives the 6569R1 the 6569R5's chroma with five luminance levels; it credits the earlier color research to Philip Timmermann and John Selck. The VICE test images credit their artists in [their README](Tests/CRTDisplayKitTests/Resources/VICE/TestImages/README.md), and the project license does not cover that artwork. The test fixtures were made for this project, and the artwork in them is credited to its artists. The [example page](Examples/index.html) credits its game screenshots to their copyright holders, and the project license does not cover the page's artwork. CRT View displays artwork from the sites it supports and does not redistribute it; its own notices are in [its NOTICE](CRTView/NOTICE.md).

The CRT-Geom Deluxe renderer, in Metal and on the CPU, adapts the GPL-2.0-or-later shaders by cgwg, Themaister, and DOLLS from MAME 0.289 and reproduces the two-pixel pattern of MAME's CC0 default aperture mask. [Upstream CRT-Geom shaders](https://github.com/mamedev/mame/tree/mame0289/src/osd/modules/render/bgfx/shaders/chains/crt-geom) · [MAME artwork license](https://github.com/mamedev/mame/blob/mame0289/artwork/LICENSE)

The C++ code in `Cpp/` includes the Khronos Vulkan headers, which are licensed Apache-2.0 or MIT and used under MIT, volk, which is MIT, and lodepng and GLFW, which are zlib. Their notices are in `Cpp/ThirdParty`, and [the C++ README](Cpp/README.md#third-party-code) lists their versions.
