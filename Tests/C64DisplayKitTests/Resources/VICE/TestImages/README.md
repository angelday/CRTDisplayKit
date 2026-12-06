# Test Images

C64 images for tests. Each is a flat 16-color PNG in VICE's pixels, with multicolor pixels stored as pairs. All are indexed in the canonical palette except `strikeforce-320x200.png`, an RGB image in Pepto's palette, so the tests that use it also take it through the recognition of Pepto's palette.

`strikeforce.png` stands for a screenshot with its border: it is what VICE shows when the release runs on its normal-border screen, made for the tests from the 320x200 bitmap of `Examples/129117.png` at column 32, row 35 with the release's black (index 0) border around it. Rendered as is, it matches VICE's output for the running program byte for byte. The app's sample is the original 320x200 picture, without a border. `strikeforce-320x200.png` is the same bitmap without the border; the renderer vectors, the CLI check, and the browser checks render it.

The others are large multi-screen images for whole-image rendering and the app's samples, flattened from layered image packages: non-overlay layers composited bottom first, using the first frame of each animation.

| File | Artwork | Author | Released | Size | Flattening |
|---|---|---|---|---|---|
| `strikeforce.png` | [Strikeforce](https://csdb.dk/release/?id=129117) | Prowler | 2014 | 384x272 | Made for the tests: the bitmap on VICE's normal-border screen |
| `strikeforce-320x200.png` | [Strikeforce](https://csdb.dk/release/?id=129117) | Prowler | 2014 | 320x200 | The bitmap alone |
| `x-marks-the-spot-end-screen.png` | [X Marks the Spot (End screen)](https://csdb.dk/release/?id=170919) | Razorback | 2018 | 1664x1152 | Single image |
| `bigflower.png` | [Comaland 100% (Bigflower)](https://csdb.dk/release/?id=139278) | Mirage | 2015 | 1600x264 | The opaque multicolor bitmap covers the background layer, and the owl animation's first frame is empty, so the flat image equals the bitmap layer. |
| `ad-astra.png` | [Ad Astra](https://csdb.dk/release/?id=235542) | Sulevi | 2023 | 2400x208 | Single image |

The artwork remains the property of its authors and is included for testing. The project license does not cover it.
