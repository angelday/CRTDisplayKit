# Repository Working Agreement

Read [README.md](README.md) and the relevant [Swift](USAGE.md) or [JavaScript](JavaScript/README.md) guide before changing behavior. [Architecture](docs/ARCHITECTURE.md) and [Testing](docs/TESTING.md) are the engineering references. Keep them aligned with implemented behavior; do not add session logs, story plans, or dated completion reports to permanent documentation.

## Boundaries

- C64DisplayKit owns rendering, non-visual import/mapping, indexed PNG output, configuration, tools, tests, and examples. Native consumers own UI, camera, gallery, documents, and clocks; the browser controller/component owns its laced presentation and lifecycle.
- Treat this as an independent project. Do not name individual consuming applications or their repository paths in its documentation, comments, or commit messages.
- Preserve canonical indices, settings defaults, byte boundaries, geometry, and rendering order. Keep runtime resources package-owned and independent of checkout paths and test fixtures.
- Preserve the archived Colodore HTML and pinned fixture bytes exactly. Do not widen thresholds or update frozen answers merely to hide a regression.
- Compare existing catalog entries and full/subset coverage before adding palettes; follow [the catalog workflow](docs/KNOWN_PALETTES.md).

## Verification And Reporting

Use isolated build storage and appropriate commands from [Testing](docs/TESTING.md). Actual Metal/browser checks must execute when relevant; JavaScript data changes require Node tests. Report what was checked, what failed or was unavailable, and the specific user-owned interactions still untested. The user owns manual app testing: do not launch apps or open built products unless asked. Compilation is not evidence for interactions.

## Documentation And Licensing

The user may use shorthand such as DK, GE, or variations of those names. In responses and authored prose, use C64DisplayKit or DisplayKit, and C64GE or C64 Graphics Explorer, rather than repeating that shorthand.

Use US spelling, straight ASCII quotes/apostrophes, and Markdown paragraphs without fixed-column wrapping. Use → for flows. Preserve the GPL-2.0-or-later project grant and third-party notices. Omit license and copyright headers from project-owned files. Do not infer artwork/original-code permissions from the repository license. Do not contact authors or publish material without explicit authorization.

## Git Ownership

The user handles commits. Do not stage, commit, amend, rebase, tag, push, create remotes, or open pull requests unless asked. Preserve unrelated changes. Before proposing a one-line Conventional Commit message, inspect the full uncommitted state, including staged and untracked files, and cover all related pending work. Use lowercase scopes. Do not change consumer versioning as part of package work.
