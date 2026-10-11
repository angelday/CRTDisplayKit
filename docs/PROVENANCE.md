# License And Provenance Record

Recorded October 9, 2026; updated for Story 4. This is a source inventory, not a claim that third-party redistribution permissions have been established.

## Repository License

The user selected GNU GPL version 2 or, at the recipient's option, any later version (`GPL-2.0-or-later`) for C64DisplayKit's own code, anticipating a possible future VICE backend. LICENSE contains the official version 2 text downloaded from https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt. The version-2-or-later grant is explicit in README and SPDX source headers.

Copyright for the foundation is recorded as Copyright (C) 2026 Jozsef Schaffer. Existing source copyright and license notices must be retained when copied; third-party files remain subject to their own terms.

Incoming native implementation materials must retain their original notices. The supplied implementation snapshot is revision `bfa4860bea1d739fed7fdf4ef5b7732c56b331ea`; its accompanying documentation identifies MIT, but no LICENSE, COPYING, or NOTICE file was supplied. Record file-level authorship and terms when incorporating that material. Do not silently relabel third-party material as GPL.

## Native Sources Added In Story 2

The [native source manifest](NATIVE_SOURCE_MANIFEST.json) records the eight incorporated files, their source revision and SHA-256 hashes, their package destinations, original notice inventory, and packaging changes. These files contain the supplied native implementation by Jozsef Schaffer; no file-level license or copyright notice was present in them. The repository GPL-2.0-or-later grant is recorded in the added source headers, with the original source revision retained for provenance. The Swift implementations follow Pepto's Colodore model. The later browser source baseline and internal JavaScript extraction are recorded separately below.

The original implementation bodies, including the shader source, retain their rendering and mapping behavior. The Metal renderer replaces framework bundle lookup with package-owned resources and adds shader-source compilation at initialization. A compiler-warning follow-up adds checked Sendable conformance to immutable import values and constrains the Metal constant-upload helper to BitwiseCopyable values; these changes are recorded in the native source manifest. The synthetic verification consumer is new project-owned code and generates its input without artwork assets.

## Tests And Fixtures Added In Story 3

The [fixture manifest](FIXTURE_MANIFEST.json) records the supplied test source revision/hash and all twelve incorporated PNGs, including their byte sizes, dimensions, hashes, roles, source paths, and current credit/permission records. The [fixture notes](FIXTURES.md) document Pepto's capture settings and distinguish artwork, captured output, synthetic material, and import samples.

The test source contains no original file-level notice to remove and receives the project SPDX/copyright header. Its 23 cases and numerical limits are retained, with package resource lookup, independent names, and failures instead of Metal skips. All image files remain byte-identical; their attribution and terms are separate from the test code's GPL grant. Strikeforce is credited to Prowler and Deus Ex Machina Intro to DeeKay, as checked in Pepto's published metadata. The three import samples' individual artists and original URLs remain unresolved. No fixture publication occurred.

## Tools And Native Example Added In Story 4

The [tools source manifest](TOOLS_SOURCE_MANIFEST.json) records source revision/hashes and packaging changes for the CLI, configuration extracted from it, native lab sources/entitlements, and capture helpers. No original file-level source notice was removed. Project-owned source receives GPL-2.0-or-later headers; the supplied sandbox entitlements remain unchanged.

The example has its own copies of the nine golden PNGs, each matched by hash to the existing fixture manifest. These are optional example resources, not library or CLI runtime resources. Their artwork credits and unresolved terms remain as recorded in the fixture notes. No new image collection, website renderer, or external app source was incorporated.

## Material Inventory

The paths below identify supplied implementation and reference materials planned for the native stories. The native library sources are incorporated in Story 2 with destinations recorded in the manifest. Tests and their twelve required PNG fixtures are incorporated in Story 3. The CLI, shared configuration, lab, and capture helpers are incorporated in Story 4. Canvas Story 2 now incorporates an internal VIC-II extraction with separately recorded original terms; Canvas Story 3 exposes the public lifecycle API; browser golden and example work remain in progress.

| Material | Origin and current role | Treatment when incorporated |
|---|---|---|
| C64DisplayKit/C64DisplayCore/C64DisplayCore.swift | Established indexed image/settings/output contract | Preserve public API and record existing authors/notices in Story 2 |
| C64DisplayKit/C64DisplayRenderer.swift, ColodoreIndexedImage.swift, ColodorePaletteReference.swift | Existing Swift CPU renderer and Colodore-derived model | Record implementation provenance; preserve math, byte boundaries, and notices |
| C64DisplayKit/C64DisplayMetal/ | Existing Metal renderer and shaders | Preserve source notices and package shader resources in Story 2 |
| C64DisplayKit/C64ImportMapping.swift, C64IndexedPNGEncoder.swift | Existing import/mapping and PNG code | Record origin and preserve existing notices in Story 2 |
| Sources/c64displaykit/ | Existing macOS CLI | Record origin and move as a package consumer in Story 4 |
| ColodoreLabTests/ | Existing renderer/import/PNG tests | Record origin and migrate resource handling in Story 3 |
| ColodoreLab/ | Existing native renderer lab | Move as an example in Story 4; retain UI/source notices |
| ColodoreLab/Resources/*strikeforce* | Artwork by Prowler and Pepto-captured stage/presentation references | Record artwork credit, capture origin, and applicable redistribution terms separately from code licensing |
| ColodoreLab/Resources/*deus-ex-machina* | Existing canonical artwork inputs and Pepto captures | Identify artwork author/terms and capture provenance before publication |
| ColodoreLab/Resources/*chroma-stress* | Existing synthetic input and Pepto-rendered captures | Record generator/capture source and exact fixture settings |
| C64DisplayKit/ReferenceFixtures/ImportPNGs/ | Existing imported PNG samples | Record each sample's source, artwork author, and applicable terms |
| C64DisplayKit/ReferenceFixtures/colodore.html | Archived https://www.colodore.com/ page, captured July 24, 2026; authored by Pepto | Preserve exactly if retained as reference; no explicit license was found in the archived file. Establish applicable reuse terms before distributing extracted JavaScript |
| Scripts/pepto-colodore-capture-selected.js, Scripts/colodore-inject-chroma-stress.js | Existing reference capture helpers | Record origin and preserve notices when moving renderer tooling |

The Canvas work now pins a byte-identical copy of the supplied archived Colodore HTML in ReferenceFixtures/Colodore/colodore.html. Its SHA-256, byte count, author context, dependency inventory, and unchanged archive header are recorded in [the source manifest](COLODORE_SOURCE_MANIFEST.json). It is local source-audit/oracle material, excluded from native runtime resources and browser package files. Canvas Story 1 added project-owned contract and verification code under GPL-2.0-or-later. Canvas Story 2 adds Browser/src/internal/colodore-canvas-core.js, adapted from Pepto's VIC-II palette, signal/chroma/delay/gamma, presentation, and scanline functions. The source manifest records exact source spans, their hashes, the derived-file hash, removed page dependencies, and transformations. [Browser/NOTICE.md](../Browser/NOTICE.md) and the source header separate project-owned scaffolding from original-source terms; package metadata points to the notice instead of asserting GPL for all contents. Canvas Story 3 adds the project-owned Browser/src/index.js and renderer.js entry/lifecycle wrapper with GPL-2.0-or-later headers; their hashes and output/readback ownership are recorded in the source manifest. The wrapper delegates rendering to the original-derived core and delegates Canvas allocation to the recorded wrapper policy without changing palette/signal math. Canvas Story 4 corrects that policy to drawing-oriented allocation, adds a pinned test-only browser runner, and ties browser comparisons to unchanged native fixture hashes/credits. Playwright 1.62.1 and its dependencies are verification tools with their own notices, excluded from browser runtime/package contents. The archived third-party HTML is not assigned the project license; original-code redistribution terms remain unresolved. No VICE source is included either.

## Consumer Licensing

Consumers are responsible for their dependency/distribution notices when using this GPL-2.0-or-later library. Preserve the notices of independently licensed source files and document linked distributions deliberately. The GNU project's linking guidance is at https://www.gnu.org/licenses/gpl-faq.en.html#IfLibraryIsGPL.

## Publication Readiness

Before a release, complete the material inventory with the exact copied paths, source revisions, copyright/license notices, fixture credits, and any required permissions. Keep test-only artwork out of library runtime resources. Do not contact authors or publish packages without an explicit user request.

## Browser Example And Independent Consumer

Canvas Story 5 adds project-owned Examples/Browser code and its deterministic Night drive/Spectrum/Chroma/Edges indexed-image generators, all with GPL-2.0-or-later headers. The artwork is generated by those new scripts; no additional external images or gallery assets were incorporated. The example imports only the public browser module. The temporary packed consumer installs an actual local archive offline and requires only the intentional package source/notice/license files at runtime. Example/test artwork, the pinned original HTML, and verification/browser binaries are excluded from that archive. Original renderer source terms remain as recorded above; no package publication or author contact occurs.

The later PNG demo extension adds project-owned file decoding and C64 palette mapping in Examples/Browser/png-import.js. Test uploads are generated from project-owned patterns and temporary browser canvases; no additional external artwork is committed. User-selected files remain in the local browser and are not transmitted or bundled. The helper is demo-owned and excluded from the renderer archive.

The original-size follow-up parameterizes browser scratch/output geometry from the indexed raster. The pinned HTML and all fixture PNG bytes stay unchanged. Verification optionally supplies alternate page geometry globals to the unchanged original function bodies for even-width experiments; odd-width/one-column behavior is a project extension, recorded in the source manifest and its own verification record. The demo performs no source fitting or padding.

The strict PNG palette follow-up rejects a seventeenth decoded color before assigning indices. Its project-owned JavaScript Hungarian assignment is adapted from Sources/C64DisplayKit/C64ImportMapping.swift and uses squared RGB distance, with one distinct C64 index per source color. This is not native CIEDE2000/review parity. The browser renderer/core and archived reference material are unchanged. [Its verification record](STRICT_PNG_PALETTE_VERIFICATION.md) covers the color boundary and failed-upload preservation.

## Image Import Baseline

Image import Story 1 captures project-owned supplied native processing at revision 32a8f1050920b4f3be29fbc08536dfe5c57c20ad into a verification-only package. [The source manifest](IMAGE_IMPORT_BASELINE_SOURCE_MANIFEST.json) records complete-source/span hashes, original notice inventory, captured destinations, visibility-only observation adaptations, new scaffolding hashes, and the current production analyzer/fixture hashes. Production targets do not incorporate these helper snapshots. The original helper headings/comments are retained; the view source's authorship is recorded separately because only its relevant type/helper spans are captured. New capture/test code uses the repository's GPL-2.0-or-later grant and Copyright (C) 2026 Jozsef Schaffer.

The 56 baseline cases and seventeen PNG files are newly generated synthetic data with no third-party artwork. Their versioned input/schema/expected files and PNG hashes live in the test-resource manifest. Frozen observations distinguish current native algorithm behavior, native decoder evidence, legacy helper sequences, and UI-independent commit models. [The format](IMAGE_IMPORT_BASELINE_FORMAT.md) and [verification record](IMAGE_IMPORT_STORY_1_VERIFICATION.md) document their use and limits; no runtime/publication material or existing Colodore fixture bytes changed.

## Native PNG Metadata And Source Ordering

Image import Story 2 adapts the supplied metadata/recognition/order behavior into public Foundation-only native utilities. [The metadata source manifest](IMAGE_IMPORT_METADATA_SOURCE_MANIFEST.json) records the original source revision/hashes, preserved baseline inventory, derived/test hashes, and transformations. The project-owned adapters use GPL-2.0-or-later headers and Copyright (C) 2026 Jozsef Schaffer. Two metadata walkers become one bounded reader with typed declaration facts and stronger malformed-input checks; source-color association retains threshold 48, encounter-order ties, and unmatched fallback. No UI wording, pixel decoder, third-party source, or new artwork is incorporated. Consumer routing and all frozen baseline/reference data remain unchanged; [the verification record](IMAGE_IMPORT_STORY_2_VERIFICATION.md) records exact valid-case parity and parser limits.

## Native Prepared Import

Image import Story 3 adds owned decoded/prepared values and compatibility native conversion. [The preparation source manifest](IMAGE_IMPORT_PREPARATION_SOURCE_MANIFEST.json) pins supplied source revision/hashes, adaptation roles, new source/test/probe hashes, and unchanged baseline data. The native adapter preserves NSImage → TIFF → Core Image → DeviceRGB conversion and adapts native preview construction; immutable result/validation scaffolding is new project-owned GPL-2.0-or-later code by Jozsef Schaffer. Existing palette ordering/matching APIs are reused. No app UI/filename/workflow code, third-party implementation, or new artwork is incorporated. The independent consumer generates synthetic input; [Story 3 verification](IMAGE_IMPORT_STORY_3_VERIFICATION.md) records exact valid baseline parity and the deliberate prepared-API no-visible-pixels policy.

## Native Mapping Edits And Accepted Outputs

Image import Story 4 adds project-owned editable source-to-index state and accepted output wrappers under GPL-2.0-or-later. [The mapping source manifest](IMAGE_IMPORT_MAPPING_SOURCE_MANIFEST.json) records the supplied edit-commit origins, new source/test/probe hashes, one-line private-to-internal validator adaptation, and unchanged baseline hash. Existing notices and the validator body/matching/encoder behavior are retained. The full palette row is derived while preserving unused-slot swap order; preview/export/display use one accepted index plane and mask. The independent consumer uses synthetic data only. [Story 4 verification](IMAGE_IMPORT_STORY_4_VERIFICATION.md) separates exact pixel/sample parity from still-pending native UI integration and user interaction checks.

## Native Consumer Integration

Image import Story 5 adds canonicalColorNames beside the existing native canonical palette, with package-owned GPL-2.0-or-later code and existing source notices retained. [The integration source manifest](IMAGE_IMPORT_INTEGRATION_SOURCE_MANIFEST.json) records the supplied name-list origin, before/after package hashes, unchanged frozen-data hash, and the adaptation. Matching, decoding, accepted outputs, PNG encoding, renderer math/resources, and third-party fixtures are unchanged. The native consumer adopts the public prepared/edit/accepted contract; consumer-specific integration sources, tests, commands, retained document helpers, and manual checks are recorded in its own checkout. [Story 5 verification](IMAGE_IMPORT_STORY_5_VERIFICATION.md) distinguishes numerical/compile checks from user-owned interactions.

## Native Related Phases

Image import Story 6 adapts supplied alignment/whole-column reconstruction into owned RGBA operations and adds shared related-phase acceptance under GPL-2.0-or-later. A test-only supplied helper snapshot preserves the old reconstruction/PNG route as a numerical oracle. [The phase source manifest](IMAGE_IMPORT_PHASE_SOURCE_MANIFEST.json) records source spans/origins, the internal constrained-target matcher adaptation, new implementation/tests/public-consumer hashes, and unchanged baseline data. Existing matching math/solver/notices remain; [the policy](RELATED_PHASE_POLICY.md) separately records the phase-only collision correction. No third-party artwork or source fixture is added or modified.

## Browser Import Core

Image import Story 7 ports the native metadata/order/preparation/mapping/accepted/phase data contract into project-owned JavaScript under GPL-2.0-or-later, with existing notices retained. [The browser import source manifest](IMAGE_IMPORT_BROWSER_SOURCE_MANIFEST.json) records native source hashes, derived module/test/oracle hashes, typed-array ownership adaptations, and the public-entry extension. Its synthetic versioned corpus is generated from the actual public Swift engine, including captured native-decoded bytes from nine already-pinned synthetic PNGs. Native implementation files, original HTML/renderer source, source fixtures, and numerical thresholds are unchanged. [The verification record](IMAGE_IMPORT_STORY_7_VERIFICATION.md) distinguishes exact data parity, actual Canvas source gates, historical browser results, and still-pending decoder/convenience work.

## Browser PNG Boundary

Image import Story 8 adds project-owned PNG source/decode/export adapters and migrates the visual example to public APIs under GPL-2.0-or-later. [The PNG source manifest](IMAGE_IMPORT_PNG_SOURCE_MANIFEST.json) pins the native encoder origin, current code/tests, metadata-header adaptation, public-entry extension, and retired private helper. Canonical sample packing/masks follow native; built-in browser deflate and stored fallback are validated by decoded pixels rather than compressed-byte identity. Existing renderer/reference material and native production sources are unchanged. [Story 8 verification](IMAGE_IMPORT_STORY_8_VERIFICATION.md) separates browser/native decoder variation from exact core/export results and retains manual acceptance boundaries.

## Browser One-Shot Rendering

Image import Story 9 adds project-owned renderColodore orchestration and actual-Canvas/installed-package verification under GPL-2.0-or-later with Copyright (C) 2026 Jozsef Schaffer. [The convenience source manifest](IMAGE_IMPORT_CONVENIENCE_SOURCE_MANIFEST.json) records new code/harness hashes, before/after entry and internal import-identity adaptations, and unchanged renderer/PNG/math/reference boundaries. Internal WeakMap identities let the wrapper reuse reviewed values without accepting lookalike objects; no matching or renderer algorithm changes. [The verification record](IMAGE_IMPORT_STORY_9_VERIFICATION.md) separates exact per-engine pixels from historical/browser-decoder limits and manual acceptance. No third-party source or artwork is added or modified.

## Managed Browser Controller

Image import Story 10 adds project-owned controller/state/cancellation/export and laced scheduling code under GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. [The controller source manifest](IMAGE_IMPORT_CONTROLLER_SOURCE_MANIFEST.json) records new implementation/harness hashes, internal related-pair identity and public-entry adaptations, and unchanged matcher/decoder/one-shot/renderer/reference boundaries. No original rendering code, third-party fixture, native production source, or numerical threshold changes. A low-level retained-versus-fresh Canvas diagnostic remains separate from exact managed-frame acceptance. [Story 10 verification](IMAGE_IMPORT_STORY_10_VERIFICATION.md) records the actual lifecycle and per-engine gates, including user-owned manual acceptance.

## Browser Web Component

Image import Story 11 adds project-owned c64-display registration, attribute/property adapters, URL/PNG preparation, shadow UI, events/readiness, and controller lifecycle under GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. [The component source manifest](IMAGE_IMPORT_COMPONENT_SOURCE_MANIFEST.json) records new code/tests/harness hashes, optional exports/archive changes, and unchanged default/core/PNG/controller/renderer/reference boundaries. Native sources, fixture bytes, and all numerical thresholds remain unchanged. No framework, runtime dependency, third-party artwork, or original renderer source is added. [Story 11 verification](IMAGE_IMPORT_STORY_11_VERIFICATION.md) separates actual component/transport/lifecycle checks from manual usability and accepted historical browser limits.

## Final Three-Layer Examples

Image import Story 12 adds project-owned independent core/convenience/component pages, UI-only helpers/styles, sample generation, and installed-consumer verification under GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. [The readiness source manifest](IMAGE_IMPORT_READINESS_SOURCE_MANIFEST.json) records new code/asset hashes, lab/controller/server adaptations, and unchanged runtime/fixture boundaries. sample.png derives from the already project-owned Night drive generator with a one-level clamped RGB shift, encoded through the public library; it adds no external artwork or original-site capture. The npm archive excludes those example resources. [The final verification record](IMAGE_IMPORT_STORY_12_VERIFICATION.md) retains source notices, accepted browser reference variation, and pending manual/publication boundaries. No package is published and no original material is relicensed.

## Verified Palette Mapping Fixtures

The user supplied the Hawkeye loading-screen PNG and its expected assignments, and confirmed the current Iron Lord title assignments as correct. The existing Iron Lord title/castle PNGs and new Hawkeye PNG are stored unchanged in Tests/C64DisplayKitTests/Resources/PaletteMappings; adjacent JSON records retain only the source RGB values and observed/expected indices. Iron Lord's castle expectations are the corresponding subset of the confirmed title palette. Artwork author/license information remains as recorded in [fixture notes](FIXTURES.md); the repository code license is not asserted for these images.

Palettes/known-palettes.json records these verified RGB identities. The generator, generated Swift/browser tables, and exact recognizers are project-owned GPL-2.0-or-later code, Copyright (C) 2026 Jozsef Schaffer. Artwork is test-only and excluded from browser/runtime library resources. [The catalog guide](KNOWN_PALETTES.md) documents storage and regeneration; [verification](KNOWN_PALETTES_VERIFICATION.md) records checks. Original renderer sources, artwork bytes, existing frozen baselines, and numerical comparison thresholds remain unchanged.

## Armalyte Palette Variant

The user supplied the original indexed Armalyte PNG and a screenshot confirming fifteen RGB → C64 index assignments. Fourteen assignments already occur in the Iron Lord profile; (239,249,231) → light gray 15 is new. The distinct Armalyte combination is registered without changing Iron Lord's original light gray. The PNG is copied unchanged to Tests/C64DisplayKitTests/Resources/PaletteMappings and retains separate artwork provenance; artist/license terms were not supplied.

The project-owned exact declaration recognizers associate native/browser decoded RGB with the PNG's declared RGB under the existing squared-distance 48 bound, rejecting ties/collisions. The source palette lookup remains exact and source pixels are retained. The catalog checker and generator enforce the duplicate/coverage workflow; no original renderer source, artwork license, or display setting is changed. [Armalyte verification](ARMALYTE_PALETTE_VERIFICATION.md) records the checks.

## Shared Capture Palette

The user supplied 54307.png, 9995178.png, and 233012.png and approved their existing matcher assignments for registration. The files share the exact same sixteen visible RGB values and declared palette order. The catalog duplicate check found no covering profile: black/white entries already occur in Hawkeye, while the other fourteen RGB → index assignments are new and have no conflicting identities in the current catalog. One profile, c64gfx, covers all three captures. The palette generator/original image titles are unidentified. The user selected the internal ID c64gfx after 9988419-lace2.png was confirmed as an exact fourteen-color subset, with no new RGB values.

The original PNGs are copied unchanged into Tests/C64DisplayKitTests/Resources/PaletteMappings with minimal observed/expected mapping records. Artist/license terms and original URLs were not supplied; no artwork license is asserted. Only the project-owned catalog/generated tables change at runtime; artwork remains test-only. [Shared capture verification](SHARED_CAPTURE_PALETTE_VERIFICATION.md) records checks without changing matcher, decoder, renderer, or numerical bounds.

## Canonical Default Palette Catalog Entry

The user requested that the existing canonical Pepto/Colodore RGB palette also be represented in the verified source catalog. The pepto-default entry contains the same sixteen values already exposed by the native/browser canonical contract, with C64 indices 0...15. Generator and native/browser tests enforce agreement with those public values. The original model/source provenance remains recorded above; this registration does not change or relicense that material.

The 16x1 swatch in Tests/C64DisplayKitTests/Resources/PaletteMappings/pepto-default.png is project-owned synthetic data generated by the public indexed PNG encoder. Its adjacent record stores only source RGB and observed/expected identities. No third-party artwork is added. [Default palette verification](PEPTO_DEFAULT_PALETTE_VERIFICATION.md) records checks; canonical matching, source validation, rendering settings, and consuming-application UI remain unchanged.

## Source Recognition And Retained Review API

The project-owned C64SourcePaletteRecognition type and equivalent frozen browser result expose canonical/known/inferred matching and agreeing profile IDs. Prepared/accepted imports retain those facts; accepted values retain original preparation and distinguish the current assignments from the proposal. Matching costs, decoder bounds, validation, index planes, rendering math, and original/reference assets are unchanged. The API and tests are GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. [Recognition API](SOURCE_PALETTE_RECOGNITION.md) and [verification](SOURCE_PALETTE_RECOGNITION_VERIFICATION.md) record the integration boundary.
