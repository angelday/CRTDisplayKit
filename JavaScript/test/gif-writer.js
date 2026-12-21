// Writes GIFs for the tests and the browser checks: an encoder independent of the engine's decoder.

// GIF's LZW compression as encoders write it, with variable code sizes and a clear code once the table is full.
export function compress(indices, minimumCodeSize) {
  const clear = 1 << minimumCodeSize,
    end = clear + 1;
  let size = minimumCodeSize + 1,
    next = end + 1,
    table = new Map();
  const bytes = [];
  let bits = 0,
    count = 0;
  const emit = (code) => {
    bits |= code << count;
    count += size;
    while (count >= 8) {
      bytes.push(bits & 255);
      bits >>>= 8;
      count -= 8;
    }
  };
  emit(clear);
  let current = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const key = (current << 8) | indices[i],
      found = table.get(key);
    if (found !== undefined) {
      current = found;
      continue;
    }
    emit(current);
    if (next === 4096) {
      emit(clear);
      next = end + 1;
      size = minimumCodeSize + 1;
      table = new Map();
    } else {
      if (next >= 1 << size) size++;
      table.set(key, next++);
    }
    current = indices[i];
  }
  emit(current);
  emit(end);
  if (count > 0) bytes.push(bits & 255);
  return bytes;
}

const short = (value) => [value & 255, value >> 8];
const subBlocks = (bytes) => {
  const out = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const chunk = bytes.slice(i, i + 255);
    out.push(chunk.length, ...chunk);
  }
  return [...out, 0];
};
// A color table padded to a power of two of at least two entries, and its size field.
const table = (colors) => {
  let field = 0;
  while (2 << field < colors.length) field++;
  const entries = [];
  for (let i = 0; i < 2 << field; i++) {
    const color = colors[i] ?? 0;
    entries.push(color >> 16, (color >> 8) & 255, color & 255);
  }
  return { field, entries };
};

// Writes a GIF: a logical screen, an optional global color table and loop count, and frames, each with its rectangle,
// indices in row order, and optional local table, transparent index, disposal, delay in centiseconds, and interlacing.
export function gif({ width, height, palette, loop, frames }) {
  const bytes = [..."GIF89a"].map((c) => c.charCodeAt(0));
  const global = palette && table(palette);
  bytes.push(...short(width), ...short(height), global ? 0x80 | global.field : 0, 0, 0);
  if (global) bytes.push(...global.entries);
  if (loop !== undefined) {
    bytes.push(0x21, 0xff, 11, ..."NETSCAPE2.0".split("").map((c) => c.charCodeAt(0)), 3, 1, ...short(loop), 0);
  }
  for (const frame of frames) {
    const { left = 0, top = 0, width: w, height: h, indices, colors, transparent, disposal = 0, delay = 0, interlaced = false } = frame;
    if (transparent !== undefined || disposal || delay) {
      bytes.push(0x21, 0xf9, 4, (disposal << 2) | (transparent !== undefined ? 1 : 0), ...short(delay), transparent ?? 0, 0);
    }
    const local = colors && table(colors);
    bytes.push(0x2c, ...short(left), ...short(top), ...short(w), ...short(h), (local ? 0x80 | local.field : 0) | (interlaced ? 0x40 : 0));
    if (local) bytes.push(...local.entries);
    let ordered = indices;
    if (interlaced) {
      ordered = [];
      for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) {
        for (let y = start; y < h; y += step) ordered.push(...indices.slice(y * w, (y + 1) * w));
      }
    }
    const minimumCodeSize = frame.minimumCodeSize ?? Math.max(2, Math.ceil(Math.log2(Math.max(...indices) + 1)));
    bytes.push(minimumCodeSize, ...subBlocks(compress(ordered, minimumCodeSize)));
  }
  bytes.push(0x3b);
  return Uint8Array.from(bytes);
}
