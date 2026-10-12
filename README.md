# C64DisplayKit

C64DisplayKit is a library for importing and displaying Commodore 64 artwork on modern displays. It maps source RGB colors to canonical C64 color indices and renders them using Pepto's [Colodore](https://www.colodore.com/) display model. Rendering includes brightness, contrast, and saturation controls, scanlines, and C64 pixel aspect correction.

The project provides a native macOS Swift library with CPU and Metal renderers, a command-line tool, and a browser library with Canvas APIs and a web component. The browser renderer adapts Colodore's original VIC-II rendering pipeline; the native renderers implement the same model.

```text
image → source analysis and optional mapping edits → canonical C64 indices → rendered output
```

## Features

- **Image import and palette mapping.** Recognizes verified source palettes and uses CIEDE2000 color comparison with the Hungarian assignment algorithm for other supported images. Each visible source color receives a distinct canonical C64 index; assignments can be inspected and edited before rendering.
- **Colodore display rendering.** Models VIC-II colors, chroma filtering, delay-line behavior, scanlines, and aspect-correct presentation. Supports both VIC-II chip revisions represented by the model.
- **Interlaced artwork.** Reconstructs artistic intent from two phase images and applies one shared color mapping to both phases. The browser controller and component manage phase playback; native applications supply their own playback clocks.
- **Reusable import results.** Prepared and accepted images retain source pixels, mappings, and transparency masks for review and export without another decode.
- **PNG export.** Produces canonical indexed PNGs, including binary transparency, and rendered PNGs. Native rendering also exposes RGBA output and Metal textures.
- **Browser integration.** Offers explicit import/render APIs, one-call image → Canvas rendering, a managed display controller, and the optional `<c64-display>` web component. No JavaScript framework is required.

## Motivation

Pepto's Colodore demonstrates the colors and display behavior that give C64 artwork its distinctive appearance. The website's renderer is closely tied to its page structure, controls, and state.

C64DisplayKit provides reusable interfaces to this model for native applications and websites. Its goal is to help developers and retrocomputing enthusiasts build viewers and tools without reimplementing image import, palette mapping, and rendering integration for each project.

## Documentation

- [Swift API and CLI](USAGE.md): package integration, CPU/Metal rendering, image preparation, mapping, PNG export, related phases, and configuration.
- [Browser API](Browser/README.md): web component, managed display, image → Canvas, and core APIs.
- [Browser examples](Examples/Browser/README.md): drop-zone viewer, mapping review, one-call rendering, component, and display lab.
- [Contributing](CONTRIBUTING.md): development workflow, conventions, and project boundaries.
- [Architecture](docs/ARCHITECTURE.md): signal pipeline, resource ownership, and import/phase invariants.
- [Testing](docs/TESTING.md): native/browser checks, fixtures, and known compatibility limits.
- [Known palettes](docs/KNOWN_PALETTES.md): catalog rules and adding verified mappings.
- [Changelog](CHANGELOG.md).

## Swift Quick Start

Requires macOS 15 or later and a Swift 6.0-compatible toolchain. The package uses Swift 5 language mode. Metal rendering requires an available Metal device.

For a local checkout, add `.package(path: "../C64DisplayKit")` to the consuming package and depend on `.product(name: "C64DisplayKit", package: "c64displaykit")`. Xcode applications can add the local package and link its `C64DisplayKit` library product. The command-line executable is named `c64displaykit`.

Given image bytes in `imageData`:

```swift
import C64DisplayKit

let prepared = try C64ImageImportPreparation.prepare(data: imageData)
let accepted = try prepared.accept()
let renderer = C64DisplayCPUReferenceRenderer()
let output = try renderer.render(accepted.indexedImage, output: .presentation3x)
let indexedPNG = try accepted.indexedPNGData()
```

`output.rgba` contains the rendered pixels. Calling `accept()` uses the proposed color mapping; editable mapping APIs are available when a consumer needs review.

Metal texture output and reusable sessions support native frame loops. Applications own UI, documents, review controls, and playback scheduling. [The Swift guide](USAGE.md) covers shader resources, synchronization, CLI commands, and the native lab.

## Browser Quick Start

The browser library uses JavaScript ES modules and Canvas 2D. The component can display a PNG with default settings:

```html
<c64-display src="./artwork.png" alt="C64 artwork"></c64-display>
<script type="module">
  import "./Browser/src/component.js";
</script>
```

This module path assumes a page served from the repository root. Installed-package imports use `@c64displaykit/canvas/component`. Serve modules and images over HTTP.

To run the included examples, use Node.js 22 or later and run this command from the repository root:

```sh
node Examples/Browser/serve.mjs
```

Open the [drop-zone viewer](http://127.0.0.1:8765/Examples/Browser/Drop/) for automatic single-image or laced-pair presentation, or the [component example](http://127.0.0.1:8765/Examples/Browser/Component/) for declarative integration. No dependency installation or build step is required for these examples.

The browser controller/component manages source replacement, settings updates, cleanup, and laced playback. Pages own controls, review UI, and downloads. Playback uses `requestAnimationFrame`; visible phase timing depends on browser scheduling and display refresh.

The npm package is currently private for local development and has not been published to a registry. [The browser guide](Browser/README.md) documents local integration and all API layers.

## Input And Output

Import supports at most sixteen visible source colors and binary transparency: pixels must be fully opaque or fully transparent. Partial alpha and images with no visible pixels are rejected. Images retain their original dimensions; import does not quantize or resize them to meet these limits. Browser file decoding supports PNG; the core APIs also accept decoded RGBA.

Exact verified palette matches retain their known color identities. Other supported palettes receive a perceptual one-to-one proposal. Consumers can accept that proposal automatically or apply explicit assignments. Recognition reports how the source palette was matched; it does not replace input validation or require a review dialog.

Renderers accept canonical indices `0...15` and produce opaque output. A separate mask preserves source transparency in canonical previews and indexed PNG exports; transparent locations use index `0` in renderer storage.

### Aspect Correction

Aspect-correct presentation reproduces the C64 pixel proportions modeled by Colodore. A standard 320x200 raster produces:

| Output | Dimensions |
|---|---|
| Signal RGB | 320x200 |
| 2x presentation | 600x399 |
| 3x presentation | 900x598 |

The browser component's 2x/3x Display outputs include this correction automatically, with no True Aspect on/off attribute. Pixels mode and signal RGB retain the original raster dimensions. The native API additionally supports square-pixel output and other integer presentation scales. Other source sizes are supported within the documented geometry limits.

## Scope And Compatibility

CPU, Metal, and browser Canvas rendering follow the same display model. Browser interpolation is engine-dependent; [the compatibility notes](docs/TESTING.md#browser-compatibility) record the known Chromium difference from historical captures and the unchanged comparison limits.

The library provides image processing and display rendering. Layered-document loading/composition, galleries, cameras, inspection tools, and general animation timelines belong to consuming applications. WebGPU, VICE rendering, and other video-chip models are not implemented.

## License

Project-owned code is licensed under GNU GPL version 2 or, at the recipient's option, any later version (`GPL-2.0-or-later`), Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE).

Third-party code and artwork retain separate terms. The project license does not grant rights to Pepto's original JavaScript or captured artwork. Original browser-renderer distribution terms and some fixture permissions remain unresolved. [Provenance](docs/PROVENANCE.md) and [browser notices](Browser/NOTICE.md) document those boundaries.
