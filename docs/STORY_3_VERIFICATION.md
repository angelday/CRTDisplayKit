# Story 3 Verification

Date: October 9, 2026. Status: independent renderer verification acceptance gates passed. All 23 XCTest cases passed in Debug and in Release from an isolated copy, with zero skips. Manual consumer behavior was not tested by the agent.

## Starting State

- Repository: `C64DisplayKit`, clean at commit `747b22d`, the native library story.
- Supplied test/reference materials: revision `bfa4860bea1d739fed7fdf4ef5b7732c56b331ea`.
- Toolchain: Apple Swift 6.4, Xcode 27.0 (27A266a), Apple Silicon macOS host with Apple M1 GPU.
- Existing changes in the authorized consumer checkout were preserved.

## Delivered

The package now has a `C64DisplayKitTests` target with 23 established XCTest cases and twelve PNG resources: nine Colodore golden inputs/captures and three import samples. The test target copies its Resources directory into a separate bundle; tests use `Bundle.module` rather than source-checkout paths. Fixture images are not library runtime resources.

The [fixture manifest](FIXTURE_MANIFEST.json) records source revision, test-source hash, each image's exact source/package path, dimensions, byte count, SHA-256, credit, role, reference settings, and unresolved permission information. All twelve images match the supplied source bytes. No unused logical-source PNGs were copied.

Test changes are limited to SPDX/copyright headers, independent suite/default-test names, package-owned fixture lookup, a generalized palette comment, and failures instead of the three formerly skippable Metal/queue guards. The 23 test cases retain their comparison inputs, settings, assertions, and acceptance bounds. Production renderer source and shaders were not changed.

## Package-Owned Suite

Run from the package checkout:

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build
```

The Debug build and run exited successfully. XCTest reported 23 tests with zero failures, and all 23 individual pass events were checked. No tests were skipped. Five tests executed GPU rendering: signal, presentation, texture, session settings updates, and accepted import mapping through Metal. A sixth Metal-related test deliberately supplies no device and verifies the unavailable-backend error.

The auxiliary Swift Testing runner reports zero tests because this suite uses XCTest. That trailing line is not the golden-suite result.

## Preserved Comparisons

| Coverage | Acceptance retained |
|---|---|
| CPU signal and 900x598 presentation → Pepto captures for three fixtures | Maximum RGB channel difference <= 4; mean <= 0.600 |
| Metal signal → CPU, ten effect combinations across three fixtures | Exact RGBA bytes |
| Metal 900x598 presentation → CPU, four settings cases across three fixtures | Maximum <= 1 without scanlines or <= 2 with scanlines; mean <= 0.020 |
| Texture and session output → Metal byte renderer | Exact RGBA bytes |
| Session calibration change and restoration | Exact matches to freshly rendered default/changed settings |
| Accepted import mapping → Metal 2x output and live session | Established scanline tolerance against CPU; exact session/byte match |
| Public defaults, output geometry, 2x/3x scanline cadence | Existing assertions unchanged |
| Import/mapping, partial-alpha rejection, binary masks, indexed PNG structure/data | Existing assertions unchanged |

Pepto fixture settings remain explicit: 50/100/50 calibration, Hanover bars on, subsampling and delay on, U-only delay, normal VIC-II revision, and presentation scanlines on. Public defaults retain Hanover bars off and full-chroma delay. The suite does not substitute public defaults for captured-reference settings.

## Isolated Release Run

A second copy contained only Package.swift, Sources, and Tests, including the twelve fixture PNGs. It was built with fresh scratch storage and executed from `/private/tmp`, without consumer source or frameworks. Its Release suite also passed all 23 XCTest cases with zero failures and zero skips.

To reproduce from the package checkout:

```sh
verification_root="$(mktemp -d /tmp/c64displaykit-verification.XXXXXX)"
mkdir -p "$verification_root/C64DisplayKit"
cp Package.swift "$verification_root/C64DisplayKit/"
cp -R Sources Tests "$verification_root/C64DisplayKit/"
cd /tmp
swift test --package-path "$verification_root/C64DisplayKit" \
  --scratch-path "$verification_root/build" \
  -c release
```

The actual isolated run used `/tmp/c64displaykit-isolated-tests-build` for scratch storage. This verifies package-owned test fixtures and shader loading on the current host. It is not a cross-device parity or performance claim.

## Fixture Provenance

Credits for Strikeforce (Prowler, 2014) and Deus Ex Machina Intro (DeeKay, 2000) were checked against Pepto's published images.js metadata. The manifest records the metadata URL, check date, inspected fields, and downloaded file hash. No website JavaScript or embedded image collection was added to the package.

Chroma Stress retains its supplied synthetic-fixture credit. The three import samples' original URLs and individual artists remain unknown; the supplied filenames identify two Iron Lord scenes and one numeric sample. The [fixture notes](FIXTURES.md) distinguish those unresolved records from established credits. No image was relabeled with the code license, no author was contacted, and no material was published.

## Consumer And Source Checks

A consuming application's signed Release build succeeded with isolated derived data. It still uses its existing implementation; the dependency switch remains Story 5. No consumer files, project settings, version settings, or existing uncommitted work changed. Detailed consumer commands and repository paths stay in the consumer's context.

The package's existing generic Metal byte-upload compiler warning remains as recorded in Story 2. There were no test or compile errors to repair. Production Sources were checked against the starting package state and remained unchanged.

Local outputs are retained in `/tmp/c64displaykit-story3-tests.log`, `/tmp/c64displaykit-story3-isolated-tests.log`, and `/tmp/c64displaykit-story3-consumer-build.log`. These are temporary session evidence, not package resources. No content was staged, committed, or pushed by the agent.

## Remaining User Checks And Next Gate

No manual native-app testing was performed. The unchanged consumer's startup and display/raw-pixel switching remain user checks; the package integration checklist belongs to Story 5.

Story 4 adds the CLI, reusable configuration, native lab, and renderer documentation/tools as package consumers. The browser renderer and VICE remain deferred.
