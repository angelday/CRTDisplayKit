// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createColodoreRenderer, normalizeSettings, DEFAULT_SETTINGS,
  COLODORE_REFERENCE_SETTINGS, configurationFromSettings, settingsFromConfiguration, outputDimensions} from "@c64displaykit/canvas";
import {SAMPLES, createSample, sourceRGBA} from "./patterns.js";
import {decodePNGFile, pngDimensions} from "./png-import.js";

const byId = (id) => document.getElementById(id);
const canvas = byId("rendered"), source = byId("source");
const renderer = createColodoreRenderer({canvas});
let sampleId = SAMPLES[0].id, sampleName = SAMPLES[0].name, image = createSample(sampleId);
let importRevision = 0;
let settings = normalizeSettings(), view = "colodore", pending = false;
const numbers = ["saturation", "contrast", "brightness"];
const switches = ["scanLines", "hanoverBars", "chromaSubsampling", "delayLine"];
const error = byId("error");

function showError(problem) { error.textContent = problem.message ?? String(problem); error.hidden = false; }
function drawSource(target, input) {
  target.width = input.width; target.height = input.height;
  target.getContext("2d").putImageData(new ImageData(sourceRGBA(input), input.width, input.height), 0, 0);
}
function syncControls() {
  for (const key of numbers) {
    byId(key).value = settings[key]; byId(key + "-value").value = Number(settings[key].toFixed(3));
  }
  for (const key of switches) byId(key).checked = settings[key];
  byId("revision").value = settings.chipRevision; byId("delay").value = settings.delayType;
  byId("delay").disabled = !settings.delayLine;
  byId("scanLines").disabled = byId("output").value === "signal-rgb";
  const same = (profile) => Object.keys(profile).every((key) => profile[key] === settings[key]);
  byId("preset").value = same(DEFAULT_SETTINGS) ? "default" : same(COLODORE_REFERENCE_SETTINGS) ? "reference" : "custom";
}
function updateView() {
  canvas.hidden = view !== "colodore"; source.hidden = view !== "source";
  for (const button of document.querySelectorAll("[data-view]")) button.setAttribute("aria-pressed", String(button.dataset.view === view));
}
function render() {
  try {
    renderer.render(image, {settings, output: byId("output").value});
    byId("screen").style.width = canvas.width + "px";
    byId("screen").style.aspectRatio = canvas.width + " / " + canvas.height;
    for (const option of byId("output").options) {
      const label = option.value === "signal-rgb" ? "Signal RGB" : option.value === "presentation-2x" ? "2× display" : "3× display";
      try {
        const size = outputDimensions(option.value, image);
        if (option.value === "signal-rgb") outputDimensions("presentation-3x", image);
        option.disabled = false;
        option.textContent = `${label} · ${size.width} × ${size.height}`;
      } catch { option.disabled = true; option.textContent = `${label} · exceeds size limit`; }
    }
    byId("dimensions").textContent = `${canvas.width} × ${canvas.height}`;
    canvas.setAttribute("aria-label", `${sampleName}, Colodore output, ${canvas.width} by ${canvas.height} pixels`);
    updateView(); error.hidden = true;
  } catch (problem) { showError(problem); }
}
function scheduleRender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; render(); });
}
function chooseSample(id) {
  importRevision++; setLoading(false);
  sampleId = id; image = createSample(id); drawSource(source, image);
  const sample = SAMPLES.find((sample) => sample.id === id); sampleName = sample.name;
  byId("sample-name").title = sample.name;
  byId("source-dimensions").textContent = "320 × 200 source";
  byId("source-note").textContent = "Source view shows canonical colors. PNG export saves the rendered display.";
  source.setAttribute("aria-label", sample.name + ", canonical source pixels");
  byId("sample-name").textContent = sample.name; byId("sample-description").textContent = sample.description;
  for (const button of document.querySelectorAll("[data-sample]")) button.setAttribute("aria-pressed", String(button.dataset.sample === id));
  render();
}
function setLoading(loading, name = "") {
  byId("open-png").disabled = loading;
  byId("png-drop").setAttribute("aria-busy", String(loading));
  byId("upload-note").textContent = loading ? `Opening ${name}...` : "Open or drop a PNG with up to 16 colors. It keeps its original dimensions and is processed entirely in your browser.";
}
async function openPNG(file) {
  const revision = ++importRevision;
  setLoading(true, file.name); error.hidden = true;
  try {
    const dimensions = pngDimensions(new Uint8Array(await file.slice(0, 33).arrayBuffer()));
    if (revision !== importRevision) return;
    // Check the selected output before allocating full-size decoded pixels.
    outputDimensions(byId("output").value === "signal-rgb" ? "presentation-3x" : byId("output").value, dimensions);
    const imported = await decodePNGFile(file);
    if (revision !== importRevision) return;
    // Commit only a fully decoded/mapped input. Failed or superseded uploads
    // leave the current artwork, settings, and renderer output intact.
    outputDimensions(byId("output").value === "signal-rgb" ? "presentation-3x" : byId("output").value, imported.image);
    image = imported.image; sampleName = file.name;
    sampleId = "upload-" + (file.name.replace(/\.png$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "image");
    source.width = image.width; source.height = image.height;
    source.getContext("2d").putImageData(new ImageData(imported.rgba, image.width, image.height), 0, 0);
    source.setAttribute("aria-label", file.name + ", original PNG colors");
    byId("sample-name").textContent = file.name; byId("sample-name").title = file.name;
    byId("sample-description").textContent = imported.changedPixels
      ? "Each source color is mapped to a distinct C64 color. Source keeps the original colors."
      : "Canonical C64 colors preserved. Compare the source with the CRT-rendered display.";
    byId("source-dimensions").textContent = `${imported.sourceWidth} × ${imported.sourceHeight} PNG`;
    byId("source-note").textContent = "Source shows your PNG at its original dimensions on black. CRT output maps source colors to distinct C64 colors.";
    for (const button of document.querySelectorAll("[data-sample]")) button.setAttribute("aria-pressed", "false");
    view = "colodore"; render();
  } catch (problem) { if (revision === importRevision) showError(problem); }
  finally { if (revision === importRevision) setLoading(false); }
}
byId("open-png").addEventListener("click", () => byId("png-file").click());
byId("png-file").addEventListener("change", async () => {
  const file = byId("png-file").files[0]; byId("png-file").value = "";
  if (file) await openPNG(file);
});
const dropZone = byId("png-drop");
window.addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
dropZone.addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types.includes("Files")) { event.preventDefault(); dropZone.dataset.dragover = "true"; }
});
dropZone.addEventListener("dragleave", (event) => { if (!dropZone.contains(event.relatedTarget)) delete dropZone.dataset.dragover; });
window.addEventListener("drop", (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault(); delete dropZone.dataset.dragover;
  const files = event.dataTransfer.files;
  if (files.length !== 1) { showError(new Error("Drop one PNG at a time.")); return; }
  openPNG(files[0]);
});

function download(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
for (const sample of SAMPLES) {
  const button = document.createElement("button"); button.type = "button"; button.className = "sample";
  button.dataset.sample = sample.id; button.setAttribute("aria-label", sample.name); button.setAttribute("aria-pressed", String(sample.id === sampleId));
  const thumbnail = document.createElement("canvas"); thumbnail.setAttribute("aria-hidden", "true"); drawSource(thumbnail, createSample(sample.id));
  const label = document.createElement("span"); label.textContent = sample.name; button.append(thumbnail, label);
  button.addEventListener("click", () => chooseSample(sample.id)); byId("samples").appendChild(button);
}
for (const key of numbers) byId(key).addEventListener("input", () => {
  settings = normalizeSettings({...settings, [key]: Number(byId(key).value)}); syncControls(); scheduleRender();
});
for (const key of switches) byId(key).addEventListener("change", () => {
  settings = normalizeSettings({...settings, [key]: byId(key).checked}); syncControls(); scheduleRender();
});
for (const [id, key] of [["revision", "chipRevision"], ["delay", "delayType"]]) byId(id).addEventListener("change", () => {
  settings = normalizeSettings({...settings, [key]: byId(id).value}); syncControls(); scheduleRender();
});
byId("output").addEventListener("change", () => { syncControls(); scheduleRender(); });
byId("preset").addEventListener("change", () => {
  settings = normalizeSettings(byId("preset").value === "reference" ? COLODORE_REFERENCE_SETTINGS : DEFAULT_SETTINGS); syncControls(); scheduleRender();
});
byId("reset").addEventListener("click", () => { settings = normalizeSettings(); syncControls(); scheduleRender(); });
for (const button of document.querySelectorAll("[data-view]")) button.addEventListener("click", () => { view = button.dataset.view; updateView(); });
byId("export").addEventListener("click", () => {
  render();
  const frame = renderer.readback();
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = frame.width; exportCanvas.height = frame.height;
  exportCanvas.getContext("2d").putImageData(new ImageData(frame.rgba, frame.width, frame.height), 0, 0);
  const filename = `c64displaykit-${sampleId}-${byId("output").value}.png`;
  exportCanvas.toBlob((blob) => {
    if (!blob) { showError(new Error("The rendered PNG could not be created.")); return; }
    download(blob, filename);
  }, "image/png");
});
byId("save-settings").addEventListener("click", () => download(new Blob([JSON.stringify(configurationFromSettings(settings), null, 2) + "\n"], {type: "application/json"}), "c64displaykit-settings.json"));
byId("load-settings").addEventListener("click", () => byId("settings-file").click());
byId("settings-file").addEventListener("change", async () => {
  const file = byId("settings-file").files[0]; if (!file) return;
  try { settings = settingsFromConfiguration(JSON.parse(await file.text())); syncControls(); render(); }
  catch (problem) { showError(problem); }
  finally { byId("settings-file").value = ""; }
});
window.addEventListener("pagehide", (event) => { if (!event.persisted) renderer.dispose(); });
syncControls(); chooseSample(sampleId);
