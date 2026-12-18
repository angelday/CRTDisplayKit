import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { CANONICAL_PALETTE, prepareImageImport } from "../src/internal/import.js";
import { renderVICEFrame } from "../src/internal/vice/engine.js";
import { presentVICEFrame } from "../src/internal/vice/presentation.js";
import { createVICEPalette } from "../src/internal/vice/palette.js";
import { DEFAULT_VICE_SETTINGS, normalizeVICESettings, viceResourceSettings } from "../src/internal/vice/settings.js";
import { renderVICE, renderVICEDisplay, viceOutputDimensions } from "../src/internal/vice/renderer.js";
import { readPNGPixels } from "./png-pixels.js";

const resources = new URL("../../Tests/CRTDisplayKitTests/Resources/", import.meta.url);
const vectors = JSON.parse(readFileSync(new URL("VICE/renderer-vectors.json", resources), "utf8"));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hex = (rgb) => [...rgb].map((v) => v.toString(16).padStart(2, "0")).join("");

// Imported through the package's own path, as the controller receives them.
const images = Object.fromEntries(
  Object.entries(vectors.images).map(([name, path]) => [
    name,
    prepareImageImport(readPNGPixels(new URL(path, resources))).accept().indexedImage,
  ]),
);

// VICE 3.10's hashes from Tests/CRTDisplayKitTests/VICE/VICEConformanceSupport.swift. For the random frame they are
// the renderer's own recorded hashes: VICE's reference frames for it read index 0 beyond each row's ends.
const SETTINGS = {
  poc: { brightness: 1006, contrast: 1032, saturation: 1011, tint: 908, gamma: 1000, blur: 500, scanlineShade: 750, oddLineOffset: 750 },
  poc2: { brightness: 1006, contrast: 1000, saturation: 1000, tint: 908, gamma: 1000, blur: 500, scanlineShade: 750, oddLineOffset: 750 },
  default: { brightness: 1000, contrast: 1250, saturation: 1250, tint: 1000, gamma: 1000, blur: 500, scanlineShade: 750, oddLineOffset: 750 },
  stress: { brightness: 1300, contrast: 1800, saturation: 1900, tint: 1500, gamma: 2200, blur: 1000, scanlineShade: 300, oddLineOffset: 1700 },
};
const LAYOUT = [["strikeforce", "poc", false], ["strikeforce", "poc", true], ["strikeforce", "poc2", false], ["strikeforce", "poc2", true],
  ["random", "poc", false], ["random", "poc", true], ["random", "default", false], ["random", "default", true], ["random", "stress", false]];
const CONFORMANCE = {
  "6569": ["e72fe5413b0f5156a54e520d8884a8ed1d145dc1a23f66484b0e72744ea4148b", "69f2c3016ef4b7fce187435cfdc3c7ec4d907c33e93c64bf1d90efeec0153a31",
    "2ca05ac76075a0ec9ce748c3e04539a612a671a91c3815e490178595c078ae62", "4c332dfbb8738761108f5c69582584a9c15e5727db49aad41d099bf8ac138182",
    "28db379a467d6844a4f55bdbc099b2e12cce036185eefac8d3b60331369c8427", "c698d66b3dabe3f74ea0d18c3c169ccf4cd284c5267e0d92083181207ad3ebed",
    "8edd40a371fa01434205f77979322a1f29e8778507628cad40ae8686ade6e6d5", "08d252b818675a9856cceaff36bffa8f5524ee85051cbeeb400e679e694f6d9a",
    "1f21840155f3b49067d1c77fbfa8e3c4cf264226caeceac7df6d650989bcb057"],
  "8565": ["0030cf22932c3ea1fc0f8c6c51df3ff0bc3d0d17fd0a1d3cc4b9f1fc56087d77", "37b9bfe2aa53718923a9887d5d0aad63ff3bb0bb029adfb4b5d6a825d9405c9c",
    "3ed138396ed4938ab6e0e30ae1b3473d81a9aa55a2a4f93fc5b21edc1bea942b", "a4513feb29643d2fd34649c4cd52299f8880e9df4b14b56666ce57e2a3cba2d1",
    "26227cbdef16e0d090304f217f7c5c8a94ae745cce64baf9660217b48a5e5964", "dade8d7e0bee0bb7f73f74c36a6d992dc05b67c202041585dbf8ea0e378d75b9",
    "98681cec347f622d33a67967f31ed8ef696607ba7364d2d34f36f99af6ed728d", "b10c3694cdc0eb35821170bf53d05701bb9075173b39f0fb09db24b7f511baad",
    "037bf8dce87500e6c67e0187ada90372e76009db5ea793efd2b0cef3c12ec143"],
};

function randomFrame() {
  let state = 12345;
  const indices = new Uint8Array(384 * 272);
  for (let i = 0; i < indices.length; i++) {
    state = Number((BigInt(state) * 1103515245n + 12345n) % 2147483648n);
    indices[i] = Math.floor(state / 65536) % 16;
  }
  return { width: 384, height: 272, indices };
}

test("the CRT frame matches VICE 3.10's conformance hashes for the 6569 and the 8565", () => {
  const frames = { strikeforce: images.strikeforce, random: randomFrame() };
  for (const model of ["6569", "8565"]) {
    LAYOUT.forEach(([frame, name, uOnlyDelayLine], i) => {
      const output = renderVICEFrame(frames[frame], { ...SETTINGS[name], oddLinePhase: 1250, uOnlyDelayLine, model });
      assert.equal(output.width, 768);
      assert.equal(output.height, 544);
      assert.equal(sha256(output.rgba), CONFORMANCE[model][i], `${model} ${frame} ${name} ${uOnlyDelayLine ? "u-only" : "full"}`);
    });
  }
});

test("presentation matches the Swift renderer's outputs byte for byte, at every device scale", () => {
  const presentations = { presentation2x: [2, "true"], presentation3x: [3, "true"], square2x: [2, "off"], square3x: [3, "off"] };
  assert.equal(vectors.outputs.filter((vector) => vector.deviceScale !== undefined).length, 5);
  for (const vector of vectors.outputs) {
    const [scale, aspectMode] = presentations[vector.output];
    const deviceScale = vector.deviceScale ?? 1;
    const output = presentVICEFrame(renderVICEFrame(images[vector.image], vector.settings), scale, aspectMode, deviceScale);
    const label = `${vector.image} ${vector.output} ${vector.settings.model} @${deviceScale}`;
    assert.deepEqual([output.width, output.height], [vector.width, vector.height], label);
    assert.equal(sha256(output.rgba), vector.sha256, label);
  }
});

test("a picture in its own colors matches the Swift renderer's outputs byte for byte, on either model", () => {
  const rgbVectors = JSON.parse(readFileSync(new URL("VICE/rgb-renderer-vectors.json", resources), "utf8"));
  const pictures = Object.fromEntries(Object.entries(rgbVectors.images).map(([name, path]) => [name, readPNGPixels(new URL(path, resources))]));
  const presentations = { presentation2x: [2, "true"], presentation3x: [3, "true"], square2x: [2, "off"], square3x: [3, "off"] };
  assert.equal(rgbVectors.outputs.length, 7);
  for (const vector of rgbVectors.outputs) {
    const [scale, aspectMode] = presentations[vector.output];
    const deviceScale = vector.deviceScale ?? 1;
    const label = `${vector.output} ${vector.pixelAspect} @${deviceScale}`;
    for (const model of ["8565", "6569R1"]) {
      const frame = renderVICEFrame(pictures[vector.image], { ...vector.settings, model });
      const output = presentVICEFrame(frame, scale, vector.pixelAspect === 1 ? "off" : aspectMode, deviceScale, vector.pixelAspect);
      assert.deepEqual([output.width, output.height], [vector.width, vector.height], label);
      assert.equal(sha256(output.rgba), vector.sha256, `${label} ${model}`);
    }
  }
  // The renderer's own entry point applies the pixel aspect from the output and aspect correction.
  const vector = rgbVectors.outputs.find((v) => v.output === "presentation3x" && v.pixelAspect !== 1 && v.settings.blur === 500 && !v.deviceScale);
  const output = renderVICE(pictures.rgb, {
    settings: normalizeVICESettings(), chipRevision: "vicii-normal", output: "3x", aspectCorrection: true, pixelAspect: vector.pixelAspect,
  });
  assert.equal(sha256(output.rgba), vector.sha256);
});

test("Display frames draw device pixels and report VICE's window at one pixel per point", () => {
  const image = images["strikeforce-320x200"];
  const options = { settings: normalizeVICESettings({ contrast: 125, saturation: 125 }), chipRevision: "vicii-normal", output: "2x", aspectCorrection: true };
  const points = renderVICE(image, options);
  assert.deepEqual([points.width, points.height], [600, 400]);
  assert.equal(renderVICEDisplay(image, { ...options, deviceScale: 1 }).device, undefined);
  for (const deviceScale of [2, 3]) {
    const display = renderVICEDisplay(image, { ...options, deviceScale });
    const expected = vectors.outputs.find((v) => v.image === "strikeforce-320x200" && v.output === "presentation2x" && v.deviceScale === deviceScale);
    assert.deepEqual([display.device.width, display.device.height], [expected.width, expected.height]);
    assert.equal(sha256(display.device.rgba), expected.sha256, `device pixels @${deviceScale}`);
    assert.deepEqual([display.width, display.height], [600, 400]);
    assert.equal(sha256(display.rgba), sha256(points.rgba), `one pixel per point @${deviceScale}`);
    assert.equal(sha256(renderVICE(image, { ...options, deviceScale }).rgba), expected.sha256);
  }
  // The 600-point window holds a 599.36-point image: at 2x its outermost device columns, VICE's background, are
  // transparent, and every pixel at one pixel per point is opaque.
  const retina = renderVICE(image, { ...options, deviceScale: 2 });
  const row = (retina.height / 2) * retina.width * 4;
  assert.deepEqual([retina.rgba[row + 3], retina.rgba[row + 7], retina.rgba[row + 1199 * 4 + 3], retina.rgba[row + 1198 * 4 + 3]], [0, 255, 0, 255]);
  assert.deepEqual([...retina.rgba.slice(row, row + 4)], [0, 0, 0, 0]);
  assert.ok(points.rgba.every((value, i) => i % 4 !== 3 || value === 255));
  const square = renderVICEDisplay(image, { ...options, aspectCorrection: false, deviceScale: 2 });
  assert.deepEqual([square.width, square.height, square.device.width, square.device.height], [640, 400, 1280, 800]);
  for (const deviceScale of [0, 1.5, -1, Number.NaN]) {
    assert.throws(() => renderVICE(image, { ...options, deviceScale }), RangeError, String(deviceScale));
  }
});

test("the CRT-off palette matches the Swift renderer's displayPalette()", () => {
  for (const vector of vectors.palettes) {
    assert.deepEqual(createVICEPalette(vector.settings).map(hex), vector.colors, vector.settings.model);
  }
});

test("dialog-unit factory defaults convert exactly", () => {
  assert.deepEqual(normalizeVICESettings(), DEFAULT_VICE_SETTINGS);
  assert.deepEqual(viceResourceSettings(DEFAULT_VICE_SETTINGS, "vicii-normal"), {
    brightness: 1000, contrast: 1250, saturation: 1250, tint: 1000, gamma: 1000, blur: 500,
    scanlineShade: 750, oddLinePhase: 1250, oddLineOffset: 750, uOnlyDelayLine: false, model: "8565",
  });
  const poc = normalizeVICESettings({ brightness: 100.6, contrast: 103.2, saturation: 101.1, tint: -2.3, oddLineOffset: -12.5, uOnlyDelayLine: true });
  assert.deepEqual(viceResourceSettings(poc, "vicii-first"), {
    brightness: 1006, contrast: 1032, saturation: 1011, tint: 908, gamma: 1000, blur: 500,
    scanlineShade: 750, oddLinePhase: 1250, oddLineOffset: 750, uOnlyDelayLine: true, model: "6569R1",
  });
  const extremes = normalizeVICESettings({ brightness: 200, tint: 25, gamma: 4, blur: 100, scanlineShade: 0, oddLineOffset: 50 });
  const resources = viceResourceSettings(extremes, "vicii-normal");
  assert.deepEqual([resources.brightness, resources.tint, resources.gamma, resources.blur, resources.scanlineShade, resources.oddLineOffset],
    [2000, 2000, 4000, 1000, 0, 2000]);
});

test("settings reject unknown keys, out-of-range or non-finite values, and non-Boolean delay lines", () => {
  for (const overrides of [null, [], { model: "8565" }, { brightness: 200.1 }, { tint: -25.1 }, { gamma: Infinity },
    { blur: NaN }, { oddLineOffset: "0" }, { uOnlyDelayLine: 1 }]) {
    assert.throws(() => normalizeVICESettings(overrides), /VICE|settings/, JSON.stringify(overrides));
  }
  assert.throws(() => viceResourceSettings(DEFAULT_VICE_SETTINGS, "vicii-other"), RangeError);
});

test("output sizes follow VICE's window, and other outputs are rejected", () => {
  const standard = { width: 320, height: 200 };
  assert.deepEqual(viceOutputDimensions("2x", standard, true), { width: 600, height: 400 });
  assert.deepEqual(viceOutputDimensions("3x", standard, true), { width: 900, height: 600 });
  assert.deepEqual(viceOutputDimensions("2x", standard, false), { width: 640, height: 400 });
  assert.deepEqual(viceOutputDimensions("3x", standard, false), { width: 960, height: 600 });
  assert.deepEqual(viceOutputDimensions("3x", { width: 384, height: 272 }, true), { width: 1079, height: 816 });
  assert.throws(() => viceOutputDimensions("signal-rgb", standard, true), /signal-rgb/);
  assert.throws(() => viceOutputDimensions("4x", standard, true), RangeError);
  const rendered = renderVICE(images["strikeforce-320x200"], { settings: normalizeVICESettings({contrast: 125, saturation: 125}), chipRevision: "vicii-normal", output: "3x", aspectCorrection: true });
  const expected = vectors.outputs.find((v) => v.image === "strikeforce-320x200" && v.output === "presentation3x");
  assert.equal(sha256(rendered.rgba), expected.sha256);
});

test("canonical constants equal the 8565 CRT-off palette at VICE 3.10 factory settings", () => {
  const settings = {brightness: 1000, contrast: 1250, saturation: 1250, tint: 1000, gamma: 1000, model: "8565"};
  assert.deepEqual(createVICEPalette(settings).map(rgb => [...rgb]), CANONICAL_PALETTE.map(c => [c.r, c.g, c.b]));
});
