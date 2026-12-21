// Animations: a GIF's frames as pictures of one kind, the time each frame shows, and how many times the whole plays.
// The frames are C64 art or pictures in their own colors together, decided once from the colors of every frame, so a
// color maps to the same index throughout and neither the renderer nor the pixel aspect changes mid-animation.
import { decodeGIF, gifScreenSize, isGIF } from "./gif.js";
import { createPicture, preparePNGPicture, PICTURE_KINDS } from "./picture.js";
import { prepareSharedImports, hasC64Colors, C64ImportError } from "./import.js";
import { importValueKinds, validateLimits } from "./import/shared.js";

const storage = new WeakMap();

// Browsers show a GIF frame whose delay is 10 ms or less for 100 ms, and so does the engine.
export function gifFrameDuration(delayMilliseconds) {
  return delayMilliseconds <= 10 ? 100 : delayMilliseconds;
}

class PreparedAnimation {
  constructor(values) {
    storage.set(this, values);
    importValueKinds.set(this, "animation");
    Object.freeze(this);
  }

  // "c64" or "rgb", for every frame.
  get kind() {
    return storage.get(this).kind;
  }

  get width() {
    return storage.get(this).width;
  }

  get height() {
    return storage.get(this).height;
  }

  // Each frame's picture, its delay as encoded, and the time it shows, in milliseconds.
  get frames() {
    return storage.get(this).frames;
  }

  // How many times the animation plays: Infinity, or a count of at least one.
  get iterations() {
    return storage.get(this).iterations;
  }

  // Whether C64 art's colors, across every frame, are C64 colors; null for pictures in their own colors.
  get hasC64Colors() {
    const { shared } = storage.get(this);
    return shared && hasC64Colors(shared);
  }
}

// What the controller needs beyond the frames: C64 art's colors across every frame, which a caller's mapping covers.
export function animationValues(animation) {
  return storage.get(animation);
}

function hasVisiblePixel(rgba) {
  for (let offset = 3; offset < rgba.length; offset += 4) {
    if (rgba[offset] !== 0) {
      return true;
    }
  }
  return false;
}

// Prepares decoded frames, { width, height, frames: [{ rgba, delayMilliseconds }], loopCount }, as the kind named, or
// as C64 art when the colors of every frame together are C64 colors. A frame may be fully clear; the animation needs a
// visible pixel.
function prepareAnimation({ width, height, frames, loopCount }, { kind, limits, diagnosticColorLimit }) {
  validateLimits(width, height, limits);
  let shared = null;
  if (kind !== "rgb") {
    try {
      const candidate = prepareSharedImports(
        frames.map(({ rgba }) => ({ width, height, rgba })),
        { limits, diagnosticColorLimit },
      );
      if (kind === "c64" || hasC64Colors(candidate)) {
        shared = candidate;
      }
    } catch (error) {
      if (
        kind === "c64" ||
        !(error instanceof C64ImportError) ||
        !["tooManyColors", "partiallyTransparentPixel"].includes(error.code)
      ) {
        throw error;
      }
    }
  }
  if (!shared && !frames.some(({ rgba }) => hasVisiblePixel(rgba))) {
    throw new C64ImportError("preparation", "noVisiblePixels");
  }
  // A GIF's pixels are opaque or clear, and clear ones are zero, so their straight and premultiplied bytes agree.
  const pictures = shared
    ? shared.pictures.map((prepared) => createPicture({ kind: "c64", width, height, prepared }))
    : frames.map(({ rgba }) => createPicture({ kind: "rgb", width, height, straight: rgba, premultiplied: rgba }));
  return new PreparedAnimation({
    kind: shared ? "c64" : "rgb",
    width,
    height,
    shared,
    sourceColors: shared?.sourceColors ?? null,
    frames: Object.freeze(
      frames.map(({ delayMilliseconds }, i) =>
        Object.freeze({
          picture: pictures[i],
          delayMilliseconds,
          durationMilliseconds: gifFrameDuration(delayMilliseconds),
        }),
      ),
    ),
    // Without a loop count a GIF plays once; a count of zero loops forever, and any other repeats it that many times.
    iterations: loopCount === null ? 1 : loopCount === 0 ? Infinity : loopCount + 1,
  });
}

function checkAbort(signal) {
  if (signal?.aborted) {
    throw new C64ImportError("gifAdapter", "aborted");
  }
}

function abortable(promise, signal) {
  if (!signal) {
    return promise;
  }
  let abort;
  const aborted = new Promise((_, reject) => {
    abort = () => reject(new C64ImportError("gifAdapter", "aborted"));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
    }
  });
  return Promise.race([promise, aborted]).finally(() => signal.removeEventListener("abort", abort));
}

// GIF bytes from a Blob, an ArrayBuffer, or a Uint8Array; a Blob's logical screen is checked against the limits before
// the rest is read.
async function readGIFBytes(input, signal, limits) {
  checkAbort(signal);
  let bytes;
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    const { width, height } = gifScreenSize(new Uint8Array(await abortable(input.slice(0, 10).arrayBuffer(), signal)));
    if (width && height) {
      validateLimits(width, height, limits);
    }
    bytes = new Uint8Array(await abortable(input.arrayBuffer(), signal));
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input.slice(0));
  } else if (input instanceof Uint8Array) {
    bytes = new Uint8Array(input);
  } else {
    throw new C64ImportError("gifAdapter", "invalidGIFInput");
  }
  checkAbort(signal);
  return bytes;
}

// Decodes GIF bytes, a Blob, or an ArrayBuffer and prepares the animation, even when it has a single frame.
export async function prepareGIFAnimation(input, { kind, signal, limits, diagnosticColorLimit = 256 } = {}) {
  if (kind !== undefined && !PICTURE_KINDS.includes(kind)) {
    throw new C64ImportError("preparation", "invalidPictureKind", { kind });
  }
  const bytes = await readGIFBytes(input, signal, limits);
  const decoded = decodeGIF(bytes, { limits });
  return prepareAnimation(decoded, { kind, limits, diagnosticColorLimit });
}

// Decodes PNG or GIF bytes, a Blob, or an ArrayBuffer, recognized by their signature: a PNG prepares as a picture, as
// preparePNGPicture does, and a GIF as an animation, as prepareGIFAnimation does.
export async function prepareImageFile(input, options = {}) {
  let signature = input;
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    signature = new Uint8Array(await input.slice(0, 6).arrayBuffer());
  } else if (input instanceof ArrayBuffer) {
    signature = new Uint8Array(input, 0, Math.min(6, input.byteLength));
  }
  return signature instanceof Uint8Array && isGIF(signature)
    ? prepareGIFAnimation(input, options)
    : preparePNGPicture(input, options);
}
