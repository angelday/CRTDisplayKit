# Testing

Run from the repository root with build products/reports outside the checkout. Native GPU checks require macOS and Metal; browser tooling requires Node.js 22+. Missing Metal or required browser engines fails verification. Builds and automated checks do not replace manual interaction testing.

## Native Suite And CLI

```sh
swift build --scratch-path /tmp/c64displaykit-build -c release
swift test --scratch-path /tmp/c64displaykit-build -c release
cli_bin="$(swift build --scratch-path /tmp/c64displaykit-build -c release --show-bin-path)/c64displaykit"
python3 Verification/CLI/verify_cli.py "$cli_bin" --output-directory /tmp/c64displaykit-cli-check
python3 Verification/CLI/verify_prg.py "$cli_bin" --output-directory /tmp/c64displaykit-prg-check
```

XCTest covers the shared package version, configuration/import/PNG/phases, bitmap cell statistics, hires/multicolor excess, offset and clipped region/pair phase, background validity and estimates, multicolor clash reasons, and CPU/Metal bytes, textures, and sessions. CLI verification checks bitmap cell-fact reports, hires color limits independently of pairing, exact multicolor sidecar JSON and summary output for synthetic cells, both pixel layouts, unchanged rendered pixels, and invalid report arguments. Hardware export tests independently decode Hires and both Multicolor layouts, cover each clash reason and invalid geometry/index input, and execute the literal viewer with an instruction-level CPU harness to check register setup, branch targets, the exact Color RAM copy, and payload preservation. The PRG CLI check decodes every exported pixel, tests eligibility/argument boundaries and transparency/color rejection, and confirms a failed export preserves an existing file. The CPU harness does not emulate VIC-II timing or establish real C64/emulator display behavior; loading and running both modes with different border colors remains a manual check. Use the XCTest result if the auxiliary Swift Testing runner reports zero tests. CLI verification never launches `--preview`; `--reference-executable` optionally compares another binary.

| Comparison | Required result |
|---|---|
| CPU → Pepto captures | Max RGB <= 4; mean <= 0.600 |
| Metal signal → CPU | Exact RGBA |
| Metal presentation → CPU | Max RGB <= 1; mean <= 0.020 |
| Metal scanline presentation → CPU | Max RGB <= 2; mean <= 0.020 |
| Metal textures/sessions → Metal bytes | Exact RGBA |

Goldens use Pepto reference settings, not public defaults, and load through `Bundle.module`. Preserve fixture bytes, thresholds, and frozen answers.

## Independent Native Consumers

Run `swift run --package-path <package> --scratch-path <isolated-directory> -c release <executable>`:

| Package | Executable | Coverage |
|---|---|---|
| `Verification/NativePackageProbe` | `native-package-probe` | Public CPU/Metal/session/resource integration |
| `Verification/PreparedImportProbe` | `prepared-import-probe` | Decode/preparation/metadata/alpha/task transfer |
| `Verification/AcceptedImportProbe` | `accepted-import-probe` | Edits, atomic failures, accepted output/export |
| `Verification/RelatedPhaseProbe` | `related-phase-probe` | Intent, shared mappings, roles, export/task transfer |

Probes use the public product and synthetic data without launching apps.

## Import Baselines And Cross-Language Parity

```sh
node Verification/ImageImportBaseline/check-fixtures.mjs
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
swift run --package-path Verification/BrowserImportParity/Native --scratch-path /tmp/c64displaykit-browser-import-oracle -c release native-import-parity Verification/BrowserImportParity/Fixtures/v1/input.json /tmp/c64displaykit-native-import-current.json
node Verification/BrowserImportParity/check.mjs /tmp/c64displaykit-browser-import-current.json
```

[The frozen baseline](IMPORT_BASELINE.md) characterizes supplied helper behavior. The separate 365-case parity corpus covers current public APIs, including native-decoded pixels, edits/errors, phase policy, and solver ties. The native command writes candidate observations; the Node checker compares browser results with the pinned native corpus. Investigate differences in cases, indices, masks, ordering, or errors; browser PNG decoding is checked separately.

## Browser Data Tests And Setup

```sh
npm ci --prefix JavaScript
npm run build --prefix JavaScript
npm test --prefix JavaScript
npm ci --prefix Verification/Browser/Runner --ignore-scripts
export PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers
node Verification/Browser/Runner/node_modules/playwright/cli.js install chromium webkit
```

Keep that browser-storage environment for all runners below. Playwright and esbuild are pinned development tools; runtime code has no npm dependencies. The Node suite builds the component, checks that former package subpaths are unavailable, and checks that both bundle formats carry the package version in their banner and on the registered element. Checks use full headless Chromium and Playwright WebKit at device pixel ratios 1 and 2. WebKit automation does not establish shipping Safari behavior.

## Canvas Source And Historical Checks

```sh
node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-verification
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-browser-verification/summary.json source
node Verification/Browser/Runner/check-summary.mjs /tmp/c64displaykit-browser-verification/summary.json
```

Full acceptance requires exact original/public/lifecycle parity plus historical limits. `run.mjs <report-directory> --source-only` selects the smaller source gate while retaining historical measurements. An optional `chromium`/`webkit` argument records incomplete engine coverage. Runners manage loopback servers, block external page requests, and retain engine/allocation/difference evidence.

For diagnostics, `node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-report.json 8765` serves `Verification/Browser/core.html` (core) and `renderer.html` (public API). `?mode=cpu`/`?mode=drawing` applies identical allocation hints to port/original. Validate with `node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-report.json`; stop the server afterward.

## Browser Compatibility

The October 9, 2026 reference used Chromium 151.0.7922.34 and WebKit 26.5 at both densities. Source parity was exact; WebKit historical output was exact. Four Chromium source/public → historical pairs exceeded the unchanged max limit by one level:

| Historical pair | Max RGB | Mean RGB |
|---|---:|---:|
| Strikeforce signal | 5 | 0.084052 |
| Strikeforce 900x598 | 5 | 0.087984 |
| Deus Ex Machina Intro signal | 5 | 0.437984 |
| Deus Ex Machina Intro 900x598 | 5 | 0.424252 |

Historical limits remain max <= 4, mean <= 0.600, and exact alpha. Chroma Stress passed. The unchanged original produced the same Chromium differences: this accepted engine limitation still makes the strict historical gate fail. It does not cover new/larger differences, mean/alpha failures, new fixtures/settings, or source-parity regressions. [Architecture](ARCHITECTURE.md#canvas-allocation-and-readback) explains allocation/readback sensitivity.

## Browser Integration Runners

Run `node Verification/Browser/Runner/<runner> /tmp/<report-directory>` with the configured browser-storage environment. Component and palette runners compare source with the installed single-module package; the example runner compares the local build with the installed bundle and verifies that the page loads no source modules. All runners clean up their servers and browsers. Lower-layer runners exercise internal implementation code in the checkout; those modules are no longer public package entries.

| Runner | Coverage |
|---|---|
| `verify-geometry.mjs` | Corrected/square geometry against the original renderer, variable/odd/degenerate sizes, and oversized-output preservation |
| `verify-import-core.mjs` | Internal native/browser data parity, ownership, mappings, errors |
| `verify-png.mjs` | Preflight/actual decoding, alpha, export, cancellation cleanup |
| `verify-convenience.mjs` | Internal image → Canvas helper, supplied output, cancellation, snapshots |
| `verify-controller.mjs` | Settings/replacement, cached phases/timing, Pixels palette controls against the original generator, shared aspect correction, nearest-neighbor previews, scaling/defaults, rendered/indexed export geometry, limit preservation, disposal |
| `verify-component.mjs` | Registration/SSR, still/phase URLs, alignment, attributes/events, `2x`/`3x` scaling, shared aspect correction, mode-switch geometry, and default reset in both modes, PNG geometry, HTTP/CORS, accessibility, connection/adoption |
| `verify-example.mjs` | Palette comparison rows with input/default CRT rendering and static palette swatches at 2x, inline RGB inputs, exact 2x/3x still and phase/intent outputs, three aligned sliders/glyphs/reset, checkout/installed parity, code aligned with each output image's top on the right on desktop and stacked on mobile |
| `verify-known-palettes.mjs` | Confirmed PNG indices, round trips, internal reference/component frames |

Palette data tests independently check upstream hashes/index order. Swift exhausts all nonempty subsets; Node checks full palettes, singletons, every pair, missing-color subsets, and reversed order. Monochrome subsets containing collided identities must reject recognition. PNG runners retain decoder differences; raw core parity uses identical bytes. Odd/one-column/one-row geometry is a project extension. The component CORS test permits only its scoped expected WebKit diagnostic; other page errors fail.

## Reference And Manual Checks

The user verifies the example's RGB inputs, laced playback alongside static reconstructed intent, live controls/reset, input/output order, code placement beside images, mode switching with aspect correction enabled/disabled, and narrow-screen layout in shipping Safari. Automated browser checks do not establish physical PAL refresh.
