// VICE settings in the units VICE's settings dialog shows, and their conversion
// to VICE's resource integers (C64VICESettings, vicerc), which the renderer uses.

// Each setting: its range in dialog units and the resource integer it maps to, raw = round(offset + value * scale).
const RANGES = Object.freeze({
  brightness: { min: 0, max: 200, scale: 10, offset: 0 },
  contrast: { min: 0, max: 200, scale: 10, offset: 0 },
  saturation: { min: 0, max: 200, scale: 10, offset: 0 },
  tint: { min: -25, max: 25, scale: 40, offset: 1000 },
  gamma: { min: 0, max: 4, scale: 1000, offset: 0 },
  blur: { min: 0, max: 100, scale: 10, offset: 0 },
  scanlineShade: { min: 0, max: 100, scale: 10, offset: 0 },
  oddLineOffset: { min: -50, max: 50, scale: 20, offset: 1000 },
});

// VICE's factory color settings, whose CRT-off colors are the canonical palette.
export const DEFAULT_VICE_SETTINGS = Object.freeze({
  brightness: 100,
  contrast: 125,
  saturation: 125,
  tint: 0,
  gamma: 1,
  blur: 50,
  scanlineShade: 75,
  oddLineOffset: -12.5,
  uOnlyDelayLine: false,
});

// Odd-line phase has no effect in VICE's color model; VICE's default stands in for it.
const ODD_LINE_PHASE = 1250;

// The VIC-II model for the shared chip revision: the later revisions' 8565 and the first revision's 6569R1.
const MODELS = Object.freeze({ "vicii-normal": "8565", "vicii-first": "6569R1" });

export function normalizeVICESettings(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("VICE settings must be an object");
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.hasOwn(DEFAULT_VICE_SETTINGS, key)) {
      throw new TypeError(`unknown VICE setting: ${key}`);
    }
  }
  const settings = { ...DEFAULT_VICE_SETTINGS, ...overrides };
  for (const [key, range] of Object.entries(RANGES)) {
    const value = settings[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < range.min || value > range.max) {
      throw new RangeError(`VICE ${key} must be a finite number from ${range.min} through ${range.max}`);
    }
  }
  if (typeof settings.uOnlyDelayLine !== "boolean") {
    throw new TypeError("VICE uOnlyDelayLine must be a Boolean");
  }
  return Object.freeze(settings);
}

// The display's settings: VICE's in its dialog units and the chip revision, which selects VICE's VIC-II model.
export const DEFAULT_CHIP_REVISION = "vicii-normal";
export const DEFAULT_DISPLAY_SETTINGS = Object.freeze({ chipRevision: DEFAULT_CHIP_REVISION, ...DEFAULT_VICE_SETTINGS });

export function normalizeDisplaySettings(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("settings must be an object");
  }
  const { chipRevision = DEFAULT_CHIP_REVISION, ...vice } = overrides;
  if (!Object.hasOwn(MODELS, chipRevision)) {
    throw new RangeError("chipRevision must be vicii-normal or vicii-first");
  }
  return Object.freeze({ chipRevision, ...normalizeVICESettings(vice) });
}

// The renderer's settings: VICE resource integers and the VIC-II model.
export function viceResourceSettings(settings, chipRevision) {
  const model = MODELS[chipRevision];
  if (!model) {
    throw new RangeError("chipRevision must be vicii-normal or vicii-first");
  }
  const resources = { oddLinePhase: ODD_LINE_PHASE, uOnlyDelayLine: settings.uOnlyDelayLine, model };
  for (const [key, range] of Object.entries(RANGES)) {
    resources[key] = Math.round(range.offset + settings[key] * range.scale);
  }
  return resources;
}
