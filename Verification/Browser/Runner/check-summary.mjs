// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const path = process.argv[2];
const gate = process.argv[3] ?? "all";
if (!path || !["all", "source"].includes(gate)) throw new Error("usage: node Verification/Browser/Runner/check-summary.mjs summary.json [all|source]");
const summary = JSON.parse(readFileSync(path, "utf8"));
const root = fileURLToPath(new URL("../../../", import.meta.url));
assert.equal(summary.completeEngineCoverage, true, "required Chromium/WebKit coverage is incomplete");
assert.equal(summary.runs.length, 4);
for (const engine of ["chromium", "webkit"]) {
  for (const ratio of [1, 2]) {
    const run = summary.runs.find((run) => run.engine === engine && run.devicePixelRatio === ratio);
    assert.ok(run, `${engine}/dpr${ratio} is missing`);
    assert.equal(run.sourceParity, "passed");
    assert.ok(run.browserVersion && run.browserRevision && run.userAgent);
    assert.deepEqual(run.consoleErrors, []);
    for (const [script, report, selectedGate] of [
      ["check-report.mjs", run.apiReportPath, undefined],
      ["check-goldens.mjs", run.goldenReportPath, gate],
    ]) {
      const args = [resolve(root, "Verification/Browser/" + script), report];
      if (selectedGate) args.push(selectedGate);
      const result = spawnSync(process.execPath, args, {encoding: "utf8"});
      console.log(`${engine}/dpr${ratio}: ${result.stdout.trim()}`);
      assert.equal(result.status, 0, result.stderr);
    }
  }
}
console.log(`PASS: complete two-engine/two-density coverage; explicitly selected ${gate} gate.`);
if (gate === "source") console.log(`Historical compatibility remains ${summary.historicalCompatibility}; it was not waived or marked passed.`);
