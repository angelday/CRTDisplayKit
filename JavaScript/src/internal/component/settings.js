// The component's rendering settings: VICE's, whose names carry a vice prefix, chipRevision, and CRT-Geom Deluxe's,
// whose names carry a crtGeomDeluxe prefix. The controller keeps VICE's under VICE's own names.
import { DEFAULT_DISPLAY_SETTINGS, normalizeDisplaySettings } from "../settings.js";

const capitalized = (key) => key[0].toUpperCase() + key.slice(1);

// Public name -> the controller's name.
const FIELDS = Object.freeze(
  Object.fromEntries(
    Object.keys(DEFAULT_DISPLAY_SETTINGS).map((key) => [
      key === "chipRevision" || key.startsWith("crtGeomDeluxe") ? key : `vice${capitalized(key)}`,
      key,
    ]),
  ),
);

export const DEFAULT_COMPONENT_SETTINGS = Object.freeze(
  Object.fromEntries(Object.entries(FIELDS).map(([name, key]) => [name, DEFAULT_DISPLAY_SETTINGS[key]])),
);

// The controller's settings for public ones.
export function controllerSettings(values) {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [FIELDS[name], value]));
}

export function normalizeComponentSettings(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("settings must be an object");
  }
  for (const name of Object.keys(overrides)) {
    if (!Object.hasOwn(FIELDS, name)) {
      throw new TypeError(`unknown setting: ${name}`);
    }
  }
  return componentSettings(normalizeDisplaySettings(controllerSettings(overrides)));
}

// Public settings for the controller's: the inverse of controllerSettings.
export function componentSettings(settings) {
  return Object.freeze(Object.fromEntries(Object.entries(FIELDS).map(([name, key]) => [name, settings[key]])));
}

// The controller's state with its settings under their public names.
export function componentDisplayState(state) {
  return Object.freeze({ ...state, settings: componentSettings(state.settings) });
}
