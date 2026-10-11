// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDemoServer } from "../../../Examples/Browser/serve.mjs";
import { CANONICAL_PALETTE, encodeIndexedPNG, encodeRenderedPNG } from "../../../Browser/src/index.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const output = resolve(process.argv[2] ?? "/tmp/c64displaykit-drop-check");
await mkdir(output, { recursive: true });
const writePNG = async (name, blob) => {
  const path = resolve(output, name);
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return path;
};
const width = 16, height = 2;
const indicesA = Uint8Array.from({ length: width * height }, (_, i) => Math.floor(i / width) * 8 + Math.floor(((i % width) + 1) / 2) % 8);
const indicesB = Uint8Array.from({ length: width * height }, (_, i) => Math.floor(i / width) * 8 + Math.floor((i % width) / 2));
const a = await writePNG("test-a.png", await encodeIndexedPNG({ width, height, indices: indicesA }));
const b = await writePNG("test-b.png", await encodeIndexedPNG({ width, height, indices: indicesB }));
const subset = await writePNG("subset-b.png", await encodeIndexedPNG({ width, height, indices: Uint8Array.from(indicesB, i => i === 15 ? 14 : i) }));
const differentSize = await writePNG("different-size.png", await encodeIndexedPNG({ width: 8, height: 4, indices: indicesB }));
const excessRGBA = Uint8Array.from([...CANONICAL_PALETTE.flatMap(c => [c.r, c.g, c.b, 255]), 1, 2, 3, 255]);
const excess = await writePNG("seventeen.png", await encodeRenderedPNG({ width: 17, height: 1, rgba: excessRGBA }));
const transparent = await writePNG("transparent.png", await encodeIndexedPNG({ width: 4, height: 1, indices: Uint8Array.of(2, 6, 2, 6) }, { transparentPixels: Uint8Array.of(0, 1, 0, 0) }));
const invalid = resolve(output, "invalid.png");
await writeFile(invalid, "not a PNG");
const armalyteRecord = JSON.parse(await readFile(resolve(root, "Tests/C64DisplayKitTests/Resources/PaletteMappings/armalyte.json")));
const knownBytes = Array.from(await readFile(resolve(root, "Tests/C64DisplayKitTests/Resources/PaletteMappings", armalyteRecord.source)));
const report = { status: "running", runs: [] };
const server = createDemoServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

try {
  for (const [engine, launcher] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await launcher.launch(engine === "chromium" ? { headless: true, channel: "chromium" } : { headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 960 }, acceptDownloads: true });
      const errors = [];
      page.on("pageerror", error => errors.push(String(error)));
      await page.route("**/*", route => route.request().url().startsWith(origin + "/") || route.request().url().startsWith("blob:") ? route.continue() : route.abort());
      await page.goto(origin + "/Examples/Browser/Drop/");
      const checks = [];
      const check = (condition, label) => { assert(condition, label); checks.push(label); };
      const wait = name => page.waitForFunction(name => document.getElementById("status").textContent.includes(name) && document.getElementById("drop-zone").getAttribute("aria-busy") === "false", name);
      const snapshot = () => page.evaluate(() => {
        const canvas = document.querySelector("#surface canvas");
        return [canvas.width, canvas.height, ...canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data];
      });
      const drop = async paths => {
        const files = await Promise.all(paths.map(async path => ({ name: path.split("/").at(-1), bytes: Array.from(await readFile(path)) })));
        await page.evaluate(files => {
          const transfer = new DataTransfer();
          for (const file of files) transfer.items.add(new File([Uint8Array.from(file.bytes)], file.name, { type: "image/png" }));
          document.getElementById("drop-zone").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
        }, files);
      };
      check(await page.locator("#viewer").isHidden(), "empty viewer and accessible drop button");
      await page.screenshot({ path: resolve(output, engine + "-empty.png"), fullPage: true });
      await page.locator("#files").setInputFiles(a);
      await wait("test-a.png");
      check(await page.locator("#pause").isHidden(), "one PNG autoaccepts without laced controls");
      const expectedStill = await page.evaluate(async () => {
        const api = await import("/Browser/src/index.js");
        const file = document.getElementById("files");
        const prepared = await api.preparePNG(await (await fetch("/Examples/Browser/sample.png")).blob());
        return prepared.sourceColorCount > 0;
      });
      check(expectedStill, "real browser PNG preparation");
      await drop([b, a]);
      await wait("Laced pair");
      const initialPhase = await page.evaluate(() => document.querySelector("#surface canvas").toDataURL());
      await page.waitForFunction(previous => document.querySelector("#surface canvas").toDataURL() !== previous, initialPhase, { timeout: 5000 });
      checks.push("actual phase pixels alternate on the browser clock");
      await page.locator("#pause").click();
      check(await page.locator("#pause").textContent() === "Play", "two dropped phases autoplay and pause");
      await page.locator("#mode").selectOption("pixels");
      const actual = await page.evaluate(() => Array.from(document.querySelector("#surface canvas").getContext("2d").getImageData(0, 0, 16, 2).data));
      const expected = Array.from({ length: width * height }, (_, i) => CANONICAL_PALETTE[(i % width) % 2 === 0 ? indicesB[i] : indicesA[i]]).flatMap(c => [c.r, c.g, c.b, 255]);
      assert.deepEqual(actual, expected);
      checks.push("alignment reconstructs exact canonical intent regardless of drop order");
      await page.locator("#swap").click();
      await wait("Laced pair");
      check(JSON.stringify(await snapshot()) !== JSON.stringify([width, height, ...expected]), "phase-order override updates Pixels");
      await page.locator("#swap").click();
      await wait("Laced pair");
      assert.deepEqual(await snapshot(), [width, height, ...expected]);
      checks.push("second phase-order override restores intent");
      const saved = page.waitForEvent("download");
      await page.locator("#save-indexed").click();
      const download = await saved;
      await download.saveAs(resolve(output, engine + "-indexed.png"));
      const exported = Array.from(await readFile(resolve(output, engine + "-indexed.png")));
      const exportedPixels = await page.evaluate(async bytes => {
        const { decodePNG } = await import("/Browser/src/index.js");
        return Array.from((await decodePNG(Uint8Array.from(bytes))).image.rgba);
      }, exported);
      assert.deepEqual(exportedPixels, expected);
      checks.push("indexed export retains reconstructed intent");
      const before = await snapshot();
      for (const paths of [[a, subset], [a, differentSize], [excess], [invalid], [a, b, subset]]) {
        await drop(paths);
        await page.waitForFunction(() => !document.getElementById("error").hidden && document.getElementById("drop-zone").getAttribute("aria-busy") === "false");
        assert.deepEqual(await snapshot(), before);
      }
      checks.push("palette/dimension/17-color/invalid-file/three-file errors preserve previous output");
      await page.locator("#files").setInputFiles(transparent);
      await wait("transparent.png");
      const clearAlpha = await page.evaluate(() => document.querySelector("#surface canvas").getContext("2d").getImageData(1, 0, 1, 1).data[3]);
      check(clearAlpha === 0, "binary transparency survives Pixels");
      await page.locator("#mode").selectOption("display");
      await page.locator("#output").selectOption("presentation-2x");
      await page.locator("#brightness").fill("65");
      await page.locator("#brightness").dispatchEvent("input");
      const savedRendered = page.waitForEvent("download");
      await page.locator("#save-rendered").click();
      await (await savedRendered).saveAs(resolve(output, engine + "-rendered.png"));
      check((await readFile(resolve(output, engine + "-rendered.png"))).length > 0, "rendered PNG download after live controls");
      const metadataCheck = await page.evaluate(async bytes => {
        const api = await import("/Browser/src/index.js");
        const phase = await api.preparePNG(Uint8Array.from(bytes));
        const accepted = api.prepareMatchingRelatedPhases({ phaseA: phase, phaseB: phase }).accept();
        const expectedIndices = phase.accept().indexedImage.indices;
        return accepted.intent.sourcePaletteRecognition.kind === "known" &&
          accepted.phaseA.indexedImage.indices.every((value, i) => value === expectedIndices[i]);
      }, knownBytes);
      check(metadataCheck, "indexed known palette decoder recognition is retained by strict pair helper");
      await page.locator("#sample").click();
      await wait("Night drive");
      await page.locator("#sample-pair").click();
      await wait("Chroma phases");
      check(await page.locator("#pause").isVisible(), "built-in single and laced samples");
      await page.screenshot({ path: resolve(output, engine + "-pair.png"), fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: resolve(output, engine + "-mobile.png"), fullPage: true });
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile layout has no horizontal page overflow");
      assert.deepEqual(errors, []);
      report.runs.push({ engine, version: browser.version(), checks });
      console.log(engine + ": " + checks.length + " checks passed");
    } finally { await browser.close(); }
  }
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.error = String(error.stack ?? error);
  process.exitCode = 1;
} finally {
  await new Promise(resolve => server.close(resolve));
  await writeFile(resolve(output, "report.json"), JSON.stringify(report, null, 2));
}
