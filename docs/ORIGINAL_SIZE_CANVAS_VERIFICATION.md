# Original-Size Canvas And PNG Verification

This is a historical checkpoint. [Image import Story 8](IMAGE_IMPORT_STORY_8_VERIFICATION.md) supersedes demo-owned PNG processing and alpha/matching policy with the public library adapters; original measurements below remain unchanged.

The later [strict PNG palette change](STRICT_PNG_PALETTE_VERIFICATION.md) supersedes unrestricted nearest-color conversion described in this historical record. The current demo rejects more than sixteen decoded colors and maps accepted colors one-to-one.

Date: October 9, 2026. Status: implementation and automated browser checks passed. Manual inspection of the user's artwork and opening exported files remain user-owned.

## Changes

Removed fittedRectangle and all 320x200 resampling/padding from the PNG demo. Decoding composites alpha onto black at the PNG's original dimensions; nearest-C64 mapping preserves raster coordinates and canonical indices. Source retains the original decoded RGB raster. File selection/drop, live calibration, original/CRT comparison, PNG/settings export, error preservation, and pending-import cancellation remain available. Output labels follow the active raster.

The browser indexed-image contract now accepts positive integer dimensions and exactly width * height indices. The renderer resizes its nine scratch canvases as required and derives output geometry from the image: signal RGB keeps width/height; presentation uses round(width * scale * 15 / 16) by (height - 1) * scale + 1 at scale 2 or 3. Standard 320x200 results remain 320x200, 600x399, and 900x598. A 100x100 PNG produces 100x100, 188x199, or 281x298. No automatic 160x200 multicolor expansion is introduced.

Canvas input/output allocation is bounded to 16,384 per side and 16,777,216 pixels per canvas. Signal readback retains the original internal 3x presentation pass, which must fit too. The demo checks the selected output before decoding a full-size PNG and again before accepting the upload, and disables unavailable output modes. This replaces automatic shrinking with an explicit error when the selected rendering would exceed those bounds. Failed uploads and invalid renderer geometry preserve the previous image/frame.

Subsampled chroma uses max(1, floor(width / 2)) columns, defining odd-width and one-column behavior. Palette, quantization, filtering operations, delay, gamma, crop, and scanline ordering remain the established Colodore pipeline. The original HTML, fixture PNGs, historical tolerances, native code, and Swift package are unchanged. Source/example manifests record the changed hashes and geometry policy. RGB conversion remains demo-owned and excluded from the eight-file renderer archive.

## Verification

All 27 Node tests pass, including variable indexed raster/output geometry, allocation bounds, exact canonical mapping at an odd size, source ownership, and unchanged fixture/source provenance checks.

The original 320x200 API/source matrix passes in full Chromium 151.0.7922.34 and WebKit 26.5 at both 1x and 2x device density. Across the four runs, 5,856 direct source comparisons, 92 lifecycle pixel comparisons, and 36 lifecycle gates pass. WebKit still matches the historical PNGs exactly. Chromium still reports four historical comparisons per density outside the unchanged maximum-4 limit, with maximum 5 and the same recorded means; [the user's earlier acceptance](BROWSER_COMPATIBILITY_ACCEPTANCE.md) applies. The source-only command's successful exit does not claim the strict historical gate passed.

The separate variable-geometry suite passes at both densities in both engines: 240 exact original-source comparisons at 100x100, 384x272, 640x400, 160x200, and 2x1 across four profiles/three outputs; 288 exact fresh/reused comparisons including 101x57, 1x5, 1x1, 3x1, border-inclusive, and standard rasters; 16 constant-white edge checks; and four rejected-geometry preservation checks. Its original oracle changes only page geometry globals and canvas dimensions for even-width experiments, leaving the pinned function bodies unchanged. Odd-width/one-column behavior is a project extension, checked separately rather than claimed as archived website coverage.

The demo/actual packed-consumer runner passes 15 checks per engine. It verifies exact standard canonical upload rendering, original-size truecolor/transparency/source coordinates, all three 100x100 output dimensions/menu labels, exported 281x298 PNG dimensions, controls/reset, no mobile overflow, signature/decode/oversized-output rejection preserving the previous preview, file drop, upload export, pending-import cancellation, and the existing settings/export/package checks. Both engines import the actual offline installed archive and match five packed-consumer frames to checkout output. No package was published.

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-original-size-parity --source-only
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-geometry.mjs /tmp/c64displaykit-original-size-geometry
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-original-size-demo
```

Evidence: /tmp/c64displaykit-original-size-node-tests.log, /tmp/c64displaykit-original-size-parity/summary.json, /tmp/c64displaykit-original-size-geometry/geometry-verification.json, and /tmp/c64displaykit-original-size-demo/example-verification.json with generated upload PNGs, downloaded exports, and desktop/mobile screenshots. Native tests were not rerun because native code/resources are unchanged; browser renderer parity was rerun because its geometry changed.

## User Checks

Reload http://127.0.0.1:8765/Examples/Browser/, open or drop a chosen PNG at a nonstandard size (including border artwork), compare Source/Colodore, switch signal/2x/3x, adjust settings, and open the exported PNG. Source must retain its original raster without margins or resampling; presentation retains the C64 aspect/cadence transform. Color interpretation, control feel, and export usability remain manual checks. No native application was launched. No files were staged, committed, pushed, or published by the agent.
