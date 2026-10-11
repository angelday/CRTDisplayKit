# Testing

Run commands from the C64DisplayKit repository root. Write build products and reports outside the checkout. Use macOS with Metal for native GPU checks and Node.js 22 or later for browser tooling. Build/test success is separate from manual application/example interaction testing.

## Native Suite And CLI

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift test --scratch-path /tmp/c64displaykit-agent-build -c release
cli_bin=$(swift build --scratch-path /tmp/c64displaykit-agent-build -c release --show-bin-path)/c64displaykit
python3 Verification/CLI/verify_cli.py "$cli_bin" --output-directory /tmp/c64displaykit-cli-check
```

XCTest covers model/configuration/import/PNG/phase behavior and CPU/Metal signal, presentation, textures, and sessions. GPU checks require Metal and fail when it is unavailable. A separate negative test covers the unavailable-device error. The auxiliary Swift Testing runner may report zero tests; use the XCTest result as the suite result. The CLI checker never launches --preview; --reference-executable optionally compares a supplied reference binary.

| Comparison | Required result |
|---|---|
| CPU → Pepto captures | Maximum RGB difference <= 4; mean <= 0.600 |
| Metal signal → CPU | Exact RGBA |
| Metal presentation → CPU | Maximum RGB difference <= 1; mean <= 0.020 |
| Metal scanline presentation → CPU | Maximum RGB difference <= 2; mean <= 0.020 |
| Metal textures/sessions → Metal byte output | Exact RGBA |

Golden captures use the explicit Pepto reference settings, not the public defaults. Tests resolve resources through Bundle.module. [Provenance](PROVENANCE.md#fixtures-and-example-assets) identifies credits, hashes, and permission status.

## Independent Native Consumers

Each probe is a standalone Swift package using only the public product and synthetic data. Run swift run --package-path <path> --scratch-path <isolated-directory> -c release <executable>:

| Package path | Executable | Coverage |
|---|---|---|
| Verification/NativePackageProbe | native-package-probe | CPU/Metal rendering, textures, session updates, package resources, import/PNG/palette |
| Verification/PreparedImportProbe | prepared-import-probe | Decoding/preparation, metadata/alpha/geometry, noncanonical proposal, task transfer |
| Verification/AcceptedImportProbe | accepted-import-probe | Mapping edits/reset/atomic failure, accepted preview/indexed export, renderer input |
| Verification/RelatedPhaseProbe | related-phase-probe | Intent reconstruction, shared phase-only mapping, roles, PNG, renderer input, task transfer |

They verify data/resource consumption without launching applications. Native app builds must use separate derived data; consumer owners verify UI, camera, controls, phase timing, and exports in their own applications.

## Import Baselines And Cross-Language Parity

```sh
node Verification/ImageImportBaseline/check-fixtures.mjs
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
swift run --package-path Verification/BrowserImportParity/Native --scratch-path /tmp/c64displaykit-browser-import-oracle -c release native-import-parity Verification/BrowserImportParity/Fixtures/v1/input.json /tmp/c64displaykit-native-import-current.json
node Verification/BrowserImportParity/check.mjs /tmp/c64displaykit-browser-import-current.json
```

The first capture freezes supplied helper behavior; the second corpus checks current public Swift/browser APIs using identical data. They are different oracles. The parity corpus includes 365 observations with actual native-decoded rasters, edits/errors/phase policy, and deterministic palettes. Missing/extra cases and changed indices/masks/order/error payloads fail exactly. Actual browser PNG decoder differences are checked separately. [Import baseline format](IMPORT_BASELINE.md) documents the frozen schema, deliberate corrections, capture/update policy, and native decoder evidence.

## Browser Data Tests And Setup

```sh
node --test Browser/test/*.test.js
npm ci --prefix Verification/Browser/Runner --ignore-scripts
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/node_modules/playwright/cli.js install chromium webkit
```

The runtime has no npm dependencies. Playwright is test-only and pinned by Verification/Browser/Runner/package-lock.json. Keep the same browser-storage path for installation and execution. Full headless Chromium and Playwright WebKit are tested at device pixel ratios 1 and 2; WebKit automation does not prove shipping Safari behavior. Missing engines are failures, not silently skipped coverage.

## Canvas Source And Historical Checks

```sh
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-verification
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-browser-verification/summary.json source
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-browser-verification/summary.json
```

The full command requires exact original/public API/lifecycle parity and historical limits. --source-only explicitly selects the smaller source gate while retaining historical measurements; it is not full golden acceptance. An optional chromium or webkit argument selects one engine and records incomplete required-engine coverage. The runner creates/cleans a loopback server and browsers, blocks external page requests, and records engine versions, allocation/readback mode, and differences. Historical/source checks retain separate results.

For internal diagnostics, node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-report.json 8765 serves Verification/Browser/story2.html (core) and story3.html (public API). Check the report with node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-report.json and stop the server with Ctrl+C. ?mode=cpu and ?mode=drawing apply allocation hints identically to original and port. Story numbers here are existing harness filenames, not a development plan.

## Browser Compatibility

The October 9, 2026 reference run used full Chromium 151.0.7922.34 and WebKit 26.5 at both densities. Original/public source parity was exact; WebKit matched all historical captures exactly. Four Chromium original/public → historical pairs exceeded the unchanged maximum limit by one level:

| Historical pair | Maximum RGB difference | Mean RGB difference |
|---|---:|---:|
| Strikeforce signal RGB | 5 | 0.084052 |
| Strikeforce 900x598 | 5 | 0.087984 |
| Deus Ex Machina Intro signal RGB | 5 | 0.437984 |
| Deus Ex Machina Intro 900x598 | 5 | 0.424252 |

The historical limits remain maximum <= 4, mean <= 0.600, and exact alpha. Chroma Stress stayed within them. The unchanged original produced the same Chromium differences. This is an accepted engine compatibility limitation; the strict command still reports failure. Acceptance does not cover new/larger differences, mean/alpha failures, new fixtures/settings, or source-parity regressions. Keep fixture bytes and thresholds intact and investigate any changed observations. Context allocation/readback history affects Canvas interpolation; see [Architecture](ARCHITECTURE.md#canvas-allocation-and-readback).

## Browser Integration Runners

Use PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/<runner> /tmp/<report-directory>. Each runner uses real engines, retains relevant checkout/installed-package comparisons, and cleans its temporary servers/browsers.

| Runner | Use when changing |
|---|---|
| verify-drop.mjs | Single/pair drops, strict palette equality, alignment/order, failure preservation, live controls, PNG downloads, responsive layout |
| verify-geometry.mjs | Variable/odd/degenerate geometry, oversized-output preservation; even-width source comparison |
| verify-import-core.mjs | Current native/browser data parity, ownership, mappings, errors |
| verify-png.mjs | Actual PNG preflight/decoding, decoder differences, alpha, indexed/rendered exports, abort cleanup |
| verify-convenience.mjs | Image → Canvas, reviewed inputs, supplied-canvas preservation, cancellation, snapshots |
| verify-controller.mjs | Settings/source replacement, retained indices, laced timing/frames, exports, disposal |
| verify-component.mjs | Registration/SSR, attributes, readiness/events, HTTP/CORS, styles/accessibility, adoption/connection cleanup |
| verify-example.mjs | Display lab selection/drop, controls, uploads, errors, exports, packed-consumer frames |
| verify-readiness.mjs | Three independent examples, src-only defaults, installed archive/exports/license inventory, cross-layer equivalence |
| verify-known-palettes.mjs | Confirmed fixtures, every accepted index, PNG round trips, convenience/component rendering |

Odd-width and one-column/one-row geometry are project extensions checked separately; supplying geometry globals to the original does not change archived function bodies. Import-core parity uses shared raw bytes, while PNG tests record actual decoding differences. The component's intentionally denied CORS fixture has a narrowly scoped expected WebKit diagnostic; unexpected page errors fail.

## Reference And Manual Checks

Scripts/pepto-colodore-capture-selected.js captures the selected original-site VIC-II image; Scripts/colodore-inject-chroma-stress.js supplies synthetic input. Their headers describe the DevTools workflow. Preserve raw captures/settings and record provenance; helper syntax checks do not verify a capture.

For native lab/browser examples, exercise chosen artwork, settings/revisions/output geometry, source/rendered comparison, laced pause/resume and replacement, errors, teardown, and saved files. Automated pixels/builds do not establish interaction quality or physical PAL refresh. No package publication or permissions clearance is implied by any test result.
