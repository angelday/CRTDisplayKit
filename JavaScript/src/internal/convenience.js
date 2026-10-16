import { normalizeSettings, outputDimensions, DEFAULT_OUTPUT } from "./contract.js";
import { createColodoreRenderer } from "./renderer.js";
import { prepareImageImport, C64ImportError } from "./import.js";
import { preparePNG } from "./png.js";
import { importValueKinds, validateLimits, ownColor } from "./import/shared.js";

function fail(code, details = {}, cause) {
  const error = new C64ImportError("render", code, details);
  if (cause !== undefined) {
    error.cause = cause;
  }
  throw error;
}

function checkAbort(signal) {
  if (signal?.aborted) {
    fail("aborted");
  }
}

function checked(code, operation) {
  try {
    return operation();
  } catch (error) {
    if (error instanceof C64ImportError) {
      throw error;
    }
    fail(code, {}, error);
  }
}

export async function renderColodore(input, options = {}) {
  let stage,
    renderer,
    succeeded = false,
    suppliedOutput = false;
  try {
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      fail("invalidOptions");
    }
    const allowed = [
      "settings",
      "output",
      "canvas",
      "mapping",
      "signal",
      "limits",
      "diagnosticColorLimit",
    ];
    for (const key of Object.keys(options)) {
      if (!allowed.includes(key)) {
        fail("invalidOptions", { key });
      }
    }
    const { canvas, signal, diagnosticColorLimit = 256 } = options;
    suppliedOutput = canvas !== undefined;
    const limits = options.limits === undefined ? undefined : { ...options.limits };
    validateLimits(1, 1, options.limits);
    if (
      signal !== undefined &&
      (!signal ||
        typeof signal.aborted !== "boolean" ||
        typeof signal.addEventListener !== "function" ||
        typeof signal.removeEventListener !== "function")
    ) {
      fail("invalidSignal");
    }
    checkAbort(signal);
    const settings = checked("invalidSettings", () => normalizeSettings(options.settings));
    const output = options.output === undefined ? DEFAULT_OUTPUT : options.output;
    checked("invalidOutput", () => outputDimensions(output, { width: 1, height: 1 }));
    if (!Number.isSafeInteger(diagnosticColorLimit) || diagnosticColorLimit < 16) {
      fail("invalidOptions", { key: "diagnosticColorLimit" });
    }
    // Snapshot review choices before asynchronous PNG decoding can yield.
    let mapping = options.mapping;
    if (mapping !== undefined) {
      if (importValueKinds.get(mapping) === "mapping") {
        mapping = mapping.mappings;
      }
      if (!Array.isArray(mapping)) {
        fail("invalidMapping");
      }
      mapping = checked("invalidMapping", () =>
        mapping.map((m) => ({ sourceColor: ownColor(m.sourceColor), targetIndex: m.targetIndex })),
      );
    }
    let context;
    if (canvas !== undefined) {
      const Canvas = canvas?.ownerDocument?.defaultView?.HTMLCanvasElement;
      if (!Canvas || !(canvas instanceof Canvas)) {
        fail("invalidCanvas");
      }
      context = checked("contextUnavailable", () =>
        canvas.getContext("2d", { willReadFrequently: false }),
      );
      if (!context) {
        fail("contextUnavailable");
      }
    }
    if (typeof document === "undefined" || !document.createElement) {
      fail("browserUnavailable");
    }
    const kind = importValueKinds.get(input);
    let accepted;
    if (kind === "accepted") {
      if (mapping !== undefined) {
        fail("invalidMapping", { reason: "acceptedInputAlreadyMapped" });
      }
      accepted = input;
    } else {
      let prepared;
      if (kind === "prepared") {
        prepared = input;
      } else if (kind === "decoded" || (input && typeof input === "object" && "rgba" in input)) {
        prepared = checked("invalidInput", () =>
          prepareImageImport(input, { limits, diagnosticColorLimit }),
        );
      } else if (
        (typeof Blob !== "undefined" && input instanceof Blob) ||
        input instanceof Uint8Array ||
        input instanceof ArrayBuffer
      ) {
        prepared = await preparePNG(input, { signal, limits, diagnosticColorLimit });
      } else {
        fail("invalidInput");
      }
      checkAbort(signal);
      accepted = prepared.accept(mapping);
    }
    // Yield once for decoded/reviewed inputs too, so immediate cancellation has
    // the same no-commit behavior as asynchronous PNG preparation.
    await Promise.resolve();
    checkAbort(signal);
    const image = accepted.indexedImage;
    validateLimits(image.width, image.height, limits);
    // Render completely offscreen. Invalid input/output and decoder/render failures
    // must leave the supplied canvas's dimensions, pixels, and drawing state alone.
    stage = document.createElement("canvas");
    renderer = createColodoreRenderer({ canvas: stage });
    renderer.render(image, { settings, output });
    if (canvas !== undefined) {
      const pixels = stage.getContext("2d").getImageData(0, 0, stage.width, stage.height);
      checkAbort(signal);
      canvas.width = stage.width;
      canvas.height = stage.height;
      context.putImageData(pixels, 0, 0);
    } else {
      checkAbort(signal);
    }
    succeeded = true;
    return canvas ?? stage;
  } catch (error) {
    if (error instanceof C64ImportError) {
      throw error;
    }
    fail("renderFailed", {}, error);
  } finally {
    renderer?.dispose();
    // The new successful output belongs to the caller; every other staging
    // surface is scratch and must release its backing storage.
    if (stage && (!succeeded || suppliedOutput)) {
      stage.width = 0;
      stage.height = 0;
    }
  }
}
