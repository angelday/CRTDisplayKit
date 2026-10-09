// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {chromium, webkit} from "playwright";
import {createDemoServer} from "../../../Examples/Browser/serve.mjs";
import {createServer} from "node:http";
import {readFile, writeFile, mkdir, copyFile} from "node:fs/promises";
import {resolve, extname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const output = resolve(process.argv[2] ?? "/tmp/c64displaykit-canvas-story5");
await mkdir(output, {recursive: true});
function command(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {cwd, encoding: "utf8"});
  if (result.status !== 0) throw new Error(result.stdout + result.stderr);
  return result.stdout;
}
const archive = JSON.parse(command("npm", ["pack", "--json", "--pack-destination", output], resolve(root, "Browser")))[0];
assert.deepEqual(archive.files.map((file) => file.path).sort(), ["LICENSE", "NOTICE.md", "README.md", "package.json", "src/contract.js", "src/index.js", "src/internal/colodore-canvas-core.js", "src/renderer.js"].sort());
const consumerRoot = resolve(output, "consumer");
await mkdir(consumerRoot, {recursive: true});
await writeFile(resolve(consumerRoot, "package.json"), JSON.stringify({name: "independent-canvas-consumer", private: true, type: "module",
  dependencies: {"@c64displaykit/canvas": "file:" + resolve(output, archive.filename)}}, null, 2));
command("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"], consumerRoot);
for (const file of ["index.html", "main.js", "node-import.mjs"]) await copyFile(resolve(root, "Verification/Browser/Consumer", file), resolve(consumerRoot, file));
const nodeImport = command(process.execPath, ["node-import.mjs"], consumerRoot).trim();
const packageRoot = resolve(consumerRoot, "node_modules/@c64displaykit/canvas");
const packaged = JSON.parse(await readFile(resolve(packageRoot, "package.json")));
assert.equal(packaged.exports["."], "./src/index.js");

function consumerServer(libraryRoot) {
  return createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (path.includes("..")) throw new Error("invalid consumer path");
      let body, type;
      if (path === "/index.html") {
        body = (await readFile(resolve(consumerRoot, "index.html"), "utf8")).replace("__PACKAGE_ENTRY__", "/package/" + packaged.exports["."].slice(2)); type = "text/html";
      } else if (path === "/main.js") { body = await readFile(resolve(consumerRoot, "main.js")); type = "text/javascript"; }
      else if (path.startsWith("/package/src/")) { body = await readFile(resolve(libraryRoot, path.slice(9))); type = "text/javascript"; }
      else throw new Error("consumer resource unavailable");
      response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}); response.end(body);
    } catch { response.writeHead(404); response.end("Not found"); }
  });
}
const servers = [createDemoServer(), consumerServer(packageRoot), consumerServer(resolve(root, "Browser"))];
const origins = [];
for (const server of servers) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origins.push(`http://127.0.0.1:${server.address().port}`);
}
const summary = {status: "running", startedAt: new Date().toISOString(), archive: archive.filename, packageFiles: archive.files.map((file) => file.path), nodeImport, engines: []};
let failed = false;
try {
  for (const name of ["chromium", "webkit"]) {
    let browser;
    const run = {engine: name, status: "running", checks: [], errors: []}; summary.engines.push(run);
    try {
      browser = await ({chromium, webkit}[name]).launch(name === "chromium" ? {headless: true, channel: "chromium"} : {headless: true});
      run.version = browser.version();
      const context = await browser.newContext({viewport: {width: 1400, height: 1000}, deviceScaleFactor: 1, acceptDownloads: true});
      await context.route("**/*", (route) => {
        const url = route.request().url();
        return origins.some((origin) => url.startsWith(origin + "/")) || url.startsWith("blob:") ? route.continue() : route.abort();
      });
      const page = await context.newPage(); page.on("pageerror", (error) => run.errors.push(String(error)));
      await page.goto(origins[0] + "/Examples/Browser/");
      await page.waitForFunction(() => document.getElementById("rendered").width === 900 && document.getElementById("samples").children.length === 4);
      const initialHash = await page.evaluate(() => document.getElementById("rendered").toDataURL());
      await page.screenshot({path: resolve(output, `${name}-demo-desktop.png`), fullPage: true});
      run.checks.push("initial-visual-and-four-samples");
      for (const id of ["spectrum", "chroma", "edges", "night-drive"]) {
        await page.locator(`[data-sample="${id}"]`).click();
        assert.equal(await page.locator(`[data-sample="${id}"]`).getAttribute("aria-pressed"), "true");
      }
      await page.locator("#output").selectOption("presentation-2x");
      await page.waitForFunction(() => document.getElementById("rendered").width === 600);
      await page.locator("#output").selectOption("signal-rgb");
      await page.waitForFunction(() => document.getElementById("rendered").width === 320);
      assert.equal(await page.locator("#scanLines").isEnabled(), false);
      await page.locator("#output").selectOption("presentation-3x");
      await page.waitForFunction(() => document.getElementById("rendered").width === 900);
      run.checks.push("sample-and-output-switching");
      await page.locator('[data-view="source"]').click(); assert.equal(await page.locator("#source").isVisible(), true);
      await page.locator('[data-view="colodore"]').click(); assert.equal(await page.locator("#rendered").isVisible(), true);
      run.checks.push("source-rendered-comparison");
      await page.locator("#preset").selectOption("reference");
      assert.equal(await page.locator("#hanoverBars").isChecked(), true); assert.equal(await page.locator("#delay").inputValue(), "u-only-1084");
      await page.locator("#brightness").fill("65");
      await page.waitForFunction(() => document.getElementById("brightness-value").value === "65");
      assert.equal(await page.locator("#preset").inputValue(), "custom");
      await page.locator("#revision").selectOption("vicii-first");
      await page.locator("#delayLine").uncheck(); assert.equal(await page.locator("#delay").isEnabled(), false);
      await page.locator("#reset").click();
      await page.waitForFunction((initial) => document.getElementById("rendered").toDataURL() === initial, initialHash);
      assert.equal(await page.locator("#brightness").inputValue(), "50"); assert.equal(await page.locator("#revision").inputValue(), "vicii-normal");
      run.checks.push("live-controls-presets-and-reset");
      const downloadEvent = page.waitForEvent("download"); await page.locator("#export").click();
      const download = await downloadEvent; const pngPath = resolve(output, `${name}-export.png`); await download.saveAs(pngPath);
      const bytes = await readFile(pngPath); assert.equal(bytes.readUInt32BE(16), 900); assert.equal(bytes.readUInt32BE(20), 598);
      run.pngExport = {filename: download.suggestedFilename(), width: 900, height: 598};
      run.checks.push("rendered-png-download");
      const exportedPixels = await page.evaluate(async (raw) => {
        const url = URL.createObjectURL(new Blob([new Uint8Array(raw)], {type: "image/png"}));
        try {
          const image = new Image(); image.src = url; await image.decode();
          const decoded = document.createElement("canvas"); decoded.width = image.naturalWidth; decoded.height = image.naturalHeight;
          decoded.getContext("2d").drawImage(image, 0, 0);
          const visible = document.getElementById("rendered");
          const hash = async (target) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", target.getContext("2d").getImageData(0, 0, target.width, target.height).data))].map((v) => v.toString(16).padStart(2, "0")).join("");
          return {decoded: await hash(decoded), rendered: await hash(visible)};
        } finally { URL.revokeObjectURL(url); }
      }, [...bytes]);
      assert.equal(exportedPixels.decoded, exportedPixels.rendered, "exported PNG pixels differ from the rendered frame");
      run.checks.push("exported-png-pixel-roundtrip");
      const settingsEvent = page.waitForEvent("download"); await page.locator("#save-settings").click();
      const settingsDownload = await settingsEvent; const jsonPath = resolve(output, `${name}-settings.json`); await settingsDownload.saveAs(jsonPath);
      const configuration = JSON.parse(await readFile(jsonPath)); assert.equal(configuration.version, 1); assert.equal(configuration.brightness, 50);
      const customPath = resolve(output, `${name}-custom-settings.json`);
      await writeFile(customPath, JSON.stringify({...configuration, brightness: 42.5, scan_lines: false, chip_revision: "vicii-first"}));
      await page.locator("#settings-file").setInputFiles(customPath);
      await page.waitForFunction(() => document.getElementById("brightness").value === "42.5");
      assert.equal(await page.locator("#scanLines").isChecked(), false); assert.equal(await page.locator("#revision").inputValue(), "vicii-first");
      const invalidPath = resolve(output, `${name}-invalid-settings.json`); await writeFile(invalidPath, JSON.stringify({...configuration, version: 99}));
      await page.locator("#settings-file").setInputFiles(invalidPath); await page.locator("#error").waitFor({state: "visible"});
      assert.equal(await page.locator("#brightness").inputValue(), "42.5");
      await page.locator("#reset").click(); await page.locator("#error").waitFor({state: "hidden"});
      run.checks.push("settings-download-load-and-rejection");
      await page.setViewportSize({width: 390, height: 844});
      const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      assert.ok(noOverflow, "mobile demo overflows horizontally");
      await page.screenshot({path: resolve(output, `${name}-demo-mobile.png`), fullPage: true}); run.checks.push("responsive-layout");
      const reports = [];
      for (const origin of [origins[1], origins[2]]) {
        const consumerPage = await context.newPage(); const requests = [];
        consumerPage.on("request", (request) => requests.push(request.url())); consumerPage.on("pageerror", (error) => run.errors.push(String(error)));
        await consumerPage.goto(origin + "/index.html");
        await consumerPage.waitForFunction(() => document.getElementById("result").textContent.startsWith("{"));
        const report = JSON.parse(await consumerPage.locator("#result").textContent()); assert.equal(report.status, "passed", report.error);
        assert.ok(requests.every((url) => url.startsWith(origin + "/")), "consumer fetched outside its isolated origin");
        reports.push(report); await consumerPage.close();
      }
      assert.deepEqual(reports[0].frames, reports[1].frames);
      run.consumerFrames = reports[0].frames; run.checks.push("isolated-packed-consumer-pixel-parity");
      assert.deepEqual(run.errors, []); assert.equal(run.checks.length, 9); run.status = "passed";
      await context.close(); console.log(`${name}: 9 example/package checks passed; 5 packed-consumer frames match checkout output.`);
    } catch (error) { failed = true; run.status = "failed"; run.error = String(error.stack ?? error); console.log(`${name}: failed; ${error.message}`); }
    finally { await browser?.close(); }
  }
} finally {
  for (const server of servers) await new Promise((resolve) => server.close(resolve));
  summary.status = failed ? "failed" : "passed"; summary.finishedAt = new Date().toISOString();
  await writeFile(resolve(output, "example-verification.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`Story 5 example/package verification ${summary.status}: ${output}`); process.exitCode = failed ? 1 : 0;
}
