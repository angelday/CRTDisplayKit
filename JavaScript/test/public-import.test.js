import assert from "node:assert/strict";
import {test} from "node:test";

test("the package exposes only the SSR-safe web component entry", async () => {
  assert.equal(typeof document, "undefined");
  const api = await import("@c64displaykit/canvas");
  assert.deepEqual(Object.keys(api), ["C64DisplayElement", "registerC64Display"]);
  assert.equal(api.C64DisplayElement, null);
  assert.throws(api.registerC64Display, error => error.domain === "component" && error.code === "browserUnavailable");
  for (const entry of ["component", "contract", "import", "png", "pixels", "controller", "src/internal/pixels.js", "dist/c64-display.js"]) {
    await assert.rejects(import("@c64displaykit/canvas/" + entry), {code: "ERR_PACKAGE_PATH_NOT_EXPORTED"});
  }
});
