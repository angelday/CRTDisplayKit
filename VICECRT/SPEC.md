# VICE PAL CRT Model

This specification describes the observable behavior of the VIC-II PAL CRT emulation in VICE 3.10 (x64sc, PAL, CRT filter on, double size), precisely enough for an independent implementation to reproduce VICE's 2x output byte for byte. It also defines a 3x output, which VICE does not have, as an extension of the same model. It is written in mathematical terms from an analysis of VICE's behavior and contains no VICE source text, identifiers, or program structure.

```text
indices → per-line luma and chroma tables → 3-tap luma blur and 4-pixel chroma sum
→ PAL delay line and odd-line gain → integer color matrix
→ tone curve (picture rows) or shaded between-line curve (scanline rows) → 2x or 3x RGBA
→ presentation: PAL pixel aspect, fit to view, Mitchell-Netravali scaling
```

## Provenance And Use

VICE is GPL-2.0-or-later. The measured VIC-II color values below are data from VICE's VIC-II color model, which credits the measurements to Tobias and the earlier color research to Philip Timmermann and John Selck.

An independent implementation works only from this document and the [conformance vectors](#conformance). It does not consult VICE source code or any port of it. The 2x conformance hashes come from running VICE's compiled program on the test frames as a black box; the 3x hashes come from a reference implementation of this specification.

## Scope

Included: the VIC-II PAL color model, rendering at scale 2 (VICE's double size) and scale 3 (a project extension) with full or U-only delay line and scanlines, and the window presentation of VICE's GTK3 frontend.

Excluded: NTSC and PAL-N, the 1x renderer, other video chips, external palette files, VICE's non-CRT palette, interlace, and the odd-line phase control, which has no effect for this color model.

## Settings

Settings are integers on VICE's resource scales. The last column is how VICE's settings dialog displays a value `v`.

| Setting | Range | Proof of concept | VICE default | VICE display |
|---|---|---|---|---|
| Brightness | 0...2000 | 1006 | 1000 | `v / 10` % |
| Contrast | 0...2000 | 1032 | 1250 | `v / 10` % |
| Saturation | 0...2000 | 1011 | 1250 | `v / 10` % |
| Tint | 0...2000 | 908 | 1000 | `v / 40 - 25` % |
| Gamma | 0...4000 | 1000 | 1000 | `v / 1000` |
| Blur | 0...1000 | 500 | 500 | `v / 10` % |
| Scanline shade | 0...1000 | 750 | 750 | `v / 10` % |
| Odd-line phase | 0...2000 | 1250 | 1250 | `v / 40 - 25` degrees; no effect |
| Odd-line offset | 0...2000 | 750 | 750 | `v / 20 - 50` % |
| U-only delay line | off, on | off | off | checkbox |

## Numeric Conventions

- `f32` and `f64` are IEEE 754 single and double precision. Each operation shown rounds its result to the stated precision with round-to-nearest-even. Operations are not fused: a product is rounded before it is added.
- An unmarked decimal constant in an `f32` operation is the nearest `f32` to that decimal: 0.256, 0.025, 0.128, 0.00075, 0.25, 1.75, 0.493111, and 0.877283. Integers convert to `f32` exactly.
- `cos`, `sin`, and `pow` are the platform's `f64` functions; the conformance vectors were produced with macOS libm.
- `trunc(x)` rounds toward zero. `a >> n` on an integer is `floor(a / 2^n)`. `a div b` is integer division of non-negative values.
- Integer quantities are 32-bit two's complement. Arithmetic wraps, although no intermediate value overflows for settings within range.

## VIC-II Colors

Each color has a luminance `L`, a sign `σ`, and a chroma angle `θ` (degrees) and amplitude `Â` for even and odd lines. Angles are used as listed, without normalization.

| Index | Color | L | Even θ | Even Â | Odd θ | Odd Â | σ |
|---|---|---|---|---|---|---|---|
| 0 | Black | 0.000 | 0 | 0.000 | 0 | 0.000 | 0 |
| 1 | White | 1.000 | 0 | 0.000 | 0 | 0.000 | 0 |
| 2 | Red | 0.306 | 89.00 | 0.202 | 102.00 | 0.232 | +1 |
| 3 | Cyan | 0.639 | 89.25 | 0.191 | 101.75 | 0.228 | -1 |
| 4 | Purple | 0.363 | -131.50 | 0.226 | -120.50 | 0.211 | -1 |
| 5 | Green | 0.500 | 235.45 | 0.222 | 247.95 | 0.205 | +1 |
| 6 | Blue | 0.237 | -372.40 | 0.234 | 3.60 | 0.200 | +1 |
| 7 | Yellow | 0.763 | -11.40 | 0.231 | 2.60 | 0.191 | -1 |
| 8 | Orange | 0.363 | -58.00 | 0.213 | -45.50 | 0.221 | -1 |
| 9 | Brown | 0.237 | 140.00 | 0.226 | 153.00 | 0.202 | +1 |
| 10 | Light red | 0.500 | 89.00 | 0.202 | 102.00 | 0.232 | +1 |
| 11 | Dark gray | 0.306 | 0 | 0.000 | 0 | 0.000 | 0 |
| 12 | Medium gray | 0.461 | 0 | 0.000 | 0 | 0.000 | 0 |
| 13 | Light green | 0.763 | -124.55 | 0.222 | -112.05 | 0.205 | +1 |
| 14 | Light blue | 0.461 | -372.40 | 0.234 | 3.60 | 0.200 | +1 |
| 15 | Light gray | 0.639 | 0 | 0.000 | 0 | 0.000 | 0 |

For one color and line kind, with phase `φ = 0` for even lines and `φ = 180` for odd lines:

```text
Y = f32(L × 256)                              the product taken in f64
A = f32(Â × 256)                              the product taken in f64
a = f32(A ÷ 1.75)
t = f32(f32(θ) + φ)
u = f32(f64(a) × cos(f64(t) × (π ÷ 180)))     π ÷ 180 is the f64 quotient of f64(π) and 180
v = f32(f64(a) × sin(f64(t) × (π ÷ 180)))
P = f32(u ÷ 0.493111)                         blue difference, 0...255 units
Q = f32(v ÷ 0.877283)                         red difference, 0...255 units
σ = 0: P = Q = 0;   σ = -1: P = -P and Q = -Q
```

## Derived Values

Each settings change derives these values. `s`, `c`, `b`, `g`, `n`, `h`, `r`, `o` are saturation, contrast, brightness, gamma, tint, scanline shade, blur, and odd-line offset.

```text
S  = f32(f32(f32(s) × 0.256) × 1.75)               chroma scale
T  = trunc(f32(f32(f32(n) × 0.025) - 25))          tint, an integer
ws = 64 × r div 1000                               side luma weight
wc = 255 - 2 × ws                                  center luma weight
K  = trunc(f32(f32(f32(o) × 0.00075) + 0.25) × 32) odd-line chroma gain, × 32 exact; even lines use 32
```

Tint acts only in whole units: 908 gives `T = -2`.

For each index `i`, with `Y`, `P`, `Q` from the even-line row of the color table and `P'`, `Q'` from the odd-line row (`φ = 180`):

```text
luma(i)      = trunc(f32(Y × 256))                 8 fractional bits
side(i)      = luma(i) × ws
center(i)    = luma(i) × wc
evenU(i)     =  trunc(f32(P × S))
evenV(i)     =  trunc(f32(f32(Q + T) × S))
oddU(i)      = -trunc(f32(P' × S))
oddV(i)      = -trunc(f32(f32(Q' - T) × S))
```

The 180 degree phase negates the odd-line vector and the odd tables negate it back, so both line kinds keep their measured orientation and tint shifts both the same way.

The tone curve uses:

```text
B = f32(f32(b - 1000) × 0.128)
C = f32(f32(c) ÷ 1000)
γ = f32(f32(g) ÷ 1000)
D = f32(f32(h) ÷ 1000)
F = pow(255, f64(f32(1 - γ)))                      f64

G(x) for an f32 value x:
  x1 = f32(f32(x + B) × C)
  if x1 ≤ 0: G = 0
  else:      G = max(0, f32(F × pow(f64(x1), f64(γ))))

picture(k)   = min(255, trunc(G(f32(k))))                        integer k, -256...511
between_s(n) = min(255, trunc(f32(G(f32(f64(n) ÷ s)) × D)))       scale s, integer n, -256s...512s - 1
```

The between-line curve evaluates `G` at `n / s` rounded to `f32`, which at scale 2 is the exact half step, and applies the shade before the 255 limit, so bright scanlines stay brighter than `255 × D`.

## Frame

A frame is `W × H` indices; row `y` lies on raster line `R0 + y`. VICE's normal PAL screen is `W = 384`, `H = 272`, `R0 = 16`, with the 320x200 display window at column 32 and row 35 (raster line 51). Every position outside the frame, including the row above and the columns beyond either side, holds the border index. A row is odd when its raster line is odd; odd rows use `oddU`, `oddV`, and gain `K`, and even rows use `evenU`, `evenV`, and gain 32.

## Rendering

The renderer has a scale `s`. Scale 2 reproduces VICE's double-size output. Scale 3 is a project extension that VICE does not have: it applies the same signal model with one more interpolated column per pixel and one more between-line row per line, so each source line has one picture row followed by `s - 1` between-line rows.

For every source row `y` from -1 to `H - 1` and every column `x` from 0 to `W`, using the tables of that row's parity and `i(y, k)` for the index at row `y`, column `k`:

```text
Λ(y, x)  = side(i(y, x-1)) + center(i(y, x)) + side(i(y, x+1))
ΣU(y, x) = U(i(y, x-2)) + U(i(y, x-1)) + U(i(y, x)) + U(i(y, x+1))
ΣV(y, x) = V(i(y, x-2)) + V(i(y, x-1)) + V(i(y, x)) + V(i(y, x+1))
```

The chroma of a row combines its sums with the previous row's own sums (the PAL delay line) and applies the row's gain `q`, which is `K` on odd rows and 32 on even rows:

```text
U(y, x) = (ΣU(y, x) + ΣU(y-1, x)) × q
V(y, x) = (ΣV(y, x) + ΣV(y-1, x)) × q             full delay line
V(y, x) = (ΣV(y, x) + ΣV(y, x)) × q               U-only delay line
```

Each source row yields `sW` signal samples. Output column `j`, with `x = j div s` and `t = j mod s`, takes `(Λ(y, x), U(y, x), V(y, x))` when `t = 0`. Otherwise each component interpolates between its value `a` at column `x` and `b` at column `x + 1` as `floor(((s - t) × a + t × b) ÷ s)`, which at scale 2 is the floor mean `(a + b) >> 1`. Column `W` exists for this purpose and reads the border to the right.

A sample `(Λ, U, V)` becomes channel values, each wrapped to a signed 16-bit integer:

```text
R  = (Λ + V) >> 16
B  = (Λ + U) >> 16
Gr = (Λ - ((50 × U + 130 × V) >> 8)) >> 16
```

The output is `sW × sH` RGBA with alpha 255. Source row `y` produces output rows `sy` through `sy + s - 1`, from its channel values `c` and those of the next row, `c'`, at the same output column:

- Row `sy` is the picture row: each channel becomes `picture(c)`.
- Row `sy + t`, for `t` from 1 to `s - 1`, is a between-line row: each channel becomes `between_s((s - t) × c + t × c')`.
- The next row of `y < H - 1` is row `y + 1`. The next row of `H - 1` is a repeated evaluation of source row `H - 1` that uses the tables and gain of raster line `R0 + H`, the opposite parity, and row `H - 1`'s own sums as its previous-row sums.

Table lookups are clamped to their index ranges. Only settings at the extremes reach the limits, where VICE's behavior is undefined.

## Presentation

Presentation always starts from the scale 2 frame, as VICE does. The GTK3 frontend shows it at the PAL pixel aspect 0.93650794. The displayed aspect is `(2W ÷ 2H) × 0.93650794`. The image is the largest rectangle with that aspect inside the view, in device pixels, centered: if the view is wider than that aspect, the height fills the view and the width is `round(height × aspect)`; otherwise the width fills and the height is `round(width ÷ aspect)`.

Scaling is separable 4-tap cubic filtering with the Mitchell-Netravali kernel, `B = C = 1/3`:

```text
k(x) = ((12 - 9B - 6C)|x|³ + (-18 + 12B + 6C)x² + (6 - 2B)) ÷ 6              |x| < 1
k(x) = ((-B - 6C)|x|³ + (6B + 30C)x² + (-12B - 48C)|x| + (8B + 24C)) ÷ 6      1 ≤ |x| < 2
k(x) = 0                                                                     otherwise
```

For output pixel `j` of `N` along an axis with `M` source pixels, `p = (j + 0.5) ÷ N × M`, `f = frac(p + 0.5)`, and the taps are source pixels `floor(p + 0.5) - 2` through `floor(p + 0.5) + 1`, clamped to the edge, weighted `k(f + 1)`, `k(f)`, `k(1 - f)`, `k(2 - f)` and divided by their sum. Rows are filtered first and columns second. Results are rounded to the nearest integer and limited to 0...255. Pixel values are display device values without color management. VICE draws this on the GPU, so presentation is not defined byte for byte.

## Conformance

Two frames are 384x272 with `R0 = 16` and border index 0:

- Strikeforce: the repository's `Examples/129117.png` imported to canonical indices with C64DisplayKit and placed at column 32, row 35 on index 0.
- Random: row-major indices from `state = (state × 1103515245 + 12345) mod 2^31`, starting at `state = 12345` and updating before each pixel, taking `(state >> 16) mod 16`.

The stress settings are saturation 1900, contrast 1800, brightness 1300, gamma 2200, tint 1500, scanline shade 300, blur 1000, odd-line phase 0, and odd-line offset 1700. Hashes are SHA-256 of the `sW × sH` output as R, G, B, A bytes in row order: 768x544 at scale 2 and 1152x816 at scale 3.

Scale 2 hashes come from VICE's compiled program. [Reference](Reference) holds these frames as PNG images, named `<frame>-2x-<settings>-<delay line>.png`, for finding where an output differs:

| Frame | Settings | Delay line | SHA-256 |
|---|---|---|---|
| Strikeforce | Proof of concept | Full | `e72fe5413b0f5156a54e520d8884a8ed1d145dc1a23f66484b0e72744ea4148b` |
| Strikeforce | Proof of concept | U-only | `69f2c3016ef4b7fce187435cfdc3c7ec4d907c33e93c64bf1d90efeec0153a31` |
| Random | Proof of concept | Full | `06498d236fe17abfdd86efaabeb7e76f19ad7d5d4f5e3b34bd6728260ba57592` |
| Random | Proof of concept | U-only | `ba96bd84f534e27e480d6603d571d226d3b19349ad261169a5499339f276d793` |
| Random | VICE default | Full | `63e00c03f5d869986cc965ef189794de03f6f65aa76688875faccd1b8d9dc42f` |
| Random | VICE default | U-only | `6c167a77b0521bc64baebcb8fac3ad397a6db5746845325a057422519634106c` |
| Random | Stress | Full | `b697f1d12fa5a47d85cf9f8abda8d90f1213f1756773700e1b206bf63b79b87c` |

Scale 3 hashes come from a reference implementation of this specification, which also reproduces every scale 2 hash above:

| Frame | Settings | Delay line | SHA-256 |
|---|---|---|---|
| Strikeforce | Proof of concept | Full | `e09522e6aed3e9b32d9da218a85851acc1105f848c4c2e5836f76bcdd73cae95` |
| Strikeforce | Proof of concept | U-only | `ad21483794648e78b8c9cd24f1c74903dd275aa619c2f5a3f6f18f2fd22f4e9e` |
| Random | Proof of concept | Full | `b97640405268b0c220174a52bd66bdaaf39503b03d99fd74780cb08c7194cda4` |
| Random | VICE default | U-only | `71e32f5b3d8176901f260a51c2bff9509315bb500edec3e3de775424dc36b602` |
| Random | Stress | Full | `7534387d3b7948d79a9ec8abfe88d548fa1093f31716a228e51a8b8f55f4d1a3` |

Changing the odd-line phase must not change any output. Presentation fitting places the 768x544 frame in a 2000x1088 view at 1438x1088.
