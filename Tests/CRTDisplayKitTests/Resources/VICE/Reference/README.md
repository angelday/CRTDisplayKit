# Reference Frames

VICE 3.11's double-size output for the conformance vectors in [VICEConformanceSupport.swift](../../../VICE/VICEConformanceSupport.swift), for both VIC-II models, produced by VICE's PAL CRT renderer. VICE 3.10's output is the same. When a hash does not match, the tests report where the output differs from these frames.

Each file is the 768x544 frame as an 8-bit RGBA PNG without a color profile. Its decoded bytes, read without color conversion (for example the data provider of an ImageIO `CGImage`), hash to the SHA-256 in the tests. Files are named `<frame>-2x-<settings>-<delay line>-<model>.png`, where settings are `poc`, `poc2`, `default`, or `stress`, the delay line is `full` or `u-only`, and the model is `6569` or `8565`.

The Strikeforce frames show artwork by Prowler (CSDB release 129117) on VICE's normal-border screen, as in `TestImages/strikeforce.png`. The random frames use the tests' deterministic index pattern. VICE's renderer made them from a buffer that held index 0 beyond each row's ends, while VICE's draw buffer continues into the adjacent rows. So the random frames differ from VICE in the four leftmost and three rightmost columns, and the tests check those columns against the renderer's own recorded hashes. The Strikeforce frames have uniform index 0 borders, which read the same either way.
