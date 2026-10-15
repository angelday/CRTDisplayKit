// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const path = process.argv[2];
const gate = process.argv[3] ?? "all";
if (!path || !["all", "source"].includes(gate)) throw new Error("usage: node Verification/Browser/check-goldens.mjs report.json [all|source]");
const report = JSON.parse(readFileSync(path, "utf8"));
const manifestBytes = readFileSync(new URL("./golden-fixtures.json", import.meta.url));
const manifest = JSON.parse(manifestBytes);
assert.equal(report.suite, "goldens");
assert.equal(report.fixtureManifestSHA256, createHash("sha256").update(manifestBytes).digest("hex"));
assert.equal(report.sourceSHA256, manifest.sourceHTMLSHA256);
assert.equal(report.contextMode, manifest.publicCanvasMode);
assert.deepEqual(report.historicalLimits, {maximumRGB: 4, meanRGB: 0.6, maximumAlpha: 0});
assert.equal(report.sourceParity, "passed", report.error);
assert.equal(report.comparisons.length, 6);
assert.equal(report.captureComparisons.length, 6);
assert.ok(report.userAgent);
assert.equal(report.diagnostics.length, 12);
const expectedNames = manifest.fixtures.flatMap((fixture) => Object.keys(fixture.captures).map((output) => fixture.name + "/" + output));
assert.deepEqual(report.comparisons.map((comparison) => comparison.name + "/" + comparison.output), expectedNames);
for (const comparison of report.comparisons) {
  assert.equal(comparison.maximumRGB, 0); assert.equal(comparison.meanRGB, 0);
  assert.equal(comparison.maximumAlpha, 0); assert.equal(comparison.differingPixels, 0);
}
assert.deepEqual(report.captureComparisons.map((pair) => pair.name + "/" + pair.output), expectedNames);
let failures = 0;
for (const pair of report.captureComparisons) {
  const fixture = manifest.fixtures.find((fixture) => fixture.name === pair.name);
  assert.equal(pair.referencePath, fixture.captures[pair.output].path);
  for (const key of ["originalRGBA_SHA256", "publicRGBA_SHA256", "referenceRGBA_SHA256"]) assert.match(pair[key], /^[0-9a-f]{64}$/);
  assert.equal(pair.originalRGBA_SHA256, pair.publicRGBA_SHA256);
  for (const stage of ["original", "public"]) {
    const m = pair[stage];
    for (const key of ["maximumRGB", "meanRGB", "maximumAlpha"]) assert.ok(Number.isFinite(m[key]) && m[key] >= 0);
    const pass = m.maximumRGB <= 4 && m.meanRGB <= 0.6 && m.maximumAlpha === 0;
    assert.equal(m.withinLimits, pass);
    if (stage === "public" && !pass) {
      failures++;
      console.log(`Historical mismatch: ${pair.name}/${pair.output}; max=${m.maximumRGB}; mean=${m.meanRGB.toFixed(6)}; alpha=${m.maximumAlpha}`);
    }
  }
}
assert.equal(report.historicalCompatibility, failures ? "failed" : "passed");
console.log(`Source parity: passed, 6 exact original/public pairs. Historical compatibility: ${6 - failures}/6 within unchanged limits.`);
if (gate === "all") {
  assert.equal(report.status, "passed", "historical PNG compatibility gate failed");
  assert.equal(failures, 0, "historical PNG comparisons remain outside established limits");
} else console.log("Only the explicitly selected source gate was checked; historical failures remain reported.");
