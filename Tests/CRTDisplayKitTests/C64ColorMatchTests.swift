@testable import CRTDisplayKit
import XCTest

/// Whether a picture's colors are C64 colors: every catalog palette is, black and white and a few grays are, and
/// sixteen-color palettes of other machines are not.
final class C64ColorMatchTests: XCTestCase {
    func testEveryCatalogPaletteIsWithinTheTolerance() throws {
        for palette in C64KnownPaletteData.palettes {
            let mappings = palette.mappings.map { C64SourceColorMapping(sourceColor: $0.key, targetIndex: $0.value) }
            XCTAssertLessThanOrEqual(C64ImageImportAnalyzer.largestColorDistance(of: mappings),
                                     C64ImageImportAnalyzer.c64ColorTolerance, palette.id)
            let prepared = try Self.prepare(Array(palette.mappings.keys))
            XCTAssertTrue(prepared.hasC64Colors, palette.id)
            XCTAssertTrue(prepared.mappingProposal.hasC64Colors, palette.id)
        }
        XCTAssertEqual(try Self.prepare(C64ImageImportAnalyzer.canonicalPalette).mappingProposal
                        .largestProposedColorDistance, 0)
    }

    func testBlackWhiteAndGraysAreC64Colors() throws {
        let blackAndWhite = try Self.prepare(Self.colors("000000 ffffff"))
        XCTAssertTrue(blackAndWhite.hasC64Colors)
        XCTAssertEqual(blackAndWhite.mappingProposal.largestProposedColorDistance, 0)
        let grays = try Self.prepare(Self.colors("000000 555555 aaaaaa ffffff"))
        XCTAssertTrue(grays.hasC64Colors)
        XCTAssertLessThan(grays.mappingProposal.largestProposedColorDistance, 4)
    }

    func testOtherMachinesPalettesAreNotC64Colors() throws {
        let palettes = [
            "EGA": "000000 0000aa 00aa00 00aaaa aa0000 aa00aa aa5500 aaaaaa 555555 5555ff 55ff55 55ffff ff5555 ff55ff ffff55 ffffff",
            "PICO-8": "000000 1d2b53 7e2553 008751 ab5236 5f574f c2c3c7 fff1e8 ff004d ffa300 ffec27 00e436 29adff 83769c ff77a8 ffccaa",
            "ZX Spectrum": "000000 0000d7 d70000 d700d7 00d700 00d7d7 d7d700 d7d7d7 0000ff ff0000 ff00ff 00ff00 00ffff ffff00 ffffff",
        ]
        for (name, hex) in palettes {
            let prepared = try Self.prepare(Self.colors(hex))
            XCTAssertFalse(prepared.hasC64Colors, name)
            XCTAssertGreaterThan(prepared.mappingProposal.largestProposedColorDistance, 31, name)
            XCTAssertEqual(prepared.status, .needsMapping, name)
            if case .needsMapping(let proposal) = try C64ImageImportAnalyzer.analyze(
                rgba: prepared.sourceImage.rgba, width: prepared.sourceImage.width, height: 1) {
                XCTAssertFalse(proposal.hasC64Colors, name)
            } else {
                XCTFail(name)
            }
        }
    }

    private static func colors(_ hex: String) -> [C64RGBColor] {
        hex.split(separator: " ").map { value in
            let number = UInt32(value, radix: 16)!
            return C64RGBColor(r: UInt8(number >> 16), g: UInt8((number >> 8) & 0xff), b: UInt8(number & 0xff))
        }
    }

    private static func prepare(_ colors: [C64RGBColor]) throws -> C64PreparedImageImport {
        let rgba: [UInt8] = colors.flatMap { [$0.r, $0.g, $0.b, 255] }
        return try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: colors.count, height: 1, rgba: rgba))
    }
}
