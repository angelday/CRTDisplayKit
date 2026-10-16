// Internal identities let browser adapters reuse reviewed values without duck typing.
export const importValueKinds = new WeakMap();

export class C64ImportError extends Error {
  constructor(domain, code, details = {}) {
    super(`${domain}: ${code}`);
    this.name = "C64ImportError";
    this.domain = domain;
    this.code = code;
    this.details = Object.freeze({ ...details });
  }
}

export function fail(domain, code, details) {
  throw new C64ImportError(domain, code, details);
}

export function colorKey({ r, g, b }) {
  return (r << 16) | (g << 8) | b;
}

export function ownColor(value) {
  if (
    !value ||
    ![value.r, value.g, value.b].every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
  ) {
    fail("mapping", "invalidRGBColor");
  }
  return Object.freeze({ r: value.r, g: value.g, b: value.b });
}

export const CANONICAL_PALETTE = Object.freeze(
  [
    0x000000, 0xffffff, 0x813338, 0x75cec8, 0x8e3c97, 0x56ac4d, 0x2e2c9b, 0xedf171, 0x8e5029,
    0x553800, 0xc46c71, 0x4a4a4a, 0x7b7b7b, 0xa9ff9f, 0x706deb, 0xb2b2b2,
  ].map((value) => Object.freeze({ r: value >> 16, g: (value >> 8) & 255, b: value & 255 })),
);
export const CANONICAL_COLOR_NAMES = Object.freeze([
  "black",
  "white",
  "red",
  "cyan",
  "purple",
  "green",
  "blue",
  "yellow",
  "orange",
  "brown",
  "light red",
  "dark gray",
  "gray",
  "light green",
  "light blue",
  "light gray",
]);
export const DEFAULT_IMPORT_LIMITS = Object.freeze({
  maximumPixelCount: 16_777_216,
  maximumDimension: 16_384,
});

export function validateDimensions(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    fail("preparation", "invalidDimensions", { width, height });
  }
  const count = width * height * 4;
  if (!Number.isSafeInteger(count)) {
    fail("preparation", "dimensionOverflow", { width, height });
  }
  return count;
}

export function validateLimits(width, height, supplied = DEFAULT_IMPORT_LIMITS) {
  if (supplied === null || typeof supplied !== "object" || Array.isArray(supplied)) {
    fail("preparation", "invalidLimits");
  }
  const limits = {
    maximumPixelCount: supplied.maximumPixelCount ?? DEFAULT_IMPORT_LIMITS.maximumPixelCount,
    maximumDimension: supplied.maximumDimension ?? DEFAULT_IMPORT_LIMITS.maximumDimension,
  };
  if (
    !Number.isSafeInteger(limits.maximumPixelCount) ||
    !Number.isSafeInteger(limits.maximumDimension) ||
    limits.maximumPixelCount <= 0 ||
    limits.maximumDimension <= 0
  ) {
    fail("preparation", "invalidLimits");
  }
  const count = validateDimensions(width, height);
  if (
    width > limits.maximumDimension ||
    height > limits.maximumDimension ||
    count / 4 > limits.maximumPixelCount
  ) {
    fail("preparation", "imageTooLarge", { width, height, ...limits });
  }
  return count;
}

export function byteArray(value, domain = "preparation") {
  if (!(value instanceof Uint8Array) && !(value instanceof Uint8ClampedArray)) {
    fail(domain, "invalidByteBuffer");
  }
  return value;
}

export function validateMappings(sourceColors, mappings) {
  if (!Array.isArray(mappings)) {
    fail("mapping", "invalidMappings");
  }
  const expected = new Set(sourceColors.map(colorKey)),
    targets = new Set(),
    byColor = new Map();
  for (const item of mappings) {
    const color = ownColor(item.sourceColor),
      key = colorKey(color),
      target = item.targetIndex;
    if (!expected.has(key)) {
      fail("mapping", "missingSourceColor", { sourceColor: color });
    }
    if (!Number.isInteger(target) || target < 0 || target > 15) {
      fail("mapping", "invalidTargetIndex", { targetIndex: target });
    }
    if (byColor.has(key)) {
      fail("mapping", "duplicateSourceColor", { sourceColor: color });
    }
    if (targets.has(target)) {
      fail("mapping", "duplicateTargetIndex", { targetIndex: target });
    }
    byColor.set(key, target);
    targets.add(target);
  }
  for (const sourceColor of sourceColors) {
    if (!byColor.has(colorKey(sourceColor))) {
      fail("mapping", "missingSourceColor", { sourceColor });
    }
  }
  return byColor;
}
