import { CALIBRATION_ICONS } from "./inspector-icons.js";
import { INSPECTOR_STYLES } from "./inspector-styles.js";

const activeInspector = new WeakMap();
const FLOATING = "(min-width: 48rem) and (min-height: 32rem)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const PANEL_GAP = 16;
const VIEWPORT_MARGIN = 8;
const MIN_ARTWORK_VISIBILITY = 0.5;
const COLOR_NAMES = ["Black", "White", "Red", "Cyan", "Purple", "Green", "Blue", "Yellow",
  "Orange", "Brown", "Light red", "Dark gray", "Gray", "Light green", "Light blue", "Light gray"];
const CONTROLS = [
  ["brightness", "Brightness"],
  ["contrast", "Contrast"],
  ["saturation", "Saturation"],
];

// Each renderer's color sliders: VICE's in percent, as its settings dialog shows them, and CRT-Geom Deluxe's in
// MAME's units, with MAME's ranges and steps.
const SLIDERS = Object.freeze({
  vice: {
    prefix: "vice",
    brightness: { min: 0, max: 200, step: 1 },
    contrast: { min: 0, max: 200, step: 1 },
    saturation: { min: 0, max: 200, step: 1 },
    text: (value) => `${value}%`,
  },
  "crt-geom-deluxe": {
    prefix: "crtGeomDeluxe",
    brightness: { min: 0.1, max: 2, step: 0.01 },
    contrast: { min: 0.1, max: 2, step: 0.05 },
    saturation: { min: 0, max: 4, step: 0.01 },
    text: (value) => value.toFixed(2),
  },
});

// The pixel aspects' names, for the aspect's tooltip.
const PIXEL_ASPECT_NAMES = Object.freeze({
  c64: "PAL C64",
  "amiga-pal": "PAL Amiga",
  "amiga-ntsc": "NTSC Amiga",
  snes: "SNES",
  "mega-drive": "Mega Drive",
  "neo-geo": "Neo Geo",
  vga: "VGA",
});

const controlMarkup = ([icon, name]) => `
  <div class="inspector-control">
    <label for="${icon}">${CALIBRATION_ICONS[icon]} ${name}</label>
    <output for="${icon}" aria-hidden="true"></output>
    <input type="range" id="${icon}" name="vice${name}" min="0" max="200" step="1">
  </div>`;

const PANEL_MARKUP = `
  <div class="inspector-bar">
    <h2 class="inspector-filename" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Home"></h2>
    <button type="button" class="inspector-close" aria-label="Close inspector" title="Close">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    </button>
  </div>
  <dl class="facts">
    <div><dt>Aspect</dt><dd id="inspector-aspect"></dd></div>
    <div id="inspector-original-row"><dt>Original</dt><dd id="inspector-original"></dd></div>
    <div><dt>Rendered</dt><dd id="inspector-rendered"></dd></div>
  </dl>
  <section class="palette" aria-labelledby="inspector-palette-heading">
    <h2 id="inspector-palette-heading"><span>Palette</span><span id="inspector-palette-kind"></span></h2>
    <ul class="palette-colors" role="list"></ul>
  </section>
  <div class="inspector-controls">${CONTROLS.map(controlMarkup).join("")}</div>
  <div class="inspector-buttons">
    <button type="button" id="inspector-crt">Turn off CRT</button>
    <button type="button" id="inspector-reset">Reset</button>
  </div>`;

const sizeLabel = size => size ? `${size.width}×${size.height}` : "";
const hexColor = ([red, green, blue]) =>
  `#${((red << 16) | (green << 8) | blue).toString(16).padStart(6, "0").toUpperCase()}`;

function keepInView(value, size, room) {
  return Math.round(Math.max(VIEWPORT_MARGIN, Math.min(value, room - size - VIEWPORT_MARGIN)));
}

function fileNameFromURL(value, base) {
  if (!value) return "";
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return "";
  }
  if (["blob:", "data:"].includes(url.protocol)) return "";
  const name = url.pathname.split("/").at(-1);
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export function createDisplayInspector(picture, canvas, { sourceSize, defaultLabel, localFileName }) {
  const doc = picture.ownerDocument;
  const win = doc.defaultView;
  const root = picture.shadowRoot;
  const floating = win.matchMedia(FLOATING);
  const reducedMotion = win.matchMedia(REDUCED_MOTION);

  const styles = doc.createElement("style");
  styles.textContent = INSPECTOR_STYLES;
  const trigger = doc.createElement("button");
  trigger.className = "artwork";
  trigger.type = "button";
  trigger.setAttribute("part", "artwork");
  trigger.setAttribute("aria-controls", "display-inspector");
  trigger.setAttribute("aria-expanded", "false");
  const originalSlot = doc.createElement("slot");
  originalSlot.name = "original";
  const caption = doc.createElement("slot");
  caption.name = "caption";

  const panel = doc.createElement("aside");
  panel.className = "inspector";
  panel.id = "display-inspector";
  panel.hidden = true;
  panel.setAttribute("part", "inspector");
  panel.setAttribute("aria-label", "Artwork inspector");
  panel.innerHTML = PANEL_MARKUP;
  canvas.before(trigger);
  trigger.append(canvas, originalSlot);
  root.append(styles, caption, panel);

  const find = id => panel.querySelector(`#${id}`);
  const filename = panel.querySelector(".inspector-filename");
  const closeButton = panel.querySelector(".inspector-close");
  const crt = find("inspector-crt");
  const aspect = find("inspector-aspect");
  const originalRow = find("inspector-original-row");
  const originalLabel = find("inspector-original");
  const renderedLabel = find("inspector-rendered");
  const paletteKind = find("inspector-palette-kind");
  const paletteSection = panel.querySelector(".palette");
  const sliders = [...panel.querySelectorAll(".inspector-control")].map((row, index) => ({
    key: CONTROLS[index][0], input: row.querySelector("input"), output: row.querySelector("output"),
  }));
  const initialSettings = picture.settings;

  const swatches = COLOR_NAMES.map(() => {
    const item = doc.createElement("li");
    const swatch = doc.createElement("span");
    swatch.setAttribute("role", "img");
    item.append(swatch);
    return swatch;
  });
  panel.querySelector(".palette-colors").append(...swatches.map(swatch => swatch.parentElement));

  let open = false;
  let artworkVisible = false;
  let animation = null;
  let placement = null;
  let moved = null;
  let shown = { x: 0, y: 0 };
  let drag = null;

  function update() {
    const original = originalSlot.assignedElements().find(element => element.localName === "img");
    const showsOriginal = Boolean(original && picture.hasAttribute("original-view"));
    const label = (showsOriginal && original.alt) || picture.alt || defaultLabel();
    trigger.title = showsOriginal ? "Click for image details" : "Click to adjust display";
    trigger.setAttribute("aria-label", `Inspect ${label}`);
    trigger.toggleAttribute("data-original", showsOriginal);
    originalSlot.hidden = !showsOriginal;
    trigger.disabled = picture.state.status !== "ready";
    if (trigger.disabled && open) {
      hide(true);
    }
    if (!open) return;

    const displayedURL = showsOriginal ? (original.currentSrc || original.src) : (picture.src || picture.srcA);
    const name = fileNameFromURL(displayedURL, doc.baseURI) || localFileName() || label;
    if (filename.textContent !== name) {
      filename.textContent = name;
      filename.title = name;
    }
    const display = picture.state.display;
    const ownColors = display?.pictureKind === "rgb";
    const pixelAspect = ownColors ? display.pixelAspect : "c64";
    const square = showsOriginal || !picture.aspectCorrection || pixelAspect === "square" || pixelAspect === 1;
    panel.dataset.view = showsOriginal ? "original" : "display";
    aspect.textContent = square ? "1:1" : "True";
    aspect.title = square ? "Square pixels" : `True Aspect (${PIXEL_ASPECT_NAMES[pixelAspect] ?? pixelAspect} pixels)`;
    const originalSize = original?.naturalWidth
      ? { width: original.naturalWidth, height: original.naturalHeight }
      : sourceSize();
    originalRow.hidden = !originalSize;
    originalLabel.textContent = sizeLabel(originalSize);
    const scale = Number.parseInt(picture.output, 10);
    renderedLabel.textContent = sizeLabel(showsOriginal && originalSize
      ? { width: originalSize.width * scale, height: originalSize.height * scale }
      : picture.frameSize);

    // A picture in its own colors has no sixteen-color palette.
    paletteSection.hidden = ownColors;
    const source = picture.sourcePalette;
    const showSource = showsOriginal && source;
    const colors = showSource ? source : picture.displayPalette;
    paletteKind.textContent = showSource ? "Source" : "Normalized";
    for (const [index, swatch] of swatches.entries()) {
      const color = colors[index];
      const used = color && (!source || source[index] !== null);
      const hex = used ? hexColor(color) : "#000000";
      const tooltip = `${COLOR_NAMES[index]}, ${used ? hex : "not used"}`;
      swatch.className = used ? "palette-swatch" : "palette-swatch palette-unused";
      swatch.style.backgroundColor = hex;
      if (swatch.title !== tooltip) {
        swatch.title = tooltip;
        swatch.setAttribute("aria-label", tooltip);
      }
    }

    crt.disabled = reducedMotion.matches && picture.state.display?.sourceKind === "related";
    crt.textContent = picture.mode === "pixels" ? "Turn on CRT" : "Turn off CRT";
    const kind = SLIDERS[display?.activeRenderer ?? "vice"];
    for (const { key, input, output } of sliders) {
      const name = `${kind.prefix}${key[0].toUpperCase()}${key.slice(1)}`;
      if (input.name !== name) {
        Object.assign(input, { name, min: kind[key].min, max: kind[key].max, step: kind[key].step });
      }
      const value = picture.settings[name];
      input.valueAsNumber = value;
      input.setAttribute("aria-valuetext", kind.text(value));
      output.textContent = kind.text(value);
    }
    place();
  }

  function place() {
    if (!open || panel.hidden || panel.inert || !floating.matches) return;
    const artwork = trigger.getBoundingClientRect();
    const wanted = moved ?? { x: artwork.right + PANEL_GAP, y: artwork.top };
    shown = {
      x: keepInView(wanted.x, panel.offsetWidth, doc.documentElement.clientWidth),
      y: keepInView(wanted.y, panel.offsetHeight, win.innerHeight),
    };
    panel.style.left = `${shown.x}px`;
    panel.style.top = `${shown.y}px`;
  }

  function conceal() {
    panel.hidden = true;
    panel.inert = false;
    panel.removeAttribute("popover");
    drag = null;
    delete panel.dataset.dragging;
  }

  function layout() {
    if (!open) return;
    filename.tabIndex = floating.matches ? 0 : -1;
    if (floating.matches && !artworkVisible) {
      if (panel.hidden || panel.inert) return;
      const leaving = animate({ opacity: win.getComputedStyle(panel).opacity }, { opacity: 0 });
      if (leaving) {
        panel.inert = true;
        leaving.onfinish = conceal;
      } else {
        conceal();
      }
      return;
    }
    if (panel.inert) {
      animation?.cancel();
      panel.inert = false;
    }
    panel.hidden = false;
    if (floating.matches && typeof panel.showPopover === "function") {
      // The top layer keeps a floating panel above ancestor clipping and transforms.
      if (!panel.hasAttribute("popover")) {
        panel.setAttribute("popover", "manual");
        panel.showPopover();
      }
    } else {
      panel.removeAttribute("popover");
    }
    place();
  }

  function moveTo(position) {
    moved = position;
    place();
    moved = shown;
  }

  function restore() {
    moved = null;
    place();
  }

  function animate(from, to) {
    animation?.cancel();
    animation = reducedMotion.matches || typeof panel.animate !== "function" ? null
      : panel.animate([from, to], { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    return animation;
  }

  const away = { opacity: 0, transform: "translateY(0.5rem) scale(0.98)" };
  const visible = { opacity: 1, transform: "none" };

  function show() {
    if (open || trigger.disabled) return;
    const previous = activeInspector.get(doc);
    if (previous && previous !== hide) previous(true, false);
    activeInspector.set(doc, hide);
    open = true;
    moved = null;
    const bounds = trigger.getBoundingClientRect();
    const visibleWidth = Math.min(bounds.right, doc.documentElement.clientWidth) - Math.max(bounds.left, 0);
    const visibleHeight = Math.min(bounds.bottom, win.innerHeight) - Math.max(bounds.top, 0);
    artworkVisible = visibleWidth > 0 && visibleHeight > 0 &&
      visibleWidth * visibleHeight >= bounds.width * bounds.height * MIN_ARTWORK_VISIBILITY;
    trigger.setAttribute("aria-expanded", "true");
    layout();
    update();
    if (!panel.hidden && !panel.inert) animate(away, visible);

    const listeners = new win.AbortController();
    const { signal } = listeners;
    doc.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        hide();
      }
    }, { signal });
    floating.addEventListener("change", layout, { signal });
    const observer = new win.ResizeObserver(place);
    observer.observe(trigger);
    observer.observe(panel);
    // Scrolling only suspends the floating panel. Its open state and drag position are retained.
    const visibility = new win.IntersectionObserver(entries => {
      if (signal.aborted) return;
      const visibleNow = entries.at(-1).intersectionRatio >= MIN_ARTWORK_VISIBILITY;
      if (visibleNow === artworkVisible) return;
      artworkVisible = visibleNow;
      layout();
    }, { threshold: MIN_ARTWORK_VISIBILITY });
    visibility.observe(trigger);
    const refreshPlacement = () => {
      if (!floating.matches) return;
      // Take a fresh measurement even when Chromium skips a small scroll step.
      visibility.takeRecords();
      visibility.unobserve(trigger);
      visibility.observe(trigger);
      place();
    };
    win.addEventListener("resize", refreshPlacement, { signal });
    win.addEventListener("scroll", refreshPlacement, { capture: true, passive: true, signal });
    placement = () => {
      listeners.abort();
      observer.disconnect();
      visibility.disconnect();
    };
  }

  function hide(immediate = false, restoreFocus = true) {
    if (!open && panel.hidden) return;
    open = false;
    placement?.();
    placement = null;
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus && panel.contains(root.activeElement)) trigger.focus({ preventScroll: true });
    const finish = () => {
      conceal();
      if (activeInspector.get(doc) === hide) activeInspector.delete(doc);
    };
    if (immediate || panel.hidden || panel.inert) {
      animation?.cancel();
      finish();
    } else {
      const leaving = animate(visible, away);
      if (leaving) leaving.onfinish = finish;
      else finish();
    }
  }

  const listeners = new win.AbortController();
  const { signal } = listeners;
  trigger.addEventListener("click", () => open ? hide() : show());
  closeButton.addEventListener("click", () => hide());
  originalSlot.addEventListener("slotchange", update);
  picture.addEventListener("load", update, { capture: true, signal });
  reducedMotion.addEventListener("change", update, { signal });
  for (const { input } of sliders) {
    input.addEventListener("input", () => {
      picture[input.name] = input.valueAsNumber;
      update();
    });
  }
  find("inspector-reset").addEventListener("click", () => {
    const settings = { ...picture.settings };
    for (const { input } of sliders) settings[input.name] = initialSettings[input.name];
    picture.settings = settings;
    update();
  });
  crt.addEventListener("click", () => {
    picture.mode = picture.mode === "pixels" ? "display" : "pixels";
    update();
  });
  panel.addEventListener("pointerdown", event => {
    if (!open || !floating.matches || event.button !== 0 ||
        event.target.closest("input, button, a, label")) return;
    animation?.cancel();
    drag = { pointer: event.pointerId, x: event.clientX - shown.x, y: event.clientY - shown.y };
    panel.setPointerCapture(event.pointerId);
    panel.dataset.dragging = "";
    event.preventDefault();
  });
  panel.addEventListener("pointermove", event => {
    if (!open || drag?.pointer !== event.pointerId) return;
    moveTo({ x: event.clientX - drag.x, y: event.clientY - drag.y });
  });
  const endDrag = event => {
    if (drag?.pointer !== event.pointerId) return;
    drag = null;
    delete panel.dataset.dragging;
  };
  panel.addEventListener("pointerup", endDrag);
  panel.addEventListener("pointercancel", endDrag);
  panel.addEventListener("lostpointercapture", endDrag);
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  filename.addEventListener("keydown", event => {
    const step = steps[event.key];
    if (!open || !floating.matches || (!step && event.key !== "Home")) return;
    event.preventDefault();
    if (!step) {
      restore();
      return;
    }
    const distance = event.shiftKey ? 40 : 8;
    moveTo({ x: shown.x + step[0] * distance, y: shown.y + step[1] * distance });
  });
  filename.addEventListener("dblclick", restore);

  update();
  return {
    update,
    disconnect() {
      hide(true, false);
      listeners.abort();
      trigger.before(canvas);
      trigger.remove();
      styles.remove();
      caption.remove();
      panel.remove();
    },
  };
}
