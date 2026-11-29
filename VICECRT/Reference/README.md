# Reference Frames

VICE 3.10's output for the scale 2 conformance vectors in [the specification](../SPEC.md#conformance), produced by running VICE's compiled PAL CRT renderer on the spec's test frames as a black box. Use them to find where an implementation's output differs from VICE when a hash does not match.

Each file is the 768x544 frame as an 8-bit RGBA PNG without a color profile. Its decoded bytes, read without color conversion (for example the data provider of an ImageIO `CGImage`), hash to the SHA-256 in the spec's table. Files are named `<frame>-2x-<settings>-<delay line>.png`, where settings are `poc`, `default`, or `stress`, and the delay line is `full` or `u-only`.

The Strikeforce frames show artwork by Prowler (CSDB release 129117), as in `Examples/129117.png`. The random frames use the spec's deterministic index pattern.
