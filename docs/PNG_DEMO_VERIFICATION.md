# PNG To CRT Browser Demo Verification

This is a historical checkpoint. [Image import Story 8](IMAGE_IMPORT_STORY_8_VERIFICATION.md) supersedes demo-owned PNG processing and alpha/matching policy with the public library adapters; original measurements below remain unchanged.

The later [strict PNG palette change](STRICT_PNG_PALETTE_VERIFICATION.md) supersedes unrestricted nearest-color conversion described in this historical record. The current demo rejects more than sixteen decoded colors and maps accepted colors one-to-one.

This record describes the initial PNG-demo extension. [The original-size follow-up](ORIGINAL_SIZE_CANVAS_VERIFICATION.md) supersedes its fitted 320x200 geometry; the initial checks below remain historical evidence.

Date: October 9, 2026. Status: PNG-demo implementation and automated tests passed in Chromium/WebKit. User-owned inspection of selected real artwork and export files remains pending. No app was launched or manually tested; the visible browser demo is opened for the requested sample experience.

## Delivered

The existing public-API display lab now includes Open PNG and file drop. Examples/Browser/png-import.js checks the PNG signature/IHDR dimensions before decoding, caps decoded input at 16,777,216 pixels, fits with nearest-neighbor scaling into 320x200 without stretching/cropping, composites alpha and margins onto black, and maps arbitrary RGB colors to nearest canonical C64 indices. This is a new project-owned demo helper, not native import-analyzer parity or a new renderer API.

Canonical opaque 320x200 input preserves every C64 index. Noncanonical/many-color images may merge colors during conversion; Source retains the fitted original RGB for comparison. The UI shows filename, source dimensions, and conversion behavior. Uploads retain current calibration/output controls and switch to Colodore on success. Invalid/corrupt/oversized input leaves the current image, settings, and pixels intact. Newer uploads or synthetic sample selection supersede pending decoding. The file is never posted to any server and its object URL is revoked.

The renderer, public configuration/defaults, signal math, package resources, original reference HTML, historical PNGs, and native source remain unchanged. The example source manifest includes the new helper/hashes. New test PNGs are generated temporarily from project-owned patterns/canvases rather than committing third-party artwork. The browser archive remains the same eight intentional files; import UI/helpers remain consumer-owned.

## Verification

All 26 Node tests passed. Four new meaningful cases cover PNG header/dimension boundaries, centered fitting, exact preservation of all sixteen canonical indices, and deterministic noncanonical RGB mapping/source ownership/opaque-input preconditions.

The real-browser example and actual packed-consumer runner passed fourteen checks per engine in full headless Chromium 151.0.7922.34 and WebKit 26.5. The five added upload cases verify:

1. Open PNG triggers the file chooser; uploading a canonical Spectrum PNG produces exactly the built-in sample's rendered pixels and reports preserved colors.
2. A transparent noncanonical square is centered with black margins, preserves its original fitted RGB/opaque alpha in Source, and responds to CRT controls/Reset.
3. Fake-signature and truncated PNG failures leave the previous rendered pixels and filename unchanged.
4. DOM file drop loads the image, exported PNG has the expected 900x598 dimensions/upload filename, and the uploaded-image view has no horizontal overflow at 390 pixels wide. Screenshots record desktop/mobile layouts.
5. Selecting a synthetic sample during deliberately delayed real decoding keeps that newer sample after the upload completes and restores the upload button.

The nine existing example/package gates also pass, including rendered PNG pixel round-trip, settings save/load/rejection, independent packed public-entry imports, and five packed/checkout render frames. This verifies automated browser behavior, not manual user experience or native one-to-one import matching. No renderer production code changed, so the previous renderer/native golden results remain applicable; this change runs the relevant Node/browser import and example regressions.

```sh
npm --prefix Browser test
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-png-demo-check
node Examples/Browser/serve.mjs
```

Open http://127.0.0.1:8765/Examples/Browser/. Choose Open PNG or drop an image, compare Source/Colodore, adjust controls, and save the rendered PNG. Source comparison, fitting/color interpretation, slider feel, and opening exported files remain user checks. The visible demo tab/server are retained for that task. The accepted Chromium historical variation remains documented separately; no tolerance or fixture changes are made.

Temporary evidence: /tmp/c64displaykit-png-demo-node-tests.log, /tmp/c64displaykit-png-demo-browser.log, and /tmp/c64displaykit-png-demo-check/example-verification.json plus per-engine upload fixtures/exports/desktop/mobile screenshots and the independent packed consumer. These are outside tracked sources. No content was staged, committed, pushed, or published by the agent.
