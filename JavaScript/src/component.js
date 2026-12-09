// Declarative sources, reflected controls, and connection lifecycle for <crt-display>.
import { activeRenderer, createDisplayController, displayPalette } from "./internal/controller.js";
import {
  createDecodedRGBAImage,
  prepareRelatedPhases,
  evenColumnPhaseIndex,
  C64ImportError,
} from "./internal/import.js";
import { preparePNG } from "./internal/png.js";
import { preparePicture, preparePNGPicture } from "./internal/picture.js";
import { createDisplayInspector } from "./internal/component/inspector.js";
import {
  normalizeComponentSettings,
  controllerSettings,
  componentDisplayState,
} from "./internal/component/settings.js";
import { importValueKinds, validateLimits } from "./internal/import/shared.js";
import {
  SETTING_ATTRIBUTES,
  CONTROL_DEFAULTS,
  ATTRIBUTE_PROPERTIES,
  parseAttribute,
  componentError,
} from "./internal/component/attributes.js";

const TAG = "crt-display",
  REGISTRATION = Symbol.for("CRTDisplayKit.crt-display.contract");

// scripts/build.mjs replaces the identifier with the package version. Unbundled
// source, which only the package's own tests load, reports "source".
const VERSION =
  typeof __CRT_DISPLAYKIT_VERSION__ === "string" ? __CRT_DISPLAYKIT_VERSION__ : "source";

function createReadinessPromise() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  // Attribute-only users need no catch handler. The original promise still
  // rejects for callers who await it; avoid unsolicited unhandled rejections.
  promise.catch(() => {});
  return { promise, resolve, reject, started: false, settled: false };
}

function snapshotInput(value) {
  // Native Blob slots survive document/realm boundaries even when instanceof
  // uses a different window's constructor. Normalize them without reading bytes.
  if (typeof Blob !== "undefined") {
    let blob = false;
    try {
      Object.getOwnPropertyDescriptor(Blob.prototype, "size").get.call(value);
      blob = true;
    } catch {}
    if (blob) {
      return value instanceof Blob ? value : new Blob([value], { type: value.type });
    }
  }
  if (value instanceof Uint8Array) {
    return new Uint8Array(value);
  }
  if (value instanceof ArrayBuffer) {
    return value.slice(0);
  }
  if (importValueKinds.has(value)) {
    return value;
  }
  if (value && typeof value === "object" && "rgba" in value) {
    validateLimits(value.width, value.height);
    return createDecodedRGBAImage(value);
  }
  return value;
}

class DisplayElement extends (globalThis.HTMLElement ?? class {}) {
  // The element's contract: another build registers over it only with the same number. 2 removed the renderer
  // choice and Colodore's settings; 3 added CRT-Geom Deluxe, the renderer choice, pictures in their own colors, and
  // their pixel aspect.
  static [REGISTRATION] = 3;
  /** The CRTDisplayKit version this component was built from. */
  static version = VERSION;
  static observedAttributes = [
    "src",
    "src-a",
    "src-b",
    "even-column-phase",
    "alt",
    "inspector",
    "original-view",
    ...Object.keys(ATTRIBUTE_PROPERTIES),
  ];
  #canvas;
  #statusBox;
  #statusText;
  #controller = null;
  #connected = false;
  #upgraded = false;
  #configuration = { ...CONTROL_DEFAULTS, settings: normalizeComponentSettings() };
  #source = null;
  #preparedSource = null;
  #sourceAbort = null;
  #sourceRevision = 0;
  #readiness = createReadinessPromise();
  #status = "idle";
  #error = null;
  #hasRenderedImage = false;
  #reflecting = false;
  #phaseRole = "auto";
  #sizeStyle;
  #resolution = null;
  #inspector = null;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>
      :host { display:inline-block; max-width:100%; vertical-align:top; }
      :host([hidden]) { display:none; }
      canvas { display:block; width:100%; height:auto; background:var(--crt-display-background,transparent); image-rendering:var(--crt-display-image-rendering,auto); }
      :host([mode="pixels"]) canvas { image-rendering:var(--crt-display-image-rendering,pixelated); }
      [hidden] { display:none; }
      .status { color:var(--crt-display-status-color,inherit); font:inherit; padding:0.5em 0; }
    </style><style></style><canvas part="canvas" hidden role="img"></canvas>
    <div class="status" part="status" role="status" aria-live="polite"><slot name="fallback"><span></span></slot></div>`;
    this.#canvas = shadow.querySelector("canvas");
    this.#sizeStyle = shadow.querySelectorAll("style")[1];
    this.#statusBox = shadow.querySelector(".status");
    this.#statusText = shadow.querySelector("span");
  }

  connectedCallback() {
    if (this.#connected) {
      return;
    }
    if (!this.#upgraded) {
      this.#upgraded = true;
      // Properties assigned before registration must reach the real setters.
      for (const key of [
        "settings",
        ...Object.values(ATTRIBUTE_PROPERTIES),
        "alt",
        "src",
        "srcA",
        "srcB",
        "evenColumnPhase",
        "image",
      ]) {
        if (Object.hasOwn(this, key)) {
          const value = this[key];
          delete this[key];
          this[key] = value;
        }
      }
    }
    this.#connected = true;
    this.#watchResolution();
    this.#ensureController();
    this.#updateAccessibleLabel();
    this.#updateInspector();
    if (this.#source) {
      if (this.#readiness.settled) {
        this.#beginSourceChange();
      }
      this.#loadSource(this.#sourceRevision);
    } else {
      this.#updateStatus("idle");
    }
  }

  disconnectedCallback() {
    this.#disconnect();
  }

  adoptedCallback() {
    this.#disconnect();
    // Adopted DOM nodes retain their old realm's prototype. Create the output
    // in its new document so the controller's own-realm Canvas check remains valid.
    const replacement = this.ownerDocument.createElement("canvas");
    replacement.setAttribute("part", "canvas");
    replacement.setAttribute("role", "img");
    if (this.#hasRenderedImage) {
      try {
        const frame = this.#canvas
          .getContext("2d")
          .getImageData(0, 0, this.#canvas.width, this.#canvas.height);
        replacement.width = frame.width;
        replacement.height = frame.height;
        replacement.getContext("2d").putImageData(frame, 0, 0);
      } catch {
        this.#hasRenderedImage = false;
      }
    }
    replacement.hidden = !this.#hasRenderedImage;
    this.#canvas.replaceWith(replacement);
    this.#canvas = replacement;
    this.#updateAccessibleLabel();
    if (this.isConnected) {
      this.connectedCallback();
    }
  }

  #ensureController() {
    if (this.#controller) {
      return;
    }
    const { settings, ...controls } = this.#configuration;
    this.#controller = createDisplayController({
      canvas: this.#canvas,
      ...controls,
      settings: controllerSettings(settings),
      deviceScale: this.#deviceScale(),
    });
    this.#controller.addEventListener("render", this.#onRender);
    this.#controller.addEventListener("error", this.#onPlaybackError);
  }

  // Device pixels per CSS pixel for Display frames: the window's device pixel ratio, rounded to a whole number as
  // VICE's own window scales are. A ratio below 1.5 draws one pixel per CSS pixel.
  #deviceScale() {
    const ratio = this.ownerDocument.defaultView?.devicePixelRatio;
    return Number.isFinite(ratio) && ratio > 1 ? Math.round(ratio) : 1;
  }

  // Follows the device pixel ratio, which changes when the window moves to another display or the page is zoomed.
  #watchResolution() {
    this.#unwatchResolution();
    const view = this.ownerDocument.defaultView;
    if (typeof view?.matchMedia === "function" && Number.isFinite(view.devicePixelRatio)) {
      this.#resolution = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`);
      this.#resolution.addEventListener("change", this.#onResolutionChange);
    }
  }

  #unwatchResolution() {
    this.#resolution?.removeEventListener("change", this.#onResolutionChange);
    this.#resolution = null;
  }

  #onResolutionChange = () => {
    if (!this.#connected) {
      return;
    }
    this.#watchResolution();
    try {
      this.#controller?.setDeviceScale(this.#deviceScale());
    } catch (error) {
      this.#reportError(error);
    }
  };

  // A Display frame drawn at a device scale above one has more canvas pixels than CSS pixels. The element then takes
  // the frame's CSS width as its intrinsic width, as a canvas of that size would give it, so the device pixels map
  // one to one onto the display while page CSS can still resize the element.
  #updateIntrinsicSize() {
    const size = this.#hasRenderedImage ? this.#controller?.frameSize : null;
    const text =
      size && this.#canvas.width !== size.width
        ? `:host { contain: inline-size; contain-intrinsic-inline-size: ${size.width}px; }`
        : "";
    if (this.#sizeStyle.textContent !== text) {
      this.#sizeStyle.textContent = text;
    }
  }

  #disconnect() {
    this.#connected = false;
    this.#inspector?.disconnect();
    this.#inspector = null;
    this.#unwatchResolution();
    this.#sourceRevision++;
    this.#sourceAbort?.abort();
    this.#sourceAbort = null;
    if (this.#controller) {
      this.#controller.removeEventListener("render", this.#onRender);
      this.#controller.removeEventListener("error", this.#onPlaybackError);
      this.#controller.dispose();
      this.#controller = null;
    }
    if (this.#readiness.started && !this.#readiness.settled) {
      this.#settleReady(false, componentError("disconnected"));
    }
    this.#updateStatus("disconnected");
  }

  #onRender = (event) => {
    if (!this.#connected) {
      return;
    }
    this.#hasRenderedImage = true;
    this.#canvas.hidden = false;
    this.#updateIntrinsicSize();
    if (event.detail.reason === "source") this.#updateAccessibleLabel();
    if (event.detail.reason !== "phase") this.#inspector?.update();
    this.#emitEvent("render", {
      reason: event.detail.reason,
      canvas: this.#canvas,
      state: componentDisplayState(event.detail.state),
    });
  };

  #onPlaybackError = (event) => {
    this.#configuration = { ...this.#configuration, playing: false };
    this.#reflectAttribute("playing", "false");
    this.#reportError(event.detail.error);
  };

  #emitEvent(type, detail = {}) {
    this.dispatchEvent(
      new CustomEvent(type, {
        bubbles: true,
        composed: true,
        detail: Object.freeze({ ...detail, status: this.#status }),
      }),
    );
  }

  #updateAccessibleLabel() {
    const label = this.getAttribute("alt");
    if (label === "") {
      this.#canvas.setAttribute("aria-hidden", "true");
      this.#canvas.removeAttribute("aria-label");
    } else {
      this.#canvas.removeAttribute("aria-hidden");
      this.#canvas.setAttribute("aria-label", label ?? this.#defaultLabel());
    }
    this.#inspector?.update();
  }

  // The label without alt text: C64 artwork, or any other artwork in its own colors.
  #defaultLabel() {
    return this.#controller?.state.pictureKind === "rgb" ? "Artwork" : "C64 artwork";
  }

  #updateInspector() {
    if (!this.#connected || !this.ownerDocument.defaultView) return;
    if (this.hasAttribute("inspector")) {
      this.#inspector ??= createDisplayInspector(this, this.#canvas, {
        sourceSize: () => this.#controller?.sourceSize,
        defaultLabel: () => this.#defaultLabel(),
        localFileName: () => this.#source?.kind === "image" ? this.#source.value?.name : "",
      });
    } else {
      this.#inspector?.disconnect();
      this.#inspector = null;
    }
  }

  #updateStatus(status) {
    this.#status = status;
    this.setAttribute("aria-busy", status === "loading" ? "true" : "false");
    const messages = {
      idle: "Choose an image to display.",
      loading: "Loading image...",
      error: "Unable to display this image.",
      disconnected: "",
    };
    this.#statusText.textContent = messages[status] ?? "";
    this.#statusBox.hidden = status === "ready" || status === "disconnected";
    this.#canvas.hidden = !this.#hasRenderedImage;
    this.#inspector?.update();
  }

  #reportError(error) {
    this.#error =
      error instanceof C64ImportError ? error : componentError("displayFailed", {}, error);
    this.#updateStatus("error");
    this.#emitEvent("error", { error: this.#error });
  }

  #beginSourceChange() {
    this.#sourceRevision++;
    this.#sourceAbort?.abort();
    this.#sourceAbort = null;
    if (this.#readiness.started && !this.#readiness.settled) {
      this.#settleReady(false, componentError("superseded"));
    }
    if (this.#readiness.started || this.#readiness.settled) {
      this.#readiness = createReadinessPromise();
    }
    this.#readiness.started = true;
  }

  #settleReady(success, value) {
    const completion = this.#readiness;
    if (completion.settled) {
      return;
    }
    completion.settled = true;
    (success ? completion.resolve : completion.reject)(value);
  }

  async #prepareSource(source, signal) {
    if (source.error) {
      throw source.error;
    }
    let input = source.value,
      url = null;
    let phaseURLs;
    if (source.kind === "urls" && source.value.some((value) => !value?.trim())) {
      throw componentError("incompletePhasePair");
    }
    if (source.kind === "url" || source.kind === "urls") {
      try {
        if (source.kind === "urls") {
          phaseURLs = source.value.map((value) => new URL(value, this.ownerDocument.baseURI).href);
          url = JSON.stringify(phaseURLs);
        } else {
          url = new URL(source.value, this.ownerDocument.baseURI).href;
        }
      } catch (cause) {
        throw componentError("invalidSourceURL", {}, cause);
      }
    }
    if (this.#preparedSource?.source === source && this.#preparedSource.url === url) {
      return { prepared: this.#preparedSource.prepared, url };
    }
    if (phaseURLs) {
      const [phaseA, phaseB] = await Promise.all(
        phaseURLs.map(async (url) => preparePNG(await this.#fetchPNG(url, signal), { signal })),
      );
      const role =
        source.role === "auto"
          ? evenColumnPhaseIndex(phaseA.sourceImage, phaseB.sourceImage)
          : source.role === "phaseA"
            ? 0
            : 1;
      const prepared = prepareRelatedPhases({
        phaseA,
        phaseB,
        evenColumnPhase: role === 0 ? "phaseA" : "phaseB",
      });
      if (role === null) {
        throw componentError("inconclusivePhaseAlignment");
      }
      return { prepared, url };
    }
    if (url !== null) {
      input = await this.#fetchPNG(url, signal);
    }
    const kind = importValueKinds.get(input);
    let prepared;
    if (["picture", "prepared", "accepted", "relatedPrepared", "relatedAccepted"].includes(kind)) {
      prepared = input;
    } else if (kind === "decoded" || (input && typeof input === "object" && "rgba" in input)) {
      prepared = preparePicture(input);
    } else if (
      (typeof Blob !== "undefined" && input instanceof Blob) ||
      input instanceof Uint8Array ||
      input instanceof ArrayBuffer
    ) {
      prepared = await preparePNGPicture(input, { signal });
    } else {
      throw componentError("invalidInput");
    }
    return { prepared, url };
  }

  async #fetchPNG(url, signal) {
    let response;
    try {
      response = await this.ownerDocument.defaultView.fetch(url, { signal });
    } catch (cause) {
      throw componentError("sourceLoadFailed", { url }, cause);
    }
    if (!response.ok) {
      throw componentError("httpError", { url, status: response.status });
    }
    return snapshotInput(await response.blob());
  }

  async #loadSource(revision) {
    if (!this.#connected || !this.#source) {
      return;
    }
    const abort = new AbortController(),
      source = this.#source,
      controller = this.#controller;
    this.#sourceAbort = abort;
    this.#error = null;
    this.#updateStatus("loading");
    this.#emitEvent("loading");

    const current = () =>
      this.#connected && revision === this.#sourceRevision && !abort.signal.aborted;

    try {
      if (!current()) {
        return;
      }
      const result = await this.#prepareSource(source, abort.signal);
      if (!current()) {
        return;
      }
      const prepared = result.prepared;
      await controller.setImage(prepared, { signal: abort.signal });
      if (!current()) {
        return;
      }
      this.#preparedSource = { source, url: result.url, prepared };
      this.#sourceAbort = null;
      this.#error = null;
      this.#updateStatus("ready");
      this.#settleReady(true, this.#canvas);
      this.#emitEvent("ready", { canvas: this.#canvas, state: componentDisplayState(controller.state) });
    } catch (error) {
      if (!current()) {
        return;
      }
      const problem =
        error instanceof C64ImportError ? error : componentError("displayFailed", {}, error);
      abort.abort();
      this.#sourceAbort = null;
      this.#settleReady(false, problem);
      this.#reportError(problem);
    }
  }

  #selectSource(source) {
    this.#beginSourceChange();
    this.#source = source;
    if (!source) {
      this.#preparedSource = null;
      if (this.#controller) {
        this.#controller.dispose();
        this.#controller = null;
      }
      this.#canvas.width = this.#canvas.height = 0;
      this.#hasRenderedImage = false;
      this.#updateIntrinsicSize();
      this.#settleReady(false, componentError("noSource"));
      this.#updateStatus(this.#connected ? "idle" : "disconnected");
      if (this.#connected) {
        this.#ensureController();
      }
    } else if (this.#connected) {
      this.#loadSource(this.#sourceRevision);
    }
  }

  #selectURLSource() {
    const a = this.getAttribute("src-a"),
      b = this.getAttribute("src-b"),
      src = this.getAttribute("src");
    const source = src?.trim()
      ? { kind: "url", value: src }
      : a?.trim() || b?.trim()
        ? { kind: "urls", value: [a, b], role: this.#phaseRole }
        : null;
    if (
      source &&
      this.#source?.kind === source.kind &&
      JSON.stringify(this.#source) === JSON.stringify(source)
    ) {
      return;
    }
    this.#selectSource(source);
  }

  #reflectAttribute(name, value) {
    this.#reflecting = true;
    try {
      if (value === null) {
        this.removeAttribute(name);
      } else {
        this.setAttribute(name, value);
      }
    } finally {
      this.#reflecting = false;
    }
  }

  #applyControl(property, value) {
    const previous = this.#configuration;
    if (Object.values(SETTING_ATTRIBUTES).includes(property)) {
      this.#configuration = {
        ...previous,
        settings: normalizeComponentSettings({ ...previous.settings, [property]: value }),
      };
    } else {
      this.#configuration = { ...previous, [property]: value };
    }
    try {
      if (this.#controller) {
        if (Object.values(SETTING_ATTRIBUTES).includes(property)) {
          this.#controller.updateSettings(controllerSettings({ [property]: value }));
        } else if (property === "renderer") {
          this.#controller.setRenderer(value);
        } else if (property === "pixelAspect") {
          this.#controller.setPixelAspect(value);
        } else if (property === "output") {
          this.#controller.setOutput(value);
        } else if (property === "mode") {
          this.#controller.setMode(value);
        } else if (property === "aspectCorrection") {
          this.#controller.setAspectCorrection(value);
        } else if (property === "playing") {
          this.#controller[value ? "play" : "pause"]();
        } else {
          this.#controller.setPhaseDuration(value);
        }
      }
    } catch (error) {
      this.#configuration = previous;
      throw error;
    }
    this.#error = null;
    if (this.#status === "error" && this.#hasRenderedImage) {
      this.#updateStatus("ready");
    }
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (this.#reflecting || oldValue === newValue) {
      return;
    }
    if (name === "alt") {
      this.#updateAccessibleLabel();
      return;
    }
    if (name === "inspector") {
      this.#updateInspector();
      return;
    }
    if (name === "original-view") {
      this.#inspector?.update();
      return;
    }
    if (["src", "src-a", "src-b"].includes(name)) {
      if (newValue?.trim()) {
        for (const other of name === "src" ? ["src-a", "src-b"] : ["src"]) {
          this.#reflectAttribute(other, null);
        }
      }
      this.#selectURLSource();
      return;
    }
    if (name === "even-column-phase") {
      const role = newValue ?? "auto";
      if (!["auto", "phaseA", "phaseB"].includes(role)) {
        this.#reportError(componentError("invalidAttribute", { attribute: name, value: newValue }));
        return;
      }
      this.#phaseRole = role;
      if (this.#source?.kind === "urls") {
        this.#selectURLSource();
      }
      return;
    }
    try {
      this.#applyControl(ATTRIBUTE_PROPERTIES[name], parseAttribute(name, newValue));
    } catch (error) {
      this.#reportError(error);
    }
  }

  get canvas() {
    return this.#canvas;
  }

  get ready() {
    return this.#readiness.promise;
  }

  get state() {
    return Object.freeze({
      status: this.#status,
      error: this.#error,
      display: this.#controller ? componentDisplayState(this.#controller.state) : null,
    });
  }

  get image() {
    return this.#source?.kind === "image" ? snapshotInput(this.#source.value) : null;
  }

  set image(value) {
    for (const name of ["src", "src-a", "src-b"]) {
      this.#reflectAttribute(name, null);
    }
    let source = null;
    if (value !== null && value !== undefined) {
      try {
        source = { kind: "image", value: snapshotInput(value) };
      } catch (error) {
        source = { kind: "image", error };
      }
    }
    this.#selectSource(source);
  }

  get src() {
    return this.getAttribute("src") ?? "";
  }

  set src(value) {
    for (const name of ["src-a", "src-b"]) {
      this.#reflectAttribute(name, null);
    }
    if (value === null || value === undefined) {
      if (this.hasAttribute("src")) {
        this.removeAttribute("src");
      } else {
        this.#selectSource(null);
      }
    } else {
      this.setAttribute("src", String(value));
    }
  }

  get srcA() {
    return this.getAttribute("src-a") ?? "";
  }

  set srcA(value) {
    this.#setPhaseURL("src-a", value);
  }

  get srcB() {
    return this.getAttribute("src-b") ?? "";
  }

  set srcB(value) {
    this.#setPhaseURL("src-b", value);
  }

  #setPhaseURL(name, value) {
    if (value === null || value === undefined) {
      this.removeAttribute(name);
    } else {
      this.setAttribute(name, String(value));
    }
  }

  get evenColumnPhase() {
    return this.#phaseRole;
  }

  set evenColumnPhase(value) {
    if (value !== null && value !== undefined && !["auto", "phaseA", "phaseB"].includes(value)) {
      const error = componentError("invalidAttribute", { attribute: "even-column-phase", value });
      this.#reportError(error);
      throw error;
    }
    if (value === null || value === undefined) {
      this.removeAttribute("even-column-phase");
    } else {
      this.setAttribute("even-column-phase", value);
    }
  }

  get alt() {
    return this.getAttribute("alt") ?? "";
  }

  set alt(value) {
    if (value === null || value === undefined) {
      this.removeAttribute("alt");
    } else {
      this.setAttribute("alt", String(value));
    }
  }

  get settings() {
    return this.#configuration.settings;
  }

  set settings(value) {
    let next;
    try {
      next = normalizeComponentSettings(value);
    } catch (cause) {
      const error = componentError("invalidSettings", {}, cause);
      this.#reportError(error);
      throw error;
    }
    const previous = this.#configuration;
    this.#configuration = { ...previous, settings: next };
    try {
      this.#controller?.replaceSettings(controllerSettings(next));
    } catch (error) {
      this.#configuration = previous;
      this.#reportError(error);
      throw error;
    }
    for (const [name, property] of Object.entries(SETTING_ATTRIBUTES)) {
      this.#reflectAttribute(name, String(next[property]));
    }
    this.#error = null;
    if (this.#status === "error" && this.#hasRenderedImage) {
      this.#updateStatus("ready");
    }
  }

  // The sixteen colors the drawing renderer, or the renderer that would draw C64 art, draws C64 indices in without its
  // CRT effects.
  get displayPalette() {
    const renderer =
      this.#controller?.state.activeRenderer ?? activeRenderer(this.#configuration.renderer, "c64");
    return displayPalette(controllerSettings(this.#configuration.settings), renderer);
  }

  // The visible frame's size in CSS pixels, the size readback reports, without reading its pixels.
  get frameSize() {
    const size = this.#hasRenderedImage ? this.#controller?.frameSize : null;
    return size ? Object.freeze({ width: size.width, height: size.height }) : null;
  }

  // The visible image's own colors in C64 index order, null where it does not use an index.
  get sourcePalette() {
    return this.#hasRenderedImage ? (this.#controller?.sourcePalette ?? null) : null;
  }

  #requireController() {
    if (!this.#controller) {
      throw componentError("disconnected");
    }
    return this.#controller;
  }

  play() {
    this.playing = true;
  }

  pause() {
    this.playing = false;
  }

  readback() {
    return this.#requireController().readback();
  }

  exportIndexedPNG(options) {
    return this.#requireController().exportIndexedPNG(options);
  }

  exportRenderedPNG(options) {
    return this.#requireController().exportRenderedPNG(options);
  }

  #getDisplayProperty(property) {
    return Object.hasOwn(this.#configuration.settings, property)
      ? this.#configuration.settings[property]
      : this.#configuration[property];
  }

  #setDisplayAttribute(name, value) {
    let parsed;
    try {
      const defaultValue = parseAttribute(name, null);
      const pixelAspectNumber = name === "pixel-aspect" && typeof value === "number";
      if (value !== null && value !== undefined && typeof value !== typeof defaultValue && !pixelAspectNumber) {
        throw componentError("invalidAttribute", { attribute: name });
      }
      parsed = parseAttribute(name, value === null || value === undefined ? null : String(value));
      this.#applyControl(ATTRIBUTE_PROPERTIES[name], parsed);
    } catch (error) {
      this.#reportError(error);
      throw error;
    }
    this.#reflectAttribute(name, value === null || value === undefined ? null : String(parsed));
  }

  static {
    for (const [attribute, property] of Object.entries(ATTRIBUTE_PROPERTIES)) {
      Object.defineProperty(this.prototype, property, {
        configurable: true,
        get() {
          return this.#getDisplayProperty(property);
        },
        set(value) {
          this.#setDisplayAttribute(attribute, value);
        },
      });
    }
  }
}

/** Register the element once in this window and return its class. */
export function registerCRTDisplay() {
  if (!globalThis.customElements || !globalThis.HTMLElement) {
    throw componentError("browserUnavailable");
  }
  const existing = customElements.get(TAG);
  if (existing) {
    if (existing[REGISTRATION] !== DisplayElement[REGISTRATION]) {
      throw componentError("registrationConflict", { name: TAG });
    }
    return existing;
  }
  customElements.define(TAG, DisplayElement);
  return DisplayElement;
}

/** The registered class, or null when imported without a browser DOM. */
export const CRTDisplayElement =
  globalThis.customElements && globalThis.HTMLElement ? registerCRTDisplay() : null;
