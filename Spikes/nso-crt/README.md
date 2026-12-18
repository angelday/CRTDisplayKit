# NSO-style CRT spike

A CPU-only proof of concept of the CRT look that Nintendo Switch Online draws over SNES games, rebuilt from what its output looks like. Nothing from Nintendo's software was read: no code, shaders, binaries, or descriptions of them. Every number here comes from comparing two pictures:

- the source: `Examples/zelda-title.png`, a 256x224 SNES title screen;
- the reference: a 1920x1080 console capture (JPEG) of the same screen with the CRT filter on. It is not in the repository; load your own capture in the page.

The two differ only where the title screen's sparkles moved, and those areas are left out of every fit.

## Running

From the repository root:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/Spikes/nso-crt/`. The page loads the example source, renders it with the fitted parameters, and takes a reference capture through its file field or by drop. Reference shows the loaded capture as it is; wipe, the 4x difference, the second loupe, and the RMSE need it at the render's size, so a 1920x1080 capture pairs with "Capture placement". The sliders change every parameter; "Fit" frames center any picture at the measured 95% height.

`renderer.js` is the renderer alone, a pure function from RGBA bytes to RGBA bytes with no DOM, so Node can run it.

`compare.mjs` puts this renderer beside the package's two. It draws pictures in their own colors with VICE, CRT-Geom Deluxe, and this renderer at their default settings, in the window the display controller draws them in, at one and two device pixels per point, and writes a page that flips between them:

```sh
node Spikes/nso-crt/compare.mjs --out /tmp/crt-compare Examples/zelda-title.png Examples/metal-slug-title.png
```

`--output 2x` draws the smaller window. `--pixel-aspect` takes a preset name or a number for the pictures after it; without it, 256-pixel-wide pictures take the SNES aspect, 304x224 and 320x224 the Neo Geo's, and others square pixels. Open the page's `index.html` from disk. Keys 1-4 choose the engine and S switches between flipping and side by side. This renderer draws the picture across the whole window with its fitted parameters, so at 3x each source line is three output rows, where the capture had 4.58.

## Fitting

`fit/` holds the tools that produced the parameters, in Python with NumPy, SciPy, and Pillow. They take the capture's path, so the capture stays out of the repository, and read `FITTED` and `CAPTURE_GEOMETRY` from `renderer.js`. The crop, the sparkle areas, and the copyright line in `metrics.py` belong to this source's capture; another picture needs its own.

```sh
cd Spikes/nso-crt/fit
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python placement.py --capture /path/to/capture.jpg
.venv/bin/python fit.py --capture /path/to/capture.jpg --out /tmp/nso-crt-fit.json
.venv/bin/python evaluate.py --capture /path/to/capture.jpg --export /tmp/nso-crt-check
node check.mjs /tmp/nso-crt-check
```

- `placement.py` finds where the picture sits in the capture, its pixel size, and its aspect, and refits each half to look for curvature. The model fit then moved the origin by about half a pixel, to `CAPTURE_GEOMETRY`.
- `model.py` is `renderer.js` in NumPy, with the same steps and parameter names.
- `fit.py` fits the chosen parameters with Powell's method from `FITTED`, minimizing a weighted sum of the squared error terms in `metrics.py`: the boxed picture, the cross-color profiles, the flat colors' and white strokes' levels by stripe, the copyright line per pixel, and the white stroke edges. It writes the best parameters so far to `--out` and prints the values for `FITTED`. The default set takes about 20 minutes; `--names` and `--weights` choose others, as for the cross-color parameters, which were fitted against the boxed picture and the cross-color profiles alone.
- `evaluate.py` prints the figures in Accuracy below. With `--export`, `check.mjs` renders the same parameters with `renderer.js` and fails if any channel is more than 1 level from the NumPy model.

## What the capture shows

| Property | Measurement | How |
| --- | --- | --- |
| Placement | Picture 1330.1 x 1025.9 at (292.6, 0.1) in the 1920x1080 frame: 5.196 x 4.580 pixels per source pixel. 95% of the frame's height, top-aligned; the bottom 54 rows hold the console's hint bar. | Correlation of the blurred capture with the source, refined by Nelder-Mead. |
| Pixel aspect | 1.1345, 0.7% narrower than 8:7 (1.1429). | Same fit. |
| Curvature | None. Fits of the top, bottom, left, and right halves agree within 2 pixels. | Same fit, per half. |
| Vignette | None. The sky keeps its level within 0.5% across rows 32 to 172 and columns 6 to 249. | Mean of every flat sky cell, by row and by column. |
| Side fade | Left and right edges fade in like a blurred step in linear light: 50% at 2.55 source pixels inside the edge, Gaussian sigma 1.55 source pixels. No light outside the picture. Top and bottom cannot be judged: this picture is black there. The renderer leaves this fade out. | Linear luminance of the sky by output column. |
| Mask | Vertical R, G, B stripes, exactly 3.000 output pixels per triad, locked to the screen with red at x = 1 (mod 3), the same phase across the whole width. No slot or dot structure. In dark and mid colors the other two channels sit at 0.81 to 0.86 of the stripe's channel in output values; above about 200 the stripes fade out (0.94 at 208, 0.98 at 220, 1.00 at 250). Inside white strokes they sit at 0.955. | 2D FFT of flat sky (peaks only at (1/3, 0) and (0, 1/4.58) cycles per pixel); coherent phase by window; every flat color folded by x mod 3. |
| Scanlines | One per source line, 4.58 pixels apart, not locked to whole pixels. Depth falls with brightness: trough over peak, in output values, 0.65 for a dark blue-gray, 0.74 to 0.83 for the sky, 0.92 to 0.94 for yellow, 0.95 for white. Bright areas are nearly flat but keep sharp edges. | Profiles folded by line phase over flat colors and white strokes. |
| Horizontal | Soft, a Gaussian of about 0.6 source pixels in gamma space, slightly wider for bright values: mid-level edges match a fixed blur, but white strokes on black reach about half an output pixel further out on each side, with the same slope, a darker foot, and a brighter top. Tops and bottoms of the same strokes match the beams. Color is no blurrier than luma (0.598 and 0.597 when fitted apart in YIQ), with no constant shift between channels: averaged over about 300 edges each way, R, G, and B rise and fall together within 4 levels. | Model fits; edge profiles grouped by the bright side's level and by direction. |
| Cross-color | Sharp luma edges carry false color, the composite-video artifact. Its hue depends on (source column + line) mod 3, stepping about 120 degrees per line down a vertical edge and per pixel across, and flips sign between rising and falling edges, so it averages to neutral. It reaches I and Q excursions of 13 to 21 (8-bit) within about 12 output pixels of an edge. Flat areas carry none: their residual noise matches the JPEG's. A carrier of 3 source pixels per cycle, advancing a third of a cycle per line, reproduces it; the SNES's own timing (1.5 pixels per cycle) fits at zero strength. | Edge color grouped by every candidate phase formula: only (column + line) mod 3 shows structure (7.25 against 0.9 to 2.1 for the others and 2.0 for a random grouping). |
| Color | No hue shift or matrix. Dark values lose more than bright ones (per-channel means: 24 → 12, 72 → 58, 128 → 117, 216 → 214, 248 → 246), which the beams, the mask's fade, and the gammas explain. | Mean output of every flat source color. |
| Glow | None. Black beside bright areas returns to 0 to 2 within about 3 pixels. | Rows and columns next to the picture's edges and the copyright text. |
| Time | Unknown from one still: whether the cross-color phase moves from frame to frame, flicker, interlace, noise, and any motion blur. | - |

The capture is JPEG with chroma at half vertical resolution (4:4:0) and full horizontal resolution, so the stripes keep their color. Fits that compare per pixel pass the model through the same quantization tables and subsampling first.

## Model

```text
per source line, gamma space:
  source sRGB → horizontal blur, exp(-0.5 |d / sigma|^shape), each value's sigma growing with the value
              + cross-color: luma minus its blur, demodulated by the carrier, smoothed, added as I and Q
              → divide by the white level
per output pixel:
  → light (power input gamma)
  → beams of the 4 nearest lines, exp(-0.5 |d / sigma|^power), sigma per channel rising with its value
  → gain, RGB aperture grille, plus spill of the light above a knee onto the other stripes
  → highlight fill: blend toward the unmasked, vertically smoothed picture as its light rises
  → clamp → power 1 / output gamma
```

The highlight fill makes bright areas flat (no stripes, no scanlines) while their edges stay sharp, and leaves the stripes' color at the edges, where light is mid-level. In strokes too thin for the fill to take over, the spill does the same job: the brighter a beam, the more its stripe's light reaches the neighboring stripes. The growing blur widens bright strokes, and the white level lets the source's white reach full.

| Parameter | Fitted | Meaning |
| --- | --- | --- |
| `blur` | 0.599 | Horizontal sigma for a black value, source pixels. |
| `blurGrowth` | 0.140 | Fraction the sigma grows by at full value: sigma = blur * (1 + growth * value). |
| `blurShape` | 2.090 | Horizontal profile exponent; 2 is a Gaussian. |
| `crossColor` | 0.132 | Cross-color strength. |
| `carrierPeriod`, `carrierLineStep`, `carrierPhase` | 3, 1/3, 0.618 | Carrier period in source pixels, phase step per line and starting phase in cycles. |
| `crossColorDetail`, `crossColorSmooth` | 0.846, 0.347 | Gaussian sigmas, source pixels: the blur subtracted to get luma detail, and the smoothing of the demodulated color. |
| `whiteLevel` | 0.970 | Value that reads as full; values above it clip. |
| `inputGamma` | 2.543 | Value to light. |
| `outputGamma` | 2.2 | Light to output value (held, not fitted). |
| `beamMin`, `beamMax` | 0.265, 0.367 | Beam sigma in lines for a black and a full channel. |
| `beamShape` | 0.385 | sigma = min + (max - min) * light^shape. |
| `beamPower` | 2.385 | Beam profile exponent; 2 is a Gaussian. |
| `gain` | 1.570 | Light multiplier for the beams. |
| `maskDim` | 0.679 | The other two channels' level on each stripe, in light. |
| `spill`, `spillKnee` | 1.119, 0.857 | Share of a channel's beam light above the knee that also lights the other two stripes, and the knee. |
| `maskPeriod`, `maskPhase` | 3, 1 | Triad width and red stripe offset, output pixels. |
| `fillStart`, `fillEnd` | 0.101, 0.942 | Light of the unmasked picture where the fill starts and where it is complete (smoothstep). |
| `fillGain`, `fillSoftness` | 0.943, 0.499 | Light multiplier and vertical Gaussian sigma in lines of the unmasked picture. |

## Accuracy

At the capture's placement, over the picture without the sparkles and the outer 8 source columns on each side (where the capture fades), in 0 to 255 units:

| Measure | Capture | Render | Render through the capture's JPEG settings |
| --- | --- | --- | --- |
| RMSE per pixel | - | 8.4 | 7.9 |
| RMSE after a 3-pixel box (mask removed) | - | 7.2 | 6.5 |
| Edge color: mean max - min over mid-luma pixels of the copyright text | 36.6 | 34.9 | 31.6 |
| White stroke: trough over peak | 0.950 | 0.935 | 0.943 |
| White strokes: other channels over the stripe's | 0.955 | 0.947 | 0.950 |
| White stroke edges: RMS difference of the luma profiles across sides, tops, and bottoms of white on black | - | 4.3 | 4.3 |
| Cross-color profiles: RMS difference from the capture's, by phase group and edge direction | - | - | 3.6 (7.2 with cross-color off) |

The stripe ratios of every flat color land within 0.03 of the capture's. The NumPy model the parameters were fitted with matches `renderer.js` within 1 level (mean 0.003). A 1920x1080 frame takes about 0.4 s in Node on Apple silicon.

The parameters were fitted together against the boxed error, the cross-color profiles, the flat colors' stripe levels, the white strokes' levels by stripe and line position, the copyright text per pixel, and the white stroke edge profiles. The mask depth comes from the stripe levels, not from a per-pixel error, which prefers a shallower mask: any slight misalignment of a deep one costs more there. Alternatives that lost:

- A full composite encode and decode of each line (luma notch, demodulated chroma): it reproduces the phase pattern, but fitting it to the edges blurs color everywhere and doubles the boxed error. Modeling only the false color keeps the rest of the picture intact and lowers that error instead.
- The SNES's 1.5-pixel carrier: its fitted strength is zero.
- The mask fading with each channel's brightness instead of the highlight fill: white strokes stay at 0.82 and the per-pixel error is higher (9.75 against 9.28 before cross-color).
- Wider beams above a luminance knee: they blur bright edges, which the capture keeps sharp.
- Blurring luma and chroma separately (YIQ): both settled at 0.60.
- Beam width driven by the brightest channel instead of each channel's own value.
- Scanlines as a brightness-dependent overlay on a vertically interpolated picture: boxed RMSE 8.7 against the beams' 7.9.
- A free output gamma: it settled at 2.06 with the input at 2.19, the same curve as the held 2.2.
- A brighter highlight fill, or more light overall, for the white text: whites come up, but every other bright area overshoots (boxed error 7.2 to 8.4).
- Blurring in linear light, or partly so: bright strokes widen far too much (text error 11.2 to 14.8 at an exponent of 1.5).
- A white level alone, without the growing blur: it settles at the source's white and leaves most of the strokes' extra width unexplained.

## Known differences

- The cross-color model explains about 75% of the capture's edge color; the rest of its shape differs, and the render's edges are about 14% less colorful.
- The flat tops of white strokes sit about 5 levels below the capture's (237 against 243 next to black), and they keep slightly more scanline (0.94 against 0.95).
- Black directly above or below a bright line comes out a few levels too light, most in blue (36 against 27).
- The cross-color phase is fixed. On the console it may move from frame to frame.

## Limits and better samples

One picture fixes most of this, but not all:

- Motion: a few consecutive frames, or a short lossless video, would show whether the cross-color phase advances per frame (dot crawl) and any flicker or blending between frames.
- A lossless capture (PNG from a capture card) of a scene with large white and bright flat areas and sharp edges on mid-gray would pin the highlight fill and the cross-color shape without JPEG in the way.
- Other output sizes: the mask is 3 pixels at 1080p. Handheld or 720p captures would show whether it scales with the frame or stays per pixel.
- A gray ramp or color bars through the filter would measure the tone curve, beam widths, and mask fade directly instead of from a dozen colors.
