# Strict PNG Palette Verification

This is a historical checkpoint. [Image import Story 8](IMAGE_IMPORT_STORY_8_VERIFICATION.md) supersedes demo-owned PNG processing and alpha/matching policy with the public library adapters; original measurements below remain unchanged.

Date: October 9, 2026. Status: implementation and automated Node/Chromium/WebKit checks passed. User-selected artwork and export inspection remain user-owned.

## Changes

The browser demo now rejects a PNG when its decoded opaque raster contains more than sixteen distinct RGB colors. Counting occurs after the existing alpha-on-black compositing, stops at the seventeenth color, and throws before palette assignment or replacing the current artwork. The error reads: "This PNG has more than 16 colors. Choose an image with at most 16 colors." It counts actual decoded pixels rather than declared/unused PNG palette entries. Original raster dimensions remain unchanged.

Accepted source palettes map one-to-one to distinct canonical C64 indices. Canonical input retains its exact indices; noncanonical colors receive a deterministic minimum-total-squared-RGB-distance assignment, so similar colors cannot silently merge. No color reduction or dithering is performed. The project-owned JavaScript Hungarian implementation is adapted from the native package's assignment code. The native analyzer uses CIEDE2000 and a separate mapping/review workflow; the demo does not claim parity with that metric or UI. Existing browser transparency compositing remains explicit and is not native transparency-analysis parity.

The demo's upload note and mapping description explain the color limit and distinct assignments. Invalid imports retain the current Source raster, rendered pixels, filename, calibration, and output selection; subsequent valid imports remain usable. The README, usage guide, changelog, provenance, and example manifest are aligned. Earlier PNG/geometry records retain their historical results with links to this superseding palette policy.

Only example import/UI code, its tests, and documentation change. Browser/src, native source, the pinned original HTML, fixture PNGs, render settings, output geometry, and the accepted Chromium historical variation are unchanged. The PNG helper remains outside the eight-file renderer archive.

## Checks Performed

All 29 Node tests passed. They cover exactly sixteen noncanonical source colors retaining sixteen distinct indices, rejection at seventeen without mutating source pixels, deterministic assignment of similar colors without merging, an independent exhaustive minimum-cost check for a three-color assignment, repeated pixels counting as one color, exact canonical indices, variable dimensions, input validation, and the existing renderer/source/fixture contracts.

The actual demo/packed-consumer runner passed sixteen checks per engine in full Chromium 151.0.7922.34 and WebKit 26.5. A generated 17x1 PNG contains seventeen near-black colors that the earlier nearest-color conversion would merge. Both file selection and DOM file drop now reject it while preserving source pixels, rendered bytes, filename, brightness 67, and 2x output. The upload button recovers; Reset and a later valid 16-color canonical upload/drop still work. Existing limited-palette alpha-on-black import, original-size output modes/export, settings save/load, invalid/decode/oversize preservation, pending-import cancellation, responsive layout, and exact rendered PNG pixel round-trip pass. An actual offline installed renderer archive still matches five packed-consumer frames to checkout output in each engine.

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-strict-png-demo
```

Evidence: /tmp/c64displaykit-strict-png-node.log, /tmp/c64displaykit-strict-png-demo.log, and /tmp/c64displaykit-strict-png-demo/example-verification.json with generated PNGs, exported files, screenshots, and the packed consumer. Renderer geometry/source comparisons and native builds were not repeated because their code/resources are unchanged; the affected input/demo/package gates were rerun. No native application was launched. The earlier agent-started demo server was stopped at the user's request; this change starts no persistent server. Automated servers bind temporary loopback ports and close at the end. No files were staged, committed, pushed, or published by the agent.

## User Checks

Run node Examples/Browser/serve.mjs from the repository root when ready. Open or drop chosen C64 artwork, compare Source/Colodore, adjust calibration/output, and save/open the rendered PNG. Try a PNG with more than sixteen decoded colors; it should display the error while keeping the previous image and settings. Alpha compositing, mapping interpretation for noncanonical palettes, and export usability remain manual checks.
