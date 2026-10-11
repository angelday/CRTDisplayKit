// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {
  createColodoreDisplay,
  preparePNG,
  prepareImageImport,
  prepareMatchingRelatedPhases,
  evenColumnPhaseIndex,
} from "@c64displaykit/canvas";
import { createSample, sourceRGBA } from "../patterns.js";
import { download } from "../example-ui.js";

const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("files");
const status = document.getElementById("status");
const errorLabel = document.getElementById("error");
const viewer = document.getElementById("viewer");
const surface = document.getElementById("surface");
const pauseButton = document.getElementById("pause");
const swapButton = document.getElementById("swap");
const display = createColodoreDisplay();
surface.append(display.canvas);

let current = null;
let pending = null;
let revision = 0;
let dragDepth = 0;

function messageFor(error) {
  switch (error.code) {
    case "mismatchedPalettes":
      return "The two phase images must contain exactly the same visible colors. Different subsets cannot be combined.";
    case "mismatchedDimensions":
      return "The two phase images must be the same size.";
    case "tooManyColors":
    case "tooManySourceColors":
      return "The image must contain at most 16 visible colors.";
    case "partiallyTransparentPixel":
      return "Use fully opaque or fully transparent pixels; partial transparency is not supported.";
    case "noVisiblePixels":
      return "The image has no visible pixels to display.";
    case "fileCount":
      return "Choose one PNG, or exactly two phase PNGs for a laced image.";
    case "layeredFolder":
      return "Layered image folders are not supported. Drop one PNG or two phase PNGs.";
    case "nonOpaqueRenderedPixel":
      return "Transparent Pixels can be saved as an indexed PNG. Use Display for a rendered PNG.";
    case "imageTooLarge":
      return "The image or rendered output is too large. Try 2× scale or a smaller PNG.";
    default:
      return "The PNG could not be displayed. Check the file and try again.";
  }
}

function clearError() {
  errorLabel.hidden = true;
  errorLabel.textContent = "";
}

function showError(error) {
  errorLabel.textContent = messageFor(error);
  errorLabel.hidden = false;
}

function updateControls() {
  const state = display.state;
  surface.dataset.mode = state.mode;
  pauseButton.hidden = current?.pair == null;
  pauseButton.disabled = state.mode === "pixels";
  pauseButton.textContent = state.playing ? "Pause" : "Play";
  swapButton.hidden = current?.pair == null;
  document.getElementById("mode").value = state.mode;
  document.getElementById("output").value = state.output;
  document.getElementById("brightness").value = state.settings.brightness;
}

function describeCurrent() {
  if (!current) return "Ready for an image.";
  const image = current.accepted.intent ?? current.accepted;
  const colors = current.accepted.sharedMappings?.length ?? image.sourceColorCount ?? image.sourceColors.length;
  const recognition = image.sourcePaletteRecognition.isRecognized ? "Recognized palette" : "Automatic color mapping";
  const kind = current.pair ? "Laced pair" : "Image";
  return `${current.name} · ${kind} · ${image.sourceImage.width} × ${image.sourceImage.height} · ${colors} colors · ${recognition}`;
}

// The controller owns rendering/playback. This page owns source ordering and status.
async function load(prepare) {
  pending?.abort();
  const request = new AbortController();
  pending = request;
  const id = ++revision;
  clearError();
  status.textContent = "Opening artwork...";
  dropZone.setAttribute("aria-busy", "true");

  try {
    const candidate = await prepare(request.signal);
    if (id !== revision || request.signal.aborted) return;
    await display.setImage(candidate.accepted, { signal: request.signal });
    if (id !== revision) return;
    current = candidate;
    viewer.hidden = false;
    status.textContent = describeCurrent();
    updateControls();
  } catch (error) {
    if (id !== revision || request.signal.aborted) return;
    request.abort();
    showError(error);
    status.textContent = current ? "The previous artwork is still displayed." : "No image loaded.";
  } finally {
    if (id === revision) {
      pending = null;
      dropZone.setAttribute("aria-busy", "false");
    }
  }
}

function acceptPair(phaseA, phaseB, evenColumnPhase) {
  const measured = evenColumnPhaseIndex(phaseA.sourceImage, phaseB.sourceImage);
  const pair = prepareMatchingRelatedPhases({
    phaseA,
    phaseB,
    evenColumnPhase: evenColumnPhase ?? (measured === 0 ? "phaseA" : "phaseB"),
  });
  return { pair, accepted: pair.accept() };
}

function loadFiles(files, hasDirectory = false) {
  return load(async signal => {
    if (hasDirectory) throw { code: "layeredFolder" };
    if (files.length !== 1 && files.length !== 2) throw { code: "fileCount" };
    const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name));
    const phases = await Promise.all(ordered.map(file => preparePNG(file, { signal })));
    if (phases.length === 1) {
      return { name: ordered[0].name, accepted: phases[0].accept(), pair: null };
    }
    return { name: ordered.map(file => file.name).join(" + "), ...acceptPair(phases[0], phases[1]) };
  });
}

dropZone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const files = Array.from(fileInput.files);
  fileInput.value = "";
  if (files.length) loadFiles(files);
});

// Prevent the browser navigating to a dropped file outside the button too.
window.addEventListener("dragover", event => event.preventDefault());
window.addEventListener("drop", event => event.preventDefault());
dropZone.addEventListener("dragenter", event => {
  event.preventDefault();
  dragDepth++;
  dropZone.classList.add("dragging");
});
dropZone.addEventListener("dragover", event => {
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
});
dropZone.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) dropZone.classList.remove("dragging");
});
dropZone.addEventListener("drop", event => {
  event.preventDefault();
  dragDepth = 0;
  dropZone.classList.remove("dragging");
  const items = Array.from(event.dataTransfer.items);
  const hasDirectory = items.some(item => item.webkitGetAsEntry?.()?.isDirectory);
  loadFiles(Array.from(event.dataTransfer.files), hasDirectory);
});

document.getElementById("sample").addEventListener("click", () => load(async () => {
  const image = createSample("night-drive");
  const prepared = prepareImageImport({ width: image.width, height: image.height, rgba: sourceRGBA(image) });
  return { name: "Night drive", accepted: prepared.accept(), pair: null };
}));

document.getElementById("sample-pair").addEventListener("click", () => load(async () => {
  const image = createSample("chroma");
  const shifted = { ...image, indices: new Uint8Array(image.indices.length) };
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      shifted.indices[y * image.width + x] = image.indices[y * image.width + (x + 1) % image.width];
    }
  }
  const phaseA = prepareImageImport({ width: image.width, height: image.height, rgba: sourceRGBA(shifted) });
  const phaseB = prepareImageImport({ width: image.width, height: image.height, rgba: sourceRGBA(image) });
  return { name: "Chroma phases", ...acceptPair(phaseA, phaseB) };
}));

swapButton.addEventListener("click", () => {
  if (!current?.pair) return;
  const previous = current;
  load(async () => ({ name: previous.name, ...acceptPair(previous.pair.phaseA, previous.pair.phaseB,
    previous.pair.evenColumnPhase === "phaseA" ? "phaseB" : "phaseA") }));
});

document.getElementById("mode").addEventListener("change", event => {
  try { display.setMode(event.target.value); } catch (error) { showError(error); updateControls(); }
});
document.getElementById("output").addEventListener("change", event => {
  try { display.setOutput(event.target.value); } catch (error) { showError(error); updateControls(); }
});
document.getElementById("brightness").addEventListener("input", event => {
  try { display.updateSettings({ brightness: Number(event.target.value) }); } catch (error) { showError(error); updateControls(); }
});
pauseButton.addEventListener("click", () => display.state.playing ? display.pause() : display.play());

for (const [id, method, suffix] of [
  ["save-rendered", "exportRenderedPNG", "rendered"],
  ["save-indexed", "exportIndexedPNG", "indexed"],
]) {
  document.getElementById(id).addEventListener("click", async () => {
    const name = current?.name.replace(/\.png$/i, "") ?? "c64-artwork";
    try { download(await display[method](), `${name}-${suffix}.png`); } catch (error) { showError(error); }
  });
}

display.addEventListener("statechange", updateControls);
display.addEventListener("error", event => showError(event.detail.error));
window.addEventListener("pagehide", event => {
  if (!event.persisted) {
    pending?.abort();
    display.dispose();
  }
});
updateControls();
