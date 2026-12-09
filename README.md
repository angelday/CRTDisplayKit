# C64DisplayKit

C64DisplayKit maps a picture's RGB colors to the sixteen C64 color indices, then renders the indices with the PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10 or, on Metal, MAME 0.289's CRT-Geom Deluxe preset.

```text
PNG → C64 indices → CRT renderer → screen or PNG
```

The same palettes and test vectors serve three ways in: a Swift package for macOS with CPU and Metal rendering, a command-line tool, and a self-contained `<c64-display>` web component. VICE's output is the same bytes on the CPU, in Metal, and in the browser. CRT-Geom Deluxe runs on Metal in the native library and the command-line tool, where both renderers also draw full-color pictures that are not C64 art in their own colors.

## Swift

Requires macOS 15+ and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add `.package(path: "../C64DisplayKit")` and depend on `.product(name: "C64DisplayKit", package: "c64displaykit")`, or link the local package's library product in Xcode.

```swift
import C64DisplayKit

let image = try C64ImageImportPreparation.prepare(data: pngData).accept().indexedImage
let renderer = C64Renderer.vice(.default)
let output = try renderer.render(image, output: .presentation3x)
let picture = try C64NativeImageConversion.cgImage(from: output)
```

For views, render on the GPU through one session per image size:

```swift
let metal = C64MetalRenderer()  // one per app; compiles the shaders
let session = try metal.makeSession(width: image.width, height: image.height)
try session.encodeRender(image, renderer: renderer, output: .presentation2x, deviceScale: 2,
                         into: drawable.texture, commandBuffer: commandBuffer)
```

[The Swift guide](USAGE.md) covers import review, rendering, Metal views, export, laced phases, settings, and the CLI. [`Examples/Swift`](Examples/Swift) holds two runnable examples: `render-png` renders a picture to a PNG, and `metal-viewer` is a small SwiftUI app with a Metal view and live settings.

## Command Line

```sh
swift build --scratch-path /tmp/c64displaykit-build -c release --product c64displaykit
/tmp/c64displaykit-build/release/c64displaykit --render 3x input.png display.png
```

The tool writes indexed PNGs by default. `--render` uses VICE, and `--renderer crt-geom-deluxe` selects CRT-Geom Deluxe. Pictures with more than sixteen colors, partial transparency, or colors that fail the C64 palette match render in their own colors with square pixels. The tool also writes palettes and configurations. See [the command-line section](USAGE.md#command-line-tool).

## Web

```html
<c64-display src="./artwork.png" alt="C64 artwork"></c64-display>
<script type="module">
  import "./c64-display.js";
</script>
```

The component loads, maps, renders, and plays laced pairs by itself. Add the `inspector` attribute to give an artwork its own interactive display controls. To build it and see [the example page](Examples/index.html), run from the repository root:

```sh
npm ci --prefix JavaScript
npm run build --prefix JavaScript
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/Examples/`. [The JavaScript guide](JavaScript/README.md) covers attributes, properties, events, and packaging; the private local package is named `@c64displaykit/canvas` and is not published to a registry.

## Color

Rendered output is 8-bit RGBA encoded in sRGB, and the palettes are sRGB values. Tag what you show or save as sRGB: `C64NativeImageConversion.cgImage(from:)` does, and a Metal layer showing rendered textures needs an sRGB `colorspace`. Untagged, the system treats the bytes as the display's own color space, and colors shift on wide-gamut displays.

## What Your App Owns

C64DisplayKit turns pictures into indices and indices into pixels. A native app keeps everything around that:

- Views: the Metal view or layer, its sRGB tag, its size in points, and a drawable sized for the display's scale.
- Time: when to draw, animation clocks, and alternating laced phases.
- Caches: which sessions and rendered images to keep, and for which documents.
- Documents: layers, compositing, overlays, and file formats beyond indexed PNG.
- C64 formats: bitmap mode rules such as cell color limits and clashes, and hardware or executable export.
- Interface: settings controls, the import review, and the wording of errors.

The web component, unlike the native library, owns its presentation, playback, and lifecycle.

## Input And Output

C64 import keeps the source dimensions and accepts at most sixteen visible colors with binary transparency. Partial alpha and fully clear images fail. Import performs no quantization or resizing. Canonical RGB identities take priority, followed by exact [verified palette recognition](docs/KNOWN_PALETTES.md), then a perceptual one-to-one proposal. Callers can edit the mapping before acceptance.

The canonical identity and indexed PNG palette is frozen to VICE 3.10's CRT-off 8565 colors at its factory color settings. Brightness, contrast, saturation, tint, and gamma are 1000, 1250, 1250, 1000, and 1000 on VICE's resource scales. These correspond to 100%, 125%, 125%, 0%, and 1.00. VICE's settings default to the same factory values. Indexed export uses the frozen factory palette unless a caller passes a renderer's display palette. Pepto's former canonical palette remains recognized as `pepto-default` with its original indices.

The renderer consumes indices `0...15` and produces opaque output, except that VICE leaves its window's outermost device columns transparent at device scales above 1. A separate mask preserves transparency in canonical previews, Pixels images, and indexed PNGs. Related phases share one mapping; the web component plays them, while native apps supply their own clock.

| Standard 320x200 input | Size |
|---|---|
| 2x presentation | 600x400 |
| 3x presentation | 900x600 |

Presentation corrects C64 pixel proportions at VICE's own window sizes. Native APIs also offer square-pixel output and other integer scales, and render into device pixels at a display's scale. In the browser, both modes default to `3x` with aspect correction enabled. `aspect-correction="false"` selects square-pixel dimensions in either mode; Pixels mode uses nearest-neighbor sampling without spatial CRT effects. Shared geometry keeps artwork the same size when switching between playback and reconstructed intent. WebGPU, other video chips, layered documents, and general animation timelines are outside the implemented scope.

## Versioning

C64DisplayKit has one version for the whole package. The Swift library, the CLI, and the browser component share palette data and test vectors, so they are released together under one number, currently `0.3.0`. It is declared twice, as `C64DisplayKitVersion.current` and as `version` in `JavaScript/package.json`, and a Swift test fails when the two differ. `c64displaykit --version` prints it, and the browser component reports it as `customElements.get("c64-display").version`.

Every bundle `JavaScript/scripts/build.mjs` writes begins with a banner: first the version and the commit it was built from, as in `// C64DisplayKit 0.3.0 (3f6a7f7)`, then the VICE credit. The commit carries `, modified` when the bundled sources had uncommitted changes, and is left out outside a git checkout. A copy of the bundle can therefore always be traced to the source it came from, and a consumer can compare that commit with a checkout to tell whether its copy is behind.

Change both declarations together. Before 1.0, a change that consumers must adapt to raises the minor version, and anything else raises the patch version. Releases are tagged `v<version>`.

## Documentation

| Guide | Contents |
|---|---|
| [Swift API and CLI](USAGE.md) | Native integration and examples |
| [JavaScript API](JavaScript/README.md) | Web component attributes, methods, events, and packaging |
| [Example](Examples/index.html) | Declarative displays, reconstructed intent, live controls, and palette comparison |
| [Swift examples](Examples/Swift) | A CPU render to PNG and a SwiftUI Metal viewer |
| [Architecture](docs/ARCHITECTURE.md) | Ownership, rendering boundaries, and phase policy |
| [Testing](docs/TESTING.md) | Commands, numerical gates, browser limits, and manual checks |
| [Known palettes](docs/KNOWN_PALETTES.md) | Catalog format and verified additions |
| [VICE renderer app](VICECRT/README.md) | A macOS proof-of-concept app for comparing the VICE renderer with VICE side by side |

## License

Project-owned code is `GPL-2.0-or-later`, Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE). The [VICE renderer](USAGE.md#vice-renderer) reproduces the VIC-II PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10, which is GPL-2.0-or-later; VICE's source is the reference for its behavior. Its measured VIC-II colors are data from VICE's color model: VICE labels them as measurements of a 6569R5 and an 8565R2 by Tobias, uses the 6569's luminances for the 8565, and gives the 6569R1 the 6569R5's chroma with five luminance levels; it credits the earlier color research to Philip Timmermann and John Selck. The VICE test images credit their artists in [their README](Tests/C64DisplayKitTests/Resources/VICE/TestImages/README.md), and the project license does not cover that artwork. The test fixtures were made for this project, and the artwork in them is credited to its artists. The [example page](Examples/index.html) credits its artwork and links to the original CSDB releases.

The Metal CRT-Geom Deluxe renderer adapts the GPL-2.0-or-later shaders by cgwg, Themaister, and DOLLS from MAME 0.289 and reproduces the two-pixel pattern of MAME's CC0 default aperture mask. [Upstream CRT-Geom shaders](https://github.com/mamedev/mame/tree/mame0289/src/osd/modules/render/bgfx/shaders/chains/crt-geom) · [MAME artwork license](https://github.com/mamedev/mame/blob/mame0289/artwork/LICENSE)
