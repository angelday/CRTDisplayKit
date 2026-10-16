// Canonical PNG layout adapted from C64IndexedPNGEncoder. Compression bytes may differ.
import { CANONICAL_PALETTE, C64ImportError } from "../import.js";
import { validateLimits, byteArray, DEFAULT_IMPORT_LIMITS } from "../import/shared.js";

const failExport = (code) => {
  throw new C64ImportError("pngExport", code);
};

const throwIfAborted = (signal) => {
  if (signal?.aborted) {
    failExport("aborted");
  }
};

const uint32BE = (value) =>
  Uint8Array.of((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255);

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let n = 0; n < 8; n++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function concatBytes(chunks) {
  const result = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.length;
  }
  return result;
}

function pngChunk(type, payload) {
  const code = Uint8Array.from(type, (c) => c.charCodeAt(0)),
    data = concatBytes([code, payload]);
  return concatBytes([uint32BE(payload.length), data, uint32BE(crc32(data))]);
}

function storedDeflate(raw) {
  let a = 1,
    b = 0;
  for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  const blocks = [Uint8Array.of(0x78, 0x01)];
  for (let offset = 0; offset < raw.length; ) {
    const size = Math.min(65535, raw.length - offset),
      last = offset + size === raw.length,
      inverse = ~size & 65535;
    blocks.push(
      Uint8Array.of(last ? 1 : 0, size & 255, size >>> 8, inverse & 255, inverse >>> 8),
      raw.subarray(offset, offset + size),
    );
    offset += size;
  }
  blocks.push(uint32BE(((b << 16) | a) >>> 0));
  return concatBytes(blocks);
}

// Native DEFLATE is optional; stored blocks keep exports available without it.
async function compress(raw, signal) {
  throwIfAborted(signal);
  if (typeof CompressionStream === "undefined") {
    return storedDeflate(raw);
  }
  let codec;
  try {
    codec = new CompressionStream("deflate");
  } catch {
    return storedDeflate(raw);
  }
  const stream = new Blob([raw]).stream().pipeThrough(codec),
    reader = stream.getReader();
  const pieces = [];
  let abort;
  try {
    const cancellation = new Promise((_, reject) => {
      abort = () => {
        reader.cancel().catch(() => {});
        reject(new C64ImportError("pngExport", "aborted"));
      };
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) {
        abort();
      }
    });
    while (true) {
      const item = await Promise.race([reader.read(), cancellation]);
      if (item.done) {
        break;
      }
      pieces.push(item.value);
    }
    throwIfAborted(signal);
    const compressed = concatBytes(pieces);
    return compressed.length < raw.length + 6 + 5 * Math.ceil(raw.length / 65535)
      ? compressed
      : storedDeflate(raw);
  } catch (error) {
    if (error instanceof C64ImportError) {
      throw error;
    }
    return storedDeflate(raw);
  } finally {
    signal?.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}

function pngHeader(width, height, depth, type) {
  return concatBytes([uint32BE(width), uint32BE(height), Uint8Array.of(depth, type, 0, 0, 0)]);
}

async function encodePNG(width, height, depth, type, raw, extra, signal) {
  const compressed = await compress(raw, signal);
  throwIfAborted(signal);
  return concatBytes([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    pngChunk("IHDR", pngHeader(width, height, depth, type)),
    ...extra,
    pngChunk("IDAT", compressed),
    pngChunk("IEND", new Uint8Array()),
  ]);
}

export async function encodeIndexedPNGBytes(
  input,
  { transparentPixels, signal, limits = DEFAULT_IMPORT_LIMITS } = {},
) {
  throwIfAborted(signal);
  const image = input.indexedImage ?? input,
    width = image.width,
    height = image.height;
  validateLimits(width, height, limits);
  const indices = new Uint8Array(byteArray(image.indices));
  if (indices.length !== width * height) {
    failExport("invalidIndexCount");
  }
  if (indices.some((v) => v > 15)) {
    failExport("invalidColorIndex");
  }
  const supplied = transparentPixels ?? input.transparentPixelMask;
  let mask;
  if (supplied === undefined) {
    mask = new Uint8Array(indices.length);
  } else {
    if (
      (!Array.isArray(supplied) && !(supplied instanceof Uint8Array)) ||
      supplied.length !== indices.length
    ) {
      failExport("invalidMask");
    }
    for (const value of supplied) {
      if (value !== 0 && value !== 1 && value !== false && value !== true) {
        failExport("invalidMask");
      }
    }
    mask = Uint8Array.from(supplied, Number);
  }
  // Transparency reserves index 16, so those PNGs need eight-bit indices.
  const clear = mask.includes(1),
    rowBytes = clear ? width : Math.ceil(width / 2),
    raw = new Uint8Array(height * (rowBytes + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x,
        offset = y * (rowBytes + 1) + 1;
      if (clear) {
        raw[offset + x] = mask[pixel] ? 16 : indices[pixel];
      } else if (x % 2 === 0) {
        raw[offset + (x >> 1)] = indices[pixel] << 4;
      } else {
        raw[offset + (x >> 1)] |= indices[pixel];
      }
    }
  }
  const palette = Uint8Array.from(
      CANONICAL_PALETTE.flatMap((c) => [c.r, c.g, c.b]).concat(clear ? [0, 0, 0] : []),
    ),
    extra = [pngChunk("PLTE", palette)];
  if (clear) {
    extra.push(pngChunk("tRNS", Uint8Array.from([...new Array(16).fill(255), 0])));
  }
  return encodePNG(width, height, clear ? 8 : 4, 3, raw, extra, signal);
}

export async function encodeIndexedPNG(input, options = {}) {
  return new Blob([await encodeIndexedPNGBytes(input, options)], { type: "image/png" });
}

export async function encodeRenderedPNG(frame, { signal, limits = DEFAULT_IMPORT_LIMITS } = {}) {
  throwIfAborted(signal);
  const { width, height } = frame;
  const count = validateLimits(width, height, limits),
    rgba = new Uint8Array(byteArray(frame.rgba));
  if (rgba.length !== count) {
    failExport("invalidRGBACount");
  }
  const rowBytes = width * 3,
    raw = new Uint8Array(height * (rowBytes + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = (y * width + x) * 4,
        output = y * (rowBytes + 1) + 1 + x * 3;
      if (rgba[pixel + 3] !== 255) {
        failExport("nonOpaqueRenderedPixel");
      }
      raw[output] = rgba[pixel];
      raw[output + 1] = rgba[pixel + 1];
      raw[output + 2] = rgba[pixel + 2];
    }
  }
  // Renderer snapshots are opaque sRGB; tag RGB output explicitly.
  return new Blob(
    [await encodePNG(width, height, 8, 2, raw, [pngChunk("sRGB", Uint8Array.of(0))], signal)],
    { type: "image/png" },
  );
}
