# Image Import Story 2 Verification

Date: October 9, 2026. Status: native PNG facts/source-order extraction and automated gates passed. The native consumer still uses its existing import path; no application interaction is claimed. Laced preparation remains in the early native sequence, and layered composition is deferred.

## Delivered APIs

Added Foundation-only C64PNGMetadata, C64PNGColorType, C64PNGCanonicalPaletteLayout, C64PNGMetadataError, and C64SourcePaletteOrdering in Sources/C64DisplayKit/Import. The types are immutable/checkable Sendable values; the ordering utility has no UI, decoder, or renderer dependency.

C64PNGMetadata.read(from:) reads IHDR dimensions, bit depth, color type, PNG interlace method, every declared PLTE entry in original order, and raw tRNS bytes. indexedPaletteAlpha normalizes omitted indexed transparency entries to 255. RGB/grayscale transparency keys remain raw bytes rather than being misidentified as palette alpha. Dimensions are declared file dimensions; decoder orientation can change actual raster dimensions. PNG interlacing does not imply laced C64 artwork.

canonicalPaletteLayout identifies the existing sixteen-entry canonical layout or its seventeen-entry reserved-transparency form. declaresCanonicalC64Palette is a declaration fact, not import acceptance. A sixteen-entry canonical palette with partial tRNS still declares the canonical colors, while hasPartialPaletteTransparency exposes the partial entries and actual RGBA import validation remains mandatory. Unused declared entries neither become source colors nor trigger the sixteen-visible-color limit.

C64SourcePaletteOrdering.orderedColors(_:metadata:) preserves the supplied nearest-unplaced-color association, squared-distance maximum 48, encounter-order tie handling, and unmatched-color fallback. Used indexed colors follow PLTE order; truecolor input (including a suggested PLTE) or missing metadata keeps encounter order. Listing never changes or merges source RGB values and does not perform mapping/quantization.

## Parser Scope And Changes From The Supplied Helpers

The two supplied metadata/recognition walkers are consolidated into one reader. It borrows the Data buffer instead of copying compressed pixels, guards chunk/header/palette/transparency sizes before payload access or allocation, verifies metadata checksums for IHDR/PLTE/tRNS/IEND, and rejects malformed ordering/duplicates, unsupported critical chunks, missing image data/end, invalid type/depth combinations, and structurally invalid palette/transparency declarations.

This is deliberately stronger structural checking for malformed metadata than the permissive supplied walkers. All frozen valid declaration facts and source ordering remain exact. The reader does not decompress pixels, validate IDAT checksums/zlib, validate the contents of ignored ancillary chunks, or inspect trailing bytes after IEND. A structurally plausible PNG with invalid compressed data can return metadata and still fail actual decoding. No metadata property permits skipping decoded color/alpha validation.

The consumer's parser, shortcut routing, preparation, preview/export, UI, and phase processing are unchanged. Source pixels, decoder behavior, public matcher/settings/output geometry, reference HTML, captured PNGs, and the 56-case baseline files are unchanged. The new [source manifest](IMAGE_IMPORT_METADATA_SOURCE_MANIFEST.json) records adaptations and derived hashes separately from the preserved baseline.

## Verification

All 42 native XCTest tests pass: the original 23 golden/import/PNG cases, eight configuration cases, four baseline methods, and seven metadata/order methods. There are zero skips and all five positive Metal execution cases run. The auxiliary Swift Testing runner's zero-test result is separate from XCTest.

The seven new methods cover all seventeen frozen PNG declarations (fifteen valid/two malformed), all five frozen source-order cases, additional ordering against frozen decoded PNG pixels, declared/used palette count separation, partial-alpha declaration versus actual analyzer rejection, reserved/short tRNS, noncanonical seventeen-entry palette shape, RGB transparency keys/suggested palette, all legal color-type/bit-depth combinations, owned metadata bytes, sliced Data with a nonzero start index, checked Sendable use, every truncated prefix of a canonical PNG, fifteen malformed structures, oversized chunk lengths, metadata CRC corruption, and encounter-order ties without source-color merging. Tests use only the public library import for these APIs.

The verification-only pinned native helper package still reproduces all 56 Story 1 observations without rewriting expected data. The fixture audit passes all 20 pinned files. All 31 browser Node tests pass; browser implementation and renderer pixels did not change, so no real-Canvas rerun was needed. Browser metadata/import parity remains Story 7 onward.

The independent native package builds in Release with isolated storage. The native consuming application's separate Release build also succeeds, with its existing AppIntents metadata notice and no introduced compile error. Its source/project tree is unchanged, and no native app was launched.

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build --filter PNGMetadataTests
swift test --scratch-path /tmp/c64displaykit-agent-build
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/c64displaykit-image-import-baseline image-import-baseline verify Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node Verification/ImageImportBaseline/check-fixtures.mjs
node --test Browser/test/*.test.js
```

Evidence: /tmp/c64displaykit-import-story2-focused-tests.log, /tmp/c64displaykit-import-story2-native-tests.log, /tmp/c64displaykit-import-story2-package-build.log, /tmp/c64displaykit-import-story2-baseline-verify.log, /tmp/c64displaykit-import-story2-node-tests.log, and /tmp/c64displaykit-import-story2-consumer-build.log. The frozen verifier retains its two observed partial-alpha TIFF diagnostics, as described in the Story 1 capture guide. No expected data, numerical threshold, or publication status changed.

## Handoff

There is no changed native UI path to test yet. Consumer metadata/preparation integration follows later; usual import/review, transparent indexed round-trip, and phase checks remain user-owned if doing a regression pass. Story 3 can now assemble the native prepared-import result from the existing analyzer plus these utilities. Empty-image and phase-only policy observations remain recorded for their owning integrations. No staging, commit, push, app launch, persistent server, or publication occurred.
