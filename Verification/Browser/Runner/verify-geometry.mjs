import assert from "node:assert/strict";
import {chromium, webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {mkdir, writeFile} from "node:fs/promises";
import {resolve} from "node:path";

const output = resolve(process.argv[2] ?? "/tmp/c64displaykit-canvas-geometry");
await mkdir(output, {recursive: true});
const server = createVerificationServer({onReport() {}});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const summary = {status: "running", runs: []};
let failed = false;
try {
  for (const engine of ["chromium", "webkit"]) {
    let browser;
    try {
      browser = await ({chromium, webkit}[engine]).launch(engine === "chromium" ? {headless: true, channel: "chromium"} : {headless: true});
      for (const deviceScaleFactor of [1, 2]) {
        const run = {engine, version: browser.version(), deviceScaleFactor, status: "running"}; summary.runs.push(run);
        const context = await browser.newContext({deviceScaleFactor});
        await context.route("**/*", (route) => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
        const page = await context.newPage(); const errors = [];
        page.on("pageerror", (error) => errors.push(String(error)));
        try {
          await page.goto(origin + "/Verification/Browser/geometry.html");
          Object.assign(run, await page.evaluate(async () => {
            const {createColodoreRenderer, normalizeSettings, outputDimensions} = await import("/JavaScript/test/api.js");
            const {createOriginalOracle} = await import("/Verification/Browser/original-oracle.js");
            const {difference, require} = await import("/Verification/Browser/comparison-support.js");
            const renderer = createColodoreRenderer();
            const outputs = ["signal-rgb", "2x", "3x"];
            const profiles = [{}, {hanoverBars: true, delayType: "u-only-1084"}, {scanLines: false, chromaSubsampling: false, delayLine: false},
              {brightness: 63.5, contrast: 74, saturation: 100, chipRevision: "vicii-first"}];
            let sourceComparisons = 0, resizeComparisons = 0, degenerateChecks = 0;
            const pattern = (width, height) => {
              const indices = new Uint8Array(width * height);
              for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) indices[y * width + x] = (x + y * 7) % 16;
              return {width, height, indices};
            };
            try {
              // Even widths exercise the original function bodies with only
              // page geometry globals changed. Odd widths are a new contract.
              for (const [width, height] of [[100, 100], [384, 272], [640, 400], [160, 200], [2, 1]]) {
                const image = pattern(width, height);
                const original = await createOriginalOracle({willReadFrequently: false, dimensions: {width, height}});
                try {
                  for (const profile of profiles) for (const output of outputs) for (const aspectCorrection of [true, false]) {
                    const settings = normalizeSettings(profile);
                    renderer.render(image, {settings, output, aspectCorrection});
                    const delta = difference(renderer.readback(), original.render(image, settings, output, aspectCorrection));
                    require(delta.differingPixels === 0, `original parity failed for ${width}x${height}/${output}/aspect=${aspectCorrection}: ${JSON.stringify(delta)}`);
                    sourceComparisons++;
                  }
                } finally { original.dispose(); }
              }
              // Reusing resources across odd/one-column/one-row/standard
              // rasters must match an independent newly allocated renderer.
              for (const [width, height] of [[101, 57], [1, 5], [1, 1], [3, 1], [384, 272], [320, 200]]) {
                const image = pattern(width, height), fresh = createColodoreRenderer();
                try {
                  for (const profile of profiles) for (const output of outputs) for (const aspectCorrection of [true, false]) {
                    renderer.render(image, {settings: profile, output, aspectCorrection}); fresh.render(image, {settings: profile, output, aspectCorrection});
                    const frame = renderer.readback();
                    require(difference(frame, fresh.readback()).differingPixels === 0, "resized renderer differs from fresh renderer");
                    const size = outputDimensions(output, image, aspectCorrection);
                    require(frame.width === size.width && frame.height === size.height, "geometry mismatch");
                    require(frame.rgba.every((byte, i) => i % 4 !== 3 || byte === 255), "nonopaque output");
                    resizeComparisons++;
                  }
                } finally { fresh.dispose(); }
              }
              for (const [width, height] of [[1, 1], [1, 5], [3, 1], [101, 57]]) {
                renderer.render({width, height, indices: new Uint8Array(width * height).fill(1)}, {output: "signal-rgb"});
                require(renderer.readback().rgba.every((byte) => byte === 255), "flat white signal changed at a degenerate edge");
                degenerateChecks++;
              }
              const before = renderer.readback();
              let rejected = false;
              try { renderer.render({width: 16384, height: 1, indices: new Uint8Array(16384)}); } catch (error) { rejected = error instanceof RangeError; }
              require(rejected, "oversized presentation was accepted");
              require(difference(renderer.readback(), before).differingPixels === 0, "rejected geometry changed last output");
              return {sourceComparisons, resizeComparisons, degenerateChecks, rejectedGeometryPreserved: true};
            } finally { renderer.dispose(); }
          }));
          assert.deepEqual(errors, []); assert.equal(run.sourceComparisons, 120); assert.equal(run.resizeComparisons, 144); assert.equal(run.degenerateChecks, 4);
          run.status = "passed";
          console.log(`${engine} dpr${deviceScaleFactor}: ${run.sourceComparisons} original-source comparisons, ${run.resizeComparisons} resize comparisons, and edge/limit checks passed.`);
        } catch (error) { failed = true; run.status = "failed"; run.error = String(error.stack ?? error); console.log(`${engine} dpr${deviceScaleFactor}: ${error.message}`); }
        finally { await context.close(); }
      }
    } catch (error) { failed = true; summary.runs.push({engine, status: "failed", error: String(error)}); }
    finally { await browser?.close(); }
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
  summary.status = failed ? "failed" : "passed";
  await writeFile(resolve(output, "geometry-verification.json"), JSON.stringify(summary, null, 2) + "\n");
  process.exitCode = failed ? 1 : 0;
}
