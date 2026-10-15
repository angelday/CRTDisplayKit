// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {outputDimensions} from "../../Browser/src/contract.js";

const path = process.argv[2];
if (!path) throw new Error("usage: node Verification/Browser/check-report.mjs report.json");
const report = JSON.parse(readFileSync(path, "utf8"));
assert.ok(["core", "renderer"].includes(report.suite), "unsupported verification suite");
assert.equal(report.status, "passed", report.error);
assert.ok(report.userAgent);
assert.equal(report.sourceSHA256, "3897d8a1ff1cf86b987f352c4ddd6915f76f9b052432741b0780ee7b961613e3");
assert.equal(report.coverage.profiles, 58);
const multiplier = report.suite === "renderer" ? 2 : 1;
assert.equal(report.coverage.matrixExpected, 696 * multiplier);
assert.equal(report.coverage.goldenComparisons, 9 * multiplier);
assert.equal(report.coverage.sequenceComparisons, 24 * multiplier);
assert.equal(report.comparisons.length, 729 * multiplier);
function checkComparisons(comparisons) {
  const keys = new Set();
  for (const comparison of comparisons) {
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
}
checkComparisons(report.comparisons);
if (report.suite === "renderer") {
  const expectedChecks = [
    "defaults-reset-per-render", "invalid-render-preserves-caller-canvas",
    "caller-context-edits-are-reset", "snapshots-and-input-bytes-are-owned",
    "readback-does-not-change-source-history", "instances-remain-independent",
    "version-one-configuration-renders", "disposal-releases-scratch-and-keeps-output",
    "iframe-owned-canvas-is-supported",
  ];
  assert.deepEqual(report.coverage.targets, ["owned", "supplied"]);
  assert.deepEqual(report.lifecycleChecks.map((check) => check.name), expectedChecks);
  for (const check of report.lifecycleChecks) assert.equal(check.status, "passed", check.name);
  assert.equal(report.lifecycleComparisons.length, 23, "lifecycle pixel checks are incomplete");
  assert.equal(report.contextMode, "willReadFrequently=false");
  for (const target of report.coverage.targets) {
    assert.equal(report.comparisons.filter((comparison) => comparison.name.startsWith(target + "/")).length, 729, target);
  }
  checkComparisons(report.lifecycleComparisons);
  console.log(`PASS: 1458 public API oracle comparisons; ${report.lifecycleComparisons.length} lifecycle pixel comparisons; 9 lifecycle checks; ${report.userAgent}`);
} else {
  assert.equal(report.captureBaselines.length, 6);
  const historicalFailures = report.captureBaselines.filter((comparison) => !comparison.withinHistoricalLimits);
  console.log(`PASS: 729 exact original/port Canvas comparisons; ${report.contextMode}; ${report.userAgent}`);
  console.log(`Historical-capture baseline: ${6 - historicalFailures.length}/6 within unchanged limits.`);
  for (const comparison of historicalFailures) {
    console.log(`Original/capture discrepancy: ${comparison.fixture}/${comparison.output}; max=${comparison.maximumRGB}; mean=${comparison.meanRGB.toFixed(6)}`);
  }
}
// Capture-baseline discrepancies stay separate from original/port parity.
// Their acceptance is the historical golden gate, not a tolerance change in this checker.
