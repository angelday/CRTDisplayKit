// GIF decoding: each frame composited onto the GIF's logical screen as browsers show it, with its delay and the GIF's
// loop count. It decodes in JavaScript rather than through the browser, so a GIF gives the same bytes in every browser
// and in Node, and its palette colors reach the import exactly, without color management.
import { C64ImportError, DEFAULT_IMPORT_LIMITS, validateLimits } from "./import/shared.js";

// The most pixels an animation's frames may hold together: 128 MiB of RGBA, about 320 frames of a 384x272 screen.
export const MAXIMUM_ANIMATION_PIXEL_COUNT = 33_554_432;

function fail(code, details) {
  throw new C64ImportError("gifAdapter", code, details);
}

// Whether bytes start with a GIF signature, GIF87a or GIF89a.
export function isGIF(bytes) {
  return (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  );
}

// The logical screen's size from a GIF's first ten bytes, so a caller can refuse an oversized GIF before reading it.
export function gifScreenSize(bytes) {
  if (!isGIF(bytes) || bytes.length < 10) {
    fail("invalidGIF");
  }
  return { width: bytes[6] | (bytes[7] << 8), height: bytes[8] | (bytes[9] << 8) };
}

// Thrown by the reader when the data ends early; the decoder keeps the frames it completed.
const TRUNCATED = Symbol("truncated");

function reader(bytes) {
  let offset = 0;
  const need = (count) => {
    if (offset + count > bytes.length) {
      throw TRUNCATED;
    }
  };
  return {
    get offset() {
      return offset;
    },
    byte() {
      need(1);
      return bytes[offset++];
    },
    short() {
      need(2);
      offset += 2;
      return bytes[offset - 2] | (bytes[offset - 1] << 8);
    },
    bytes(count) {
      need(count);
      offset += count;
      return bytes.subarray(offset - count, offset);
    },
    // A run of data sub-blocks up to its zero-length terminator, joined.
    subBlocks() {
      const chunks = [];
      let total = 0;
      for (let size = this.byte(); size !== 0; size = this.byte()) {
        chunks.push(this.bytes(size));
        total += size;
      }
      if (chunks.length === 1) {
        return chunks[0];
      }
      const data = new Uint8Array(total);
      let position = 0;
      for (const chunk of chunks) {
        data.set(chunk, position);
        position += chunk.length;
      }
      return data;
    },
  };
}

// A color table of `size` entries as packed 0xRRGGBB values.
function colorTable(read, size) {
  const entries = read.bytes(size * 3),
    table = new Int32Array(size);
  for (let i = 0; i < size; i++) {
    table[i] = (entries[i * 3] << 16) | (entries[i * 3 + 1] << 8) | entries[i * 3 + 2];
  }
  return table;
}

// The frame's color indices in reading order, and how many the data held: a stream that ends early, or a code the
// table does not have yet, leaves the remaining pixels undrawn, as browsers do.
function decodeLZW(data, minimumCodeSize, pixelCount) {
  const indices = new Uint8Array(pixelCount);
  if (minimumCodeSize < 1 || minimumCodeSize > 11) {
    return { indices, count: 0 };
  }
  const clear = 1 << minimumCodeSize,
    end = clear + 1;
  const prefix = new Uint16Array(4096),
    suffix = new Uint8Array(4096),
    first = new Uint8Array(4096),
    lengths = new Uint16Array(4096);
  for (let code = 0; code < clear; code++) {
    suffix[code] = first[code] = code;
    lengths[code] = 1;
  }
  let codeSize = minimumCodeSize + 1,
    next = end + 1,
    previous = -1,
    bits = 0,
    bitCount = 0,
    count = 0;
  for (let i = 0; i < data.length && count < pixelCount; i++) {
    bits |= data[i] << bitCount;
    bitCount += 8;
    while (bitCount >= codeSize && count < pixelCount) {
      const code = bits & ((1 << codeSize) - 1);
      bits >>>= codeSize;
      bitCount -= codeSize;
      if (code === clear) {
        codeSize = minimumCodeSize + 1;
        next = end + 1;
        previous = -1;
        continue;
      }
      if (code === end) {
        return { indices, count };
      }
      if (previous === -1) {
        if (code >= clear) {
          return { indices, count };
        }
        indices[count++] = code;
        previous = code;
        continue;
      }
      if (code > next || (code === next && next === 4096)) {
        return { indices, count };
      }
      if (next < 4096) {
        prefix[next] = previous;
        suffix[next] = code === next ? first[previous] : first[code];
        first[next] = first[previous];
        lengths[next] = lengths[previous] + 1;
        next++;
        if (next === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      }
      // Write the code's string backward from its last pixel, clipped to the frame.
      const length = lengths[code];
      let position = count + length - 1;
      for (let entry = code; ; entry = prefix[entry]) {
        if (position < pixelCount) {
          indices[position] = suffix[entry];
        }
        if (lengths[entry] === 1) {
          break;
        }
        position--;
      }
      count = Math.min(pixelCount, count + length);
      previous = code;
    }
  }
  return { indices, count };
}

// The canvas row each decoded row lands on: in order, or in the four passes of an interlaced frame.
function rowOrder(height, interlaced) {
  const rows = new Uint32Array(height);
  if (!interlaced) {
    for (let y = 0; y < height; y++) rows[y] = y;
    return rows;
  }
  let row = 0;
  for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) {
    for (let y = start; y < height; y += step) rows[row++] = y;
  }
  return rows;
}

// Reads a GIF's blocks: the logical screen, the loop count, and each image with the graphic control that precedes it.
function readBlocks(bytes) {
  const read = reader(bytes);
  read.bytes(6);
  const screenWidth = read.short(),
    screenHeight = read.short(),
    packed = read.byte();
  read.byte(); // background color index: browsers clear to transparent, not to it
  read.byte(); // pixel aspect ratio
  const globalTable = packed & 0x80 ? colorTable(read, 2 << (packed & 7)) : null;
  const images = [];
  let control = null,
    loopCount = null;
  try {
    for (;;) {
      const introducer = read.byte();
      if (introducer === 0x3b) {
        break;
      }
      if (introducer === 0x21) {
        const label = read.byte();
        if (label === 0xf9) {
          const data = read.subBlocks();
          if (data.length >= 4) {
            control = {
              disposal: (data[0] >> 2) & 7,
              transparentIndex: data[0] & 1 ? data[3] : -1,
              delayMilliseconds: (data[1] | (data[2] << 8)) * 10,
            };
          }
        } else if (label === 0xff) {
          const size = read.byte(),
            identifier = String.fromCharCode(...read.bytes(size));
          for (let block = read.byte(); block !== 0; block = read.byte()) {
            const data = read.bytes(block);
            if (
              loopCount === null &&
              (identifier === "NETSCAPE2.0" || identifier === "ANIMEXTS1.0") &&
              data.length >= 3 &&
              data[0] === 1
            ) {
              loopCount = data[1] | (data[2] << 8);
            }
          }
        } else {
          read.subBlocks();
        }
      } else if (introducer === 0x2c) {
        const left = read.short(),
          top = read.short(),
          width = read.short(),
          height = read.short(),
          flags = read.byte();
        const table = flags & 0x80 ? colorTable(read, 2 << (flags & 7)) : globalTable;
        const minimumCodeSize = read.byte(),
          data = read.subBlocks();
        images.push({ left, top, width, height, interlaced: (flags & 0x40) !== 0, table, minimumCodeSize, data, control });
        control = null;
      } else {
        break;
      }
    }
  } catch (error) {
    // A GIF cut short keeps the images it completed, as browsers show them.
    if (error !== TRUNCATED) {
      throw error;
    }
  }
  return { screenWidth, screenHeight, images, loopCount };
}

// Decodes a GIF into its frames on the logical screen, each the canvas as it stands after the frame is drawn and before
// its disposal: straight RGBA, opaque where drawn and clear elsewhere. A transparent index leaves the pixel beneath; an
// index beyond the color table draws opaque black. Disposal 2 clears the frame's rectangle and 3 restores the canvas
// as it was before the frame; the others keep it. A logical screen of zero size takes the frames' extent; frames are
// clipped to the screen.
export function decodeGIF(bytes, { limits = DEFAULT_IMPORT_LIMITS } = {}) {
  if (!isGIF(bytes)) {
    fail("invalidGIF");
  }
  let blocks;
  try {
    blocks = readBlocks(bytes);
  } catch (error) {
    if (error === TRUNCATED) {
      fail("unreadableImage");
    }
    throw error;
  }
  const { images, loopCount } = blocks;
  if (!images.length) {
    fail("noFrames");
  }
  let { screenWidth: width, screenHeight: height } = blocks;
  if (width === 0 || height === 0) {
    width = Math.max(...images.map((image) => image.left + image.width));
    height = Math.max(...images.map((image) => image.top + image.height));
  }
  validateLimits(width, height, limits);
  if (images.length * width * height > MAXIMUM_ANIMATION_PIXEL_COUNT) {
    fail("animationTooLarge", { frameCount: images.length, width, height, maximumPixelCount: MAXIMUM_ANIMATION_PIXEL_COUNT });
  }
  const canvas = new Uint8Array(width * height * 4);
  const frames = [];
  let disposal = null;
  for (const image of images) {
    if (disposal?.saved) {
      canvas.set(disposal.saved);
    } else if (disposal?.clear) {
      const { left, top, right, bottom } = disposal.clear;
      for (let y = top; y < bottom; y++) {
        canvas.fill(0, (y * width + left) * 4, (y * width + right) * 4);
      }
    }
    const control = image.control ?? { disposal: 0, transparentIndex: -1, delayMilliseconds: 0 };
    const saved = control.disposal === 3 ? canvas.slice() : null;
    const { indices, count } = decodeLZW(image.data, image.minimumCodeSize, image.width * image.height);
    const rows = rowOrder(image.height, image.interlaced),
      table = image.table;
    for (let i = 0; i < count; i++) {
      const index = indices[i];
      if (index === control.transparentIndex) {
        continue;
      }
      const x = image.left + (i % image.width),
        y = image.top + rows[Math.floor(i / image.width)];
      if (x >= width || y >= height) {
        continue;
      }
      const color = table && index < table.length ? table[index] : 0,
        offset = (y * width + x) * 4;
      canvas[offset] = color >> 16;
      canvas[offset + 1] = (color >> 8) & 255;
      canvas[offset + 2] = color & 255;
      canvas[offset + 3] = 255;
    }
    frames.push(Object.freeze({ rgba: canvas.slice(), delayMilliseconds: control.delayMilliseconds }));
    disposal =
      control.disposal === 3
        ? { saved }
        : control.disposal === 2
          ? {
              clear: {
                left: Math.min(image.left, width),
                top: Math.min(image.top, height),
                right: Math.min(image.left + image.width, width),
                bottom: Math.min(image.top + image.height, height),
              },
            }
          : null;
  }
  return Object.freeze({ width, height, frames: Object.freeze(frames), loopCount });
}
