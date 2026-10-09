# Canvas Story 3 Verification

Date: October 9, 2026. Status: public renderer implementation and automated API/lifecycle gates passed in the available real Chromium browser. Browser golden/engine acceptance remains Story 4; the visible example and manual interactions remain Story 5. No consuming app or visible example was launched or manually tested.

## Starting State And Delivered Interface

The independent repository was clean at e27f2fa, Canvas Story 2. Its original-derived internal core, source oracle, data contract, and numerical comparison page already existed. This story adds the project-owned Browser/src/index.js and renderer.js public entry and lifecycle wrapper under GPL-2.0-or-later, with separate original-core attribution retained. The source manifest records wrapper hashes and updates the core hash for disposal scaffolding; renderer math and source ranges are unchanged.

The package entry exports createColodoreRenderer alongside the existing data/configuration helpers. The ./contract export remains compatible. Module import requires no DOM and creates no Canvas state. Construction accepts an owned output or caller-provided HTMLCanvasElement, including a real iframe-owned canvas. Scratch canvases are allocated only on the first valid render.

render(image, {settings?, output?}) validates and snapshots expanded 320x200 indices, normalizes settings from public defaults on every call, and validates output before altering the supplied canvas. It returns the same output element across all output modes. Default output is presentation-3x. The wrapper captures exact ImageData from the internal stage and uses putImageData after resetting target dimensions/context state, without another filtering/resampling pass. Caller DOM placement, CSS, ID, and data attributes remain intact.

readback returns a new owned Uint8ClampedArray snapshot of the last generated opaque sRGB frame. It does not re-read the internal stage or track subsequent caller drawing on the output. Snapshots survive later renders and mutations of inputs/other snapshots. readback before the first render throws. dispose is idempotent, zeros all nine scratch canvases and drops the core/frame/output references, preserves the output's visible pixels and element, and rejects subsequent render/readback calls.

The renderer performs no scheduling or network/gallery work. Native production code, shader resources, public calibration defaults, configuration fields, PNG fixtures, and native comparison limits are unchanged. The public package remains private and no material was staged, committed, published, or sent to an author.

## Public Canvas Mode

The public API generates an owned byte frame on each render and requests willReadFrequently=true for its internal Canvas contexts. It also requests that hint when creating the output context; a caller's already-created output context retains its own allocation attributes. The output copy itself is an unfiltered byte write.

An initial default-allocation wrapper run matched signal pixels but diverged on a later presentation comparison despite unchanged signal math. Aligning execution order did not fix it. The wrapper's extra output-copy/readback activity makes relying on adaptive default Canvas backing unsuitable for this byte-producing API. The explicit readback-oriented mode passed the full suite; the original oracle receives the identical hint before evaluating its unchanged source script. This is a deliberate public Canvas allocation choice, not an adjustment to signal math, settings, geometry, or tolerances. The browser ultimately controls how the allocation hint is implemented.

The internal core still supports its source-default and explicit diagnostic allocation paths. Its original-default regression gate passed again after the new disposal scaffolding and shared verification-case extraction. Historical capture differences for the CPU-oriented path remain exactly the unresolved Story 2/Story 4 issue; this story does not claim historical PNG parity or change any limit.

## Real Browser API Results

The Codex in-app browser reports Chrome/155.0.0.0 with devicePixelRatio 2; original canvasRatio is checked as 1. Other engines, including WebKit, were not checked in this story. The full reported user agent is retained in the JSON report.

| Public API coverage | Exact original/port comparisons |
|---|---|
| Owned output: four synthetic inputs × 58 profiles × three outputs | 696 |
| Owned output: three existing canonical artwork inputs × three outputs | 9 |
| Owned output: consecutive input/settings/output changes | 24 |
| Supplied output: the same coverage | 729 |
| Total | 1,458 |

All 1,458 comparisons passed with maximum RGB difference 0, mean RGB difference 0, alpha difference 0, and differing pixels 0. Each comparison also reads the returned output canvas and requires exact equality with the API's generated-frame snapshot. The output element identity is checked through every mode change. Settings coverage retains both VIC-II revisions, Hanover/subsampling/scanline choices, off/U-only/full-chroma delay, and endpoint/fractional/combined calibration controls. The original and public core use identical readback-oriented context allocation.

Nine additional lifecycle gates passed, with 23 exact pixel checks against the original or retained frame snapshots:

1. Public defaults and default 3x output reset after custom and partial settings.
2. Invalid image/settings/output/options leave the caller's dimensions, pixels, transform, alpha, and composition state unchanged; a later valid render succeeds and retains DOM/CSS metadata.
3. A successful render resets caller-edited transforms, clipping, alpha, smoothing, and composition state at the same output size.
4. Input mutation and independent readback mutation do not alter the generated frame, visible output, or a held snapshot; a later render does not change the earlier snapshot.
5. Eight repeated readback calls do not change source readback history or later pixel output.
6. Two renderers keep separate canvases/frames/settings; updating or disposing one leaves the other usable.
7. Complete version-1 configuration round-trips through the public helpers and renders correctly.
8. Construction allocates no scratch canvases; first valid render allocates nine real canvases; disposal resets all nine to 0x0, preserves the connected caller output, is idempotent, and rejects later calls.
9. A caller-owned iframe canvas renders with stable identity and remains connected after disposal.

The suite also checks that the library adds no page globals. The strict report checker requires all unique matrix names, correct dimensions and zero differences, 729 cases per output-ownership kind, all nine named lifecycle gates, and all 23 lifecycle pixel checks. It rejects the real initial failed report.

## Commands And Evidence

```sh
node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-story3-report.json 8765
```

Open http://127.0.0.1:8765/Verification/Browser/story3.html in a real browser, wait for its result, then:

```sh
node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-story3-report.json
npm --prefix Browser test
swift test --scratch-path /tmp/c64displaykit-agent-build -c release
```

All 19 Node tests passed with zero failures/skips, including DOM-free public package import, option/fake-canvas rejection, configuration/data validation, and original/derived/public-wrapper source hashes. All 31 native XCTest cases passed in isolated Release with zero failures/skips, including the five actual GPU-execution cases. No Swift compiler warnings were emitted. The auxiliary zero-test Swift Testing line is not the XCTest result.

The Story 2 default-context page was rerun after sharing the verification inputs/comparison helpers and adding core disposal; all 729 internal original/port comparisons still passed. Its historical capture baseline remains separately reported with four out-of-limit default-context pairs. Those findings are neither concealed by the public tests nor relabeled as passing historical goldens.

A local npm pack dry-run contains README.md, package.json, LICENSE, NOTICE.md, src/contract.js, src/index.js, src/renderer.js, and the internal core only. Reference HTML, artwork, tests, and verification tools are excluded. An actual packed consumer and browser example remain Story 5 work; no package was published or installed.

Temporary evidence is /tmp/c64displaykit-canvas-story3-api-report.json, /tmp/c64displaykit-canvas-story3-core-regression.json, /tmp/c64displaykit-canvas-story3-node-tests.log, /tmp/c64displaykit-canvas-story3-native-tests.log, /tmp/c64displaykit-canvas-story3-package-files.json, and /tmp/c64displaykit-canvas-story3-rejected-report.log. Wrapper hashes are Browser/src/index.js = 4eed155c298ceb4c942c3a3c62c1e91d2661c9a9f6dc1bb2b55ac04f6277b1fb, Browser/src/renderer.js = 2043e720a3705952af15f1fb3a7044b9a34806f271c836dd6542248f71dbf2c6. The temporary verification browser tab and loopback server are closed after review.

## Remaining Gates

Story 4 must verify additional real browser engines and resolve or explicitly fail the existing original → historical capture compatibility gates without widening limits. Story 5 provides a visible public-API example, isolated packed-package consumer, and user checks for controls/2x/3x/revision/export interactions. There is no new user-facing example in Story 3 to manually exercise. Original-source publication terms and existing native manual acceptance remain separately recorded.

## Story 4 Allocation Follow-Up

This record preserves the Story 3 readback-oriented choice and evidence at that time. Subsequent real WebKit golden tests demonstrated that willReadFrequently=true changes interpolation relative to the original page's drawing output. Story 4 corrects the public wrapper/oracle to explicit false and reruns both engine/density matrices. [The current Story 4 record](CANVAS_STORY_4_VERIFICATION.md) distinguishes exact source/WebKit historical success from the remaining Chromium historical failures. No earlier success is reinterpreted as historical golden acceptance.
