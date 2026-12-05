// Owns prepared images, rendered frame caches, and the laced playback clock.
import { validateOutput as validateOutputName, validateDimensions, DEFAULT_OUTPUT } from "./contract.js";
import { renderPixels } from "./pixels.js";
import { normalizeDisplaySettings, viceResourceSettings } from "./vice/settings.js";
import { renderVICEAcceleratedDisplay, renderVICEDisplay, viceOutputDimensions } from "./vice/renderer.js";
import { createVICEPalette } from "./vice/palette.js";
import { preparePNG, encodeIndexedPNG, encodeRenderedPNG } from "./png.js";
import { prepareImageImport, createPaletteMappingState, C64ImportError } from "./import.js";
import { importValueKinds, validateLimits, ownColor, DEFAULT_IMPORT_LIMITS } from "./import/shared.js";

function controllerError(code, details = {}, cause) {
  const error = new C64ImportError("controller", code, details);
  if (cause !== undefined) {
    error.cause = cause;
  }
  return error;
}

function withControllerError(code, operation) {
  try {
    return operation();
  } catch (error) {
    throw error instanceof C64ImportError ? error : controllerError(code, {}, error);
  }
}

function validateOptions(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw controllerError("invalidOptions");
  }
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) {
      throw controllerError("invalidOptions", { key });
    }
  }
}

function validateOutput(value) {
  return withControllerError("invalidOutput", () => validateOutputName(value));
}

// The sixteen colors VICE draws with its CRT filter off for the settings, which Pixels mode uses.
export function displayPalette(settings) {
  return createVICEPalette(viceResourceSettings(settings, settings.chipRevision));
}

function validateMode(value) {
  if (!["pixels", "display"].includes(value)) {
    throw controllerError("invalidMode");
  }
  return value;
}

function validateAspectCorrection(value) {
  if (typeof value !== "boolean") {
    throw controllerError("invalidAspectCorrection");
  }
  return value;
}

// Device pixels per CSS pixel that VICE's Display frames are drawn at.
function validateDeviceScale(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw controllerError("invalidDeviceScale");
  }
  return value;
}

function validatePhaseDuration(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
    throw controllerError("invalidPhaseDuration");
  }
  return value;
}

function snapshotMapping(mapping) {
  if (mapping === undefined) {
    return undefined;
  }
  if (importValueKinds.get(mapping) === "mapping") {
    mapping = mapping.mappings;
  }
  if (!Array.isArray(mapping)) {
    throw controllerError("invalidMapping");
  }
  return withControllerError("invalidMapping", () =>
    mapping.map((m) => ({ sourceColor: ownColor(m.sourceColor), targetIndex: m.targetIndex })),
  );
}

function normalizeSourceOptions(options) {
  validateOptions(options, ["mapping", "signal", "limits", "diagnosticColorLimit"]);
  const { signal, diagnosticColorLimit = 256 } = options;
  if (
    signal !== undefined &&
    (!signal ||
      typeof signal.aborted !== "boolean" ||
      typeof signal.addEventListener !== "function" ||
      typeof signal.removeEventListener !== "function")
  ) {
    throw controllerError("invalidSignal");
  }
  if (signal?.aborted) {
    throw controllerError("aborted");
  }
  validateLimits(1, 1, options.limits);
  if (!Number.isSafeInteger(diagnosticColorLimit) || diagnosticColorLimit < 16) {
    throw controllerError("invalidOptions", { key: "diagnosticColorLimit" });
  }
  return {
    signal,
    mapping: snapshotMapping(options.mapping),
    limits: options.limits === undefined ? undefined : { ...options.limits },
    diagnosticColorLimit,
  };
}

async function acceptSource(input, { mapping, limits, diagnosticColorLimit }, signal) {
  const kind = importValueKinds.get(input);
  let accepted,
    related = false;
  if (kind === "accepted" || kind === "relatedAccepted") {
    if (mapping !== undefined) {
      throw controllerError("invalidMapping", { reason: "acceptedInputAlreadyMapped" });
    }
    accepted = input;
    related = kind === "relatedAccepted";
  } else if (kind === "relatedPrepared") {
    const state =
      mapping === undefined
        ? undefined
        : createPaletteMappingState({ sourceColors: input.intent.sourceColors, mappings: mapping });
    accepted = input.accept(state);
    related = true;
  } else {
    let prepared;
    if (kind === "prepared") {
      prepared = input;
    } else if (kind === "decoded" || (input && typeof input === "object" && "rgba" in input)) {
      prepared = withControllerError("invalidInput", () =>
        prepareImageImport(input, { limits, diagnosticColorLimit }),
      );
    } else if (
      (typeof Blob !== "undefined" && input instanceof Blob) ||
      input instanceof Uint8Array ||
      input instanceof ArrayBuffer
    ) {
      prepared = await preparePNG(input, { signal, limits, diagnosticColorLimit });
    } else {
      throw controllerError("invalidInput");
    }
    accepted = prepared.accept(mapping);
  }
  const values = related
    ? { intent: accepted.intent, phaseA: accepted.phaseA, phaseB: accepted.phaseB }
    : { intent: accepted };
  const images = {};
  for (const [key, value] of Object.entries(values)) {
    const image = value.indexedImage;
    validateLimits(image.width, image.height, limits);
    images[key] = image;
  }
  return { kind: related ? "related" : "still", values, images, frameKey: null, displayFrames: {} };
}

export function createDisplayController(options = {}) {
  validateOptions(options, [
    "canvas",
    "settings",
    "output",
    "mode",
    "aspectCorrection",
    "playing",
    "phaseDurationMilliseconds",
    "deviceScale",
    "webgl",
  ]);
  // VICE's settings in its dialog units and the chip revision.
  let settings = withControllerError("invalidSettings", () => normalizeDisplaySettings(options.settings));
  let output = validateOutput(options.output === undefined ? DEFAULT_OUTPUT : options.output);
  let mode = validateMode(options.mode === undefined ? "display" : options.mode);
  let aspectCorrection = validateAspectCorrection(
    options.aspectCorrection === undefined ? true : options.aspectCorrection,
  );
  let playing = options.playing === undefined ? true : options.playing;
  if (typeof playing !== "boolean") {
    throw controllerError("invalidPlaying");
  }
  let phaseDurationMilliseconds = validatePhaseDuration(
    options.phaseDurationMilliseconds === undefined ? 20 : options.phaseDurationMilliseconds,
  );
  // VICE filters its frame directly into device pixels, so its Display frames draw the canvas at this many pixels
  // per CSS pixel; readback and export keep one pixel per CSS pixel. Pixels mode ignores it.
  let deviceScale = validateDeviceScale(options.deviceScale === undefined ? 1 : options.deviceScale);
  // VICE's Display frames draw with WebGL where the page has it, and on the CPU otherwise; false keeps them on the CPU.
  const webgl = options.webgl === undefined ? true : options.webgl;
  if (typeof webgl !== "boolean") {
    throw controllerError("invalidOptions", { key: "webgl" });
  }
  if (typeof document === "undefined" || !document.createElement) {
    throw controllerError("browserUnavailable");
  }
  const canvas = options.canvas === undefined ? document.createElement("canvas") : options.canvas;
  const Canvas = canvas?.ownerDocument?.defaultView?.HTMLCanvasElement;
  if (!Canvas || !(canvas instanceof Canvas)) {
    throw controllerError("invalidCanvas");
  }
  const context = withControllerError("contextUnavailable", () =>
    canvas.getContext("2d", { willReadFrequently: false }),
  );
  if (!context) {
    throw controllerError("contextUnavailable");
  }
  const clock = canvas.ownerDocument.defaultView;
  if (!clock?.requestAnimationFrame || !clock.cancelAnimationFrame) {
    throw controllerError("browserUnavailable");
  }
  const events = new EventTarget();
  let source = null,
    frame = null,
    accelerated = false,
    phase = "phaseA",
    disposed = false;
  let revision = 0,
    pending = null,
    animation = null,
    epoch = 0;

  const requireActive = () => {
    if (disposed) {
      throw controllerError("disposed");
    }
  };

  const currentFrameName = () =>
    source?.kind === "related" && mode === "display" ? phase : "intent";

  const shouldAnimate = () =>
    !disposed && source?.kind === "related" && mode === "display" && playing;

  const state = () =>
    Object.freeze({
      hasImage: source !== null,
      sourceKind: source?.kind ?? null,
      settings,
      output,
      mode,
      aspectCorrection,
      playing,
      phase: source?.kind === "related" && mode === "display" ? phase : null,
      phaseDurationMilliseconds,
      loading: pending !== null,
      animating: animation !== null,
      accelerated,
      disposed,
    });

  function emit(type, detail = {}) {
    events.dispatchEvent(
      new CustomEvent(type, { detail: Object.freeze({ ...detail, state: state() }) }),
    );
  }

  function cancelLoop() {
    if (animation !== null) {
      clock.cancelAnimationFrame(animation);
    }
    animation = null;
  }

  function scheduleLoop() {
    if (shouldAnimate() && animation === null) {
      animation = clock.requestAnimationFrame(advancePlayback);
    }
  }

  function restartLoop() {
    cancelLoop();
    epoch = clock.performance.now();
    scheduleLoop();
  }

  // The current display parameters; changes build a modified copy.
  const parameters = () => ({ settings, output, mode, aspectCorrection, deviceScale });

  // The device scale a VICE frame draws at: the requested one while its canvas stays within the output limits,
  // otherwise one pixel per CSS pixel, which the browser enlarges.
  function viceDeviceScale(image, next) {
    if (next.deviceScale === 1) {
      return 1;
    }
    const { width, height } = viceOutputDimensions(next.output, image, next.aspectCorrection);
    const limits = DEFAULT_IMPORT_LIMITS;
    const deviceWidth = width * next.deviceScale,
      deviceHeight = height * next.deviceScale;
    return deviceWidth <= limits.maximumDimension &&
      deviceHeight <= limits.maximumDimension &&
      deviceWidth * deviceHeight <= limits.maximumPixelCount
      ? next.deviceScale
      : 1;
  }

  // VICE's window for an image at the output, which both modes draw at; it must fit the canvas limits.
  function windowSize(image, next) {
    const size = viceOutputDimensions(next.output, image, next.aspectCorrection);
    validateDimensions(size.width, size.height);
    return size;
  }

  // Sharp pixels through VICE's CRT-off palette at VICE's window size.
  function renderPixelMode(candidate, next) {
    const image = candidate.images.intent;
    const size = windowSize(image, next);
    return renderPixels(image, {
      palette: displayPalette(next.settings),
      ...size,
      transparentPixels: candidate.values.intent.transparentPixelMask,
    });
  }

  function renderDisplayMode(image, next) {
    windowSize(image, next);
    const options = {
      settings: next.settings,
      chipRevision: next.settings.chipRevision,
      output: next.output,
      aspectCorrection: next.aspectCorrection,
      deviceScale: viceDeviceScale(image, next),
    };
    return (webgl && renderVICEAcceleratedDisplay(image, options)) || renderVICEDisplay(image, options);
  }

  // The key of a display frame: everything its pixels depend on.
  function displayFrameKey(next) {
    return JSON.stringify([next.settings, next.deviceScale, next.output, next.aspectCorrection]);
  }

  function renderFrame(candidate, next, nextPhase) {
    const key = candidate.kind === "related" && next.mode === "display" ? nextPhase : "intent";
    if (next.mode === "pixels") {
      return withControllerError("renderFailed", () => renderPixelMode(candidate, next));
    }
    const frameKey = displayFrameKey(next);
    if (candidate.frameKey === frameKey && candidate.displayFrames[key]) {
      return candidate.displayFrames[key];
    }
    const rendered = withControllerError("renderFailed", () =>
      renderDisplayMode(candidate.images[key], next),
    );
    // Cache at most one still frame or the two related phases for one parameter
    // set. A failed draw preserves the prior cache and visible frame. Playback
    // reuses these owned pixels; controls invalidate them after a valid draw.
    if (candidate.frameKey !== frameKey) {
      candidate.frameKey = frameKey;
      candidate.displayFrames = {};
    }
    candidate.displayFrames[key] = rendered;
    return rendered;
  }

  // Draws a frame: its device pixels when it has them, otherwise its pixels one to one. A WebGL frame draws itself,
  // falling back to the CPU's pixels when WebGL can't.
  function commit(next) {
    const drawn = next.device ?? next;
    let pixels = null;
    if (!drawn.draw) {
      pixels = context.createImageData(drawn.width, drawn.height);
      pixels.data.set(drawn.rgba);
    }
    canvas.width = drawn.width;
    canvas.height = drawn.height;
    if (pixels) {
      context.putImageData(pixels, 0, 0);
      accelerated = false;
    } else {
      accelerated = drawn.draw(context);
    }
    frame = next;
  }

  function advancePlayback(timestamp) {
    animation = null;
    if (!shouldAnimate()) {
      return;
    }
    try {
      const elapsed = Math.max(0, timestamp - epoch),
        steps = Math.floor(elapsed / phaseDurationMilliseconds);
      if (steps > 0) {
        epoch += steps * phaseDurationMilliseconds;
      }
      if (steps % 2 === 1) {
        const nextPhase = phase === "phaseA" ? "phaseB" : "phaseA";
        const next = renderFrame(source, parameters(), nextPhase);
        commit(next);
        phase = nextPhase;
        scheduleLoop();
        emit("render", { reason: "phase" });
      } else {
        scheduleLoop();
      }
    } catch (error) {
      playing = false;
      cancelLoop();
      emit("statechange");
      emit("error", {
        error: error instanceof C64ImportError ? error : controllerError("renderFailed", {}, error),
      });
    }
  }

  function requireCurrentRequest(request) {
    requireActive();
    if (request.id !== revision) {
      throw controllerError("superseded");
    }
    if (request.abort.signal.aborted) {
      throw controllerError("aborted");
    }
  }

  async function setImage(input, options = {}) {
    requireActive();
    const sourceParameters = normalizeSourceOptions(options);
    const previous = pending;
    const request = { id: ++revision, abort: new AbortController() };
    pending = request;
    previous?.abort.abort();

    const abort = () => request.abort.abort();

    sourceParameters.signal?.addEventListener("abort", abort, { once: true });
    // Old accepted output and playback remain valid during preparation.
    emit("statechange");
    try {
      requireCurrentRequest(request);
      const candidate = await acceptSource(input, sourceParameters, request.abort.signal);
      requireCurrentRequest(request);
      const next = renderFrame(candidate, parameters(), "phaseA");
      requireCurrentRequest(request);
      commit(next);
      source = candidate;
      phase = "phaseA";
      pending = null;
      restartLoop();
      emit("render", { reason: "source" });
      emit("statechange");
      return canvas;
    } catch (error) {
      if (disposed) {
        throw controllerError("disposed");
      }
      if (request.id !== revision) {
        throw controllerError("superseded");
      }
      if (request.abort.signal.aborted) {
        throw controllerError("aborted");
      }
      throw error instanceof C64ImportError ? error : controllerError("renderFailed", {}, error);
    } finally {
      sourceParameters.signal?.removeEventListener("abort", abort);
      if (pending === request) {
        pending = null;
        emit("statechange");
      }
    }
  }

  const sameValues = (a, b) => Object.keys(a).every((key) => a[key] === b[key]);

  // Whether the visible frame depends on a change. Pixels mode draws one pixel per CSS pixel, so a device scale
  // change redraws only Display mode.
  function changesOutput(next) {
    return (
      next.output !== output ||
      next.mode !== mode ||
      next.aspectCorrection !== aspectCorrection ||
      !sameValues(settings, next.settings) ||
      (next.mode === "display" && next.deviceScale !== deviceScale)
    );
  }

  function applyParameters(changes, reason) {
    requireActive();
    const next = { ...parameters(), ...changes };
    if (!changesOutput(next) && next.deviceScale === deviceScale) {
      return canvas;
    }
    const rendered = source && changesOutput(next) ? renderFrame(source, next, phase) : null;
    if (rendered) {
      withControllerError("renderFailed", () => commit(rendered));
    }
    const changedMode = mode !== next.mode;
    ({ settings, output, mode, aspectCorrection, deviceScale } = next);
    if (changedMode) {
      restartLoop();
    }
    if (rendered) {
      emit("render", { reason });
    }
    emit("statechange");
    return canvas;
  }

  function requirePatch(patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw controllerError("invalidSettings");
    }
    return patch;
  }

  function updateSettings(patch) {
    requireActive();
    requirePatch(patch);
    const next = withControllerError("invalidSettings", () =>
      normalizeDisplaySettings({ ...settings, ...patch }),
    );
    return applyParameters({ settings: next }, "settings");
  }

  // Replaces the settings in one change, restoring omitted fields to defaults.
  function replaceSettings(value = {}) {
    requireActive();
    requirePatch(value);
    const next = withControllerError("invalidSettings", () => normalizeDisplaySettings(value));
    return applyParameters({ settings: next }, "settings");
  }

  function resetSettings() {
    requireActive();
    return applyParameters({ settings: normalizeDisplaySettings() }, "settings");
  }

  function setOutput(value) {
    requireActive();
    return applyParameters({ output: validateOutput(value) }, "output");
  }

  function setMode(value) {
    requireActive();
    return applyParameters({ mode: validateMode(value) }, "mode");
  }

  function setDeviceScale(value) {
    requireActive();
    return applyParameters({ deviceScale: validateDeviceScale(value) }, "devicePixelRatio");
  }

  function setAspectCorrection(value) {
    requireActive();
    return applyParameters(
      { aspectCorrection: validateAspectCorrection(value) },
      "aspectCorrection",
    );
  }

  function play() {
    requireActive();
    if (!playing) {
      playing = true;
      restartLoop();
      emit("statechange");
    }
  }

  function pause() {
    requireActive();
    if (playing) {
      playing = false;
      cancelLoop();
      emit("statechange");
    }
  }

  function setPhaseDuration(value) {
    requireActive();
    phaseDurationMilliseconds = validatePhaseDuration(value);
    restartLoop();
    emit("statechange");
  }

  function readback() {
    requireActive();
    if (!frame) {
      throw controllerError("noImage");
    }
    return { width: frame.width, height: frame.height, rgba: new Uint8ClampedArray(frame.rgba) };
  }

  function exportIndexedPNG(options = {}) {
    requireActive();
    if (!source) {
      throw controllerError("noImage");
    }
    return encodeIndexedPNG(source.values[currentFrameName()], options);
  }

  function exportRenderedPNG(options = {}) {
    return encodeRenderedPNG(readback(), options);
  }

  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    playing = false;
    revision++;
    pending?.abort.abort();
    pending = null;
    cancelLoop();
    source = null;
    frame = null;
    emit("statechange");
  }

  return Object.freeze({
    get canvas() {
      return canvas;
    },
    get state() {
      return state();
    },
    // The visible frame's size in CSS pixels, which readback and export report, or null without one. The canvas
    // holds more pixels when a VICE frame is drawn at a device scale above one.
    get frameSize() {
      return frame ? { width: frame.width, height: frame.height } : null;
    },
    get sourceSize() {
      const image = source?.images.intent;
      return image ? { width: image.width, height: image.height } : null;
    },
    // The visible image's own color for each of the 16 indices it is drawn with, or null for an index it does not
    // use; null without an image. A laced pair's phases and intent share one mapping, so they agree on each index.
    get sourcePalette() {
      if (!source) {
        return null;
      }
      const palette = Array(16).fill(null);
      for (const value of Object.values(source.values)) {
        for (const { sourceColor, targetIndex } of value.acceptedMappings) {
          palette[targetIndex] ??= Uint8ClampedArray.of(sourceColor.r, sourceColor.g, sourceColor.b);
        }
      }
      return palette;
    },
    setImage,
    updateSettings,
    replaceSettings,
    resetSettings,
    setOutput,
    setMode,
    setAspectCorrection,
    setDeviceScale,
    play,
    pause,
    setPhaseDuration,
    readback,
    exportIndexedPNG,
    exportRenderedPNG,
    dispose,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
}
