<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/crtdisplaykit-logo-vice.png">
    <img src="docs/crtdisplaykit-logo-vice-light.png" width="723" alt="CRTDisplayKit">
  </picture>
</h1>

CRTDisplayKit puts RGB pixel art on an emulated CRT. It has two renderers: the PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10 and MAME 0.289's CRT-Geom Deluxe preset. Either one draws any picture, and the caller picks. CRT-Geom Deluxe draws a flat tube by default, unlike MAME's preset, which curves it; curvature is a setting in every interface.

C64 art comes first. A picture with at most sixteen C64 colors maps to the C64's color indices and renders through VICE by default, as VICE shows a C64 screen. Any other picture, such as a screenshot from a 16-bit era machine, renders in its own colors through CRT-Geom Deluxe by default, at the pixel aspect of the machine it came from.

```text
PNG or GIF → C64 art?  yes → C64 indices → VICE (default) or CRT-Geom Deluxe → screen or PNG
                       no  → RGB pixels and pixel aspect → CRT-Geom Deluxe (default) or VICE → screen or PNG
```

The same palettes and test vectors serve every way in: a Swift package for macOS with CPU and Metal rendering, a command-line tool, a C++ core with CPU and Vulkan rendering for Windows and Linux, and a JavaScript engine for the browser with CPU and WebGL rendering. The command-line tool renders on the CPU. VICE's output is the same bytes in all of them, on the CPU and the GPU. CRT-Geom Deluxe's stays within [a stated tolerance](docs/TESTING.md#crt-geom-deluxe-in-the-browser) of the Swift CPU renderer.

CRTDisplayKit is the engine and has no user interface of its own. The products built on it, CRT Monitor for Aseprite, the `<crt-monitor>` web component, and CRT Monitor for Safari, live in the [CRT Monitor](https://github.com/angelday/crt-monitor) repository.

## Swift

Requires macOS 15+ and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add the package to `Package.swift`, or its URL in Xcode with **File → Add Package Dependencies**:

```swift
dependencies: [
    .package(url: "https://github.com/angelday/CRTDisplayKit.git", .upToNextMinor(from: "0.4.0"))
],
targets: [
    .target(name: "MyApp", dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")])
]
```

Say what the picture is and which renderer draws it:

```swift
import CRTDisplayKit

// A Super NES screenshot through CRT-Geom Deluxe
let screenshot = try CRTPicture(data: pngData, kind: .rgb, pixelAspect: .snes)
let output = try CRTRenderer.crtGeomDeluxe().render(screenshot, output: .presentation3x)
let image = try output.cgImage()

// C64 art through VICE
let art = try CRTPicture(data: c64Data, kind: .c64)
let screen = try CRTRenderer.vice().render(art, output: .presentation3x)
```

Or leave both to the picture's colors: without `kind`, a picture is C64 art when it has C64 colors, and `picture.defaultRenderer` is VICE for C64 art and CRT-Geom Deluxe for anything else.

For views, render on the GPU through one session per image size:

```swift
let metal = CRTMetalRenderer()  // one per app; compiles the shaders
let session = try metal.makeSession(width: art.width, height: art.height)
try session.encodeRender(art, renderer: .vice(), output: .presentation2x, deviceScale: 2,
                         into: drawable.texture, commandBuffer: commandBuffer)
```

[The Swift guide](USAGE.md) covers pictures and pixel aspect, C64 import review, rendering, Metal views, export, laced phases, settings, and the CLI. [`Examples/Swift`](Examples/Swift) holds two runnable examples: `render-png` renders a picture to a PNG, and `metal-viewer` is a small SwiftUI app with a Metal view, both renderers, and live settings.

## Command Line

```sh
swift build --scratch-path /tmp/crtdisplaykit-build -c release --product crtdisplaykit
cli_bin=/tmp/crtdisplaykit-build/release/crtdisplaykit

"$cli_bin" --render 3x --renderer vice --kind c64 art.png display.png
"$cli_bin" --render 3x --renderer crt-geom-deluxe --kind rgb --pixel-aspect snes screenshot.png display.png
"$cli_bin" --render 3x input.png display.png  # decided by the picture's colors
```

The tool writes indexed PNGs of C64 art unless `--render` asks for a CRT. `--renderer` chooses the renderer and `--kind` says whether the picture is C64 art or keeps its own colors; without them, C64 art renders through VICE and anything else in its own colors through CRT-Geom Deluxe. A picture in its own colors has square pixels unless `--pixel-aspect` names a machine preset or a number. VICE takes a VICE configuration and a VIC-II model with `--vicii-model`; CRT-Geom Deluxe takes `--curvature`, which curves the tube, and MAME's brightness, contrast, and saturation. The tool also writes palettes and configurations, and writes any output as an uncompressed Netpbm PAM instead of a PNG when its path ends in `.pam`. See [the command-line section](USAGE.md#command-line-tool). `Cpp/` builds the same tool for Windows and Linux; see [the C++ README](Cpp/README.md#command-line-tool).

## JavaScript

```js
import { createDisplayController } from "./crtdisplaykit.js";

const display = createDisplayController({ renderer: "vice", output: "2x" });
document.body.append(display.canvas);
await display.setImage(pngBytes, { kind: "c64" });
```

`renderer: "crt-geom-deluxe"` and `kind: "rgb"` draw a picture in its own colors through CRT-Geom Deluxe. Without either option, C64 art goes through VICE and anything else through CRT-Geom Deluxe.

The engine prepares, maps, renders, and plays laced pairs of C64 art and animated GIFs, and draws any other picture in its own colors at its pixel aspect, into a canvas. In a checkout of a version tag, `npm ci --prefix JavaScript && npm run build --prefix JavaScript` writes it as one unminified ES module, `JavaScript/dist/crtdisplaykit.js`, to keep with your page. [The JavaScript guide](JavaScript/README.md) covers its exports, the display controller, import review, and rendering; the package is named `crtdisplaykit` and is not published to a registry. For a web component with attributes, an inspector, and laced and GIF playback built in, use `<crt-monitor>` from the CRT Monitor repository.

## C++

Requires CMake 3.25 or later and a C++20 compiler. Add the library to a CMake project:

```cmake
include(FetchContent)
FetchContent_Declare(CRTDisplayKit
    GIT_REPOSITORY https://github.com/angelday/CRTDisplayKit.git
    GIT_TAG 0.4.0
    SOURCE_SUBDIR Cpp)
FetchContent_MakeAvailable(CRTDisplayKit)

target_link_libraries(myapp PRIVATE crtdisplaykit::crtdisplaykit)
```

`crtdisplaykit::crtdisplaykit` holds the CPU renderers, PNG decoding, and C64 import. `crtdisplaykit::vulkan` adds rendering in Vulkan, and needs no Vulkan SDK.

```cpp
#include <crtdisplaykit/CRTDisplayKit.hpp>

using namespace crtdisplaykit;

// A Super NES screenshot through CRT-Geom Deluxe
CRTPicture screenshot = decodePNGPicture(pngBytes, CRTPicture::Kind::rgb, CRTPixelAspect::snes());
CRTRenderedImage output = CRTRenderer::crtGeomDeluxe().render(screenshot, CRTDisplayOutput::presentation3x());

// C64 art through VICE
CRTPicture art = decodePNGPicture(c64Bytes, CRTPicture::Kind::c64);
CRTRenderedImage screen = CRTRenderer::vice().render(art, CRTDisplayOutput::presentation3x());
```

Without a kind, `decodePNGPicture` decides by the picture's colors, and `picture.defaultRenderer()` chooses the renderer. The API mirrors the Swift package's names. [The C++ guide](Cpp/README.md) covers import review, Vulkan, builds and tests, the command-line tool, and the viewer.

## Color

Rendered output is 8-bit RGBA encoded in sRGB, and the palettes are sRGB values. Tag what you show or save as sRGB: `CRTRenderedImage.cgImage()` does, and a Metal layer showing rendered textures needs an sRGB `colorspace`. Untagged, the system treats the bytes as the display's own color space, and colors shift on wide-gamut displays.

## What Your App Owns

CRTDisplayKit turns pictures into CRT pixels. A native app keeps everything around that:

- Views: the Metal view or layer, its sRGB tag, its size in points, and a drawable sized for the display's scale.
- Time: when to draw, animation clocks, and alternating laced phases.
- Caches: which sessions and rendered images to keep, and for which documents.
- Documents: layers, compositing, overlays, and file formats beyond indexed PNG.
- C64 formats: bitmap mode rules such as cell color limits and clashes, and hardware or executable export.
- Interface: settings controls, the import review, and the wording of errors.

The JavaScript display controller, unlike the native library, owns its canvas and the clock for laced pairs and animations; the page still owns everything else.

## Input And Output

Every interface reads PNGs. The JavaScript engine also reads GIFs: it decides between C64 art and RGB once, from the colors of every frame, and shows each frame for its own duration.

`CRTPicture` is either C64 art, as C64 color indices, or RGB pixels with a pixel aspect. C64 art has at most sixteen visible colors, binary transparency, and C64 colors, each within CIEDE2000 22 of the C64 color it maps to; anything else, or anything given as RGB, is RGB. That test is for callers who do not know what a picture is; one who does names its `kind`, `c64` or `rgb`, in every interface. As C64 art, a picture's colors can then be any the import can map, C64 colors or not. RGB pixels carry the aspect of the machine that drew them, as a pixel's width over its height: square by default, a preset, or any ratio from 0.25 to 4. C64 art always uses VICE's PAL aspect, except in the JavaScript engine, where a caller can choose another.

| Preset | Machine and mode | Pixel aspect | A typical picture at 2x |
|---|---|---|---|
| `square` | Square pixels, the default | 1 | 320x200 → 640x400 |
| `c64` | Commodore 64 on PAL, C64 art's own | 0.9365 | 320x200 → 600x400 |
| `amiga-pal` | Amiga low resolution on PAL | 1.0396 | 320x256 → 666x512 |
| `amiga-ntsc` | Amiga low resolution on NTSC | 6/7, 0.8571 | 320x200 → 549x400 |
| `snes` | Super NES, and the Mega Drive's 256-pixel mode | 8/7, 1.1429 | 256x224 → 586x448 |
| `mega-drive` | Mega Drive's 320-pixel mode | 32/35, 0.9143 | 320x224 → 586x448 |
| `neo-geo` | Neo Geo | 45/44, 1.0227 | 320x224 → 655x448, 304x224 → 622x448 |
| `vga` | VGA's 320x200 mode on a 4:3 monitor | 5/6, 0.8333 | 320x200 → 534x400 |

The command-line tool takes these names with `--pixel-aspect`, the JavaScript engine as `pixelAspect`, and Swift as `CRTPixelAspect` presets. A machine's preset is BT.601's square-pixel rate, 7.375 MHz for PAL and 6 3/22 MHz for NTSC, divided by its pixel clock. A mode with twice as many pixels per line, such as Amiga high resolution, has half the low-resolution aspect; give it as a number.

C64 import keeps the source dimensions and accepts at most sixteen visible colors with binary transparency. Partial alpha and fully clear images fail. Import performs no quantization or resizing. Canonical RGB identities take priority, followed by exact [verified palette recognition](docs/KNOWN_PALETTES.md), then a perceptual one-to-one proposal. Callers can edit the mapping before acceptance.

The canonical identity and indexed PNG palette is frozen to VICE 3.10's CRT-off 8565 colors at its factory color settings. Brightness, contrast, saturation, tint, and gamma are 1000, 1250, 1250, 1000, and 1000 on VICE's resource scales. These correspond to 100%, 125%, 125%, 0%, and 1.00. VICE's settings default to the same factory values. Indexed export uses the frozen factory palette unless a caller passes a renderer's display palette. Pepto's former canonical palette remains recognized as `pepto-default` with its original indices.

The renderers consume indices `0...15` or RGB pixels and produce opaque output, except that VICE leaves its window's outermost device columns transparent at device scales above 1. A separate mask preserves transparency in canonical previews, Pixels images, and indexed PNGs. Related phases share one mapping, as do the frames of a GIF of C64 art; the JavaScript display controller plays both, while native apps supply their own clock.

| Standard 320x200 input | Size |
|---|---|
| 2x presentation | 600x400 |
| 3x presentation | 900x600 |

Presentation corrects C64 pixel proportions at VICE's own window sizes, and an RGB picture's proportions by its pixel aspect at the same scales. In Swift, C++, and JavaScript, both renderers default to 2x, VICE's window at double size, with that correction, and all three can render square pixels instead and into device pixels at a display's scale. Swift and C++ also take other integer scales. In the browser, Display and Pixels modes come out at the same size, and `aspectCorrection: false` selects square pixels in either; Pixels mode uses nearest-neighbor sampling without spatial CRT effects. Shared geometry keeps artwork the same size when switching between playback and reconstructed intent. WebGPU, layered documents, and animation timelines beyond GIF playback are outside the implemented scope.

## Versioning

CRTDisplayKit has one version for the whole package, because the Swift library, the command-line tool, the JavaScript engine, and the C++ code share palette data and test vectors. Each version is a Git tag, such as `0.4.0`, and [the changelog](CHANGELOG.md) says what changed. Before 1.0, a new minor version can change an interface or a rendered result in a way that needs changes in your app, and a patch version does not.

The version is declared three times, as `CRTDisplayKitVersion.current` in Swift, as `version` in `JavaScript/package.json`, and as `CRTDisplayKitVersion::current` in `Cpp/Include/crtdisplaykit/Version.hpp`, and a Swift test fails when they differ. `crtdisplaykit --version` prints it, and the JavaScript engine exports it as `version`. The products in the CRT Monitor repository have versions of their own.

To release a version, change the three declarations, `JavaScript/package-lock.json`, and the versions in the install instructions here and in the guides; describe the changes in the changelog; run [the checks](docs/TESTING.md); then commit and tag the commit with the version.

Every bundle `JavaScript/scripts/build.mjs` writes begins with a banner: first the version and the commit it was built from, as in `// CRTDisplayKit 0.4.0 (3f6a7f7)`, then the VICE and CRT-Geom Deluxe credits. The commit carries `, modified` when the bundled sources had uncommitted changes, and is left out outside a git checkout. A copy of the bundle can therefore always be traced to the source it came from, and a consumer can compare that commit with a checkout to tell whether its copy is behind.

## Documentation

| Guide | Contents |
|---|---|
| [Swift API and CLI](USAGE.md) | Native integration and examples |
| [JavaScript engine](JavaScript/README.md) | Exports, the display controller, import review, rendering, and builds |
| [Swift examples](Examples/Swift) | A CPU render to PNG and a SwiftUI Metal viewer |
| [Architecture](docs/ARCHITECTURE.md) | Ownership, rendering boundaries, and phase policy |
| [C++ and Vulkan](Cpp/README.md) | Both renderers, the C64 import, and the command-line tool in C++ for Windows and Linux, both renderers in Vulkan, the viewer, and their builds |
| [Testing](docs/TESTING.md) | Commands, numerical gates, browser limits, and manual checks |
| [Known palettes](docs/KNOWN_PALETTES.md) | Catalog format and verified additions |
| [Changelog](CHANGELOG.md) | What changed in each version |

## License

Project-owned code is `GPL-2.0-or-later`, Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE). The [VICE renderer](USAGE.md#vice-renderer) reproduces the VIC-II PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10, which is GPL-2.0-or-later; VICE's source is the reference for its behavior. Its measured VIC-II colors are data from VICE's color model: VICE labels them as measurements of a 6569R5 and an 8565R2 by Tobias, uses the 6569's luminances for the 8565, and gives the 6569R1 the 6569R5's chroma with five luminance levels; it credits the earlier color research to Philip Timmermann and John Selck. The VICE test images credit their artists in [their README](Tests/CRTDisplayKitTests/Resources/VICE/TestImages/README.md), and the project license does not cover that artwork. The test fixtures were made for this project, and the artwork in them is credited to its artists. The pictures in `Examples/`, which the tests and spikes also use, include game screenshots that belong to their copyright holders, and the project license does not cover them.

The logo uses the font from [User disk 2](https://c64gfx.com/image/9996915) by MAD of Xentrix, 1992, which the project license does not cover. `docs/crtdisplaykit-logo-vice.png` and `docs/crtdisplaykit-logo-vice-light.png`, for dark and light pages, are its C64 artwork as the VICE renderer draws it at 2x and device scale 2.

The CRT-Geom Deluxe renderer, on the CPU and in Metal, Vulkan, and WebGL, adapts the GPL-2.0-or-later shaders by cgwg, Themaister, and DOLLS from MAME 0.289 and reproduces the two-pixel pattern of MAME's CC0 default aperture mask. [Upstream CRT-Geom shaders](https://github.com/mamedev/mame/tree/mame0289/src/osd/modules/render/bgfx/shaders/chains/crt-geom) · [MAME artwork license](https://github.com/mamedev/mame/blob/mame0289/artwork/LICENSE)

The C++ code in `Cpp/` includes the Khronos Vulkan headers, which are licensed Apache-2.0 or MIT and used under MIT, volk, which is MIT, and lodepng and GLFW, which are zlib. Their notices are in `Cpp/ThirdParty`, and [the C++ README](Cpp/README.md#third-party-code) lists their versions.
