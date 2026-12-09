// The display's settings, as the controller keeps them: VICE's in its dialog units under VICE's names, the chip
// revision, which selects VICE's VIC-II model, and CRT-Geom Deluxe's in MAME's units with a crtGeomDeluxe prefix.
import { DEFAULT_CHIP_REVISION, DEFAULT_VICE_SETTINGS, normalizeVICESettings, validateChipRevision } from "./vice/settings.js";
import { DEFAULT_CRT_GEOM_DELUXE_SETTINGS, normalizeCRTGeomDeluxeSettings } from "./crt-geom-deluxe/settings.js";

const PREFIX = "crtGeomDeluxe";
const prefixed = (key) => PREFIX + key[0].toUpperCase() + key.slice(1);
const DELUXE_KEYS = Object.freeze(Object.fromEntries(Object.keys(DEFAULT_CRT_GEOM_DELUXE_SETTINGS).map((key) => [prefixed(key), key])));

export const DEFAULT_DISPLAY_SETTINGS = Object.freeze({
  chipRevision: DEFAULT_CHIP_REVISION,
  ...DEFAULT_VICE_SETTINGS,
  ...Object.fromEntries(Object.entries(DELUXE_KEYS).map(([name, key]) => [name, DEFAULT_CRT_GEOM_DELUXE_SETTINGS[key]])),
});

export function normalizeDisplaySettings(overrides = {}) {
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new TypeError("settings must be an object");
  }
  const vice = {};
  const deluxe = {};
  let chipRevision = DEFAULT_CHIP_REVISION;
  for (const [name, value] of Object.entries(overrides)) {
    if (name === "chipRevision") chipRevision = validateChipRevision(value);
    else if (Object.hasOwn(DELUXE_KEYS, name)) deluxe[DELUXE_KEYS[name]] = value;
    else vice[name] = value;
  }
  return Object.freeze({
    chipRevision,
    ...normalizeVICESettings(vice),
    ...Object.fromEntries(Object.entries(normalizeCRTGeomDeluxeSettings(deluxe)).map(([key, value]) => [prefixed(key), value])),
  });
}

// VICE's settings in its dialog units, without the chip revision.
export function viceSettings(settings) {
  return Object.fromEntries(Object.keys(DEFAULT_VICE_SETTINGS).map((key) => [key, settings[key]]));
}

// CRT-Geom Deluxe's settings under their own names.
export function crtGeomDeluxeSettings(settings) {
  return Object.freeze(Object.fromEntries(Object.entries(DELUXE_KEYS).map(([name, key]) => [key, settings[name]])));
}
