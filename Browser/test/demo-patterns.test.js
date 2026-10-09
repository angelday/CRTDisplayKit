// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";
import {SAMPLES, createSample, sourceRGBA} from "../../Examples/Browser/patterns.js";
import {createIndexedImage} from "../src/contract.js";

test("all four synthetic demo samples obey the public indexed-image contract", () => {
  assert.equal(SAMPLES.length, 4);
  const unique = new Set();
  for (const sample of SAMPLES) {
    const first = createSample(sample.id), second = createSample(sample.id);
    assert.equal(first.width, 320); assert.equal(first.height, 200);
    assert.doesNotThrow(() => createIndexedImage(first));
    assert.deepEqual(first.indices, second.indices);
    assert.notEqual(first.indices, second.indices);
    const fingerprint = Buffer.from(first.indices).toString("base64"); unique.add(fingerprint);
    const rgba = sourceRGBA(first);
    assert.equal(rgba.length, 256000);
    assert.ok(rgba.every((v, i) => i % 4 !== 3 || v === 255));
  }
  assert.equal(unique.size, 4);
  assert.equal(new Set(createSample("spectrum").indices).size, 16);
  assert.throws(() => createSample("unknown"), RangeError);
});
