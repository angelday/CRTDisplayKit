# Colodore Canvas Port Plan

Date: October 9, 2026. C64DisplayKit owns this work independently. Execute one story at a time, verify its acceptance gates, record the result, and propose a commit message for the user. The user owns commits and manual example testing. The native Swift library remains available throughout. The browser package starts private and is not published by these stories.

## Objective And Initial Scope

Extract Pepto's established VIC-II JavaScript/Canvas renderer behind a reusable browser interface. Preserve its signal generation, Canvas operations, byte quantization, presentation geometry, and scanline order. Canonical indexed input + settings + output → rendered Canvas/RGBA. WebGPU, WebGL, VICE, VIC-I, TED, arbitrary RGB import, UI frameworks, workers, and animation scheduling are outside this first port.

The first interface accepts an opaque, already-expanded 320x200 VIC-II display input with row-major color indices 0...15. A logical 160x200 multicolor source must be expanded by its caller before this boundary. The first outputs are signal-rgb (320x200), presentation-2x (600x399), and presentation-3x (900x598). Native arbitrary-size and square-pixel outputs are not promised by this initial browser contract. Broader geometry needs a separate change and evidence after the original fixed-size renderer is preserved.

Use ES modules and Canvas 2D with no page-library runtime dependencies. Browser settings follow native public defaults and the existing version-1 JSON configuration. Pepto's page/capture defaults are a named, explicit reference profile. Preserve the archived HTML as the original oracle input; never silently update it to the live website or assign it the project license. No website dependencies or artwork gallery are required by the library.

## Story 1: Source Baseline And Browser Contract

Pin a byte-identical local copy of the archived Colodore HTML, record its provenance/hash/dependencies, and document the VIC-II pipeline and extraction boundaries. Establish the browser package's indexed-input, settings, JSON configuration, and output contracts as executable ES-module code. Rendering remains unavailable at this stage.

Acceptance:

- The reference belongs to this checkout, matches its pinned hash, and retains its archive/author context.
- The source script parses independently of the site's libraries; tests inventory its external dependencies and ten Canvas buffers without executing a substitute renderer.
- Contract tests validate all sixteen indices, input ownership, malformed input, settings ranges/types, explicit reference defaults, version-1 configuration, and output geometry.
- Browser default configuration matches actual output from the native c64displaykit config command in both directions.
- The native CLI builds and all existing native tests still pass. Record that no browser pixels have been verified yet.

Story 1 is complete; [its verification record](CANVAS_STORY_1_VERIFICATION.md) records 14 contract/source tests, native configuration interoperability, and all 31 native regression cases. No Canvas rendering is claimed by that result.

## Story 2: Original Canvas Renderer And Independent Oracle

Create a test-only original-renderer harness from the pinned HTML. Provide its Canvas elements and explicit indexed input, bypass page startup, and keep original renderer functions/constants intact. Separately extract the VIC-II palette, signal, chroma, delay, gamma, and presentation code into an instance-owned internal Canvas module. Record original source spans and transformations; remove page UI/dependency access rather than replacing the model with the Swift renderer.

Acceptance:

- Both original and extracted implementations execute in a real browser with Canvas 2D. A DOM/Canvas mock or syntax check is not a renderer acceptance gate.
- Using the same browser, compare actual RGBA for signal-rgb, presentation-2x, and presentation-3x. Require exact bytes for synthetic all-color bands, alternating chroma, edges, and impulses under both public defaults and the source-reference profile.
- Cover both VIC-II revisions, Hanover bars, delay off/U-only/full-chroma, subsampling on/off, scanlines on/off, and brightness/contrast/saturation changes.
- Verify consecutive renders, including scanlines on → off, rather than comparing only newly initialized instances.
- Establish the unmodified original harness's relationship to existing PNG captures before attributing browser/capture differences to the port. Keep same-browser original parity as the primary gate.

Story 2 is complete for its original/port comparison gate; [its verification record](CANVAS_STORY_2_VERIFICATION.md) records exact real-Canvas parity and the original → historical-capture discrepancies still requiring Story 4 investigation. It does not claim historical PNG golden or cross-engine acceptance.

## Story 3: Reusable Public Renderer

Expose createColodoreRenderer({canvas?}), render(image, {settings?, output?}), readback(), and dispose() through the browser package entry point, backed by the verified internal module. render returns the output Canvas. readback returns an owned {width, height, rgba} snapshot. Default output is presentation-3x; partial render settings start from public defaults on every call rather than inheriting previous options. One instance owns its scratch canvases; it stores no page globals and performs no scheduling.

Acceptance:

- Render to an owned output canvas or a caller-supplied HTMLCanvasElement without requiring IDs, jQuery, sliders, images.js, network resources, or browser globals added by the library.
- Same-browser oracle comparisons still pass through the public API. Validate input/settings before changing the supplied canvas.
- Two instances with different inputs/settings remain independent. Repeated input/settings/size changes preserve output and reset alpha/compositing state.
- readback snapshots survive subsequent renders. dispose is idempotent, drops scratch resources, and rejects later rendering without removing the caller's canvas from its document.
- Importing the package does not access document or create a canvas until a renderer is requested. Node can still use the data contract without a DOM.

Story 3 implementation and automated API gates are complete; [its verification record](CANVAS_STORY_3_VERIFICATION.md) records owned/supplied output parity, lifecycle checks, and the deliberate readback-oriented public Canvas mode. Historical capture compatibility and additional engines remain Story 4 gates.

## Story 4: Package-Owned Browser Golden Verification

Add reproducible real-browser test execution and a fixture manifest tied to the existing package-owned canonical PNGs and Pepto captures. Exercise the public API against the original harness and the existing captures. Record browser engines/versions, exact comparison counts, observed maximum/mean differences, and separate signal/presentation results. Store generated reports and outputs outside tracked sources.

Acceptance:

- No sibling checkout, remote website, or live artwork gallery is required to run numerical tests.
- Original → port comparisons require exact bytes within each browser. Browser → historical PNG capture comparisons retain established numerical limits; a mismatch is investigated and reported rather than hidden by broadening tolerances.
- Actual Chromium and WebKit Canvas executions are checked where available. An unavailable engine is reported as an unfulfilled engine gate, never as a pass or a silent skip. Only tested engines are documented as verified.
- The native 31-test suite still passes; CPU/Metal behavior and fixture files remain unchanged.

Story 4 is accepted with the explicitly approved Chromium compatibility limitation; [the acceptance record](BROWSER_COMPATIBILITY_ACCEPTANCE.md) records the user's decision and its scope. WebKit reproduces all captures exactly; four Chromium pairs still fail the unchanged raw maximum limit. Strict numerical reporting remains intact, and exact same-browser original/port parity remains required. [The verification record](CANVAS_STORY_4_VERIFICATION.md) preserves the measured results.

## Story 5: Browser Example And Local Consumer Readiness

Add a small HTML example using the public API, with synthetic indexed artwork and controls for the public settings and outputs. Provide ES-module import instructions, version-1 configuration examples, output readback/export guidance, and package ownership/license notes. Validate a packed local package through a separate consumer fixture without publishing it.

Acceptance:

- The example uses the public module, with no internal/global renderer calls or third-party artwork requirement. It can be served locally with documented commands.
- An isolated consumer imports the package and renders without repository-relative runtime resources. Package contents contain only intentional library files/notices, excluding source-reference HTML, test artwork, and verification tools.
- Browser numerical tests and native tests remain green. The user checks the visible example's controls, 2x/3x switching, chip revision, and PNG export; those interactions remain explicit pending gates until confirmed.
- The renderer is documented as Canvas/CPU. Public source notices and unresolved original-code reuse terms remain accurate. No package publication, author contact, consumer migration, or remote operation occurs.

Story 5 implementation and automated visual-demo/packed-consumer checks are ready; [its verification record](CANVAS_STORY_5_VERIFICATION.md) tracks user interaction acceptance separately. The user first requested visuals while the Chromium historical gate was open and subsequently [explicitly accepted the measured variation](BROWSER_COMPATIBILITY_ACCEPTANCE.md). That acceptance does not confirm the separate manual example checks.

## Source Terms And Verification Discipline

The supplied archived source has no explicit source-code license grant. Local research and source extraction retain its attribution and separate provenance; the repository's GPL-2.0-or-later license applies to its own wrapper/test code and does not supply a third-party grant. Resolve original-code distribution terms before publication. This does not prevent the local stories, and no author message is authorized.

Automated browser pixel tests are part of renderer verification. They do not establish UI usability, browser-wide portability, performance targets, animation timing, or manual application acceptance. A story is complete only when its stated automated gates pass; its verification record must name any outstanding manual or engine gates.

## Records

- [Source audit](COLODORE_CANVAS_SOURCE_AUDIT.md)
- [Original-source manifest](COLODORE_SOURCE_MANIFEST.json)
- [Canvas Story 1 verification](CANVAS_STORY_1_VERIFICATION.md)
- [Canvas Story 2 verification](CANVAS_STORY_2_VERIFICATION.md)
- [Canvas Story 3 verification](CANVAS_STORY_3_VERIFICATION.md)
- [Canvas Story 4 verification](CANVAS_STORY_4_VERIFICATION.md)
- [Canvas Story 5 verification](CANVAS_STORY_5_VERIFICATION.md)
- [Browser compatibility acceptance](BROWSER_COMPATIBILITY_ACCEPTANCE.md)

## Original-Size Follow-Up

After the five initial stories and PNG-demo extension, the user requested removing automatic 320x200 fitting. The browser contract now accepts variable raster dimensions, resizes scratch resources, and derives 2x/3x geometry using the native aspect/cadence formula. The demo retains original PNG pixels before color mapping. This supersedes the initial fixed-size scope above; the earlier story records describe their original deliveries. [The follow-up record](ORIGINAL_SIZE_CANVAS_VERIFICATION.md) separates new geometry tests from unchanged 320x200 source parity and historical-reference acceptance.
