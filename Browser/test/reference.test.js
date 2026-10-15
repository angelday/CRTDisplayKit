// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {Script} from "node:vm";
import {COLODORE_REFERENCE_SETTINGS} from "../src/contract.js";

const root = new URL("../../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("Verification/Browser/reference.json", root)));
const bytes = readFileSync(new URL(manifest.fixturePath, root));
const html = bytes.toString("utf8");

test("reference HTML matches its pinned bytes and keeps the original attribution", () => {
  assert.equal(bytes.length, manifest.byteCount);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), manifest.sha256);
  assert.match(html, /Source: https:\/\/www\.colodore\.com\//);
  assert.match(html, /Archived: 2026-07-24 10:44:06 CEST/);
  assert.match(html, /Cheers,/);
  assert.match(html, /pepto/);
});

test("source script parses without importing or running the page's dependencies", () => {
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes, body]) => !/\bsrc\s*=/.test(attributes) && body.trim())
    .map(([, , body]) => body);
  assert.equal(inline.length, 1);
  assert.doesNotThrow(() => new Script(inline[0], {filename: "colodore.html:inline"}));
});

test("the explicit reference profile records the HTML's actual defaults", () => {
  assert.deepEqual(COLODORE_REFERENCE_SETTINGS, manifest.referenceDefaults);
  for (const [name, value] of Object.entries(manifest.referenceDefaults)) {
    if (["delayType", "chipRevision"].includes(name)) continue;
    assert.match(html, new RegExp(`var\\s+${name}\\s*=\\s*${value}\\s*;`));
  }
  assert.match(html, /var earlyLuma = false;/);
  assert.match(html, /var delay1084 = true;/);
});
