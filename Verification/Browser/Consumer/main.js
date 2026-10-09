// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createColodoreRenderer, configurationFromSettings, settingsFromConfiguration} from "@c64displaykit/canvas";
const report = {status: "running", frames: []};
let renderer;
try {
  const image = {width: 320, height: 200, indices: new Uint8Array(64000)};
  for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) image.indices[y * 320 + x] = (Math.floor(x / 20) + y) % 16;
  const canvas = document.getElementById("output");
  renderer = createColodoreRenderer({canvas});
  const calibrated = settingsFromConfiguration(JSON.parse(JSON.stringify(configurationFromSettings({brightness: 63.5, saturation: 72, chipRevision: "vicii-first"}))));
  for (const [name, options] of [["default", {}], ["2x", {output: "presentation-2x"}],
    ["signal", {output: "signal-rgb"}], ["calibrated", {settings: calibrated}], ["restored", {}]]) {
    if (renderer.render(image, options) !== canvas) throw new Error("consumer output identity changed");
    const frame = renderer.readback();
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", frame.rgba))].map((v) => v.toString(16).padStart(2, "0")).join("");
    if (!frame.rgba.every((v, i) => i % 4 !== 3 || v === 255)) throw new Error("consumer output is not opaque");
    report.frames.push({name, width: frame.width, height: frame.height, sha256: hash});
  }
  if (report.frames[0].sha256 !== report.frames[4].sha256) throw new Error("consumer defaults were not restored");
  renderer.dispose(); renderer.dispose();
  report.status = "passed";
} catch (error) { report.status = "failed"; report.error = String(error.stack ?? error); }
finally { renderer?.dispose(); document.getElementById("result").textContent = JSON.stringify(report); }
