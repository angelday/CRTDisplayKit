// Attribute/property names and parsing rules shared by markup and typed setters.
import { DEFAULT_OUTPUT, validateOutput } from "../contract.js";
import { C64ImportError } from "../import.js";
import { DEFAULT_RENDERER, RENDERERS } from "../controller.js";
import { DEFAULT_CRT_GEOM_DELUXE_SETTINGS } from "../crt-geom-deluxe/settings.js";
import { DEFAULT_PIXEL_ASPECT, pixelAspectValue } from "../geometry.js";
import { DEFAULT_COMPONENT_SETTINGS, normalizeComponentSettings } from "./settings.js";

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const capitalized = (name) => name[0].toUpperCase() + name.slice(1);

// VICE's settings carry its name, as in its settings dialog; the chip revision selects its VIC-II model. CRT-Geom
// Deluxe's carry its name, with MAME's slider names.
export const SETTING_ATTRIBUTES = Object.freeze({
  "chip-revision": "chipRevision",
  "vice-brightness": "viceBrightness",
  "vice-contrast": "viceContrast",
  "vice-saturation": "viceSaturation",
  "vice-tint": "viceTint",
  "vice-gamma": "viceGamma",
  "vice-blur": "viceBlur",
  "vice-scanline-shade": "viceScanlineShade",
  "vice-odd-line-offset": "viceOddLineOffset",
  "vice-u-only-delay-line": "viceUOnlyDelayLine",
  ...Object.fromEntries(
    Object.keys(DEFAULT_CRT_GEOM_DELUXE_SETTINGS).map((key) => [`crt-geom-deluxe-${kebab(key)}`, `crtGeomDeluxe${capitalized(key)}`]),
  ),
});
export const CONTROL_ATTRIBUTES = Object.freeze({
  renderer: "renderer",
  "pixel-aspect": "pixelAspect",
  output: "output",
  mode: "mode",
  "aspect-correction": "aspectCorrection",
  playing: "playing",
  "phase-duration": "phaseDurationMilliseconds",
});
export const CONTROL_DEFAULTS = Object.freeze({
  renderer: DEFAULT_RENDERER,
  pixelAspect: DEFAULT_PIXEL_ASPECT,
  output: DEFAULT_OUTPUT,
  mode: "display",
  aspectCorrection: true,
  playing: true,
  phaseDurationMilliseconds: 20,
});
export const ATTRIBUTE_PROPERTIES = Object.freeze({ ...SETTING_ATTRIBUTES, ...CONTROL_ATTRIBUTES });

export function componentError(code, details = {}, cause) {
  const error = new C64ImportError("component", code, details);
  if (cause !== undefined) {
    error.cause = cause;
  }
  return error;
}

export function booleanAttribute(value) {
  const text = value.trim().toLowerCase();
  if (text === "" || text === "true") {
    return true;
  }
  if (text === "false") {
    return false;
  }
  throw componentError("invalidAttribute");
}

export function parseAttribute(name, value) {
  const property = ATTRIBUTE_PROPERTIES[name];
  if (!property) {
    throw componentError("invalidAttribute", { attribute: name });
  }
  const defaultValue = SETTING_ATTRIBUTES[name]
    ? DEFAULT_COMPONENT_SETTINGS[property]
    : CONTROL_DEFAULTS[property];
  if (value === null) {
    return defaultValue;
  }
  try {
    let parsed = value;
    if (typeof defaultValue === "boolean") {
      parsed = booleanAttribute(value);
    }
    if (typeof defaultValue === "number") {
      if (!value.trim()) {
        throw Error("empty numeric value");
      }
      parsed = Number(value);
    }
    if (SETTING_ATTRIBUTES[name]) {
      normalizeComponentSettings({ [property]: parsed });
    } else if (property === "renderer" && !RENDERERS.includes(parsed)) {
      throw Error("invalid renderer");
    } else if (property === "pixelAspect") {
      // A preset's name, or a number.
      parsed = parsed.trim();
      if (!/^[a-z]/.test(parsed)) {
        parsed = parsed ? Number(parsed) : NaN;
      }
      pixelAspectValue(parsed);
    } else if (property === "output") {
      validateOutput(parsed);
    } else if (property === "mode" && !["pixels", "display"].includes(parsed)) {
      throw Error("invalid mode");
    } else if (
      property === "phaseDurationMilliseconds" &&
      (!Number.isFinite(parsed) || parsed < 1)
    ) {
      throw Error("invalid phase duration");
    }
    return parsed;
  } catch (cause) {
    throw componentError("invalidAttribute", { attribute: name, value }, cause);
  }
}
