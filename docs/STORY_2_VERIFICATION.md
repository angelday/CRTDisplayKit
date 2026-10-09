# Story 2 Verification

Date: October 9, 2026. Status: native library acceptance gates passed. The package executes CPU and Metal rendering independently; the fixture golden suite still belongs to Story 3, and manual consumer behavior has not been tested by the agent.

## Starting State

- Repository: `C64DisplayKit`, clean at commit `352a92a`, the Story 1 foundation.
- Supplied native implementation: revision `bfa4860bea1d739fed7fdf4ef5b7732c56b331ea`.
- Toolchain: Apple Swift 6.4, Xcode 27.0 (27A266a), Apple Silicon macOS host with Apple M1 GPU.
- No unrelated package changes were present. Existing changes in the authorized consumer checkout were preserved.

## Delivered

The package now includes the public contract, CPU reference adapter, Colodore palette and indexed-image implementation, import analysis/mapping, indexed PNG encoder, Metal renderer, reusable Metal sessions, and shader resource. The empty source-module placeholder was removed. The library remains one `C64DisplayKit` product with the same public declarations and defaults.

The [native source manifest](NATIVE_SOURCE_MANIFEST.json) records all eight supplied paths, source hashes, and packaging changes. All eight supplied files matched their recorded source revision before copying. No file-level copyright/license notices were present to remove; the new files carry GPL-2.0-or-later SPDX and copyright headers. Seven implementation bodies, including the shaders, are otherwise byte-for-byte unchanged. The Metal renderer changes only its default bundle lookup and shader-library loading; its public declarations, render passes, and session behavior are retained.

Pepto JavaScript, artwork fixtures, CLI, and native lab were not copied. No consumer source, project configuration, dependency, or version setting changed. No content was staged, committed, or pushed by the agent.

## Shader Packaging

An initial attempt to process the Metal source at package build time failed because SwiftPM's build engine could not discover the installed optional Metal toolchain. The reference Xcode build found the mounted toolchain and compiled the same source successfully. The package now copies shader source into its resource bundle and uses Metal's source compilation at renderer initialization.

The default renderer resolves `Bundle.module`; a caller-supplied bundle with `default.metallib` still uses that compiled library. Source compilation happens when creating a renderer and its pipelines are reused during rendering. The package does not depend on an app/framework bundle, an external shader path, or a command-line Metal compiler.

## Package Build

Run from the package checkout:

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

The final build exited successfully and reported `Build complete!`. It included the package-owned shader resource. An inherited compiler warning remains in the generic Metal byte-upload helper about forming an UnsafeRawPointer to a generic value; the reference build emits the same warning. That helper was not changed in this story, and the successful build is not described as warning-free.

## Separate Consumer Probe

Run from the package checkout:

```sh
swift run --package-path Verification/NativePackageProbe \
  --scratch-path /tmp/c64displaykit-probe-build \
  -c release native-package-probe
```

The separate executable package imports only the public `C64DisplayKit` product. It uses a generated 320x200 raster containing all 16 canonical indices and does not load artwork or reference images. The probe requires Metal and executed on Apple M1; no checks were skipped.

| Probe check | Result |
|---|---|
| Source-sized signal RGB against CPU | Exact bytes; maximum 0, mean 0.000000 |
| 900x598 presentation without scanlines against CPU | Maximum 1, mean 0.002905; limits 1 / 0.020 |
| 900x598 presentation with scanlines against CPU | Maximum 1, mean 0.002549; limits 2 / 0.020 |
| Texture output against byte renderer | Exact bytes |
| Session initial render, image/settings update, and restoration at 600x399 | Exact bytes against fresh Metal renders |
| Canonical RGBA import | Reproduced the indexed input |
| Indexed PNG and calibrated palette APIs | Valid PNG signature and 16 palette entries |

Successful presentation with scanlines exercises all four shader pipelines. Session updates include changed calibration, Hanover bars, U-only delay, and the first chip revision, with command completion before changing shared resources. The import/PNG/palette checks establish API integration, not exhaustive encoder or mapping correctness.

## Isolation Check

A second copy contained only this package's manifest, Sources directory, and Verification directory, under a temporary folder named `c64displaykit`. The same probe was built with fresh scratch storage and run from an unrelated working directory. It passed with the same comparison results, without any consuming application source or framework.

To reproduce from the package checkout:

```sh
probe_root="$(mktemp -d /tmp/c64displaykit-isolation.XXXXXX)"
mkdir -p "$probe_root/C64DisplayKit"
cp Package.swift "$probe_root/C64DisplayKit/"
cp -R Sources Verification "$probe_root/C64DisplayKit/"
cd /tmp
swift run --package-path "$probe_root/C64DisplayKit/Verification/NativePackageProbe" \
  --scratch-path "$probe_root/build" \
  -c release native-package-probe
```

The actual run used separate scratch storage at `/tmp/c64displaykit-isolated-probe-build`. This proves resource/API independence on the current host; it does not establish distribution relocation behavior on other Macs.

## Reference And Consumer Checks

The established reference suite passed all 23 tests, including CPU/Pepto signal/presentation comparisons, Metal signal/presentation/texture/session comparisons, scanline cadence, import/mapping, and indexed PNG checks. This suite ran against the supplied reference implementation; it was not silently substituted for a package-owned golden suite.

A consuming application's signed Release build also succeeded using its existing implementation and isolated derived data. The consumer is not linked to this package yet, and its existing uncommitted changes were preserved. Consumer-specific commands and repository paths remain outside this project's documentation.

The package/reference/consumer checks were run with the toolchain-cache and signing access required on this host. No signing settings were changed. Temporary outputs remain under `/tmp/c64displaykit-story2-*.log` for this session and are not package resources.

## Limits And User Checks

No native app was launched for manual UI testing by the agent. The user can confirm the unchanged consumer's startup and basic display/raw-pixel switching. Package integration and broader runtime testing are reserved for Story 5.

The synthetic probe is not fixture parity coverage or a performance benchmark. Shader source compilation introduces initialization work; it is not repeated per session frame. All original platform-specific compatibility helpers remain available, and no additional platform support is claimed.

## Next Gate

Story 3 makes the golden suite and its credited fixture data package-owned and independently runnable, preserving the established bounds. CLI and lab work remain deferred to Story 4, and consuming application dependency changes to Story 5.
