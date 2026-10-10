// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import "@c64displaykit/canvas/component";
import { preparePNG } from "@c64displaykit/canvas/png";
import { prepareRelatedPhases } from "@c64displaykit/canvas/import";
import { download, showError, clearError, setStatus } from "../example-ui.js";

const display = document.querySelector("c64-display");
let pairRequest = null;
let revision = 0;

display.addEventListener("loading", () => {
  setStatus("Loading image...");
});

display.addEventListener("ready", () => {
  clearError();
  setStatus(
    `${display.canvas.width} × ${display.canvas.height} · ${display.state.display.sourceKind}`
  );
});

display.addEventListener("error", event => {
  showError(event.detail.error);
});

document.getElementById("file").addEventListener("change", event => {
  const file = event.target.files[0];

  if (file) {
    pairRequest?.abort();
    revision++;
    display.image = file;
  }
});

document.getElementById("brightness").addEventListener("input", event => {
  try {
    display.brightness = Number(event.target.value);
  } catch (error) {
    showError(error);
  }
});

document.getElementById("mode").addEventListener("change", event => {
  try {
    display.mode = event.target.value;
  } catch (error) {
    showError(error);
  }
});

document.getElementById("pause").addEventListener("click", event => {
  if (display.playing) {
    display.pause();
    event.target.textContent = "Play";
  } else {
    display.play();
    event.target.textContent = "Pause";
  }
});

document.getElementById("save").addEventListener("click", async () => {
  try {
    download(await display.exportRenderedPNG(), "c64-component-rendered.png");
  } catch (error) {
    showError(error);
  }
});

document.getElementById("indexed").addEventListener("click", async () => {
  try {
    download(await display.exportIndexedPNG(), "c64-component-indexed.png");
  } catch (error) {
    showError(error);
  }
});

document.getElementById("pair").addEventListener("click", async () => {
  const a = document.getElementById("phase-a").files[0];
  const b = document.getElementById("phase-b").files[0];

  if (!a || !b) {
    setStatus("Choose both phase files.");
    return;
  }

  pairRequest?.abort();
  pairRequest = new AbortController();
  const id = ++revision;

  try {
    const [phaseA, phaseB] = await Promise.all([
      preparePNG(a, { signal: pairRequest.signal }),
      preparePNG(b, { signal: pairRequest.signal })
    ]);

    if (id !== revision) {
      return;
    }

    display.image = prepareRelatedPhases({
      phaseA,
      phaseB,
      evenColumnPhase: "phaseB"
    });
    await display.ready;
  } catch (error) {
    if (id === revision && error.code !== "aborted") {
      showError(error);
    }
  }
});

window.addEventListener("pagehide", event => {
  if (!event.persisted) {
    pairRequest?.abort();
    display.remove();
  }
});
