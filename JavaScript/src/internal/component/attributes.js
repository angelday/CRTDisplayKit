// Attribute/property names and parsing rules shared by markup and typed setters.
import {
  DEFAULT_SETTINGS,
  DEFAULT_OUTPUT,
  normalizeSettings,
  outputDimensions,
} from "../contract.js";
import { C64ImportError } from "../import.js";

export const SETTING_ATTRIBUTES = Object.freeze({
  brightness: "brightness",
  contrast: "contrast",
  saturation: "saturation",
  scanlines: "scanLines",
  "hanover-bars": "hanoverBars",
  "chroma-subsampling": "chromaSubsampling",
  "delay-line": "delayLine",
  "delay-type": "delayType",
  "chip-revision": "chipRevision",
});
export const CONTROL_ATTRIBUTES = Object.freeze({
  output: "output",
  mode: "mode",
  "aspect-correction": "aspectCorrection",
  playing: "playing",
  "phase-duration": "phaseDurationMilliseconds",
});
export const CONTROL_DEFAULTS = Object.freeze({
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
    ? DEFAULT_SETTINGS[property]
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
      normalizeSettings({ [property]: parsed });
    } else if (property === "output") {
      outputDimensions(parsed, { width: 1, height: 1 });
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
