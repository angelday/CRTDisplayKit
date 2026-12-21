// What the display draws: C64 art, which the import maps to C64 indices, or a picture in its own colors. The caller
// names the kind, or leaves it to be recognized as CRTPicture(data:) does: a picture is C64 art when it has at most
// sixteen colors, no partially transparent pixel, and C64 colors: canonical, a known palette's, or each within
// C64_COLOR_TOLERANCE of the color the proposal maps it to.
import { prepareImageImport, hasC64Colors, createDecodedRGBAImage, C64ImportError } from "./import.js";
import { decodePNG } from "./png.js";
import { importValueKinds, validateLimits } from "./import/shared.js";

const storage = new WeakMap();

export const PICTURE_KINDS = Object.freeze(["c64", "rgb"]);

class PreparedPicture {
  constructor(values) {
    storage.set(this, values);
    importValueKinds.set(this, "picture");
    Object.freeze(this);
  }

  // "c64" or "rgb".
  get kind() {
    return storage.get(this).kind;
  }

  get width() {
    return storage.get(this).width;
  }

  get height() {
    return storage.get(this).height;
  }

  // C64 art's prepared import, which the display accepts with its proposed mapping or a caller's; null otherwise.
  get preparedImport() {
    return storage.get(this).prepared ?? null;
  }

  // Whether C64 art's own colors are C64 colors, which a caller who named the kind may still want to know; null for a
  // picture in its own colors.
  get hasC64Colors() {
    const prepared = this.preparedImport;
    return prepared && hasC64Colors(prepared);
  }
}

// The values the controller draws a picture from: the prepared import, or an RGB picture's straight and premultiplied
// RGBA bytes.
export function pictureValues(picture) {
  return storage.get(picture);
}

// A picture from its values: { kind: "c64", width, height, prepared } or { kind: "rgb", width, height, straight,
// premultiplied }, for the engine's own preparations, such as an animation's frames.
export function createPicture(values) {
  return new PreparedPicture(values);
}

function rgbPicture(decoded) {
  const { width, height, alphaMode } = decoded;
  const bytes = decoded.rgba;
  const straight = new Uint8Array(bytes.length);
  const premultiplied = new Uint8Array(bytes.length);
  let visible = false;
  for (let o = 0; o < bytes.length; o += 4) {
    const alpha = bytes[o + 3];
    visible ||= alpha !== 0;
    straight[o + 3] = premultiplied[o + 3] = alpha;
    for (let c = o; c < o + 3; c++) {
      if (alphaMode === "premultiplied") {
        premultiplied[c] = bytes[c];
        straight[c] = alpha ? Math.round((bytes[c] * 255) / alpha) : 0;
      } else {
        straight[c] = bytes[c];
        premultiplied[c] = Math.round((bytes[c] * alpha) / 255);
      }
    }
  }
  if (!visible) {
    throw new C64ImportError("preparation", "noVisiblePixels");
  }
  return new PreparedPicture({ kind: "rgb", width, height, straight, premultiplied });
}

// Prepares decoded RGBA, or a { width, height, rgba } description of it, as the kind of picture named. "c64" maps any
// picture of at most sixteen colors to C64 indices, whatever its colors, and fails as the import does for one it can't
// map; "rgb" keeps the picture's own colors. Without a kind, the picture is C64 art when it has C64 colors, and in its
// own colors otherwise. A picture without a visible pixel, or beyond the limits, fails either way.
export function preparePicture(input, { kind, metadata = null, limits, diagnosticColorLimit = 256 } = {}) {
  if (kind !== undefined && !PICTURE_KINDS.includes(kind)) {
    throw new C64ImportError("preparation", "invalidPictureKind", { kind });
  }
  const decoded = importValueKinds.get(input) === "decoded" ? input : createDecodedRGBAImage(input);
  if (kind === "rgb") {
    validateLimits(decoded.width, decoded.height, limits);
    return rgbPicture(decoded);
  }
  try {
    const prepared = prepareImageImport(decoded, { metadata, limits, diagnosticColorLimit });
    if (kind === "c64" || hasC64Colors(prepared)) {
      return new PreparedPicture({ kind: "c64", width: decoded.width, height: decoded.height, prepared });
    }
  } catch (error) {
    if (kind === "c64" || !(error instanceof C64ImportError) || !["tooManyColors", "partiallyTransparentPixel"].includes(error.code)) {
      throw error;
    }
  }
  return rgbPicture(decoded);
}

// Decodes PNG bytes, a Blob, or an ArrayBuffer and prepares the picture.
export async function preparePNGPicture(input, { kind, signal, limits, diagnosticColorLimit = 256 } = {}) {
  const decoded = await decodePNG(input, { signal, limits });
  if (signal?.aborted) {
    throw new C64ImportError("pngAdapter", "aborted");
  }
  return preparePicture(decoded.image, { kind, metadata: decoded.metadata, limits, diagnosticColorLimit });
}
