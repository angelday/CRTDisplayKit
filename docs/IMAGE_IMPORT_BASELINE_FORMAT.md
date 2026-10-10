# Shared Image Import Baseline Format

Version: 1. The fixture root is Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1. These are project-owned synthetic test resources, excluded from native library and browser runtime packages. [The source manifest](IMAGE_IMPORT_BASELINE_SOURCE_MANIFEST.json) records the supplied behavior used for capture; [Story 1 verification](IMAGE_IMPORT_STORY_1_VERIFICATION.md) records checks and limits.

## Files And Independence

cases.json contains inputs. expected.json contains reviewed, frozen observations from the existing native analyzer and the verification-only supplied-helper snapshot. schema.json describes the versioned input/observation envelopes and RGBA run encoding. manifest.json pins the input, schema, expected JSON, and seventeen PNG files by SHA-256/byte count, with declared dimensions where readable and the native capture environment.

No test generates its own expected answers. The native package tests read expected.json and call public production APIs. The separate capture executable checks the supplied decode/metadata/legacy/phase helpers against the same frozen observations. Node reads and audits the fixtures independently; browser mapping parity remains a later story.

## Input Groups

| Group | Count | Meaning |
|---|---:|---|
| rawCases | 19 | RGBA dimensions/pixels, bounded scan budget, and optional caller-revised source → canonical mappings |
| pngCases | 17 | Synthetic real PNG bytes plus deliberately corrupt/truncated files |
| sourceOrderCases | 5 | Declared indexed-palette ordering, decoder association, unmatched fallback, encounter order, and threshold boundaries |
| assignmentTieCases | 2 | Equal-cost rectangular Hungarian matrices and observed deterministic assignments |
| editCases | 6 | Click/drag commit rules for occupied/unused slots, selection changes, and cancellation |
| phaseCases | 5 | Column alignment/reversal, ambiguous input, dimension mismatch, binary alpha, and partial-alpha helper behavior |
| phaseMappingCases | 2 | Intent mapping inheritance and phase-only proposed-assignment fallback, including a target collision |

All groups use stable unique string ids and matching input/observation order. The two invalid raw cases deliberately have a zero dimension or a mismatched pixel count. The input schema permits those characterization cases; it does not define valid production import dimensions.

RGBA pixels are represented as colors (arrays of four integer bytes) and runs (arrays [colorIndex, repeatCount]). Expand each run in order without resampling; the input convention is top-row-first, left-to-right. Fully transparent RGB bytes remain in raw input to prove they do not count or affect mapping. Native decoder observations may normalize those hidden bytes to zero. An observation with more than 256 unique RGBA values can use rgbaBytes instead of a byte-indexed color table.

Index planes use [canonicalIndex, repeatCount] runs. Binary masks use transparentMaskRuns with values 0 or 1; 1 means transparent. Runs are lossless storage, not palette reduction. This keeps the border-inclusive 384x272 case small while retaining every raster position.

## Observations

Raw observations record scan colors/exceededLimit or a structured scan error, analyzer status (alreadyCanonical, needsMapping, failed), proposal source order/target indices/full target palette, accepted indices, transparency runs, and deterministic indexed PNG SHA-256. Revised mappings record revised indices/export hash or their validation error. A diagnostic scan that stops after its configured budget is distinct from the analyzer's full exact color count.

PNG observations record metadata facts, canonicalContainerShortcut, reviewed preparation, legacy helper output, and a singleImageRoute label. The route label evaluates current branching facts; no editor/window transition is executed. Reviewed preparation includes decoded dimensions/RGBA, ordered colors, proposal palette, exact canonical-color classification, preview availability/RGBA, accepted indices, and indexed export hash where available. The binary truecolor case also captures occupied/unused palette changes through the current preview/export methods.

The legacy helper sequence records luminance-sorted color extraction, local perceptual proposal, repaint preview, index generation, and export where available. It does not execute the editor's loading, overlays, camera, rendering, or alert code. Edit observations exercise the current integer-slot commit semantics independently of gesture coordinates and animation; they are not manual UI verification. Phase inheritance observations exercise the audited fallback rule and deliberately expose a collision rather than inventing a corrected rule.

Structured error records retain code and associated values. Near-limit consumer errors carry an exact count; an exceeded diagnostic budget carries null. Library noPixels, dimensions/count, partial-alpha, too-many-colors, and duplicate-target errors are captured independently of app-facing prose.

## Portable Rules And Native Decoder Evidence

Raw RGBA cases are the portable algorithm baseline for Swift/JavaScript comparison. PNG decoding observations are pinned to the manifest's native environment and current NSImage → TIFF → Core Image conversion. Indexed rounding, gAMA/sRGB handling, and eXIf orientation are measured rather than assumed. An environment change may require investigating decode observations; it does not justify changing raw mapping expectations, silently overwriting version 1, or expanding the palette-association threshold.

Observed historical shortcuts, empty-image results, or phase collisions are not automatically desired behavior for new APIs. Preserve their evidence, document the policy decision in the owning story, and distinguish a deliberate behavior correction from extraction. The existing alpha-on-black browser helper is not checked for native parity by Story 1.

## Checking And Updating

From the repository root, node Verification/ImageImportBaseline/check-fixtures.mjs checks pinned data and shared structure. swift test --scratch-path /tmp/c64displaykit-agent-build exercises public native APIs against the frozen raw cases. The [capture tool guide](../Verification/ImageImportBaseline/README.md) documents verify and explicit capture-to-temporary-file commands.

The JSON Schema supplies format documentation; the dependency-free structural checker verifies the constraints needed by this baseline and is not advertised as a general JSON Schema engine. Expected files are never updated by test execution. New observations require review, source/environment provenance, and matching manifests. Do not edit historical expectations simply to make a changed implementation pass.
