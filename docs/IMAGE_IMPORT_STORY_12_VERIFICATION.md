# Image Import Story 12: Three-Layer Consumer Readiness

October 10, 2026. Status: all twelve import/display implementation stories and their automated gates are complete, retaining the explicitly accepted Chromium historical limitation. Native/browser manual acceptance remains user-owned. No app was launched, package published, source relicensed, or Git commit made by the agent. The pending src-only follow-up is included in this working-tree change.

## Delivered Examples And Integration

The shared example server now exposes /Examples/Browser/Core/, /Convenience/, and /Component/, with links from the existing lab. [The example guide](../Examples/Browser/README.md) documents setup, copying and public imports. Core demonstrates prepare → edit/reset mapping → accept → canonical preview/render/indexed export. Convenience demonstrates PNG → renderColodore → Canvas, explicit parameter rerender and rendered export. Component starts with only src and adds page-owned file/settings/mode/pause/export controls plus related phase-file preparation. The component/controller owns playback; no page frame loop is written. UI-only shared code handles status/errors/download URLs, and all image decisions/encoding/rendering remain in the library.

The new sample is the project-owned Night drive generator at 320x200 with a one-level clamped RGB shift, producing a noncanonical truecolor PNG through the public encoder. This makes mapping review useful without adding source identities or external artwork. Pages also accept local PNGs with the existing sixteen-visible-color/binary-alpha rules. The PNG is an example asset, not a library/test/source fixture. The generator, code and asset hashes are recorded in [the readiness source manifest](IMAGE_IMPORT_READINESS_SOURCE_MANIFEST.json); the expanded example inventory is [BROWSER_EXAMPLE_MANIFEST.json](BROWSER_EXAMPLE_MANIFEST.json).

The lab now consumes createColodoreDisplay for retained accepted indices, render updates, owned readback/indexed export, and disposal. It retains its original decoded-color Source comparison, file controls/labels, calibration profiles, settings JSON, geometry labels, and download naming. Source preparation uses public PNG/core APIs; publication of metadata follows a successful controller source commit. Revision/abort guards still protect the page's Source and filename state. The UI's coalesced control callback is canceled on teardown. No private mapper/codec, native path dependency, or original-site resource is introduced.

## Installed Three-Layer Convergence

Chromium 151.0.7922.34 and WebKit 26.5 pass twenty-two independent-example assertions and eight recorded frame hashes per checkout/installed run at device pixel ratios 1 and 2. All eight runs pass. The runner installs the actual local archive offline and copies only example runtime HTML/JS/CSS/owned PNG files into an independent consumer. Installed-page module requests resolve solely to node_modules; no checkout browser library, native code, app bundle, original HTML, test fixture or live reference website is read by that consumer at runtime. Verification-only upload inputs remain test data supplied by the harness.

Core, convenience and component agree on the sample's source colors, accepted mappings and complete index plane. Their default 900x598 Canvas pixels agree exactly. Brightness-adjusted component/convenience pixels also agree. Edited core assignments match the public accepted mapping render; Reset restores its original pixels and indexed export reopens with the exact canonical preview. Convenience rendered export reopens with the exact visible frame. Component src-only defaults remain explicit, Pixels retains natural dimensions, and its local phase-file UI reconstructs intent through the public related-phase APIs. All three examples preserve their valid picture after a seventeen-color upload fails. Packed/checkout frame hashes agree for every recorded frame. Delayed initial sample downloads cannot override newer user-selected PNGs in the core and convenience pages.

The archive has exactly eighteen intentional source/README/license/notice files and seven exports: default, contract, import, png, convenience, controller, component. It is private, has no runtime dependencies, and retains SEE LICENSE IN NOTICE.md rather than applying the project grant to original-derived source. The independent Node consumer imports the actual core/convenience/component entries without DOM, accepts known canonical data, and preserves SSR-safe component import. No examples, artwork, original oracle, verification code, browser binaries or native resources enter the archive.

## Final Automated And Manual Gates

| Gate | Result | Evidence/limit |
|---|---|---|
| Node contract/import/PNG/controller/component/source tests | Passed: 51 tests, zero skips | Data/SSR/ownership validation; does not replace Canvas checks. |
| Native/browser shared import core | Passed: 365 exact cases | Node, Chromium, WebKit and installed archive. |
| Real PNG adapters/exports | Passed: 98 assertions per engine | Seventeen pinned synthetic files; source/export decisions and cleanup. Native/browser decode variation remains separately recorded. |
| One-shot image → Canvas | Passed: 108 assertions/71 exact frames per matrix run | Both engines, both densities, checkout/installed. |
| Managed controller/laced lifecycle | Passed: 201 assertions/35 exact frames per run | Full-size output, cached phases, races, pause/modes, exports and cleanup. |
| Web component plus src-only follow-up | Passed: 99 assertions/24 exact frames per run | Attributes, transport/errors, laced lifecycle, adoption, optional registration and SSR. |
| Managed lab and packed renderer | Passed: 19 assertions and five packed frames per engine | PNG selection/drop, parameter/configuration/export and failed/superseded source behavior. |
| Independent three-layer examples/package inventory | Passed: 22 assertions/eight frames per run | Exact decisions/default/adjusted pixels, edits/exports, phase-file UI and failed-input preservation. |
| Original Canvas source/API parity | Passed, complete engine/density coverage | Unchanged original/source hashes and allocation modes. |
| Strict historical PNG comparison | WebKit exact; Chromium retains four failures | Maximum 5 versus unchanged limit 4. Project compatibility accepted earlier; strict numerical result remains failed for Chromium. |
| Native XCTest renderer/import/configuration/PNG/phase suite | Passed: 66 tests, zero skips | Includes five positive Metal execution cases. |
| Standalone native library/CLI Release build | Passed | Isolated build storage; no UI launch. |
| Native consumer Release compilation | Passed | Commands/logs stay in its checkout; this is compilation evidence only. |
| Native review/export/display/laced interactions | User checks pending | Exercise consuming UI; compilation is not runtime acceptance. |
| Browser examples/component controls/styles/artwork/export feel | User checks pending | Personal PNGs, responsive layout, mapping swaps, errors, replacement, phase timing and saved files. |
| Publication/original-source distribution rights | Not performed | Package remains private; existing original-source terms/fixture credits and required clearance remain recorded. |

All browser regression matrices keep the original renderer, runtime APIs, source fixtures and thresholds unchanged. The accepted Chromium capture variation does not authorize future source-parity or larger historical differences. WebKit's expected denied-CORS page diagnostic remains restricted to the component harness's exact fixture/server/message; other page errors fail. The readiness harness initially paired different-size phase fixtures; it now uses equal-size valid fixtures and checks the resulting public pair. No production validation was loosened.

## Reproduction And Records

```sh
node --test Browser/test/*.test.js
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-readiness.mjs /tmp/c64displaykit-readiness
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-example.mjs /tmp/c64displaykit-browser-example-check
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-png.mjs /tmp/c64displaykit-png-adapters
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-convenience.mjs /tmp/c64displaykit-convenience
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-controller.mjs /tmp/c64displaykit-controller
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-component.mjs /tmp/c64displaykit-component
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/run.mjs /tmp/c64displaykit-browser-source-check --source-only
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

Reports: /tmp/c64displaykit-import-story12-readiness/report.json, /tmp/c64displaykit-import-story12-example/example-verification.json, /tmp/c64displaykit-import-story12-core/report.json, /tmp/c64displaykit-import-story12-png/report.json, /tmp/c64displaykit-import-story12-convenience/report.json, /tmp/c64displaykit-import-story12-controller/report.json, /tmp/c64displaykit-import-story12-component/report.json, /tmp/c64displaykit-import-story12-renderer/summary.json. Logs: /tmp/c64displaykit-import-story12-node-tests.log, /tmp/c64displaykit-import-story12-native-tests.log, /tmp/c64displaykit-import-story12-build.log. All ephemeral servers/browsers close automatically; no persistent server is left running.

[The source manifest](IMAGE_IMPORT_READINESS_SOURCE_MANIFEST.json) records unchanged runtime/renderer/fixture boundaries, new project-owned example code/asset and lab/server adaptations. Prior story manifests retain historical evidence, with the src-only harness follow-up already recorded separately. No staging/commit/push/publication or author contact occurs. Native versioning and source ownership remain unchanged.

## User Paths To Exercise

Run or restart node Examples/Browser/serve.mjs from the C64DisplayKit repository root. Visit http://127.0.0.1:8765/Examples/Browser/Core/ to edit occupied/unused C64 targets, Reset, and save/reopen indexed PNG. Use /Convenience/ for a chosen PNG/default or adjusted render and saved rendered image. Use /Component/ for src defaults, local file replacement, Pixels/Display, phase A/B files, pause/resume, rendered/indexed exports, and remove/reinsert behavior in an embedding page. The lab remains at /Examples/Browser/ for original-color Source comparison and live calibration/settings JSON. Try variable dimensions, opaque/binary-transparent PNGs, partial alpha and excess-color errors, and rapid replacement. Stop the user-started server with Ctrl+C. Native review/palette/display/laced/export paths remain the consumer's manual checks.
