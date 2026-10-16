// Owns prepared images, rendered frame caches, and the laced playback clock.
import { normalizeSettings, outputDimensions, DEFAULT_OUTPUT } from "./contract.js";
import { createColodoreRenderer, renderPixelFrame } from "./renderer.js";
import { preparePNG, encodeIndexedPNG, encodeRenderedPNG } from "./png.js";
import { prepareImageImport, createPaletteMappingState, C64ImportError } from "./import.js";
import { importValueKinds, validateLimits, ownColor } from "./import/shared.js";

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
  withControllerError("invalidOutput", () => outputDimensions(value, { width: 1, height: 1 }));
  return value;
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

export function createColodoreDisplay(options = {}) {
  validateOptions(options, [
    "canvas",
    "settings",
    "output",
    "mode",
    "aspectCorrection",
    "playing",
    "phaseDurationMilliseconds",
  ]);
  let settings = withControllerError("invalidSettings", () => normalizeSettings(options.settings));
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
  const renderCanvas = document.createElement("canvas");
  renderCanvas.width = renderCanvas.height = 0;
  const events = new EventTarget();
  let source = null,
    frame = null,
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

  function renderFrame(
    candidate,
    nextSettings,
    nextOutput,
    nextMode,
    nextPhase,
    nextAspectCorrection = aspectCorrection,
  ) {
    const key = candidate.kind === "related" && nextMode === "display" ? nextPhase : "intent";
    if (nextMode === "pixels") {
      return withControllerError("renderFailed", () =>
        renderPixelFrame(candidate.images.intent, {
          output: nextOutput,
          settings: nextSettings,
          aspectCorrection: nextAspectCorrection,
          transparentPixels: candidate.values.intent.transparentPixelMask,
        }),
      );
    }
    const frameKey = JSON.stringify([nextSettings, nextOutput, nextAspectCorrection]);
    if (candidate.frameKey === frameKey && candidate.displayFrames[key]) {
      return candidate.displayFrames[key];
    }
    const rendered = withControllerError("renderFailed", () => {
      // Retain imported indices, but begin a fresh Canvas pipeline per draw.
      // A retained Chromium core can diverge from a fresh render after parameter
      // changes. Keep this managed API identical to the one-shot path instead.
      const renderer = createColodoreRenderer({ canvas: renderCanvas });
      try {
        renderer.render(candidate.images[key], {
          settings: nextSettings,
          output: nextOutput,
          aspectCorrection: nextAspectCorrection,
        });
        return renderer.readback();
      } finally {
        renderer.dispose();
        renderCanvas.width = renderCanvas.height = 0;
      }
    });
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

  function commit(next) {
    const pixels = context.createImageData(next.width, next.height);
    pixels.data.set(next.rgba);
    canvas.width = next.width;
    canvas.height = next.height;
    context.putImageData(pixels, 0, 0);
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
        const next = renderFrame(source, settings, output, mode, nextPhase);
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
      const next = renderFrame(candidate, settings, output, mode, "phaseA");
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

  function applyParameters(
    nextSettings,
    nextOutput,
    nextMode,
    reason,
    nextAspectCorrection = aspectCorrection,
  ) {
    requireActive();
    if (
      nextOutput === output &&
      nextMode === mode &&
      nextAspectCorrection === aspectCorrection &&
      Object.keys(settings).every((key) => settings[key] === nextSettings[key])
    ) {
      return canvas;
    }
    const next =
      source &&
      renderFrame(source, nextSettings, nextOutput, nextMode, phase, nextAspectCorrection);
    if (next) {
      withControllerError("renderFailed", () => commit(next));
    }
    const changedMode = mode !== nextMode;
    settings = nextSettings;
    output = nextOutput;
    mode = nextMode;
    aspectCorrection = nextAspectCorrection;
    if (changedMode) {
      restartLoop();
    }
    if (next) {
      emit("render", { reason });
    }
    emit("statechange");
    return canvas;
  }

  function updateSettings(patch) {
    requireActive();
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw controllerError("invalidSettings");
    }
    const next = withControllerError("invalidSettings", () =>
      normalizeSettings({ ...settings, ...patch }),
    );
    return applyParameters(next, output, mode, "settings");
  }

  function resetSettings() {
    requireActive();
    return applyParameters(normalizeSettings(), output, mode, "settings");
  }

  function setOutput(value) {
    requireActive();
    return applyParameters(settings, validateOutput(value), mode, "output");
  }

  function setMode(value) {
    requireActive();
    return applyParameters(settings, output, validateMode(value), "mode");
  }

  function setAspectCorrection(value) {
    requireActive();
    return applyParameters(
      settings,
      output,
      mode,
      "aspectCorrection",
      validateAspectCorrection(value),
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
    renderCanvas.width = renderCanvas.height = 0;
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
    setImage,
    updateSettings,
    resetSettings,
    setOutput,
    setMode,
    setAspectCorrection,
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
