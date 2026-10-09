# Canvas Story 4 Verification

Date: October 9, 2026. Status: accepted with the explicitly approved Chromium historical-reference limitation. Implementation, real-engine source parity, and WebKit historical gates passed. Four Chromium pairs still exceed the unchanged raw maximum limit, and the strict command still exits nonzero; [the acceptance record](BROWSER_COMPATIBILITY_ACCEPTANCE.md) distinguishes that numerical result from the user's project acceptance.

## Delivered And Starting State

The independent repository was clean at 66d6332, Canvas Story 3. This story adds a private, test-only Playwright runner pinned to 1.62.1 with its npm lockfile, required Chromium/WebKit execution at device pixel ratios 1 and 2, an importable loopback server, browser fixture manifest, historical comparison page, and strict individual/combined report checkers. Reports and browser installations use isolated /tmp paths. No renderer runtime dependency, system browser, Safari automation preference, remote operation, or consuming application was changed.

Verification/Browser/golden-fixtures.json ties all nine canonical/captured PNGs to their existing native paths, SHA-256 hashes, byte sizes, dimensions, roles, credits, and separate permission records. The browser fetches and hashes actual PNG bytes before decoding. The original-source HTML is also pinned and hashed before evaluation. The renderer still depends only on its own ES modules, not a sibling checkout, live website, gallery, or test assets at runtime.

The runner executes the complete public API/lifecycle suite, then six signal/presentation golden pairs and allocation diagnostics per engine/density. It saves browser versions/revisions/user agents, context mode, source/fixture hashes, exact source differences, historical maximum/mean/alpha differences, and independent pass/fail states. External page requests are blocked. Missing engines and errors fail rather than skipping a gate. Browsers/server close on completion.

## Allocation Bug Found And Corrected

Story 3's public wrapper requested willReadFrequently=true for owned pixel readback. Real WebKit testing demonstrated that this changes the original renderer's interpolation. With the original script untouched, default/drawing-oriented Canvas reproduced all six historical PNGs exactly, while readback-oriented allocation produced large deviations. In that readback mode the WebKit maximum RGB differences were 27/46 for Strikeforce signal/presentation, 28/38 for Deus Ex Machina Intro, and 16/47 for Chroma Stress.

The public wrapper now requests explicit willReadFrequently=false for its internal drawing contexts and newly created output context. This preserves the original drawing behavior and avoids adaptive read-count changes in Chromium. It still captures exact source-stage ImageData once per render, copies bytes without extra resampling, and returns owned snapshots. Caller-preexisting output contexts keep their initial allocation attributes. There is no new allocation option in public settings.

Palette/signal/gamma math, Canvas draw order, geometry, scanline behavior, configuration defaults, archived HTML, native production sources, and reference PNGs remain unchanged. Source/fixture manifests record the allocation correction and updated wrapper hash. The implementation remains JavaScript/Canvas 2D; the browser controls its internal acceleration. No WebGPU renderer was introduced. Story 3's record retains its historical evidence and links to this correction.

The Chromium runner uses channel chromium for full headless Chromium, rather than the separate headless shell, because the latter used software rendering for the historical diagnostics even when drawing was requested. The initial and corrected runs are retained separately under /tmp; results are not silently overwritten as a passing test.

## Actual Engine Matrix

| Engine | Reported full version | Playwright revision | Device densities | Source/API status |
|---|---|---|---|---|
| Chromium, full headless | 151.0.7922.34 | 1234 | 1, 2 | Passed |
| WebKit, real headless test build | 26.5 | 2336 | 1, 2 | Passed |

These are actual Playwright browser executions on arm64 macOS, not a DOM/Canvas mock or a Safari user-agent emulation. The WebKit test binary is not the user's shipping Safari app; no manual Safari or app interactions are claimed verified. Full user agents are recorded in reports, separately from driver-reported versions.

Each of the four runs passed 1,458 exact original/public API comparisons, 23 lifecycle pixel checks, nine lifecycle gates, and six additional exact original/public golden-input pairs. Total source oracle comparisons are 5,856; total lifecycle pixel checks are 92 and lifecycle gate executions are 36. Source RGB, mean RGB, alpha, and differing pixels are all exactly zero. Canvas dimensions, source defaults/reference profile, both revisions, spatial settings, calibrations, repeated updates, instance isolation, owned/supplied/iframe canvases, validation, snapshots, and disposal retain Story 3 coverage. Device density changes did not change either engine's observed result.

## Historical PNG Results

Both WebKit densities reproduce all six historical captures with maximum RGB 0, mean RGB 0, and alpha difference 0. Both Chromium densities give the same results:

| Chromium original/public → historical capture | Maximum RGB | Mean RGB | Established gate |
|---|---|---|---|
| Strikeforce signal RGB | 5 | 0.084052 | Failed |
| Strikeforce 900x598 | 5 | 0.087984 | Failed |
| Deus Ex Machina Intro signal RGB | 5 | 0.437984 | Failed |
| Deus Ex Machina Intro 900x598 | 5 | 0.424252 | Failed |
| Chroma Stress signal RGB | 3 | 0.283901 | Passed |
| Chroma Stress 900x598 | 3 | 0.291177 | Passed |

Historical limits remain maximum RGB <= 4, mean RGB <= 0.600, and alpha difference 0. Every Chromium mean and alpha value is within its limit, but four pairs exceed the maximum by one level. The original and public outputs have identical SHA-256 RGBA hashes within each engine/mode, so this remaining discrepancy is also present in the unchanged original renderer. No tolerance, fixture pixel, or signal constant was altered to hide it.

The PNG metadata contains sRGB and EXIF color-space/dimension information, not an originating browser/version/backend identifier. WebKit's exact reproduction establishes compatibility with that engine; it does not prove the historical files were captured by a specific Safari release. Chromium's different Canvas result remains an explicitly failing historical compatibility gate. Fixing it by retuning the port alone would break exact original parity, so no such approximation was introduced.

## Commands And Exit Behavior

```sh
npm ci --prefix Verification/Browser/Runner --ignore-scripts
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/node_modules/playwright/cli.js install chromium webkit
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-verification
```

The full default run completed both engines/densities, wrote every report, and exited 1 because Chromium historical compatibility failed. summary.json records sourceParity=passed, historicalCompatibility=failed, completeEngineCoverage=true, and status=failed. It does not conflate same-browser source success with the historical result.

Rechecking the observed reports:

```sh
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-canvas-story4-drawing/summary.json source
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-canvas-story4-drawing/summary.json
```

The explicitly selected source gate passes all four runs and prints historical failures. The default combined gate correctly rejects the real Chromium mismatches. WebKit's strict individual golden checker passes. An explicitly labeled --source-only runner mode provides the same smaller acceptance scope; it does not waive or mark the historical gate passed. Engine-subset runs remain marked incomplete for full matrix acceptance.

## Other Verification And Contents

All 21 Node tests passed, including browser/native fixture-byte/credit alignment and unchanged historical limits. All 31 native XCTest tests passed in isolated Release with zero failures/skips, including the five actual GPU-execution cases. No Swift compiler warnings were emitted. The auxiliary zero-test Swift Testing line is not the XCTest result. No native source, shader, or fixture file is modified by the story.

The browser npm dry-run remains limited to its eight intentional source/README/notice/license files. Playwright, its lockfile, browser binaries, historical HTML, artwork, reports, and verification tooling stay out of renderer runtime/package contents. Playwright and its dependencies retain their own license notices; the verification-only package is private and not published.

Temporary evidence: /tmp/c64displaykit-canvas-story4-initial, /tmp/c64displaykit-canvas-story4-readback-mode, /tmp/c64displaykit-canvas-story4-drawing, their run logs, /tmp/c64displaykit-canvas-story4-source-check.log, /tmp/c64displaykit-canvas-story4-strict-check.log, /tmp/c64displaykit-canvas-story4-node-tests.log, and /tmp/c64displaykit-canvas-story4-native-tests.log. Browser binaries are in /tmp/c64displaykit-playwright-browsers. Generated reports/output remain outside tracked sources.

## Acceptance Follow-Up And User Testing

After the results were explained, the user explicitly accepted the selected Chromium variation with "this is fine to accept". Story 4's project acceptance gate is closed for that documented condition. [The acceptance record](BROWSER_COMPATIBILITY_ACCEPTANCE.md) retains its exact scope; historical PNG bytes, thresholds, and strict numerical failures remain unchanged. Additional/larger differences and source-parity failures are not pre-approved.

Story 5's visible example and actual packed consumer are subsequently implemented and automatically verified; its manual controls/output/revision/export interactions remain user-owned and pending. The existing native manual gates and original-code publication terms remain separate. No content was staged, committed, pushed, or published by the agent.
