import assert from "node:assert/strict";
import {chromium, webkit} from "playwright";
import {createServer} from "node:http";
import {readFile, writeFile, mkdir, copyFile} from "node:fs/promises";
import {resolve, extname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const output = resolve(process.argv[2] ?? "/tmp/crtdisplaykit-example");
const stillImages = ["129117.png", "129117.png"];
const phaseImages = ["vice-screen-2026080314334376.png", "vice-screen-2026080314331378.png"];
const paletteImages = [
  {name: "myth.png", title: "Myth: History in the Making", width: 320, height: 200, palette: null},
  {name: "mayhem-in-monsterland.png", title: "Mayhem in Monsterland", width: 320, height: 200, palette: "iron-lord"},
  {name: "iron-lord.png", title: "Iron Lord", width: 320, height: 200, palette: "iron-lord"},
  {name: "hawkeye.png", title: "Hawkeye", width: 320, height: 200, palette: "hawkeye"},
  {name: "deadlock.png", title: "Deadlock", width: 320, height: 200, palette: null}
];
// Pictures in their own colors, which CRT-Geom Deluxe draws, by element.
const screenshots = [
  {id: "metal-slug-title", name: "metal-slug-title.png", pixelAspect: "neo-geo", output: "2x"},
  {id: "metal-slug-tank", name: "metal-slug-tank.png", pixelAspect: "neo-geo", output: "2x"},
  {id: "metal-slug-boat", name: "metal-slug-boat.png", pixelAspect: "neo-geo", output: "2x"},
  {id: "zelda-title", name: "zelda-title.png", pixelAspect: "snes", output: "3x"},
  {id: "zelda-dungeon", name: "zelda-dungeon.png", pixelAspect: "snes", output: "3x"},
  {id: "deluxe", name: "zelda-bridge.png", pixelAspect: "snes", output: "3x"}
];
const images = [...stillImages, ...phaseImages, ...paletteImages.map(image => image.name), ...screenshots.map(image => image.name)];
const swatches = paletteImages.flatMap(image => ["input", "normalized"].map(kind => `palettes/${image.name.slice(0, -4)}-${kind}.png`));
const assets = [...images, ...swatches, "monitor-controls.svg"];
await mkdir(output, {recursive: true});
function command(name, args, cwd) {
  const result = spawnSync(name, args, {cwd, encoding: "utf8"});
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}
const archive = JSON.parse(command("npm", ["pack", "--json", "--pack-destination", output], resolve(root, "JavaScript")))[0];
assert.ok(archive.files.every(file => file.path === "dist/crt-display.js" || ["LICENSE", "README.md", "package.json"].includes(file.path)));
const consumer = resolve(output, "consumer-" + archive.shasum.slice(0, 12));
await mkdir(resolve(consumer, "Examples/palettes"), {recursive: true});
await writeFile(resolve(consumer, "package.json"), JSON.stringify({private: true, type: "module"}));
command("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", resolve(output, archive.filename)], consumer);
for (const file of ["index.html", ...assets]) {
  await copyFile(resolve(root, "Examples", file), resolve(consumer, "Examples", file));
}
command(process.execPath, ["--input-type=module", "-e", `
  import assert from 'node:assert/strict';
  import * as component from '@crtdisplaykit/canvas';
  assert.equal(typeof document, 'undefined');
  assert.deepEqual(Object.keys(component), ['CRTDisplayElement', 'registerCRTDisplay']);
  assert.equal(component.CRTDisplayElement, null);
  for (const entry of ['component', 'contract', 'import', 'png', 'pixels', 'controller', 'src/component.js']) {
    await assert.rejects(import('@crtdisplaykit/canvas/' + entry), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
`], consumer);

function serve(library, examples) {
  return createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (request.method !== "GET" || path.includes("..")) throw Error("invalid path");
      let file;
      if (path === "/JavaScript/dist/crt-display.js") file = resolve(library, "dist/crt-display.js");
      else if (path.startsWith("/JavaScript/src/internal/") || path === "/JavaScript/test/api.js") file = resolve(root, path.slice(1));
      else if (path === "/Examples/" || path === "/Examples/index.html") file = resolve(examples, "index.html");
      else if (assets.some(name => path === "/Examples/" + name)) file = resolve(examples, path.slice("/Examples/".length));
      else throw Error("unavailable");
      const type = {".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml"}[extname(file)];
      response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"});
      response.end(await readFile(file));
    } catch { response.writeHead(404); response.end("Not found"); }
  });
}
const servers = [
  serve(resolve(root, "JavaScript"), resolve(root, "Examples")),
  serve(resolve(consumer, "node_modules/@crtdisplaykit/canvas"), resolve(consumer, "Examples"))
];
const report = {status: "running", runs: []};
try {
  for (const server of servers) await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  for (const [engine, launcher] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await launcher.launch(engine === "chromium" ? {headless: true, channel: "chromium"} : {headless: true});
    try {
      for (const density of [1, 2]) {
        const variants = [];
        for (const [index, server] of servers.entries()) {
          const variant = index === 0 ? "checkout" : "installed";
          const origin = "http://127.0.0.1:" + server.address().port;
          const context = await browser.newContext({viewport: {width: 1280, height: 900}, deviceScaleFactor: density});
          try {
            const page = await context.newPage(), errors = [], runtimeRequests = [];
            page.on("request", request => {
              const path = new URL(request.url()).pathname;
              if (path.startsWith("/JavaScript/")) runtimeRequests.push(path);
            });
            page.on("pageerror", error => errors.push(String(error)));
            page.on("response", response => { if (response.status() >= 400) errors.push(response.status() + " " + response.url()); });
            await page.route("**/*", route => route.request().url().startsWith(origin + "/") || route.request().url().startsWith("blob:") ? route.continue() : route.abort());
            await page.goto(origin + "/Examples/");
            await page.waitForFunction(() => [...document.querySelectorAll("crt-display")].every(element => element.state.status === "ready"));
            assert.deepEqual(runtimeRequests, ["/JavaScript/dist/crt-display.js"], "Examples must load only the self-contained bundle before test oracles");
            const inputs = await page.evaluate(() => [...document.querySelectorAll("body > section:not(#palette-comparison)")].map(example => {
              const [input, output] = example.querySelectorAll(":scope > section");
              const layout = output.querySelector(".example-layout");
              if (input?.querySelector("h3")?.textContent !== "Input RGB" || output?.querySelector("h3")?.textContent !== "Output") throw Error("Expected Input RGB then Output sections");
              if (!layout.querySelector(":scope > .example-code pre code") || input.querySelector("pre") || !output.querySelector("crt-display")) throw Error("Code must use its own column beside the images");
              return [...input.querySelectorAll("img")].map(image => {
                if (!image.complete || image.naturalWidth !== Number(image.getAttribute("width")) || image.naturalHeight !== Number(image.getAttribute("height"))) throw Error("Input PNG failed to load");
                return image.getAttribute("src");
              });
            }));
            assert.deepEqual(inputs, [
              ["129117.png"], phaseImages, ["129117.png"],
              screenshots.slice(0, 3).map(image => image.name), screenshots.slice(3, 5).map(image => image.name), ["zelda-bridge.png"]
            ]);
            // Compares an element CRT-Geom Deluxe or VICE draws a picture in its own colors with the CPU renderer:
            // readback exactly, and the canvas's device pixels exactly or, drawn with WebGL, within the tolerance.
            await page.evaluate(() => {
              window.expectOwnColors = async (element, name) => {
                const api = await import("/JavaScript/test/api.js");
                const sha256 = async bytes => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(value => value.toString(16).padStart(2, "0")).join("");
                const picture = (await api.decodePNG(await (await fetch(name)).blob())).image;
                const settings = api.controllerSettings(element.settings), display = element.state.display;
                const pixelAspect = api.pixelAspectValue(element.pixelAspect);
                const deviceScale = devicePixelRatio > 1 ? Math.round(devicePixelRatio) : 1;
                if (display.pictureKind !== "rgb") throw Error(name + " must be a picture in its own colors");
                let expected, device;
                if (display.activeRenderer === "crt-geom-deluxe") {
                  const values = api.crtGeomDeluxeSettings(settings);
                  const {width, height} = api.outputGeometry(element.output, picture, element.aspectCorrection, pixelAspect);
                  expected = api.renderCRTGeomDeluxe(picture, values, width, height);
                  device = deviceScale === 1 ? expected : api.renderCRTGeomDeluxe(picture, values, width * deviceScale, height * deviceScale);
                  device.within = difference => display.accelerated ? api.withinCRTGeomDeluxeTolerance(difference, values) : difference.maximum === 0;
                } else {
                  const options = {settings: api.viceSettings(settings), chipRevision: settings.chipRevision, output: element.output, aspectCorrection: element.aspectCorrection, pixelAspect};
                  expected = api.renderVICE(picture, options);
                  device = api.renderVICE(picture, {...options, deviceScale});
                  device.within = difference => difference.maximum === 0;
                }
                const actual = element.readback();
                if (actual.width !== expected.width || actual.height !== expected.height || actual.rgba.some((value, i) => value !== expected.rgba[i])) throw Error(name + " readback differs from the CPU renderer");
                const canvas = element.canvas;
                if (canvas.width !== device.width || canvas.height !== device.height) throw Error(name + " canvas dimensions");
                const difference = api.crtGeomDeluxeDifference(device.rgba, canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data);
                if (!device.within(difference)) throw Error(name + " canvas differs from the CPU renderer: " + JSON.stringify(difference));
                return {name, renderer: display.activeRenderer, width: actual.width, height: actual.height, sha256: await sha256(actual.rgba)};
              };
            });
            const ownColors = await page.evaluate(async screenshots => {
              const frames = [];
              for (const {id, name, pixelAspect, output} of screenshots) {
                const element = document.querySelector("#" + id);
                await element.ready;
                if (element.pixelAspect !== pixelAspect || element.output !== output || element.state.display.activeRenderer !== "crt-geom-deluxe") throw Error(id + " must draw with CRT-Geom Deluxe at its output and pixel aspect");
                frames.push(await window.expectOwnColors(element, name));
              }
              return frames;
            }, screenshots);
            assert.deepEqual(ownColors.map(frame => [frame.width, frame.height]), [[655, 448], [655, 448], [655, 448], [878, 672], [878, 672], [878, 672]],
              "Neo Geo screenshots have 45/44 pixels at 2x and SNES screenshots 8/7 pixels at 3x");
            const paletteComparison = await page.evaluate(async images => {
              const api = await import("/JavaScript/test/api.js");
              const section = document.querySelector("body > section:last-of-type");
              if (section.id !== "palette-comparison") throw Error("Palette comparison must be the last example");
              const rows = [...section.querySelectorAll("tbody tr")];
              if (rows.length !== images.length) throw Error("Expected one row per palette image");
              const frames = [];
              for (const [index, image] of images.entries()) {
                const row = rows[index], input = row.children[1].querySelector("img"), normalized = row.children[2].querySelector("crt-display");
                if (row.querySelector("th").textContent !== image.title || input.getAttribute("src") !== image.name || normalized.getAttribute("src") !== image.name) throw Error("Palette row source/title mismatch");
                if (!input.complete || input.naturalWidth !== image.width || input.naturalHeight !== image.height) throw Error("Palette input failed to load");
                const bounds = input.getBoundingClientRect();
                if (bounds.width !== image.width * 2 || bounds.height !== image.height * 2) throw Error("Palette input must display at 2x");
                const prepared = await api.preparePNG(await (await fetch(image.name)).blob());
                if (prepared.sourcePaletteRecognition.kind !== (image.palette ? "known" : "inferred") || (image.palette && !prepared.sourcePaletteRecognition.paletteIDs.includes(image.palette))) throw Error("Unexpected palette recognition for " + image.name);
                await normalized.ready;
                if (normalized.mode !== "display" || normalized.output !== "2x" || normalized.state.display.animating || JSON.stringify(normalized.settings) !== JSON.stringify(api.DEFAULT_COMPONENT_SETTINGS)) throw Error("Normalized column must use default CRT rendering at 2x");
                const reference = ({
                  render(image, options) {
                    this.frame = api.renderVICE(image, {
                      settings: api.DEFAULT_VICE_SETTINGS,
                      chipRevision: "vicii-normal",
                      aspectCorrection: true,
                      ...options
                    });
                  },
                  readback() { return this.frame; },
                  dispose() {}
                });
                try {
                  reference.render(prepared.accept().indexedImage, {output: "2x"});
                  const expected = reference.readback(), normalizedFrame = normalized.readback();
                  const normalizedBounds = normalized.canvas.getBoundingClientRect();
                  if (normalizedFrame.width !== expected.width || normalizedFrame.height !== expected.height || normalizedBounds.width !== expected.width || normalizedBounds.height !== expected.height) throw Error("Normalized column must retain corrected 2x dimensions");
                  if (normalizedFrame.rgba.length !== expected.rgba.length || normalizedFrame.rgba.some((value, i) => value !== expected.rgba[i])) throw Error("Normalized column differs from default CRT rendering");
                  const normalizedHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", normalizedFrame.rgba))].map(value => value.toString(16).padStart(2, "0")).join("");
                  frames.push({name: image.name, palette: image.palette, width: normalizedFrame.width, height: normalizedFrame.height, sha256: normalizedHash});
                } finally { reference.dispose(); }
              }
              return frames;
            }, paletteImages);
            const frames = await page.evaluate(async names => {
              const api = await import("/JavaScript/test/api.js");
              const element = document.querySelector("#single-image");
              await element.ready;
              const canvases = [element.canvas, document.querySelector("#adjustable").canvas, document.querySelector("#single-image-3x").canvas];
              const outputs = ["2x", "3x", "3x"];
              const frames = [];
              for (const [index, name] of names.entries()) {
                const prepared = await api.preparePNG(await (await fetch(name)).blob());
                const reference = ({
                  render(image, options) {
                    this.frame = api.renderVICE(image, {
                      settings: api.DEFAULT_VICE_SETTINGS,
                      chipRevision: "vicii-normal",
                      aspectCorrection: true,
                      ...options
                    });
                  },
                  readback() { return this.frame; },
                  dispose() {}
                });
                try {
                  const deviceScale = devicePixelRatio > 1 ? Math.round(devicePixelRatio) : 1;
                  reference.render(prepared.accept().indexedImage, {output: outputs[index], deviceScale});
                  const expected = reference.readback(), canvas = canvases[index];
                  if (canvas.width !== expected.width || canvas.height !== expected.height) throw Error(name + " dimensions");
                  const actual = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
                  if (actual.length !== expected.rgba.length || actual.some((value, i) => value !== expected.rgba[i])) throw Error(name + " pixels differ from direct rendering");
                  const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", actual))].map(value => value.toString(16).padStart(2, "0")).join("");
                  frames.push({name, width: canvas.width, height: canvas.height, sha256});
                } finally { reference.dispose(); }
              }
              return frames;
            }, [...stillImages, stillImages[0]]);
            assert.equal(frames.length, 3);
            const controls = [];
            for (const [label, key, value, arrow] of [
              ["Brightness", "viceBrightness", 101, "ArrowRight"],
              ["Contrast", "viceContrast", 124, "ArrowLeft"],
              ["Color", "viceSaturation", 126, "ArrowRight"]
            ]) {
              const slider = page.getByLabel(label, {exact: true});
              await slider.focus();
              await slider.press(arrow);
              assert.equal(await slider.inputValue(), String(value));
              controls.push(await page.evaluate(async ({key, value}) => {
                const api = await import("/JavaScript/test/api.js");
                const element = document.querySelector("#adjustable");
                if (element[key] !== value) throw Error(key + " slider did not update component");
                const prepared = await api.preparePNG(await (await fetch("129117.png")).blob());
                const reference = ({
                  render(image, options) {
                    this.frame = api.renderVICE(image, {
                      settings: api.DEFAULT_VICE_SETTINGS,
                      chipRevision: "vicii-normal",
                      aspectCorrection: true,
                      ...options
                    });
                  },
                  readback() { return this.frame; },
                  dispose() {}
                });
                try {
                  const deviceScale = devicePixelRatio > 1 ? Math.round(devicePixelRatio) : 1;
                  const settings = api.controllerSettings(element.settings);
                  reference.render(prepared.accept().indexedImage, {settings, chipRevision: settings.chipRevision, output: "3x", deviceScale});
                  const expected = reference.readback();
                  const actual = element.canvas.getContext("2d").getImageData(0, 0, expected.width, expected.height).data;
                  if (actual.some((value, i) => value !== expected.rgba[i])) throw Error(key + " adjusted output differs from direct rendering");
                  const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", actual))].map(value => value.toString(16).padStart(2, "0")).join("");
                  return {key, value, sha256};
                } finally { reference.dispose(); }
              }, {key, value}));
            }
            assert.equal(new Set([frames[1].sha256, ...controls.map(frame => frame.sha256)]).size, 4, "Each slider must visibly change output");
            await page.locator("#controls-demo").getByRole("button", {name: "Reset", exact: true}).click();
            const reset = await page.evaluate(async () => {
              const api = await import("/JavaScript/test/api.js");
              const image = document.querySelector("#adjustable"), canvas = image.canvas;
              if (JSON.stringify(image.settings) !== JSON.stringify(api.DEFAULT_COMPONENT_SETTINGS)) throw Error("Reset did not restore picture defaults");
              if (image.output !== "3x" || image.mode !== "display") throw Error("Reset changed example presentation");
              const rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
              return [...new Uint8Array(await crypto.subtle.digest("SHA-256", rgba))].map(value => value.toString(16).padStart(2, "0")).join("");
            });
            assert.equal(reset, frames[1].sha256, "Reset must restore the original default rendering");
            assert.deepEqual(await page.locator("#display-controls input").evaluateAll(inputs => inputs.map(input => ({name: input.name, value: input.value}))), [
              {name: "viceSaturation", value: "125"}, {name: "viceContrast", value: "125"}, {name: "viceBrightness", value: "100"}
            ]);
            assert.deepEqual(await page.locator("#display-controls use").evaluateAll(icons => icons.map(icon => icon.getAttribute("href"))), [
              "monitor-controls.svg#color", "monitor-controls.svg#contrast", "monitor-controls.svg#brightness"
            ]);
            const aligned = () => page.locator("#display-controls input, #deluxe-controls input[type=range]").evaluateAll(inputs => {
              const boxes = inputs.map(input => input.getBoundingClientRect());
              return boxes.every(box => box.x === boxes[0].x && box.width === boxes[0].width) && boxes.slice(0, 3).every((box, i) => i === 0 || boxes[i - 1].y < box.y) && boxes.slice(3).every((box, i) => i === 0 || boxes[i + 2].y < box.y);
            });
            assert.ok(await aligned(), "Slider tracks must align vertically");
            if (index === 0 && density === 1) await page.locator("#controls-demo").screenshot({path: resolve(output, engine + "-controls.png")});
            // CRT-Geom Deluxe's controls: each one changes the frame, VICE draws the same picture, and Reset restores it.
            const deluxeControls = [];
            const deluxeFrame = () => page.evaluate(() => window.expectOwnColors(document.querySelector("#deluxe"), "zelda-bridge.png"));
            for (const [name, key, value, arrow] of [
              ["crtGeomDeluxeMaskStrength", "crtGeomDeluxeMaskStrength", 0.45, "ArrowRight"],
              ["crtGeomDeluxeSpotSize", "crtGeomDeluxeSpotSize", 0.31, "ArrowRight"],
              ["crtGeomDeluxeHalation", "crtGeomDeluxeHalation", 0.09, "ArrowLeft"]
            ]) {
              const slider = page.locator(`#deluxe-controls input[name="${name}"]`);
              await slider.focus();
              await slider.press(arrow);
              assert.equal(Number(await slider.inputValue()), value);
              assert.equal(await page.locator("#deluxe").evaluate((element, key) => element[key], key), value, name + " slider did not update the component");
              deluxeControls.push({key, value, ...await deluxeFrame()});
            }
            await page.locator('#deluxe-controls input[name="crtGeomDeluxeCurvature"]').click();
            assert.equal(await page.locator("#deluxe").evaluate(element => element.crtGeomDeluxeCurvature), false, "Curvature checkbox did not update the component");
            deluxeControls.push({key: "crtGeomDeluxeCurvature", value: false, ...await deluxeFrame()});
            await page.locator('#deluxe-controls select[name="renderer"]').selectOption("vice");
            assert.equal(await page.locator("#deluxe").evaluate(element => element.renderer + " " + element.state.display.activeRenderer), "vice vice", "Renderer menu did not choose VICE");
            deluxeControls.push({key: "renderer", value: "vice", ...await deluxeFrame()});
            assert.equal(new Set([ownColors[5].sha256, ...deluxeControls.map(frame => frame.sha256)]).size, 6, "Each CRT-Geom Deluxe control must visibly change output");
            await page.locator("#deluxe-demo").getByRole("button", {name: "Reset", exact: true}).click();
            const deluxeReset = await page.evaluate(async () => {
              const api = await import("/JavaScript/test/api.js");
              const element = document.querySelector("#deluxe");
              if (JSON.stringify(element.settings) !== JSON.stringify(api.DEFAULT_COMPONENT_SETTINGS) || element.state.display.activeRenderer !== "crt-geom-deluxe") throw Error("Reset did not restore CRT-Geom Deluxe's defaults");
              return window.expectOwnColors(element, "zelda-bridge.png");
            });
            assert.equal(deluxeReset.sha256, ownColors[5].sha256, "Reset must restore the original CRT-Geom Deluxe rendering");
            assert.deepEqual(await page.locator("#deluxe-controls input, #deluxe-controls select").evaluateAll(inputs => inputs.map(input => input.type === "checkbox" ? input.checked : input.value)),
              [true, "0.4", "0.3", "0.1", "crt-geom-deluxe"]);
            assert.match(await page.locator("#deluxe-code").textContent(), /^<form id="deluxe-controls">[\s\S]*<crt-display id="deluxe" src="zelda-bridge.png" pixel-aspect="snes"><\/crt-display>\n<script type="module">\nimport "\.\/crt-display\.js";/);
            if (index === 0 && density === 1) await page.locator("#deluxe-demo").screenshot({path: resolve(output, engine + "-deluxe-controls.png")});
            const laced = await page.evaluate(async names => {
              const api = await import("/JavaScript/test/api.js");
              const element = document.querySelector("#laced");
              const [phaseA, phaseB] = await Promise.all(names.map(async name => api.preparePNG(await (await fetch(name)).blob())));
              const role = api.evenColumnPhaseIndex(phaseA.sourceImage, phaseB.sourceImage);
              if (role === null) throw Error("Laced alignment is inconclusive");
              const accepted = api.prepareRelatedPhases({phaseA, phaseB, evenColumnPhase: role === 0 ? "phaseA" : "phaseB"}).accept();
              const expected = {};
              for (const phase of ["phaseA", "phaseB"]) {
                const renderer = ({
                  render(image, options) {
                    this.frame = api.renderVICE(image, {
                      settings: api.DEFAULT_VICE_SETTINGS,
                      chipRevision: "vicii-normal",
                      aspectCorrection: true,
                      ...options
                    });
                  },
                  readback() { return this.frame; },
                  dispose() {}
                });
                try {
                  renderer.render(accepted[phase].indexedImage, {output: "2x", deviceScale: devicePixelRatio > 1 ? Math.round(devicePixelRatio) : 1});
                  expected[phase] = renderer.readback();
                } finally { renderer.dispose(); }
              }
              const controller = element.state.display;
              if (controller.sourceKind !== "related" || !controller.animating || controller.phaseDurationMilliseconds !== 20) throw Error("Laced playback is inactive");
              const observed = await new Promise((resolve, reject) => {
                const observed = {};
                const finish = error => {
                  clearTimeout(timeout);
                  element.removeEventListener("render", onRender);
                  error ? reject(error) : resolve(observed);
                };
                const onRender = event => {
                  if (event.detail.reason !== "phase") return;
                  try {
                    const phase = event.detail.state.phase, reference = expected[phase];
                    const canvas = element.canvas;
                    if (canvas.width !== reference.width || canvas.height !== reference.height) throw Error(phase + " dimensions differ");
                    const actual = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
                    if (actual.some((value, i) => value !== reference.rgba[i])) throw Error(phase + " pixels differ from direct rendering");
                    observed[phase] = new Uint8Array(actual);
                    if (observed.phaseA && observed.phaseB) finish();
                  } catch (error) { finish(error); }
                };
                const timeout = setTimeout(() => finish(Error("Both laced phases did not play")), 5000);
                element.addEventListener("render", onRender);
              });
              const phases = [];
              for (const phase of ["phaseA", "phaseB"]) {
                const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", observed[phase]))].map(value => value.toString(16).padStart(2, "0")).join("");
                phases.push({phase, width: expected[phase].width, height: expected[phase].height, sha256});
              }
              if (phases[0].sha256 === phases[1].sha256) throw Error("Laced phases are identical");
              const intent = api.renderPixels(accepted.intent.indexedImage, {
                palette: api.createVICEPalette(api.viceResourceSettings(api.DEFAULT_VICE_SETTINGS, "vicii-normal")),
                ...api.viceOutputDimensions("2x", accepted.intent.indexedImage, false),
                transparentPixels: accepted.intent.transparentPixelMask});
              const intentHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", intent.rgba))].map(value => value.toString(16).padStart(2, "0")).join("");
              return {evenColumnPhase: accepted.evenColumnPhase, phases, intent: {width: intent.width, height: intent.height, sha256: intentHash}};
            }, phaseImages);
            const intent = await page.evaluate(async () => {
              const element = document.querySelector("#intent"), canvas = element.canvas;
              const rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
              const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", rgba))].map(value => value.toString(16).padStart(2, "0")).join("");
              if (element.mode !== "pixels" || element.aspectCorrection !== false || element.state.display.animating) throw Error("Intent view must be static square pixels");
              return {width: canvas.width, height: canvas.height, sha256};
            });
            assert.deepEqual(intent, laced.intent, "Reconstructed component must show exact intent with the default VICE palette");
            assert.ok(await page.evaluate(() => {
              const canvas = document.querySelector("#intent").canvas, bounds = canvas.getBoundingClientRect();
              return bounds.width === canvas.width && bounds.height === canvas.height && getComputedStyle(canvas).imageRendering === "pixelated";
            }), "Intent must display at 2x with crisp square pixels");
            assert.ok(await page.evaluate(() => document.querySelector("#laced").state.display.animating), "Laced playback must continue alongside intent");
            assert.equal(await page.locator("section pre code").count(), 8);
            assert.deepEqual(await page.locator("body > section:not(#palette-comparison) > h2").allTextContents(), [
              "1. C64 art", "2. Laced C64 art", "3. VICE picture controls", "4. Arcade screenshots", "5. Console screenshots", "6. CRT-Geom Deluxe controls"
            ]);
            assert.ok(await page.locator("#laced").getAttribute("src-a"));
            assert.ok(await page.locator("#laced").getAttribute("src-b"));
            assert.ok(await page.locator(".example-layout").evaluateAll(layouts => layouts.length === 8 && layouts.every(layout => {
              const images = layout.querySelector("crt-display").canvas.getBoundingClientRect();
              const code = layout.querySelector("pre").getBoundingClientRect();
              return code.left > images.right && Math.abs(code.top - images.top) < 1;
            })), "Each code example must align with the top of its output image on desktop");
            assert.equal(await page.locator("#single-image-3x").evaluate(element => element.canvas.getBoundingClientRect().width), 900, "Desktop layout must retain the full 3x image width");
            if (index === 0 && density === 1) await page.screenshot({path: resolve(output, engine + "-desktop.png"), fullPage: true});
            await page.setViewportSize({width: 390, height: 844});
            assert.ok(await page.locator(".example-layout").evaluateAll(layouts => layouts.every(layout => {
              const images = layout.querySelector(":scope > .example-images").getBoundingClientRect();
              const code = layout.querySelector(":scope > .example-code").getBoundingClientRect();
              return code.top >= images.bottom && Math.abs(code.left - images.left) < 1;
            })), "Code examples must stack below the images on mobile");
            assert.ok(await aligned(), "Slider tracks must stay aligned on mobile");
            assert.ok(await page.locator("#palette-comparison").evaluate(section => {
              const scroller = section.querySelector(".table-scroll");
              const images = [...section.querySelectorAll("img")];
              return scroller.scrollWidth > scroller.clientWidth && images.every(image => image.getBoundingClientRect().width === image.naturalWidth * 2) && [...section.querySelectorAll("crt-display")].every(display => display.canvas.getBoundingClientRect().width === display.readback().width);
            }), "Palette table must scroll on mobile while retaining 2x input, CRT rendering, and swatches");
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "Mobile page overflows horizontally");
            assert.ok(await page.evaluate(() => {
              const canvas = document.querySelector("#intent").canvas, bounds = canvas.getBoundingClientRect();
              return document.documentElement.scrollWidth <= innerWidth && bounds.width <= innerWidth && Math.abs(bounds.width / bounds.height - canvas.width / canvas.height) < 0.01;
            }), "2x intent must fit mobile screens without distorting pixels");
            if (index === 0 && density === 1) await page.screenshot({path: resolve(output, engine + "-mobile.png"), fullPage: true});
            assert.deepEqual(errors, []);
            variants.push({paletteComparison, frames, controls, laced, ownColors, deluxeControls});
            report.runs.push({engine, version: browser.version(), density, variant, paletteComparison, frames, controls, laced, ownColors, deluxeControls});
            console.log(`${engine} DPR ${density} ${variant}: ${paletteImages.length} palette rows and ${screenshots.length} screenshots as the CPU draws them; sliders/reset and desktop/mobile layout passed`);
          } finally { await context.close(); }
        }
        assert.deepEqual(variants[0], variants[1], "Installed example differs from checkout");
      }
    } finally { await browser.close(); }
  }
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.error = String(error.stack ?? error);
  process.exitCode = 1;
} finally {
  for (const server of servers) if (server.listening) await new Promise(resolve => server.close(resolve));
  await writeFile(resolve(output, "report.json"), JSON.stringify(report, null, 2) + "\n");
}
