// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createColodoreRenderer, normalizeSettings,
  COLODORE_REFERENCE_SETTINGS, configurationFromSettings, settingsFromConfiguration} from "/Browser/src/index.js";
import {createOriginalOracle} from "./original-oracle.js";
import {require, readback, difference, imageFromPattern, png, canonicalIndices} from "./comparison-support.js";
import {patterns, outputs, settingProfiles, sequence} from "./comparison-cases.js";

const status = document.getElementById("status");
const result = document.getElementById("result");
const profiles = settingProfiles();
const report = {suite: "renderer", startedAt: new Date().toISOString(), userAgent: navigator.userAgent,
  devicePixelRatio: devicePixelRatio, contextMode: "willReadFrequently=false", status: "running",
  comparisons: [], lifecycleComparisons: [], lifecycleChecks: [], coverage: {
    patterns, profiles: profiles.length, outputs, targets: ["owned", "supplied"],
    matrixExpected: 1392, goldenComparisons: 18, sequenceComparisons: 48}};
const resources = [];
const globalsBefore = Object.getOwnPropertyNames(window).sort().join("\n");

function expectedThrow(action, pattern) {
  let error;
  try { action(); } catch (problem) { error = problem; }
  require(error instanceof Error, "expected an exception");
  require(pattern.test(error.message), `unexpected exception: ${error.message}`);
}
function exact(name, actual, expected, output, collection = report.lifecycleComparisons) {
  const metrics = difference(actual, expected);
  collection.push({name, output, ...metrics});
  require(metrics.differingPixels === 0, `${name}: ${JSON.stringify(metrics.firstMismatch)}`);
}
async function check(name, action) {
  try {
    await action();
    report.lifecycleChecks.push({name, status: "passed"});
  } catch (error) {
    report.lifecycleChecks.push({name, status: "failed", error: String(error)});
    throw error;
  }
}
async function oracle() {
  const instance = await createOriginalOracle({willReadFrequently: false});
  report.sourceSHA256 = instance.sourceSHA256;
  resources.push(instance);
  return instance;
}
function renderer(options) {
  const instance = createColodoreRenderer(options);
  resources.push(instance);
  return instance;
}
function renderExact(name, instance, original, image, options = {}, collection) {
  const output = options.output ?? "presentation-3x";
  const expected = original.render(image, normalizeSettings(options.settings), output);
  const canvas = instance.render(image, options);
  const actual = instance.readback();
  exact(name, actual, expected, output, collection);
  return {canvas, actual};
}
async function progress() {
  status.textContent = `${report.comparisons.length} public API comparisons completed...`;
  await fetch("/progress", {method: "POST", body: JSON.stringify({completed: report.comparisons.length})});
  await new Promise((resolve) => setTimeout(resolve, 0));
}

try {
  const goldenInputs = [];
  for (const [name, filename] of [
    ["strikeforce", "strikeforce-canonical-display-input-320x200.png"],
    ["deus-ex-machina-intro", "deus-ex-machina-intro-canonical-display-input-320x200.png"],
    ["chroma-stress", "colodore-chroma-stress-canonical.png"],
  ]) goldenInputs.push({name, image: canonicalIndices(await png(filename))});

  for (const target of report.coverage.targets) {
    const supplied = target === "supplied" ? document.createElement("canvas") : undefined;
    const instance = renderer(supplied ? {canvas: supplied} : {});
    const original = await oracle();
    let outputCanvas = supplied;
    function compare(name, image, settings, output) {
      const {canvas, actual} = renderExact(`${target}/${name}`, instance, original,
        image, {settings, output}, report.comparisons);
      outputCanvas ??= canvas;
      require(canvas === outputCanvas, "render changed the output canvas identity");
      // Verify both the returned element and the readback API. Reading the
      // output copy cannot change the internal renderer's readback history.
      const visible = readback(canvas);
      const metrics = difference(visible, actual);
      require(metrics.differingPixels === 0, `${target}/${name}: output canvas differs from readback`);
    }
    for (const profile of profiles) {
      for (const pattern of patterns) {
        const image = imageFromPattern(pattern);
        for (const output of outputs) compare(`${pattern}/${profile.name}`, image, profile.settings, output);
        if (report.comparisons.length % 12 === 0) await progress();
      }
    }
    for (const {name, image} of goldenInputs) {
      for (const output of outputs) compare(`golden/${name}`, image, COLODORE_REFERENCE_SETTINGS, output);
    }
    for (let repeat = 0; repeat < 2; repeat++) {
      for (const [pattern, overrides, output] of sequence) {
        compare(`sequence-${repeat}/${report.comparisons.length}`, imageFromPattern(pattern), normalizeSettings(overrides), output);
      }
    }
    instance.dispose(); original.dispose();
  }
  require(report.comparisons.length === 1458, "public API comparison matrix is incomplete");

  await check("defaults-reset-per-render", async () => {
    const instance = renderer(); const original = await oracle();
    const image = imageFromPattern("edges");
    renderExact("defaults/initial", instance, original, image);
    renderExact("defaults/custom", instance, original, image,
      {settings: {brightness: 0, saturation: 0, scanLines: false}, output: "presentation-2x"});
    renderExact("defaults/partial", instance, original, image, {settings: {brightness: 55}});
    renderExact("defaults/restored", instance, original, image);
    require(instance.readback().width === 900 && instance.readback().height === 598, "default output is not 3x");
    instance.dispose(); original.dispose();
  });

  await check("invalid-render-preserves-caller-canvas", async () => {
    const canvas = document.createElement("canvas"); canvas.width = 19; canvas.height = 11;
    canvas.id = "caller-output"; canvas.dataset.owner = "caller"; canvas.style.width = "190px";
    document.body.appendChild(canvas);
    const context = canvas.getContext("2d");
    context.fillStyle = "#fa2311"; context.fillRect(0, 0, 19, 11);
    context.globalAlpha = 0.25; context.globalCompositeOperation = "xor";
    context.translate(3, 2); context.beginPath(); context.rect(0, 0, 2, 2); context.clip();
    const before = readback(canvas);
    const instance = renderer({canvas}); const image = imageFromPattern("impulses");
    expectedThrow(() => instance.readback(), /no rendered image/);
    for (const request of [
      () => instance.render({...image, width: 160}),
      () => instance.render({...image, indices: new Uint8Array(10)}),
      () => instance.render(image, {settings: {saturation: 101}}),
      () => instance.render(image, {settings: {scanLines: 1}}),
      () => instance.render(image, {output: "presentation-4x"}),
      () => instance.render(image, {config: {}}),
      () => instance.render(image, null),
    ]) expectedThrow(request, /./);
    require(canvas.width === 19 && canvas.height === 11, "invalid render changed dimensions");
    require(difference(readback(canvas), before).differingPixels === 0, "invalid render changed pixels");
    require(context.globalAlpha === 0.25 && context.globalCompositeOperation === "xor", "invalid render changed context state");
    require(context.getTransform().e === 3 && context.getTransform().f === 2, "invalid render changed the transform");
    const original = await oracle();
    renderExact("caller/valid-after-errors", instance, original, image, {output: "presentation-2x"});
    require(context.globalAlpha === 1 && context.globalCompositeOperation === "source-over", "valid render did not reset composition state");
    require(context.getTransform().isIdentity, "valid render did not reset transform");
    require(canvas.id === "caller-output" && canvas.dataset.owner === "caller" && canvas.style.width === "190px", "caller metadata changed");
    exact("caller/visible-after-reset", readback(canvas), instance.readback(), "presentation-2x");
    instance.dispose(); original.dispose();
    require(canvas.isConnected && canvas.width === 600 && canvas.height === 399, "dispose altered the caller's element");
    canvas.remove();
  });

  await check("caller-context-edits-are-reset", async () => {
    const instance = renderer(); const original = await oracle(); const image = imageFromPattern("edges");
    const {canvas} = renderExact("context/initial", instance, original, image);
    const context = canvas.getContext("2d");
    context.globalAlpha = 0.125; context.globalCompositeOperation = "destination-out";
    context.imageSmoothingEnabled = false; context.translate(50, 50);
    context.beginPath(); context.rect(0, 0, 1, 1); context.clip();
    renderExact("context/reset-same-size", instance, original, image);
    exact("context/visible-reset", readback(canvas), instance.readback(), "presentation-3x");
    require(context.globalAlpha === 1 && context.globalCompositeOperation === "source-over" &&
      context.getTransform().isIdentity && context.imageSmoothingEnabled, "output context state was retained");
    instance.dispose(); original.dispose();
  });

  await check("snapshots-and-input-bytes-are-owned", async () => {
    const instance = renderer(); const original = await oracle(); const image = imageFromPattern("all-color-bands");
    const {canvas, actual} = renderExact("snapshot/initial", instance, original, image, {output: "signal-rgb"});
    const held = instance.readback(); const edited = instance.readback();
    require(held.rgba !== edited.rgba, "readbacks alias each other");
    edited.rgba.fill(0); image.indices.fill(1);
    require(difference(instance.readback(), held).differingPixels === 0, "caller mutation changed the generated frame");
    exact("snapshot/visible-unaffected", readback(canvas), actual, "signal-rgb");
    renderExact("snapshot/next-input", instance, original, image, {output: "presentation-2x"});
    exact("snapshot/held-after-next-render", held, actual, "signal-rgb");
    instance.dispose(); original.dispose();
  });

  await check("readback-does-not-change-source-history", async () => {
    const instance = renderer(); const original = await oracle();
    renderExact("history/signal", instance, original, imageFromPattern("alternating-chroma"), {output: "signal-rgb"});
    for (let i = 0; i < 8; i++) instance.readback();
    renderExact("history/presentation-after-reads", instance, original, imageFromPattern("edges"), {settings: {scanLines: false}});
    instance.dispose(); original.dispose();
  });

  await check("instances-remain-independent", async () => {
    const a = renderer(); const b = renderer(); const originalA = await oracle(); const originalB = await oracle();
    const frameA = renderExact("instances/a", a, originalA, imageFromPattern("edges"), {settings: {brightness: 75}});
    const frameB = renderExact("instances/b", b, originalB, imageFromPattern("impulses"), {settings: {saturation: 0}, output: "signal-rgb"});
    require(frameA.canvas !== frameB.canvas, "instances share an output canvas");
    renderExact("instances/a-update", a, originalA, imageFromPattern("alternating-chroma"), {output: "presentation-2x"});
    exact("instances/b-after-a-update", b.readback(), frameB.actual, "signal-rgb");
    a.dispose();
    renderExact("instances/b-after-a-dispose", b, originalB, imageFromPattern("all-color-bands"));
    b.dispose(); originalA.dispose(); originalB.dispose();
  });

  await check("version-one-configuration-renders", async () => {
    const instance = renderer(); const original = await oracle();
    const settings = settingsFromConfiguration(JSON.parse(JSON.stringify(configurationFromSettings({
      brightness: 42.5, contrast: 71.25, chipRevision: "vicii-first", delayType: "u-only-1084", hanoverBars: true}))));
    renderExact("configuration/version-one", instance, original, imageFromPattern("edges"), {settings});
    instance.dispose(); original.dispose();
  });

  await check("disposal-releases-scratch-and-keeps-output", async () => {
    const canvas = document.createElement("canvas"); document.body.appendChild(canvas);
    const allocated = [];
    const createElement = document.createElement;
    document.createElement = function(...args) {
      const element = createElement.apply(this, args);
      if (args[0] === "canvas") allocated.push(element);
      return element;
    };
    let instance;
    try {
      instance = renderer({canvas});
      require(allocated.length === 0, "construction eagerly allocated scratch canvases");
      instance.render(imageFromPattern("impulses"));
    } finally { document.createElement = createElement; }
    require(allocated.length === 9, "unexpected scratch canvas count");
    const before = readback(canvas);
    instance.dispose(); instance.dispose();
    require(allocated.every((scratch) => scratch.width === 0 && scratch.height === 0), "scratch resources were not reset");
    require(canvas.isConnected && difference(readback(canvas), before).differingPixels === 0, "dispose changed visible output");
    expectedThrow(() => instance.render(imageFromPattern("edges")), /disposed/);
    expectedThrow(() => instance.readback(), /disposed/);
    canvas.remove();
  });

  await check("iframe-owned-canvas-is-supported", async () => {
    const frame = document.createElement("iframe"); frame.hidden = true; document.body.appendChild(frame);
    const canvas = frame.contentDocument.createElement("canvas"); frame.contentDocument.body.appendChild(canvas);
    const instance = renderer({canvas}); const original = await oracle();
    const rendered = renderExact("iframe/output", instance, original, imageFromPattern("edges"), {output: "presentation-2x"});
    require(rendered.canvas === canvas, "iframe output identity changed");
    exact("iframe/visible", readback(canvas), rendered.actual, "presentation-2x");
    instance.dispose(); original.dispose(); require(canvas.isConnected, "dispose removed the iframe canvas");
    frame.remove();
  });

  require(Object.getOwnPropertyNames(window).sort().join("\n") === globalsBefore, "the public renderer added page globals");
  report.status = "passed";
  status.textContent = `Passed: ${report.comparisons.length} public API pixel comparisons and ${report.lifecycleChecks.length} lifecycle checks.`;
} catch (error) {
  report.status = "failed"; report.error = String(error.stack ?? error);
  status.textContent = "Public renderer verification failed.";
} finally {
  for (const resource of resources) resource.dispose();
  report.finishedAt = new Date().toISOString();
  result.textContent = JSON.stringify({status: report.status, userAgent: report.userAgent, coverage: report.coverage,
    comparisons: report.comparisons.length, lifecycleComparisons: report.lifecycleComparisons.length,
    lifecycleChecks: report.lifecycleChecks, error: report.error}, null, 2);
  const response = await fetch("/report", {method: "POST", body: JSON.stringify(report)});
  if (!response.ok) status.textContent += " Report could not be saved.";
}
