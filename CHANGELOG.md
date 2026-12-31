# Changelog

CRTDisplayKit has one version for the Swift package, the command-line tool, the JavaScript engine, and the C++ code. Before 1.0, a new minor version can need changes in your app, and a patch version does not.

## Unreleased

### Changed

- The VICE renderer now follows VICE 3.11 instead of 3.10. VICE's PAL CRT emulation is the same in both, so pictures and the canonical palette don't change.

## 0.4.0

The first tagged version. The number was 0.3.0 before it, across commits that differ; this lists what changed since the last of them.

### Added

- A picture's kind can be named wherever it is loaded, instead of being decided by its colors: `CRTPicture(data:kind:)` in Swift, `decodePNGPicture(data, kind)` in C++, `setImage(input, { kind })` in JavaScript, and `--kind c64|rgb` in the command-line tool, where `--full-color` still means `--kind rgb`.
- `CRTRenderer.vice()` and `CRTRenderer.crtGeomDeluxe()` in Swift, for either renderer at its defaults.
- The CMake targets `crtdisplaykit::crtdisplaykit` and `crtdisplaykit::vulkan`.
- `metal-viewer`, the Swift example, shows pictures in their own colors and draws with CRT-Geom Deluxe as well as VICE.

### Changed

- A CMake project that adds `Cpp/` gets only the libraries. `CRTDISPLAYKIT_CLI`, `CRTDISPLAYKIT_TESTS`, and `CRTDISPLAYKIT_VIEWER` turn on the command-line tool, the tests, and the viewer.
- The C++ libraries ask for C++20 themselves, and with MSVC use the runtime the project that adds them chose.

### Removed

- The proof-of-concept macOS app for the VICE renderer.
