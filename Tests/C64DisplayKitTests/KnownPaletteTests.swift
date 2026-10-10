// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation
import XCTest
@testable import C64DisplayKit

final class KnownPaletteTests: XCTestCase {
    private struct RGB: Decodable {
        let r: UInt8, g: UInt8, b: UInt8
        var color: C64RGBColor { C64RGBColor(r: r, g: g, b: b) }
    }
    private struct Row: Decodable {
        let sourceColor: RGB
        let observedTargetIndex: UInt8
        let expectedTargetIndex: UInt8
    }
    private struct Record: Decodable {
        let source: String
        let mappings: [Row]
    }
    private func record(_ name: String) throws -> (Record, URL) {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/PaletteMappings"))
        return (try JSONDecoder().decode(Record.self, from: Data(contentsOf: url)), url.deletingLastPathComponent())
    }

    func testRealPNGFixturesUseConfirmedMappingsForEveryPixel() throws {
        for name in ["hawkeye", "iron-lord-title", "iron-lord-castle"] {
            let (record, directory) = try record(name)
            let bytes = try Data(contentsOf: directory.appendingPathComponent(record.source))
            let prepared = try C64ImageImportPreparation.prepare(data: bytes)
            let expected = Dictionary(uniqueKeysWithValues: record.mappings.map { ($0.sourceColor.color, $0.expectedTargetIndex) })
            let actual = Dictionary(uniqueKeysWithValues: prepared.mappingProposal.proposedMappings.map { ($0.sourceColor, $0.targetIndex) })
            XCTAssertEqual(actual, expected, name)
            let accepted = try prepared.accept()
            XCTAssertEqual(accepted.sourceImage.rgba, prepared.sourceImage.rgba)
            let rgba = accepted.sourceImage.rgba
            let expectedPixels = stride(from: 0, to: rgba.count, by: 4).map { offset in
                expected[C64RGBColor(r: rgba[offset], g: rgba[offset + 1], b: rgba[offset + 2])]!
            }
            XCTAssertEqual(accepted.indexedImage.indices, expectedPixels, name)
            let png = try accepted.indexedPNGData()
            XCTAssertTrue(try C64PNGMetadata.read(from: png).declaresCanonicalC64Palette)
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
}
