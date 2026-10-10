// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Shared Node/browser consumer of the public import API, with no copied matching logic.
const raster = (api, value) => api.createDecodedRGBAImage({...value, rgba: Uint8Array.from(value.rgba)});
const metadata = (api, bytes) => bytes ? api.readPNGMetadata(Uint8Array.from(bytes)) : null;
export const errorTrace = error => ({domain: error.domain, code: error.code, details: error.details});
export function acceptedTrace(a) {
  return {sourceColors: a.sourceColors, acceptedMappings: a.acceptedMappings, width: a.sourceImage.width, height: a.sourceImage.height,
    sourceRGBA: Array.from(a.sourceImage.rgba), colorSpace: a.sourceImage.colorSpace, alphaMode: a.sourceImage.alphaMode,
    indices: Array.from(a.indexedImage.indices), mask: Array.from(a.transparentPixelMask), hasTransparency: a.hasTransparency,
    used: Array.from(a.usedCanonicalIndices), unused: Array.from(a.unusedCanonicalIndices), preview: Array.from(a.canonicalPreview().rgba)};
}
function edit(state, commands = []) {
  for (const op of commands) {
    if (op.op === "assign") state.assign(op.color ?? state.sourceColors[op.sourceIndex], op.targetIndex);
    else if (op.op === "swap") state.swap(state.sourceColors[op.first], state.sourceColors[op.second]);
    else if (op.op === "reset") state.resetToInitialMappings();
    else if (op.op === "replace") state.replaceMappings(state.sourceColors.map((sourceColor, i) => ({sourceColor, targetIndex: op.targets[i]})));
    else throw new Error(`unknown verification edit: ${op.op}`);
  }
}
export function execute(api, input) {
  const prepare = (image, bytes, options = {}) => api.prepareImageImport(raster(api, image), {
    metadata: metadata(api, bytes), diagnosticColorLimit: options.diagnosticColorLimit ?? 256, limits: options.limits ?? api.DEFAULT_IMPORT_LIMITS});
  if (input.type === "mapping") {
    const state=api.createPaletteMappingState({sourceColors:input.sourceColors,mappings:input.mappings});edit(state,input.edits);
    return {sourceColors:state.sourceColors,mappings:state.mappings,row:Array.from(state.targetPaletteIndices)};
  }
  if (input.type === "metadata") return {metadata: metadata(api, input.metadataBytes)};
  if (input.type === "scan") return api.scanSourceColors(Uint8Array.from(input.rgba), {stoppingAfter: input.limit});
  if (input.type === "ordering") return {colors: api.orderSourceColors(input.colors, metadata(api, input.metadataBytes))};
  if (input.type === "alignment") {
    const first = raster(api, input.first), second = raster(api, input.second);
    const result = {evenIndex: api.evenColumnPhaseIndex(first, second), reversedEvenIndex: api.evenColumnPhaseIndex(second, first),
      firstBias: api.evenColumnPairingBias(first), secondBias: api.evenColumnPairingBias(second)};
    try { result.rgba = Array.from(api.reconstructIntent({evenColumns: first, oddColumns: second}).rgba); }
    catch (error) { result.reconstructionError = errorTrace(error); }
    return result;
  }
  if (input.type === "phase") {
    const pair = api.prepareRelatedPhases({phaseA: prepare(input.phaseA), phaseB: prepare(input.phaseB),
      evenColumnPhase: input.evenColumnPhase ?? "phaseB", limits: input.limits ?? api.DEFAULT_IMPORT_LIMITS});
    const state = pair.intent.makeMappingState(); edit(state, input.edits);
    const accepted = pair.accept(state);
    return {intent: acceptedTrace(accepted.intent), phaseA: acceptedTrace(accepted.phaseA), phaseB: acceptedTrace(accepted.phaseB),
      sharedMappings: accepted.sharedMappings, phaseOnlyMappings: accepted.phaseOnlyMappings, phaseOnlyColors: pair.phaseOnlyColors,
      row: Array.from(state.targetPaletteIndices), evenColumnPhase: accepted.evenColumnPhase};
  }
  const prepared = prepare(input.image, input.metadataBytes, input), state = prepared.makeMappingState(), initial = prepared.accept();
  edit(state, input.edits);
  const accepted = prepared.accept(input.explicitMappings ?? state);
  return {status: prepared.status, sourceColors: prepared.sourceColors, proposedMappings: prepared.proposedMappings,
    row: Array.from(state.targetPaletteIndices), mappings: state.mappings, metadata: prepared.pngMetadata,
    initial: acceptedTrace(initial), accepted: acceptedTrace(accepted)};
}
export function runCases(api, input) {
  return {schemaVersion: 1, cases: input.cases.map(item => {
    try { return {id: item.id, result: execute(api, item)}; }
    catch (error) {
      if (!(error instanceof api.C64ImportError)) throw error;
      return {id: item.id, error: errorTrace(error)};
    }
  })};
}
// Recursive key sorting allows exact JSON comparison in both browser engines.
export function stableJSON(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJSON).join(",")}]`;
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableJSON(value[k])}`).join(",")}}`;
}
export function compareReports(actual, expected) {
  if (actual.schemaVersion !== expected.schemaVersion) return ["$schema-version"];
  if (actual.cases.length !== expected.cases.length) return ["$case-count"];
  return actual.cases.flatMap((item, i) => stableJSON(item) === stableJSON(expected.cases[i]) ? [] : [item.id]);
}
