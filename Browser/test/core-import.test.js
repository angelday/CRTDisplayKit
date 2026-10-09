// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";

test("the internal core imports without constructing DOM or Canvas state", async () => {
  assert.equal(typeof document, "undefined");
  const core = await import("../src/internal/colodore-canvas-core.js");
  assert.equal(typeof core.createCanvasCore, "function");
});
