# VICECRT

A renderer reproducing the VIC-II PAL CRT output of VICE 3.10, kept separate from the C64DisplayKit library and implemented from a behavioral specification rather than from VICE's source code.

| Path | Contents |
|---|---|
| [SPEC.md](SPEC.md) | The model: settings, measured colors, numeric rules, 2x and 3x rendering, presentation, and conformance hashes |
| [Reference](Reference) | VICE's own output for the scale 2 conformance vectors, as PNG frames for locating differences |

The implementation, a Swift package with a macOS app, is not written yet.
