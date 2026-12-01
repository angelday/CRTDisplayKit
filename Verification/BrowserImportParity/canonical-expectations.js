// Adapt only canonical identity and preview fields of the frozen import observations.
// Source pixels, mappings, indices, masks, errors, and fixture bytes remain historical.
export function canonicalExpectations(report, palette) {
  const result = structuredClone(report);
  const keys = new Set(palette.map(c => (c.r << 16) | (c.g << 8) | c.b));
  function visit(value) {
    if (!value || typeof value !== "object") return;
    if (value.indices && value.mask && value.preview) {
      value.preview = value.indices.flatMap((index, i) => {
        const c = palette[index];
        return value.mask[i] ? [0, 0, 0, 0] : [c.r, c.g, c.b, 255];
      });
    }
    if (value.status && value.sourceColors) {
      value.status = value.sourceColors.every(c => keys.has((c.r << 16) | (c.g << 8) | c.b))
        ? "alreadyCanonical" : "needsMapping";
    }
    if (Object.hasOwn(value, "declaresCanonicalC64Palette")) {
      const matches = value.palette?.length >= 16
        && palette.every((c, i) => c.r === value.palette[i].r && c.g === value.palette[i].g && c.b === value.palette[i].b);
      if (!matches) {
        value.declaresCanonicalC64Palette = false;
        value.canonicalPaletteLayout = null;
      }
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(result);
  return result;
}
