// PNG boundary adapters. Core import/matching remains independent of codecs/DOM.
import {
  createDecodedRGBAImage,
  prepareImageImport,
  readPNGMetadata,
  C64ImportError,
} from "./import.js";
import { inspectPNGHeader } from "./import/png-metadata.js";
import { validateLimits, DEFAULT_IMPORT_LIMITS } from "./import/shared.js";
export { encodeIndexedPNG, encodeIndexedPNGBytes, encodeRenderedPNG } from "./png/encode.js";
// Keep original PNG bytes and metadata together, independent of browser decoding.
const sources = new WeakMap();

function checkAbort(signal) {
  if (signal?.aborted) {
    throw new C64ImportError("pngAdapter", "aborted");
  }
}

function waitFor(promise, signal, onAbort = () => {}) {
  if (!signal) {
    return promise;
  }
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => {
      onAbort();
      reject(new C64ImportError("pngAdapter", "aborted"));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
    }
  });
  return Promise.race([promise, cancelled]).finally(() =>
    signal.removeEventListener("abort", abort),
  );
}

class PNGSource {
  constructor(bytes, metadata) {
    sources.set(this, { bytes, metadata });
    Object.freeze(this);
  }

  get metadata() {
    return sources.get(this).metadata;
  }

  get bytes() {
    return new Uint8Array(sources.get(this).bytes);
  }
}

export async function readPNGSource(input, { signal, limits = DEFAULT_IMPORT_LIMITS } = {}) {
  checkAbort(signal);
  if (sources.has(input)) {
    validateLimits(input.metadata.width, input.metadata.height, limits);
    return input;
  }
  let bytes;
  if (typeof Blob !== "undefined" && input instanceof Blob) {
    const prefix = new Uint8Array(await waitFor(input.slice(0, 33).arrayBuffer(), signal));
    checkAbort(signal);
    const header = inspectPNGHeader(prefix);
    validateLimits(header.width, header.height, limits);
    bytes = new Uint8Array(await waitFor(input.arrayBuffer(), signal));
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input.slice(0));
  } else if (input instanceof Uint8Array) {
    bytes = new Uint8Array(input);
  } else {
    throw new C64ImportError("pngAdapter", "invalidPNGInput");
  }
  checkAbort(signal);
  const metadata = readPNGMetadata(bytes);
  validateLimits(metadata.width, metadata.height, limits);
  return new PNGSource(bytes, metadata);
}

export async function decodePNG(input, { signal, limits = DEFAULT_IMPORT_LIMITS } = {}) {
  const source = await readPNGSource(input, { signal, limits });
  checkAbort(signal);
  if (typeof document === "undefined" || typeof Image === "undefined") {
    throw new C64ImportError("pngAdapter", "browserUnavailable");
  }
  const image = new Image();
  const url = URL.createObjectURL(new Blob([sources.get(source).bytes], { type: "image/png" }));
  let canvas;
  try {
    image.src = url;
    try {
      await waitFor(image.decode(), signal, () => {
        image.src = "";
      });
    } catch (error) {
      if (error instanceof C64ImportError) {
        throw error;
      }
      throw new C64ImportError("pngAdapter", "unreadableImage");
    }
    checkAbort(signal);
    const width = image.naturalWidth,
      height = image.naturalHeight;
    validateLimits(width, height, limits);
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
    if (!context) {
      throw new C64ImportError("pngAdapter", "imageConversionFailed");
    }
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0);
    const decoded = createDecodedRGBAImage({
      width,
      height,
      rgba: context.getImageData(0, 0, width, height).data,
      colorSpace: "sRGB",
      alphaMode: "straight",
    });
    checkAbort(signal);
    return Object.freeze({ image: decoded, metadata: source.metadata });
  } finally {
    image.src = "";
    URL.revokeObjectURL(url);
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export async function preparePNG(
  input,
  { signal, limits = DEFAULT_IMPORT_LIMITS, diagnosticColorLimit = 256 } = {},
) {
  checkAbort(signal);
  if (!Number.isSafeInteger(diagnosticColorLimit) || diagnosticColorLimit < 16) {
    throw new C64ImportError("preparation", "invalidDiagnosticColorLimit", {
      limit: diagnosticColorLimit,
    });
  }
  const decoded = await decodePNG(input, { signal, limits });
  checkAbort(signal);
  const result = prepareImageImport(decoded.image, {
    metadata: decoded.metadata,
    limits,
    diagnosticColorLimit,
  });
  checkAbort(signal);
  return result;
}
