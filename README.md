# C64DisplayKit

Import and display Commodore 64 artwork using Pepto's [Colodore](https://www.colodore.com/) model or the PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10. C64DisplayKit maps source RGB colors to the sixteen C64 color indices, then renders brightness, contrast, saturation, chroma effects, scanlines, and corrected pixel proportions.

```text
PNG or RGBA → proposed or edited mapping → C64 indices → rendered output
```

The project provides a macOS Swift library with CPU and Metal renderers, a CLI, and a JavaScript `<c64-display>` web component with managed playback. It supports single images, related laced phases, canonical indexed PNG export, rendered output, and bitmap cell analysis for hires and multicolor constraints. The native library and CLI also encode hardware bitmaps and executable C64 PRGs. A second renderer reproduces VICE 3.10's VIC-II PAL CRT output, on the CPU or Metal natively and in JavaScript in the web component, where it is the default, with the same bytes everywhere. Applications and pages supply their own controls and review UI.

## Swift Quick Start

Requires macOS 15+ and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add `.package(path: "../C64DisplayKit")` and depend on `.product(name: "C64DisplayKit", package: "c64displaykit")`, or link the local package's library product in Xcode.

```swift
import C64DisplayKit

let prepared = try C64ImageImportPreparation.prepare(data: imageData)
let accepted = try prepared.accept()
let output = try C64DisplayCPUReferenceRenderer().render(
    accepted.indexedImage, output: .presentation3x
)
let indexedPNG = try accepted.indexedPNGData()
```

`output.rgba` contains rendered pixels. `C64VICERenderer().render(accepted.indexedImage, output: .presentation3x)` renders the same indices the way VICE shows them. [The Swift guide](USAGE.md) covers mapping edits, Metal textures/sessions, the VICE renderer, phase pairs, configuration, and the CLI.

## Browser Quick Start

Build the component, then serve the repository over HTTP:

```html
<c64-display src="./artwork.png" alt="C64 artwork"></c64-display>
<script type="module">
  import "./JavaScript/dist/c64-display.js";
</script>
```

To build and run the example, run from the repository root:

```sh
npm ci --prefix JavaScript
npm run build --prefix JavaScript
python3 -m http.server 8765 --bind 127.0.0.1
```

The [example](http://127.0.0.1:8765/Examples/) shows still images at 2x and 3x, laced playback, and live picture controls with reset. It ends with a source-palette comparison showing input RGB and normalized CRT rendering at 2x. Each output image appears on the left with its code aligned at the top on the right; narrow screens stack the code below the images. The laced example also shows reconstructed intent with its code. The example uses the same single bundled module as the distributable; see the [build instructions](docs/TESTING.md#browser-data-tests-and-setup). [The JavaScript guide](JavaScript/README.md) covers the component; the private local package is named `@c64displaykit/canvas` and is not published to a registry.

## Input And Output

Images keep their dimensions and may contain at most sixteen visible colors with binary transparency. Partial alpha and fully clear images fail. Import performs no quantization or resizing. Canonical RGB identities take priority, followed by exact [verified palette recognition](docs/KNOWN_PALETTES.md), then a perceptual one-to-one proposal. Callers can edit the mapping before acceptance.

The canonical identity and indexed PNG palette is frozen to VICE 3.10's CRT-off 8565 colors at its factory color settings. Brightness, contrast, saturation, tint, and gamma are 1000, 1250, 1250, 1000, and 1000 on VICE's resource scales. These correspond to 100%, 125%, 125%, 0%, and 1.00. VICE's settings default to the same factory values. Indexed export uses the frozen factory palette independently of the selected renderer and calibration. Pepto's former canonical palette remains recognized as `pepto-default` with its original indices.

Renderers consume indices `0...15` and produce opaque output. A separate mask preserves transparency in canonical previews and indexed PNGs. Related phases share one mapping; browser presentation manages playback, while native consumers supply clocks.

| Standard 320x200 input | Output size |
|---|---|
| Signal RGB | 320x200 |
| 2x presentation | 600x399 |
| 3x presentation | 900x598 |

Presentation corrects C64 pixel proportions. Native APIs also offer square-pixel output and other integer scales. The VICE renderer, native or in the browser, follows VICE's window sizes instead: 600x400 at 2x and 900x600 at 3x for a 320x200 image, and 640x400 for its double-size frame; it has no signal RGB output. Both browser modes default to `3x` with aspect correction enabled. `aspect-correction="false"` selects square-pixel dimensions in either mode; Pixels mode uses nearest-neighbor sampling without spatial CRT effects. Shared geometry keeps artwork the same size when switching between playback and reconstructed intent. Palette controls apply in both modes, and `signal-rgb` keeps source dimensions. Indexed export retains source dimensions. WebGPU, other video chips, layered documents, and general animation timelines are outside the implemented scope.

## Versioning

C64DisplayKit has one version for the whole package. The Swift library, the CLI, and the browser component share palette data and golden tests, so they are released together under one number, currently `0.2.0`. It is declared twice, as `C64DisplayKitVersion.current` and as `version` in `JavaScript/package.json`, and a Swift test fails when the two differ. `c64displaykit --version` prints it, and the browser component reports it as `customElements.get("c64-display").version`.

Every bundle `JavaScript/scripts/build.mjs` writes begins with a banner: first the version and the commit it was built from, as in `// C64DisplayKit 0.2.0 (3f6a7f7)`, then the Colodore and VICE credits. The commit carries `, modified` when the bundled sources had uncommitted changes, and is left out outside a git checkout. A copy of the bundle can therefore always be traced to the source it came from, and a consumer can compare that commit with a checkout to tell whether its copy is behind.

Change both declarations together. Before 1.0, a change that consumers must adapt to raises the minor version, and anything else raises the patch version. Releases are tagged `v<version>`.

## Documentation

| Guide | Contents |
|---|---|
| [Swift API and CLI](USAGE.md) | Native integration and examples |
| [JavaScript API](JavaScript/README.md) | Web component attributes, methods, events, and packaging |
| [Example](Examples/index.html) | Declarative displays, reconstructed intent, live controls, and palette comparison |
| [Architecture](docs/ARCHITECTURE.md) | Ownership, rendering boundaries, and phase policy |
| [Testing](docs/TESTING.md) | Commands, numerical gates, browser limits, and manual checks |
| [Known palettes](docs/KNOWN_PALETTES.md) | Catalog format and verified additions |
| [VICE renderer app](VICECRT/README.md) | A macOS proof-of-concept app for comparing the VICE renderer with VICE side by side |

## License

Project-owned code is `GPL-2.0-or-later`, Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE). The display model is based on an analysis of the JavaScript on Pepto's [Colodore](https://www.colodore.com/) page. colodore.com publishes no license, and the project license does not cover that page; see [JavaScript license notes](JavaScript/README.md#license). The [VICE renderer](USAGE.md#vice-renderer) reproduces the VIC-II PAL CRT emulation of [VICE](https://vice-emu.sourceforge.io/) 3.10, which is GPL-2.0-or-later; VICE's source is the reference for its behavior. Its measured VIC-II colors are data from VICE's color model: VICE labels them as measurements of a 6569R5 and an 8565R2 by Tobias, uses the 6569's luminances for the 8565, and gives the 6569R1 the 6569R5's chroma with five luminance levels; it credits the earlier color research to Philip Timmermann and John Selck. The VICE test images credit their artists in [their README](Tests/C64DisplayKitTests/Resources/VICE/TestImages/README.md), and the project license does not cover that artwork. The test fixtures were made for this project, and the artwork in them is credited to its artists. The [example page](Examples/index.html) credits its artwork and links to the original CSDB releases. [Testing](docs/TESTING.md#browser-compatibility) records the known Chromium difference from historical captures.
