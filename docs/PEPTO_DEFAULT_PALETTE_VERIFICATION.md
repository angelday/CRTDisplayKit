# Canonical Default Palette Verification

October 11, 2026. Status: implementation and automated checks passed. The user requested the canonical Pepto/Colodore default palette in the shared catalog. Its source RGB values and indices already belonged to the library's public canonical contract; pepto-default now registers them explicitly. The duplicate check found no existing complete profile, fourteen new catalog RGB assignments, shared black/white identities, and no conflicts.

## Delivered

A project-generated 16x1 indexed swatch and minimal observed/expected record exercise the default alongside the other palette fixtures. The PNG is encoded by the public indexed encoder, using indices 0...15 in order. No third-party artwork is added. The generator validates this named profile against CANONICAL_PALETTE; native/browser tests compare it with the public canonical values and preserve alreadyCanonical status for exact decoded canonical input. No source validation, renderer, settings, existing canonical shortcut, or consuming-application UI is changed.

## Automated Results

| Check | Result |
|---|---|
| Catalog/generation | Default RGB values match the public contract; --check and duplicate checks pass. |
| Node suite | 60 tests passed, zero failures/skips. |
| Native suite | 73 XCTest cases passed, zero failures/skips, including unchanged renderer/Metal goldens. |
| Registered subsets | All 262,139 nonempty subsets of the five profiles preserve their identities in Swift and JavaScript, including reversed source order. |
| Original PNGs and default swatch | All eight fixtures pass expected mappings and accepted pixels; canonical/default fast-path status remains intact. |
| Browser/package | Chromium/WebKit, checkout and installed package: 40 assertions per run pass for assignment, indexed export, convenience rendering, and component rendering. |
| Frozen corpus | All 365 existing import observations retain exact Node/browser/installed agreement; native package baselines also pass unchanged. |
| Release library/CLI | Build passed in isolated scratch storage. |
| Native consumer | Isolated Release build passed; no app launch or manual UI test. |

Existing expectations and renderer thresholds were not rewritten. No new original-source/historical browser run was required for catalog data; the known Chromium historical limitation remains separately recorded. All verification browsers and temporary servers closed after completion. No Git staging/commit or publication occurred.

## Reproduce

From the repository root:

```sh
node Scripts/check-known-palette.mjs Tests/C64DisplayKitTests/Resources/PaletteMappings/pepto-default.json
node Scripts/generate-known-palettes.mjs --check
node --test Browser/test/*.test.js
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-known-palettes.mjs /tmp/c64displaykit-pepto-default-browser
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-pepto-default-core
```

Logs: /tmp/c64displaykit-pepto-default-node.log, /tmp/c64displaykit-pepto-default-native.log, and /tmp/c64displaykit-pepto-default-release.log. Browser report.json files are in the corresponding output directories above.

## Consumer Follow-Up

The catalog addition does not expose recognition provenance or change a consumer's review policy. A proposed follow-up is a public preparation result identifying canonical, known-palette, or inferred mapping, based on the actual matching path. Consumers could then choose automatic acceptance, review indicators, and on-demand correction without inspecting RGB tables or PNG declarations themselves. Original source and accepted assignments must remain available to reopen review; edited mappings should be distinguished from initial proposals. That API/UI work is not implemented here.
