// CRTDisplayKit's JavaScript engine: pictures, animations, and C64 import, PNG and GIF decoding, both renderers on the
// CPU and in WebGL 2, and the display controller that draws them into a canvas. It defines no element and no interface;
// products build those on it. Everything else under src/internal/ is private to the engine.
import { importValueKinds } from "./internal/import/shared.js";

/** The CRTDisplayKit version this engine was built from; unbundled source reports "source". */
export const version =
  typeof __CRT_DISPLAYKIT_VERSION__ === "string" ? __CRT_DISPLAYKIT_VERSION__ : "source";

/**
 * The kind of a value the engine made, such as "picture", "animation", "decoded", "prepared", "accepted",
 * "relatedPrepared", or "relatedAccepted", or undefined for anything else.
 */
export function importValueKind(value) {
  return importValueKinds.get(value);
}

export {
  createDisplayController,
  activeRenderer,
  displayPalette,
  RENDERERS,
  DEFAULT_RENDERER,
} from "./internal/controller.js";
export { preparePicture, preparePNGPicture } from "./internal/picture.js";
export { prepareGIFAnimation, prepareImageFile } from "./internal/animation.js";
export { preparePNG } from "./internal/png.js";
export {
  createDecodedRGBAImage,
  prepareRelatedPhases,
  evenColumnPhaseIndex,
  C64ImportError,
} from "./internal/import.js";
export { validateLimits } from "./internal/import/shared.js";
export { OUTPUTS, DEFAULT_OUTPUT, validateOutput } from "./internal/contract.js";
export { DEFAULT_DISPLAY_SETTINGS, normalizeDisplaySettings } from "./internal/settings.js";
export { DEFAULT_CRT_GEOM_DELUXE_SETTINGS } from "./internal/crt-geom-deluxe/settings.js";
export { PIXEL_ASPECT_PRESETS, DEFAULT_PIXEL_ASPECT, activePixelAspect, pixelAspectValue } from "./internal/geometry.js";
