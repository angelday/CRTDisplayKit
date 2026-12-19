// Indexed images and the outputs they draw at. Inputs describe their actual
// raster; source-cell expansion belongs before this boundary.
export const MAX_CANVAS_PIXELS = 16_777_216;
export const MAX_CANVAS_DIMENSION = 16_384;

// VICE renders its CRT only at double size: 2x, the default, is its window at double size and 3x the same frame
// enlarged.
export const OUTPUTS = Object.freeze(["2x", "3x"]);
export const DEFAULT_OUTPUT = "2x";

export function validateOutput(output) {
  if (!OUTPUTS.includes(output)) {
    throw new RangeError(`unsupported output: ${output}`);
  }
  return output;
}

export function validateDimensions(width, height) {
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
