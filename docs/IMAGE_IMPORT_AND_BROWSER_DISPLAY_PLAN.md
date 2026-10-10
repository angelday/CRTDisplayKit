# Image Import And Browser Display Plan

Agreed October 9, 2026. Status: Stories 1–12 and their automated gates are complete, with the accepted Chromium historical limitation preserved. Native/browser manual acceptance remains user-owned. Execute one authorized story at a time, record its verification, and leave both the package and native consumer buildable. The user owns commits and manual native testing. This plan extends the existing [native extraction](EXTRACTION_PLAN.md) and [Canvas port](CANVAS_PORT_PLAN.md); it does not restart their completed work.

## Outcome

A consumer can supply a C64 PNG and display parameters and receive a rendered Canvas without assembling decoding, palette mapping, and renderer lifecycle itself. Advanced consumers can inspect and revise mappings before rendering. The native import engine is extracted and verified first; the browser implementation then follows its data contract and behavior. Laced preparation remains in the early native sequence before browser convenience/component work; layered composition/document extraction is deferred.

The browser library provides three layers backed by the same import and Colodore engines:

1. Core APIs: RGBA analysis, source metadata, palette proposals/edits, accepted canonical indices, encoding, and indexed rendering.
2. Convenience APIs: image → rendered Canvas, plus a reusable display controller for parameter changes.
3. Web component: declarative image display with source loading, parameter updates, errors, and resource lifecycle management.

The simple path accepts the proposed mapping for a valid noncanonical palette. Detailed review remains available through the core APIs. An image with more than sixteen visible colors fails; the library does not reduce colors or dither to make it fit. Canonical colors retain their actual C64 indices.

## Starting Point

The native package already owns C64RGBColor, C64SourceColorMapping, C64ImageImportAnalyzer, C64PaletteMappingProposal, CIEDE2000/Hungarian matching, mapping validation/application, and C64IndexedPNGEncoder. These are the starting implementation, not work to copy again.

Reusable work remains in a supplied native consumer: PNG metadata/canonical-palette recognition, original palette ordering, RGBA preparation, preview remapping, palette-edit rules, accepted-output orchestration, and phase preparation. Its reviewed import path already calls DisplayKit, but its loading fallback and some preview/export paths still use local color extraction/matching/remapping. That fallback is active and must be migrated before its helpers can be removed.

The browser package already exports createColodoreRenderer and the indexed/settings/configuration contract. It accepts variable raster dimensions. PNG import currently lives in the example, uses a one-to-one squared-RGB-distance assignment, and counts colors after alpha-on-black compositing. That is not native CIEDE2000 or native transparency parity. The current [strict PNG record](STRICT_PNG_PALETTE_VERIFICATION.md) and [geometry record](ORIGINAL_SIZE_CANVAS_VERIFICATION.md) describe the delivered baseline. The convenience APIs and web component described here do not exist yet.

## Ownership

| Concern | DisplayKit | Consuming application |
|---|---|---|
| RGBA dimensions, pixel layout, source snapshots, alpha semantics | Validate and expose reusable values | Obtain input from its chosen source |
| PNG facts | Format, bit depth, declared palette/order/transparency, canonical-palette facts | Format labels, filename, credits, and explanatory copy |
| Source colors | Scan, enforce sixteen visible colors, report exact/bounded counts | Present diagnostics and choose diagnostic scan budget |
| Mapping | CIEDE2000 proposal, source → canonical-index assignments, validation, swaps, used/unused indices | Decide whether to review, accept automatically, or request an edit |
| Output | Accepted indices plus transparency mask, canonical RGBA preview, indexed PNG bytes, rendered output | Show previews, choose save location, write/download files |
| Native conversion | Reusable image-bytes/CGImage/CIImage → RGBA adapters and preview conversions | File panels, sandbox access, and document integration |
| Related phase rasters | Alignment measurement, column reconstruction, shared-mapping application | Filename conventions, tabs, manual phase-order choice, playback |
| User interaction | Optional reusable palette component can follow separately | Review sheet, gestures, selection, scrolling, crossfades, keyboard commands, alerts |
| Scheduling | Explicit synchronous core operations and managed browser controller lifecycle | Native task scheduling, replacement/cancellation decisions, animation playback |
| Browser element | Manage its own Canvas, source requests, attribute/property updates, load/error events | Page layout, controls, review UI, and application actions |

The native consumer keeps its polished review UI. The library gains its underlying reusable model. Platform conversion code belongs in a separate implementation area from pixel analysis; a SwiftPM target split is not required merely to move files. Do not introduce a broad native platform rewrite during these stories.

## Contracts To Establish

Names below describe proposed types/functions and can be refined in their owning stories. Preserve existing public APIs while adding the complete import path.

- DecodedRGBAImage: positive dimensions, exact byte layout and row orientation, explicit color-space/alpha interpretation, and owned pixels. Never resample an import to 320x200 or automatically expand logical multicolor cells.
- ImageSourceMetadata: optional PNG facts, including declared palette entries in file order. Declared palette count and used visible-color count are different facts. A declaration is not proof that an image decodes or passes alpha validation.
- PreparedImageImport: original raster, ordered used colors, count/status, source metadata, transparency mask, canonical status, and mapping proposal. Canonical and needs-mapping results must both retain transparency and metadata.
- PaletteMappingState: source → canonical-index assignments with derived used/unused slots. Assignment to an occupied target swaps affected mappings; assignment to an unused target releases the previous slot. Gesture coordinates, hover, selection, and animation remain UI state.
- AcceptedImageImport: validated indexed image, binary transparency mask, and accepted mapping. Canonical preview, indexed export, and display input all derive from this result.
- Failures: structured dimensions/buffer/decode/alpha/color-count/mapping errors. Consumers supply their own wording. Preserve exact counts for near-limit images and distinguish a stopped diagnostic scan from an exact count.

The native analyzer's alpha rules are the import model: fully transparent pixels do not count, partial alpha is rejected, and transparency survives preview/indexed export. Colodore rendering remains opaque. Transparent locations use canonical black for CRT rendering by default after import validation; retain the mask in the accepted result and make any alternate background choice explicit. Do not introduce background colors into source-color counting or silently flatten alpha before analysis. The browser demo's current compositing behavior changes deliberately when it adopts this contract.

Preserve the supplied source-order behavior: used indexed-PNG colors follow declared palette order, with unmatched decoded colors retained; truecolor colors retain pixel encounter order. Existing palette-entry association tolerates small decoder drift using a squared-distance threshold of 48. This is a compatibility association rule, not a quantizer. Characterize it before extraction and do not broaden it to fit tests.

Record fully transparent input, canonical fast-path alpha validation, equal-cost assignment ties, decoder profile/orientation behavior, and phase-only colors in Story 1. Story 3 follows the existing analyzer by rejecting a prepared raster with no visible pixels; its new APIs do not reproduce the empty legacy shortcut. Where entry points disagree today, report the discrepancy and settle the intended behavior before routing consumers through a common API. Do not silently choose a new policy while calling the work extraction.

## Sequence

| Story | Deliverable | Dependency |
|---|---|---|
| 1 | Native import baseline and shared behavioral fixtures | Existing package/consumer |
| 2 | Native PNG metadata and source-order utilities | 1 |
| 3 | Native RGBA preparation and complete import result | 2 |
| 4 | Mapping-edit model and unified accepted outputs | 3 |
| 5 | Native review/loading/export integration and duplicate retirement | 4 |
| 6 | Native phase preparation and shared mapping | 5 |
| 7 | Browser core import/mapping parity | 6 |
| 8 | Browser PNG preparation/export and demo migration | 7 |
| 9 | One-shot image → Canvas convenience API | 8 |
| 10 | Reusable browser display controller | 9 |
| 11 | c64-display web component | 10 |
| 12 | Three-layer examples, packed consumers, and final readiness | 11 |

### Story 1: Capture Native Import Behavior

Inventory the supplied consumer's import, preview, mapping-edit, load, export, and phase paths. Record source revisions/hashes/notices before copying implementation. Add small project-owned synthetic fixtures and a versioned shared JSON format containing decoded RGBA/metadata, source order, expected mapping, indices, transparency, and expected failures. Capture expectations from the current native behavior rather than generating both actual and expected output from the new implementation.

Acceptance:

- Cover canonical indexed/truecolor input; 1/16/17 used colors; repeated pixels and unused declared palette slots; reordered PLTE; similar noncanonical colors; binary and partial transparency; fully transparent input; odd/border-inclusive dimensions; malformed metadata; and assignment ties.
- Preserve the consumer's bounded diagnostic-count behavior, including exact near-limit counts and an exceeded-budget result. The sixteen-color capacity is independent of the diagnostic scan budget.
- Characterize original source order, decoder drift, click/drag swaps into occupied/unused slots, and acceptance/export outputs. Include raw RGBA cases to distinguish algorithm behavior from decoder behavior.
- Characterize normal and legacy loading paths and phase alignment/shared-mapping cases. Record differences explicitly, including partial-alpha canonical shortcuts and phase-only colors.
- Existing package tests pass, the consumer compiles in isolated storage, and production behavior is unchanged. No manual runtime acceptance is claimed.

Record: IMAGE_IMPORT_STORY_1_VERIFICATION.md, baseline source inventory, and shared fixture manifest with dimensions/hashes/provenance. The independently owned package records supplied materials without naming particular consuming applications.

Story 1 is complete for baseline/automated acceptance; [its verification record](IMAGE_IMPORT_STORY_1_VERIFICATION.md) documents the 56 cases, native/browser-data checks, unchanged consumer build, and policy differences to resolve in later stories. Story 1 did not change production import behavior.

### Story 2: PNG Facts And Source Ordering

Move bounded PNG metadata parsing, indexed-palette recognition, and source-palette ordering into native package utilities. Expose facts rather than UI strings. Reuse one metadata parser for canonical-palette facts and PLTE ordering; it is not a new PNG pixel decoder.

Acceptance:

- Metadata preserves bit depth, color type, declared palette order/count, and relevant tRNS facts, including the indexed encoder's reserved transparent entry 16.
- Used colors and unused declared palette entries remain distinct; unused entries do not push an image over the color limit.
- Malformed/truncated chunks fail predictably without overrun. Palette recognition does not bypass decoded-pixel/alpha validation.
- PLTE association and truecolor encounter order match Story 1, including drift/tie cases and unmatched-color fallback.
- Package tests/build pass independently. The native consumer still builds; its processing is not switched yet.

Record: IMAGE_IMPORT_STORY_2_VERIFICATION.md and updated source provenance.

Story 2 is complete; [its verification record](IMAGE_IMPORT_STORY_2_VERIFICATION.md) documents public native metadata/order APIs, exact frozen-case parity, structural parser checks, and the unchanged consumer build. Consumer import routing is not switched yet.

### Story 3: Native Prepared Import

Add the reusable decoded/prepared import values and preparation entry point. Compose the existing analyzer and new metadata/order utilities. Move native decoding/conversion adapters into the package while preserving current decoding behavior. Keep filenames, review identity, and display strings with consumers.

Acceptance:

- RGBA inputs and image-data inputs yield prepared results with owned pixels, explicit geometry, ordered colors, metadata, and transparency. Values crossing tasks use checked Sendable conformance where applicable.
- Apply color/alpha rules before proposing mappings; retain metadata/masks in canonical results as well as needs-mapping results.
- Decode once per preparation and keep original dimensions. Preserve color-space/orientation behavior established in Story 1; do not combine decoder improvements with this extraction.
- Unreadable/malformed/over-limit/partial-alpha inputs have structured errors and no partial accepted result. Resolve characterized empty-image behavior explicitly.
- Independent package consumers exercise preparation without an app bundle or sibling runtime resources. Native regression tests and the consumer build pass.

Record: IMAGE_IMPORT_STORY_3_VERIFICATION.md, API ownership/error documentation, and adapter provenance.

Story 3 is complete; [its verification record](IMAGE_IMPORT_STORY_3_VERIFICATION.md) documents prepared values, native compatibility conversion, exact frozen-raster/proposal parity, input/error policy, task transfer, and an independent public consumer. Fully transparent prepared input is explicitly rejected under the existing analyzer rule; existing consumer entry points remain unchanged until integration.

### Story 4: Mapping Edits And Accepted Outputs

Introduce the mapping state and complete accepted result. Derive canonical preview RGBA, used indices, and indexed PNG output from its validated assignments and mask. Reuse the existing encoder and matcher. Keep full sixteen-slot rows as derived data rather than making RGB permutations the only authoritative mapping.

Acceptance:

- Assignments to occupied/unused targets, source swaps, and repeated edits preserve one-to-one mappings; invalid/missing/duplicate/out-of-range assignments fail atomically.
- Source colors retain stable identity/order. Unused-slot information agrees with assignments; canonical input preserves exact canonical indices.
- Preview pixels, accepted indices, and decoded indexed exports agree for proposed and manually revised mappings. Include similar colors that nearest matching would merge.
- Both canonical and remapped results preserve binary transparency, with reserved export index 16 only in the PNG container; renderer indices remain 0...15.
- No color reduction, dithering, or nearest-color fallback is used to hide a missing accepted assignment. Source pixels stay unchanged.
- Package tests and independent consumer checks pass; the native app still compiles before integration.

Record: IMAGE_IMPORT_STORY_4_VERIFICATION.md and accepted-result/edit-operation documentation.

Story 4 is complete; [its verification record](IMAGE_IMPORT_STORY_4_VERIFICATION.md) documents source-to-index editing, preserved full-row swaps, accepted preview/export/display data, exact frozen-case parity, and independent consumption. Story 5 is complete; [its verification record](IMAGE_IMPORT_STORY_5_VERIFICATION.md) covers accepted-result routing, migrated duplicate retirement, native build/tests, and the remaining document helpers. Story 6 is complete; [its verification record](IMAGE_IMPORT_STORY_6_VERIFICATION.md) covers direct reconstruction parity and the explicit collision-free phase-only policy. Story 7 is complete; [its verification record](IMAGE_IMPORT_STORY_7_VERIFICATION.md) covers the browser core and 365 exact cross-runtime observations. Story 8 is complete; [its verification record](IMAGE_IMPORT_STORY_8_VERIFICATION.md) covers public PNG adapters, decoder evidence, and demo migration. Story 9 is complete; [its verification record](IMAGE_IMPORT_STORY_9_VERIFICATION.md) covers one-shot image → Canvas parity, reviewed input, cancellation, ownership, and packed-consumer checks. Story 10 is complete; [its verification record](IMAGE_IMPORT_STORY_10_VERIFICATION.md) covers live controller updates, latest-source replacement, owned exports, exact frames, and managed laced lifecycle. Story 11 is complete; [its verification record](IMAGE_IMPORT_STORY_11_VERIFICATION.md) covers the component attributes/properties, readiness/events, URL/PNG sources, exact pixels, laced lifecycle, and document adoption. Story 12 is complete; [its verification record](IMAGE_IMPORT_STORY_12_VERIFICATION.md) provides independent three-layer examples, managed lab integration, installed-consumer convergence, and final gate statuses.

### Story 5: Native Consumer Integration

Connect the existing review sheet to prepared imports and mapping state. Pass a complete accepted result into loading, Pixels preview, Display input, and indexed export. Migrate the active legacy load path to the same engine. Preserve the review UI, trusted-source auto-accept decisions, and document workflow.

Acceptance:

- Existing source-order display, original/remapped comparison, click/drag edits, transparency checkerboard, acceptance, and save workflow are preserved by data/adapter checks.
- Reviewed mappings reach Pixels, Display, and indexed Save consistently; loading does not infer a different mapping after acceptance. Direct canonical and noncanonical loading routes enforce the agreed validation rules.
- Remove duplicate matching/color-extraction/index-generation only after all callers migrate. Retain unrelated inspection/presentation logic; canonical palette names/values come from one package authority, with consumer-specific label formatting retained.
- Review/export uses accepted indices/masks rather than re-decoding and reconstructing a mapping. Existing asynchronous preparation stays away from the main thread and consumer scheduling remains intact.
- Native package tests pass, renderer golden/Metal cases actually execute, and the consuming app's isolated Release build succeeds. Do not launch the app.
- User checks single-image import, replacement drop, source/remapped comparison, occupied/unused swaps, partial/over-limit rejection, transparent indexed round-trip, Pixels/Display agreement, and both reviewed/current-document export. Manual status remains explicit.

Record: IMAGE_IMPORT_STORY_5_VERIFICATION.md. Consumer-specific file inventory, commands, docs, and runtime checks belong in that consumer's checkout.

### Story 6: Native Related-Phase Preparation

Extract column-alignment measurement, intent reconstruction, and shared accepted-mapping application as data operations. Keep filename ordering, tabs, phase-order choice, document assembly, and playback with consumers. Feed reconstructed RGBA directly into preparation instead of encoding a temporary PNG and decoding it again where parity permits.

Acceptance:

- Equal-size and mismatched inputs, clear/ambiguous alignment, swapped input order, odd widths, and alpha behavior match the characterized contract.
- Intent and phase previews/exports inherit the reviewed mapping; phase-only colors follow an explicitly documented policy settled from Story 1 rather than independent accidental rematching.
- Replacement of the intermediate PNG round-trip has numerical evidence that indices, preview pixels, and mask behavior are preserved; report decoder-related differences instead of relaxing thresholds.
- Phase operations require no view/window/document types. Native regressions and the consumer build pass.
- User checks phase tabs, shared palette edits, swap order, per-tab Save, Accept, and existing Pixels/Display playback. Manual checks remain separate from pixel tests.

Record: [IMAGE_IMPORT_STORY_6_VERIFICATION.md](IMAGE_IMPORT_STORY_6_VERIFICATION.md) and [RELATED_PHASE_POLICY.md](RELATED_PHASE_POLICY.md).

### Story 7: Browser Core Import Parity

Implement the native import contract, including the related-phase data preparation from Story 6, in browser ES modules: decoded RGBA validation, ordered source colors, bounded scanning, canonical detection, CIEDE2000/Hungarian proposals, mapping state, accepted indices/masks, and canonical preview generation. Share versioned fixture data with Swift rather than attempting to run Swift in the browser. Expose core operations independently of DOM/Canvas.

Acceptance:

- Identical decoded RGBA/metadata produces exact source order, assignments, canonical indices, transparency masks, edit results, and equivalent structured errors in Swift and JavaScript. Define deterministic assignment ties so numeric differences cannot silently change indices.
- Native partial-alpha/visible-color semantics apply before any CRT background treatment. Keep canonical transparency; reject more than sixteen visible colors without reduction.
- Raw data imports work in Node with no document, network, Canvas allocation, or custom-element registration. No runtime dependencies are introduced merely for matching.
- Preserve existing low-level indexed rendering/default settings/output geometry and original-source parity. Use appropriate native/browser checks for changed shared behavior.

Record: [IMAGE_IMPORT_STORY_7_VERIFICATION.md](IMAGE_IMPORT_STORY_7_VERIFICATION.md), versioned browser/native parity fixtures, and [browser source provenance](IMAGE_IMPORT_BROWSER_SOURCE_MANIFEST.json). Phase-data parity can use the same fixture format without giving the simple display API playback behavior.

### Story 8: Browser PNG Preparation And Export

Provide browser adapters for File/Blob/PNG bytes → prepared import and accepted/rendered output → PNG Blob. Preserve raw decoded alpha and read original PNG metadata before applying import policy. Move the example's reusable import/export processing into the library; its file chooser, drag/drop, controls, downloads, and request supersession remain example-owned.

Acceptance:

- Real PNG decoding follows the shared model at original dimensions, with PLTE order and used-count facts preserved. Report engine decoder differences separately from exact raw-RGBA parity.
- Canonical/valid noncanonical/binary-alpha PNGs pass; partial-alpha/over-limit/corrupt/oversized input fails without changing the example's previous image/settings. No automatic scaling or padding is added.
- Generate indexed PNG with canonical indices and mask, and ordinary PNG for opaque rendered frames. Decode exports and verify dimensions/pixels/alpha semantics in actual browsers.
- Revoke temporary URLs on success, failure, and cancellation. Validate allocation bounds before expensive work where metadata permits.
- Chromium/WebKit upload/drop/export tests pass and the demo imports only public package APIs. Remove its copied mapper/encoder plumbing after migration.

Record: IMAGE_IMPORT_STORY_8_VERIFICATION.md and revised example/source manifest. Preserve earlier verification records as historical evidence with links to superseding import policy.

### Story 9: One-Shot Image To Canvas

Add an asynchronous renderColodore(input, options) convenience function that prepares a PNG, accepts its valid proposed mapping by default, renders with the existing core, and returns an owned or supplied HTMLCanvasElement. Reuse the same preparation APIs; allow explicit accepted input/mapping for callers who performed review. File/Blob/PNG bytes and decoded RGBA are the initial supported inputs. URL fetching belongs to the browser source adapter used later by src, not to the core matcher.

Implemented example:

```js
const canvas = await renderColodore(pngBlob, {
  output: "presentation-3x",
  settings: {brightness: 50, contrast: 100, saturation: 50, scanLines: true},
});
document.querySelector("#artwork").replaceChildren(canvas);
```

Acceptance:

- One image plus settings/output is sufficient; no caller-written decoding, mapping, scratch management, or renderer orchestration is needed.
- Results exactly match explicit prepare → accept → indexed render in each engine, across canonical/noncanonical inputs, variable dimensions, both revisions, and representative effects.
- Failure is a structured rejected promise and preserves a supplied canvas. An AbortSignal cancels preparation without a late output commit.
- One-shot work releases internal renderer/decoder resources while retaining the returned canvas and its visible pixels. Document that the output is the rendered image surface, not a transparent CSS overlay.
- Public settings/defaults/configuration and low-level APIs remain compatible. Automatic proposal acceptance is documented; advanced review remains available through core APIs.

Record: IMAGE_IMPORT_STORY_9_VERIFICATION.md and convenience ownership/error/cancellation documentation.

### Story 10: Reusable Display Controller

Add a managed controller using the same engine for live controls: prepare/set image, update settings/output, readback/export, and dispose. Decode a source once; keep its accepted index plane for parameter changes. Specify stateful partial-update semantics separately from the existing low-level render call, whose omitted settings still start from defaults.

The controller also accepts the related-phase preparation produced by the browser core and owns intent/phase mode selection, phase alternation, playback state, and timing/resource cleanup. The component delegates to this loop, so embedding pages do not implement scheduling.

Acceptance:

- Setting updates patch the current controller settings and reuse prepared indices; an explicit reset restores defaults. Image replacement retains current valid display parameters unless documented otherwise.
- Latest source request wins. Source replacement, invalid settings, cancellation, and failed preparation preserve the previous valid display and cannot publish stale completion.
- Independent controllers do not share state. Readbacks/export snapshots remain owned. Dispose aborts pending work, releases scratch/URL resources, is idempotent, and leaves caller-owned canvas pixels/DOM in place.
- Repeated update/source/output sequences match explicit core rendering; setting changes do not refetch/redecode the same source. Still images rerender on source/settings changes only. Related-phase sources use the controller-owned presentation loop; pause, mode changes, replacement, and disposal have defined scheduling/resource behavior.

Record: IMAGE_IMPORT_STORY_10_VERIFICATION.md and complete controller state/lifecycle documentation.

### Story 11: Declarative Web Component

Add the optional @c64displaykit/canvas/component entry that registers c64-display and wraps the managed controller. The element owns its canvas, source loading, and connection lifecycle. As agreed October 10, it also owns laced presentation: accept a prepared related-phase source, show the reconstructed intent in Pixels mode, alternate the accepted phases in Display mode, and manage start/pause/resume/disconnect scheduling. Page code supplies the source/settings and optional playback controls; it does not assemble its own frame loop. Browser core related-phase data preparation follows the Story 6 contract, the managed controller owns scheduling, and the component delegates to it. Native consumers continue to own their presentation clocks. It exposes src plus image/settings properties, documented display attributes, loading/ready/error/render events, and a ready mechanism for consumers to await output. Keep page controls and palette-review UI outside the element.

Implemented example:

```html
<c64-display
  src="/artwork.png"
  output="presentation-3x"
  brightness="50"
  contrast="100"
  saturation="50"
  scanlines="true"
  alt="C64 artwork rendered through Colodore"
></c64-display>
<script type="module">
  import "@c64displaykit/canvas/component";
</script>
```

Acceptance:

- Publish one attribute/property table covering numeric controls, output, chip revision, and scanline/Hanover/subsampling/delay settings. Missing attributes use library defaults; boolean settings accept documented true/false values and bare attributes as true. Invalid values report errors while preserving valid output. Existing HTML class/style/id attributes remain ordinary element attributes.
- src loads through the browser adapter with normal fetch/CORS behavior; a File/Blob or accepted import can be supplied by property without uploading it. Changing src/image supersedes old requests. Settings changed during loading apply to the eventual latest source.
- Parameter changes reuse prepared indices. Multiple elements remain independent. Connection, removal, reinsertion, document changes, and disconnect during loading do not leak resources or allow stale renders. Reconnection creates a valid controller as needed.
- Events and readiness expose success/failure without requiring internal DOM access. Accessible image labeling, a visible loading/error presentation or documented fallback slot, responsive sizing, and theme/style hooks work without changing intrinsic rendered pixels.
- Laced component/controller checks cover intent versus phase output, shared mapping, settings updates, replacement while loading/playing, pause/resume, disconnection cleanup, and documented timing. Browser scheduling is presentation timing, not a guarantee of physical PAL refresh. Layered document support remains deferred.
- Component import is the explicit registration step. Core/default imports still work without DOM and perform no registration. Repeated component loading has a defined registration policy.
- Real Chromium/WebKit element tests cover attributes/properties, source replacement, HTTP/decode/mapping errors, multiple elements, remove/reinsert, and exact Canvas parity with the convenience/core paths. Controls/review usability remain user checks.

Record: IMAGE_IMPORT_STORY_11_VERIFICATION.md and public component registration/events/attribute/style documentation.

### Story 12: Three-Layer Consumer Readiness

Provide small independent examples for core mapping review, image → Canvas, and c64-display. Update the existing lab to remain a public-API consumer. Package/install a local archive into isolated consumers that import the actual core/convenience/component entries. Document source notices and current verification; do not publish.

Acceptance:

- A static page can display a PNG through the element with one module import. A JavaScript consumer can render an image with one convenience call. An advanced consumer can edit a proposal and render/export accepted indices through core APIs.
- All three paths converge on equivalent import decisions and rendered pixels. Packed consumers use only intentional package files without a checkout, app bundle, test fixtures, or live reference website.
- Check the expanded exports/file inventory and licenses/notices; no duplicated demo mapper or hidden native dependency remains in the browser runtime package.
- Relevant native tests/build and the complete browser import/render/component/package checks pass. Reconfirm original-source pixel parity and separately report historical reference results; retain the accepted Chromium limitation and unchanged thresholds.
- User checks native review/export and visible browser examples, including custom parameters, errors, source replacement, and exported files. Record pending manual checks honestly.

Record: IMAGE_IMPORT_STORY_12_VERIFICATION.md, updated README/USAGE/example guides, and a final gate table with all automated/manual statuses.

## Verification And Handoffs

Native checks use isolated storage:

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift test --scratch-path /tmp/c64displaykit-agent-build
```

Consumer compilation follows its own working agreement and uses a separate derived data directory. Detailed consumer build commands stay in its checkout. Fix failures introduced/exposed by a story before handing it over; do not launch native apps or substitute compilation for interaction evidence.

Browser data tests and the current pinned real-browser runners form the existing baseline:

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-image-import-render-check --source-only
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-geometry.mjs /tmp/c64displaykit-image-import-geometry
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-image-import-example
```

Extend the pinned harness with meaningful import/controller/component checks in the owning stories. Node or mock Canvas tests alone do not establish browser rendering. The source-only command explicitly checks original/port parity while retaining historical measurements; it does not mean all historical PNG gates passed. [The existing acceptance](BROWSER_COMPATIBILITY_ACCEPTANCE.md) covers only the recorded Chromium variation, not new/larger differences or source failures.

At each story start, give a concise checkpoint of what is already delivered, what this pass adds, and what remains for native integration/laced/browser work. At handoff, report verified outcomes, pending user runtime checks, and the next story.

Each verification record contains the date/source revision, changed ownership/APIs, exact checks and results, fixture hashes/provenance, remaining manual or engine gates, and a single-line Conventional Commit suggestion based on the full uncommitted diff. Never stage/commit/push/publish without explicit authorization. Do not start a persistent demo server or open a native application without a user request; automated loopback servers close after tests. Keep reference HTML/PNG bytes and notices unchanged.

## Optional Follow-Up And Exclusions

A reusable native SwiftUI palette panel can follow as an optional product after its model is extracted. It can preserve animated swatches, click/drag assignment, and accessibility while accepting the library mapping model; the application still owns its review sheet, file workflow, and document actions. This is not a prerequisite for the twelve stories or the three browser layers.

WebGPU, WebGL, VICE, other chips, general photo quantization, partial-alpha rendering, arbitrary format support beyond the established native decoder and browser PNG scope, general animation beyond the delivered laced presentation, layered composition/document extraction, gallery/network scraping, publication, and a broad editor extraction are outside these stories. Resolve original Colodore source redistribution terms before any public release, as already recorded in [provenance](PROVENANCE.md); this plan authorizes no author contact or publication.
