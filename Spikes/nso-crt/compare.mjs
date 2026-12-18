// Renders pictures in their own colors with VICE, CRT-Geom Deluxe, and the NSO-inspired spike at their default
// settings, in the window the display controller draws them in, at one and two device pixels per point, and writes a page that
// flips between them.
//
//   node compare.mjs --out DIR [--output 2x|3x] [--pixel-aspect NAME|NUMBER] picture.png ...
//
// --pixel-aspect applies to the pictures after it. Without it, 256-pixel-wide pictures take the SNES aspect,
// 304x224 and 320x224 the Neo Geo's, and others square pixels.
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { readPNGPixels } from "../../JavaScript/test/png-pixels.js";
import { outputGeometry, pixelAspectValue } from "../../JavaScript/src/internal/geometry.js";
import { normalizeDisplaySettings, viceSettings, crtGeomDeluxeSettings } from "../../JavaScript/src/internal/settings.js";
import { renderVICE } from "../../JavaScript/src/internal/vice/renderer.js";
import { renderCRTGeomDeluxe } from "../../JavaScript/src/internal/crt-geom-deluxe/renderer.js";
import { renderRGBPixels } from "../../JavaScript/src/internal/pixels.js";
import { render as renderNSO } from "./renderer.js";

const ENGINES = [
  { id: "source", name: "Source" },
  { id: "vice", name: "VICE" },
  { id: "deluxe", name: "CRT-Geom Deluxe" },
  { id: "nso", name: "NSO-inspired" },
];
const DEVICE_SCALES = [1, 2];

function usage(message) {
  if (message) console.error(message);
  console.error("usage: node compare.mjs --out DIR [--output 2x|3x] [--pixel-aspect NAME|NUMBER] picture.png ...");
  process.exit(2);
}

function parseArguments(argv) {
  let out = null;
  let output = "3x";
  let aspect = "auto";
  const pictures = [];
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === "--out") out = argv[++i];
    else if (argument === "--output") output = argv[++i];
    else if (argument === "--pixel-aspect") aspect = argv[++i];
    else if (argument.startsWith("--")) usage(`unknown option ${argument}`);
    else pictures.push({ path: resolve(argument), aspect });
  }
  if (!out || pictures.length === 0) usage();
  if (output !== "2x" && output !== "3x") usage("--output must be 2x or 3x");
  return { out: resolve(out), output, pictures };
}

function guessAspect(width, height) {
  if (width === 256) return "snes";
  if ((width === 304 || width === 320) && height === 224) return "neo-geo";
  return "square";
}

function aspectOf(name, width, height) {
  const preset = name === "auto" ? guessAspect(width, height) : name;
  const number = Number(preset);
  return { label: preset, value: pixelAspectValue(Number.isNaN(number) ? preset : number) };
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

// An opaque RGB PNG of RGBA bytes.
function encodePNG({ width, height, rgba }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0, o = 0; y < height; y++) {
    raw[o++] = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      raw[o++] = rgba[i];
      raw[o++] = rgba[i + 1];
      raw[o++] = rgba[i + 2];
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function renderEngine(id, picture, window, deviceScale, aspect, output) {
  const width = window.width * deviceScale;
  const height = window.height * deviceScale;
  const settings = normalizeDisplaySettings();
  switch (id) {
    case "source":
      return renderRGBPixels(picture, { width, height });
    case "vice":
      return renderVICE(picture, {
        settings: viceSettings(settings),
        chipRevision: settings.chipRevision,
        output,
        aspectCorrection: true,
        deviceScale,
        pixelAspect: aspect,
      });
    case "deluxe":
      return renderCRTGeomDeluxe(picture, crtGeomDeluxeSettings(settings), width, height);
    case "nso": {
      const geometry = { width, height, x0: 0, y0: 0, sx: width / picture.width, sy: height / picture.height };
      return { width, height, rgba: renderNSO(picture.rgba, picture.width, picture.height, geometry) };
    }
  }
  throw new Error(id);
}

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function page(entries, output) {
  const figures = entries
    .map((entry) => {
      const images = ENGINES.map((engine) => {
        const srcset = DEVICE_SCALES.map((scale) => `${entry.files[engine.id][scale]} ${scale}x`).join(", ");
        const time = engine.id === "source" ? "" : ` <span class="time">${entry.times[engine.id]} ms</span>`;
        return `<figure class="engine" data-engine="${engine.id}"><img srcset="${srcset}" width="${entry.window.width}" height="${entry.window.height}" alt="${escape(entry.name)}, ${engine.name}"><figcaption>${engine.name}${time}</figcaption></figure>`;
      }).join("\n      ");
      return `  <section>
    <h2>${escape(entry.name)}</h2>
    <p class="meta">${entry.width}x${entry.height}, pixel aspect ${escape(entry.aspect)}, ${output} window ${entry.window.width}x${entry.window.height}</p>
    <div class="stage" style="--w: ${entry.window.width}; --h: ${entry.window.height}">
      ${images}
    </div>
  </section>`;
    })
    .join("\n");
  const radios = ENGINES.map(
    (engine, index) =>
      `<label><input type="radio" name="engine" value="${engine.id}"${engine.id === "nso" ? " checked" : ""}> ${engine.name} <kbd>${index + 1}</kbd></label>`,
  ).join("\n    ");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CRT engines compared</title>
<style>
  :root { color-scheme: dark; --muted: #8a8f98; }
  body { margin: 0; background: #0b0b0c; color: #e6e6e6; font: 14px/1.4 system-ui, sans-serif; }
  header { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: center; padding: 10px 16px; background: #18181bee; border-bottom: 1px solid #2a2a2e; }
  header h1 { font-size: 15px; margin: 0 8px 0 0; }
  header .group { display: flex; gap: 12px; align-items: center; }
  header .group > span { color: var(--muted); }
  kbd { color: var(--muted); font: 11px ui-monospace, monospace; }
  main { padding: 8px 16px 40px; }
  section { margin: 20px 0 36px; }
  h2 { font-size: 14px; margin: 0; font-weight: 600; }
  .meta { margin: 2px 0 10px; color: var(--muted); }
  .stage { --zoom: 1; display: grid; justify-content: start; }
  .engine { margin: 0; }
  .engine img { display: block; width: calc(var(--w) * var(--zoom) * 1px); height: calc(var(--h) * var(--zoom) * 1px); image-rendering: pixelated; }
  .engine figcaption { margin-top: 4px; color: var(--muted); }
  .time { opacity: 0.7; }
  body.flip .engine { grid-area: 1 / 1; visibility: hidden; }
  body.flip .engine figcaption { display: none; }
  body.flip .engine.shown { visibility: visible; }
  body.side .stage { grid-auto-flow: column; gap: 12px; overflow-x: auto; }
  body.side .engine.shown figcaption { color: #e6e6e6; }
  .note { color: var(--muted); max-width: 70em; }
</style>
</head>
<body class="flip">
<header>
  <h1>CRT engines compared</h1>
  <div class="group" id="engines">
    ${radios}
  </div>
  <div class="group">
    <span>Layout</span>
    <label><input type="radio" name="layout" value="flip" checked> Flip</label>
    <label><input type="radio" name="layout" value="side"> Side by side <kbd>S</kbd></label>
  </div>
  <div class="group">
    <span>Zoom</span>
    <label><input type="radio" name="zoom" value="1" checked> 1x</label>
    <label><input type="radio" name="zoom" value="2"> 2x</label>
    <label><input type="radio" name="zoom" value="3"> 3x</label>
  </div>
</header>
<main>
  <p class="note">Each picture is drawn in its own colors at every engine's default settings, in the window the display controller draws it in at ${output}, with one image pixel per device pixel at 1x zoom (renders at one and two device pixels per point). Source is the picture scaled with nearest-neighbor sampling, as Pixels mode shows it. Times are one CPU render in Node at two device pixels per point.</p>
${figures}
</main>
<script>
  const engines = [...document.querySelectorAll('input[name="engine"]')];
  function show(id) {
    for (const figure of document.querySelectorAll(".engine")) figure.classList.toggle("shown", figure.dataset.engine === id);
    engines.find((input) => input.value === id).checked = true;
  }
  function layout(value) {
    document.body.className = value;
    document.querySelector(\`input[name="layout"][value="\${value}"]\`).checked = true;
  }
  function zoom(value) {
    for (const stage of document.querySelectorAll(".stage")) stage.style.setProperty("--zoom", value);
  }
  for (const input of engines) input.addEventListener("change", () => show(input.value));
  for (const input of document.querySelectorAll('input[name="layout"]')) input.addEventListener("change", () => layout(input.value));
  for (const input of document.querySelectorAll('input[name="zoom"]')) input.addEventListener("change", () => zoom(input.value));
  document.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const index = Number(event.key) - 1;
    if (index >= 0 && index < engines.length) show(engines[index].value);
    else if (event.key === "s" || event.key === "S") layout(document.body.className === "flip" ? "side" : "flip");
  });
  show("nso");
</script>
</body>
</html>
`;
}

const { out, output, pictures } = parseArguments(process.argv.slice(2));
mkdirSync(out, { recursive: true });
const entries = [];
for (const [index, picture] of pictures.entries()) {
  const decoded = readPNGPixels(picture.path);
  const image = { width: decoded.width, height: decoded.height, rgba: Uint8Array.from(decoded.rgba) };
  const aspect = aspectOf(picture.aspect, image.width, image.height);
  const window = outputGeometry(output, image, true, aspect.value);
  const entry = {
    name: basename(picture.path),
    width: image.width,
    height: image.height,
    aspect: aspect.label,
    window: { width: window.width, height: window.height },
    files: {},
    times: {},
  };
  for (const engine of ENGINES) {
    entry.files[engine.id] = {};
    for (const deviceScale of DEVICE_SCALES) {
      const start = performance.now();
      const frame = renderEngine(engine.id, image, window, deviceScale, aspect.value, output);
      const elapsed = performance.now() - start;
      if (frame.width !== window.width * deviceScale || frame.height !== window.height * deviceScale) {
        throw new Error(`${engine.name} drew ${frame.width}x${frame.height} for ${entry.name}`);
      }
      if (deviceScale === 2) entry.times[engine.id] = Math.round(elapsed);
      const file = `p${index + 1}-${engine.id}@${deviceScale}x.png`;
      writeFileSync(join(out, file), encodePNG(frame));
      entry.files[engine.id][deviceScale] = file;
    }
  }
  console.log(`${entry.name}: ${entry.width}x${entry.height} ${entry.aspect} → ${entry.window.width}x${entry.window.height}; VICE ${entry.times.vice} ms, CRT-Geom Deluxe ${entry.times.deluxe} ms, NSO-inspired ${entry.times.nso} ms`);
  entries.push(entry);
}
writeFileSync(join(out, "index.html"), page(entries, output));
console.log(join(out, "index.html"));
