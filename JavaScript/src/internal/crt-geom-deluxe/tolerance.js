// How closely another CRT-Geom Deluxe renderer must agree with the CPU renderer, as CRTGeomDeluxeTolerance states it
// for Metal: every channel within 1 when the shader's nine sliders are at the preset, curved or flat, with any colors;
// otherwise at most 0.1% of pixels more than 1 apart in some channel and a mean difference of at most 0.03 per channel.
// MAME's final pass sums the three scanlines nearest each pixel, so the picture steps where that window moves on by a
// row; with a wide beam the step is visible, and a pixel on it can land on either side of it on another processor.
import { isCRTGeomDeluxeShaderPreset } from "./settings.js";

export const CRT_GEOM_DELUXE_TOLERANCE = Object.freeze({ presetMaximum: 1, shareOverOne: 0.001, mean: 0.03 });

// The differences between two RGBA renders of one size, over the color channels: the largest, the share of pixels
// with some channel more than 1 apart, and the mean per channel.
export function crtGeomDeluxeDifference(reference, other) {
  if (reference.length !== other.length) {
    return { maximum: Infinity, shareOverOne: 1, mean: Infinity };
  }
  let maximum = 0;
  let overOne = 0;
  let total = 0;
  for (let offset = 0; offset < reference.length; offset += 4) {
    let pixel = 0;
    for (let channel = 0; channel < 3; channel++) {
      const difference = Math.abs(reference[offset + channel] - other[offset + channel]);
      pixel = Math.max(pixel, difference);
      total += difference;
    }
    maximum = Math.max(maximum, pixel);
    if (pixel > 1) overOne += 1;
  }
  const pixels = reference.length / 4;
  return { maximum, shareOverOne: overOne / pixels, mean: total / (pixels * 3) };
}

export function withinCRTGeomDeluxeTolerance(difference, settings) {
  if (isCRTGeomDeluxeShaderPreset(settings)) {
    return difference.maximum <= CRT_GEOM_DELUXE_TOLERANCE.presetMaximum;
  }
  return (
    difference.shareOverOne <= CRT_GEOM_DELUXE_TOLERANCE.shareOverOne &&
    difference.mean <= CRT_GEOM_DELUXE_TOLERANCE.mean
  );
}
