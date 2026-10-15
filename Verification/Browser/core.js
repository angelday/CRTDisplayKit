// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createCanvasCore} from "/Browser/src/internal/colodore-canvas-core.js";
import {normalizeSettings, COLODORE_REFERENCE_SETTINGS} from "/Browser/src/contract.js";
import {createOriginalOracle} from "./original-oracle.js";
import {require, readback, difference, imageFromPattern, png, canonicalIndices} from "./comparison-support.js";
import {patterns, outputs, settingProfiles, sequence} from "./comparison-cases.js";

const status = document.getElementById("status");
const result = document.getElementById("result");
const mode = new URL(location.href).searchParams.get("mode") ?? "default";
const willReadFrequently = mode === "cpu" ? true : mode === "drawing" ? false : null;
const report = {suite: "core", startedAt: new Date().toISOString(), userAgent: navigator.userAgent,
  devicePixelRatio: devicePixelRatio, contextMode: willReadFrequently === null ? "original-default" : `willReadFrequently=${willReadFrequently}`, status: "running", captureBaselines: [], comparisons: []};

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
  const profiles = settingProfiles();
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
