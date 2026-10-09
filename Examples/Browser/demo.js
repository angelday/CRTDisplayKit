// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createColodoreRenderer, normalizeSettings, DEFAULT_SETTINGS,
  COLODORE_REFERENCE_SETTINGS, configurationFromSettings, settingsFromConfiguration} from "@c64displaykit/canvas";
import {SAMPLES, createSample, sourceRGBA} from "./patterns.js";

const byId = (id) => document.getElementById(id);
const canvas = byId("rendered"), source = byId("source");
const renderer = createColodoreRenderer({canvas});
let sampleId = SAMPLES[0].id, image = createSample(sampleId);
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
    byId("dimensions").textContent = `${canvas.width} × ${canvas.height}`;
    canvas.setAttribute("aria-label", `${SAMPLES.find((sample) => sample.id === sampleId).name}, Colodore output, ${canvas.width} by ${canvas.height} pixels`);
    updateView(); error.hidden = true;
  } catch (problem) { showError(problem); }
}
function scheduleRender() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; render(); });
}
function chooseSample(id) {
  sampleId = id; image = createSample(id); drawSource(source, image);
  const sample = SAMPLES.find((sample) => sample.id === id);
  byId("sample-name").textContent = sample.name; byId("sample-description").textContent = sample.description;
  for (const button of document.querySelectorAll("[data-sample]")) button.setAttribute("aria-pressed", String(button.dataset.sample === id));
  render();
}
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
