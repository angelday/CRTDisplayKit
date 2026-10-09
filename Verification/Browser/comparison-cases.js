// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {normalizeSettings, DEFAULT_SETTINGS, COLODORE_REFERENCE_SETTINGS} from "/Browser/src/contract.js";

export const patterns = ["all-color-bands", "alternating-chroma", "edges", "impulses"];
export const outputs = ["signal-rgb", "presentation-2x", "presentation-3x"];

export function settingProfiles() {
  const profiles = [
    {name: "public-defaults", settings: DEFAULT_SETTINGS},
    {name: "original-reference", settings: COLODORE_REFERENCE_SETTINGS},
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
    ["all-color-bands", {scanLines: true}, "presentation-2x"],
    ["impulses", {scanLines: false}, "presentation-2x"],
    ["alternating-chroma", {scanLines: true, delayLine: false}, "presentation-2x"],
    ["edges", {scanLines: false, chromaSubsampling: false}, "presentation-2x"],
    ["impulses", {scanLines: true, hanoverBars: true}, "presentation-3x"],
    ["all-color-bands", {scanLines: false, delayType: "u-only-1084"}, "presentation-3x"],
    ["alternating-chroma", {chipRevision: "vicii-first", scanLines: true}, "presentation-3x"],
    ["edges", {scanLines: false, saturation: 0}, "presentation-3x"],
    ["impulses", {brightness: 0, contrast: 0}, "signal-rgb"],
    ["all-color-bands", {}, "presentation-3x"],
    ["edges", {scanLines: false}, "signal-rgb"],
    ["alternating-chroma", COLODORE_REFERENCE_SETTINGS, "presentation-2x"],
  ];
