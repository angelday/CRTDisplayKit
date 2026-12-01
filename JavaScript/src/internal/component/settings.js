// The component's rendering settings: one flat object whose names carry their
// renderer, colodore* and vice*, plus chipRevision, which both renderers share.
// The controller keeps them as Colodore settings and VICE settings.
import { DEFAULT_SETTINGS, normalizeSettings } from "../contract.js";
import { DEFAULT_VICE_SETTINGS, normalizeVICESettings } from "../vice/settings.js";

const capitalized = (key) => key[0].toUpperCase() + key.slice(1);

// Public name -> [group, the controller's name].
const FIELDS = Object.freeze(
  Object.fromEntries([
    ...Object.keys(DEFAULT_SETTINGS).map((key) =>
      key === "chipRevision" ? [key, ["settings", key]] : [`colodore${capitalized(key)}`, ["settings", key]],
    ),
    ...Object.keys(DEFAULT_VICE_SETTINGS).map((key) => [`vice${capitalized(key)}`, ["viceSettings", key]]),
  ]),
);

export const DEFAULT_COMPONENT_SETTINGS = Object.freeze(
  Object.fromEntries(
    Object.entries(FIELDS).map(([name, [group, key]]) => [
      name,
      (group === "settings" ? DEFAULT_SETTINGS : DEFAULT_VICE_SETTINGS)[key],
    ]),
  ),
);

// The controller's settings for public ones: { settings, viceSettings }.
export function controllerSettings(values) {
  const groups = { settings: {}, viceSettings: {} };
  for (const [name, value] of Object.entries(values)) {
    const [group, key] = FIELDS[name];
    groups[group][key] = value;
  }
  return groups;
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
  const groups = controllerSettings(overrides);
  const normalized = {
    settings: normalizeSettings(groups.settings),
    viceSettings: normalizeVICESettings(groups.viceSettings),
  };
  return componentSettings(normalized);
}

// Public settings for the controller's: the inverse of controllerSettings.
export function componentSettings(groups) {
  return Object.freeze(
    Object.fromEntries(Object.entries(FIELDS).map(([name, [group, key]]) => [name, groups[group][key]])),
  );
}

// The controller's state with its two settings groups as one public settings object.
export function componentDisplayState(state) {
  const { settings, viceSettings, ...rest } = state;
  return Object.freeze({ ...rest, settings: componentSettings({ settings, viceSettings }) });
}
