import XCTest
import Foundation
import Compression
import CryptoKit
import C64DisplayKit

final class AcceptedImageImportTests: XCTestCase {
    private func fixture(_ name: String) throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1"))
        return try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
    }
    private func pixels(_ value: [String: Any]) -> [UInt8] {
        let palette = value["colors"] as! [[Int]]
        return (value["runs"] as! [[Int]]).flatMap { run in Array(repeating: palette[run[0]].map(UInt8.init), count: run[1]).flatMap { $0 } }
    }
    private func indices(_ runs: [[Int]]) -> [UInt8] { runs.flatMap { Array(repeating: UInt8($0[0]), count: $0[1]) } }
    private func png(_ path: String) throws -> Data {
        let root = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1")).deletingLastPathComponent()
        return try Data(contentsOf: root.appendingPathComponent(path))
    }
    private func hash(_ data: Data) -> String { SHA256.hash(data: CanonicalPaletteTestSupport.legacyPNG(data)).map { String(format: "%02x", $0) }.joined() }
    private func rawPrepared() throws -> C64PreparedImageImport {
        try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 4, height: 1,
            rgba: [124, 45, 52, 255, 46, 44, 155, 0, 248, 248, 248, 255, 124, 45, 52, 255]))
    }
    private func checkPartition(_ state: C64PaletteMappingState, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(Set(state.targetPaletteIndices), Set((0..<16).map(UInt8.init)), file: file, line: line)
        XCTAssertEqual(state.targetPaletteIndices.count, 16, file: file, line: line)
        XCTAssertEqual(Set(state.usedTargetIndices).intersection(state.unusedTargetIndices), [], file: file, line: line)
        XCTAssertEqual(state.mappings.map(\.sourceColor), state.sourceColors, file: file, line: line)
    }
    /// Decode emitted PNG sample indices directly, avoiding the measured native
    /// RGB color-management drift while verifying actual compressed file data.
    private func decodeExport(_ data: Data) throws -> (indices: [UInt8], rgba: [UInt8]) {
        let meta = try C64PNGMetadata.read(from: data), bytes = [UInt8](data)
        var offset = 8, compressed: [UInt8] = []
        while offset < bytes.count {
            let length = bytes[offset..<offset + 4].reduce(0) { ($0 << 8) | Int($1) }
            let type = String(decoding: bytes[offset + 4..<offset + 8], as: UTF8.self)
            if type == "IDAT" { compressed += bytes[offset + 8..<offset + 8 + length] }
            offset += length + 12
        }
        let rowBytes = meta.bitDepth == 4 ? (meta.width + 1) / 2 : meta.width
        let expectedCount = meta.height * (rowBytes + 1), deflate = Data(compressed.dropFirst(2).dropLast(4))
        let capacity = expectedCount + 1
        var inflated = [UInt8](repeating: 0, count: capacity)
        let written = deflate.withUnsafeBytes { source in
            compression_decode_buffer(&inflated, capacity, source.bindMemory(to: UInt8.self).baseAddress!, deflate.count, nil, COMPRESSION_ZLIB)
        }
        XCTAssertEqual(written, expectedCount)
        var plane: [UInt8] = [], rgba: [UInt8] = []
        for row in 0..<meta.height {
            let start = row * (rowBytes + 1); XCTAssertEqual(inflated[start], 0)
            for column in 0..<meta.width {
                let byte = inflated[start + 1 + (meta.bitDepth == 4 ? column / 2 : column)]
                let index = meta.bitDepth == 4 ? (column % 2 == 0 ? byte >> 4 : byte & 15) : byte
                plane.append(index)
                let alpha = meta.indexedPaletteAlpha![Int(index)], color = meta.palette![Int(index)]
                rgba += alpha == 0 ? [0, 0, 0, 0] : [color.r, color.g, color.b, alpha]
            }
        }
        return (plane, rgba)
    }

    func testFrozenOccupiedUnusedAndNoOpEditSemantics() throws {
        let input = try fixture("cases")["editCases"] as! [[String: Any]]
        let expected = try fixture("expected")["editCases"] as! [[String: Any]]
        let source = Array(C64ImageImportAnalyzer.canonicalPalette.prefix(2))
        for (test, observed) in zip(input, expected) {
            var state = try C64PaletteMappingState(sourceColors: source,
                mappings: source.enumerated().map { C64SourceColorMapping(sourceColor: $0.element, targetIndex: UInt8($0.offset)) })
            if let taps = test["taps"] as? [Int], taps[0] != taps[1], taps[0] < source.count {
                try state.assign(source[taps[0]], to: state.targetPaletteIndices[taps[1]])
            }
            if let drag = test["drag"] as? [Int] { try state.assign(source[drag[0]], to: state.targetPaletteIndices[drag[1]]) }
            XCTAssertEqual(state.targetPaletteIndices.map(Int.init), observed["workingIndices"] as? [Int], test["id"] as! String)
            XCTAssertEqual(state.sourceColors, source); checkPartition(state)
        }
    }

    func testInvalidEditsAndReplacementAreAtomic() throws {
        let prepared = try rawPrepared(); var state = try prepared.makeMappingState(); let before = state
        let source = state.sourceColors, foreign = C64RGBColor(r: 9, g: 210, b: 71)
        XCTAssertThrowsError(try state.assign(source[0], to: 16)); XCTAssertEqual(state, before)
        XCTAssertThrowsError(try state.assign(foreign, to: 2)); XCTAssertEqual(state, before)
        XCTAssertThrowsError(try state.swap(source[0], with: foreign)); XCTAssertEqual(state, before)
        let invalid = [
            [], [C64SourceColorMapping(sourceColor: source[0], targetIndex: 2)],
            source.map { C64SourceColorMapping(sourceColor: $0, targetIndex: 1) },
            [C64SourceColorMapping(sourceColor: source[0], targetIndex: 2), C64SourceColorMapping(sourceColor: source[0], targetIndex: 3)],
            [C64SourceColorMapping(sourceColor: source[0], targetIndex: 255), C64SourceColorMapping(sourceColor: source[1], targetIndex: 1)],
            [C64SourceColorMapping(sourceColor: foreign, targetIndex: 2), C64SourceColorMapping(sourceColor: source[1], targetIndex: 1)],
        ]
        for mappings in invalid {
            XCTAssertThrowsError(try state.replaceMappings(mappings)); XCTAssertEqual(state, before)
            XCTAssertThrowsError(try prepared.accept(mappings: mappings))
        }
        XCTAssertThrowsError(try C64PaletteMappingState(sourceColors: [source[0], source[0]], mappings: [])) { XCTAssertEqual($0 as? C64ImageImportError, .duplicateSourceColor(source[0])) }
        XCTAssertThrowsError(try C64PaletteMappingState(sourceColors: [], mappings: []))
    }

    func testRepeatedAssignmentsSwapsReplacementAndResetKeepStableIdentity() throws {
        let prepared = try rawPrepared(); var state = try prepared.makeMappingState(); let initial = state
        for i in 0..<128 {
            try state.assign(state.sourceColors[i % 2], to: UInt8(i % 16)); checkPartition(state)
            XCTAssertEqual(state.sourceColors, prepared.sourceColors)
        }
        try state.swap(state.sourceColors[0], with: state.sourceColors[1]); checkPartition(state)
        let explicit = [C64SourceColorMapping(sourceColor: state.sourceColors[1], targetIndex: 5), C64SourceColorMapping(sourceColor: state.sourceColors[0], targetIndex: 4)]
        try state.replaceMappings(explicit); checkPartition(state)
        XCTAssertEqual(state.targetIndex(for: state.sourceColors[0]), 4); XCTAssertEqual(state.sourceColor(assignedTo: 5), state.sourceColors[1])
        XCTAssertNil(state.sourceColor(assignedTo: 6))
        state.resetToInitialMappings(); XCTAssertEqual(state, initial)
        let before = state; try state.assign(state.sourceColors[0], to: state.targetIndex(for: state.sourceColors[0])!)
        XCTAssertEqual(state, before)
    }

    func testDefaultAcceptedRawOutputsMatchFrozenIndicesMasksAndPNGBytes() throws {
        let inputs = try fixture("cases")["rawCases"] as! [[String: Any]], expected = try fixture("expected")["rawCases"] as! [[String: Any]]
        var checked = 0
        for (input, observed) in zip(inputs, expected) where observed["status"] as? String != "failed" {
            let prepared = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: input["width"] as! Int, height: input["height"] as! Int, rgba: pixels(input["pixels"] as! [String: Any])))
            let accepted = try prepared.accept()
            XCTAssertEqual(accepted.indexedImage.indices, indices(observed["indices"] as! [[Int]]))
            XCTAssertEqual(accepted.transparentPixelMask, indices(observed["transparentMaskRuns"] as! [[Int]]).map { $0 == 1 })
            XCTAssertEqual(hash(try accepted.indexedPNGData()), observed["indexedPNG_SHA256"] as? String)
            let exported = try decodeExport(accepted.indexedPNGData()), preview = try accepted.canonicalPreview()
            XCTAssertEqual(exported.rgba, preview.rgba)
            XCTAssertEqual(exported.indices, accepted.indexedImage.indices.enumerated().map { accepted.transparentPixelMask[$0.offset] ? 16 : $0.element })
            XCTAssertEqual(accepted.sourceImage, prepared.sourceImage); checked += 1
        }
        XCTAssertEqual(checked, 12)
    }

    func testFrozenNativeDefaultAndEditedPreviewExportsRemainExact() throws {
        let inputs = try fixture("cases")["pngCases"] as! [[String: Any]], expected = try fixture("expected")["pngCases"] as! [[String: Any]]
        var checked = 0
        for (input, observed) in zip(inputs, expected) {
            let baseline = observed["reviewedPreparation"] as! [String: Any]
            guard baseline["indices"] != nil else { continue }
            let prepared = try C64ImageImportPreparation.prepare(data: png(input["path"] as! String))
            let accepted = try prepared.accept()
            XCTAssertEqual(try accepted.canonicalPreview().rgba, CanonicalPaletteTestSupport.rgba(pixels(baseline["previewRGBA"] as! [String: Any])))
            XCTAssertEqual(hash(try accepted.indexedPNGData()), baseline["indexedPNG_SHA256"] as? String)
            XCTAssertEqual(try decodeExport(accepted.indexedPNGData()).rgba, try accepted.canonicalPreview().rgba)
            for edit in observed["reviewedEdits"] as? [[String: Any]] ?? [] {
                var state = try prepared.makeMappingState()
                let target = edit["id"] as! String == "occupied" ? state.targetPaletteIndices[1] : state.targetPaletteIndices[6]
                try state.assign(state.sourceColors[0], to: target)
                let revised = try prepared.accept(using: state), expectedResult = edit["result"] as! [String: Any]
                XCTAssertEqual(revised.indexedImage.indices, indices(expectedResult["indices"] as! [[Int]]))
                XCTAssertEqual(try revised.canonicalPreview().rgba, CanonicalPaletteTestSupport.rgba(pixels(expectedResult["previewRGBA"] as! [String: Any])))
                XCTAssertEqual(hash(try revised.indexedPNGData()), expectedResult["indexedPNG_SHA256"] as? String)
                XCTAssertEqual(try decodeExport(revised.indexedPNGData()).rgba, try revised.canonicalPreview().rgba)
            }
            checked += 1
        }
        XCTAssertEqual(checked, 9)
    }

    func testVisibleColorUsageExcludesMaskedBlackAndSimilarColorsStayDistinct() throws {
        let prepared = try rawPrepared(), accepted = try prepared.accept()
        XCTAssertEqual(accepted.usedCanonicalIndices, [1, 2]); XCTAssertTrue(accepted.unusedCanonicalIndices.contains(0))
        XCTAssertEqual(accepted.indexedImage.indices, [2, 0, 1, 2]); XCTAssertEqual(try accepted.canonicalPreview().rgba[4..<8], [0, 0, 0, 0])
        let similar = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 3, height: 1, rgba: [1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255]))
        XCTAssertEqual(Set(try similar.accept().indexedImage.indices).count, 3)
        var state = try similar.makeMappingState(); try state.assign(state.sourceColors[0], to: 6)
        XCTAssertEqual(Set(try similar.accept(using: state).indexedImage.indices).count, 3)
    }

    func testOwnedAcceptedSnapshotsAndReorderedMappingIdentity() throws {
        let prepared = try rawPrepared(); var state = try prepared.makeMappingState()
        let accepted = try prepared.accept(using: state)
        try state.assign(state.sourceColors[0], to: 6)
        XCTAssertEqual(accepted.indexedImage.indices, [2, 0, 1, 2])
        var snapshot = accepted.indexedImage.indices; snapshot[0] = 15
        XCTAssertEqual(accepted.indexedImage.indices[0], 2)
        var preview = try accepted.canonicalPreview().rgba; preview[0] = 0
        XCTAssertEqual(try accepted.canonicalPreview().rgba[0], 175)
        let reversed = try C64PaletteMappingState(sourceColors: Array(prepared.sourceColors.reversed()), mappings: prepared.mappingProposal.proposedMappings)
        XCTAssertEqual(try prepared.accept(using: reversed).acceptedMappings.map(\.sourceColor), prepared.sourceColors)
    }

    func testAcceptedAndMappingValuesCrossDetachedTasks() async throws {
        let prepared = try rawPrepared()
        let accepted = try await Task.detached {
            var state = try prepared.makeMappingState()
            try state.assign(state.sourceColors[0], to: 6)
            return try prepared.accept(using: state)
        }.value
        XCTAssertEqual(accepted.indexedImage.indices, [6, 0, 1, 6])
        let mapping = try await Task.detached { try prepared.makeMappingState() }.value
        XCTAssertEqual(mapping.sourceColors, prepared.sourceColors)
    }
}
