// Only the environment adapter is project code. The evaluated renderer is
// the original pinned HTML script, not a generated version of the port.
export async function createOriginalOracle({willReadFrequently = null, dimensions = null} = {}) {
  const [htmlResponse, manifestResponse] = await Promise.all([
    fetch("/ReferenceFixtures/Colodore/colodore.html"),
    fetch("/Verification/Browser/reference.json"),
  ]);
  if (!htmlResponse.ok || !manifestResponse.ok) throw new Error("original source unavailable");
  const bytes = await htmlResponse.arrayBuffer();
  const manifest = await manifestResponse.json();
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (digest !== manifest.sha256) throw new Error("original source hash mismatch");
  const html = new TextDecoder().decode(bytes);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes, body]) => !/\bsrc\s*=/.test(attributes) && body.trim());
  if (scripts.length !== 1) throw new Error("expected one original inline script");

  const frame = document.createElement("iframe");
  frame.hidden = true;
  document.body.appendChild(frame);
  const world = frame.contentWindow;
  for (const id of manifest.canvasIDs) {
    const canvas = world.document.createElement("canvas");
    canvas.id = id;
    world.document.body.appendChild(canvas);
  }
  // Diagnostic allocation modes are applied before loading either renderer.
  // The default leaves the original's context attributes untouched.
  const originalGetContext = world.HTMLCanvasElement.prototype.getContext;
  world.HTMLCanvasElement.prototype.getContext = function(type, options) {
    return originalGetContext.call(this, type,
      type === "2d" && willReadFrequently !== null ? {...options, willReadFrequently} : options);
  };
  let startupCallbacks = 0;
  // The only calls needed while loading are ID selectors and document.ready.
  // Refuse other page APIs rather than silently emulating startup or sliders.
  world.$ = (selector) => {
    if (selector === world.document) return {ready() { startupCallbacks++; }};
    if (typeof selector === "string" && /^#[a-z_]+$/.test(selector)) {
      const element = world.document.querySelector(selector);
      if (!element) throw new Error(`missing original element: ${selector}`);
      return {0: element, height(value) { element.style.height = `${value}px`; }};
    }
    throw new Error(`unexpected original selector: ${String(selector)}`);
  };
  world.eval(scripts[0][2]);
  if (startupCallbacks !== 1) throw new Error("original startup was not intercepted exactly once");
  if (world.canvasRatio !== 1) throw new Error("oracle requires the original standard backing ratio");
  // Optional geometry experiments change only page globals/canvas dimensions.
  // The evaluated renderer functions and pinned source bytes remain unchanged.
  const width = dimensions?.width ?? 320, height = dimensions?.height ?? 200;
  if (dimensions) {
    world.displayWidth = width; world.displayHeight = height;
    for (const [mode, scale] of [["double", 2], ["triple", 3]]) {
      world.canvasSize[mode].width = Math.round(width * scale * 15 / 16);
      world.canvasSize[mode].height = (height - 1) * scale + 1;
    }
    for (const name of ["context_luma", "context_luma_inverted", "context_chroma_u", "context_chroma_v", "context_rgb"]) {
      world[name].canvas.width = width; world[name].canvas.height = height;
    }
    for (const name of ["context_chroma_u_scaled", "context_chroma_v_scaled"]) world[name].canvas.height = height;
  }
  world.images = {vic2: {fixture: {width}}};
  world.currentChip = "vic2";
  world.currentImage = "fixture";

  function applySettings(settings) {
    for (const key of ["brightness", "contrast", "saturation", "scanLines", "hanoverBars", "chromaSubsampling", "delayLine"]) {
      world[key] = settings[key];
    }
    world.earlyLuma = settings.chipRevision === "vicii-first";
    world.delay1084 = settings.delayType === "u-only-1084";
  }
  function rgbPalette(settings) {
    applySettings(settings); world.renderPalette();
    return Array.from(world.resultrgb, rgb => Array.from(rgb, value => Math.round(value)));
  }
  let currentAspectCorrection = true;
  function render(image, settings, output, aspectCorrection = true) {
    world.currentImageData = Array.from({length: height}, (_, row) => {
      let line = "";
      for (let column = 0; column < width; column++) line += image.indices[row * width + column].toString(16);
      return line;
    });
    applySettings(settings);
    const currentSize = output === "2x" ? "double" : "triple";
    const changedAspect = currentAspectCorrection !== aspectCorrection;
    if (changedAspect) {
      for (const [mode, scale] of [["double", 2], ["triple", 3]]) {
        world.canvasSize[mode].width = aspectCorrection ? Math.round(width * scale * 15 / 16) : width * scale;
        world.canvasSize[mode].height = aspectCorrection ? (height - 1) * scale + 1 : height * scale;
      }
      currentAspectCorrection = aspectCorrection;
    }
    if (world.currentSize !== currentSize || changedAspect) {
      world.currentSize = currentSize;
      world.setCurrentSize();
    }
    world.renderPalette();
    world.renderImage();
    const context = output === "signal-rgb" ? world.context_rgb : world.context_display;
    const {width: outputWidth, height: outputHeight} = context.canvas;
    const rgba = new Uint8ClampedArray(context.getImageData(0, 0, outputWidth, outputHeight).data);
    return {width: outputWidth, height: outputHeight, rgba};
  }
  return {render, rgbPalette, sourceSHA256: digest, dispose() { frame.remove(); }};
}
