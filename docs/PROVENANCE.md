# Licensing And Provenance

## Project-Owned Code

C64DisplayKit's own code is GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. [LICENSE](../LICENSE) contains GNU GPL version 2; the grant permits that version or a later version. Existing third-party notices are preserved. The repository license does not relicense original renderer code or artwork.

The initial supplied native implementation is recorded at revision bfa4860bea1d739fed7fdf4ef5b7732c56b331ea. Its accompanying documentation identified MIT, but no LICENSE/COPYING/NOTICE or file-level notices were supplied. The native implementation by Jozsef Schaffer received the repository's explicit grant and retained origin records. Import-helper capture origins include revision 32a8f1050920b4f3be29fbc08536dfe5c57c20ad. Detailed paths, source spans, hashes, adaptations, and original notice inventories remain in the manifests below; they are historical evidence, not promises that a current modified file still has its original hash.

New API wrappers, metadata/validation/edit models, PNG/browser orchestration, controller/component, verification code, and generated examples are project-owned. Browser PNG encoding is adapted from the native encoder with its recorded origin and retained notices. Palette entries are verified RGB → index records; they do not assert artwork ownership or identify an unknown palette generator.

## Original Colodore Material

ReferenceFixtures/Colodore/colodore.html is the archived Pepto https://www.colodore.com/ page captured July 24, 2026, including its original archive header. It stays byte-for-byte unchanged. The source manifest pins its size/hash and function spans. The original HTML references page dependencies/gallery data absent from this checkout; the isolated test oracle bypasses startup without fetching those dependencies.

Browser/src/internal/colodore-canvas-core.js adapts the original VIC-II palette/signal/gamma/Canvas rendering functions. No explicit source-code license grant was found in the supplied HTML. Original-code distribution terms remain unresolved; the project's GPL grant covers project-owned work and does not supply permission for that original code. [Browser/NOTICE.md](../Browser/NOTICE.md) and its source header preserve this distinction. The browser package remains private for local development, with no registry publication claimed.

The archived HTML and artwork are excluded from browser runtime package files and native library resources. Derived JavaScript's separate origin still matters even when the original HTML is excluded. Renderer transformation/allocation/geometry details live in [Architecture](ARCHITECTURE.md); source/historical comparison policy lives in [Testing](TESTING.md#browser-compatibility). No VICE or other-chip implementation is included.

## Fixtures And Example Assets

Artwork copyrights, captured output, and source-code licensing are separate. Redistribution terms for supplied images have not been established; local verification does not assign them the repository license. Resolve individual terms before publishing those assets. [FIXTURE_MANIFEST.json](FIXTURE_MANIFEST.json) records paths, byte counts, hashes, dimensions, credits, and explicit unknowns.

| Asset | Credit/origin | Role and terms |
|---|---|---|
| Strikeforce (2014) | Prowler; Pepto image metadata | Expanded canonical input and Colodore signal/presentation captures; artwork/capture terms separate |
| Deus Ex Machina Intro (2000) | DeeKay; Pepto image metadata | Canonical input and Colodore captures; artwork/capture terms separate |
| Chroma Stress | Synthetic input labeled Codex Lab in supplied helper; Pepto captures | The display label alone is not a license grant |
| 129117.png | Original title, artist, and URL not supplied | Import fixture; rights unresolved |
| Iron Lord title/castle | Identified by supplied filenames; individual artist/URL not supplied | Original palette fixtures with confirmed identities; rights unresolved |
| Hawkeye / Armalyte | Identified by supplied filenames; artist/terms not supplied | Original PNGs and confirmed source mappings; rights unresolved |
| 54307.png / 9995178.png / 233012.png | User-supplied captures; titles, artists, URLs, terms not supplied | Shared c64gfx profile; label does not prove original generator |
| pepto-default.png | Public indexed encoder; synthetic 16x1 swatch | Project-owned generated data using the canonical RGB contract |
| ImageImportBaseline/v1 and BrowserImportParity/Fixtures/v1 | Project-generated synthetic data and recorded native decoding | Frozen schema/inputs/observations and hashes; no external artwork |
| Browser patterns and sample.png | Project-owned deterministic patterns; sample shifts each RGB channel by one; the drop-zone pair shifts an existing Chroma pattern horizontally | Generated examples, not gallery artwork |

Goldens are test-target resources under Tests/C64DisplayKitTests/Resources/Goldens; optional native-lab copies retain matching hashes and credits. 129117.png is under ImportPNGs; original palette PNGs/JSON records are under PaletteMappings. The CLI/native library require no bundled artwork. Original Strikeforce site input is 160 pixels wide; the tests use expanded 320-pixel display input. Captures use Hanover bars on and U-only 1084 delay, unlike public defaults. [Testing](TESTING.md) records numerical gates without duplicating each fixture's authoritative manifest data.

## Source Manifest Index

The following manifests retain the detailed source audit and historical hash inventories. Some recorded paths or hashes describe earlier revisions, including development documents now available only in Git history. Do not regenerate the manifests merely to erase a documented origin or adaptation. New material requires its own accurate notice/origin record.

| Manifest | Scope |
|---|---|
| [NATIVE_SOURCE_MANIFEST.json](NATIVE_SOURCE_MANIFEST.json) | Native contract, CPU/Metal/import/PNG source origins and packaging changes |
| [TOOLS_SOURCE_MANIFEST.json](TOOLS_SOURCE_MANIFEST.json) | CLI, configuration, native lab, entitlements, capture helpers |
| [FIXTURE_MANIFEST.json](FIXTURE_MANIFEST.json) | Golden/import artwork paths, hashes, credits, and permission status |
| [COLODORE_SOURCE_MANIFEST.json](COLODORE_SOURCE_MANIFEST.json) | Pinned original HTML spans/hash, derived browser core, transformations and wrapper origin |
| [BROWSER_EXAMPLE_MANIFEST.json](BROWSER_EXAMPLE_MANIFEST.json) | Generated browser patterns and example ownership |
| [IMAGE_IMPORT_BASELINE_SOURCE_MANIFEST.json](IMAGE_IMPORT_BASELINE_SOURCE_MANIFEST.json) | Pinned supplied-helper capture and synthetic baseline origin |
| [IMAGE_IMPORT_METADATA_SOURCE_MANIFEST.json](IMAGE_IMPORT_METADATA_SOURCE_MANIFEST.json) | PNG metadata/source-order extraction origins |
| [IMAGE_IMPORT_PREPARATION_SOURCE_MANIFEST.json](IMAGE_IMPORT_PREPARATION_SOURCE_MANIFEST.json) | Native preparation/conversion sources and adapters |
| [IMAGE_IMPORT_MAPPING_SOURCE_MANIFEST.json](IMAGE_IMPORT_MAPPING_SOURCE_MANIFEST.json) | Mapping edits, accepted output, validator origin |
| [IMAGE_IMPORT_INTEGRATION_SOURCE_MANIFEST.json](IMAGE_IMPORT_INTEGRATION_SOURCE_MANIFEST.json) | Public import integration and retained source boundaries |
| [IMAGE_IMPORT_PHASE_SOURCE_MANIFEST.json](IMAGE_IMPORT_PHASE_SOURCE_MANIFEST.json) | Native related-phase reconstruction/mapping origins |
| [IMAGE_IMPORT_BROWSER_SOURCE_MANIFEST.json](IMAGE_IMPORT_BROWSER_SOURCE_MANIFEST.json) | Browser data core and parity tooling origins |
| [IMAGE_IMPORT_PNG_SOURCE_MANIFEST.json](IMAGE_IMPORT_PNG_SOURCE_MANIFEST.json) | Browser PNG adapters/encoder and retired demo-helper origin |
| [IMAGE_IMPORT_CONVENIENCE_SOURCE_MANIFEST.json](IMAGE_IMPORT_CONVENIENCE_SOURCE_MANIFEST.json) | One-shot browser orchestration and unchanged runtime boundaries |
| [IMAGE_IMPORT_CONTROLLER_SOURCE_MANIFEST.json](IMAGE_IMPORT_CONTROLLER_SOURCE_MANIFEST.json) | Managed controller/playback source and packaging changes |
| [IMAGE_IMPORT_COMPONENT_SOURCE_MANIFEST.json](IMAGE_IMPORT_COMPONENT_SOURCE_MANIFEST.json) | Component/attributes/lifecycle source and packaging changes |
| [IMAGE_IMPORT_READINESS_SOURCE_MANIFEST.json](IMAGE_IMPORT_READINESS_SOURCE_MANIFEST.json) | Independent examples, sample asset, final runtime inventory |

## Dependency And Distribution Boundaries

Playwright and its dependencies are test-only tools with their own notices; browser runtime code has no package dependencies. Runtime archives exclude original HTML, fixture artwork, examples, browser binaries, and verification packages. Browser/LICENSE retains the project's license text and Browser/NOTICE.md retains the original-code distinction.

Consumers must preserve applicable dependency/source notices and provide corresponding source/build inputs for distributions under the project's GPL grant. Independently licensed components and artwork retain their own terms. Source/code and fixture permissions must be assessed separately before a release; successful tests or a local package archive do not establish redistribution rights.
