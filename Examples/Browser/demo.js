// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createColodoreDisplay, normalizeSettings, DEFAULT_SETTINGS,
  COLODORE_REFERENCE_SETTINGS, configurationFromSettings, settingsFromConfiguration, outputDimensions, prepareImageImport} from "@c64displaykit/canvas";
import {SAMPLES, createSample, sourceRGBA} from "./patterns.js";
import {readPNGSource,preparePNG,encodeRenderedPNG} from "@c64displaykit/canvas/png";

const byId = (id) => document.getElementById(id);
const canvas = byId("rendered"), source = byId("source");
const display = createColodoreDisplay({canvas});
let sampleId = SAMPLES[0].id, sampleName = SAMPLES[0].name, image = createSample(sampleId);
let importRevision = 0, importController = null;
let settings = normalizeSettings(), view = "colodore", pending = null;
const numbers = ["saturation", "contrast", "brightness"];
const switches = ["scanLines", "hanoverBars", "chromaSubsampling", "delayLine"];
const error = byId("error");

function showError(problem) {
  const messages = {
    partiallyTransparentPixel: "This PNG uses partial transparency. Use fully opaque or fully transparent pixels.",
    noVisiblePixels: "This PNG has no visible colors to display.",
    unreadableImage: "The PNG could not be decoded. Try a different file.",
    imageTooLarge: "The image exceeds the supported dimensions or pixel count.",
  };
  if (problem.code === "aborted") return;
  error.textContent = problem.code === "tooManyColors"
    ? "This PNG has more than 16 visible colors. Choose an image with at most 16 colors."
    : messages[problem.code] ?? (problem.domain === "pngMetadata" ? "Choose a valid PNG image." : problem.message ?? String(problem));
  error.hidden = false;
}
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
    display.updateSettings(settings);
    display.setOutput(byId("output").value);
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
  if (pending !== null) return;
  pending = requestAnimationFrame(() => { pending = null; render(); });
}
async function chooseSample(id) {
  importController?.abort(); importController = null; importRevision++; setLoading(false);
  const revision = importRevision, candidate = createSample(id);
  const accepted = prepareImageImport({width:candidate.width,height:candidate.height,rgba:sourceRGBA(candidate)}).accept();
  try { await display.setImage(accepted); }
  catch (problem) { if (revision === importRevision && problem.code !== "superseded") showError(problem); return; }
  if (revision !== importRevision) return;
  sampleId = id; image = candidate; drawSource(source, image);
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
  importController?.abort();
  const controller = new AbortController(); importController = controller;
  const revision = ++importRevision;
  setLoading(true, file.name); error.hidden = true;
  try {
    const png = await readPNGSource(file, {signal:controller.signal});
    if (revision !== importRevision) return;
    outputDimensions(byId("output").value === "signal-rgb" ? "presentation-3x" : byId("output").value, png.metadata);
    const prepared = await preparePNG(png, {signal:controller.signal});
    const accepted = prepared.accept();
    if (revision !== importRevision) return;
    const importedImage = accepted.indexedImage;
    outputDimensions(byId("output").value === "signal-rgb" ? "presentation-3x" : byId("output").value, importedImage);
    // The controller commits only a valid source, using the current display
    // parameters. The page still owns original-color preview and file labels.
    display.updateSettings(settings); display.setOutput(byId("output").value);
    await display.setImage(accepted, {signal:controller.signal});
    if (revision !== importRevision) return;
    image = importedImage; sampleName = file.name;
    sampleId = "upload-" + (file.name.replace(/\.png$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "image");
    source.width = image.width; source.height = image.height;
    source.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(prepared.sourceImage.rgba), image.width, image.height), 0, 0);
    source.setAttribute("aria-label", file.name + ", original PNG colors");
    byId("sample-name").textContent = file.name; byId("sample-name").title = file.name;
    byId("sample-description").textContent = prepared.status !== "alreadyCanonical"
      ? "Each source color is mapped to a distinct C64 color. Source keeps the original colors."
      : "Canonical C64 colors preserved. Compare the source with the CRT-rendered display.";
    byId("source-dimensions").textContent = `${image.width} × ${image.height} PNG`;
    byId("source-note").textContent = "Source keeps original colors and transparency. CRT output uses the accepted C64 mapping; clear pixels render on black.";
    for (const button of document.querySelectorAll("[data-sample]")) button.setAttribute("aria-pressed", "false");
    view = "colodore"; render();
  } catch (problem) { if (revision === importRevision) showError(problem); }
  finally { if (revision === importRevision) { importController = null; setLoading(false); } }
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
byId("export").addEventListener("click", async () => {
  try {
    render();
    const frame = display.readback();
    const filename = `c64displaykit-${sampleId}-${byId("output").value}.png`;
    download(await encodeRenderedPNG(frame), filename);
  } catch (problem) { showError(problem); }
});
byId("export-indexed").addEventListener("click", async () => {
  try {
    const filename = `c64displaykit-${sampleId}-indexed.png`;
    download(await display.exportIndexedPNG(), filename);
  } catch (problem) { showError(problem); }
});
byId("save-settings").addEventListener("click", () => download(new Blob([JSON.stringify(configurationFromSettings(settings), null, 2) + "\n"], {type: "application/json"}), "c64displaykit-settings.json"));
byId("load-settings").addEventListener("click", () => byId("settings-file").click());
byId("settings-file").addEventListener("change", async () => {
  const file = byId("settings-file").files[0]; if (!file) return;
  try { settings = settingsFromConfiguration(JSON.parse(await file.text())); syncControls(); render(); }
  catch (problem) { showError(problem); }
  finally { byId("settings-file").value = ""; }
});
window.addEventListener("pagehide", (event) => { if (!event.persisted) { importController?.abort(); if (pending !== null) cancelAnimationFrame(pending); display.dispose(); } });
syncControls(); chooseSample(sampleId);
