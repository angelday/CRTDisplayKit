import assert from "node:assert/strict";
import {paletteFixtures} from "../../palette-fixtures.mjs";
import {chromium, webkit} from "playwright";
import {createServer} from "node:http";
import {readFile, writeFile, mkdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {spawnSync} from "node:child_process";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const output = resolve(process.argv[2] ?? "/tmp/c64displaykit-known-palettes");
await mkdir(output, {recursive: true});
const command = (name, args, cwd) => {
  const result = spawnSync(name, args, {cwd, encoding: "utf8"});
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
};
const archive = JSON.parse(command("npm", ["pack", "--json", "--pack-destination", output], resolve(root, "JavaScript")))[0];
const consumer = resolve(output, "consumer-" + archive.shasum.slice(0, 12));
await mkdir(consumer, {recursive: true});
await writeFile(resolve(consumer, "package.json"), JSON.stringify({private: true, type: "module"}));
command("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", resolve(output, archive.filename)], consumer);
const packed = resolve(consumer, "node_modules/@c64displaykit/canvas");
const fixtureRoot = resolve(root, "Tests/C64DisplayKitTests/Resources/PaletteMappings");
const fixtures = await Promise.all(paletteFixtures.map(async record => ({
  name: record.name, record, bytes: Array.from(await readFile(resolve(fixtureRoot, record.source)))
})));
const report = {status: "running", packageFiles: archive.files.map(f => f.path), runs: []};
try {
  for (const [variant, runtime] of [["checkout", resolve(root, "JavaScript")], ["installed", packed]]) {
    const server = createServer(async (req, res) => {
      try {
        const path = new URL(req.url, "http://localhost").pathname;
        if (path === "/") { res.setHeader("Content-Type", "text/html"); res.end("<!doctype html><title>Known palette verification</title>"); return; }
        if (!(path.startsWith("/src/internal/") || path === "/test/api.js" || path === "/src/component.js") || path.includes("..")) { res.writeHead(404); res.end(); return; }
        res.setHeader("Content-Type", "text/javascript");
        const file = path === "/src/component.js" ? resolve(runtime, variant === "checkout" ? "src/component.js" : "dist/c64-display.js") : resolve(root, "JavaScript", "." + path);
        res.end(await readFile(file));
      } catch (error) { res.writeHead(500); res.end(String(error)); }
    });
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    const origin = "http://127.0.0.1:" + server.address().port;
    try {
      for (const [engine, launcher] of [["chromium", chromium], ["webkit", webkit]]) {
        const browser = await launcher.launch(engine === "chromium" ? {headless: true, channel: "chromium"} : {headless: true});
        try {
          const page = await browser.newPage();
          const errors = [];
          page.on("pageerror", error => errors.push(String(error)));
          await page.route("**/*", route => route.request().url().startsWith(origin + "/") || route.request().url().startsWith("blob:") ? route.continue() : route.abort());
          await page.goto(origin + "/");
          const checks = await page.evaluate(async fixtures => {
            const api = await import("/test/api.js");
            await import("/src/component.js");
            const checks = [];
            const require = (condition, label) => { if (!condition) throw Error(label); checks.push(label); };
            const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
            const key = c => [c.r, c.g, c.b].join(",");
            for (const {name, bytes, record} of fixtures) {
              const prepared = await api.preparePNG(Uint8Array.from(bytes));
              const expected = new Map(record.mappings.map(row => [key(row.sourceColor), row.expectedTargetIndex]));
              require(prepared.proposedMappings.length === expected.size && prepared.proposedMappings.every(m => expected.get(key(m.sourceColor)) === m.targetIndex), name + " exact assignments");
              require(prepared.sourcePaletteRecognition.isRecognized, name + " recognized palette");
              if (record.paletteID) require(prepared.sourcePaletteRecognition.kind === "known" &&
                equal(prepared.sourcePaletteRecognition.paletteIDs, [record.paletteID]), name + " verified palette ID");
              const accepted = prepared.accept(), source = prepared.sourceImage.rgba;
              require(accepted.preparedImport === prepared && accepted.usesProposedMapping, name + " retained source and original mapping");
              const edited = prepared.makeMappingState();
              const first = prepared.sourceColors[0];
              const originalTarget = prepared.proposedMappings.find(m => key(m.sourceColor) === key(first)).targetIndex;
              edited.assign(first, (originalTarget + 1) % 16);
              const reviewed = prepared.accept(edited);
              require(!reviewed.usesProposedMapping && reviewed.sourcePaletteRecognition === prepared.sourcePaletteRecognition, name + " edited mapping retains source recognition");
              const indices = new Uint8Array(source.length / 4);
              for (let i = 0; i < indices.length; i++) indices[i] = expected.get([source[i * 4], source[i * 4 + 1], source[i * 4 + 2]].join(","));
              require(equal(accepted.indexedImage.indices, indices), name + " every accepted pixel");
              const exported = await api.encodeIndexedPNG(accepted), decoded = await api.decodePNG(exported);
              require(equal(decoded.image.rgba, accepted.canonicalPreview().rgba), name + " indexed PNG round trip");
              const reference = api.createColodoreRenderer();
              let frame;
              try { reference.render({width: prepared.sourceImage.width, height: prepared.sourceImage.height, indices}); frame = reference.readback(); }
              finally { reference.dispose(); }
              const canvas = await api.renderColodore(Uint8Array.from(bytes));
              require(equal(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data, frame.rgba), name + " convenience exact rendered frame");
              canvas.width = 0; canvas.height = 0;
              const element = document.createElement("c64-display");
              element.renderer = "colodore";
              element.image = Uint8Array.from(bytes);
              document.body.append(element);
              try { await element.ready; require(equal(element.readback().rgba, frame.rgba), name + " component exact rendered frame"); }
              finally { element.remove(); }
            }
            return checks;
          }, fixtures);
          assert.deepEqual(errors, []);
          report.runs.push({variant, engine, version: browser.version(), checks});
          console.log(variant + " " + engine + ": " + checks.length + " checks passed");
        } finally { await browser.close(); }
      }
    } finally { await new Promise(r => server.close(r)); }
  }
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.error = String(error.stack ?? error);
  process.exitCode = 1;
} finally { await writeFile(resolve(output, "report.json"), JSON.stringify(report, null, 2) + "\n"); }
