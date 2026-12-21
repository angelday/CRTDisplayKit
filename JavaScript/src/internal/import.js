import {KNOWN_PALETTE_DATA} from "./import/known-palette-data.js";
// Data-only native import/phase contract port. No DOM, codec, renderer, or clock.
import { rgbToLab, ciede2000, hungarianAssignment } from "./import/math.js";
import {
  recognizeKnownPalette,
  matchKnownPalette,
  matchDeclaredPalette,
} from "./import/known-palettes.js";
import {
  CANONICAL_PALETTE,
  CANONICAL_COLOR_NAMES,
  DEFAULT_IMPORT_LIMITS,
  C64ImportError,
  importValueKinds,
  colorKey,
  ownColor,
  fail,
  byteArray,
  validateDimensions,
  validateLimits,
  validateMappings,
} from "./import/shared.js";
export { CANONICAL_PALETTE, CANONICAL_COLOR_NAMES, DEFAULT_IMPORT_LIMITS, C64ImportError };
import { isPNGMetadata } from "./import/png-metadata.js";
export { readPNGMetadata } from "./import/png-metadata.js";

// WeakMaps hold private state; byte-buffer getters return owned copies.
const decodedStorage = new WeakMap(),
  preparedStorage = new WeakMap(),
  acceptedStorage = new WeakMap();
const mappingStorage = new WeakMap(),
  relatedStorage = new WeakMap();

const immutableColors = (colors) => Object.freeze(colors.map(ownColor));

const immutableMappings = (mappings) =>
  Object.freeze(
    mappings.map((m) =>
      Object.freeze({ sourceColor: ownColor(m.sourceColor), targetIndex: m.targetIndex }),
    ),
  );

const canonicalLookup = new Map(CANONICAL_PALETTE.map((c, i) => [colorKey(c), i]));
// The palettes an unrecognized source is matched against, in Lab, indexed by
// C64 color index: Pepto's, which earlier imports were matched against alone,
// and the canonical VICE palette. See C64ImportMapping.swift.
const peptoPalette = KNOWN_PALETTE_DATA.find(p => p.id === "pepto-default").entries;
const perceptualReferenceLabs = [
  [...peptoPalette].sort((a, b) => a[1] - b[1])
    .map(([rgb]) => rgbToLab({r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255})),
  CANONICAL_PALETTE.map((color) => rgbToLab(color)),
];
const targetIndices = Array.from({ length: 16 }, (_, i) => i);

class DecodedRGBAImage {
  constructor(values) {
    decodedStorage.set(this, values);
    importValueKinds.set(this, "decoded");
    Object.freeze(this);
  }

  get width() {
    return decodedStorage.get(this).width;
  }

  get height() {
    return decodedStorage.get(this).height;
  }

  get rowBytes() {
    return this.width * 4;
  }

  get colorSpace() {
    return decodedStorage.get(this).colorSpace;
  }

  get alphaMode() {
    return decodedStorage.get(this).alphaMode;
  }

  get rgba() {
    return new Uint8Array(decodedStorage.get(this).rgba);
  }
}

export function createDecodedRGBAImage({
  width,
  height,
  rgba,
  colorSpace = "sRGB",
  alphaMode = "straight",
}) {
  const count = validateDimensions(width, height),
    supplied = byteArray(rgba);
  if (count !== supplied.length) {
    fail("preparation", "invalidRGBACount", { expected: count, actual: supplied.length });
  }
  const bytes = new Uint8Array(supplied);
  if (count !== bytes.length) {
    fail("preparation", "invalidRGBACount", { expected: count, actual: bytes.length });
  }
  if (!["sRGB", "deviceRGB"].includes(colorSpace)) {
    fail("preparation", "invalidColorSpace");
  }
  if (!["straight", "premultiplied"].includes(alphaMode)) {
    fail("preparation", "invalidAlphaMode");
  }
  if (alphaMode === "premultiplied") {
    for (let offset = 0; offset < count; offset += 4) {
      if ([0, 1, 2].some((c) => bytes[offset + c] > bytes[offset + 3])) {
        fail("preparation", "invalidPremultipliedPixel", { offset });
      }
    }
  }
  return new DecodedRGBAImage({ width, height, rgba: bytes, colorSpace, alphaMode });
}

function asDecodedImage(image) {
  return decodedStorage.has(image) ? image : createDecodedRGBAImage(image);
}

export function scanSourceColors(rgba, { stoppingAfter = Number.MAX_SAFE_INTEGER } = {}) {
  const bytes = byteArray(rgba, "mapping");
  if (bytes.length % 4) {
    fail("mapping", "invalidRGBACount", {
      expected: Math.floor(bytes.length / 4) * 4,
      actual: bytes.length,
    });
  }
  if (!Number.isSafeInteger(stoppingAfter) || stoppingAfter < 0) {
    fail("mapping", "invalidScanLimit");
  }
  const seen = new Set(),
    colors = [];
  for (let i = 0; i < bytes.length; i += 4) {
    const alpha = bytes[i + 3];
    if (alpha === 0) {
      continue;
    }
    if (alpha !== 255) {
      fail("mapping", "partiallyTransparentPixel", { alpha });
    }
    const color = { r: bytes[i], g: bytes[i + 1], b: bytes[i + 2] },
      key = colorKey(color);
    if (!seen.has(key)) {
      seen.add(key);
      colors.push(ownColor(color));
      if (colors.length > stoppingAfter) {
        return Object.freeze({ colors: Object.freeze(colors), exceededLimit: true });
      }
    }
  }
  if (!colors.length) {
    fail("mapping", "noPixels");
  }
  return Object.freeze({ colors: Object.freeze(colors), exceededLimit: false });
}

export function orderSourceColors(colors, metadata = null) {
  const unplaced = immutableColors(colors).slice(),
    ordered = [];
  if (!metadata?.isIndexed || !metadata.palette) {
    return Object.freeze(unplaced);
  }

  const distance = (a, b) => (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;

  for (const entry of metadata.palette) {
    let nearest = -1,
      minimum = Number.MAX_VALUE;
    for (let i = 0; i < unplaced.length; i++) {
      const d = distance(unplaced[i], entry);
      if (d < minimum) {
        minimum = d;
        nearest = i;
      }
    }
    if (nearest >= 0 && minimum <= 48) {
      ordered.push(unplaced.splice(nearest, 1)[0]);
    }
  }
  return Object.freeze([...ordered, ...unplaced]);
}

// Prefer exact palette recognition before solving a one-to-one perceptual assignment.
function proposeAvailableMappings(colors, available = targetIndices) {
  if (!colors.length) {
    return Object.freeze([]);
  }
  const known = recognizeKnownPalette(colors, available);
  if (known) {
    return immutableMappings(
      colors.map((sourceColor, i) => ({ sourceColor, targetIndex: known[i] })),
    );
  }
  // Each reference proposes an assignment, and the one whose colors sit closer
  // overall wins; a tie keeps Pepto's, the earlier sole reference.
  const labs = colors.map((c) => rgbToLab(c));
  let best = null;
  for (const reference of perceptualReferenceLabs) {
    const costs = labs.map((lab) => available.map((index) => ciede2000(lab, reference[index])));
    const assignment = hungarianAssignment(costs);
    // Summed in source order, as the native matcher does, so ties agree.
    let cost = 0;
    for (let i = 0; i < costs.length; i += 1) cost += costs[i][assignment[i]];
    if (best === null || cost < best.cost) best = { cost, assignment };
  }
  return immutableMappings(
    colors.map((sourceColor, i) => ({ sourceColor, targetIndex: available[best.assignment[i]] })),
  );
}

// The CIEDE2000 distance within which every proposed color must sit for a picture's colors to count as C64 colors, as
// C64ImageImportAnalyzer.c64ColorTolerance states it. Every catalog palette stays within 19.4 of the colors its
// indices map to, while sixteen-color palettes of other machines move some color by more than 31.
export const C64_COLOR_TOLERANCE = 22;

// The farthest a mapping moves a source color: the CIEDE2000 distance from a source color to its index's color, in the
// nearer of the two palettes proposals match against, Pepto's and the canonical one.
export function largestProposedColorDistance(mappings) {
  let largest = 0;
  for (const { sourceColor, targetIndex } of mappings) {
    const lab = rgbToLab(sourceColor);
    largest = Math.max(largest, Math.min(...perceptualReferenceLabs.map((reference) => ciede2000(lab, reference[targetIndex]))));
  }
  return largest;
}

// Whether a prepared import's colors are C64 colors: canonical, a known palette's, or each within C64_COLOR_TOLERANCE
// of the C64 color the proposal maps it to.
export function hasC64Colors(prepared) {
  return (
    prepared.sourcePaletteRecognition.isRecognized ||
    largestProposedColorDistance(prepared.proposedMappings) <= C64_COLOR_TOLERANCE
  );
}

export function proposeMappings(sourceColors) {
  const colors = immutableColors(sourceColors);
  if (colors.length > 16) {
    fail("mapping", "tooManyColors", { count: colors.length, maximum: 16 });
  }
  return proposeAvailableMappings(colors);
}

class PaletteMappingState {
  constructor(colors, mappings) {
    if (!colors.length) {
      fail("mapping", "noPixels");
    }
    if (colors.length > 16) {
      fail("mapping", "tooManyColors", { count: colors.length, maximum: 16 });
    }
    const seen = new Set();
    for (const sourceColor of colors) {
      const key = colorKey(sourceColor);
      if (seen.has(key)) {
        fail("mapping", "duplicateSourceColor", { sourceColor });
      }
      seen.add(key);
    }
    const byColor = validateMappings(colors, mappings),
      targets = colors.map((c) => byColor.get(colorKey(c)));
    const unused = targetIndices.filter((i) => !targets.includes(i));
    mappingStorage.set(this, {
      colors,
      targets,
      unused,
      initialTargets: [...targets],
      initialUnused: [...unused],
    });
    importValueKinds.set(this, "mapping");
    Object.freeze(this);
  }

  get sourceColors() {
    return mappingStorage.get(this).colors;
  }

  get mappings() {
    const state = mappingStorage.get(this);
    return immutableMappings(
      state.colors.map((sourceColor, i) => ({ sourceColor, targetIndex: state.targets[i] })),
    );
  }

  get usedTargetIndices() {
    return Uint8Array.from(mappingStorage.get(this).targets).sort();
  }

  get unusedTargetIndices() {
    return Uint8Array.from(mappingStorage.get(this).unused);
  }

  get targetPaletteIndices() {
    const state = mappingStorage.get(this);
    return Uint8Array.from([...state.targets, ...state.unused]);
  }

  get targetPalette() {
    return Object.freeze(Array.from(this.targetPaletteIndices, (i) => CANONICAL_PALETTE[i]));
  }

  targetIndexFor(color) {
    const state = mappingStorage.get(this),
      i = state.colors.findIndex((c) => colorKey(c) === colorKey(ownColor(color)));
    return i < 0 ? null : state.targets[i];
  }

  sourceColorAssignedTo(target) {
    const state = mappingStorage.get(this),
      i = state.targets.indexOf(target);
    return i < 0 ? null : state.colors[i];
  }

  assign(color, target) {
    if (!Number.isInteger(target) || target < 0 || target > 15) {
      fail("mapping", "invalidTargetIndex", { targetIndex: target });
    }
    const state = mappingStorage.get(this),
      source = ownColor(color),
      i = state.colors.findIndex((c) => colorKey(c) === colorKey(source));
    if (i < 0) {
      fail("mapping", "missingSourceColor", { sourceColor: source });
    }
    if (state.targets[i] === target) {
      return;
    }
    const occupied = state.targets.indexOf(target);
    if (occupied >= 0) {
      [state.targets[i], state.targets[occupied]] = [state.targets[occupied], state.targets[i]];
    } else {
      const slot = state.unused.indexOf(target),
        released = state.targets[i];
      state.targets[i] = target;
      state.unused[slot] = released;
    }
  }

  swap(first, second) {
    const state = mappingStorage.get(this);

    const find = (color) => {
      const c = ownColor(color),
        i = state.colors.findIndex((v) => colorKey(v) === colorKey(c));
      if (i < 0) {
        fail("mapping", "missingSourceColor", { sourceColor: c });
      }
      return i;
    };

    const a = find(first),
      b = find(second);
    [state.targets[a], state.targets[b]] = [state.targets[b], state.targets[a]];
  }

  replaceMappings(mappings) {
    const state = mappingStorage.get(this),
      byColor = validateMappings(state.colors, mappings);
    const next = state.colors.map((c) => byColor.get(colorKey(c))),
      used = new Set(next);
    const unused = [
      ...state.unused.filter((i) => !used.has(i)),
      ...state.targets.filter((i) => !used.has(i)),
    ];
    state.targets = next;
    state.unused = unused;
  }

  resetToInitialMappings() {
    const state = mappingStorage.get(this);
    state.targets = [...state.initialTargets];
    state.unused = [...state.initialUnused];
  }
}

export function createPaletteMappingState({ sourceColors, mappings }) {
  return new PaletteMappingState(immutableColors(sourceColors), mappings);
}

class PreparedImageImport {
  constructor(values) {
    preparedStorage.set(this, values);
    importValueKinds.set(this, "prepared");
    Object.freeze(this);
  }

  get sourceImage() {
    return preparedStorage.get(this).sourceImage;
  }

  get pngMetadata() {
    return preparedStorage.get(this).metadata;
  }

  get sourceColors() {
    return preparedStorage.get(this).colors;
  }

  get sourceColorCount() {
    return this.sourceColors.length;
  }

  get status() {
    return preparedStorage.get(this).status;
  }

  get sourcePaletteRecognition() {
    return preparedStorage.get(this).recognition;
  }

  get proposedMappings() {
    return preparedStorage.get(this).mappings;
  }

  get transparentPixelMask() {
    return new Uint8Array(preparedStorage.get(this).mask);
  }

  get hasTransparency() {
    return preparedStorage.get(this).mask.includes(1);
  }

  get proposedTargetPalette() {
    return this.makeMappingState().targetPalette;
  }

  get canonicalImage() {
    return this.status === "alreadyCanonical" ? this.accept().indexedImage : null;
  }

  makeMappingState() {
    return new PaletteMappingState(this.sourceColors, this.proposedMappings);
  }

  accept(mapping = this.proposedMappings) {
    const supplied = mappingStorage.has(mapping) ? mapping.mappings : mapping;
    const state = preparedStorage.get(this),
      byColor = validateMappings(state.colors, supplied),
      raw = decodedStorage.get(state.sourceImage);
    const indices = new Uint8Array(raw.width * raw.height);
    for (let i = 0; i < indices.length; i++) {
      if (state.mask[i]) {
        continue;
      }
      const offset = i * 4,
        key = (raw.rgba[offset] << 16) | (raw.rgba[offset + 1] << 8) | raw.rgba[offset + 2];
      const target = byColor.get(key);
      if (target === undefined) {
        fail("mapping", "missingSourceColor", {
          sourceColor: ownColor({
            r: raw.rgba[offset],
            g: raw.rgba[offset + 1],
            b: raw.rgba[offset + 2],
          }),
        });
      }
      indices[i] = target;
    }
    const mappings = immutableMappings(
      state.colors.map((sourceColor) => ({
        sourceColor,
        targetIndex: byColor.get(colorKey(sourceColor)),
      })),
    );
    return new AcceptedImageImport({
      ...state,
      prepared: this,
      mappings,
      indices,
      usesProposedMapping: mappings.every(
        (m, i) => m.targetIndex === state.mappings[i].targetIndex,
      ),
    });
  }
}

class AcceptedImageImport {
  constructor(values) {
    acceptedStorage.set(this, values);
    importValueKinds.set(this, "accepted");
    Object.freeze(this);
  }

  get sourceImage() {
    return acceptedStorage.get(this).sourceImage;
  }

  get pngMetadata() {
    return acceptedStorage.get(this).metadata;
  }

  get sourceColors() {
    return acceptedStorage.get(this).colors;
  }

  get preparedImport() {
    return acceptedStorage.get(this).prepared;
  }

  get acceptedMappings() {
    return acceptedStorage.get(this).mappings;
  }

  get sourcePaletteRecognition() {
    return acceptedStorage.get(this).recognition;
  }

  get usesProposedMapping() {
    return acceptedStorage.get(this).usesProposedMapping;
  }

  get indexedImage() {
    const state = acceptedStorage.get(this);
    return Object.freeze({
      width: state.sourceImage.width,
      height: state.sourceImage.height,
      indices: new Uint8Array(state.indices),
    });
  }

  get transparentPixelMask() {
    return new Uint8Array(acceptedStorage.get(this).mask);
  }

  get hasTransparency() {
    return acceptedStorage.get(this).mask.includes(1);
  }

  get usedCanonicalIndices() {
    return Uint8Array.from(this.acceptedMappings.map((m) => m.targetIndex)).sort();
  }

  get unusedCanonicalIndices() {
    const used = new Set(this.usedCanonicalIndices);
    return Uint8Array.from(targetIndices.filter((i) => !used.has(i)));
  }

  canonicalPreview() {
    const state = acceptedStorage.get(this),
      rgba = new Uint8Array(state.indices.length * 4);
    for (let i = 0; i < state.indices.length; i++) {
      if (state.mask[i]) {
        continue;
      }
      const c = CANONICAL_PALETTE[state.indices[i]],
        offset = i * 4;
      rgba[offset] = c.r;
      rgba[offset + 1] = c.g;
      rgba[offset + 2] = c.b;
      rgba[offset + 3] = 255;
    }
    return createDecodedRGBAImage({
      width: state.sourceImage.width,
      height: state.sourceImage.height,
      rgba,
      colorSpace: "deviceRGB",
      alphaMode: "premultiplied",
    });
  }
}

export function prepareImageImport(
  input,
  { metadata = null, diagnosticColorLimit = 256, limits = DEFAULT_IMPORT_LIMITS } = {},
) {
  validateLimits(input.width, input.height, limits);
  if (!Number.isSafeInteger(diagnosticColorLimit) || diagnosticColorLimit < 16) {
    fail("preparation", "invalidDiagnosticColorLimit", { limit: diagnosticColorLimit });
  }
  const sourceImage = asDecodedImage(input),
    raw = decodedStorage.get(sourceImage);
  let scan;
  try {
    scan = scanSourceColors(raw.rgba, { stoppingAfter: diagnosticColorLimit });
  } catch (error) {
    if (error.code === "noPixels") {
      fail("preparation", "noVisiblePixels");
    }
    if (error.code === "partiallyTransparentPixel") {
      fail("preparation", error.code, error.details);
    }
    throw error;
  }
  if (scan.exceededLimit) {
    fail("preparation", "tooManyColors", {
      count: Object.freeze({ kind: "exceeds", value: diagnosticColorLimit }),
      maximum: 16,
    });
  }
  if (scan.colors.length > 16) {
    fail("preparation", "tooManyColors", {
      count: Object.freeze({ kind: "exact", value: scan.colors.length }),
      maximum: 16,
    });
  }
  if (metadata !== null && !isPNGMetadata(metadata)) {
    fail("preparation", "invalidPNGMetadata");
  }
  const ownedMetadata = metadata;
  const colors = orderSourceColors(scan.colors, ownedMetadata);
  const { recognition, mappings } = proposeImport(colors, ownedMetadata);
  return new PreparedImageImport({
    sourceImage,
    metadata: ownedMetadata,
    colors,
    mappings,
    mask: transparencyMask(raw),
    status: recognition.kind === "canonical" ? "alreadyCanonical" : "needsMapping",
    recognition,
  });
}

// How an import's colors are recognized, and the mapping it proposes: canonical colors to their own indices, a known
// palette's to its indices, and any others by perceptual matching.
function proposeImport(colors, metadata) {
  const canonical = colors.every((c) => canonicalLookup.has(colorKey(c)));
  const known = canonical
    ? null
    : (matchDeclaredPalette(colors, metadata) ?? matchKnownPalette(colors, targetIndices));
  const recognition = Object.freeze({
    kind: canonical ? "canonical" : known ? "known" : "inferred",
    isRecognized: canonical || known !== null,
    paletteIDs: Object.freeze(known ? [...known.paletteIDs] : []),
  });
  const mappings = canonical
    ? immutableMappings(
        colors.map((sourceColor) => ({
          sourceColor,
          targetIndex: canonicalLookup.get(colorKey(sourceColor)),
        })),
      )
    : known
      ? immutableMappings(
          colors.map((sourceColor, i) => ({ sourceColor, targetIndex: known.targets[i] })),
        )
      : proposeAvailableMappings(colors);
  return { recognition, mappings };
}

function transparencyMask(raw) {
  const mask = new Uint8Array(raw.width * raw.height);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = raw.rgba[i * 4 + 3] === 0 ? 1 : 0;
  }
  return mask;
}

// Prepares pictures that share one mapping, such as an animation's frames. Each keeps its own colors and transparency,
// and proposes the mapping that the colors of all of them together propose, so a color maps to the same index in every
// picture whichever others it appears with. A picture may be fully clear; together they need a visible pixel, no
// partially transparent pixel, and at most sixteen colors. The result's sourceColors, proposedMappings, and
// sourcePaletteRecognition describe the colors together, and pictures holds each picture's prepared import.
export function prepareSharedImports(
  inputs,
  { diagnosticColorLimit = 256, limits = DEFAULT_IMPORT_LIMITS } = {},
) {
  if (!Number.isSafeInteger(diagnosticColorLimit) || diagnosticColorLimit < 16) {
    fail("preparation", "invalidDiagnosticColorLimit", { limit: diagnosticColorLimit });
  }
  const union = new Map();
  const exceeded = () =>
    fail("preparation", "tooManyColors", {
      count: Object.freeze({ kind: "exceeds", value: diagnosticColorLimit }),
      maximum: 16,
    });
  const scanned = inputs.map((input) => {
    validateLimits(input.width, input.height, limits);
    const sourceImage = asDecodedImage(input),
      raw = decodedStorage.get(sourceImage);
    let colors = Object.freeze([]);
    try {
      const scan = scanSourceColors(raw.rgba, { stoppingAfter: diagnosticColorLimit });
      if (scan.exceededLimit) {
        exceeded();
      }
      colors = scan.colors;
    } catch (error) {
      if (error.code === "partiallyTransparentPixel") {
        fail("preparation", error.code, error.details);
      }
      if (error.code !== "noPixels") {
        throw error;
      }
    }
    for (const color of colors) {
      union.set(colorKey(color), color);
    }
    if (union.size > diagnosticColorLimit) {
      exceeded();
    }
    return { sourceImage, raw, colors };
  });
  if (!union.size) {
    fail("preparation", "noVisiblePixels");
  }
  if (union.size > 16) {
    fail("preparation", "tooManyColors", {
      count: Object.freeze({ kind: "exact", value: union.size }),
      maximum: 16,
    });
  }
  const sourceColors = Object.freeze([...union.values()]);
  const { recognition, mappings } = proposeImport(sourceColors, null);
  const targets = new Map(mappings.map((m) => [colorKey(m.sourceColor), m.targetIndex]));
  const pictures = scanned.map(
    ({ sourceImage, raw, colors }) =>
      new PreparedImageImport({
        sourceImage,
        metadata: null,
        colors,
        mappings: immutableMappings(
          colors.map((sourceColor) => ({ sourceColor, targetIndex: targets.get(colorKey(sourceColor)) })),
        ),
        mask: transparencyMask(raw),
        status: recognition.kind === "canonical" ? "alreadyCanonical" : "needsMapping",
        recognition,
      }),
  );
  return Object.freeze({
    sourceColors,
    proposedMappings: mappings,
    sourcePaletteRecognition: recognition,
    pictures: Object.freeze(pictures),
  });
}

export function evenColumnPairingBias(input) {
  const image = decodedStorage.get(asDecodedImage(input));
  if (image.width < 3) {
    return null;
  }
  let evenMatches = 0,
    evenPairs = 0,
    oddMatches = 0,
    oddPairs = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width - 1; x++) {
      const a = (y * image.width + x) * 4,
        b = a + 4;
      const matches = [0, 1, 2, 3].every((c) => image.rgba[a + c] === image.rgba[b + c]);
      if (x % 2 === 0) {
        evenPairs++;
        if (matches) {
          evenMatches++;
        }
      } else {
        oddPairs++;
        if (matches) {
          oddMatches++;
        }
      }
    }
  }
  return evenMatches / evenPairs - oddMatches / oddPairs;
}

export function evenColumnPhaseIndex(firstInput, secondInput) {
  const first = asDecodedImage(firstInput),
    second = asDecodedImage(secondInput);
  if (
    first.width !== second.width ||
    first.height !== second.height ||
    first.colorSpace !== second.colorSpace ||
    first.alphaMode !== second.alphaMode
  ) {
    return null;
  }
  const a = evenColumnPairingBias(first),
    b = evenColumnPairingBias(second);
  if (a === null || b === null || Math.abs(a - b) < 0.02) {
    return null;
  }
  return a > b ? 0 : 1;
}

export function reconstructIntent({ evenColumns, oddColumns, limits = DEFAULT_IMPORT_LIMITS }) {
  const even = decodedStorage.get(asDecodedImage(evenColumns)),
    odd = decodedStorage.get(asDecodedImage(oddColumns));
  if (even.width !== odd.width || even.height !== odd.height) {
    fail("relatedPhase", "mismatchedDimensions");
  }
  if (even.colorSpace !== odd.colorSpace || even.alphaMode !== odd.alphaMode) {
    fail("relatedPhase", "incompatiblePixelFormat");
  }
  validateLimits(even.width, even.height, limits);
  const rgba = new Uint8Array(even.rgba);
  for (let y = 0; y < even.height; y++) {
    for (let x = 1; x < even.width; x += 2) {
      const offset = (y * even.width + x) * 4;
      rgba.set(odd.rgba.subarray(offset, offset + 4), offset);
    }
  }
  return createDecodedRGBAImage({
    width: even.width,
    height: even.height,
    rgba,
    colorSpace: even.colorSpace,
    alphaMode: even.alphaMode,
  });
}

class PreparedRelatedPhases {
  constructor(values) {
    relatedStorage.set(this, values);
    importValueKinds.set(this, "relatedPrepared");
    Object.freeze(this);
  }

  get phaseA() {
    return relatedStorage.get(this).phaseA;
  }

  get phaseB() {
    return relatedStorage.get(this).phaseB;
  }

  get intent() {
    return relatedStorage.get(this).intent;
  }

  get evenColumnPhase() {
    return relatedStorage.get(this).evenColumnPhase;
  }

  get phaseOnlyColors() {
    return relatedStorage.get(this).phaseOnlyColors;
  }

  accept(state = this.intent.makeMappingState()) {
    if (!mappingStorage.has(state)) {
      fail("mapping", "invalidMappingState");
    }
    const intent = this.intent.accept(state);
    const available = Array.from(intent.unusedCanonicalIndices);
    const phaseOnlyKeys = new Set(this.phaseOnlyColors.map(colorKey));
    const preferred = relatedStorage
      .get(this)
      .matchingPaletteMappings?.filter((mapping) =>
        phaseOnlyKeys.has(colorKey(mapping.sourceColor)),
      );
    const extra = preferred?.every((mapping) => available.includes(mapping.targetIndex))
      ? preferred
      : proposeAvailableMappings(this.phaseOnlyColors, available);
    const sharedMappings = immutableMappings([...intent.acceptedMappings, ...extra]);
    const byColor = new Map(sharedMappings.map((m) => [colorKey(m.sourceColor), m.targetIndex]));

    const accept = (phase) =>
      phase.accept(
        phase.sourceColors.map((sourceColor) => ({
          sourceColor,
          targetIndex: byColor.get(colorKey(sourceColor)),
        })),
      );

    const accepted = Object.freeze({
      intent,
      phaseA: accept(this.phaseA),
      phaseB: accept(this.phaseB),
      evenColumnPhase: this.evenColumnPhase,
      sharedMappings,
      phaseOnlyMappings: extra,
    });
    importValueKinds.set(accepted, "relatedAccepted");
    return accepted;
  }
}

export function prepareRelatedPhases({
  phaseA,
  phaseB,
  evenColumnPhase = "phaseB",
  limits = DEFAULT_IMPORT_LIMITS,
}) {
  if (!preparedStorage.has(phaseA) || !preparedStorage.has(phaseB)) {
    fail("relatedPhase", "invalidPreparedImport");
  }
  if (!["phaseA", "phaseB"].includes(evenColumnPhase)) {
    fail("relatedPhase", "invalidPhaseRole");
  }
  const even = evenColumnPhase === "phaseA" ? phaseA : phaseB,
    odd = evenColumnPhase === "phaseA" ? phaseB : phaseA;
  const raster = reconstructIntent({
    evenColumns: even.sourceImage,
    oddColumns: odd.sourceImage,
    limits,
  });
  const union = new Map(
    [...phaseA.sourceColors, ...phaseB.sourceColors].map((c) => [colorKey(c), c]),
  );
  if (union.size > 16) {
    fail("relatedPhase", "tooManySourceColors", { count: union.size, maximum: 16 });
  }
  const intent = prepareImageImport(raster, { limits }),
    used = new Set(intent.sourceColors.map(colorKey));
  const phaseOnlyColors = immutableColors(
    [...union.values()]
      .filter((c) => !used.has(colorKey(c)))
      .sort((a, b) => a.r - b.r || a.g - b.g || a.b - b.b),
  );
  return new PreparedRelatedPhases({ phaseA, phaseB, intent, evenColumnPhase, phaseOnlyColors });
}

// Strict native-compatible phase policy. The general union API remains unchanged.
export function prepareMatchingRelatedPhases({
  phaseA,
  phaseB,
  evenColumnPhase = "phaseB",
  limits = DEFAULT_IMPORT_LIMITS,
}) {
  if (!preparedStorage.has(phaseA) || !preparedStorage.has(phaseB)) {
    fail("relatedPhase", "invalidPreparedImport");
  }
  const a = phaseA.sourceImage;
  const b = phaseB.sourceImage;
  if (a.width !== b.width || a.height !== b.height) {
    fail("relatedPhase", "mismatchedDimensions");
  }
  if (a.colorSpace !== b.colorSpace || a.alphaMode !== b.alphaMode) {
    fail("relatedPhase", "incompatiblePixelFormat");
  }
  const colorsA = new Set(phaseA.sourceColors.map(colorKey));
  const colorsB = new Set(phaseB.sourceColors.map(colorKey));
  if (colorsA.size !== colorsB.size || [...colorsA].some((key) => !colorsB.has(key))) {
    fail("relatedPhase", "mismatchedPalettes");
  }

  const pair = prepareRelatedPhases({ phaseA, phaseB, evenColumnPhase, limits });
  const colors = [...phaseA.sourceColors].sort((a, b) => a.r - b.r || a.g - b.g || a.b - b.b);
  const rgba = Uint8Array.from(colors.flatMap((color) => [color.r, color.g, color.b, 255]));
  const metadata =
    phaseA.sourcePaletteRecognition.kind === "known"
      ? phaseA.pngMetadata
      : phaseB.sourcePaletteRecognition.kind === "known"
        ? phaseB.pngMetadata
        : null;
  const shared = prepareImageImport(
    { width: colors.length, height: 1, rgba, colorSpace: a.colorSpace, alphaMode: a.alphaMode },
    { metadata },
  );
  const targets = new Map(
    shared.proposedMappings.map((mapping) => [colorKey(mapping.sourceColor), mapping.targetIndex]),
  );
  const mappings = immutableMappings(
    pair.intent.sourceColors.map((sourceColor) => ({
      sourceColor,
      targetIndex: targets.get(colorKey(sourceColor)),
    })),
  );
  validateMappings(pair.intent.sourceColors, mappings);
  const intent = new PreparedImageImport({
    ...preparedStorage.get(pair.intent),
    mappings,
    recognition: shared.sourcePaletteRecognition,
  });
  return new PreparedRelatedPhases({
    ...relatedStorage.get(pair),
    intent,
    matchingPaletteMappings: shared.proposedMappings,
  });
}
