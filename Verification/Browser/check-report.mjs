// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {outputDimensions} from "../../Browser/src/contract.js";

const path = process.argv[2];
if (!path) throw new Error("usage: node Verification/Browser/check-report.mjs report.json");
const report = JSON.parse(readFileSync(path, "utf8"));
assert.equal(report.story, 2);
assert.equal(report.status, "passed", report.error);
assert.ok(report.userAgent);
assert.equal(report.sourceSHA256, "3897d8a1ff1cf86b987f352c4ddd6915f76f9b052432741b0780ee7b961613e3");
assert.equal(report.coverage.profiles, 58);
assert.equal(report.coverage.matrixExpected, 696);
assert.equal(report.coverage.goldenComparisons, 9);
assert.equal(report.coverage.sequenceComparisons, 24);
assert.equal(report.comparisons.length, 729);
const keys = new Set();
for (const comparison of report.comparisons) {
  const key = `${comparison.name}/${comparison.output}`;
  assert.ok(!keys.has(key), `duplicate comparison: ${key}`);
  keys.add(key);
  assert.equal(comparison.differingPixels, 0, key);
  assert.equal(comparison.maximumRGB, 0, key);
  assert.equal(comparison.meanRGB, 0, key);
  assert.equal(comparison.maximumAlpha, 0, key);
  assert.equal(comparison.firstMismatch, null, key);
  const size = outputDimensions(comparison.output);
  assert.equal(comparison.width, size.width, key);
  assert.equal(comparison.height, size.height, key);
}
assert.equal(report.captureBaselines.length, 6);
const historicalFailures = report.captureBaselines.filter((comparison) => !comparison.withinHistoricalLimits);
console.log(`PASS: 729 exact original/port Canvas comparisons; ${report.contextMode}; ${report.userAgent}`);
console.log(`Historical-capture baseline: ${6 - historicalFailures.length}/6 within unchanged limits.`);
for (const comparison of historicalFailures) {
  console.log(`Original/capture discrepancy: ${comparison.fixture}/${comparison.output}; max=${comparison.maximumRGB}; mean=${comparison.meanRGB.toFixed(6)}`);
}
// Capture-baseline discrepancies are reported separately in Story 2. Their
// acceptance is a Story 4 gate, never relabeled as an original/port mismatch.
