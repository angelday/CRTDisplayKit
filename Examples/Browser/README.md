# Browser Examples

From the repository root, run `node Examples/Browser/serve.mjs` and open [the lab](http://127.0.0.1:8765/Examples/Browser/). A numeric argument changes port 8765; Ctrl+C stops the loopback server. HTTP is required for modules. No install/build step is needed.

| Page | Purpose | Source |
|---|---|---|
| [Drop](http://127.0.0.1:8765/Examples/Browser/Drop/) | Automatic single PNG or matching laced pair | [main.js](Drop/main.js) |
| [Lab](http://127.0.0.1:8765/Examples/Browser/) | Calibration, source/display comparison, files, exports | [demo.js](demo.js) |
| [Core](http://127.0.0.1:8765/Examples/Browser/Core/) | Mapping review and canonical/indexed output | [main.js](Core/main.js) |
| [Convenience](http://127.0.0.1:8765/Examples/Browser/Convenience/) | One-call PNG → Canvas | [main.js](Convenience/main.js) |
| [Component](http://127.0.0.1:8765/Examples/Browser/Component/) | Declarative display, local files, phase controls | [main.js](Component/main.js) |

All pages use public APIs through checkout import maps. Files stay local, retain their dimensions, and follow the library's <= 16 visible colors/binary alpha policy. Controls, labels, comparisons, download URLs, and filenames belong to the pages. [The API guide](../../JavaScript/README.md) defines import, rendering, and lifecycle behavior.

## Drop Zone

Drop one PNG or exactly two phases together; clicking opens a multiple-file chooser. Supported input is automatically accepted. Pairs use `prepareMatchingRelatedPhases`: same dimensions and exactly equal visible RGB sets. Names supply stable fallback ordering; measured alignment or Swap phase order selects reconstruction.

Pixels shows canonical artwork/intent; Display renders or alternates phases. Controls cover brightness, 2x/3x, play/pause, and indexed/rendered downloads. Failed/superseded input preserves the previous view. Sample buttons generate local project-owned patterns; layered folders and other formats are unsupported.

## Other Pages

The lab offers Night drive/Spectrum/Chroma/Edges patterns, local PNGs, calibration/effects, signal/2x/3x, source comparison, and PNG/settings export. Reset selects public defaults; the Pepto reference profile is separate. Source comparison does not change rendered export. Signal disables scanline controls; delay options depend on delay being enabled.

Core follows prepare → edit/reset → accept → preview/export. Convenience renders on demand and cancels superseded requests; use controller/component for continuous settings. Component starts with `src` defaults, accepts local inputs, and manages playback/cleanup. Its general phase API permits different subsets within sixteen combined colors; the drop viewer uses the stricter matching policy.

Indexed export preserves the mask; rendered export requires opaque output. Settings use schema version 1. Pages own download URL cleanup.

## Reuse And Checks

Copy a page's `index.html`/`main.js` with `examples.css`, `example-ui.js`, and `sample.png`, or replace the sample URL. Resolve imports through a local package/import map/bundler. A minimal component needs only an image, element, and module import.

`sample.png` is a project-generated Night drive pattern with RGBs shifted one level to exercise noncanonical import; `generate-sample.mjs` regenerates it. Examples/assets are excluded from runtime archives.

[Testing](../../docs/TESTING.md#browser-integration-runners) covers automated examples and installed packages. Manual checks include chosen files, calibration/output, source comparison, phases/order, invalid-input preservation, teardown, and opening saved files.
