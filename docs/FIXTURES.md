# Golden And Import Fixtures

Recorded October 9, 2026. These PNGs are local test/reference materials, bundled only with the `C64DisplayKitTests` target. They are not library runtime resources. Story 4 adds separate hash-identical golden copies to the optional native lab example; the CLI still has no bundled artwork. Files are copied without pixel or metadata changes; [the fixture manifest](FIXTURE_MANIFEST.json) records each source path, package destination, size, SHA-256, credit, and permission status.

## Golden Inputs And Captures

The artwork credits for Strikeforce and Deus Ex Machina Intro were checked against [Pepto's published image metadata](https://www.colodore.com/images.js). The supplied reference capture workflow records canonical inputs and both the signal/RGB and final presentation canvases. Chroma Stress is a synthetic fixture registered as "Codex Lab" in the supplied injection helper; that display label is not treated as an independent license grant.

| Fixture group | Credit | Role | Test filename |
|---|---|---|---|
| Strikeforce (2014) | Prowler | Expanded canonical display input, 320x200 | strikeforce-canonical-display-input-320x200.png |
| Strikeforce | Artwork by Prowler; renderer/capture source Pepto's Colodore | Signal RGB capture, 320x200 | pepto-colodore-strikeforce-display-rgb-320x200.png |
| Strikeforce | Artwork by Prowler; renderer/capture source Pepto's Colodore | Presentation capture, 900x598 | pepto-colodore-strikeforce-900x598.png |
| Deus Ex Machina Intro (2000) | DeeKay | Canonical display input, 320x200 | deus-ex-machina-intro-canonical-display-input-320x200.png |
| Deus Ex Machina Intro | Artwork by DeeKay; renderer/capture source Pepto's Colodore | Signal RGB capture, 320x200 | pepto-colodore-deus-ex-machina-intro-display-rgb-320x200.png |
| Deus Ex Machina Intro | Artwork by DeeKay; renderer/capture source Pepto's Colodore | Presentation capture, 900x598 | pepto-colodore-deus-ex-machina-intro-900x598.png |
| Chroma Stress | Synthetic fixture, "Codex Lab" label in supplied helper | Canonical input, 320x200 | colodore-chroma-stress-canonical.png |
| Chroma Stress | Synthetic input; renderer/capture source Pepto's Colodore | Signal RGB capture, 320x200 | colodore-chroma-stress-display-rgb-320x200.png |
| Chroma Stress | Synthetic input; renderer/capture source Pepto's Colodore | Presentation capture, 900x598 | colodore-chroma-stress-900x598.png |

These files are in `Tests/C64DisplayKitTests/Resources/Goldens/`. Strikeforce's stored source on Pepto's site is 160 pixels wide; the test deliberately uses its expanded 320-pixel display input. The unused logical-source PNGs are not required by this suite and were not copied.

The golden captures use explicit settings: brightness 50, contrast 100, saturation 50, scanlines on, Hanover bars on, chroma subsampling on, delay line on, U-only 1084 delay, and normal VIC-II revision. Signal RGB ignores presentation scanlines. These capture settings are not the public defaults, which keep Hanover bars off and full-chroma delay on.

## Import Samples

| Test filename | Supplied identification | Attribution and source status |
|---|---|---|
| 129117.png | Unidentified imported artwork, 320x200 | Original URL and artist were not supplied; the numeric filename is not an attribution |
| 15699738-iron-lord-commodore-64-title-screen.png | Iron Lord title screen, 320x200 | Identification follows the supplied filename; original URL and individual artist were not supplied |
| 15699768-iron-lord-commodore-64-entering-your-family-castle.png | Iron Lord entering your family castle, 320x200 | Identification follows the supplied filename; original URL and individual artist were not supplied |
| 16509247-hawkeye-commodore-64-loading-screen.png | Hawkeye loading screen, supplied by the user | Identification follows the supplied filename; artist and license terms were not supplied |
| 1804346-armalyte-commodore-64-title.png | Armalyte title, 384x282, supplied by the user | Identification follows the supplied filename; artist and license terms were not supplied |
| 54307.png | User-supplied capture, 384x272 | Image title, artist, original URL, and license terms were not supplied |
| 9995178.png | User-supplied capture, 384x272 | Image title, artist, original URL, and license terms were not supplied |
| 233012.png | User-supplied capture, 384x272 | Image title, artist, original URL, and license terms were not supplied |
| pepto-default.png | Generated canonical sixteen-color swatch, 16x1 | Project-owned synthetic data, encoded with the public indexed PNG encoder |

129117.png remains in `Tests/C64DisplayKitTests/Resources/ImportPNGs/`. Both Iron Lord PNGs now share `Tests/C64DisplayKitTests/Resources/PaletteMappings/` with the user-supplied Hawkeye, Armalyte, and three shared-capture PNGs and their observed/expected mapping records. [Known palettes](KNOWN_PALETTES.md) documents the catalog; the palette tests assert confirmed assignments and every accepted pixel for all eight images. The original import test also checks 3x output geometry. It does not compare them against Pepto captures. No author/license text chunks were present in these PNGs.

## Permission Record

Artwork copyright, reference capture provenance, and the library's code license are separate records. Redistribution terms for the supplied image materials have not been established here; copying them for local verification does not assign them GPL-2.0-or-later. Resolve the individual terms before publishing these assets. The manifest keeps unknown authors and source URLs explicit rather than inferring them from filenames. No authors were contacted and no materials were published in this story.
