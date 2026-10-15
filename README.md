# C64DisplayKit

Import and display Commodore 64 artwork using Pepto's [Colodore](https://www.colodore.com/) model. C64DisplayKit maps source RGB colors to the sixteen C64 color indices, then renders brightness, contrast, saturation, chroma effects, scanlines, and corrected pixel proportions.

```text
PNG or RGBA → proposed or edited mapping → C64 indices → rendered output
```

The project provides a macOS Swift library with CPU and Metal renderers, a CLI, and a JavaScript Canvas library with managed playback and an optional `<c64-display>` component. It supports single images, related laced phases, canonical indexed PNG export, and rendered output. Applications and pages supply their own controls and review UI.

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

`output.rgba` contains rendered pixels. [The Swift guide](USAGE.md) covers mapping edits, Metal textures/sessions, phase pairs, configuration, and the CLI.

## Browser Quick Start

Serve the repository over HTTP and import the component:

```html
<c64-display src="./artwork.png" alt="C64 artwork"></c64-display>
<script type="module">
  import "./JavaScript/src/component.js";
</script>
```

For included examples, use Node.js 22+:

```sh
node Examples/Browser/serve.mjs
```

Open the [drop viewer](http://127.0.0.1:8765/Examples/Browser/Drop/) for one PNG or two matching phases. Examples need no dependency installation or build. [The JavaScript guide](JavaScript/README.md) covers the public APIs; the private local package is named `@c64displaykit/canvas` and is not published to a registry.

## Input And Output

Images keep their dimensions and may contain at most sixteen visible colors with binary transparency. Partial alpha and fully clear images fail. Import performs no quantization or resizing. Canonical RGB identities take priority, followed by exact [verified palette recognition](docs/KNOWN_PALETTES.md), then a perceptual one-to-one proposal. Callers can edit the mapping before acceptance.

Renderers consume indices `0...15` and produce opaque output. A separate mask preserves transparency in canonical previews and indexed PNGs. Related phases share one mapping; browser presentation manages playback, while native consumers supply clocks.

| Standard 320x200 input | Output size |
|---|---|
| Signal RGB | 320x200 |
| 2x presentation | 600x399 |
| 3x presentation | 900x598 |

Presentation corrects C64 pixel proportions. Native APIs also offer square-pixel output and other integer scales. Browser Pixels mode retains the original dimensions. WebGPU, VICE rendering, other video chips, layered documents, and general animation timelines are outside the implemented scope.

## Documentation

| Guide | Contents |
|---|---|
| [Swift API and CLI](USAGE.md) | Native integration and examples |
| [JavaScript API](JavaScript/README.md) | Component, controller, Canvas, import, and PNG APIs |
| [Browser examples](Examples/Browser/README.md) | Runnable viewers and mapping tools |
| [Architecture](docs/ARCHITECTURE.md) | Ownership, rendering boundaries, and phase policy |
| [Testing](docs/TESTING.md) | Commands, numerical gates, browser limits, and manual checks |
| [Known palettes](docs/KNOWN_PALETTES.md) | Catalog format and verified additions |
| [Contributing](CONTRIBUTING.md) / [Changelog](CHANGELOG.md) | Development rules and changes |

## License

Project-owned code is `GPL-2.0-or-later`, Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE). Third-party code and artwork retain separate terms. Original-derived browser code and some fixture permissions remain unresolved; see [JavaScript license notes](JavaScript/README.md#license). [Testing](docs/TESTING.md#browser-compatibility) records the known Chromium difference from historical captures.
