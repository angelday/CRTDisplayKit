// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import XCTest
import Foundation
import CoreImage
import C64DisplayKit

final class RelatedPhaseTests: XCTestCase {
    private func fixture(_ name: String) throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1"))
        return try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
    }
    private func rgba(_ value: [String: Any]) -> [UInt8] {
        let colors = value["colors"] as! [[Int]]
        return (value["runs"] as! [[Int]]).flatMap { Array(repeating: colors[$0[0]].map(UInt8.init), count: $0[1]).flatMap { $0 } }
    }
    private func decoded(width: Int, height: Int = 1, pixels: [UInt8]) throws -> C64DecodedRGBAImage {
        try C64DecodedRGBAImage(width: width, height: height, rgba: pixels, colorSpace: .deviceRGB, alphaMode: .premultiplied)
    }
    private func prepared(_ pixels: [UInt8]) throws -> C64PreparedImageImport {
        try C64ImageImportPreparation.prepare(decoded(width: pixels.count / 4, pixels: pixels))
    }
    private func pixel(_ color: C64RGBColor) -> [UInt8] { [color.r, color.g, color.b, 255] }
    private func compareRoundTrip(_ first: C64DecodedRGBAImage, _ second: C64DecodedRGBAImage,
                                  file: StaticString = #filePath, line: UInt = #line) throws {
        let direct = try C64RelatedPhasePreparation.reconstructIntent(evenColumns: first, oddColumns: second)
        let oldCG = try XCTUnwrap(legacyLacedIntentImage(evenColumns: C64NativeImageConversion.ciImage(from: first),
                                                       oddColumns: C64NativeImageConversion.ciImage(from: second)))
        let encoded = try XCTUnwrap(legacyPNGData(from: oldCG))
        let legacy = try C64ImageImportPreparation.prepare(data: encoded)
        let current = try C64ImageImportPreparation.prepare(direct)
        XCTAssertEqual(direct.rgba, legacy.sourceImage.rgba, file: file, line: line)
        let accepted = try current.accept(), oldAccepted = try legacy.accept()
        XCTAssertEqual(accepted.indexedImage, oldAccepted.indexedImage, file: file, line: line)
        XCTAssertEqual(accepted.transparentPixelMask, oldAccepted.transparentPixelMask, file: file, line: line)
        XCTAssertEqual(try accepted.canonicalPreview().rgba, try oldAccepted.canonicalPreview().rgba, file: file, line: line)
        XCTAssertEqual(try accepted.indexedPNGData(), try oldAccepted.indexedPNGData(), file: file, line: line)
    }

    func testAllFrozenAlignmentAndReconstructionCases() throws {
        let cases = try fixture("cases")["phaseCases"] as! [[String: Any]]
        let expected = try fixture("expected")["phaseCases"] as! [[String: Any]]
        for input in cases {
            let first = try decoded(width: input["width"] as! Int, pixels: rgba(input["first"] as! [String: Any]))
            let second = try decoded(width: input["secondWidth"] as? Int ?? first.width, pixels: rgba(input["second"] as! [String: Any]))
            let frozen = try XCTUnwrap(expected.first { $0["id"] as? String == input["id"] as? String })
            XCTAssertEqual(C64RelatedPhasePreparation.evenColumnPhaseIndex(first, second), frozen["firstEvenColumnIndex"] as? Int)
            XCTAssertEqual(C64RelatedPhasePreparation.evenColumnPhaseIndex(second, first), frozen["reversedEvenColumnIndex"] as? Int)
            if let output = frozen["interleavedRGBA"] as? [String: Any] {
                XCTAssertEqual(try C64RelatedPhasePreparation.reconstructIntent(evenColumns: first, oddColumns: second).rgba, rgba(output))
            } else {
                XCTAssertThrowsError(try C64RelatedPhasePreparation.reconstructIntent(evenColumns: first, oddColumns: second)) {
                    XCTAssertEqual($0 as? C64RelatedPhaseError, .mismatchedDimensions)
                }
            }
        }
    }

    func testIntentRoundTripMatchesFrozenSyntheticAndLargeRasters() throws {
        for input in try fixture("cases")["phaseCases"] as! [[String: Any]] {
            guard input["secondWidth"] == nil, input["id"] as? String != "partial-alpha-phase-helper" else { continue }
            let first = try decoded(width: input["width"] as! Int, pixels: rgba(input["first"] as! [String: Any]))
            let second = try decoded(width: first.width, pixels: rgba(input["second"] as! [String: Any]))
            try compareRoundTrip(first, second)
        }
        let palette = C64ImageImportAnalyzer.canonicalPalette
        for (width, height) in [(320, 200), (384, 272), (7, 3)] {
            var a: [UInt8] = [], b: [UInt8] = []
            for y in 0..<height {
                for x in 0..<width {
                    a += pixel(palette[((x + 1) / 2 + y) % 16])
                    b += pixel(palette[(x / 2 + y + 3) % 16])
                }
            }
            let first = try decoded(width: width, height: height, pixels: a)
            let second = try decoded(width: width, height: height, pixels: b)
            XCTAssertEqual(C64RelatedPhasePreparation.evenColumnPhaseIndex(first, second), 1)
            try compareRoundTrip(first, second)
        }
    }

    func testRoundTripAfterAllValidPNGDecoderCases() throws {
        let expected = try fixture("expected")["pngCases"] as! [[String: Any]]
        let root = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1")).deletingLastPathComponent()
        var count = 0
        for item in expected {
            guard let prior = item["reviewedPreparation"] as? [String: Any], prior["indexedPNG_SHA256"] is String else { continue }
            let data = try Data(contentsOf: root.appendingPathComponent("png/\(item["id"] as! String).png"))
            let image = try C64ImageImportPreparation.prepare(data: data).sourceImage
            try compareRoundTrip(image, image)
            count += 1
        }
        XCTAssertEqual(count, 9)
    }

    func testPhaseOnlyPolicyPreservesIntentAndResolvesFrozenCollision() throws {
        let red = [UInt8(124), 45, 52, 255], white = [UInt8(248), 248, 248, 255]
        let a = try prepared(red + red + white), b = try prepared(red + red + red)
        let phases = try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: b)
        XCTAssertEqual(phases.phaseOnlyColors, [C64RGBColor(r: 248, g: 248, b: 248)])
        let inputs = try fixture("cases")["phaseMappingCases"] as! [[String: Any]]
        let old = try fixture("expected")["phaseMappingCases"] as! [[String: Any]]
        for item in inputs {
            var state = try phases.intent.makeMappingState()
            let target = UInt8((item["intentTargetIndices"] as! [Int])[0])
            try state.assign(state.sourceColors[0], to: target)
            let accepted = try phases.accept(using: state)
            XCTAssertEqual(accepted.intent.indexedImage.indices, [target, target, target])
            let expectedExtra: UInt8 = target == 1 ? 15 : 1
            XCTAssertEqual(accepted.phaseA.indexedImage.indices, [target, target, expectedExtra])
            XCTAssertEqual(accepted.phaseB.indexedImage.indices, [target, target, target])
            XCTAssertEqual(Set(accepted.sharedMappings.map(\.targetIndex)).count, accepted.sharedMappings.count)
            if target == 1 {
                XCTAssertEqual(old.first { $0["id"] as? String == item["id"] as? String }?["targetIndices"] as? [Int], [1, 1])
                XCTAssertEqual(accepted.phaseA.acceptedMappings.map(\.targetIndex), [1, 15])
            }
        }
    }

    func testOneSharedMappingIsStableAcrossRoleSwapAndRepeatedEdits() throws {
        let red = pixel(C64RGBColor(r: 124, g: 45, b: 52)), white = pixel(C64RGBColor(r: 248, g: 248, b: 248))
        let blue = pixel(C64RGBColor(r: 47, g: 43, b: 154))
        let a = try prepared(red + red + white + red + blue), b = try prepared(red + white + red + blue + red)
        let pair = try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: b)
        let reversed = try C64RelatedPhasePreparation.prepare(phaseA: b, phaseB: a, evenColumnPhase: .phaseA)
        XCTAssertEqual(pair.intent, reversed.intent)
        var state = try pair.intent.makeMappingState()
        for target in [UInt8(1), 6, 0, 15] {
            try state.assign(state.sourceColors[0], to: target)
            let result = try pair.accept(using: state), other = try reversed.accept(using: state)
            XCTAssertEqual(result.sharedMappings, other.sharedMappings)
            XCTAssertEqual(result.phaseA, other.phaseB)
            XCTAssertEqual(result.phaseB, other.phaseA)
            let mapping = Dictionary(uniqueKeysWithValues: result.sharedMappings.map { ($0.sourceColor, $0.targetIndex) })
            for accepted in [result.intent, result.phaseA, result.phaseB] {
                XCTAssertTrue(accepted.acceptedMappings.allSatisfy { mapping[$0.sourceColor] == $0.targetIndex })
                XCTAssertEqual(try accepted.indexedPNGData(), try C64IndexedPNGEncoder.encode(accepted.indexedImage, transparentPixels: accepted.transparentPixelMask))
            }
        }
    }

    func testGeometryFormatsLimitsAndImportAlphaErrors() throws {
        let red = pixel(C64ImageImportAnalyzer.canonicalPalette[2])
        for width in [1, 2, 3] {
            let raster = try decoded(width: width, pixels: Array(repeating: red, count: width).flatMap { $0 })
            XCTAssertNil(C64RelatedPhasePreparation.evenColumnPhaseIndex(raster, raster))
            XCTAssertEqual(try C64RelatedPhasePreparation.reconstructIntent(evenColumns: raster, oddColumns: raster), raster)
        }
        let raster = try decoded(width: 3, pixels: red + red + red)
        let otherFormat = try C64DecodedRGBAImage(width: 3, height: 1, rgba: raster.rgba)
        XCTAssertThrowsError(try C64RelatedPhasePreparation.reconstructIntent(evenColumns: raster, oddColumns: otherFormat)) {
            XCTAssertEqual($0 as? C64RelatedPhaseError, .incompatiblePixelFormat)
        }
        XCTAssertThrowsError(try C64RelatedPhasePreparation.reconstructIntent(evenColumns: raster, oddColumns: raster,
            limits: C64ImagePreparationLimits(maximumPixelCount: 2)))
        let partial = try decoded(width: 3, pixels: [23, 22, 78, 128, 23, 22, 78, 128, 23, 22, 78, 128])
        let mixed = try C64RelatedPhasePreparation.reconstructIntent(evenColumns: raster, oddColumns: partial)
        XCTAssertEqual(mixed.rgba[7], 128)
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(mixed))
        let clear: [UInt8] = [0, 0, 0, 0]
        XCTAssertThrowsError(try C64RelatedPhasePreparation.prepare(phaseA: prepared(red + clear), phaseB: prepared(clear + red))) {
            XCTAssertEqual($0 as? C64ImagePreparationError, .noVisiblePixels)
        }
    }

    func testPairCapacityAndForeignMappingsAreRejected() throws {
        let palette = C64ImageImportAnalyzer.canonicalPalette
        let a = try prepared(palette.flatMap { pixel($0) + pixel(palette[0]) })
        let different = C64RGBColor(r: 124, g: 45, b: 52)
        let b = try prepared(Array(repeating: pixel(different), count: 32).flatMap { $0 })
        XCTAssertThrowsError(try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: b)) {
            XCTAssertEqual($0 as? C64RelatedPhaseError, .tooManySourceColors(count: 17, maximum: 16))
        }
        let allIntentColors = try prepared(palette.flatMap { pixel($0) + pixel($0) })
        XCTAssertThrowsError(try C64RelatedPhasePreparation.prepare(phaseA: allIntentColors, phaseB: b)) {
            XCTAssertEqual($0 as? C64RelatedPhaseError, .tooManySourceColors(count: 17, maximum: 16))
        }
        let valid = try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: a)
        let foreign = try C64PaletteMappingState(sourceColors: [different], mappings: [.init(sourceColor: different, targetIndex: 2)])
        XCTAssertThrowsError(try valid.accept(using: foreign))
    }

    func testAcceptedPhasesCrossTasksAndKeepOwnedSnapshots() async throws {
        let red = pixel(C64ImageImportAnalyzer.canonicalPalette[2]), blue = pixel(C64ImageImportAnalyzer.canonicalPalette[6])
        var bytes = red + red + red
        let a = try prepared(bytes), b = try prepared(blue + blue + blue)
        let result = try await Task.detached { try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: b).accept() }.value
        bytes[0] = 0
        XCTAssertEqual(result.phaseA.sourceImage.rgba, red + red + red)
        XCTAssertEqual(result.intent.indexedImage.indices, [6, 2, 6])
        XCTAssertEqual(result.phaseA.indexedImage.indices, [2, 2, 2])
        XCTAssertEqual(result.phaseB.indexedImage.indices, [6, 6, 6])
    }

    func testMatchingPalettesIgnoreColorOrderCountsAndClearPixels() throws {
        let red = pixel(C64ImageImportAnalyzer.canonicalPalette[2])
        let blue = pixel(C64ImageImportAnalyzer.canonicalPalette[6])
        let clear: [UInt8] = [0, 0, 0, 0]
        let a = try prepared(red + red + blue + clear)
        let b = try prepared(blue + clear + red + blue)
        XCTAssertNotEqual(a.sourceColors, b.sourceColors)
        let result = try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: a, phaseB: b).accept()
        XCTAssertEqual(result.phaseA.indexedImage.indices, [2, 2, 6, 0])
        XCTAssertEqual(result.phaseB.indexedImage.indices, [6, 0, 2, 6])
        XCTAssertEqual(result.phaseA.transparentPixelMask, [false, false, false, true])
        XCTAssertEqual(result.phaseB.transparentPixelMask, [false, true, false, false])
        XCTAssertEqual(result.intent.indexedImage.indices, [6, 2, 2, 0])
    }

    func testMatchingPalettesRejectSubsetsAndOneLevelRGBDifferences() throws {
        let red = pixel(C64ImageImportAnalyzer.canonicalPalette[2])
        let white = pixel(C64ImageImportAnalyzer.canonicalPalette[1])
        let a = try prepared(red + white)
        let subset = try prepared(red + red)
        var changedRed = red
        changedRed[0] += 1
        let changed = try prepared(changedRed + white)
        for b in [subset, changed] {
            XCTAssertThrowsError(try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: a, phaseB: b)) {
                XCTAssertEqual($0 as? C64RelatedPhaseError, .mismatchedPalettes)
            }
        }
        // The established permissive data API remains available to other consumers.
        XCTAssertNoThrow(try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: subset))
    }

    func testMatchingPalettesUseFullPaletteWhenIntentDropsColors() throws {
        let palette = C64ImageImportAnalyzer.canonicalPalette
        let a = try prepared(palette.flatMap(pixel))
        let b = try prepared((Array(palette.dropFirst()) + [palette[0]]).flatMap(pixel))
        let pair = try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: a, phaseB: b)
        let result = try pair.accept()
        XCTAssertEqual(result.intent.usedCanonicalIndices, [1, 3, 5, 7, 9, 11, 13, 15])
        XCTAssertEqual(result.phaseA.indexedImage.indices, Array(UInt8(0)...UInt8(15)))
        XCTAssertEqual(result.phaseB.indexedImage.indices, Array(UInt8(1)...UInt8(15)) + [0])
        XCTAssertEqual(result.intent.sourcePaletteRecognition.kind, .canonical)
        XCTAssertTrue(result.intent.usesProposedMapping)
        let reversed = try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: b, phaseB: a, evenColumnPhase: .phaseA).accept()
        XCTAssertEqual(result.intent, reversed.intent)
        XCTAssertEqual(Dictionary(uniqueKeysWithValues: result.sharedMappings.map { ($0.sourceColor, $0.targetIndex) }), Dictionary(uniqueKeysWithValues: reversed.sharedMappings.map { ($0.sourceColor, $0.targetIndex) }))
        var state = try pair.intent.makeMappingState()
        try state.assign(state.sourceColors[0], to: 0)
        let edited = try pair.accept(using: state)
        XCTAssertEqual(Set(edited.sharedMappings.map(\.targetIndex)).count, 16)
        let assignments = Dictionary(uniqueKeysWithValues: edited.sharedMappings.map { ($0.sourceColor, $0.targetIndex) })
        for image in [edited.intent, edited.phaseA, edited.phaseB] {
            XCTAssertTrue(image.acceptedMappings.allSatisfy { assignments[$0.sourceColor] == $0.targetIndex })
            XCTAssertEqual(try image.indexedPNGData(), try C64IndexedPNGEncoder.encode(image.indexedImage, transparentPixels: image.transparentPixelMask))
        }
    }

    func testMatchingUnknownPalettesShareOneFullProposal() throws {
        let red = pixel(C64RGBColor(r: 124, g: 45, b: 52))
        let white = pixel(C64RGBColor(r: 248, g: 248, b: 248))
        let a = try prepared(red + white), b = try prepared(white + red)
        let expected = try a.accept()
        let result = try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: a, phaseB: b).accept()
        XCTAssertEqual(result.intent.sourcePaletteRecognition.kind, .inferred)
        let targets = Dictionary(uniqueKeysWithValues: expected.acceptedMappings.map { ($0.sourceColor, $0.targetIndex) })
        for image in [result.intent, result.phaseA, result.phaseB] {
            XCTAssertTrue(image.acceptedMappings.allSatisfy { targets[$0.sourceColor] == $0.targetIndex })
        }
    }

    func testMatchingIndexedKnownPaletteRetainsDecoderRecognition() throws {
        let recordURL = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/PaletteMappings"))
        let cases = try JSONSerialization.jsonObject(with: Data(contentsOf: recordURL)) as! [String: Any]
        let record = cases["armalyte"] as! [String: Any]
        let data = try Data(contentsOf: recordURL.deletingLastPathComponent().appendingPathComponent(record["source"] as! String))
        let phase = try C64ImageImportPreparation.prepare(data: data)
        let result = try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: phase, phaseB: phase).accept()
        XCTAssertEqual(result.intent.sourcePaletteRecognition.kind, .known)
        XCTAssertEqual(result.phaseA.indexedImage, try phase.accept().indexedImage)
        XCTAssertEqual(result.phaseB.indexedImage, result.phaseA.indexedImage)
        XCTAssertEqual(result.intent.indexedImage, result.phaseA.indexedImage)
    }

    func testMatchingPalettesKeepGeometryAndLimitChecks() throws {
        let red = pixel(C64ImageImportAnalyzer.canonicalPalette[2])
        let a = try prepared(red + red), short = try prepared(red)
        XCTAssertThrowsError(try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: a, phaseB: short)) {
            XCTAssertEqual($0 as? C64RelatedPhaseError, .mismatchedDimensions)
        }
        XCTAssertThrowsError(try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: a, phaseB: a,
            limits: C64ImagePreparationLimits(maximumPixelCount: 1)))
    }

}
