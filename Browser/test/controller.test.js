// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import test from "node:test";
import assert from "node:assert/strict";
import {createColodoreDisplay,C64ImportError} from "../src/index.js";
import {createColodoreDisplay as direct} from "../src/controller.js";
const failure = code => e => e instanceof C64ImportError && e.domain === "controller" && e.code === code;
test("controller/default imports are DOM-free and share the same factory", () => {
  assert.equal(createColodoreDisplay,direct);assert.equal(typeof document,"undefined");
  assert.throws(()=>createColodoreDisplay(),failure("browserUnavailable"));
});
test("controller initial options reject invalid settings/mode/timing before allocation", () => {
  for (const [options,code] of [[null,"invalidOptions"],[{unknown:true},"invalidOptions"],
    [{settings:{brightness:101}},"invalidSettings"],[{output:null},"invalidOutput"],[{mode:"filter"},"invalidMode"],
    [{playing:1},"invalidPlaying"],[{phaseDurationMilliseconds:0},"invalidPhaseDuration"],
    [{phaseDurationMilliseconds:Infinity},"invalidPhaseDuration"]]) assert.throws(()=>createColodoreDisplay(options),failure(code));
});
