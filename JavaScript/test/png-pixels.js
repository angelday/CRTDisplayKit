// Test helper: decodes a non-interlaced 8-bit RGB/RGBA or 1/2/4/8-bit palette PNG
// to RGBA bytes with node:zlib, without color conversion. Node has no Canvas.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export function readPNGPixels(url) {
  const data = readFileSync(url);
  let position = 8;
  let header;
  let palette;
  const compressed = [];
  while (position < data.length) {
    const length = data.readUInt32BE(position);
    const type = data.toString("latin1", position + 4, position + 8);
    const body = data.subarray(position + 8, position + 8 + length);
    if (type === "IHDR") {
      header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], colorType: body[9], interlace: body[12] };
    } else if (type === "PLTE") {
      palette = body;
    } else if (type === "IDAT") {
      compressed.push(body);
    }
    position += 12 + length;
  }
  const { width, height, depth, colorType, interlace } = header;
  const channels = { 2: 3, 3: 1, 6: 4 }[colorType];
  if (interlace || !channels || (colorType !== 3 && depth !== 8)) {
    throw new Error("unsupported test PNG");
  }
  const stride = Math.ceil((width * channels * depth) / 8);
  const step = Math.max(1, (channels * depth) >> 3);
  const raw = inflateSync(Buffer.concat(compressed));
  const rgba = new Uint8ClampedArray(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0, p = 0; y < height; y++, p += stride + 1) {
    const filter = raw[p];
    const line = Uint8Array.from(raw.subarray(p + 1, p + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? line[i - step] : 0;
      const b = previous[i];
      const c = i >= step ? previous[i - step] : 0;
      if (filter === 1) line[i] += a;
      else if (filter === 2) line[i] += b;
      else if (filter === 3) line[i] += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        line[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (colorType === 3) {
        const bit = x * depth;
        const entry = (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        rgba.set([palette[entry * 3], palette[entry * 3 + 1], palette[entry * 3 + 2], 255], o);
      } else {
        rgba.set([line[x * channels], line[x * channels + 1], line[x * channels + 2], channels === 4 ? line[x * channels + 3] : 255], o);
      }
    }
    previous = line;
  }
  return { width, height, rgba };
}
