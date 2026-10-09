# Changelog

## Unreleased

### Added

- Established the C64DisplayKit Swift package under GPL-2.0-or-later.
- Render canonical C64 color indices to RGBA with the CPU reference or Metal renderer. Metal also supports texture output and reusable sessions for changing images and display settings.
- Analyze decoded RGBA artwork, review or accept a C64 color mapping, and export canonical indexed PNG data, including binary transparency masks.
- Added a package-owned golden test suite for Colodore rendering, Metal textures and sessions, import mapping, and indexed PNG output. Run it with `swift test` on a Mac with Metal available.
- Added the `c64displaykit` command-line tool for PNG mapping, CRT export, palette swatches, and JSON configuration. The versioned configuration is also available through the library API.
- Added the native Colodore Lab example for inspecting fixtures, calibration, CPU/Metal output, and differences against captured references. Build its local app bundle with `Scripts/build-colodore-lab.sh`.
- Immutable RGB colors, source-color mappings, and palette proposals now support transfer between tasks through checked `Sendable` conformance.
- Added the initial browser indexed-image/settings contract, compatible with native version-1 configuration. The public Canvas rendering API follows in later stories.
- Added the internal Colodore VIC-II Canvas pipeline and a local real-browser checker against the original renderer. The public rendering interface follows in the next story.
