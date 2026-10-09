// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {createColodoreRenderer, createIndexedImage, configurationFromSettings} from "@c64displaykit/canvas";
import {DEFAULT_SETTINGS} from "@c64displaykit/canvas/contract";
assert.equal(typeof document, "undefined");
assert.equal(typeof createColodoreRenderer, "function");
assert.equal(createIndexedImage({width: 320, height: 200, indices: new Uint8Array(64000)}).indices.length, 64000);
assert.equal(configurationFromSettings(DEFAULT_SETTINGS).version, 1);
assert.ok(import.meta.resolve("@c64displaykit/canvas").includes("node_modules/@c64displaykit/canvas/"));
console.log("Independent installed package imports both public entries without a DOM.");
