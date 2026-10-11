# Contributing

C64DisplayKit is an independent project. Read the relevant [Swift](USAGE.md) or [browser](Browser/README.md) API guide and [architecture](docs/ARCHITECTURE.md) before changing behavior. Keep the public contract, documentation, and tests aligned.

## Ownership And Scope

The library owns indexed images, display settings/output geometry, CPU/Metal/Canvas rendering, non-visual import/mapping, PNG encoding, configuration, and renderer tools. Native applications own UI, cameras, galleries, documents, and playback clocks. The browser controller/component owns its presentation loop and lifecycle; the core APIs remain free of scheduling.

Resources must belong to the package that uses them. Runtime code must not depend on a consumer checkout, test fixture directory, or working directory. Use C64DisplayKit for the project/checkout, c64displaykit for the CLI and SwiftPM dependency identity, and @c64displaykit/canvas for browser imports.

## Verification

Use isolated build storage and the checks in [Testing](docs/TESTING.md). Run the native golden/configuration suite for native renderer changes, Node tests for browser data/API changes, and actual Chromium/WebKit Canvas comparisons for browser rendering changes. Mocks and syntax checks do not establish pixel parity. Metal absence is a failure in GPU checks, not a silently skipped test.

Preserve original HTML/PNG bytes, accepted numerical limits, and frozen expectations. Investigate differences rather than rewriting references to make tests pass. Distinguish exact source parity, historical captures, native/browser decoder behavior, and application interaction testing. A successful build does not verify UI or playback behavior. Record reproducible commands and relevant limitations in review descriptions; permanent documentation should describe the current project rather than a development session.

For palette changes, follow [Known palettes](docs/KNOWN_PALETTES.md): compare entries and coverage first, reuse covering profiles, regenerate both runtimes, and include the confirmed source RGB → index record and original image provenance.

## Source And Licensing

New project-owned source uses the GPL-2.0-or-later SPDX header and applicable copyright. Preserve existing notices and record source origins before incorporating code or artwork. Keep source/fixture manifests and [Provenance](docs/PROVENANCE.md) accurate. The archived original HTML stays byte-for-byte unchanged. Browser publication requires resolving the original-derived code's terms; artwork permissions are separate.

## Documentation And Changes

Use US spelling, including color and gray, and straight ASCII quotation marks/apostrophes in developer-facing text. Write Markdown paragraphs without fixed-column wrapping. Prefer → for flows and paths. Document library-user changes in CHANGELOG.md; keep rationale and detailed checks in architecture/testing guidance or review descriptions. Do not claim that an unreleased package or unsupported backend is available.

Keep changes focused and preserve unrelated work. Commit messages use one-line Conventional Commit format with a lowercase scope, such as feat(import): recognize a verified source palette. Native and browser package versioning are independent of consuming applications.
