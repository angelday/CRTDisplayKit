// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import test from "node:test";
import assert from "node:assert/strict";
import {renderColodore, C64ImportError} from "../src/index.js";
import {renderColodore as direct} from "../src/convenience.js";
const raw = {width:1,height:1,rgba:Uint8Array.of(0,0,0,255)};
const rejection = (domain, code) => error => error instanceof C64ImportError && error.domain === domain && error.code === code;
test("convenience/default imports remain DOM-free and share the public function", async () => {
  assert.equal(typeof document, "undefined"); assert.equal(renderColodore, direct);
  await assert.rejects(renderColodore(raw), rejection("render", "browserUnavailable"));
});
test("one-shot options/settings/output/canvas failures are structured promises", async () => {
  for (const [options,code] of [[null,"invalidOptions"],[{oops:true},"invalidOptions"],
    [{settings:{brightness:101}},"invalidSettings"],[{output:"other"},"invalidOutput"],
    [{canvas:{}},"invalidCanvas"],[{signal:{}},"invalidSignal"],
    [{diagnosticColorLimit:15},"invalidOptions"],[{mapping:{}},"invalidMapping"]]) {
    await assert.rejects(renderColodore(raw, options), rejection("render", code));
  }
  await assert.rejects(renderColodore(raw,{limits:null}), rejection("preparation", "invalidLimits"));
});
test("pre-aborted convenience requests reject before needing a browser", async () => {
  await assert.rejects(renderColodore(raw,{signal:AbortSignal.abort()}), rejection("render", "aborted"));
});
