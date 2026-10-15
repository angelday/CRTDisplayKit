// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation
import CoreGraphics
import ImageIO
import XCTest
@testable import C64DisplayKit

final class KnownPaletteTests: XCTestCase {
    private struct RGB: Decodable {
        let r: UInt8, g: UInt8, b: UInt8
        var color: C64RGBColor { C64RGBColor(r: r, g: g, b: b) }
    }
    private struct Row: Decodable {
        let sourceColor: RGB
        let expectedTargetIndex: UInt8

        init(from decoder: Decoder) throws {
            var values = try decoder.unkeyedContainer()
            let hex = try values.decode(String.self)
            guard hex.count == 6, let rgb = UInt32(hex, radix: 16) else {
                throw DecodingError.dataCorruptedError(in: values, debugDescription: "Expected six hex RGB digits")
            }
            sourceColor = RGB(r: UInt8((rgb >> 16) & 255), g: UInt8((rgb >> 8) & 255), b: UInt8(rgb & 255))
            expectedTargetIndex = try values.decode(UInt8.self)
        }
    }
    private struct Record: Decodable {
        let source: String
        let paletteID: String?
        let mappings: [Row]
    }
    private func record(_ name: String) throws -> (Record, URL) {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/PaletteMappings"))
        let cases = try JSONDecoder().decode([String: Record].self, from: Data(contentsOf: url))
        return (try XCTUnwrap(cases[name]), url.deletingLastPathComponent())
    }

    func testRealPNGFixturesUseConfirmedMappingsForEveryPixel() throws {
        let names = ["hawkeye", "iron-lord-title", "iron-lord-castle", "armalyte", "54307", "9995178", "233012", "pepto-default", "aseprite"]
        for name in names {
            let (record, directory) = try record(name)
            let bytes = try Data(contentsOf: directory.appendingPathComponent(record.source))
            let prepared = try C64ImageImportPreparation.prepare(data: bytes)
            if let paletteID = record.paletteID {
                XCTAssertEqual(prepared.sourcePaletteRecognition.kind, .known, name)
                XCTAssertEqual(prepared.sourcePaletteRecognition.paletteIDs, [paletteID], name)
            }
            let expected = Dictionary(uniqueKeysWithValues: record.mappings.map { ($0.sourceColor.color, $0.expectedTargetIndex) })
            let actual = Dictionary(uniqueKeysWithValues: prepared.mappingProposal.proposedMappings.map { ($0.sourceColor, $0.targetIndex) })
            if prepared.pngMetadata?.isIndexed != true {
                XCTAssertEqual(actual, expected, name)
            } else {
                let recognized = try XCTUnwrap(C64KnownPalettes.mappings(for: prepared.sourceColors, metadata: prepared.pngMetadata))
                XCTAssertEqual(recognized.map(\.targetIndex), prepared.mappingProposal.proposedMappings.map(\.targetIndex))
            }
            let accepted = try prepared.accept()
            XCTAssertEqual(accepted.sourceImage.rgba, prepared.sourceImage.rgba)
            let rgba = accepted.sourceImage.rgba
            let expectedPixels: [UInt8]
            if prepared.pngMetadata?.isIndexed == true {
                // Read original indexed samples directly, without drawing or
                // using the recognizer's decoder-to-PLTE association.
                let source = try XCTUnwrap(CGImageSourceCreateWithData(bytes as CFData, nil))
                let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
                XCTAssertEqual(image.colorSpace?.model, .indexed)
                XCTAssertEqual(image.bitsPerPixel, 8)
                let table = try XCTUnwrap(image.colorSpace?.colorTable)
                let data = try XCTUnwrap(image.dataProvider?.data) as Data
                var pixels: [UInt8] = []
                for y in 0..<image.height {
                    for x in 0..<image.width {
                        let entry = Int(data[y * image.bytesPerRow + x]) * 3
                        let color = C64RGBColor(r: table[entry], g: table[entry + 1], b: table[entry + 2])
                        pixels.append(try XCTUnwrap(expected[color], "Missing confirmed source RGB"))
                    }
                }
                expectedPixels = pixels
            } else {
                expectedPixels = stride(from: 0, to: rgba.count, by: 4).map { offset in
                    expected[C64RGBColor(r: rgba[offset], g: rgba[offset + 1], b: rgba[offset + 2])]!
                }
            }
            XCTAssertEqual(accepted.indexedImage.indices, expectedPixels, name)
            let png = try accepted.indexedPNGData()
            XCTAssertTrue(try C64PNGMetadata.read(from: png).declaresCanonicalC64Palette)
        }
    }

    func testVICEMonochromeCollisionsNeverClaimUniqueIdentities() throws {
        for palette in C64KnownPaletteData.palettes where !palette.ambiguousColors.isEmpty {
            let colors = Set(palette.mappings.keys).union(palette.ambiguousColors).sorted {
                [$0.r, $0.g, $0.b].lexicographicallyPrecedes([$1.r, $1.g, $1.b])
            }
            XCTAssertEqual(colors.count, 9)
            for mask in 1..<(1 << colors.count) {
                let selected = colors.enumerated().filter { mask & (1 << $0.offset) != 0 }.map(\.element)
                if selected.contains(where: { palette.ambiguousColors.contains($0) }) {
                    XCTAssertNil(C64KnownPalettes.match(for: selected, targetIndices: Array(UInt8(0)...UInt8(15))), palette.id)
                }
            }
            let prepared = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: colors.count, height: 1, rgba: colors.flatMap { [$0.r, $0.g, $0.b, UInt8(255)] }))
            XCTAssertEqual(prepared.sourcePaletteRecognition.kind, .inferred, palette.id)
            XCTAssertEqual(Set(try prepared.accept().indexedImage.indices).count, 9)
        }
    }

    func testEveryNonemptyKnownSubsetKeepsItsIdentities() {
        for palette in C64KnownPaletteData.palettes {
            let entries = palette.mappings.sorted { a, b in
                let x = a.key, y = b.key
                return [x.r, x.g, x.b].lexicographicallyPrecedes([y.r, y.g, y.b])
            }
            for mask in 1..<(1 << entries.count) {
                let selected = entries.enumerated().filter { mask & (1 << $0.offset) != 0 }.map(\.element).reversed()
                let actual = C64ImageImportAnalyzer.proposedMappings(for: selected.map(\.key)).map(\.targetIndex)
                if actual != selected.map(\.value) {
                    XCTFail("Known subset changed identities: \(palette.id)/\(mask)")
                    return
                }
            }
        }
    }

    func testConflictingUnknownAndReservedMatchesDoNotOverrideTheFallback() {
        let a = C64RGBColor(r: 1, g: 2, b: 3), b = C64RGBColor(r: 4, g: 5, b: 6)
        let first = C64KnownPalette(id: "a", mappings: [a: 2, b: 10])
        let conflict = C64KnownPalette(id: "b", mappings: [a: 8, b: 10])
        let targets = Array(UInt8(0)...UInt8(15))
        XCTAssertNil(C64KnownPalettes.mappings(for: [a], targetIndices: targets, palettes: [first, conflict]))
        XCTAssertEqual(C64KnownPalettes.mappings(for: [b], targetIndices: targets, palettes: [first, conflict])?.map(\.targetIndex), [10])
        XCTAssertNil(C64KnownPalettes.mappings(for: [a, C64RGBColor(r: 7, g: 8, b: 9)], targetIndices: targets, palettes: [first]))
        XCTAssertNil(C64KnownPalettes.mappings(for: [a, a], targetIndices: targets, palettes: [first]))
        XCTAssertNil(C64KnownPalettes.mappings(for: [a], targetIndices: targets.filter { $0 != 2 }, palettes: [first]))
        XCTAssertNil(C64KnownPalettes.mappings(for: [], targetIndices: targets, palettes: [first]))
        let partial = C64KnownPalette(id: "partial", mappings: [a: 8])
        XCTAssertEqual(C64KnownPalettes.mappings(for: [a, b], targetIndices: targets, palettes: [partial, first])?.map(\.targetIndex), [2, 10])
    }

    func testRecognitionKeepsBinaryMasksAndReviewedAssignments() throws {
        let brown = C64RGBColor(r: 127, g: 83, b: 7)
        let source = try C64DecodedRGBAImage(width: 2, height: 1, rgba: [127, 83, 7, 255, 1, 2, 3, 0])
        let prepared = try C64ImageImportPreparation.prepare(source)
        let initial = try prepared.accept()
        XCTAssertEqual(initial.indexedImage.indices, [9, 0])
        XCTAssertEqual(initial.transparentPixelMask, [false, true])
        var state = try prepared.makeMappingState()
        try state.assign(brown, to: 6)
        XCTAssertEqual(try prepared.accept(using: state).indexedImage.indices, [6, 0])
    }

    func testRelatedPhaseRecognitionRespectsReservedIntentTargets() throws {
        let brown = C64RGBColor(r: 127, g: 83, b: 7)
        let phaseA = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 2, height: 1, rgba: [216, 156, 91, 255, 127, 83, 7, 255]))
        let phaseB = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 2, height: 1, rgba: [127, 83, 7, 255, 127, 83, 7, 255]))
        let pair = try C64RelatedPhasePreparation.prepare(phaseA: phaseA, phaseB: phaseB, evenColumnPhase: .phaseB)
        XCTAssertEqual(try pair.accept().phaseOnlyMappings.map(\.targetIndex), [8])
        var state = try pair.intent.makeMappingState()
        try state.assign(brown, to: 8)
        let accepted = try pair.accept(using: state)
        XCTAssertEqual(accepted.intent.indexedImage.indices, [8, 8])
        XCTAssertNotEqual(accepted.phaseOnlyMappings[0].targetIndex, 8)
        XCTAssertEqual(Set(accepted.sharedMappings.map(\.targetIndex)).count, accepted.sharedMappings.count)
    }

    func testDeclaredAssociationRejectsTiesCollisionsAndOutOfBoundColors() {
        let black = C64RGBColor(r: 0, g: 0, b: 0)
        XCTAssertEqual(C64KnownPalettes.associateDeclaredColors([C64RGBColor(r: 4, g: 4, b: 4)], palette: [black]), [black])
        XCTAssertNil(C64KnownPalettes.associateDeclaredColors([C64RGBColor(r: 7, g: 0, b: 0)], palette: [black]))
        XCTAssertNil(C64KnownPalettes.associateDeclaredColors([C64RGBColor(r: 1, g: 0, b: 0)], palette: [black, C64RGBColor(r: 2, g: 0, b: 0)]))
        XCTAssertNil(C64KnownPalettes.associateDeclaredColors([black, C64RGBColor(r: 1, g: 0, b: 0)], palette: [black]))
        XCTAssertEqual(C64KnownPalettes.associateDeclaredColors([black], palette: [black, black]), [black])
    }


    func testNamedDefaultMatchesPublicCanonicalPaletteAndFastPath() throws {
        let profile = try XCTUnwrap(C64KnownPaletteData.palettes.first { $0.id == "pepto-default" })
        let expected = Dictionary(uniqueKeysWithValues: C64ImageImportAnalyzer.canonicalPalette.enumerated().map { ($0.element, UInt8($0.offset)) })
        XCTAssertEqual(profile.mappings, expected)
        let rgba = C64ImageImportAnalyzer.canonicalPalette.flatMap { [$0.r, $0.g, $0.b, UInt8(255)] }
        let prepared = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 16, height: 1, rgba: rgba))
        XCTAssertEqual(prepared.status, .alreadyCanonical)
        XCTAssertEqual(try prepared.accept().indexedImage.indices, Array(UInt8(0)...UInt8(15)))
    }


    func testRecognitionTracksProposalAndRetainsOriginalPreparationForReview() throws {
        let color = C64RGBColor(r: 198, g: 146, b: 50)
        let prepared = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 1, height: 1, rgba: [198, 146, 50, 255]))
        XCTAssertEqual(prepared.sourcePaletteRecognition.kind, .known)
        XCTAssertEqual(prepared.sourcePaletteRecognition.paletteIDs, ["hawkeye"])
        XCTAssertTrue(prepared.sourcePaletteRecognition.isRecognized)
        let original = try prepared.accept()
        XCTAssertEqual(original.preparedImport, prepared)
        XCTAssertTrue(original.usesProposedMapping)
        var state = try prepared.makeMappingState()
        try state.assign(color, to: 1)
        let edited = try prepared.accept(using: state)
        XCTAssertFalse(edited.usesProposedMapping)
        XCTAssertEqual(edited.preparedImport, prepared)
        XCTAssertEqual(edited.sourcePaletteRecognition, prepared.sourcePaletteRecognition)
        let current = try C64PaletteMappingState(sourceColors: edited.sourceColors, mappings: edited.acceptedMappings)
        XCTAssertEqual(try edited.preparedImport.accept(using: current).indexedImage.indices, [1])
        state.resetToInitialMappings()
        XCTAssertTrue(try prepared.accept(using: state).usesProposedMapping)
        let inferred = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 1, height: 1, rgba: [1, 2, 3, 255]))
        XCTAssertEqual(inferred.sourcePaletteRecognition.kind, .inferred)
        XCTAssertFalse(inferred.sourcePaletteRecognition.isRecognized)
        let canonical = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 1, height: 1, rgba: [0, 0, 0, 255]))
        XCTAssertEqual(canonical.sourcePaletteRecognition.kind, .canonical)
        XCTAssertTrue(canonical.sourcePaletteRecognition.isRecognized)
    }

    func testIndexedDecoderRecognitionReportsOnlyTheActualKnownMatch() throws {
        let (record, directory) = try record("armalyte")
        let prepared = try C64ImageImportPreparation.prepare(data: Data(contentsOf: directory.appendingPathComponent(record.source)))
        XCTAssertEqual(prepared.sourcePaletteRecognition.kind, .known)
        XCTAssertEqual(prepared.sourcePaletteRecognition.paletteIDs, ["armalyte"])
        let unrelated = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 1, height: 1, rgba: [40, 3, 7, 255]), metadata: prepared.pngMetadata)
        XCTAssertEqual(unrelated.sourcePaletteRecognition.kind, .inferred)
    }

}
