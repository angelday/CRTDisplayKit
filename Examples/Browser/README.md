# Browser Examples

Run from the repository root:

```sh
node Examples/Browser/serve.mjs
```

Open http://127.0.0.1:8765/Examples/Browser/. An optional numeric argument selects another port. The loopback server serves local example/library files; stop it with Ctrl+C. ES modules require HTTP rather than opening index.html through file://. No dependency install or build is needed.

## Choose An Example

| Page | Purpose | Source |
|---|---|---|
| /Examples/Browser/Drop/ | Drop one PNG or two matching phases; automatic presentation | [index.html](Drop/index.html), [main.js](Drop/main.js) |
| /Examples/Browser/ | Display lab: generated/local PNG input, calibration, original/CRT comparison, exports | [demo.js](demo.js) |
| /Examples/Browser/Core/ | Explicit preparation, editable mapping, accepted preview/indexed export | [index.html](Core/index.html), [main.js](Core/main.js) |
| /Examples/Browser/Convenience/ | PNG → canvas in one call, parameter application, rendered export | [index.html](Convenience/index.html), [main.js](Convenience/main.js) |
| /Examples/Browser/Component/ | src-only c64-display, local file/phase input, live parameters/playback | [index.html](Component/index.html), [main.js](Component/main.js) |

All pages use public package entries. Import maps resolve them to checkout modules for development; an installed package or bundler can resolve the same names. Image processing stays in the library; controls, labels, source comparisons, status, filenames, and downloads stay in the pages.

## Drop Zone

Open http://127.0.0.1:8765/Examples/Browser/Drop/. Drop one PNG, or exactly two phase PNGs together; clicking the drop zone also opens a multiple-file chooser. Supported files are prepared, automatically accepted, and displayed without a review sheet. No layered folders or other image formats are supported.

Pairs use prepareMatchingRelatedPhases and require the same dimensions and exactly the same visible source RGB values. Missing colors, different subsets, and one-level changes fail; clear pixels do not count. The library infers one mapping from the full common palette. The page sorts names for a stable fallback order and uses evenColumnPhaseIndex to detect alignment. Swap phase order changes the reconstruction explicitly.

Pixels shows accepted canonical artwork/intent; Display renders the still or alternates the accepted phases through createColodoreDisplay. Brightness, 2x/3x output, pause/play, and indexed/rendered PNG downloads use public controller methods. Failed or superseded input preserves the previous artwork and settings. Try an image and Try a laced pair generate project-owned patterns locally without fetching artwork. Controls/file ordering/status are page-owned; parsing/matching/rendering/playback stay in the library.

## PNG Input And Exports

Files are processed locally in the browser, without uploading. Images keep their original dimensions. At most sixteen visible colors and binary transparency are supported; partial alpha and an empty visible image fail. Source shows original decoded RGB/alpha; CRT display is opaque and uses canonical index 0 for clear pixels. There is no fitting, quantization, dithering, or margin padding.

Preparation checks PNG header facts/limits before decoding and decoded geometry afterward. Invalid/newer/superseded requests cannot replace the prior valid result. Indexed PNG preserves accepted indices and the binary mask; rendered PNG saves the current opaque output. Settings exports use the shared version-1 schema. Pages create/revoke their own download URLs.

## Display Lab

Night drive, Spectrum, Chroma, and Edges are project-owned generated 320x200 indexed patterns. Source comparison shows canonical unfiltered colors at the selected display geometry. Colodore shows calibrated output. Output choices are signal RGB, 2x, and 3x; dimensions follow the input. Signal disables scanline controls, and delay mode is disabled when delay is off.

DisplayKit defaults and the Pepto reference profile are explicit choices. Reset restores public settings while retaining image/output. Save rendered PNG always snapshots rendered output, even while Source is visible. Settings/source failures preserve the previous view. The managed controller owns accepted indices and live updates; file selection, original Source view, coalesced controls, and filenames are example UI.

## Mapping, Convenience, And Component Pages

Core uses preparePNG → makeMappingState → assign/reset → accept → render/export. Occupied targets swap through the library model, keeping every source color distinct. Original decoded and accepted canonical previews are separate.

Convenience uses renderColodore to return a canvas and cancels superseded calls. Brightness is applied when Render is pressed. For continuous updates without repeated decoding, use the controller/component instead. Rendered export reads an owned current frame and uses the public PNG encoder.

Component starts with only src; omitted parameters use defaults. Local image assignment requires no upload. Phase A/B selection uses the public general related-phase API with B owning even columns, then the component supplies intent/Display modes and Pause/Play without a page-written frame loop. Its general phase policy allows different color subsets within sixteen combined colors; the stricter native prepareMatchingPalettes API is separate. Indexed export preserves the current intent/phase mask; rendered export requires opaque pixels. [The component contract](../../Browser/README.md#c64-display-web-component) describes readiness, errors, styles, accessibility, and cleanup.

## Reuse And Sample Ownership

Copy a chosen page's index.html/main.js with examples.css, example-ui.js, and sample.png, or replace the sample URL. Resolve public imports through the installed package/import map/bundler. The shared server, other examples, native checkout, original oracle, and test fixtures are not runtime dependencies. A minimal component display needs only the element, an asset, and the component module import; the control script is optional.

sample.png is the project-owned Night drive pattern with each RGB channel shifted by one level, exposing a noncanonical proposal without adding colors. generate-sample.mjs regenerates it with the public PNG encoder. Runtime archives exclude example artwork; embedding pages supply their own images. See [Provenance](../../docs/PROVENANCE.md#fixtures-and-example-assets).

## Checks

[Testing](../../docs/TESTING.md#browser-integration-runners) documents verify-example.mjs and verify-readiness.mjs, which test actual checkout/installed APIs in Chromium/WebKit. Manual acceptance should include chosen files, original/CRT comparison, calibration/revisions/output, phase controls, invalid-input preservation, and opening saved PNG/settings files. Automated checks do not prove interaction quality.
