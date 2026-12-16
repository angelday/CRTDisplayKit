# Repository Working Agreement

Read [README.md](README.md) and the relevant [Swift](USAGE.md), [JavaScript](JavaScript/README.md), or [CRT View](CRTView/README.md) guide before changing behavior. [Architecture](docs/ARCHITECTURE.md) and [Testing](docs/TESTING.md) are the engineering references. Keep them aligned with implemented behavior; do not add session logs, story plans, or dated completion reports to permanent documentation.

## Boundaries

- CRTDisplayKit puts RGB pixel art on an emulated CRT, with C64 art as its main focus. VICE renders C64 art by default and CRT-Geom Deluxe renders other RGB art by default; either renderer draws both, and the caller chooses.
- CRT-Geom Deluxe draws flat by default in every interface, product, and consumer. This departs from MAME's preset, which curves the tube, on purpose: curvature is opt-in, and every other CRT-Geom Deluxe setting defaults to the preset. Do not restore the preset's curved default.
- CRTDisplayKit owns rendering, non-visual import/mapping, indexed PNG output, configuration, the CLI, the web component, tools, tests, and examples, and its own products: CRT View, the browser extension in `CRTView/`, and later a website. CRT View ships for Safari; its shared web extension files stay browser-neutral so a Chromium build can use them, and anything only one browser uses goes in that browser's folder, such as `CRTView/Safari/`. Native consumers own UI, camera, gallery, documents, and clocks; the browser controller/component owns its laced presentation and lifecycle.
- Treat this as an independent project. Do not name individual consuming applications or their repository paths in its documentation, comments, or commit messages. Products reach other apps only through generic, documented hooks such as the `crtview-inspect` URL scheme.
- Preserve canonical indices, settings defaults, byte boundaries, geometry, and rendering order. Keep runtime resources package-owned and independent of checkout paths and test fixtures.
- Preserve pinned fixture bytes exactly. Do not widen thresholds or update frozen answers merely to hide a regression.
- Compare existing catalog entries and full/subset coverage before adding palettes; follow [the catalog workflow](docs/KNOWN_PALETTES.md).

## Verification And Reporting

Use isolated build storage and appropriate commands from [Testing](docs/TESTING.md). Actual Metal/browser checks must execute when relevant; JavaScript data changes require Node tests. Report what was checked, what failed or was unavailable, and the specific user-owned interactions still untested. The user owns manual app testing: do not launch apps or open built products unless asked. Compilation is not evidence for interactions. Compile CRT View with `CRTView/Safari/Scripts/compile-check.sh`, which builds it unsigned in isolated derived data, then unregisters and deletes the build; never install or enable it in Safari. Run `CRTView/Safari/Scripts/package-release.sh` only when the user explicitly asks for a CRT View release.

## Documentation And Licensing

The user may use shorthand such as DK, GE, or variations of those names. In responses and authored prose, use CRTDisplayKit or DisplayKit, and C64GE or C64 Graphics Explorer, rather than repeating that shorthand.

Use US spelling, straight ASCII quotes/apostrophes, and Markdown paragraphs without fixed-column wrapping. Use → for flows. Preserve the GPL-2.0-or-later project grant and third-party notices. Omit license and copyright headers from project-owned files. Do not infer artwork/original-code permissions from the repository license. Do not contact authors or publish material without explicit authorization.

## Git Ownership

The user handles commits. Do not stage, commit, amend, rebase, tag, push, create remotes, or open pull requests unless asked. Preserve unrelated changes. Before proposing a one-line Conventional Commit message, inspect the full uncommitted state, including staged and untracked files, and cover all related pending work. Use lowercase scopes. Do not change consumer versioning as part of package work. CRT View's `MARKETING_VERSION` is its own, separate from the package version.
