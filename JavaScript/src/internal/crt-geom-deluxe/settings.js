// CRT-Geom Deluxe's settings, as CRTGeomDeluxeSettings holds them: the curvature switch, three of MAME's color sliders,
// and nine of MAME 0.289's Deluxe preset sliders, in MAME's units, with MAME's ranges and steps.

// Each slider's range and step, the color sliders first and the preset's in the order of MAME's slider menu.
export const CRT_GEOM_DELUXE_RANGES = Object.freeze({
  brightness: Object.freeze({ min: 0.1, max: 2, step: 0.01 }),
  contrast: Object.freeze({ min: 0.1, max: 2, step: 0.05 }),
  saturation: Object.freeze({ min: 0, max: 4, step: 0.01 }),
  maskStrength: Object.freeze({ min: 0, max: 1, step: 0.05 }),
  maskBrightBoost: Object.freeze({ min: 0, max: 1, step: 0.05 }),
  spotSize: Object.freeze({ min: 0.1, max: 0.5, step: 0.01 }),
  spotGrowth: Object.freeze({ min: 0, max: 0.4, step: 0.01 }),
  rasterBloom: Object.freeze({ min: 0, max: 0.1, step: 0.001 }),
  halation: Object.freeze({ min: 0, max: 0.3, step: 0.01 }),
  blurWidth: Object.freeze({ min: 0.1, max: 8, step: 0.1 }),
  radius: Object.freeze({ min: 0.5, max: 10, step: 0.1 }),
  crtGamma: Object.freeze({ min: 0.7, max: 4, step: 0.05 }),
});

// MAME's preset, flat, with the colors as they are.
export const DEFAULT_CRT_GEOM_DELUXE_SETTINGS = Object.freeze({
  curvature: false,
  brightness: 1,
  contrast: 1,
  saturation: 1,
  maskStrength: 0.4,
  maskBrightBoost: 0.4,
  spotSize: 0.3,
  spotGrowth: 0.1,
  rasterBloom: 0.01,
  halation: 0.1,
  blurWidth: 2,
  radius: 3.5,
  crtGamma: 2.4,
});

export function normalizeCRTGeomDeluxeSettings(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("CRT-Geom Deluxe settings must be an object");
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.hasOwn(DEFAULT_CRT_GEOM_DELUXE_SETTINGS, key)) {
      throw new TypeError(`unknown CRT-Geom Deluxe setting: ${key}`);
    }
  }
  const settings = { ...DEFAULT_CRT_GEOM_DELUXE_SETTINGS, ...overrides };
  for (const [key, range] of Object.entries(CRT_GEOM_DELUXE_RANGES)) {
    const value = settings[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < range.min || value > range.max) {
      throw new RangeError(`CRT-Geom Deluxe ${key} must be a finite number from ${range.min} through ${range.max}`);
    }
  }
  if (typeof settings.curvature !== "boolean") {
    throw new TypeError("CRT-Geom Deluxe curvature must be a Boolean");
  }
  return Object.freeze(settings);
}

// Whether the settings are the shader's preset: the nine preset sliders at MAME's values, curved or flat, with any
// colors. The CPU and GPU renderers agree most closely there.
export function isCRTGeomDeluxeShaderPreset(settings) {
  return Object.keys(CRT_GEOM_DELUXE_RANGES).every(
    (key) => ["brightness", "contrast", "saturation"].includes(key) || settings[key] === DEFAULT_CRT_GEOM_DELUXE_SETTINGS[key],
  );
}
