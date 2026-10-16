// Metadata-only port of C64PNGMetadata; no IDAT decompression or pixel decoder.
import { byteArray, CANONICAL_PALETTE, colorKey, fail } from "./shared.js";

const metadataBrands = new WeakSet();

export function isPNGMetadata(value) {
  return metadataBrands.has(value);
}

export function inspectPNGHeader(input) {
  const b = byteArray(input, "pngMetadata"),
    signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 8 || !signature.every((v, i) => b[i] === v)) {
    fail("pngMetadata", "invalidSignature");
  }
  if (b.length < 33) {
    fail("pngMetadata", "truncatedChunk");
  }

  const integer = (i) => b[i] * 0x1000000 + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];

  if (String.fromCharCode(...b.subarray(12, 16)) !== "IHDR") {
    fail("pngMetadata", "invalidChunkOrder", { chunk: String.fromCharCode(...b.subarray(12, 16)) });
  }
  if (integer(8) !== 13) {
    fail("pngMetadata", "invalidHeader");
  }
  let crc = 0xffffffff;
  for (let i = 12; i < 29; i++) {
    crc ^= b[i];
    for (let n = 0; n < 8; n++) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  if ((crc ^ 0xffffffff) >>> 0 !== integer(29)) {
    fail("pngMetadata", "invalidChunkChecksum", { chunk: "IHDR" });
  }
  return headerFields(b, 16);
}

function headerFields(bytes, start) {
  const integer = (i) =>
    bytes[i] * 0x1000000 + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];

  const width = integer(start),
    height = integer(start + 4),
    bitDepth = bytes[start + 8],
    colorType = bytes[start + 9];
  const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
  if (
    !width ||
    !height ||
    width > 0x7fffffff ||
    height > 0x7fffffff ||
    !depths[colorType]?.includes(bitDepth) ||
    bytes[start + 10] !== 0 ||
    bytes[start + 11] !== 0 ||
    bytes[start + 12] > 1
  ) {
    fail("pngMetadata", "invalidHeader");
  }
  return { width, height, bitDepth, colorType, interlaceMethod: bytes[start + 12] };
}

export function readPNGMetadata(input) {
  const bytes = byteArray(input, "pngMetadata"),
    signature = [137, 80, 78, 71, 13, 10, 26, 10];

  const error = (code, chunk) => fail("pngMetadata", code, chunk === undefined ? {} : { chunk });

  if (bytes.length < 8 || !signature.every((byte, i) => bytes[i] === byte)) {
    error("invalidSignature");
  }

  const uint32 = (i) =>
    bytes[i] * 0x1000000 + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3];

  const crc32 = (start, end) => {
    let crc = 0xffffffff;
    for (let i = start; i < end; i++) {
      crc ^= bytes[i];
      for (let bit = 0; bit < 8; bit++) {
        crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  let offset = 8,
    header = null,
    palette = null,
    transparency = null,
    sawImageData = false;
  while (offset < bytes.length) {
    if (bytes.length - offset < 12) {
      error("truncatedChunk");
    }
    const length = uint32(offset),
      start = offset + 8,
      end = start + length;
    if (length > 0x7fffffff || length > bytes.length - offset - 12) {
      error("truncatedChunk");
    }
    const typeBytes = Array.from(bytes.subarray(offset + 4, start));
    if (
      !typeBytes.every((v) => (v >= 65 && v <= 90) || (v >= 97 && v <= 122)) ||
      typeBytes[2] & 32
    ) {
      error("invalidChunkType");
    }
    const type = String.fromCharCode(...typeBytes);
    if (!header && type !== "IHDR") {
      error("invalidChunkOrder", type);
    }
    if (type === "IHDR" && length !== 13) {
      error("invalidHeader");
    }
    if (type === "PLTE" && (length === 0 || length > 768 || length % 3)) {
      error("invalidPalette");
    }
    if (type === "tRNS" && (length === 0 || length > 256)) {
      error("invalidTransparency");
    }
    if (type === "IEND" && length !== 0) {
      error("invalidChunkOrder", type);
    }
    if (["IHDR", "PLTE", "tRNS", "IEND"].includes(type) && crc32(offset + 4, end) !== uint32(end)) {
      error("invalidChunkChecksum", type);
    }
    if (type === "IHDR") {
      if (header || offset !== 8) {
        error("invalidChunkOrder", type);
      }
      header = headerFields(bytes, start);
    } else if (type === "PLTE") {
      if (sawImageData || palette || transparency) {
        error("invalidChunkOrder", type);
      }
      if (
        [0, 4].includes(header.colorType) ||
        (header.colorType === 3 && length / 3 > 2 ** header.bitDepth)
      ) {
        error("invalidPalette");
      }
      palette = [];
      for (let i = start; i < end; i += 3) {
        palette.push(Object.freeze({ r: bytes[i], g: bytes[i + 1], b: bytes[i + 2] }));
      }
    } else if (type === "tRNS") {
      if (sawImageData || transparency) {
        error("invalidChunkOrder", type);
      }
      if (header.colorType === 3) {
        if (!palette || length > palette.length) {
          error("invalidTransparency");
        }
      } else if (header.colorType === 0) {
        if (length !== 2) {
          error("invalidTransparency");
        }
      } else if (header.colorType === 2) {
        if (length !== 6) {
          error("invalidTransparency");
        }
      } else {
        error("invalidTransparency");
      }
      transparency = Array.from(bytes.subarray(start, end));
    } else if (type === "IDAT") {
      if (header.colorType === 3 && !palette) {
        error("invalidPalette");
      }
      sawImageData = true;
    } else if (type === "IEND") {
      if (!sawImageData) {
        error("missingImageData");
      }
      const isIndexed = header.colorType === 3;
      const alpha = isIndexed
        ? [
            ...(transparency ?? []),
            ...new Array(palette.length - (transparency?.length ?? 0)).fill(255),
          ]
        : null;
      let layout = null;
      if (
        isIndexed &&
        [16, 17].includes(palette.length) &&
        CANONICAL_PALETTE.every((v, i) => colorKey(v) === colorKey(palette[i]))
      ) {
        if (palette.length === 16) {
          layout = "sixteenColors";
        } else if (
          transparency?.length === 17 &&
          transparency.slice(0, 16).every((v) => v === 255) &&
          transparency[16] === 0
        ) {
          layout = "sixteenColorsAndTransparency";
        }
      }
      const result = Object.freeze({
        ...header,
        palette: palette && Object.freeze(palette),
        transparencyBytes: transparency && Object.freeze(transparency),
        isIndexed,
        paletteEntryCount: palette?.length ?? null,
        indexedPaletteAlpha: alpha && Object.freeze(alpha),
        hasPartialPaletteTransparency: alpha?.some((v) => v !== 0 && v !== 255) ?? false,
        canonicalPaletteLayout: layout,
        declaresCanonicalC64Palette: layout !== null,
      });
      metadataBrands.add(result);
      return result;
    } else if (!(typeBytes[0] & 32)) {
      error("unsupportedCriticalChunk", type);
    }
    offset = end + 4;
  }
  error("missingEnd");
}
