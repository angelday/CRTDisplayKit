# Source Palette Recognition And Retained Review

Prepared imports expose sourcePaletteRecognition after the existing geometry, color-count, and alpha validation. Swift uses C64SourcePaletteRecognition with kind, paletteIDs, and isRecognized; browser prepared/accepted values expose the equivalent frozen object. kind is canonical for exact decoded canonical RGB, known for a successful registered raw/declared palette match, and inferred when the existing perceptual matcher supplies the proposal. Canonical RGB has no asserted source-profile origin; known matches list every fully covering profile that agrees on the used identities, sorted by ID.

Recognition describes the actual successful match, not the PNG's declaration alone. Indexed decoder association retains its existing bound and rejects ties/collisions. A canonical-looking header whose pixels cannot be associated or recognized does not create a verified result. All existing validation and fallback behavior remains intact.

Accepted imports carry the same sourcePaletteRecognition, retain their original preparedImport, and report usesProposedMapping. The latter is true only when accepted targets match the original validated proposal by source RGB; reordering equivalent mappings does not count as an edit. A manual edit preserves source recognition but changes usesProposedMapping to false. Restoring the proposal makes it true again. These are separate facts: a known source palette can have custom accepted assignments.

For on-demand review, use accepted.preparedImport for original source data and C64PaletteMappingState/sourceColors plus acceptedMappings for the current editor state. A fresh makeMappingState starts at the original proposal, so explicitly seed current mappings when reopening an edited image. Accept the revised state through that same preparation. Preview, rendering input, and indexed export continue to derive from the accepted indices and binary mask. Retention introduces no decode, network fetch, dependency, or reference cycle.

Consumers own whether to accept a valid proposal immediately and how to present recognition or a review action. They must not treat recognition as a replacement for validation. Layered composition and native phase-order UI retain their consumer-owned policy.

[Verification](SOURCE_PALETTE_RECOGNITION_VERIFICATION.md) distinguishes exact library checks from manual application interaction acceptance.
