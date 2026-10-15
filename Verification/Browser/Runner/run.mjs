// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {chromium, webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {mkdir, writeFile, readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

const outputDirectory = resolve(process.argv[2] ?? "/tmp/c64displaykit-browser-verification");
const argumentsAfterPath = process.argv.slice(3);
const sourceOnly = argumentsAfterPath.includes("--source-only");
const selected = argumentsAfterPath.filter((argument) => argument !== "--source-only");
const engineNames = selected.length ? selected : ["chromium", "webkit"];
for (const name of engineNames) if (!["chromium", "webkit"].includes(name)) throw new Error(`unknown engine: ${name}`);
if (new Set(engineNames).size !== engineNames.length) throw new Error("duplicate engine selection");
await mkdir(outputDirectory, {recursive: true});
const root = fileURLToPath(new URL("../../../", import.meta.url));
const require = createRequire(import.meta.url);
const version = require("playwright/package.json").version;
const browserManifest = JSON.parse(await readFile(new URL("./node_modules/playwright-core/browsers.json", import.meta.url)));
const summary = {schemaVersion: 1, playwrightVersion: version, startedAt: new Date().toISOString(),
  selectedGate: sourceOnly ? "source" : "all", requestedEngines: engineNames,
  requiredEngines: ["chromium", "webkit"], runs: [], status: "running"};
let receiveReport;
let currentLabel = "";
const server = createVerificationServer({
  async onReport(report) {
    if (!receiveReport) throw new Error("unexpected browser report");
    const receive = receiveReport; receiveReport = null; receive(report);
  },
  onProgress(data) {
    if (data.completed % 120 === 0) console.log(`${currentLabel}: ${data.completed} comparisons`);
  },
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let failed = false;
function check(script, path, gate) {
  const argumentsList = [resolve(root, `Verification/Browser/${script}`), path];
  if (gate) argumentsList.push(gate);
  const result = spawnSync(process.execPath, argumentsList, {encoding: "utf8"});
  return {status: result.status === 0 ? "passed" : "failed", output: (result.stdout + result.stderr).trim()};
}
async function execute(page, label, pageName, execution) {
  currentLabel = label;
  let timer;
  const reportPromise = new Promise((resolve, reject) => {
    timer = setTimeout(() => { receiveReport = null; reject(new Error("browser report timed out")); }, 240000);
    receiveReport = (report) => { clearTimeout(timer); resolve(report); };
  });
  // Attaching a handler also covers navigation errors before the report wait.
  reportPromise.catch(() => {});
  try {
    await page.goto(`${origin}/Verification/Browser/${pageName}`, {waitUntil: "domcontentloaded"});
    const report = await reportPromise;
    report.execution = execution;
    const reportPath = resolve(outputDirectory, `${label}.json`);
    await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
    return {reportPath, report};
  } finally { clearTimeout(timer); receiveReport = null; }
}
try {
  for (const name of engineNames) {
    let browser;
    try {
      browser = await ({chromium, webkit}[name]).launch(name === "chromium" ? {headless: true, channel: "chromium"} : {headless: true});
      const browserVersion = browser.version();
      const revision = browserManifest.browsers.find((entry) => entry.name === name).revision;
      console.log(`${name}: ${browserVersion}; revision ${revision}`);
      for (const ratio of [1, 2]) {
        const context = await browser.newContext({viewport: {width: 1000, height: 800}, deviceScaleFactor: ratio});
        await context.route("**/*", (route) => {
          const url = route.request().url();
          if (url.startsWith(origin + "/") || url.startsWith("blob:")) return route.continue();
          return route.abort();
        });
        const page = await context.newPage();
        const label = `${name}-dpr${ratio}`;
        const execution = {engine: name, browserVersion, browserRevision: revision, playwrightVersion: version, devicePixelRatio: ratio};
        const run = {...execution, status: "running", consoleErrors: []};
        summary.runs.push(run);
        page.on("pageerror", (error) => run.consoleErrors.push(String(error)));
        try {
          const api = await execute(page, label + "-api", "renderer.html", execution);
          run.apiReportPath = api.reportPath; run.userAgent = api.report.userAgent;
          run.api = check("check-report.mjs", api.reportPath);
          console.log(`${label}: API ${run.api.status}`);
          const golden = await execute(page, label + "-goldens", "goldens.html", execution);
          run.goldenReportPath = golden.reportPath;
          run.originalParity = check("check-goldens.mjs", golden.reportPath, "source");
          run.historical = check("check-goldens.mjs", golden.reportPath, "all");
          run.sourceParity = run.api.status === "passed" && run.originalParity.status === "passed" && run.consoleErrors.length === 0 ? "passed" : "failed";
          run.historicalCompatibility = run.historical.status;
          run.status = run.sourceParity === "passed" && (sourceOnly || run.historicalCompatibility === "passed") ? "passed" : "failed";
          console.log(`${label}: source ${run.sourceParity}; historical ${run.historicalCompatibility}; ${golden.report.captureComparisons?.filter((pair) => pair.public.withinLimits).length ?? 0}/6 within limits`);
          if (run.status !== "passed") failed = true;
        } catch (error) {
          run.status = "failed"; run.error = String(error.stack ?? error); failed = true;
          console.log(`${label}: failed; ${error.message}`);
        } finally { await context.close(); }
      }
    } catch (error) {
      failed = true;
      summary.runs.push({engine: name, status: "unavailable", error: String(error)});
      console.log(`${name}: unavailable; ${error.message}`);
    } finally { await browser?.close(); }
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  summary.completeEngineCoverage = summary.requiredEngines.every((engine) => [1, 2].every((ratio) =>
    summary.runs.some((run) => run.engine === engine && run.devicePixelRatio === ratio && run.sourceParity === "passed")));
  summary.sourceParity = summary.runs.length > 0 && summary.runs.every((run) => run.sourceParity === "passed") ? "passed" : "failed";
  summary.historicalCompatibility = summary.runs.every((run) => run.historicalCompatibility === "passed") ? "passed" : "failed";
  summary.status = failed ? "failed" : "passed";
  summary.finishedAt = new Date().toISOString();
  await writeFile(resolve(outputDirectory, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`Browser verification ${summary.status}; gate=${summary.selectedGate}; complete engine coverage=${summary.completeEngineCoverage}: ${outputDirectory}`);
  process.exitCode = failed ? 1 : 0;
}
