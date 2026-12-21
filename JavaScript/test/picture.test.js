import test from "node:test";
import assert from "node:assert/strict";
import { CANONICAL_PALETTE, C64_COLOR_TOLERANCE, largestProposedColorDistance, prepareImageImport } from "../src/internal/import.js";
import { KNOWN_PALETTE_DATA } from "../src/internal/import/known-palette-data.js";
import { preparePicture, pictureValues } from "../src/internal/picture.js";
import { PIXEL_ASPECT_PRESETS, activePixelAspect, pixelAspectValue } from "../src/internal/geometry.js";
import { readPNGPixels } from "./png-pixels.js";

const resources = new URL("../../Tests/CRTDisplayKitTests/Resources/", import.meta.url);
const row = (colors, alpha = () => 255) => ({
  width: colors.length,
  height: 1,
  rgba: Uint8Array.from(colors.flatMap((value, i) => [value >> 16, (value >> 8) & 255, value & 255, alpha(i)])),
});
const hex = (text) => text.split(" ").map((value) => Number.parseInt(value, 16));

// As C64ColorMatchTests: every catalog palette is C64 colors, black and white and a few grays are, and sixteen-color
// palettes of other machines are not.
test("every catalog palette's colors are C64 colors", () => {
  for (const palette of KNOWN_PALETTE_DATA) {
    const colors = palette.entries.map(([rgb]) => rgb);
    const mappings = palette.entries.map(([rgb, index]) => ({ sourceColor: { r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255 }, targetIndex: index }));
    assert.ok(largestProposedColorDistance(mappings) <= C64_COLOR_TOLERANCE, palette.id);
    assert.equal(preparePicture(row(colors)).kind, "c64", palette.id);
  }
  const canonical = row(CANONICAL_PALETTE.map(({ r, g, b }) => (r << 16) | (g << 8) | b));
  assert.equal(largestProposedColorDistance(prepareImageImport(canonical).proposedMappings), 0);
});

test("black and white and a few grays are C64 colors", () => {
  const blackAndWhite = prepareImageImport(row(hex("000000 ffffff")));
  assert.equal(largestProposedColorDistance(blackAndWhite.proposedMappings), 0);
  assert.equal(preparePicture(row(hex("000000 ffffff"))).kind, "c64");
  const grays = row(hex("000000 555555 aaaaaa ffffff"));
  assert.ok(largestProposedColorDistance(prepareImageImport(grays).proposedMappings) < 4);
  assert.equal(preparePicture(grays).kind, "c64");
});

test("other machines' sixteen-color palettes are pictures in their own colors", () => {
  const palettes = {
    EGA: "000000 0000aa 00aa00 00aaaa aa0000 aa00aa aa5500 aaaaaa 555555 5555ff 55ff55 55ffff ff5555 ff55ff ffff55 ffffff",
    "PICO-8": "000000 1d2b53 7e2553 008751 ab5236 5f574f c2c3c7 fff1e8 ff004d ffa300 ffec27 00e436 29adff 83769c ff77a8 ffccaa",
    "ZX Spectrum": "000000 0000d7 d70000 d700d7 00d700 00d7d7 d7d700 d7d7d7 0000ff ff0000 ff00ff 00ff00 00ffff ffff00 ffffff",
  };
  for (const [name, text] of Object.entries(palettes)) {
    const input = row(hex(text));
    assert.ok(largestProposedColorDistance(prepareImageImport(input).proposedMappings) > 31, name);
    const picture = preparePicture(input);
    assert.equal(picture.kind, "rgb", name);
    assert.equal(picture.preparedImport, null, name);
  }
});

test("more than sixteen colors or partial transparency make a picture in its own colors; no visible pixel fails", () => {
  const seventeen = row([...CANONICAL_PALETTE.map(({ r, g, b }) => (r << 16) | (g << 8) | b), 0x123456]);
  assert.equal(preparePicture(seventeen).kind, "rgb");
  const translucent = preparePicture(row(hex("ffffff 000000 ffffff"), (i) => (i === 2 ? 128 : 255)));
  assert.equal(translucent.kind, "rgb");
  const { straight, premultiplied } = pictureValues(translucent);
  assert.deepEqual([...straight.subarray(8)], [255, 255, 255, 128]);
  assert.deepEqual([...premultiplied.subarray(8)], [128, 128, 128, 128]);
  assert.throws(() => preparePicture(row(hex("ffffff"), () => 0)), (error) => error.code === "noVisiblePixels");
});

test("the renderer fixtures prepare as their kinds", () => {
  for (const [path, kind] of [
    ["CRTGeomDeluxe/c64-40x25.png", "c64"],
    ["VICE/TestImages/strikeforce-320x200.png", "c64"],
    ["CRTGeomDeluxe/rgb-40x25.png", "rgb"],
    ["CRTGeomDeluxe/rgb-960x6.png", "rgb"],
  ]) {
    const picture = preparePicture(readPNGPixels(new URL(path, resources)));
    assert.equal(picture.kind, kind, path);
    assert.equal(picture.preparedImport === null, kind === "rgb", path);
  }
});

// A caller who knows what a picture is names its kind, and its colors decide nothing.
test("a named kind maps or keeps colors whatever they are", () => {
  const spectrum = row(hex("000000 0000d7 d70000 d700d7 00d700 00d7d7 d7d700 d7d7d7 0000ff ff0000 ff00ff 00ff00 00ffff ffff00 ffffff"));
  const mapped = preparePicture(spectrum, { kind: "c64" });
  assert.equal(mapped.kind, "c64");
  assert.equal(mapped.hasC64Colors, false);
  assert.equal(new Set(mapped.preparedImport.accept().acceptedMappings.map((m) => m.targetIndex)).size, 15);

  const canonical = row(CANONICAL_PALETTE.map(({ r, g, b }) => (r << 16) | (g << 8) | b));
  assert.equal(preparePicture(canonical, { kind: "c64" }).hasC64Colors, true);
  const kept = preparePicture(canonical, { kind: "rgb" });
  assert.equal(kept.kind, "rgb");
  assert.equal(kept.hasC64Colors, null);
  assert.deepEqual([...pictureValues(kept).straight], [...canonical.rgba]);
});

test("a named kind fails where it can't be prepared, and never falls back to the other", () => {
  const code = (expected) => (error) => error.domain === "preparation" && error.code === expected;
  const seventeen = row([...CANONICAL_PALETTE.map(({ r, g, b }) => (r << 16) | (g << 8) | b), 0x123456]);
  assert.throws(() => preparePicture(seventeen, { kind: "c64" }), code("tooManyColors"));
  assert.throws(() => preparePicture(row(hex("ffffff"), () => 128), { kind: "c64" }), code("partiallyTransparentPixel"));
  for (const kind of ["c64", "rgb"]) {
    assert.throws(() => preparePicture(row(hex("ffffff"), () => 0), { kind }), code("noVisiblePixels"));
    assert.throws(() => preparePicture(row(hex("ffffff 000000")), { kind, limits: { maximumDimension: 1, maximumPixelCount: 1 } }), code("imageTooLarge"));
  }
  assert.throws(() => preparePicture(row(hex("ffffff")), { kind: "nes" }), code("invalidPictureKind"));
});

test("the default pixel aspect follows the kind, and a chosen one applies to either", () => {
  for (const [kind, name] of [["c64", "c64"], ["rgb", "square"]]) {
    assert.equal(activePixelAspect("auto", kind), name);
    assert.equal(pixelAspectValue("auto", kind), PIXEL_ASPECT_PRESETS[name]);
    assert.equal(pixelAspectValue("neo-geo", kind), PIXEL_ASPECT_PRESETS["neo-geo"]);
  }
});
