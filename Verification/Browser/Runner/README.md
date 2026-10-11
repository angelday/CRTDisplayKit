# Reproducible Browser Verification

This private test-only package pins Playwright 1.62.1 and its matching Chromium/WebKit revisions. The renderer package has no Playwright dependency. Playwright and its dependencies retain their own licenses; this runner's code is GPL-2.0-or-later. No system browser, Safari remote-automation preference, or consuming application is modified.

## Setup

From the C64DisplayKit repository root:

```sh
npm ci --prefix Verification/Browser/Runner --ignore-scripts
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/node_modules/playwright/cli.js install chromium webkit
```

The example uses isolated temporary browser storage. Use the same PLAYWRIGHT_BROWSERS_PATH for installation and execution. Browser binaries are downloaded from Playwright's official distribution. The [official browser documentation](https://playwright.dev/docs/browsers) describes the version/binary relationship and distinguishes full Chromium headless mode from the separate headless shell. The runner uses full Chromium with channel chromium and real headless WebKit; it does not claim that a patched WebKit build is the user's shipping Safari app.

## Full Verification

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-verification
```

The runner starts its own loopback server on an available port, blocks external page requests, runs the API/lifecycle and historical-golden pages in each engine at device pixel ratios 1 and 2, saves reports outside the repository, and closes the browsers/server. Reports record browser versions/revisions, user agents, context mode, and exact maximum/mean/alpha differences. Missing engines, page errors, timeout, incomplete source parity, or historical-golden failures cause a nonzero exit. No engine is silently skipped.

The default command currently exits nonzero because Chromium's original and public renderers both differ from four historical PNG captures by a maximum of 5, while the unchanged limit is 4. WebKit reproduces all six historical captures exactly. Both engines pass exact original/public parity and lifecycle coverage. [The Story 4 record](../../../docs/CANVAS_STORY_4_VERIFICATION.md) keeps the raw result explicit. [The user accepted this measured compatibility limitation](../../../docs/BROWSER_COMPATIBILITY_ACCEPTANCE.md); project acceptance is closed for that condition, while the strict numerical command intentionally retains its result.

## Explicit Source Gate And Saved Reports

To test only faithful reproduction of the pinned original while still measuring/reporting historical differences:

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
```

This is an explicitly selected smaller gate, not full golden acceptance. An optional chromium or webkit argument selects one engine for development; summary.json marks incomplete required-engine coverage when the full matrix is not present.

Recheck an existing complete matrix without launching browsers again:

```sh
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-browser-verification/summary.json source
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-browser-verification/summary.json
```

The first command checks exact source/API gates and reports the historical failures. The second requires the full historical gate and currently fails for Chromium. Individual reports can be checked with check-report.mjs and check-goldens.mjs. Renderer or fixture changes invalidate relevant pinned-source/fixture checks rather than automatically updating reference data.

## Fixtures And Limits

../golden-fixtures.json records the nine existing canonical/captured PNG paths, byte hashes, dimensions, roles, credits, and separate artwork permission status. The files remain owned by the native test fixture bundle; the browser package does not include them. Captures use the explicit source profile: Hanover bars on, U-only 1084 delay, and normal revision. Historical limits remain maximum RGB <= 4, mean RGB <= 0.600, and exact alpha.

The public renderer requests willReadFrequently=false to preserve drawing-oriented interpolation and avoid adaptive readback fallback. Source oracles use the same mode. Diagnostics also measure the unmodified original's default allocation and the readback-oriented mode. Browser allocation can change output; no signal math or threshold is adjusted to fit a capture.

## Visual Example And Packed Consumer

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers   node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-canvas-story5
```

This separate check exercises the public visual example and actually packs/installs the runtime package offline in an isolated temporary consumer. It records screenshots, downloaded files, and example-verification.json outside tracked sources. Both real engines check controls, configuration rejection, PNG pixel round-trip, responsive layout, and packed/checkout render parity. It does not publish or accept the still-failing historical gate. User-owned usability checks are listed in Examples/Browser/README.md.

## Variable Raster Geometry

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-geometry.mjs /tmp/c64displaykit-canvas-geometry
```

Both engines at both densities compare even-width variable rasters against the pinned original with page geometry globals supplied by the adapter; original function bodies remain unchanged. Odd-width, one-column, and one-row inputs are project extensions with explicit geometry/opacity/constant-signal and fresh/reused pixel checks. A rejected oversized output must preserve the previous frame. geometry-verification.json is separate from the original 320x200 API and historical PNG reports. See [the original-size record](../../../docs/ORIGINAL_SIZE_CANVAS_VERIFICATION.md).

## Decoded-RGBA Import Core

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
```

This runs the same native-oracle corpus in Chromium and WebKit and in an independently installed archive importing the actual default/import entries. No mock Canvas substitutes for an engine; core cases allocate no Canvas and do not decode PNG pixels. The ephemeral server/browsers close automatically. Missing engines, mismatches, page errors, or packed-consumer failures fail the report. [The parity tools](../../BrowserImportParity/README.md) pin and compare the actual native engine results. Ordinary renderer historical/source gates remain separate and unchanged.

## PNG Adapters And Migrated Demo

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-png.mjs /tmp/c64displaykit-png-adapters
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-browser-example-check
```

The PNG suite reads real synthetic PNG fixtures, checks canonical/noncanonical/binary-alpha imports and failures, records native decoder differences separately, decodes indexed/rendered exports, and checks abort/failure/preflight URL cleanup. The demo suite additionally checks indexed Save, partial-alpha failure preservation, and latest-source behavior during decoding. Both use actual Chromium/WebKit, allow decoder-owned blob URLs while blocking external requests, and close temporary servers. Personal UI usability/export-file acceptance remains user-owned.

## One-Shot Convenience Verification

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-convenience.mjs /tmp/c64displaykit-convenience
```

The Story 9 runner packs and installs the actual package offline, checks DOM-free default/convenience entries in Node, and runs the same one-shot suite in checkout and installed copies in Chromium/WebKit at device pixel ratios 1 and 2. It compares exact pixels against prepare → accept → render for PNG/raw/reviewed inputs, revisions/effects/output modes, and variable dimensions; packed/checkout frame SHA-256 values must match. It checks cancellation before/during preparation and before output commit, supplied-canvas preservation on errors, mapping/source/settings/option snapshots, iframe output, and scratch/URL cleanup. All ephemeral servers and browsers close after completion; report.json records engine versions, cases, and frame hashes. No thresholds, source fixtures, decoder policy, or existing renderer behavior change. Manual embedding and artwork acceptance remain user-owned.

## Managed Controller Verification

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-controller.mjs /tmp/c64displaykit-controller
```

The Story 10 runner packs/installs the actual package offline and tests checkout/installed controller copies in Chromium/WebKit at densities 1 and 2. Exact pixels match explicit fresh core rendering; packed frame hashes must also match. Scripted PNG source updates count decodes to prove controls reuse accepted indices. It checks settings/reset/output, current parameters during loading, source replacement/abort/disposal races, owned readback/export snapshots, invalid-input preservation, shared laced mapping, intent versus phase output, deterministic boundary/missed-slot/pause/resume timing, real browser requestAnimationFrame, loop errors, iframe output, and scratch/URL cleanup. report.json records assertions/frame hashes and a separate retained-versus-fresh low-level Canvas diagnostic. No original source/fixture/golden threshold is changed; manual embedding/playback feel remains user-owned. All test servers/browsers close automatically.

## Web Component Verification

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-component.mjs /tmp/c64displaykit-component
```

The Story 11 runner packs/installs the actual package offline and executes checkout/installed component copies in Chromium/WebKit at both densities. It checks optional/duplicate/conflicting registration and SSR imports, attributes/properties, pre-registration property upgrade, lifecycle events/readiness, exact Canvas/core/convenience pixels, real HTTP/CORS/PNG/mapping failures, source replacement, parameter updates during loading, owned PNG exports, accessibility/style hooks, decoder cleanup, prepared/accepted laced playback, removal/reinsertion, and document/base-URI adoption. It starts local fixture/CORS servers, blocks other page requests, and closes all browsers/servers. report.json records frame hashes and expected browser diagnostics. WebKit's diagnostic for the deliberately denied cross-origin fixture is accepted only for that server/path/message; other page errors fail. Decoder cleanup is checked after abort-finally microtasks settle, without permitting a stale commit. Visible artwork/control usability remains user-owned.

## Final Three-Layer Consumer Readiness

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-readiness.mjs /tmp/c64displaykit-readiness
```

The final runner checks exact archive/export/license/dependency inventory, installs the real private package offline, copies only example runtime files into that consumer, and serves installed library modules without consulting checkout library/native/reference/test files. Chromium/WebKit at both densities exercise equivalent default and adjusted pixels/import decisions, editable source mapping/reset/indexed PNG, one-call rendered PNG, component defaults/phase-file intent controls, and failed-upload preservation. Packed/checkout hashes must agree. report.json records engine/package/frame observations; no source/historical threshold is widened. The final gate table lives in docs/IMAGE_IMPORT_STORY_12_VERIFICATION.md. Native/manual interaction and public-release permissions remain separate.

## Known Palette Recognition

Run `PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-known-palettes.mjs /tmp/c64displaykit-known-palettes-browser` from the repository root. It checks Hawkeye, both Iron Lord PNGs, Armalyte, and the three shared captures (54307, 9995178, 233012), and the generated pepto-default swatch in Chromium/WebKit through checkout and an installed package, including exact assignments, every accepted index, indexed PNG round trips, convenience rendering, and web component rendering. The known-palette database ships as generated source; fixture artwork stays outside the runtime archive.
