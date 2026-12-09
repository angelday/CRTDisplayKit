import assert from "node:assert/strict";
import {test} from "node:test";

test("the package exposes only the SSR-safe web component entry", async () => {
  assert.equal(typeof document, "undefined");
  const api = await import("@crtdisplaykit/canvas");
  assert.deepEqual(Object.keys(api), ["CRTDisplayElement", "registerCRTDisplay"]);
  assert.equal(api.CRTDisplayElement, null);
  assert.throws(api.registerCRTDisplay, error => error.domain === "component" && error.code === "browserUnavailable");
  for (const entry of ["component", "contract", "import", "png", "pixels", "controller", "src/internal/pixels.js", "dist/crt-display.js"]) {
    await assert.rejects(import("@crtdisplaykit/canvas/" + entry), {code: "ERR_PACKAGE_PATH_NOT_EXPORTED"});
  }
});
