// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createCanvasCore} from "/Browser/src/internal/colodore-canvas-core.js";
import {normalizeSettings, DEFAULT_SETTINGS, COLODORE_REFERENCE_SETTINGS} from "/Browser/src/contract.js";
import {createOriginalOracle} from "./original-oracle.js";

const status = document.getElementById("status");
const result = document.getElementById("result");
const mode = new URL(location.href).searchParams.get("mode") ?? "default";
const willReadFrequently = mode === "cpu" ? true : mode === "drawing" ? false : null;
const report = {story: 2, startedAt: new Date().toISOString(), userAgent: navigator.userAgent,
  devicePixelRatio: devicePixelRatio, contextMode: willReadFrequently === null ? "original-default" : `willReadFrequently=${willReadFrequently}`, status: "running", captureBaselines: [], comparisons: []};
const outputs = ["signal-rgb", "presentation-2x", "presentation-3x"];

function require(condition, message) { if (!condition) throw new Error(message); }
function readback(canvas) {
  const {width, height} = canvas;
  return {width, height, rgba: new Uint8ClampedArray(canvas.getContext("2d").getImageData(0, 0, width, height).data)};
}
function difference(actual, expected) {
  require(actual.width === expected.width && actual.height === expected.height, "output dimensions differ");
  require(actual.rgba.length === expected.rgba.length, "RGBA lengths differ");
  let maximumRGB = 0, maximumAlpha = 0, totalRGB = 0, differingPixels = 0;
  let firstMismatch = null;
  let hash = 2166136261;
  for (let offset = 0; offset < actual.rgba.length; offset += 4) {
    let different = false;
    for (let channel = 0; channel < 4; channel++) {
      const actualByte = actual.rgba[offset + channel];
      const expectedByte = expected.rgba[offset + channel];
      const delta = Math.abs(actualByte - expectedByte);
      if (channel === 3) maximumAlpha = Math.max(maximumAlpha, delta);
      else { maximumRGB = Math.max(maximumRGB, delta); totalRGB += delta; }
      different ||= delta !== 0;
      if (delta && firstMismatch === null) firstMismatch = {pixel: offset / 4, channel, actual: actualByte, expected: expectedByte};
      hash = Math.imul(hash ^ actualByte, 16777619);
    }
    if (different) differingPixels++;
  }
  return {width: actual.width, height: actual.height, maximumRGB,
    meanRGB: totalRGB / (actual.width * actual.height * 3), maximumAlpha,
    differingPixels, firstMismatch, actualHash: (hash >>> 0).toString(16).padStart(8, "0")};
}
function imageFromPattern(name) {
  const indices = new Uint8Array(320 * 200);
  for (let y = 0; y < 200; y++) {
    for (let x = 0; x < 320; x++) {
      let value;
      switch (name) {
        case "all-color-bands": value = Math.floor(x / 20); break;
        case "alternating-chroma": value = ((x & 1) ? 4 : 5) + ((y % 3 === 0) ? 8 : 0); break;
        case "edges": value = x === 0 || x === 319 || y === 0 || y === 199
          ? (x + y) % 16 : (x < 160 ? 1 : 0); break;
        case "impulses": value = (x % 17 === 0 && y % 19 === 0) ||
          (x === 159 && y === 99) || (x === 160 && y === 100) ||
          (x === 319 && y === 199) ? ((x + y) % 15 + 1) : 0; break;
        default: throw new Error(`unknown synthetic pattern: ${name}`);
      }
      indices[y * 320 + x] = value;
    }
  }
  return {width: 320, height: 200, indices};
}
async function png(filename) {
  const image = new Image();
  image.src = `/Tests/C64DisplayKitTests/Resources/Goldens/${filename}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d").drawImage(image, 0, 0);
  return readback(canvas);
}
function canonicalIndices(decoded) {
  const palette = [0x000000, 0xffffff, 0x813338, 0x75cec8, 0x8e3c97, 0x56ac4d, 0x2e2c9b, 0xedf171,
    0x8e5029, 0x553800, 0xc46c71, 0x4a4a4a, 0x7b7b7b, 0xa9ff9f, 0x706deb, 0xb2b2b2];
  require(decoded.width === 320 && decoded.height === 200, "golden input must be expanded 320x200");
  const indices = new Uint8Array(320 * 200);
  for (let offset = 0; offset < decoded.rgba.length; offset += 4) {
    const color = (decoded.rgba[offset] << 16) | (decoded.rgba[offset + 1] << 8) | decoded.rgba[offset + 2];
    const index = palette.indexOf(color);
    require(index >= 0 && decoded.rgba[offset + 3] === 255, `noncanonical golden input at ${offset / 4}`);
    indices[offset / 4] = index;
  }
  return {width: 320, height: 200, indices};
}
async function progress() {
  status.textContent = `${report.comparisons.length} exact comparisons completed...`;
  await fetch("/progress", {method: "POST", body: JSON.stringify({completed: report.comparisons.length})});
  await new Promise((resolve) => setTimeout(resolve, 0));
}

let oracle;
try {
  oracle = await createOriginalOracle({willReadFrequently});
  report.sourceSHA256 = oracle.sourceSHA256;

  // Establish original-browser -> archived-capture metrics before running the
  // port. These metrics cannot be blamed on the extracted implementation.
  const fixtures = [
    ["strikeforce", "strikeforce-canonical-display-input-320x200.png",
      "pepto-colodore-strikeforce-display-rgb-320x200.png", "pepto-colodore-strikeforce-900x598.png"],
    ["deus-ex-machina-intro", "deus-ex-machina-intro-canonical-display-input-320x200.png",
      "pepto-colodore-deus-ex-machina-intro-display-rgb-320x200.png", "pepto-colodore-deus-ex-machina-intro-900x598.png"],
    ["chroma-stress", "colodore-chroma-stress-canonical.png",
      "colodore-chroma-stress-display-rgb-320x200.png", "colodore-chroma-stress-900x598.png"],
  ];
  const goldenInputs = [];
  for (const [name, input, signal, presentation] of fixtures) {
    const image = canonicalIndices(await png(input));
    goldenInputs.push({name, image});
    for (const [output, filename] of [["signal-rgb", signal], ["presentation-3x", presentation]]) {
      const original = oracle.render(image, COLODORE_REFERENCE_SETTINGS, output);
      const captured = await png(filename);
      const metrics = difference(original, captured);
      report.captureBaselines.push({fixture: name, output, ...metrics,
        historicalLimits: {maximumRGB: 4, meanRGB: 0.6, maximumAlpha: 0},
        withinHistoricalLimits: metrics.maximumRGB <= 4 && metrics.meanRGB <= 0.6 && metrics.maximumAlpha === 0});
    }
  }

  // Baseline readbacks must not warm up only the original before comparing
  // repeated renders. Start both comparison instances with the same history.
  oracle.dispose();
  oracle = await createOriginalOracle({willReadFrequently});
  const globalsBefore = Object.getOwnPropertyNames(window).sort().join("\n");
  const core = createCanvasCore({willReadFrequently});
  const patterns = ["all-color-bands", "alternating-chroma", "edges", "impulses"];
  const profiles = [
    {name: "public-defaults", settings: DEFAULT_SETTINGS},
    {name: "original-reference", settings: COLODORE_REFERENCE_SETTINGS},
  ];
  for (const chipRevision of ["vicii-normal", "vicii-first"]) {
    for (const hanoverBars of [false, true]) {
      for (const chromaSubsampling of [false, true]) {
        for (const delay of ["off", "u-only-1084", "full-chroma"]) {
          for (const scanLines of [false, true]) {
            const settings = normalizeSettings({chipRevision, hanoverBars, chromaSubsampling,
              delayLine: delay !== "off", delayType: delay === "off" ? "full-chroma" : delay, scanLines});
            profiles.push({name: `${chipRevision}/hanover-${hanoverBars}/sub-${chromaSubsampling}/delay-${delay}/scan-${scanLines}`, settings});
          }
        }
      }
    }
  }
  for (const [name, overrides] of [
    ["brightness-min", {brightness: 0}], ["brightness-max", {brightness: 100}],
    ["contrast-min", {contrast: 0}], ["contrast-fractional", {contrast: 57.25}],
    ["saturation-min", {saturation: 0}], ["saturation-max", {saturation: 100}],
    ["combined-controls", {brightness: 77.5, contrast: 12.375, saturation: 83.25}],
    ["fractional-controls", {brightness: 23.75, contrast: 99.125, saturation: 61.25}],
  ]) profiles.push({name, settings: normalizeSettings(overrides)});
  report.coverage = {patterns, profiles: profiles.length, outputs, matrixExpected: patterns.length * profiles.length * outputs.length};

  function compare(name, image, settings, output) {
    const original = oracle.render(image, settings, output);
    const actual = readback(core.render(image, settings, output));
    const metrics = difference(actual, original);
    report.comparisons.push({name, output, ...metrics});
    require(metrics.differingPixels === 0, `${name}/${output}: ${JSON.stringify(metrics.firstMismatch)}`);
  }
  for (const profile of profiles) {
    for (const pattern of patterns) {
      const image = imageFromPattern(pattern);
      for (const output of outputs) compare(`${pattern}/${profile.name}`, image, profile.settings, output);
      if (report.comparisons.length % 12 === 0) await progress();
    }
  }
  for (const {name, image} of goldenInputs) {
    for (const output of outputs) compare(`golden/${name}`, image, COLODORE_REFERENCE_SETTINGS, output);
  }

  // No reset or new core/oracle here. In particular, exercise on -> off while
  // retaining the same presentation dimensions and alpha/compositing state.
  const sequence = [
    ["all-color-bands", {scanLines: true}, "presentation-2x"],
    ["impulses", {scanLines: false}, "presentation-2x"],
    ["alternating-chroma", {scanLines: true, delayLine: false}, "presentation-2x"],
    ["edges", {scanLines: false, chromaSubsampling: false}, "presentation-2x"],
    ["impulses", {scanLines: true, hanoverBars: true}, "presentation-3x"],
    ["all-color-bands", {scanLines: false, delayType: "u-only-1084"}, "presentation-3x"],
    ["alternating-chroma", {chipRevision: "vicii-first", scanLines: true}, "presentation-3x"],
    ["edges", {scanLines: false, saturation: 0}, "presentation-3x"],
    ["impulses", {brightness: 0, contrast: 0}, "signal-rgb"],
    ["all-color-bands", {}, "presentation-3x"],
    ["edges", {scanLines: false}, "signal-rgb"],
    ["alternating-chroma", COLODORE_REFERENCE_SETTINGS, "presentation-2x"],
  ];
  for (let repeat = 0; repeat < 2; repeat++) {
    for (const [pattern, overrides, output] of sequence) {
      compare(`sequence-${repeat}/${report.comparisons.length}`, imageFromPattern(pattern), normalizeSettings(overrides), output);
    }
  }
  require(Object.getOwnPropertyNames(window).sort().join("\n") === globalsBefore, "the extracted core added page globals");
  report.coverage.goldenComparisons = goldenInputs.length * outputs.length;
  report.coverage.sequenceComparisons = sequence.length * 2;
  require(report.comparisons.length === report.coverage.matrixExpected + 9 + 24, "comparison matrix was incomplete");
  report.status = "passed";
  status.textContent = `Passed: ${report.comparisons.length} exact Canvas comparisons.`;
} catch (error) {
  report.status = "failed";
  report.error = String(error.stack ?? error);
  status.textContent = "Canvas verification failed.";
} finally {
  oracle?.dispose();
  report.finishedAt = new Date().toISOString();
  const summary = {status: report.status, userAgent: report.userAgent, coverage: report.coverage,
    comparisons: report.comparisons.length, captureBaselines: report.captureBaselines, error: report.error};
  result.textContent = JSON.stringify(summary, null, 2);
  const response = await fetch("/report", {method: "POST", body: JSON.stringify(report)});
  if (!response.ok) { status.textContent += " Report could not be saved."; }
}
