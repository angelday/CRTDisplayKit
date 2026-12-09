import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { CANONICAL_PALETTE } from "../src/internal/import.js";
import { outputGeometry } from "../src/internal/geometry.js";
import { PAL_PIXEL_ASPECT } from "../src/internal/vice/presentation.js";
import {
  CRT_GEOM_DELUXE_RANGES,
  DEFAULT_CRT_GEOM_DELUXE_SETTINGS,
  isCRTGeomDeluxeShaderPreset,
  normalizeCRTGeomDeluxeSettings,
} from "../src/internal/crt-geom-deluxe/settings.js";
import { crtGeomDeluxeDisplayPalette, renderCRTGeomDeluxe, renderCRTGeomDeluxeDisplay } from "../src/internal/crt-geom-deluxe/renderer.js";
import {
  CRT_GEOM_DELUXE_TOLERANCE,
  crtGeomDeluxeDifference,
  withinCRTGeomDeluxeTolerance,
} from "../src/internal/crt-geom-deluxe/tolerance.js";
import { readPNGPixels } from "./png-pixels.js";

const resources = new URL("../../Tests/CRTDisplayKitTests/Resources/", import.meta.url);
const vectors = JSON.parse(readFileSync(new URL("CRTGeomDeluxe/renderer-vectors.json", resources), "utf8"));
const canonical = new Map(CANONICAL_PALETTE.map(({ r, g, b }, index) => [(r << 16) | (g << 8) | b, index]));

// A c64 picture maps each pixel's canonical color to its index; any other is the PNG's own bytes.
const pictures = Object.fromEntries(
  Object.entries(vectors.images).map(([name, path]) => {
    const { width, height, rgba } = readPNGPixels(new URL(path, resources));
    if (name !== "c64") {
      return [name, { width, height, rgba }];
    }
    const indices = new Uint8Array(width * height);
    for (let i = 0; i < indices.length; i++) {
      indices[i] = canonical.get((rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]);
    }
    return [name, { width, height, indices }];
  }),
);

const OUTPUTS = { presentation2x: ["2x", true], presentation3x: ["3x", true], square2x: ["2x", false], square3x: ["3x", false] };

function expectedRGBA(vector) {
  const rgb = inflateRawSync(Buffer.from(vector.rgb, "base64"));
  const rgba = new Uint8Array((rgb.length / 3) * 4).fill(255);
  for (let i = 0; i < rgb.length / 3; i++) rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
  return rgba;
}

test("the CPU renderer stays within the Swift renderer's tolerance on every vector", (t) => {
  assert.deepEqual(vectors.tolerance, CRT_GEOM_DELUXE_TOLERANCE);
  assert.equal(vectors.outputs.length, 12);
  let exact = 0;
  for (const vector of vectors.outputs) {
    const [output, aspectCorrection] = OUTPUTS[vector.output];
    const picture = pictures[vector.image];
    const deviceScale = vector.deviceScale ?? 1;
    const { width, height } = outputGeometry(output, picture, aspectCorrection, vector.pixelAspect ?? PAL_PIXEL_ASPECT);
    const settings = normalizeCRTGeomDeluxeSettings(vector.settings);
    const rendered = renderCRTGeomDeluxe(picture, settings, width * deviceScale, height * deviceScale);
    const label = `${vector.image} ${vector.output} @${deviceScale} ${JSON.stringify(vector.settings)}`;
    assert.deepEqual([rendered.width, rendered.height], [vector.width, vector.height], label);
    const difference = crtGeomDeluxeDifference(expectedRGBA(vector), rendered.rgba);
    assert.ok(withinCRTGeomDeluxeTolerance(difference, settings), `${label}: ${JSON.stringify(difference)}`);
    if (difference.maximum === 0) exact += 1;
  }
  // The tolerance allows for platforms whose sine, power, or exponential round differently from the Swift renderer's.
  t.diagnostic(`${exact} of ${vectors.outputs.length} outputs byte for byte`);
});

test("Display frames draw device pixels and report the window at one pixel per point", () => {
  const picture = pictures.rgb;
  const settings = normalizeCRTGeomDeluxeSettings();
  const points = renderCRTGeomDeluxe(picture, settings, 80, 50);
  const one = renderCRTGeomDeluxeDisplay(picture, { settings, width: 80, height: 50, deviceScale: 1 });
  assert.equal(one.device, undefined);
  assert.deepEqual(one.rgba, points.rgba);
  const two = renderCRTGeomDeluxeDisplay(picture, { settings, width: 80, height: 50, deviceScale: 2 });
  assert.deepEqual([two.width, two.height, two.device.width, two.device.height], [80, 50, 160, 100]);
  assert.deepEqual(two.rgba, points.rgba);
  assert.deepEqual(two.device.rgba, renderCRTGeomDeluxe(picture, settings, 160, 100).rgba);
  assert.ok(two.device.rgba.every((value, i) => i % 4 !== 3 || value === 255));
});

test("the display palette is the canonical palette through the color sliders", () => {
  const hex = (colors) => colors.map(({ r, g, b }) => ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0"));
  assert.deepEqual(hex(crtGeomDeluxeDisplayPalette(DEFAULT_CRT_GEOM_DELUXE_SETTINGS)), hex(CANONICAL_PALETTE));
  const grey = crtGeomDeluxeDisplayPalette(normalizeCRTGeomDeluxeSettings({ saturation: 0 }));
  assert.ok(grey.every(({ r, g, b }) => r === g && g === b));
  const dark = crtGeomDeluxeDisplayPalette(normalizeCRTGeomDeluxeSettings({ brightness: 0.5 }));
  // MAME truncates 0.5 * 255.
  assert.deepEqual(dark[1], { r: 127, g: 127, b: 127 });
  assert.deepEqual(dark[0], { r: 0, g: 0, b: 0 });
});

test("settings reject unknown keys, values outside MAME's ranges, and a non-Boolean curvature", () => {
  assert.deepEqual(normalizeCRTGeomDeluxeSettings(), DEFAULT_CRT_GEOM_DELUXE_SETTINGS);
  for (const [key, { min, max }] of Object.entries(CRT_GEOM_DELUXE_RANGES)) {
    assert.equal(normalizeCRTGeomDeluxeSettings({ [key]: min })[key], min);
    assert.equal(normalizeCRTGeomDeluxeSettings({ [key]: max })[key], max);
    for (const value of [min - 0.001, max + 0.001, NaN, Infinity, String(min)]) {
      assert.throws(() => normalizeCRTGeomDeluxeSettings({ [key]: value }), /CRT-Geom Deluxe/, `${key} ${value}`);
    }
  }
  for (const overrides of [null, [], { scanlines: 1 }, { curvature: 1 }, { curvature: "false" }]) {
    assert.throws(() => normalizeCRTGeomDeluxeSettings(overrides), /CRT-Geom Deluxe/, JSON.stringify(overrides));
  }
});

test("the tolerance tells the shader's preset from moved sliders, as the Swift tests do", () => {
  assert.ok(isCRTGeomDeluxeShaderPreset(DEFAULT_CRT_GEOM_DELUXE_SETTINGS));
  assert.ok(isCRTGeomDeluxeShaderPreset(normalizeCRTGeomDeluxeSettings({ curvature: false, brightness: 1.5, contrast: 0.5, saturation: 2 })));
  assert.ok(!isCRTGeomDeluxeShaderPreset(normalizeCRTGeomDeluxeSettings({ halation: 0.2 })));
  const preset = DEFAULT_CRT_GEOM_DELUXE_SETTINGS;
  const moved = normalizeCRTGeomDeluxeSettings({ spotSize: 0.5 });
  const close = { maximum: 1, shareOverOne: 0, mean: 0.01 };
  const outlier = { maximum: 26, shareOverOne: 0.0005, mean: 0.02 };
  assert.ok(withinCRTGeomDeluxeTolerance(close, preset));
  assert.ok(!withinCRTGeomDeluxeTolerance(outlier, preset));
  assert.ok(withinCRTGeomDeluxeTolerance(outlier, moved));
  assert.ok(!withinCRTGeomDeluxeTolerance({ maximum: 2, shareOverOne: 0.002, mean: 0.01 }, moved));
  assert.ok(!withinCRTGeomDeluxeTolerance({ maximum: 1, shareOverOne: 0, mean: 0.04 }, moved));
  const a = Uint8Array.of(10, 20, 30, 255, 0, 0, 0, 255);
  const b = Uint8Array.of(12, 20, 29, 0, 0, 1, 0, 255);
  assert.deepEqual(crtGeomDeluxeDifference(a, b), { maximum: 2, shareOverOne: 0.5, mean: 4 / 6 });
});
