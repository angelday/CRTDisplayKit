# Contributing

Read the relevant [Swift](USAGE.md) or [JavaScript](JavaScript/README.md) guide and [Architecture](docs/ARCHITECTURE.md) before changing behavior. C64DisplayKit is independent of its consumers; do not name consuming applications or their checkout paths in project material.

## Scope And Resources

The package owns import/mapping, indexed images, CPU/Metal/Canvas rendering, geometry, configuration, PNG output, tools, and examples. Native consumers own UI, documents, cameras, galleries, and clocks; the browser controller/component owns its presentation lifecycle.

Runtime resources belong to their package and must not depend on checkout paths or test fixtures. Use `C64DisplayKit` for the project/module/product, `c64displaykit` for the CLI and SwiftPM identity, and `@c64displaykit/canvas` for browser imports.

## Verification

Use isolated build storage and the checks in [Testing](docs/TESTING.md). Native renderer changes require golden/configuration and actual Metal checks; browser data changes require Node tests; browser rendering changes require real Chromium/WebKit comparisons. Missing Metal or required engines fails those checks. Builds and mocks do not establish pixel parity or manual interaction quality.

Preserve archived HTML/PNG bytes, frozen expectations, thresholds, canonical indices, defaults, geometry, and rendering order. Investigate differences rather than rewriting references. Keep source parity, historical captures, decoder behavior, and manual testing distinct. Follow [the palette workflow](docs/KNOWN_PALETTES.md#adding-a-palette) before adding mappings.

## Source And Changes

Project-owned code uses the repository license without per-file license or copyright headers. Preserve third-party notices. The project grant does not supply rights to original renderer code or artwork; browser publication requires resolving its source terms.

Use US spelling, straight ASCII quotes/apostrophes, Markdown paragraphs without fixed-column wrapping, and → for flows. Put library-user changes in [CHANGELOG.md](CHANGELOG.md); keep permanent docs focused on current behavior, with no session reports. Preserve unrelated changes. Use one-line Conventional Commit messages with lowercase scopes; consumer versioning is separate. The user owns Git commits unless explicitly delegated.
