# Matching Phase Palettes Verification

October 11, 2026. The additive native strict preparation API and automated checks are complete. Native application interaction acceptance remains consumer-owned.

## Contract

C64RelatedPhasePreparation.prepareMatchingPalettes requires equal dimensions and pixel interpretation, then exactly equal sets of visible decoded RGB triples. Source order, occurrence counts, and fully transparent pixels do not affect equality. Different subsets of a known palette and one-level RGB differences fail with C64RelatedPhaseError.mismatchedPalettes. This is deliberately stricter than proving that two subsets could come from one known palette. Both sources retain normal visible-color, alpha, and size validation.

The complete common palette is prepared once in stable RGB order, retaining verified indexed decoder association when available. Its assignments and recognition seed the reconstructed intent; colors lost during reconstruction retain their original full-palette targets in the phases. Explicit intent edits apply to both phases and move any displaced phase-only colors into remaining distinct targets. Phase roles remain caller-owned. Prepared/accepted values retain source pixels, metadata, mappings, and masks for optional review.

The established prepare method keeps its permissive union policy. Browser APIs, fixtures, matcher calibration, rendering math, and numerical thresholds are unchanged. No source material or palette profile was added, and no publication or Git staging/commit was performed.

## Checks

swift test --scratch-path /tmp/c64displaykit-agent-build -c release passed all 81 XCTest cases with zero failures/skips, including renderer/Metal comparisons. The log is /tmp/c64displaykit-matching-phases-tests.log. The six added tests cover reordered colors/different frequencies/binary masks, known subsets and one-level mismatch rejection, full-palette targets when intent drops colors, role reversal and edit/export consistency, unknown full-palette inference, indexed known-palette decoder recognition, and geometry/limits. Existing related-phase and frozen-baseline tests remain green. The isolated Release library/CLI build also passed; its log is /tmp/c64displaykit-matching-phases-build.log.

Application owners should exercise direct pair loading, matching/mismatching visible sets, recognition and optional review, phase-order swaps, Cancel/Accept, replacement during preparation/review, calibration/view preservation, and indexed/rendered PNG/GIF exports. Compilation is not evidence for those interactions.
