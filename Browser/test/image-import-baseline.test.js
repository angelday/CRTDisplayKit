// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {test} from "node:test";
import {checkFixtures, expandPixels} from "../../Verification/ImageImportBaseline/check-fixtures.mjs";

test("shared native import fixtures are independently readable and byte-pinned for the browser port", async () => {
  const report = await checkFixtures();
  assert.equal(report.cases, 56);
  assert.equal(typeof report.manifest.nativeHost.architecture, "string");
});

test("shared RGBA fixtures preserve raster coordinates and transparent RGB before import", async () => {
  const {input} = await checkFixtures();
  const rows = input.rawCases.find((entry) => entry.id === "top-row-order");
  assert.deepEqual([...expandPixels(rows.pixels)], [129, 51, 56, 255, 117, 206, 200, 255, 46, 44, 155, 255, 237, 241, 113, 255]);
  const alpha = input.rawCases.find((entry) => entry.id === "binary-alpha-noncanonical");
  assert.deepEqual([...expandPixels(alpha.pixels).slice(4, 8)], [46, 44, 155, 0]);
});
