import Foundation
import XCTest
@testable import C64DisplayKit

final class CanonicalPaletteTests: XCTestCase {
    func testFrozenPaletteMatchesVICE310FactoryColorsAndJavaScript() throws {
        let settings = C64VICESettings(brightness: 1000, contrast: 1250, saturation: 1250,
                                      tint: 1000, gamma: 1000, model: .mos8565)
        let palette = C64ImageImportAnalyzer.canonicalPalette
        XCTAssertEqual(palette, settings.displayPalette())
        let source = try String(contentsOf: VICEConformance.repositoryDirectory
            .appendingPathComponent("JavaScript/src/internal/import/shared.js"), encoding: .utf8)
        let block = try XCTUnwrap(source.components(separatedBy: "export const CANONICAL_PALETTE").last?
            .components(separatedBy: "].map").first)
        let regex = try NSRegularExpression(pattern: "0x([0-9a-f]{6})")
        let hex = regex.matches(in: block, range: NSRange(block.startIndex..., in: block)).map {
            String(block[Range($0.range(at: 1), in: block)!])
        }
        XCTAssertEqual(hex, palette.map { String(format: "%02x%02x%02x", $0.r, $0.g, $0.b) })
    }

    /// Pepto's palette, the former canonical palette, is the import's second perceptual reference and the colors the
    /// historical assertions translate from; it comes from the catalog, so its values are pinned here.
    func testPeptoPaletteKeepsItsColors() {
        XCTAssertEqual(C64ImageImportAnalyzer.peptoPalette.map { String(format: "%02x%02x%02x", $0.r, $0.g, $0.b) }, [
            "000000", "ffffff", "813338", "75cec8", "8e3c97", "56ac4d", "2e2c9b", "edf171",
            "8e5029", "553800", "c46c71", "4a4a4a", "7b7b7b", "a9ff9f", "706deb", "b2b2b2",
        ])
    }

    func testPeptoPNGRemainsRecognizedWithOriginalIndices() throws {
        let legacy = C64ImageImportAnalyzer.peptoPalette
        let rgba = legacy.flatMap { [$0.r, $0.g, $0.b, UInt8(255)] }
        let raw = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 16, height: 1, rgba: rgba))
        XCTAssertEqual(raw.sourcePaletteRecognition.kind, .known)
        XCTAssertTrue(raw.sourcePaletteRecognition.paletteIDs.contains("pepto-default"))
        let indices = Array(UInt8(0)...UInt8(15))
        XCTAssertEqual(try raw.accept().indexedImage.indices, indices)
        let url = try XCTUnwrap(Bundle.module.url(forResource: "pepto-default", withExtension: "png",
                                                  subdirectory: "Resources/PaletteMappings"))
        let prepared = try C64ImageImportPreparation.prepare(data: Data(contentsOf: url))
        XCTAssertEqual(prepared.sourcePaletteRecognition.kind, .known)
        XCTAssertTrue(prepared.sourcePaletteRecognition.paletteIDs.contains("pepto-default"))
        XCTAssertEqual(try prepared.accept().indexedImage.indices, indices)
        let png = try raw.accept().indexedPNGData()
        XCTAssertEqual(try C64PNGMetadata.read(from: png).palette, C64ImageImportAnalyzer.canonicalPalette)
    }
}

// Frozen observations encode the former canonical RGBs in preview/target fields.
// Translate those fields while continuing to compare the original indices and pixels.
enum CanonicalPaletteTestSupport {
    static func legacyPNG(_ data: Data) -> Data {
        var bytes = [UInt8](data)
        var offset = 8
        while offset + 12 <= bytes.count {
            let count = bytes[offset..<(offset + 4)].reduce(0) { ($0 << 8) | Int($1) }
            if String(bytes: bytes[(offset + 4)..<(offset + 8)], encoding: .ascii) == "PLTE" {
                XCTAssertEqual(Array(bytes[(offset + 8)..<(offset + 56)]),
                               C64ImageImportAnalyzer.canonicalPalette.flatMap { [$0.r, $0.g, $0.b] })
                let rgb = C64ImageImportAnalyzer.peptoPalette.flatMap { [$0.r, $0.g, $0.b] }
                bytes.replaceSubrange((offset + 8)..<(offset + 56), with: rgb)
                var crc: UInt32 = 0xffffffff
                for byte in bytes[(offset + 4)..<(offset + 8 + count)] {
                    crc ^= UInt32(byte)
                    for _ in 0..<8 { crc = (crc >> 1) ^ (crc & 1 == 1 ? 0xedb88320 : 0) }
                }
                crc ^= 0xffffffff
                bytes.replaceSubrange((offset + 8 + count)..<(offset + 12 + count),
                                      with: [UInt8(crc >> 24), UInt8((crc >> 16) & 255), UInt8((crc >> 8) & 255), UInt8(crc & 255)])
                return Data(bytes)
            }
            offset += count + 12
        }
        return data
    }

    static func colors(_ colors: [[Int]]) -> [[Int]] {
        let old = C64ImageImportAnalyzer.peptoPalette
        return colors.map { channels in
            guard let index = old.firstIndex(where: { [Int($0.r), Int($0.g), Int($0.b)] == Array(channels.prefix(3)) }) else {
                return channels
            }
            let color = C64ImageImportAnalyzer.canonicalPalette[index]
            return [Int(color.r), Int(color.g), Int(color.b)] + Array(channels.dropFirst(3))
        }
    }

    static func rgba(_ bytes: [UInt8]) -> [UInt8] {
        stride(from: 0, to: bytes.count, by: 4).flatMap {
            colors([bytes[$0..<($0 + 4)].map(Int.init)])[0].map(UInt8.init)
        }
    }
}
