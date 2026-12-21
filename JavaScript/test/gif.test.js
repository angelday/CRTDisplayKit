import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeGIF,
  isGIF,
  gifFrameDuration,
  prepareGIFAnimation,
  prepareImageFile,
  prepareImageImport,
  C64ImportError,
  CANONICAL_PALETTE,
  MAXIMUM_ANIMATION_PIXEL_COUNT,
} from "./api.js";
import { importValueKinds as kinds } from "../src/internal/import/shared.js";
import { gif } from "./gif-writer.js";

const failure = (domain, code) => (error) => error instanceof C64ImportError && error.domain === domain && error.code === code;

// A frame's pixels as packed 0xRRGGBB values, or null where clear.
const colorsOf = ({ rgba }) =>
  Array.from({ length: rgba.length / 4 }, (_, i) =>
    rgba[i * 4 + 3] === 0 ? (assert.deepEqual([...rgba.subarray(i * 4, i * 4 + 3)], [0, 0, 0]), null) : (assert.equal(rgba[i * 4 + 3], 255), (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]),
  );

const R = 0xff0000,
  G = 0x00ff00,
  B = 0x0000ff,
  W = 0xffffff,
  K = 0x000000;

test("frames composite onto the logical screen with offsets, transparency, and each disposal", () => {
  const decoded = decodeGIF(
    gif({
      width: 4,
      height: 3,
      palette: [R, G, B, W],
      frames: [
        { width: 4, height: 3, indices: Array(12).fill(0), disposal: 1, delay: 50 },
        // A transparent pixel keeps the red beneath; disposal 2 clears the rectangle afterward.
        { left: 1, top: 1, width: 2, height: 2, indices: [1, 3, 1, 1], transparent: 3, disposal: 2, delay: 5 },
        // Disposal 3 restores the canvas as it was before this frame.
        { left: 0, top: 0, width: 1, height: 1, indices: [2], disposal: 3, delay: 1 },
        { left: 3, top: 0, width: 1, height: 1, indices: [3] },
      ],
    }),
  );
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 3);
  assert.equal(decoded.loopCount, null);
  assert.deepEqual(decoded.frames.map((frame) => frame.delayMilliseconds), [500, 50, 10, 0]);
  assert.deepEqual(decoded.frames.map(colorsOf), [
    [R, R, R, R, R, R, R, R, R, R, R, R],
    [R, R, R, R, R, G, R, R, R, G, G, R],
    [B, R, R, R, R, null, null, R, R, null, null, R],
    [R, R, R, W, R, null, null, R, R, null, null, R],
  ]);
});

test("an ImageMagick GIF decodes to the frames browsers show", () => {
  // magick (-size 4x4 xc:red, delay 2, dispose none) (-size 2x2 xc:blue +1+1, delay 7, dispose previous)
  //        (-size 1x1 xc:lime +0+0, delay 0, dispose background) (-size 2x1 xc:white +2+3, delay 1) -loop 3
  const bytes = Uint8Array.from(
    atob(
      "R0lGODlhBAAEAPAAAP8AAAAAACH/C05FVFNDQVBFMi4wAwECAAAh+QQEAgAAACwAAAAABAAEAAACBISPCQUAIfkEDAcAAAAsAQABAAIAAgCAAAD/AAAAAgKEUQAh+QQIAAAAACwAAAAAAQABAIAA/wAAAAACAkQBACH5BAQBAAAALAIAAwACAAEAgP///wAAAAICBAoAOw==",
    ),
    (c) => c.charCodeAt(0),
  );
  assert.ok(isGIF(bytes));
  const decoded = decodeGIF(bytes);
  // -loop 3 asks for three plays, which the file records as two repeats.
  assert.equal(decoded.loopCount, 2);
  assert.deepEqual(decoded.frames.map((frame) => frame.delayMilliseconds), [20, 70, 0, 10]);
  const red = Array(16).fill(R);
  const with_ = (changes) => red.map((color, i) => (i in changes ? changes[i] : color));
  assert.deepEqual(decoded.frames.map(colorsOf), [
    red,
    with_({ 5: B, 6: B, 9: B, 10: B }),
    with_({ 0: G }),
    with_({ 0: null, 14: W, 15: W }),
  ]);
});

test("LZW streams decode through table growth, full tables, and codes defined by their own use", () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x80000000;
  for (const minimumCodeSize of [2, 3, 5, 8]) {
    const colors = 1 << minimumCodeSize;
    const palette = Array.from({ length: colors }, (_, i) => i * 0x010101);
    for (const pattern of ["random", "runs", "single"]) {
      const width = 96,
        height = 80;
      const indices = Array.from({ length: width * height }, (_, i) =>
        pattern === "random" ? Math.floor(random() * colors) : pattern === "runs" ? Math.floor(i / 37) % colors : colors - 1,
      );
      const decoded = decodeGIF(gif({ width, height, palette, frames: [{ width, height, indices, minimumCodeSize }] }));
      assert.deepEqual(colorsOf(decoded.frames[0]), indices.map((index) => palette[index]), `${pattern} at ${minimumCodeSize} bits`);
    }
  }
});

test("interlaced frames, local color tables, and out-of-range indices", () => {
  const indices = Array.from({ length: 18 }, (_, i) => Math.floor(i / 2));
  const palette = Array.from({ length: 9 }, (_, i) => 0x100000 * (i + 1));
  const decoded = decodeGIF(
    gif({
      width: 2,
      height: 9,
      palette: [W],
      frames: [
        { width: 2, height: 9, indices, colors: palette, interlaced: true },
        // An index beyond the two-entry global table draws opaque black.
        { width: 1, height: 1, indices: [3] },
      ],
    }),
  );
  assert.deepEqual(colorsOf(decoded.frames[0]), indices.map((index) => palette[index]));
  assert.equal(colorsOf(decoded.frames[1])[0], K);
});

test("frames are clipped to the logical screen, and a screen of zero size takes the frames' extent", () => {
  const clipped = decodeGIF(gif({ width: 2, height: 1, palette: [R, B], frames: [{ left: 1, width: 3, height: 2, indices: [1, 1, 1, 1, 1, 1] }] }));
  assert.deepEqual(colorsOf(clipped.frames[0]), [null, B]);
  const extent = decodeGIF(gif({ width: 0, height: 0, palette: [R, B], frames: [{ left: 1, top: 1, width: 1, height: 1, indices: [0] }] }));
  assert.equal(extent.width, 2);
  assert.equal(extent.height, 2);
  assert.deepEqual(colorsOf(extent.frames[0]), [null, null, null, R]);
});

test("short delays show for 100 ms as browsers show them, and the loop count sets the plays", async () => {
  assert.deepEqual([0, 10, 20, 70, 1000].map(gifFrameDuration), [100, 100, 20, 70, 1000]);
  const frames = [
    { width: 1, height: 1, indices: [0], delay: 0 },
    { width: 1, height: 1, indices: [1], delay: 1 },
    { width: 1, height: 1, indices: [0], delay: 2 },
  ];
  const animation = await prepareGIFAnimation(gif({ width: 1, height: 1, palette: [K, W], frames }));
  assert.deepEqual(animation.frames.map((frame) => [frame.delayMilliseconds, frame.durationMilliseconds]), [[0, 100], [10, 100], [20, 20]]);
  assert.equal(animation.iterations, 1);
  for (const [loop, iterations] of [[0, Infinity], [1, 2], [3, 4]]) {
    assert.equal((await prepareGIFAnimation(gif({ width: 1, height: 1, palette: [K, W], loop, frames }))).iterations, iterations);
  }
});

test("a malformed GIF fails, and one cut short keeps the frames it completed", () => {
  const two = gif({ width: 1, height: 1, palette: [K, W], frames: [{ width: 1, height: 1, indices: [0] }, { width: 1, height: 1, indices: [1] }] });
  assert.throws(() => decodeGIF(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)), failure("gifAdapter", "invalidGIF"));
  assert.throws(() => decodeGIF(two.subarray(0, 12)), failure("gifAdapter", "unreadableImage"));
  assert.throws(() => decodeGIF(gif({ width: 1, height: 1, palette: [K, W], frames: [] })), failure("gifAdapter", "noFrames"));
  assert.equal(decodeGIF(two.subarray(0, two.length - 1)).frames.length, 2, "without the trailer");
  assert.equal(decodeGIF(two.subarray(0, two.length - 4)).frames.length, 1, "cut in the second frame");
  // Three 1x1 frames on a 4096x4096 screen hold 48 Mi pixels together.
  const large = gif({ width: 4096, height: 4096, palette: [K, W], frames: Array(3).fill({ width: 1, height: 1, indices: [1] }) });
  assert.ok(3 * 4096 * 4096 > MAXIMUM_ANIMATION_PIXEL_COUNT);
  assert.throws(() => decodeGIF(large), failure("gifAdapter", "animationTooLarge"));
  assert.throws(() => decodeGIF(gif({ width: 5, height: 1, palette: [K, W], frames: [{ width: 1, height: 1, indices: [1] }] }), { limits: { maximumDimension: 4 } }), failure("preparation", "imageTooLarge"));
});

const C = CANONICAL_PALETTE.map(({ r, g, b }) => (r << 16) | (g << 8) | b);

test("an animation of C64 colors is C64 art, including colors only later frames use", async () => {
  // Pepto's light blue appears only in the second frame.
  const bytes = gif({
    width: 2,
    height: 1,
    palette: [K, W, 0x6c5eb5],
    loop: 0,
    frames: [
      { width: 2, height: 1, indices: [0, 1], delay: 4 },
      { width: 2, height: 1, indices: [1, 2], delay: 4 },
    ],
  });
  const animation = await prepareGIFAnimation(bytes);
  assert.equal(kinds.get(animation), "animation");
  assert.equal(animation.kind, "c64");
  assert.equal(animation.hasC64Colors, true);
  assert.equal(animation.width, 2);
  assert.equal(animation.height, 1);
  assert.equal(animation.iterations, Infinity);
  assert.ok(Object.isFrozen(animation) && Object.isFrozen(animation.frames) && Object.isFrozen(animation.frames[0]));
  const [first, second] = animation.frames.map((frame) => frame.picture);
  assert.deepEqual(Array.from(first.preparedImport.accept().indexedImage.indices), [0, 1]);
  assert.deepEqual(Array.from(second.preparedImport.accept().indexedImage.indices), [1, 14]);
});

test("a color maps to the same index in every frame, whichever colors it appears beside", async () => {
  // Alone, 0x808080 would map to a gray; beside the canonical gray, light gray, and dark gray it maps elsewhere.
  const gray = 0x808080;
  const alone = prepareImageImport({ width: 2, height: 1, rgba: Uint8Array.of(0, 0, 0, 255, 128, 128, 128, 255) });
  const together = prepareImageImport({
    width: 5,
    height: 1,
    rgba: Uint8Array.from([K, gray, C[11], C[12], C[15]].flatMap((c) => [c >> 16, (c >> 8) & 255, c & 255, 255])),
  });
  const target = (prepared) => prepared.proposedMappings.find((m) => m.sourceColor.r === 128).targetIndex;
  assert.notEqual(target(alone), target(together), "the frames' own proposals would disagree");
  const bytes = gif({
    width: 4,
    height: 1,
    palette: [K, gray, C[11], C[12], C[15]],
    loop: 0,
    frames: [
      { width: 4, height: 1, indices: [0, 1, 0, 1], delay: 4 },
      { width: 4, height: 1, indices: [1, 2, 3, 4], delay: 4 },
    ],
  });
  // Moved off the grays, 0x808080 is too far from its index for C64 colors, so the animation is named C64 art.
  const animation = await prepareGIFAnimation(bytes, { kind: "c64" });
  assert.equal(animation.kind, "c64");
  assert.equal(animation.hasC64Colors, false);
  const [first, second] = animation.frames.map((frame) => frame.picture);
  assert.equal(first.kind, "c64");
  assert.equal(target(first.preparedImport), target(together), "the first frame maps the gray as the animation does");
  assert.equal(target(second.preparedImport), target(together));
  assert.deepEqual(Array.from(second.preparedImport.accept().indexedImage.indices), [target(together), 11, 12, 15]);
  assert.equal(first.preparedImport.sourceColors.length, 2, "each frame keeps its own colors");
});

test("an animation's colors decide its kind together, and a named kind overrides them", async () => {
  // Sixteen colors in each frame and twenty together: a picture in its own colors, and too many for C64 art.
  const palette = Array.from({ length: 20 }, (_, i) => i * 0x0b0d0f);
  const frames = [0, 4].map((offset) => ({ width: 16, height: 1, indices: Array.from({ length: 16 }, (_, i) => i + offset) }));
  const wide = gif({ width: 16, height: 1, palette, frames });
  const own = await prepareGIFAnimation(wide);
  assert.equal(own.kind, "rgb");
  assert.equal(own.hasC64Colors, null);
  assert.equal(own.frames[1].picture.kind, "rgb");
  assert.equal(own.frames[1].picture.preparedImport, null);
  await assert.rejects(prepareGIFAnimation(wide, { kind: "c64" }), failure("preparation", "tooManyColors"));
  // EGA's colors are not C64 colors, unless the caller says the animation is C64 art.
  const ega = [0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa, 0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff];
  const egaFrames = [0, 8].map((offset) => ({ width: 8, height: 1, indices: Array.from({ length: 8 }, (_, i) => i + offset) }));
  const egaGIF = gif({ width: 8, height: 1, palette: ega, frames: egaFrames });
  assert.equal((await prepareGIFAnimation(egaGIF)).kind, "rgb");
  const named = await prepareGIFAnimation(egaGIF, { kind: "c64" });
  assert.equal(named.kind, "c64");
  assert.equal(named.hasC64Colors, false);
  const canonical = gif({ width: 2, height: 1, palette: [C[0], C[1]], frames: [{ width: 2, height: 1, indices: [0, 1] }, { width: 2, height: 1, indices: [1, 0] }] });
  assert.equal((await prepareGIFAnimation(canonical, { kind: "rgb" })).kind, "rgb");
  await assert.rejects(prepareGIFAnimation(canonical, { kind: "C64" }), failure("preparation", "invalidPictureKind"));
});

test("a fully clear frame keeps its place; an animation needs a visible pixel", async () => {
  const frames = [
    { width: 2, height: 1, indices: [0, 1], disposal: 2 },
    { width: 2, height: 1, indices: [2, 2], transparent: 2 },
  ];
  for (const kind of [undefined, "rgb"]) {
    const animation = await prepareGIFAnimation(gif({ width: 2, height: 1, palette: [C[0], C[1], C[2], C[3]], frames }), { kind });
    assert.equal(animation.frames.length, 2);
    assert.equal(animation.kind, kind ?? "c64");
  }
  const clear = await prepareGIFAnimation(gif({ width: 2, height: 1, palette: [C[0], C[1], C[2], C[3]], frames }));
  assert.deepEqual(Array.from(clear.frames[1].picture.preparedImport.transparentPixelMask), [1, 1]);
  const none = gif({ width: 1, height: 1, palette: [K, W], frames: [{ width: 1, height: 1, indices: [1], transparent: 1 }] });
  for (const kind of [undefined, "c64", "rgb"]) {
    await assert.rejects(prepareGIFAnimation(none, { kind }), failure("preparation", "noVisiblePixels"));
  }
});

test("GIF input comes as bytes, a Blob, or an ArrayBuffer, and an image file is recognized by its signature", async () => {
  const bytes = gif({ width: 2, height: 1, palette: [C[0], C[1]], frames: [{ width: 2, height: 1, indices: [0, 1] }] });
  for (const input of [bytes, bytes.buffer.slice(0), new Blob([bytes])]) {
    const animation = await prepareImageFile(input);
    assert.equal(kinds.get(animation), "animation");
    assert.equal(animation.frames.length, 1);
  }
  await assert.rejects(prepareGIFAnimation("GIF89a"), failure("gifAdapter", "invalidGIFInput"));
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(prepareGIFAnimation(bytes, { signal: aborted.signal }), failure("gifAdapter", "aborted"));
  const oversized = gif({ width: 9, height: 1, palette: [K, W], frames: [{ width: 1, height: 1, indices: [1] }] });
  await assert.rejects(prepareGIFAnimation(new Blob([oversized]), { limits: { maximumDimension: 8 } }), failure("preparation", "imageTooLarge"));
  // PNG bytes go to the PNG path, which needs a browser to decode.
  await assert.rejects(prepareImageFile(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)), (error) => error instanceof C64ImportError && error.domain !== "gifAdapter");
});
