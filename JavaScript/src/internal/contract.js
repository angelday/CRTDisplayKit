// Standard VIC-II dimensions remain convenience defaults. Inputs describe
// their actual raster; source-cell expansion belongs before this boundary.
export const INPUT_WIDTH = 320;
export const INPUT_HEIGHT = 200;
export const MAX_CANVAS_PIXELS = 16_777_216;
export const MAX_CANVAS_DIMENSION = 16_384;
export const DEFAULT_OUTPUT = "3x";

function validateDimensions(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError("image dimensions must be positive safe integers");
  }
  if (
    width > MAX_CANVAS_DIMENSION ||
    height > MAX_CANVAS_DIMENSION ||
    width * height > MAX_CANVAS_PIXELS
  ) {
    throw new RangeError("Canvas dimensions exceed 16,384 per side or 16,777,216 pixels");
  }
}

export const DEFAULT_SETTINGS = Object.freeze({
  brightness: 50,
  contrast: 100,
  saturation: 50,
  scanLines: true,
  hanoverBars: false,
  chromaSubsampling: true,
  delayLine: true,
  delayType: "full-chroma",
  chipRevision: "vicii-normal",
});

// Pepto's source/capture profile is explicit, never silently used as defaults.
export const COLODORE_REFERENCE_SETTINGS = Object.freeze({
  ...DEFAULT_SETTINGS,
  hanoverBars: true,
  delayType: "u-only-1084",
});

const numericSettings = ["brightness", "contrast", "saturation"];
const booleanSettings = ["scanLines", "hanoverBars", "chromaSubsampling", "delayLine"];
const configurationKeys = Object.freeze({
  brightness: "brightness",
  contrast: "contrast",
  saturation: "saturation",
  scan_lines: "scanLines",
  hanover_bars: "hanoverBars",
  chroma_subsampling: "chromaSubsampling",
  delay_line: "delayLine",
  delay_type: "delayType",
  chip_revision: "chipRevision",
});

function requireObject(value, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
}

export function normalizeSettings(overrides = {}) {
  requireObject(overrides, "settings");
  for (const key of Object.keys(overrides)) {
    if (!Object.hasOwn(DEFAULT_SETTINGS, key)) {
      throw new TypeError(`unknown setting: ${key}`);
    }
  }
  const settings = { ...DEFAULT_SETTINGS, ...overrides };
  for (const key of numericSettings) {
    if (
      typeof settings[key] !== "number" ||
      !Number.isFinite(settings[key]) ||
      settings[key] < 0 ||
      settings[key] > 100
    ) {
      throw new RangeError(`${key} must be a finite number from 0 through 100`);
    }
  }
  for (const key of booleanSettings) {
    if (typeof settings[key] !== "boolean") {
      throw new TypeError(`${key} must be a Boolean`);
    }
  }
  if (!["full-chroma", "u-only-1084"].includes(settings.delayType)) {
    throw new RangeError("delayType must be full-chroma or u-only-1084");
  }
  if (!["vicii-normal", "vicii-first"].includes(settings.chipRevision)) {
    throw new RangeError("chipRevision must be vicii-normal or vicii-first");
  }
  return Object.freeze(settings);
}

// Version-1 JSON is the existing native configuration format, not a second
// browser-specific schema. Partial settings use normalizeSettings instead.
export function settingsFromConfiguration(configuration) {
  requireObject(configuration, "configuration");
  for (const key of Object.keys(configuration)) {
    if (key !== "version" && !Object.hasOwn(configurationKeys, key)) {
      throw new TypeError(`unknown configuration key: ${key}`);
    }
  }
  if (configuration.version !== 1) {
    throw new RangeError("configuration version must be 1");
  }
  const settings = {};
  for (const [key, setting] of Object.entries(configurationKeys)) {
    if (!Object.hasOwn(configuration, key)) {
      throw new TypeError(`missing configuration key: ${key}`);
    }
    settings[setting] = configuration[key];
  }
  return normalizeSettings(settings);
}

export function configurationFromSettings(overrides = {}) {
  const settings = normalizeSettings(overrides);
  const configuration = { version: 1 };
  for (const [key, setting] of Object.entries(configurationKeys)) {
    configuration[key] = settings[setting];
  }
  return Object.freeze(configuration);
}

export function createIndexedImage({ width, height, indices }) {
  validateDimensions(width, height);
  if (!(indices instanceof Uint8Array)) {
    throw new TypeError("indices must be a Uint8Array");
  }
  if (indices.length !== width * height) {
    throw new RangeError(`expected ${width * height} color indices, got ${indices.length}`);
  }
  // Own a snapshot so later mutation of the caller's input cannot change an
  // already-prepared render. A returned typed array is still mutable.
  const snapshot = new Uint8Array(indices);
  for (let offset = 0; offset < snapshot.length; offset++) {
    if (snapshot[offset] > 15) {
      throw new RangeError(`invalid C64 color index ${snapshot[offset]} at offset ${offset}`);
    }
  }
  return Object.freeze({ width, height, indices: snapshot });
}

// Both drawing modes share this geometry; signal RGB retains the source raster.
export function outputDimensions(
  output,
  { width = INPUT_WIDTH, height = INPUT_HEIGHT } = {},
  aspectCorrection = true,
) {
  validateDimensions(width, height);
  if (typeof aspectCorrection !== "boolean") {
    throw new TypeError("aspectCorrection must be a Boolean");
  }
  if (output === "signal-rgb") {
    return Object.freeze({ width, height });
  }
  const scale = output === "2x" ? 2 : output === "3x" ? 3 : null;
  if (scale === null) {
    throw new RangeError(`unsupported Canvas output: ${output}`);
  }
  const size = aspectCorrection
    ? { width: Math.round((width * scale * 15) / 16), height: (height - 1) * scale + 1 }
    : { width: width * scale, height: height * scale };
  validateDimensions(size.width, size.height);
  return Object.freeze(size);
}
