// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import XCTest
import Foundation
import C64DisplayKit

final class PNGMetadataTests: XCTestCase {
    private func fixture(_ name: String) throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }
    private func png(_ path: String) throws -> Data {
        let root = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1")).deletingLastPathComponent()
        return try Data(contentsOf: root.appendingPathComponent(path))
    }
    private func colors(_ rows: [[Int]]) -> [C64RGBColor] { rows.map { C64RGBColor(r: UInt8($0[0]), g: UInt8($0[1]), b: UInt8($0[2])) } }
    private func rows(_ values: [C64RGBColor]?) -> [[Int]]? { values?.map { [Int($0.r), Int($0.g), Int($0.b)] } }
    private func rgba(_ value: [String: Any]) -> [UInt8] {
        let palette = value["colors"] as! [[Int]]
        return (value["runs"] as! [[Int]]).flatMap { run in Array(repeating: palette[run[0]].map(UInt8.init), count: run[1]).flatMap { $0 } }
    }
    private func appendInteger(_ value: UInt32, to data: inout Data) { data.append(contentsOf: [UInt8(truncatingIfNeeded: value >> 24), UInt8(truncatingIfNeeded: value >> 16), UInt8(truncatingIfNeeded: value >> 8), UInt8(truncatingIfNeeded: value)]) }
    private func chunk(_ type: String, _ payload: Data) -> Data {
        var result = Data(); appendInteger(UInt32(payload.count), to: &result)
        let body = Data(type.utf8) + payload; result.append(body)
        var crc: UInt32 = 0xFFFF_FFFF
        for byte in body { crc ^= UInt32(byte); for _ in 0..<8 { crc = crc & 1 == 1 ? 0xEDB8_8320 ^ (crc >> 1) : crc >> 1 } }
        appendInteger(crc ^ 0xFFFF_FFFF, to: &result); return result
    }
    private func header(depth: UInt8 = 8, type: UInt8 = 3, width: UInt32 = 1) -> Data {
        var data = Data(); appendInteger(width, to: &data); appendInteger(1, to: &data)
        data.append(contentsOf: [depth, type, 0, 0, 0]); return chunk("IHDR", data)
    }
    private func document(_ pieces: [Data]) -> Data { pieces.reduce(Data([137, 80, 78, 71, 13, 10, 26, 10]), +) }
    private var canonicalPLTE: Data { Data(C64ImageImportAnalyzer.canonicalPalette.flatMap { [$0.r, $0.g, $0.b] }) }
    private var imageData: Data { chunk("IDAT", Data([0])) }
    private var end: Data { chunk("IEND", Data()) }

    func testMetadataMatchesAllFrozenPNGDeclarations() throws {
        let inputs = try fixture("cases")["pngCases"] as! [[String: Any]]
        let expected = try fixture("expected")["pngCases"] as! [[String: Any]]
        let declarations = try fixture("manifest")["files"] as! [[String: Any]]
        XCTAssertEqual(inputs.count, 17)
        for (input, observed) in zip(inputs, expected) {
            let id = input["id"] as! String, data = try png(input["path"] as! String)
            if let facts = observed["metadata"] as? [String: Any] {
                let value = try C64PNGMetadata.read(from: data)
                XCTAssertEqual(Int(value.colorType.rawValue), facts["colorType"] as? Int, id)
                XCTAssertEqual(Int(value.bitDepth), facts["bitDepth"] as? Int, id)
                XCTAssertEqual(value.isIndexed, facts["isIndexed"] as? Bool, id)
                XCTAssertEqual(rows(value.palette), facts["palette"] as? [[Int]], id)
                XCTAssertEqual(value.declaresCanonicalC64Palette, observed["canonicalContainerShortcut"] as? Bool, id)
                let file = try XCTUnwrap(declarations.first { $0["path"] as? String == input["path"] as? String })
                XCTAssertEqual(value.width, file["declaredWidth"] as? Int, id); XCTAssertEqual(value.height, file["declaredHeight"] as? Int, id)
            } else { XCTAssertThrowsError(try C64PNGMetadata.read(from: data), id) }
        }
    }

    func testSourceOrderMatchesFrozenAssociationAndDecodedPNGCases() throws {
        let inputs = try fixture("cases"), expected = try fixture("expected")
        for (input, observed) in zip(inputs["sourceOrderCases"] as! [[String: Any]], expected["sourceOrderCases"] as! [[String: Any]]) {
            let metadata = try C64PNGMetadata.read(from: png(input["png"] as! String))
            XCTAssertEqual(rows(C64SourcePaletteOrdering.orderedColors(colors(input["colors"] as! [[Int]]), metadata: metadata)), observed["colors"] as? [[Int]], input["id"] as! String)
        }
        for (input, observed) in zip(inputs["pngCases"] as! [[String: Any]], expected["pngCases"] as! [[String: Any]]) {
            guard let prepared = observed["reviewedPreparation"] as? [String: Any], let pixels = prepared["decodedRGBA"] as? [String: Any] else { continue }
            let metadata = try C64PNGMetadata.read(from: png(input["path"] as! String))
            let source: [C64RGBColor]
            do { source = try C64ImageImportAnalyzer.sourceColors(in: rgba(pixels)) }
            catch C64ImageImportError.noPixels { source = [] }
            XCTAssertEqual(rows(C64SourcePaletteOrdering.orderedColors(source, metadata: metadata)), prepared["sourceColors"] as? [[Int]], input["id"] as! String)
        }
    }

    func testDeclaredPaletteDoesNotAcceptPartialAlphaOrCountUnusedEntries() throws {
        let partial = try C64PNGMetadata.read(from: png("png/canonical-partial-trns.png"))
        XCTAssertEqual(partial.canonicalPaletteLayout, .sixteenColors)
        XCTAssertTrue(partial.hasPartialPaletteTransparency); XCTAssertEqual(partial.indexedPaletteAlpha?[2], 128)
        XCTAssertThrowsError(try C64ImageImportAnalyzer.analyze(rgba: [129, 51, 56, 128], width: 1, height: 1)) { error in
            XCTAssertEqual(error as? C64ImageImportError, .partiallyTransparentPixel(alpha: 128))
        }
        let reserved = try C64PNGMetadata.read(from: png("png/canonical-binary.png"))
        XCTAssertEqual(reserved.canonicalPaletteLayout, .sixteenColorsAndTransparency)
        XCTAssertEqual(reserved.transparencyBytes, [UInt8](repeating: 255, count: 16) + [0]); XCTAssertFalse(reserved.hasPartialPaletteTransparency)
        let unused = try C64PNGMetadata.read(from: png("png/unused-palette-slots.png"))
        XCTAssertEqual(unused.paletteEntryCount, 17)
        let prepared = (try fixture("expected")["pngCases"] as! [[String: Any]]).first { $0["id"] as? String == "unused-palette-slots" }!["reviewedPreparation"] as! [String: Any]
        let used = try C64ImageImportAnalyzer.sourceColors(in: rgba(prepared["decodedRGBA"] as! [String: Any]))
        XCTAssertEqual(C64SourcePaletteOrdering.orderedColors(used, metadata: unused).count, 2)
    }

    func testShortTransparencyPaletteShapeAndSuggestedTruecolorPalette() throws {
        let short = try C64PNGMetadata.read(from: document([header(), chunk("PLTE", canonicalPLTE), chunk("tRNS", Data([0])), imageData, end]))
        XCTAssertEqual(short.indexedPaletteAlpha, [0] + [UInt8](repeating: 255, count: 15))
        let missingReservedAlpha = try C64PNGMetadata.read(from: document([header(), chunk("PLTE", canonicalPLTE + Data([0, 0, 0])), imageData, end]))
        XCTAssertNil(missingReservedAlpha.canonicalPaletteLayout)
        let rgb = try C64PNGMetadata.read(from: document([header(type: 2), chunk("PLTE", canonicalPLTE), chunk("tRNS", Data([0, 1, 0, 2, 0, 3])), imageData, end]))
        XCTAssertFalse(rgb.isIndexed); XCTAssertNil(rgb.indexedPaletteAlpha); XCTAssertEqual(rgb.transparencyBytes, [0, 1, 0, 2, 0, 3])
        var ownedInput = document([header(), chunk("PLTE", canonicalPLTE), imageData, end])
        let owned = try C64PNGMetadata.read(from: ownedInput)
        ownedInput.resetBytes(in: 0..<ownedInput.count)
        XCTAssertEqual(owned.palette, C64ImageImportAnalyzer.canonicalPalette)
        let encounter = colors([[46, 44, 155], [129, 51, 56]])
        XCTAssertEqual(C64SourcePaletteOrdering.orderedColors(encounter, metadata: rgb), encounter)
        XCTAssertEqual(C64SourcePaletteOrdering.orderedColors(encounter, metadata: nil), encounter)
    }

    func testAllPNGColorTypesAndLegalBitDepthsRemainFacts() throws {
        for (type, depths) in [(UInt8(0), [1, 2, 4, 8, 16]), (2, [8, 16]), (3, [1, 2, 4, 8]), (4, [8, 16]), (6, [8, 16])] {
            for depth in depths {
                var pieces = [header(depth: UInt8(depth), type: type)]
                if type == 3 { pieces.append(chunk("PLTE", Data([0, 0, 0, 255, 255, 255]))) }
                if type == 0 { pieces.append(chunk("tRNS", Data([0, 0]))) }
                let value = try C64PNGMetadata.read(from: document(pieces + [imageData, end]))
                XCTAssertEqual(value.colorType.rawValue, type); XCTAssertEqual(value.bitDepth, UInt8(depth))
            }
        }
        // This invalid zlib payload is intentionally accepted as metadata only.
        // An actual decoder still has to validate compressed pixels.
        let value = try C64PNGMetadata.read(from: document([header(type: 6), imageData, end]))
        XCTAssertEqual(value.colorType, .rgba)
        var padded = Data([99, 98]); padded.append(try png("png/canonical-indexed.png"))
        XCTAssertEqual(try C64PNGMetadata.read(from: padded.dropFirst(2)), try C64PNGMetadata.read(from: png("png/canonical-indexed.png")))
        func sendable<T: Sendable>(_ value: T) {}
        sendable(value); sendable(C64PNGColorType.indexed); sendable(C64PNGMetadataError.invalidHeader)
    }

    func testMalformedStructureAndEveryTruncatedPrefixFailSafely() throws {
        let valid = try png("png/canonical-indexed.png")
        for count in 0..<valid.count { XCTAssertThrowsError(try C64PNGMetadata.read(from: valid.prefix(count)), "prefix \(count)") }
        var huge = document([]); huge.append(contentsOf: [255, 255, 255, 255]); huge.append(contentsOf: Array("PLTE".utf8)); huge.append(contentsOf: [0, 0, 0, 0])
        XCTAssertThrowsError(try C64PNGMetadata.read(from: huge))
        let malformed = [
            document([header(width: 0), imageData, end]),
            document([header(depth: 16, type: 3), imageData, end]),
            document([header(type: 1), imageData, end]),
            document([header(), header(), imageData, end]),
            document([header(), imageData, end]),
            document([header(), chunk("PLTE", Data([0, 0])), imageData, end]),
            document([header(depth: 1), chunk("PLTE", canonicalPLTE), imageData, end]),
            document([header(), chunk("PLTE", canonicalPLTE), chunk("PLTE", canonicalPLTE), imageData, end]),
            document([header(), chunk("tRNS", Data([0])), chunk("PLTE", canonicalPLTE), imageData, end]),
            document([header(type: 6), chunk("tRNS", Data([0])), imageData, end]),
            document([header(), chunk("PLTE", canonicalPLTE), chunk("tRNS", Data(repeating: 255, count: 17)), imageData, end]),
            document([header(), chunk("PLTE", canonicalPLTE), imageData, chunk("tRNS", Data([0])), end]),
            document([header(), chunk("PLTE", canonicalPLTE), end]),
            document([header(), chunk("PLTE", canonicalPLTE), imageData]),
            document([header(), chunk("PLTE", canonicalPLTE), chunk("ABCD", Data()), imageData, end]),
        ]
        for data in malformed { XCTAssertThrowsError(try C64PNGMetadata.read(from: data)) }
        var corruptHeader = valid; corruptHeader[16] ^= 1
        XCTAssertThrowsError(try C64PNGMetadata.read(from: corruptHeader)) { XCTAssertEqual($0 as? C64PNGMetadataError, .invalidChunkChecksum("IHDR")) }
        for type in ["PLTE", "tRNS", "IEND"] {
            var corrupted = document([header(), chunk("PLTE", canonicalPLTE), chunk("tRNS", Data([0])), imageData, end])
            var offset = 8
            while offset < corrupted.count {
                let length = corrupted[offset..<offset + 4].reduce(0) { ($0 << 8) | Int($1) }
                let actualType = String(decoding: corrupted[offset + 4..<offset + 8], as: UTF8.self)
                if actualType == type { corrupted[offset + 8 + length] ^= 1; break }
                offset += length + 12
            }
            XCTAssertThrowsError(try C64PNGMetadata.read(from: corrupted)) { XCTAssertEqual($0 as? C64PNGMetadataError, .invalidChunkChecksum(type)) }
        }
        var badType = valid; badType[12] = 0
        XCTAssertThrowsError(try C64PNGMetadata.read(from: badType)) { XCTAssertEqual($0 as? C64PNGMetadataError, .invalidChunkType) }
    }

    func testNearestAssociationTiesRetainEncounterOrderWithoutMerging() throws {
        let metadata = try C64PNGMetadata.read(from: document([header(), chunk("PLTE", Data([10, 10, 10])), imageData, end]))
        let first = colors([[11, 10, 10], [9, 10, 10], [200, 200, 200]])
        XCTAssertEqual(C64SourcePaletteOrdering.orderedColors(first, metadata: metadata), first)
        let reverse = Array(first.prefix(2).reversed()) + [first[2]]
        XCTAssertEqual(C64SourcePaletteOrdering.orderedColors(reverse, metadata: metadata), reverse)
    }
}
