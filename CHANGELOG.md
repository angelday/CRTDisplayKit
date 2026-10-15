# Changelog

## Unreleased

- Consolidated JavaScript license notes into its README.

- Renamed the JavaScript package directory to `JavaScript/` and updated checkout imports and tooling.

- Added the GPL-2.0-or-later native Swift library and `c64displaykit` CLI, with CPU/Metal rendering, texture/session APIs, package-owned shaders, and version-1 JSON configuration.
- Added the browser Canvas renderer, drawing-oriented allocation, variable raster geometry, and shared settings contract. Chromium/WebKit checks preserve source parity and document historical interpolation limits.
- Added PNG/RGBA preparation, metadata and source ordering, perceptual one-to-one mapping, atomic edits, retained accepted imports, canonical color names, binary transparency, and indexed/rendered PNG export. Native value types support checked `Sendable` transfer.
- Added related-phase intent reconstruction and shared mappings, plus strict matching-palette preparation in Swift/browser. Reviewed intent assignments remain authoritative.
- Added verified source recognition and subsets for Hawkeye, Iron Lord, Armalyte, c64gfx, Pepto defaults, and user-confirmed Aseprite samples. Results report canonical/known/inferred matching and retain preparation/current assignments for review.
- Added all 27 pinned VICE 3.10 C64 reference files as 26 distinct tables. The64 aliases Colodore; repeated monochrome RGBs preserve ambiguity and use fallback. Recognition performs no calibration fitting.
- Added browser PNG adapters, one-call image → Canvas, the managed display controller, and `<c64-display>` with live settings, exports, source cancellation/replacement, laced playback, and connection cleanup.
- Added the browser lab, drop viewer, mapping, convenience, and component examples. The drop viewer automatically handles a single PNG or strict matching phase pair.
- Added native rendering/import/Metal/CLI tests, frozen import baselines, public-product probes, current Swift/browser parity, actual browser decoder/Canvas checks, and installed-package verification.
