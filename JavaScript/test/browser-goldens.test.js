import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const root = new URL("../../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("Verification/Browser/golden-fixtures.json", root)));
const reference = JSON.parse(readFileSync(new URL("Verification/Browser/reference.json", root)));

test("browser goldens preserve native fixture bytes, dimensions, and credits", () => {
  assert.equal(manifest.fixtures.length, 3);
  const paths = new Set();
  for (const fixture of manifest.fixtures) {
    assert.deepEqual(Object.keys(fixture.captures), ["signal-rgb", "presentation-3x"]);
    for (const entry of [fixture.input, ...Object.values(fixture.captures)]) {
      assert.ok(!paths.has(entry.path)); paths.add(entry.path);
      const bytes = readFileSync(new URL(entry.path, root));
      assert.equal(bytes.length, entry.byteCount);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256);
      assert.equal(bytes.readUInt32BE(16), entry.width);
      assert.equal(bytes.readUInt32BE(20), entry.height);

    }
  }
  assert.equal(paths.size, 9);
});

test("browser historical limits and capture settings remain unchanged", () => {
  assert.deepEqual(manifest.historicalLimits, {maximumRGB: 4, meanRGB: 0.6, maximumAlpha: 0});
  assert.deepEqual(manifest.referenceSettings, reference.referenceDefaults);
  assert.deepEqual(manifest.requiredEngines, ["chromium", "webkit"]);
  assert.deepEqual(manifest.devicePixelRatios, [1, 2]);
  assert.equal(manifest.publicCanvasMode, "willReadFrequently=false");
  assert.match(manifest.captureEngine, /Not supplied/);
});
