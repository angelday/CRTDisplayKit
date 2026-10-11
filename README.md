# C64DisplayKit

C64DisplayKit imports Commodore 64 artwork, maps source colors to canonical C64 indices, and renders those indices through the Colodore display model. It provides a native macOS Swift library and command-line tool, plus browser Canvas APIs and a web component.

```text
image → source analysis and optional mapping edits → canonical C64 indices → rendered output
```

## Start Here

- [Swift API and CLI](USAGE.md): CPU/Metal rendering, image preparation, mapping, PNG export, related phases, and configuration.
- [Browser API](Browser/README.md): `<c64-display>`, managed display, image → Canvas, and core APIs.
- [Browser examples](Examples/Browser/README.md): runnable mapping, one-call, component, and display-lab examples.
- [Contributing](CONTRIBUTING.md): project boundaries and development workflow.
- [Testing](docs/TESTING.md): native/browser checks, fixtures, and known compatibility limits.
- [Architecture](docs/ARCHITECTURE.md): ownership, signal pipeline, and import/phase invariants.
- [Known palettes](docs/KNOWN_PALETTES.md): catalog rules and adding verified mappings.
- [Changelog](CHANGELOG.md).

## Swift

Requires macOS 15 or later and a Swift 6.0-compatible toolchain; the package uses Swift 5 language mode. Add the local package and depend on its C64DisplayKit library product. The executable product is named c64displaykit; SwiftPM normalizes the dependency identity to lowercase c64displaykit.

```swift
import C64DisplayKit

let prepared = try C64ImageImportPreparation.prepare(data: imageData)
let accepted = try prepared.accept()
let renderer = C64DisplayCPUReferenceRenderer()
let output = try renderer.render(accepted.indexedImage, output: .presentation3x)
let indexedPNG = try accepted.indexedPNGData()
```

Metal texture output and reusable sessions support native frame loops. Applications own UI, documents, review controls, and playback scheduling. [The Swift guide](USAGE.md) covers package resources and synchronization.

## Browser

The browser library uses JavaScript ES modules and Canvas 2D, with no runtime framework dependencies. A component can display a PNG using defaults:

```html
<c64-display src="./artwork.png" alt="C64 artwork"></c64-display>
<script type="module">
  import "./Browser/src/component.js";
</script>
```

Serve modules and images over HTTP. For the included examples:

```sh
node Examples/Browser/serve.mjs
```

Open http://127.0.0.1:8765/Examples/Browser/Drop/ for immediate single/laced PNG presentation, or /Examples/Browser/Component/ for the declarative component. Installed-package imports use @c64displaykit/canvas/component. The npm package currently remains private for local development; it is not published to a registry.

The browser controller/component owns source replacement, settings updates, cleanup, and optional laced playback. Pages own controls, review UI, and downloads. [The browser guide](Browser/README.md) documents all API layers.

## Image And Rendering Limits

Import accepts at most sixteen visible source colors and binary transparency. Partial alpha and an empty visible image are rejected; images are not quantized or resized to fit. Exact known palettes retain their verified identities; other sources use perceptual one-to-one matching. Prepared and accepted results can be retained for review without another decode.

Renderers accept canonical indices 0...15 and produce opaque output. Transparent source pixels have a separate mask for preview/indexed export and use index 0 in renderer storage. A standard 320x200 raster renders to 600x399 at 2x or 900x598 at 3x with C64 aspect correction. Source rasters can have other dimensions within the documented limits.

CPU, Metal, and browser Canvas implementations follow the same display model. Browser interpolation is engine-dependent: [Testing](docs/TESTING.md#browser-compatibility) records the known Chromium historical-capture difference without weakening the checks. WebGPU, VICE, other video chips, and layered-document composition are outside the current library.

## License And Third-Party Material

Project-owned code is GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. See [LICENSE](LICENSE). Third-party material retains separate terms; the project license does not grant rights to Pepto's original JavaScript or captured artwork. Original browser-renderer distribution terms and some fixture permissions remain unresolved. [Provenance](docs/PROVENANCE.md) and [browser notices](Browser/NOTICE.md) identify those boundaries.
