# Repository Working Agreement

## Project Context

This is the independent C64DisplayKit project. Read README.md, docs/EXTRACTION_PLAN.md, docs/PROVENANCE.md, and the latest story verification record before changing behavior. Preserve the established indexed image contract, calibration defaults, output geometry, byte boundaries, and rendering order when bringing native implementations into the package.

Complete only the authorized story. Each story must leave a buildable, reviewable result and a verification record that distinguishes checks performed from work still pending. For the Canvas port, also read docs/CANVAS_PORT_PLAN.md and docs/COLODORE_CANVAS_SOURCE_AUDIT.md. Its original source fixture is ReferenceFixtures/Colodore/colodore.html; preserve it byte-for-byte and retain its separate provenance. Do not add VICE or another renderer as part of these stories.

## Package Boundaries

- C64DisplayKit owns indexed image types, rendering, non-visual import/mapping, PNG encoding, configuration, renderer tools, and renderer tests/examples.
- Native consuming applications own their UI, camera, gallery, document composition, review workflows, and playback scheduling. Their integration adapters stay with them. As agreed for the planned browser layers, the managed display controller/web component owns its laced presentation loop and lifecycle on behalf of embedding pages; core preparation remains free of scheduling.
- Present C64DisplayKit as its own project. Do not name individual consuming applications or their repository paths in this project's documentation, comments, or commit messages.
- Use `C64DisplayKit` for the project and checkout directory. Preserve the lowercase `c64displaykit` executable name and normalized SwiftPM dependency identity; historical source paths and recorded temporary logs retain their actual spellings.
- Preserve the `C64DisplayKit` import and public types when bringing in native implementations. Avoid combining this work with a public API redesign or broad platform expansion.
- Package resources, including Metal shaders and test fixtures, must be owned and located by the package. Do not rely on a consuming application's bundle, another checkout, or a user's working directory at runtime.

## Documentation Style

- Prefer the `→` arrow glyph for flows and menu paths.
- Do not hard-wrap Markdown prose. Each paragraph is one long line; tables, lists, and code fences retain their own line breaks.
- Use straight ASCII apostrophes and quotation marks in documentation, code comments, identifiers, and diagnostics. User-visible copy may use curly punctuation.
- Use US spelling, including `color` and `gray`. Preserve archived third-party material exactly rather than editing its spelling or formatting.
- Write changelog entries for library users. Keep implementation rationale, limitations, and detailed verification in the README and story records. Do not imply a release or renderer is available before it exists.

## Verification

- Use isolated build storage: `swift build --scratch-path /tmp/c64displaykit-agent-build -c release`. Once package tests exist, use `swift test --scratch-path /tmp/c64displaykit-agent-build` and check that renderer/Metal tests actually execute rather than silently skipping.
- Native Xcode builds must use a separate derived data path, never the user's default. Follow a consuming application's own working agreement when checking its integration.
- Native renderer work requires the established Colodore golden comparisons. Before the tests belong to this package, use the available reference suite; afterward run the package-owned suite.
- The user owns manual app testing unless explicitly asking the agent to perform it. Do not launch an app or open built products merely to supplement a compile check.
- Compilation verifies code and packaging, not interactions. Report specific manual checks relevant to the story, including output modes, calibration, chip revision, animation updates, import, and export where applicable.
- Fix build/test failures caused by or exposed by the work. Record environmental limitations accurately and do not claim behavioral parity from an empty-module build.

- Browser contract tests run with `node --test Browser/test/*.test.js`; no dependency install is needed. Rendering stories additionally require actual browser Canvas pixel comparisons against the pinned original implementation. Node syntax/data tests or a mocked Canvas do not establish renderer parity. Verification/Browser/serve.mjs serves the original-source comparison page; check its report with Verification/Browser/check-report.mjs. The public API gates run in story3.html, with the same drawing-oriented Canvas allocation applied to the original. The pinned runner in Verification/Browser/Runner executes Chromium/WebKit at both densities; its strict default gate must report/fail out-of-limit historical measurements, and --source-only must stay explicitly labeled. docs/BROWSER_COMPATIBILITY_ACCEPTANCE.md records the user's acceptance of the current four Chromium differences as a known compatibility limitation. Preserve strict results and thresholds; that acceptance does not cover new/larger differences or any source-parity failure. Story 2 diagnostics still run in story2.html. Keep Canvas context allocation and readback histories matched; report original → historical capture discrepancies separately without widening tolerances. Record unavailable browser engines and manual example gates explicitly. The visual example is Examples/Browser; its automated demo/actual packed-consumer check is Verification/Browser/Runner/verify-example.mjs. Manual example usability/export acceptance remains user-owned.

## Known Palette Additions

- Always compare a proposed source RGB → C64 index mapping against the catalog before adding it. Run Scripts/check-known-palette.mjs on the confirmed mapping record; check existing entries, conflicting identities, and full/subset profile coverage.
- Reuse a covering profile. Add a distinct variant only when it supplies verified mappings that are not already covered together. Regenerate both runtimes and keep the original PNG plus observed/expected assignments in the shared PaletteMappings test resources.

## Licensing And Provenance

- The user selected `GPL-2.0-or-later` for this repository's own code. New source files should carry that SPDX identifier and the applicable copyright notice.
- Preserve existing copyright, attribution, and license notices when incorporating source files. Record their origin before assigning repository-wide licensing assumptions.
- Third-party sources and artwork require their own provenance entries. Do not treat an archived website, a captured PNG, or an informal license label as permission to relicense those materials.
- Do not send messages to authors or publish anything without explicit user authorization. Licensing questions do not prevent independent package preparation.

## Git And Versioning

- The user handles commits in this repository. Do not stage, commit, amend, rebase, tag, push, create remotes, or open pull requests unless explicitly requested.
- After completing requested work, propose a commit message. Inspect the full uncommitted state first, including staged changes and untracked files; if earlier requested work is still uncommitted, propose one message covering all of it and leave unrelated user changes out.
- Commit messages are a single line in Conventional Commit format with a lowercase scope: `type(scope): concise description`. No body. For example: `chore(repo): establish C64DisplayKit foundation`.
- Preserve unrelated changes in this repository and any authorized consumer checkout.
- DisplayKit owns its versioning independently of consuming applications. Do not change a consumer's marketing version or build-number handling as part of package work.
- Do not create a shared runtime version system or require matching Swift/npm versions before the browser package exists.
