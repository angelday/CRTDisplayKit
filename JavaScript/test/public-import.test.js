import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";

const {version} = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("the package exposes the engine through one entry, with nothing that needs a browser to import", async () => {
  assert.equal(typeof document, "undefined");
  const api = await import("crtdisplaykit");
  assert.deepEqual(Object.keys(api).sort(), [
    "C64ImportError",
    "DEFAULT_CRT_GEOM_DELUXE_SETTINGS",
    "DEFAULT_DISPLAY_SETTINGS",
    "DEFAULT_OUTPUT",
    "DEFAULT_PIXEL_ASPECT",
    "DEFAULT_RENDERER",
    "OUTPUTS",
    "PIXEL_ASPECT_PRESETS",
    "RENDERERS",
    "activePixelAspect",
    "activeRenderer",
    "createDecodedRGBAImage",
    "createDisplayController",
    "displayPalette",
    "evenColumnPhaseIndex",
    "importValueKind",
    "normalizeDisplaySettings",
    "pixelAspectValue",
    "prepareGIFAnimation",
    "prepareImageFile",
    "preparePNG",
    "preparePNGPicture",
    "preparePicture",
    "prepareRelatedPhases",
    "validateLimits",
    "validateOutput",
    "version"
  ]);
  assert.equal(api.version, version);
  for (const entry of ["controller", "import", "png", "src/crtdisplaykit.js", "src/internal/controller.js", "dist/crtdisplaykit.js"]) {
    await assert.rejects(import("crtdisplaykit/" + entry), {code: "ERR_PACKAGE_PATH_NOT_EXPORTED"});
  }
});

test("importValueKind names the engine's own import values and nothing else", async () => {
  const {importValueKind, createDecodedRGBAImage} = await import("crtdisplaykit");
  const decoded = createDecodedRGBAImage({width: 1, height: 1, rgba: new Uint8Array([0, 0, 0, 255])});
  assert.equal(importValueKind(decoded), "decoded");
  assert.equal(importValueKind({width: 1, height: 1, rgba: new Uint8Array(4)}), undefined);
  assert.equal(importValueKind(null), undefined);
});
