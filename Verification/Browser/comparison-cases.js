import {normalizeSettings} from "/JavaScript/src/internal/contract.js";
import reference from "./reference.json" with {type: "json"};

export const patterns = ["all-color-bands", "alternating-chroma", "edges", "impulses"];
export const outputs = ["signal-rgb", "2x", "3x"];
export const referenceSettings = Object.freeze(reference.referenceDefaults);

export function settingProfiles() {
  const profiles = [
    {name: "public-defaults"},
    {name: "original-reference", settings: referenceSettings},
  ];
  for (const chipRevision of ["vicii-normal", "vicii-first"]) {
    for (const hanoverBars of [false, true]) {
      for (const chromaSubsampling of [false, true]) {
        for (const delay of ["off", "u-only-1084", "full-chroma"]) {
          for (const scanLines of [false, true]) {
            const settings = normalizeSettings({chipRevision, hanoverBars, chromaSubsampling,
              delayLine: delay !== "off", delayType: delay === "off" ? "full-chroma" : delay, scanLines});
            profiles.push({name: `${chipRevision}/hanover-${hanoverBars}/sub-${chromaSubsampling}/delay-${delay}/scan-${scanLines}`, settings});
          }
        }
      }
    }
  }
  for (const [name, overrides] of [
    ["brightness-min", {brightness: 0}], ["brightness-max", {brightness: 100}],
    ["contrast-min", {contrast: 0}], ["contrast-fractional", {contrast: 57.25}],
    ["saturation-min", {saturation: 0}], ["saturation-max", {saturation: 100}],
    ["combined-controls", {brightness: 77.5, contrast: 12.375, saturation: 83.25}],
    ["fractional-controls", {brightness: 23.75, contrast: 99.125, saturation: 61.25}],
  ]) profiles.push({name, settings: normalizeSettings(overrides)});
  return profiles;
}

export const sequence = [
    ["all-color-bands", {scanLines: true}, "2x"],
    ["impulses", {scanLines: false}, "2x"],
    ["alternating-chroma", {scanLines: true, delayLine: false}, "2x"],
    ["edges", {scanLines: false, chromaSubsampling: false}, "2x"],
    ["impulses", {scanLines: true, hanoverBars: true}, "3x"],
    ["all-color-bands", {scanLines: false, delayType: "u-only-1084"}, "3x"],
    ["alternating-chroma", {chipRevision: "vicii-first", scanLines: true}, "3x"],
    ["edges", {scanLines: false, saturation: 0}, "3x"],
    ["impulses", {brightness: 0, contrast: 0}, "signal-rgb"],
    ["all-color-bands", {}, "3x"],
    ["edges", {scanLines: false}, "signal-rgb"],
    ["alternating-chroma", referenceSettings, "2x"],
  ];
