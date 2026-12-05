// Sharp, palette-only previews of indexed images, without CRT processing.
import { createIndexedImage } from "./contract.js";

// Maps indices through a 16-color RGB palette at an output size, sampling source pixels nearest to each output
// pixel's center. The caller supplies the palette and geometry.
export function renderPixels(input, { palette, width, height, transparentPixels }) {
  const image = createIndexedImage(input);
  if (transparentPixels !== undefined && transparentPixels.length !== image.indices.length) {
    throw new RangeError("pixel transparency mask must match the input raster");
  }
  const rowBytes = width * 4;
  const rgba = new Uint8ClampedArray(rowBytes * height);
  // Map indices through the palette without spatial CRT processing.
  // Sample output-pixel centers deterministically, including exact boundaries.
  for (let y = 0; y < height; y++) {
    const sourceY = Math.floor(((y + 0.5) * image.height) / height),
      row = y * rowBytes;
    for (let x = 0; x < width; x++) {
      const source = sourceY * image.width + Math.floor(((x + 0.5) * image.width) / width),
        target = row + x * 4;
      if (transparentPixels?.[source]) {
        continue;
      }
      const color = palette[image.indices[source]];
      rgba[target] = color[0];
      rgba[target + 1] = color[1];
      rgba[target + 2] = color[2];
      rgba[target + 3] = 255;
    }
  }
  return { width, height, rgba };
}
