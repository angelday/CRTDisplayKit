// Owns prepared pictures, rendered frame caches, and the playback clock of laced pairs and animations.
import { validateOutput as validateOutputName, validateDimensions, DEFAULT_OUTPUT } from "./contract.js";
import { renderPixels, renderRGBPixels } from "./pixels.js";
import { normalizeDisplaySettings, viceSettings, crtGeomDeluxeSettings } from "./settings.js";
import { viceResourceSettings } from "./vice/settings.js";
import { renderVICEAcceleratedDisplay, renderVICEDisplay } from "./vice/renderer.js";
import { createVICEPalette } from "./vice/palette.js";
import { crtGeomDeluxeDisplayPalette, renderCRTGeomDeluxeDisplay } from "./crt-geom-deluxe/renderer.js";
import { renderCRTGeomDeluxeWebGLDisplay } from "./crt-geom-deluxe/webgl.js";
import { colorAdjustment } from "./crt-geom-deluxe/parameters.js";
import { DEFAULT_PIXEL_ASPECT, activePixelAspect, outputGeometry, pixelAspectValue } from "./geometry.js";
import { preparePicture, pictureValues, PICTURE_KINDS } from "./picture.js";
import { prepareImageFile, animationValues } from "./animation.js";
import { createPaletteMappingState, hasC64Colors, C64ImportError } from "./import.js";
import { importValueKinds, validateLimits, ownColor, colorKey, DEFAULT_IMPORT_LIMITS } from "./import/shared.js";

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

// The renderer choice: VICE for C64 art and CRT-Geom Deluxe for any other picture, or either for both.
export const RENDERERS = Object.freeze(["auto", "vice", "crt-geom-deluxe"]);
export const DEFAULT_RENDERER = "auto";

// The renderer that draws a kind of picture, "c64" or "rgb", for a choice.
export function activeRenderer(renderer, pictureKind) {
  return renderer !== "auto" ? renderer : pictureKind === "rgb" ? "crt-geom-deluxe" : "vice";
}

// The sixteen colors a renderer draws C64 indices in without its CRT effects for the settings, which Pixels mode
// uses: VICE's with its CRT filter off, or the canonical palette through CRT-Geom Deluxe's color sliders.
export function displayPalette(settings, renderer = "vice") {
  if (renderer === "crt-geom-deluxe") {
    return crtGeomDeluxeDisplayPalette(crtGeomDeluxeSettings(settings)).map(({ r, g, b }) => Uint8ClampedArray.of(r, g, b));
  }
  return createVICEPalette(viceResourceSettings(settings, settings.chipRevision));
}

function validateMode(value) {
  if (!["pixels", "display"].includes(value)) {
    throw controllerError("invalidMode");
  }
  return value;
}

function validateRenderer(value) {
  if (!RENDERERS.includes(value)) {
    throw controllerError("invalidRenderer");
  }
  return value;
}

// "auto", a pixel aspect preset's name, or a number, kept as given.
function validatePixelAspect(value) {
  withControllerError("invalidPixelAspect", () => pixelAspectValue(value));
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
  validateOptions(options, ["kind", "mapping", "signal", "limits", "diagnosticColorLimit"]);
  const { kind, signal, diagnosticColorLimit = 256 } = options;
  if (kind !== undefined && !PICTURE_KINDS.includes(kind)) {
    throw controllerError("invalidOptions", { key: "kind" });
  }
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
    kind,
    signal,
    mapping: snapshotMapping(options.mapping),
    limits: options.limits === undefined ? undefined : { ...options.limits },
    diagnosticColorLimit,
  };
}

// A picture in its own colors: its premultiplied bytes, which the renderers draw, and its straight bytes, which Pixels
// mode shows.
function rgbSource(picture, { mapping, limits }) {
  if (mapping !== undefined) {
    throw controllerError("invalidMapping", { reason: "notC64Art" });
  }
  const { width, height, straight, premultiplied } = pictureValues(picture);
  validateLimits(width, height, limits);
  return {
    kind: "still",
    pictureKind: "rgb",
    hasC64Colors: null,
    values: {},
    images: { intent: Object.freeze({ width, height, rgba: premultiplied }) },
    straight: Object.freeze({ width, height, rgba: straight }),
    frameKey: null,
    displayFrames: new Map(),
  };
}

// An animation: each frame's images, accepted with one mapping when it is C64 art, and the time each frame shows. A
// caller's mapping covers the colors of every frame.
function animationSource(animation, { mapping, limits }) {
  const { width, height } = animation;
  validateLimits(width, height, limits);
  let targets = null;
  if (animation.kind === "rgb") {
    if (mapping !== undefined) {
      throw controllerError("invalidMapping", { reason: "notC64Art" });
    }
  } else if (mapping !== undefined) {
    const state = createPaletteMappingState({ sourceColors: animationValues(animation).sourceColors, mappings: mapping });
    targets = new Map(state.mappings.map((m) => [colorKey(m.sourceColor), m.targetIndex]));
  }
  const frames = animation.frames.map(({ picture }) => {
    if (picture.kind === "rgb") {
      const { straight, premultiplied } = pictureValues(picture);
      return {
        values: {},
        images: { intent: Object.freeze({ width, height, rgba: premultiplied }) },
        straight: Object.freeze({ width, height, rgba: straight }),
      };
    }
    const prepared = picture.preparedImport;
    const accepted = prepared.accept(
      targets
        ? prepared.sourceColors.map((sourceColor) => ({ sourceColor, targetIndex: targets.get(colorKey(sourceColor)) }))
        : undefined,
    );
    return { values: { intent: accepted }, images: { intent: accepted.indexedImage } };
  });
  const durations = animation.frames.map((frame) => frame.durationMilliseconds);
  return {
    kind: "animation",
    pictureKind: animation.kind,
    hasC64Colors: animation.hasC64Colors,
    frames,
    durations,
    cycle: durations.reduce((sum, duration) => sum + duration, 0),
    iterations: animation.iterations,
    frameKey: null,
    displayFrames: new Map(),
  };
}

// What a source shows at a playback position: an animation's frame, or the source itself.
function shownAt(candidate, position) {
  return candidate.kind === "animation" ? candidate.frames[position] : candidate;
}

// The display frames an animation keeps for later plays: the most recently shown, within this many bytes of pixels.
const ANIMATION_CACHE_BYTES = 134_217_728;

// A display frame's bytes, with its device pixels where it has them. A WebGL frame holds far less until it is read, so
// this bounds the CPU's frames and overstates WebGL's.
function displayFrameBytes(rendered) {
  return 4 * (rendered.width * rendered.height + (rendered.device ? rendered.device.width * rendered.device.height : 0));
}

async function acceptSource(input, { kind: pictureKind, mapping, limits, diagnosticColorLimit }, signal) {
  let kind = importValueKinds.get(input);
  let accepted,
    related = false;
  if (!["picture", "animation", "prepared", "accepted", "relatedAccepted", "relatedPrepared"].includes(kind)) {
    // Decoded or encoded pictures are the kind the caller names, or else C64 art when they are and in their own colors
    // otherwise; a GIF is an animation.
    if (kind === "decoded" || (input && typeof input === "object" && "rgba" in input)) {
      input = withControllerError("invalidInput", () => preparePicture(input, { kind: pictureKind, limits, diagnosticColorLimit }));
    } else if (
      (typeof Blob !== "undefined" && input instanceof Blob) ||
      input instanceof Uint8Array ||
      input instanceof ArrayBuffer
    ) {
      input = await prepareImageFile(input, { kind: pictureKind, signal, limits, diagnosticColorLimit });
    } else {
      throw controllerError("invalidInput");
    }
    kind = importValueKinds.get(input);
  } else if (pictureKind !== undefined && pictureKind !== (["picture", "animation"].includes(kind) ? input.kind : "c64")) {
    // A prepared picture has its kind already.
    throw controllerError("invalidOptions", { key: "kind", reason: "preparedAsOtherKind" });
  }
  if (kind === "animation") {
    // A single frame is a still.
    if (input.frames.length > 1) {
      return animationSource(input, { mapping, limits });
    }
    input = input.frames[0].picture;
    kind = "picture";
  }
  if (kind === "picture") {
    if (input.kind === "rgb") {
      return rgbSource(input, { mapping, limits });
    }
    input = input.preparedImport;
    kind = "prepared";
  }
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
    accepted = input.accept(mapping);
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
  return {
    kind: related ? "related" : "still",
    pictureKind: "c64",
    hasC64Colors: Object.values(values).every((value) => hasC64Colors(value.preparedImport)),
    values,
    images,
    frameKey: null,
    displayFrames: new Map(),
  };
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
    "renderer",
    "pixelAspect",
  ]);
  // VICE's settings in its dialog units, the chip revision, and CRT-Geom Deluxe's settings in MAME's units.
  let settings = withControllerError("invalidSettings", () => normalizeDisplaySettings(options.settings));
  let renderer = validateRenderer(options.renderer === undefined ? DEFAULT_RENDERER : options.renderer);
  // "auto" draws C64 art with the PAL C64's pixels and other pictures with square ones.
  let pixelAspect = validatePixelAspect(options.pixelAspect === undefined ? DEFAULT_PIXEL_ASPECT : options.pixelAspect);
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
  // Both renderers filter directly into device pixels, so their Display frames draw the canvas at this many pixels
  // per CSS pixel; readback and export keep one pixel per CSS pixel. Pixels mode ignores it.
  let deviceScale = validateDeviceScale(options.deviceScale === undefined ? 1 : options.deviceScale);
  // Display frames draw with WebGL where the page has it, and on the CPU otherwise; false keeps them on the CPU.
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
  // An animation's shown frame, the plays it has completed, and whether a finite one has ended on its last frame.
  let frameIndex = 0,
    plays = 0,
    ended = false;
  let revision = 0,
    pending = null,
    animation = null,
    epoch = 0;

  const requireActive = () => {
    if (disposed) {
      throw controllerError("disposed");
    }
  };

  // A laced pair plays in Display mode; an animation plays in both modes until a finite one ends.
  const shouldAnimate = () =>
    !disposed &&
    playing &&
    ((source?.kind === "related" && mode === "display") || (source?.kind === "animation" && !ended));

  // The shown playback position: an animation's frame index, or a laced pair's phase.
  const position = () => (source?.kind === "animation" ? frameIndex : phase);

  const state = () =>
    Object.freeze({
      hasImage: source !== null,
      sourceKind: source?.kind ?? null,
      pictureKind: source?.pictureKind ?? null,
      hasC64Colors: source?.hasC64Colors ?? null,
      renderer,
      activeRenderer: source ? activeRenderer(renderer, source.pictureKind) : null,
      pixelAspect,
      activePixelAspect: source ? activePixelAspect(pixelAspect, source.pictureKind) : null,
      settings,
      output,
      mode,
      aspectCorrection,
      playing,
      phase: source?.kind === "related" && mode === "display" ? phase : null,
      phaseDurationMilliseconds,
      frameIndex: source?.kind === "animation" ? frameIndex : null,
      frameCount: source?.kind === "animation" ? source.frames.length : null,
      ended: source?.kind === "animation" ? ended : null,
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
  const parameters = () => ({ settings, output, mode, aspectCorrection, deviceScale, renderer, pixelAspect });

  // The pixel aspect a picture is drawn with.
  const pixelAspectOf = (candidate, next) => pixelAspectValue(next.pixelAspect, candidate?.pictureKind);

  // The device scale a Display frame draws at: the requested one while its canvas stays within the output limits,
  // otherwise one pixel per CSS pixel, which the browser enlarges.
  function drawingDeviceScale({ width, height }, next) {
    if (next.deviceScale === 1) {
      return 1;
    }
    const limits = DEFAULT_IMPORT_LIMITS;
    const deviceWidth = width * next.deviceScale,
      deviceHeight = height * next.deviceScale;
    return deviceWidth <= limits.maximumDimension &&
      deviceHeight <= limits.maximumDimension &&
      deviceWidth * deviceHeight <= limits.maximumPixelCount
      ? next.deviceScale
      : 1;
  }

  // VICE's window for a picture at the output, which both modes and both renderers draw at; it must fit the canvas
  // limits.
  function windowSize(candidate, image, next) {
    const geometry = outputGeometry(next.output, image, next.aspectCorrection, pixelAspectOf(candidate, next));
    validateDimensions(geometry.width, geometry.height);
    return geometry;
  }

  // Sharp pixels at the window size: C64 indices through the drawing renderer's palette, or a picture's own colors,
  // through CRT-Geom Deluxe's color sliders when it draws them.
  function renderPixelMode(candidate, next, at) {
    const shown = shownAt(candidate, at);
    const image = shown.images.intent;
    const { width, height } = windowSize(candidate, image, next);
    const drawing = activeRenderer(next.renderer, candidate.pictureKind);
    if (candidate.pictureKind === "rgb") {
      const adjust = drawing === "crt-geom-deluxe" ? colorAdjustment(crtGeomDeluxeSettings(next.settings)) : null;
      return renderRGBPixels(shown.straight, { width, height, adjust });
    }
    return renderPixels(image, {
      palette: displayPalette(next.settings, drawing),
      width,
      height,
      transparentPixels: shown.values.intent.transparentPixelMask,
    });
  }

  function renderDisplayMode(candidate, image, next) {
    const pictureAspect = pixelAspectOf(candidate, next);
    const geometry = windowSize(candidate, image, next);
    const drawingScale = drawingDeviceScale(geometry, next);
    if (activeRenderer(next.renderer, candidate.pictureKind) === "crt-geom-deluxe") {
      const options = {
        settings: crtGeomDeluxeSettings(next.settings),
        width: geometry.width,
        height: geometry.height,
        deviceScale: drawingScale,
      };
      return (webgl && renderCRTGeomDeluxeWebGLDisplay(image, options)) || renderCRTGeomDeluxeDisplay(image, options);
    }
    const options = {
      settings: viceSettings(next.settings),
      chipRevision: next.settings.chipRevision,
      output: next.output,
      aspectCorrection: next.aspectCorrection,
      deviceScale: drawingScale,
      pixelAspect: pictureAspect,
    };
    return (webgl && renderVICEAcceleratedDisplay(image, options)) || renderVICEDisplay(image, options);
  }

  // Everything the visible frame depends on: the drawing renderer and its settings, the output, and the pixel aspect; a
  // Display frame also depends on the device scale.
  function outputKey(candidate, next) {
    const drawing = activeRenderer(next.renderer, candidate?.pictureKind);
    const relevant =
      drawing === "vice"
        ? { chipRevision: next.settings.chipRevision, ...viceSettings(next.settings) }
        : crtGeomDeluxeSettings(next.settings);
    return JSON.stringify([
      next.mode,
      next.output,
      next.aspectCorrection,
      drawing,
      relevant,
      pixelAspectOf(candidate, next),
      next.mode === "display" ? next.deviceScale : null,
    ]);
  }

  // The key of a display frame: everything its pixels depend on.
  function displayFrameKey(candidate, next) {
    return outputKey(candidate, { ...next, mode: "display" });
  }

  // Renders a source at a playback position: a laced pair's phase or an animation's frame index, which a still ignores.
  function renderFrame(candidate, next, at) {
    if (next.mode === "pixels") {
      return withControllerError("renderFailed", () => renderPixelMode(candidate, next, at));
    }
    const key = candidate.kind === "still" ? "intent" : at;
    const frameKey = displayFrameKey(candidate, next);
    const cache = candidate.displayFrames;
    if (candidate.frameKey === frameKey && cache.has(key)) {
      const cached = cache.get(key);
      // Most recently shown last.
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }
    const image = candidate.kind === "related" ? candidate.images[key] : shownAt(candidate, at).images.intent;
    const rendered = withControllerError("renderFailed", () => renderDisplayMode(candidate, image, next));
    // Cache one still frame, the two related phases, or an animation's recently shown frames within its byte budget,
    // for one parameter set. A failed draw preserves the prior cache and visible frame. Playback reuses these owned
    // pixels; controls invalidate them after a valid draw.
    if (candidate.frameKey !== frameKey) {
      candidate.frameKey = frameKey;
      candidate.displayFrames = new Map();
    }
    candidate.displayFrames.set(key, rendered);
    if (candidate.kind === "animation") {
      let bytes = 0;
      for (const cached of candidate.displayFrames.values()) {
        bytes += displayFrameBytes(cached);
      }
      for (const [oldest, cached] of candidate.displayFrames) {
        if (bytes <= ANIMATION_CACHE_BYTES || oldest === key) {
          break;
        }
        candidate.displayFrames.delete(oldest);
        bytes -= displayFrameBytes(cached);
      }
    }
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

  function advancePhases(timestamp) {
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
  }

  // Shows the frame the elapsed time reaches, skipping frames and whole plays it missed rather than catching up on them.
  // A finite animation ends on its last frame once that frame's time has passed in its last play.
  function advanceFrames(timestamp) {
    const { durations, cycle, iterations } = source;
    const last = durations.length - 1;
    let elapsed = Math.max(0, timestamp - epoch),
      index = frameIndex,
      completed = plays,
      finished = false;
    if (elapsed >= cycle) {
      // A whole play from any frame returns to it, completing one play; a finite animation keeps its last play.
      const cycles = Math.min(Math.floor(elapsed / cycle), Math.max(0, iterations - 1 - completed));
      elapsed -= cycles * cycle;
      completed += cycles;
    }
    while (elapsed >= durations[index]) {
      if (index === last && completed + 1 >= iterations) {
        finished = true;
        break;
      }
      elapsed -= durations[index];
      index = index === last ? 0 : index + 1;
      if (index === 0) {
        completed++;
      }
    }
    const changed = index !== frameIndex;
    if (changed) {
      commit(renderFrame(source, parameters(), index));
    }
    frameIndex = index;
    plays = completed;
    epoch = timestamp - elapsed;
    if (finished) {
      ended = true;
    } else {
      scheduleLoop();
    }
    if (changed) {
      emit("render", { reason: "frame" });
    }
    if (finished) {
      emit("statechange");
    }
  }

  function advancePlayback(timestamp) {
    animation = null;
    if (!shouldAnimate()) {
      return;
    }
    try {
      if (source.kind === "animation") {
        advanceFrames(timestamp);
      } else {
        advancePhases(timestamp);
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
      const next = renderFrame(candidate, parameters(), candidate.kind === "animation" ? 0 : "phaseA");
      requireCurrentRequest(request);
      commit(next);
      source = candidate;
      phase = "phaseA";
      frameIndex = 0;
      plays = 0;
      ended = false;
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

  // Whether the visible frame depends on a change: the drawing renderer's settings and the picture's own pixel
  // aspect, but not the other renderer's settings. Pixels mode draws one pixel per CSS pixel, so a device scale
  // change redraws only Display mode.
  function changesOutput(next) {
    return outputKey(source, next) !== outputKey(source, parameters());
  }

  function applyParameters(changes, reason) {
    requireActive();
    const current = parameters();
    const next = { ...current, ...changes };
    if (Object.keys(next).every((key) => (key === "settings" ? sameValues(settings, next.settings) : next[key] === current[key]))) {
      return canvas;
    }
    const rendered = source && changesOutput(next) ? renderFrame(source, next, position()) : null;
    if (rendered) {
      withControllerError("renderFailed", () => commit(rendered));
    }
    const changedMode = mode !== next.mode;
    ({ settings, output, mode, aspectCorrection, deviceScale, renderer, pixelAspect } = next);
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

  function setRenderer(value) {
    requireActive();
    return applyParameters({ renderer: validateRenderer(value) }, "renderer");
  }

  function setPixelAspect(value) {
    requireActive();
    return applyParameters({ pixelAspect: validatePixelAspect(value) }, "pixelAspect");
  }

  function setAspectCorrection(value) {
    requireActive();
    return applyParameters(
      { aspectCorrection: validateAspectCorrection(value) },
      "aspectCorrection",
    );
  }

  // Plays a paused source, or an animation that has ended again from its first frame.
  function play() {
    requireActive();
    if (source?.kind === "animation" && ended) {
      const rendered = renderFrame(source, parameters(), 0);
      withControllerError("renderFailed", () => commit(rendered));
      frameIndex = 0;
      plays = 0;
      ended = false;
      playing = true;
      restartLoop();
      emit("render", { reason: "frame" });
      emit("statechange");
    } else if (!playing) {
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

  // Shows an animation's frame. Playback, when it plays, continues from that frame within the current play, so a
  // finite animation that has ended plays on to its last frame again.
  function setFrameIndex(value) {
    requireActive();
    if (source?.kind !== "animation") {
      throw controllerError("noAnimation");
    }
    const frameCount = source.frames.length;
    if (!Number.isSafeInteger(value) || value < 0 || value >= frameCount) {
      throw controllerError("invalidFrameIndex", { frameIndex: value, frameCount });
    }
    if (value === frameIndex && !ended) {
      return canvas;
    }
    const changed = value !== frameIndex;
    if (changed) {
      const rendered = renderFrame(source, parameters(), value);
      withControllerError("renderFailed", () => commit(rendered));
    }
    frameIndex = value;
    ended = false;
    restartLoop();
    if (changed) {
      emit("render", { reason: "frame" });
    }
    emit("statechange");
    return canvas;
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
    // holds more pixels when a Display frame is drawn at a device scale above one.
    get frameSize() {
      return frame ? { width: frame.width, height: frame.height } : null;
    },
    get sourceSize() {
      const image = source && shownAt(source, position()).images.intent;
      return image ? { width: image.width, height: image.height } : null;
    },
    // The visible image's own color for each of the 16 indices it is drawn with, or null for an index it does not
    // use; null without C64 art. A laced pair's phases and intent share one mapping, and so do an animation's frames,
    // so they agree on each index; an animation's palette covers every frame.
    get sourcePalette() {
      if (!source || source.pictureKind !== "c64") {
        return null;
      }
      const palette = Array(16).fill(null);
      const values =
        source.kind === "animation" ? source.frames.map((shown) => shown.values.intent) : Object.values(source.values);
      for (const value of values) {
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
    setRenderer,
    setPixelAspect,
    play,
    pause,
    setFrameIndex,
    setPhaseDuration,
    readback,
    dispose,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
}
