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
assert.deepEqual(archive.files.map((file) => file.path).sort(), ["LICENSE", "NOTICE.md", "README.md", "package.json", "src/contract.js", "src/controller.js", "src/component.js", "src/component/attributes.js", "src/convenience.js", "src/index.js", "src/import.js", "src/import/math.js", "src/import/shared.js", "src/import/png-metadata.js", "src/import/known-palettes.js", "src/import/known-palette-data.js", "src/png.js", "src/png/encode.js", "src/internal/colodore-canvas-core.js", "src/renderer.js"].sort());
const consumerRoot = resolve(output, "consumer-" + archive.shasum.slice(0,12));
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
      await page.setViewportSize({width: 1400, height: 1000});
      await page.locator('[data-sample="spectrum"]').click();
      const spectrumHash = await page.evaluate(() => document.getElementById("rendered").toDataURL());
      const fixtureBytes = await page.evaluate(async () => {
        const {createSample, sourceRGBA} = await import("/Examples/Browser/patterns.js");
        const canonical = document.createElement("canvas"); canonical.width = 320; canonical.height = 200;
        canonical.getContext("2d").putImageData(new ImageData(sourceRGBA(createSample("spectrum")), 320, 200), 0, 0);
        const square = document.createElement("canvas"); square.width = 100; square.height = 100;
        const ctx = square.getContext("2d"); ctx.fillStyle = "#e76311"; ctx.fillRect(10, 20, 80, 60);
        ctx.fillStyle = "#e76311"; ctx.fillRect(20, 35, 60, 30);
        const excess = document.createElement("canvas"); excess.width = 17; excess.height = 1;
        const pixels = new Uint8ClampedArray(17 * 4);
        for (let i = 0; i < 17; i++) pixels.set([i + 1, 0, 0, 255], i * 4);
        excess.getContext("2d").putImageData(new ImageData(pixels, 17, 1), 0, 0);
        return {canonical: canonical.toDataURL().split(",")[1], square: square.toDataURL().split(",")[1], excess: excess.toDataURL().split(",")[1]};
      });
      const canonicalPath = resolve(output, name + "-canonical-upload.png");
      const squarePath = resolve(output, name + "-transparent-square.png");
      await writeFile(canonicalPath, Buffer.from(fixtureBytes.canonical, "base64"));
      await writeFile(squarePath, Buffer.from(fixtureBytes.square, "base64"));
      const chooserEvent = page.waitForEvent("filechooser"); await page.locator("#open-png").click();
      const chooser = await chooserEvent; await chooser.setFiles(canonicalPath);
      await page.waitForFunction(() => document.getElementById("sample-name").textContent.endsWith("-canonical-upload.png"));
      assert.equal(await page.evaluate(() => document.getElementById("rendered").toDataURL()), spectrumHash);
      assert.ok((await page.locator("#sample-description").textContent()).includes("preserved"));
      run.checks.push("canonical-png-upload-exact-output");
      await page.locator("#png-file").setInputFiles(squarePath);
      await page.waitForFunction(() => document.getElementById("sample-name").textContent.endsWith("-transparent-square.png"));
      const originalPixels = await page.evaluate(() => {
        const ctx = document.getElementById("source").getContext("2d");
        return {bar: [...ctx.getImageData(0, 0, 1, 1).data], center: [...ctx.getImageData(50, 50, 1, 1).data], semi: [...ctx.getImageData(15, 25, 1, 1).data]};
      });
      assert.deepEqual(originalPixels.bar, [0, 0, 0, 0]); assert.deepEqual(originalPixels.center, [231, 99, 17, 255]);
      assert.equal(originalPixels.semi[3], 255); assert.equal(originalPixels.semi[0], 231);
      assert.deepEqual(await page.evaluate(() => {
        const source = document.getElementById("source"), rendered = document.getElementById("rendered");
        return {source: [source.width, source.height], rendered: [rendered.width, rendered.height]};
      }), {source: [100, 100], rendered: [281, 298]});
      const squareHash = await page.evaluate(() => document.getElementById("rendered").toDataURL());
      await page.locator("#brightness").fill("75");
      await page.waitForFunction((old) => document.getElementById("rendered").toDataURL() !== old, squareHash);
      await page.locator("#reset").click();
      await page.waitForFunction((old) => document.getElementById("rendered").toDataURL() === old, squareHash);
      run.checks.push("limited-palette-original-size-transparency-and-live-crt-controls");
      const squareExportEvent = page.waitForEvent("download"); await page.locator("#export").click();
      const squareExport = await squareExportEvent; const squareExportPath = resolve(output, name + "-square-crt-export.png");
      await squareExport.saveAs(squareExportPath); const squareBytes = await readFile(squareExportPath);
      assert.equal(squareBytes.readUInt32BE(16), 281); assert.equal(squareBytes.readUInt32BE(20), 298);
      for (const [mode, width, height] of [["signal-rgb", 100, 100], ["presentation-2x", 188, 199], ["presentation-3x", 281, 298]]) {
        await page.locator("#output").selectOption(mode);
        await page.waitForFunction(([width, height]) => {
          const canvas = document.getElementById("rendered"); return canvas.width === width && canvas.height === height;
        }, [width, height]);
        assert.ok((await page.locator("#output option:checked").textContent()).includes(`${width} × ${height}`));
      }
      await page.setViewportSize({width: 390, height: 844});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path: resolve(output, name + "-original-size-upload-mobile.png"), fullPage: true});
      await page.setViewportSize({width: 1400, height: 1000});
      run.checks.push("original-size-png-output-modes-export-and-responsive-view");
      const excessPath = resolve(output, name + "-seventeen-colors.png");
      await writeFile(excessPath, Buffer.from(fixtureBytes.excess, "base64"));
      await page.locator("#brightness").fill("67"); await page.locator("#output").selectOption("presentation-2x");
      await page.waitForFunction(() => document.getElementById("rendered").width === 188 && document.getElementById("brightness-value").value === "67");
      const calibratedBeforeRejection = await page.evaluate(() => document.getElementById("rendered").toDataURL());
      const stateBeforeRejection = await page.evaluate(() => ({
        source: document.getElementById("source").toDataURL(), filename: document.getElementById("sample-name").textContent,
        brightness: document.getElementById("brightness").value, output: document.getElementById("output").value,
      }));
      for (const inputMethod of ["selection", "drop"]) {
        if (inputMethod === "selection") await page.locator("#png-file").setInputFiles(excessPath);
        else await page.evaluate((encoded) => {
          const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
          const transfer = new DataTransfer(); transfer.items.add(new File([bytes], "dropped-seventeen-colors.png", {type: "image/png"}));
          document.getElementById("png-drop").dispatchEvent(new DragEvent("drop", {bubbles: true, dataTransfer: transfer}));
        }, fixtureBytes.excess);
        await page.waitForFunction(() => !document.getElementById("error").hidden &&
          document.getElementById("error").textContent.includes("more than 16 visible colors") &&
          document.getElementById("png-drop").getAttribute("aria-busy") === "false");
        assert.equal(await page.evaluate(() => document.getElementById("rendered").toDataURL()), calibratedBeforeRejection);
        assert.deepEqual(await page.evaluate(() => ({
          source: document.getElementById("source").toDataURL(), filename: document.getElementById("sample-name").textContent,
          brightness: document.getElementById("brightness").value, output: document.getElementById("output").value,
        })), stateBeforeRejection);
        assert.equal(await page.locator("#open-png").isEnabled(), true);
      }
      await page.locator("#reset").click(); await page.locator("#output").selectOption("presentation-3x");
      await page.waitForFunction((old) => document.getElementById("rendered").toDataURL() === old, squareHash);
      run.checks.push("seventeenth-color-selection-and-drop-rejection-preserves-state");
      const invalidPNG = resolve(output, name + "-not-a-png.png"); await writeFile(invalidPNG, "not a PNG");
      await page.locator("#png-file").setInputFiles(invalidPNG); await page.locator("#error").waitFor({state: "visible"});
      assert.equal(await page.evaluate(() => document.getElementById("rendered").toDataURL()), squareHash);
      assert.ok((await page.locator("#sample-name").textContent()).endsWith("-transparent-square.png"));
      const corruptPNG = resolve(output, name + "-truncated.png"); await writeFile(corruptPNG, Buffer.from(fixtureBytes.canonical, "base64").subarray(0, 33));
      await page.locator("#png-file").setInputFiles(corruptPNG);
      await page.waitForFunction(() => document.getElementById("error").textContent.includes("valid PNG"));
      assert.equal(await page.evaluate(() => document.getElementById("rendered").toDataURL()), squareHash);
      const oversizedPNG = resolve(output, name + "-oversized-output.png");
      const oversizedHeader = Buffer.from(fixtureBytes.canonical, "base64");
      oversizedHeader.writeUInt32BE(4096, 16); oversizedHeader.writeUInt32BE(4096, 20);
      let headerCRC = 0xffffffff; for (const byte of oversizedHeader.subarray(12,29)) { headerCRC ^= byte; for (let n=0;n<8;n++) headerCRC = headerCRC&1 ? 0xedb88320^(headerCRC>>>1) : headerCRC>>>1; }
      oversizedHeader.writeUInt32BE((headerCRC^0xffffffff)>>>0,29); await writeFile(oversizedPNG, oversizedHeader);
      await page.locator("#png-file").setInputFiles(oversizedPNG);
      await page.waitForFunction(() => document.getElementById("error").textContent.includes("Canvas dimensions"));
      assert.equal(await page.evaluate(() => document.getElementById("rendered").toDataURL()), squareHash);
      assert.ok((await page.locator("#sample-name").textContent()).endsWith("-transparent-square.png"));
      run.checks.push("invalid-or-oversized-png-preserves-previous-preview");
      const partialPath=resolve(output,name+"-partial.png");
      const partialEncoded=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=2;c.height=1;c.getContext("2d").putImageData(new ImageData(Uint8ClampedArray.of(129,51,56,255,23,22,78,128),2,1),0,0);return c.toDataURL().split(",")[1];});
      await writeFile(partialPath,Buffer.from(partialEncoded,"base64"));
      await page.locator("#png-file").setInputFiles(partialPath);
      await page.waitForFunction(()=>document.getElementById("error").textContent.includes("partial transparency")&&document.getElementById("png-drop").getAttribute("aria-busy")==="false");
      assert.equal(await page.evaluate(()=>document.getElementById("rendered").toDataURL()),squareHash);
      run.checks.push("partial-alpha-rejection-preserves-previous-display");
      const indexedEvent=page.waitForEvent("download");await page.locator("#export-indexed").click();const indexedDownload=await indexedEvent;
      const indexedPath=resolve(output,name+"-indexed-export.png");await indexedDownload.saveAs(indexedPath);
      const indexedBytes=[...await readFile(indexedPath)];
      await page.evaluate(async ({indexedBytes,sourceBytes})=>{const api=await import("/Browser/src/index.js");const blob=new Blob([Uint8Array.from(indexedBytes)],{type:"image/png"});const metadata=api.readPNGMetadata(Uint8Array.from(indexedBytes));if(metadata.paletteEntryCount!==17)throw Error("Indexed export lost reserved transparency");const expected=(await api.preparePNG(Uint8Array.from(sourceBytes))).accept().canonicalPreview().rgba;const decoded=(await api.decodePNG(blob)).image.rgba;if(expected.length!==decoded.length||expected.some((v,i)=>v!==decoded[i]))throw Error("Indexed export differs from accepted pixels");},{indexedBytes,sourceBytes:[...Buffer.from(fixtureBytes.square,"base64")]});
      run.checks.push("indexed-save-exact-canonical-pixels-and-alpha");
      await page.evaluate(()=>{window.nativeDecode=Image.prototype.decode;window.pendingDecodes=0;Image.prototype.decode=function(){window.pendingDecodes++;const image=this;return new Promise((resolve,reject)=>setTimeout(()=>window.nativeDecode.call(image).then(resolve,reject),120));};});
      await page.locator("#png-file").setInputFiles(canonicalPath);await page.waitForFunction(()=>window.pendingDecodes>0);
      await page.locator('[data-sample="edges"]').click();const latestHash=await page.evaluate(()=>document.getElementById("rendered").toDataURL());
      await page.waitForTimeout(200);assert.equal(await page.locator("#sample-name").textContent(),"Edges");
      assert.equal(await page.evaluate(()=>document.getElementById("rendered").toDataURL()),latestHash);
      await page.evaluate(()=>{Image.prototype.decode=window.nativeDecode;delete window.nativeDecode;delete window.pendingDecodes;});
      run.checks.push("replacement-during-decode-keeps-latest-source");

      await page.evaluate(async (encoded) => {
        const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
        const transfer = new DataTransfer(); transfer.items.add(new File([bytes], "dropped-canonical.png", {type: "image/png"}));
        const target = document.getElementById("png-drop");
        target.dispatchEvent(new DragEvent("dragover", {bubbles: true, dataTransfer: transfer}));
        target.dispatchEvent(new DragEvent("drop", {bubbles: true, dataTransfer: transfer}));
      }, fixtureBytes.canonical);
      await page.waitForFunction(() => document.getElementById("sample-name").textContent === "dropped-canonical.png");
      assert.equal(await page.evaluate(() => document.getElementById("rendered").toDataURL()), spectrumHash);
      const uploadExportEvent = page.waitForEvent("download"); await page.locator("#export").click(); const uploadExport = await uploadExportEvent;
      const uploadExportPath = resolve(output, name + "-uploaded-crt-export.png"); await uploadExport.saveAs(uploadExportPath);
      const uploadExportBytes = await readFile(uploadExportPath); assert.equal(uploadExportBytes.readUInt32BE(16), 900); assert.equal(uploadExportBytes.readUInt32BE(20), 598);
      assert.ok(uploadExport.suggestedFilename().includes("upload-dropped-canonical"));
      await page.screenshot({path: resolve(output, name + "-png-upload-desktop.png"), fullPage: true});
      await page.setViewportSize({width: 390, height: 844});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path: resolve(output, name + "-png-upload-mobile.png"), fullPage: true});
      run.checks.push("png-drop-export-and-responsive-upload-view");
      await page.evaluate(() => {
        const original = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = async function() { await original.call(this); await new Promise((resolve) => setTimeout(resolve, 400)); };
        window.restoreTestDecoder = () => { HTMLImageElement.prototype.decode = original; delete window.restoreTestDecoder; };
      });
      try {
        await page.locator("#png-file").setInputFiles(squarePath);
        await page.waitForFunction(() => document.getElementById("png-drop").getAttribute("aria-busy") === "true");
        await page.locator('[data-sample="edges"]').click();
        await page.waitForTimeout(600);
        assert.equal(await page.locator("#sample-name").textContent(), "Edges");
        assert.equal(await page.locator("#open-png").isEnabled(), true);
      } finally { await page.evaluate(() => window.restoreTestDecoder()); }
      run.checks.push("newer-sample-choice-cancels-pending-png");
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
      assert.deepEqual(run.errors, []); assert.equal(run.checks.length, 19); run.status = "passed";
      await context.close(); console.log(`${name}: ${run.checks.length} example/package checks passed; 5 packed-consumer frames match checkout output.`);
    } catch (error) { failed = true; run.status = "failed"; run.error = String(error.stack ?? error); console.log(`${name}: failed; ${error.message}`); }
    finally { await browser?.close(); }
  }
} finally {
  for (const server of servers) await new Promise((resolve) => server.close(resolve));
  summary.status = failed ? "failed" : "passed"; summary.finishedAt = new Date().toISOString();
  await writeFile(resolve(output, "example-verification.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(`Story 5 example/package verification ${summary.status}: ${output}`); process.exitCode = failed ? 1 : 0;
}
