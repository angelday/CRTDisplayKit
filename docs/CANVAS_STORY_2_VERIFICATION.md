# Canvas Story 2 Verification

Date: October 9, 2026. Status: internal VIC-II extraction and original-renderer comparison gates passed in the available real Chromium browser. The reusable public API is Story 3; cross-engine/historical-capture acceptance is Story 4. No consuming application or visible example was launched or manually tested.

## Starting State And Delivered Boundary

The independent repository was clean at cb971d7, Canvas Story 1. Its contract and pinned 58,001-byte HTML already belonged to this checkout. Native production source, shader math, PNG fixtures, configuration defaults, and numerical limits are unchanged by Story 2.

Browser/src/internal/colodore-canvas-core.js adapts Pepto's VIC-II palette, signal/chroma/delay/gamma, presentation, and scanline pipeline into instance-owned Canvas contexts. The source manifest records original source spans, span hashes, the derived-file hash, and transformations. The core is not exported as the package's public renderer. Page IDs, jQuery, sliders, images.js, startup/resize scheduling, palette exporters, legacy HiDPI helpers, and VIC-I/TED branches are excluded. Input remains already-expanded 320x200 canonical indices.

Verification/Browser/original-oracle.js fetches and hashes the pinned HTML, evaluates its original inline script unchanged in an isolated iframe, supplies actual Canvas elements and a minimal selector shim, bypasses document.ready startup, and injects indexed rows/settings. No mock Canvas or port-generated original function is used. The source script has no network/gallery dependency in this harness. Original state and extracted state are separate.

The loopback-only server, automatically running browser page, and strict report checker form a reproducible local test workflow. Node import/source tests do not substitute for those browser executions. The private package includes its mixed-source notice and GPL text for project-owned code; original-source terms remain separately attributed and unresolved. Package metadata points to NOTICE.md rather than asserting GPL for every source file. No materials were published and no authors were contacted.

## Canvas Topology And Allocation

The first comparison run exposed an edge mismatch after matching signal bytes. Its test adapter read a copied display buffer for port signal output while the original adapter read the RGB-stage buffer; original-only capture baseline reads also warmed only one implementation. Chromium can change Canvas acceleration/backing behavior after repeated getImageData calls when willReadFrequently is unspecified. These mismatched histories made an exact source comparison invalid.

The final extraction preserves the original topology and default context attributes: signal-rgb returns the RGB-stage canvas while presentation still executes on its display canvas. Both comparison instances start fresh after the independent capture baseline. Math, Canvas filter commands, byte assignments, crop geometry, and tolerances were not adjusted to fit the failure. The unchanged default browser path now passes exact equality, as do explicit readback-oriented and drawing-oriented allocation diagnostics applied identically to original and port. These hints are internal diagnostics, not public configuration fields or a new renderer backend.

## Real Browser Coverage

The available Codex in-app browser reports Chrome/155.0.0.0, devicePixelRatio 2. Original canvasRatio remains 1, which is checked. The report keeps the full reported user agent; its compatibility OS token is not treated as the host OS version. WebKit and other browser engines were not tested in this story.

Each execution contains 729 actual RGBA comparisons:

| Coverage | Comparisons |
|---|---|
| Four synthetic patterns × 58 profiles × three outputs | 696 |
| Three package-owned artwork inputs × three outputs | 9 |
| Consecutive settings/input/size changes, two passes | 24 |
| Total per Canvas allocation mode | 729 |

Synthetic inputs are all-color bands, alternating chroma, one-pixel/border edges, and impulses. Profiles cover public defaults, the original-reference profile, both VIC-II revisions, Hanover bars on/off, subsampling on/off, delay off/U-only/full-chroma, scanlines on/off, brightness/contrast/saturation endpoints, and fractional/combined controls. Outputs are 320x200 signal RGB, 600x399 presentation, and 900x598 presentation. The consecutive sequence includes scanlines on → off without resizing the presentation canvas and output-size changes without recreating the core.

All comparisons passed with maximum RGB difference 0, mean RGB difference 0, alpha difference 0, and differing pixels 0. Default contexts and both explicit allocation diagnostics were checked on the final extraction. That is 2,187 comparisons across three executions, not a cross-engine test count. The page also verifies that the core adds no page globals. The checker verifies all 729 unique comparison names, dimensions, exact metrics, and complete coverage; it rejects the real initial failure report.

## Historical PNG Baseline

Before comparing the port, the harness measures original → existing Pepto-captured PNGs under the explicit reference settings. These figures therefore exist without the port. The original-default and drawing-oriented modes give the following results:

| Original → capture | Maximum RGB | Mean RGB | Established limit met |
|---|---|---|---|
| Strikeforce signal | 5 | 0.084052 | No |
| Strikeforce 900x598 | 5 | 0.087984 | No |
| Deus Ex Machina Intro signal | 5 | 0.437984 | No |
| Deus Ex Machina Intro 900x598 | 5 | 0.424252 | No |
| Chroma Stress signal | 3 | 0.283901 | Yes |
| Chroma Stress 900x598 | 3 | 0.291177 | Yes |

The unchanged native historical limits are maximum RGB <= 4 and mean RGB <= 0.600; alpha differences are 0 in all six baseline pairs. Four pairs exceed the maximum by one level despite low means. They are reported as unresolved capture compatibility, not as passing golden checks and not as original/port mismatches.

The explicit CPU-oriented Canvas mode has larger original → historical capture differences: maximums 5/18 for Strikeforce signal/presentation, 8/15 for Deus Ex Machina Intro, and 5/16 for Chroma Stress, with means 0.264552/0.830297, 0.814630/1.198982, and 0.835021/2.154766 respectively. All six remain outside the historical limits; alpha differences remain 0. Allocation/sampling differences are therefore material to browser golden work. Story 4 must investigate engine/capture/backend provenance and retain its acceptance limits rather than silently accepting these results. The same-mode port still matches the original exactly.

## Reproduction And Other Checks

```sh
node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-story2-report.json 8765
```

Open http://127.0.0.1:8765/Verification/Browser/story2.html in a real browser, wait for its result, then:

```sh
node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-story2-report.json
```

The optional ?mode=cpu and ?mode=drawing pages run the same matrix with explicit allocation hints. Save distinct report paths/copies when comparing modes. A failed or incomplete report makes the checker fail. Historical baseline failures are printed separately because this story's primary acceptance is exact original/port parity; historical-capture acceptance remains a later gate. Stop the server after verification.

```sh
npm --prefix Browser test
swift test --scratch-path /tmp/c64displaykit-agent-build -c release
```

All 16 Node tests passed, with zero failures/skips, including DOM-free core import and original/derived provenance hashes. All 31 native XCTest tests passed in isolated Release, with zero failures/skips, including the five actual GPU-execution cases. The auxiliary zero-test Swift Testing line is not the XCTest result. No Swift compiler warnings were emitted.

A local npm pack dry-run includes README.md, package.json, LICENSE, NOTICE.md, src/contract.js, and the internal core only. Original HTML, artwork, tests, and verification code are excluded. This is a contents/notices check, not publication readiness or an isolated public renderer consumer test.

Temporary evidence: /tmp/c64displaykit-canvas-story2-default.json, /tmp/c64displaykit-canvas-story2-cpu.json, /tmp/c64displaykit-canvas-story2-drawing.json, /tmp/c64displaykit-canvas-story2-node-tests.log, /tmp/c64displaykit-canvas-story2-native-tests.log, /tmp/c64displaykit-canvas-story2-package-files.json, and /tmp/c64displaykit-canvas-story2-rejected-report.log. The derived-file SHA-256 is f638da69a0f8d47faf10489a0d8f7f2677320d68ff4cef2b9ff31319279d1eae. These outputs are session evidence; none is a library runtime resource.

## Remaining Work

Story 3 supplies the public renderer lifecycle and caller-owned canvas interface, with its own parity and state tests. Story 4 covers WebKit/other engine gates and the explicit historical PNG discrepancies above. Story 5 supplies the visible example, isolated package consumer, and user-owned interaction checks. Original-code publication terms and the existing native manual acceptance gates remain separate. No content was staged, committed, pushed, or published by the agent.
