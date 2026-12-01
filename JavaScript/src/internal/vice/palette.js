// VICE's palette with its CRT filter off, as C64VICESettings.displayPalette()
// computes it: the sixteen colors VICE draws without the CRT emulation.
import { evenLineColors, toneCurve, truncated } from "./engine.js";

const f = Math.fround;
const F = (decimal) => Math.fround(Number(decimal));

// The model's even-line colors with brightness, contrast, saturation, tint, and gamma, in index order. Blur,
// scanline shade, the odd-line settings, and the delay line apply only to the CRT filter. Unlike the CRT filter,
// the palette applies tint without rounding it to whole units.
export function createVICEPalette(settings) {
  const saturation = f(settings.saturation / 1000);
  const tint = f(f(settings.tint / f(2000 / 50)) - 25);
  const curve = toneCurve(settings);
  const channel = (value) => {
    const linear = Math.min(Math.max(truncated(f(value + 0.5)), 0), 255);
    return Math.min(truncated(f(curve.g(linear) + 0.5)), 255);
  };
  return evenLineColors(settings.model).map((color) => {
    const cb = f(color.p * saturation);
    const cr = f(f(color.q + tint) * saturation);
    const r = f(color.y + f(F("1.402") * cr));
    const g = f(f(color.y - f(F("0.344136") * cb)) - f(F("0.714136") * cr));
    const b = f(color.y + f(F("1.772") * cb));
    return Uint8ClampedArray.of(channel(r), channel(g), channel(b));
  });
}
