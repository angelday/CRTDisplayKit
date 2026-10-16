import {normalizeSettings, outputDimensions, DEFAULT_OUTPUT} from "./contract.js";
import {createColodoreRenderer, renderPixelFrame} from "./renderer.js";
import {preparePNG, encodeIndexedPNG, encodeRenderedPNG} from "./png.js";
import {prepareImageImport, createPaletteMappingState, C64ImportError} from "./import.js";
import {importValueKinds, validateLimits, ownColor} from "./import/shared.js";

function failure(code, details = {}, cause) {
  const error = new C64ImportError("controller", code, details);
  if (cause !== undefined) error.cause = cause;
  return error;
}
function checked(code, operation) {
  try { return operation(); }
  catch (error) { throw error instanceof C64ImportError ? error : failure(code, {}, error); }
}
function optionsObject(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw failure("invalidOptions");
  for (const key of Object.keys(value)) if (!keys.includes(key)) throw failure("invalidOptions", {key});
}
function outputValue(value) {
  checked("invalidOutput", () => outputDimensions(value, {width:1,height:1}));
  return value;
}
function modeValue(value) {
  if (!["pixels", "display"].includes(value)) throw failure("invalidMode");
  return value;
}
function aspectValue(value) {
  if (typeof value !== "boolean") throw failure("invalidAspectCorrection");
  return value;
}
function durationValue(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) throw failure("invalidPhaseDuration");
  return value;
}
function mappingSnapshot(mapping) {
  if (mapping === undefined) return undefined;
  if (importValueKinds.get(mapping) === "mapping") mapping = mapping.mappings;
  if (!Array.isArray(mapping)) throw failure("invalidMapping");
  return checked("invalidMapping", () => mapping.map(m => ({sourceColor:ownColor(m.sourceColor),targetIndex:m.targetIndex})));
}
function sourceOptions(options) {
  optionsObject(options, ["mapping", "signal", "limits", "diagnosticColorLimit"]);
  const {signal, diagnosticColorLimit = 256} = options;
  if (signal !== undefined && (!signal || typeof signal.aborted !== "boolean" ||
      typeof signal.addEventListener !== "function" || typeof signal.removeEventListener !== "function")) throw failure("invalidSignal");
  if (signal?.aborted) throw failure("aborted");
  validateLimits(1,1,options.limits);
  if (!Number.isSafeInteger(diagnosticColorLimit) || diagnosticColorLimit < 16) throw failure("invalidOptions", {key:"diagnosticColorLimit"});
  return {signal, mapping:mappingSnapshot(options.mapping), limits:options.limits === undefined ? undefined : {...options.limits}, diagnosticColorLimit};
}
async function acceptSource(input, {mapping, limits, diagnosticColorLimit}, signal) {
  const kind = importValueKinds.get(input);
  let accepted, related = false;
  if (kind === "accepted" || kind === "relatedAccepted") {
    if (mapping !== undefined) throw failure("invalidMapping", {reason:"acceptedInputAlreadyMapped"});
    accepted = input; related = kind === "relatedAccepted";
  } else if (kind === "relatedPrepared") {
    const state = mapping === undefined ? undefined : createPaletteMappingState({sourceColors:input.intent.sourceColors,mappings:mapping});
    accepted = input.accept(state); related = true;
  } else {
    let prepared;
    if (kind === "prepared") prepared = input;
    else if (kind === "decoded" || (input && typeof input === "object" && "rgba" in input)) {
      prepared = checked("invalidInput", () => prepareImageImport(input, {limits,diagnosticColorLimit}));
    } else if ((typeof Blob !== "undefined" && input instanceof Blob) || input instanceof Uint8Array || input instanceof ArrayBuffer) {
      prepared = await preparePNG(input, {signal,limits,diagnosticColorLimit});
    } else throw failure("invalidInput");
    accepted = prepared.accept(mapping);
  }
  const values = related ? {intent:accepted.intent,phaseA:accepted.phaseA,phaseB:accepted.phaseB} : {intent:accepted};
  const images = {};
  for (const [key,value] of Object.entries(values)) {
    const image = value.indexedImage;
    validateLimits(image.width,image.height,limits);
    images[key] = image;
  }
  return {kind:related ? "related" : "still", values, images, frameKey:null, displayFrames:{}};
}

export function createColodoreDisplay(options = {}) {
  optionsObject(options, ["canvas", "settings", "output", "mode", "aspectCorrection", "playing", "phaseDurationMilliseconds"]);
  let settings = checked("invalidSettings", () => normalizeSettings(options.settings));
  let output = outputValue(options.output === undefined ? DEFAULT_OUTPUT : options.output);
  let mode = modeValue(options.mode === undefined ? "display" : options.mode);
  let aspectCorrection = aspectValue(options.aspectCorrection === undefined ? true : options.aspectCorrection);
  let playing = options.playing === undefined ? true : options.playing;
  if (typeof playing !== "boolean") throw failure("invalidPlaying");
  let phaseDurationMilliseconds = durationValue(options.phaseDurationMilliseconds === undefined ? 20 : options.phaseDurationMilliseconds);
  if (typeof document === "undefined" || !document.createElement) throw failure("browserUnavailable");
  const canvas = options.canvas === undefined ? document.createElement("canvas") : options.canvas;
  const Canvas = canvas?.ownerDocument?.defaultView?.HTMLCanvasElement;
  if (!Canvas || !(canvas instanceof Canvas)) throw failure("invalidCanvas");
  const context = checked("contextUnavailable", () => canvas.getContext("2d", {willReadFrequently:false}));
  if (!context) throw failure("contextUnavailable");
  const clock = canvas.ownerDocument.defaultView;
  if (!clock?.requestAnimationFrame || !clock.cancelAnimationFrame) throw failure("browserUnavailable");
  const stage = document.createElement("canvas"); stage.width = stage.height = 0;
  const events = new EventTarget();
  let source = null, frame = null, phase = "phaseA", disposed = false;
  let revision = 0, pending = null, animation = null, epoch = 0;
  const active = () => { if (disposed) throw failure("disposed"); };
  const frameName = () => source?.kind === "related" && mode === "display" ? phase : "intent";
  const shouldAnimate = () => !disposed && source?.kind === "related" && mode === "display" && playing;
  const state = () => Object.freeze({hasImage:source !== null,sourceKind:source?.kind ?? null,settings,output,mode,aspectCorrection,playing,
    phase:source?.kind === "related" && mode === "display" ? phase : null,
    phaseDurationMilliseconds,loading:pending !== null,animating:animation !== null,disposed});
  function emit(type, detail = {}) { events.dispatchEvent(new CustomEvent(type, {detail:Object.freeze({...detail,state:state()})})); }
  function cancelLoop() { if (animation !== null) clock.cancelAnimationFrame(animation); animation = null; }
  function scheduleLoop() { if (shouldAnimate() && animation === null) animation = clock.requestAnimationFrame(tick); }
  function restartLoop() { cancelLoop(); epoch = clock.performance.now(); scheduleLoop(); }
  function renderFrame(candidate, nextSettings, nextOutput, nextMode, nextPhase, nextAspectCorrection = aspectCorrection) {
    const key = candidate.kind === "related" && nextMode === "display" ? nextPhase : "intent";
    if (nextMode === "pixels") {
      return checked("renderFailed", () => renderPixelFrame(candidate.images.intent, {
        output:nextOutput,settings:nextSettings,aspectCorrection:nextAspectCorrection,transparentPixels:candidate.values.intent.transparentPixelMask,
      }));
    }
    const frameKey = JSON.stringify([nextSettings,nextOutput,nextAspectCorrection]);
    if (candidate.frameKey === frameKey && candidate.displayFrames[key]) return candidate.displayFrames[key];
    const rendered = checked("renderFailed", () => {
      // Retain imported indices, but begin a fresh Canvas pipeline per draw.
      // A retained Chromium core can diverge from a fresh render after parameter
      // changes. Keep this managed API identical to the one-shot path instead.
      const renderer = createColodoreRenderer({canvas:stage});
      try {
        renderer.render(candidate.images[key], {settings:nextSettings,output:nextOutput,aspectCorrection:nextAspectCorrection});
        return renderer.readback();
      } finally { renderer.dispose(); stage.width = stage.height = 0; }
    });
    // Cache at most one still frame or the two related phases for one parameter
    // set. A failed draw preserves the prior cache and visible frame. Playback
    // reuses these owned pixels; controls invalidate them after a valid draw.
    if (candidate.frameKey !== frameKey) { candidate.frameKey = frameKey; candidate.displayFrames = {}; }
    candidate.displayFrames[key] = rendered;
    return rendered;
  }
  function commit(next) {
    const pixels = context.createImageData(next.width,next.height); pixels.data.set(next.rgba);
    canvas.width = next.width; canvas.height = next.height;
    context.putImageData(pixels,0,0); frame = next;
  }
  function tick(timestamp) {
    animation = null;
    if (!shouldAnimate()) return;
    try {
      const elapsed = Math.max(0, timestamp - epoch), steps = Math.floor(elapsed / phaseDurationMilliseconds);
      if (steps > 0) epoch += steps * phaseDurationMilliseconds;
      if (steps % 2 === 1) {
        const nextPhase = phase === "phaseA" ? "phaseB" : "phaseA";
        const next = renderFrame(source,settings,output,mode,nextPhase);
        commit(next); phase = nextPhase;
        scheduleLoop(); emit("render", {reason:"phase"});
      } else scheduleLoop();
    } catch (error) {
      playing = false; cancelLoop(); emit("statechange");
      emit("error", {error:error instanceof C64ImportError ? error : failure("renderFailed", {}, error)});
    }
  }
  function requestCurrent(request) {
    active();
    if (request.id !== revision) throw failure("superseded");
    if (request.abort.signal.aborted) throw failure("aborted");
  }
  async function setImage(input, options = {}) {
    active();
    const parameters = sourceOptions(options);
    const previous = pending;
    const request = {id:++revision,abort:new AbortController()};
    pending = request; previous?.abort.abort();
    const abort = () => request.abort.abort();
    parameters.signal?.addEventListener("abort",abort,{once:true});
    // Old accepted output and playback remain valid during preparation.
    emit("statechange");
    try {
      requestCurrent(request);
      const candidate = await acceptSource(input,parameters,request.abort.signal);
      requestCurrent(request);
      const next = renderFrame(candidate,settings,output,mode,"phaseA");
      requestCurrent(request);
      commit(next); source = candidate; phase = "phaseA"; pending = null;
      restartLoop(); emit("render", {reason:"source"}); emit("statechange");
      return canvas;
    } catch (error) {
      if (disposed) throw failure("disposed");
      if (request.id !== revision) throw failure("superseded");
      if (request.abort.signal.aborted) throw failure("aborted");
      throw error instanceof C64ImportError ? error : failure("renderFailed", {}, error);
    } finally {
      parameters.signal?.removeEventListener("abort",abort);
      if (pending === request) { pending = null; emit("statechange"); }
    }
  }
  function parameters(nextSettings,nextOutput,nextMode,reason,nextAspectCorrection = aspectCorrection) {
    active();
    if (nextOutput === output && nextMode === mode && nextAspectCorrection === aspectCorrection && Object.keys(settings).every(key => settings[key] === nextSettings[key])) return canvas;
    const next = source && renderFrame(source,nextSettings,nextOutput,nextMode,phase,nextAspectCorrection);
    if (next) checked("renderFailed", () => commit(next));
    const changedMode = mode !== nextMode;
    settings = nextSettings; output = nextOutput; mode = nextMode; aspectCorrection = nextAspectCorrection;
    if (changedMode) restartLoop();
    if (next) emit("render", {reason});
    emit("statechange"); return canvas;
  }
  function updateSettings(patch) {
    active();
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw failure("invalidSettings");
    const next = checked("invalidSettings", () => normalizeSettings({...settings,...patch}));
    return parameters(next,output,mode,"settings");
  }
  function resetSettings() { active(); return parameters(normalizeSettings(),output,mode,"settings"); }
  function setOutput(value) { active(); return parameters(settings,outputValue(value),mode,"output"); }
  function setMode(value) { active(); return parameters(settings,output,modeValue(value),"mode"); }
  function setAspectCorrection(value) { active(); return parameters(settings,output,mode,"aspectCorrection",aspectValue(value)); }
  function play() { active(); if (!playing) { playing = true; restartLoop(); emit("statechange"); } }
  function pause() { active(); if (playing) { playing = false; cancelLoop(); emit("statechange"); } }
  function setPhaseDuration(value) { active(); phaseDurationMilliseconds = durationValue(value); restartLoop(); emit("statechange"); }
  function readback() {
    active(); if (!frame) throw failure("noImage");
    return {width:frame.width,height:frame.height,rgba:new Uint8ClampedArray(frame.rgba)};
  }
  function exportIndexedPNG(options = {}) {
    active(); if (!source) throw failure("noImage");
    return encodeIndexedPNG(source.values[frameName()],options);
  }
  function exportRenderedPNG(options = {}) { return encodeRenderedPNG(readback(),options); }
  function dispose() {
    if (disposed) return;
    disposed = true; playing = false; revision++; pending?.abort.abort(); pending = null; cancelLoop();
    stage.width = stage.height = 0; source = null; frame = null;
    emit("statechange");
  }
  return Object.freeze({get canvas(){return canvas;},get state(){return state();},setImage,updateSettings,resetSettings,setOutput,setMode,setAspectCorrection,
    play,pause,setPhaseDuration,readback,exportIndexedPNG,exportRenderedPNG,dispose,
    addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events)});
}
