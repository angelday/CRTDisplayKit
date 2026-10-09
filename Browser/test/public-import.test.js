// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";

test("the package entry exports the renderer and data contract without a DOM", async () => {
  assert.equal(typeof document, "undefined");
  const api = await import("@c64displaykit/canvas");
  const contract = await import("@c64displaykit/canvas/contract");
  assert.equal(typeof api.createColodoreRenderer, "function");
  assert.equal(api.createIndexedImage, contract.createIndexedImage);
  assert.deepEqual(api.configurationFromSettings(), contract.configurationFromSettings());
  assert.throws(() => api.createColodoreRenderer(), /requires a browser document/);
});

test("renderer construction rejects malformed options and fake canvas objects", async () => {
  const {createColodoreRenderer} = await import("@c64displaykit/canvas");
  for (const options of [null, [], "canvas", {settings: {}}, {willReadFrequently: true}]) {
    assert.throws(() => createColodoreRenderer(options), TypeError);
  }
  for (const canvas of [null, {}, {getContext() {}}, 1]) {
    assert.throws(() => createColodoreRenderer({canvas}), /HTMLCanvasElement/);
  }
});
