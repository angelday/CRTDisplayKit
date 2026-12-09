// What the display draws, as CRTPicture(data:) decides it: C64 art, which the import maps to C64 indices, or any other
// picture in its own colors. A picture is C64 art when it has at most sixteen colors, no partially transparent pixel,
// and C64 colors: canonical, a known palette's, or each within C64_COLOR_TOLERANCE of the color the proposal maps it to.
import { prepareImageImport, hasC64Colors, createDecodedRGBAImage, C64ImportError } from "./import.js";
import { decodePNG } from "./png.js";
import { importValueKinds } from "./import/shared.js";

const storage = new WeakMap();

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
}

// The values the controller draws a picture from: the prepared import, or an RGB picture's straight and premultiplied
// RGBA bytes.
export function pictureValues(picture) {
  return storage.get(picture);
}

function rgbPicture(decoded) {
  const { width, height, alphaMode } = decoded;
  const bytes = decoded.rgba;
  const straight = new Uint8Array(bytes.length);
  const premultiplied = new Uint8Array(bytes.length);
  for (let o = 0; o < bytes.length; o += 4) {
    const alpha = bytes[o + 3];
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
  return new PreparedPicture({ kind: "rgb", width, height, straight, premultiplied });
}

// Prepares decoded RGBA, or a { width, height, rgba } description of it, as C64 art when it is, and in its own colors
// otherwise. A picture without a visible pixel, or beyond the limits, fails as its import does.
export function preparePicture(input, { metadata = null, limits, diagnosticColorLimit = 256 } = {}) {
  const decoded = importValueKinds.get(input) === "decoded" ? input : createDecodedRGBAImage(input);
  try {
    const prepared = prepareImageImport(decoded, { metadata, limits, diagnosticColorLimit });
    if (hasC64Colors(prepared)) {
      return new PreparedPicture({ kind: "c64", width: decoded.width, height: decoded.height, prepared });
    }
  } catch (error) {
    if (!(error instanceof C64ImportError) || !["tooManyColors", "partiallyTransparentPixel"].includes(error.code)) {
      throw error;
    }
  }
  return rgbPicture(decoded);
}

// Decodes PNG bytes, a Blob, or an ArrayBuffer and prepares the picture.
export async function preparePNGPicture(input, { signal, limits, diagnosticColorLimit = 256 } = {}) {
  const decoded = await decodePNG(input, { signal, limits });
  if (signal?.aborted) {
    throw new C64ImportError("pngAdapter", "aborted");
  }
  return preparePicture(decoded.image, { metadata: decoded.metadata, limits, diagnosticColorLimit });
}
