# Repository Working Agreement

Read [README.md](README.md) and the relevant [Swift](USAGE.md), [JavaScript](JavaScript/README.md), or [C++](Cpp/README.md) guide before changing behavior. [Architecture](docs/ARCHITECTURE.md) and [Testing](docs/TESTING.md) are the engineering references. Keep them aligned with implemented behavior; do not add session logs, story plans, or dated completion reports to permanent documentation.

## Boundaries

- CRTDisplayKit puts RGB pixel art on an emulated CRT, with C64 art as its main focus. VICE renders C64 art by default and CRT-Geom Deluxe renders other RGB art by default; either renderer draws both, and the caller chooses.
- CRT-Geom Deluxe draws flat by default in every interface, product, and consumer. This departs from MAME's preset, which curves the tube, on purpose: curvature is opt-in, and every other CRT-Geom Deluxe setting defaults to the preset. Do not restore the preset's curved default.
- CRTDisplayKit is the engine: rendering, non-visual import/mapping, indexed PNG output, configuration, palettes and vectors, the Swift package, the C++ core, the CLI, the JavaScript engine, tools, tests, and examples. It has no product and no user interface in any language: no web component, inspector, browser extension, app, or plugin. Native consumers own UI, camera, gallery, documents, and clocks; the JavaScript display controller owns only its canvas and the playback clock of laced pairs and animations.
- Every product built on it lives in the CRT Monitor repository (https://github.com/angelday/crt-monitor, normally checked out at `../crt-monitor`): CRT Monitor for Aseprite, the `<crt-monitor>` web component, CRT Monitor for Safari, their website, and later CRT Monitor for Chrome. It is the one consumer this repository may name. Products take the engine through its public interfaces only: the Swift package, the C++ core at the revision an extension release pins, the CLI helper, and the JavaScript engine's one entry, `JavaScript/src/crtdisplaykit.js`, which `<crt-monitor>` keeps a built copy of. When a JavaScript change alters that entry's exports or the controller's behavior, say so, since `<crt-monitor>` follows it.
- Treat this as an independent project. Apart from CRT Monitor, do not name individual consuming applications or their repository paths in its documentation, comments, or commit messages.
- Preserve canonical indices, settings defaults, byte boundaries, geometry, and rendering order. Keep runtime resources package-owned and independent of checkout paths and test fixtures.
- Preserve pinned fixture bytes exactly. Do not widen thresholds or update frozen answers merely to hide a regression.
- Compare existing catalog entries and full/subset coverage before adding palettes; follow [the catalog workflow](docs/KNOWN_PALETTES.md).

## Direction

- The JavaScript engine's interface may grow toward the Swift one (pictures, renderers, and sessions) when a product needs it; until then, keep `src/crtdisplaykit.js` the only entry and change its exports deliberately.
- Settings defaults and ranges are declared once per language today; a shared data file that every language reads would be welcome.
- WebGPU joins WebGL in the JavaScript engine only after a measured need, held to the same tolerances against the CPU.

## Verification And Reporting

Use isolated build storage and appropriate commands from [Testing](docs/TESTING.md). Actual Metal/browser checks must execute when relevant; JavaScript data changes require Node tests. Report what was checked, what failed or was unavailable, and the specific user-owned interactions still untested. The user owns manual app testing: do not launch apps or open built products unless asked. Compilation is not evidence for interactions.

## Documentation And Licensing

The user may use shorthand such as DK, GE, or variations of those names. In responses and authored prose, use CRTDisplayKit or DisplayKit, and C64GE or C64 Graphics Explorer, rather than repeating that shorthand.

Use US spelling, straight ASCII quotes/apostrophes, and Markdown paragraphs without fixed-column wrapping. Use → for flows. Preserve the GPL-2.0-or-later project grant and third-party notices. Omit license and copyright headers from project-owned files. Do not infer artwork/original-code permissions from the repository license. Do not contact authors or publish material without explicit authorization.

## Git Ownership

The user handles commits. Do not stage, commit, amend, rebase, tag, push, create remotes, or open pull requests unless asked. Preserve unrelated changes. Before proposing a one-line Conventional Commit message, inspect the full uncommitted state, including staged and untracked files, and cover all related pending work. Use lowercase scopes. Do not change consumer versioning as part of package work; each product in the CRT Monitor repository has its own version.
