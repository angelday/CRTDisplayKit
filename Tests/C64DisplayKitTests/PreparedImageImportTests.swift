import XCTest
import Foundation
import CoreImage
import AppKit
@testable import C64DisplayKit

final class PreparedImageImportTests: XCTestCase {
    private func fixture(_ name: String) throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }
    private func png(_ path: String) throws -> Data {
        let root = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1")).deletingLastPathComponent()
        return try Data(contentsOf: root.appendingPathComponent(path))
    }
    private func pixels(_ value: [String: Any]) -> [UInt8] {
        let palette = value["colors"] as! [[Int]]
        return (value["runs"] as! [[Int]]).flatMap { run in Array(repeating: palette[run[0]].map(UInt8.init), count: run[1]).flatMap { $0 } }
    }
    private func expanded(_ runs: [[Int]]) -> [UInt8] { runs.flatMap { Array(repeating: UInt8($0[0]), count: $0[1]) } }
    private func colors(_ values: [C64RGBColor]) -> [[Int]] { values.map { [Int($0.r), Int($0.g), Int($0.b)] } }
    private func expectedError(_ error: [String: Any], bounded: Bool = false) -> C64ImagePreparationError {
        switch error["code"] as! String {
        case "invalidDimensions": return .invalidDimensions(width: error["width"] as! Int, height: error["height"] as! Int)
        case "invalidRGBACount": return .invalidRGBACount(expected: error["expected"] as! Int, actual: error["actual"] as! Int)
        case "noPixels": return .noVisiblePixels
        case "partialTransparency": return .partiallyTransparentPixel(alpha: UInt8(error["alpha"] as! Int))
        case "tooManyColors": return .tooManyColors(count: bounded ? .exceeds(256) : .exact(error["count"] as! Int), maximum: 16)
        default: fatalError("Unexpected frozen error code")
        }
    }

    func testPreparedRawResultsMatchFrozenIndicesAndProposals() throws {
        let inputs = try fixture("cases")["rawCases"] as! [[String: Any]]
        let expected = try fixture("expected")["rawCases"] as! [[String: Any]]
        for (input, observed) in zip(inputs, expected) {
            let id = input["id"] as! String
            if observed["status"] as? String == "failed" {
                XCTAssertThrowsError(try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: input["width"] as! Int,
                    height: input["height"] as! Int, rgba: pixels(input["pixels"] as! [String: Any])))) { error in
                    XCTAssertEqual(error as? C64ImagePreparationError, self.expectedError(observed["error"] as! [String: Any], bounded: id == "diagnostic-budget-exceeded"), id)
                }
                continue
            }
            let image = try C64DecodedRGBAImage(width: input["width"] as! Int, height: input["height"] as! Int, rgba: pixels(input["pixels"] as! [String: Any]))
            let prepared = try C64ImageImportPreparation.prepare(image)
            XCTAssertEqual(prepared.sourceImage, image, id); XCTAssertNil(prepared.pngMetadata)
            XCTAssertEqual(prepared.status, prepared.sourceColors.allSatisfy(C64ImageImportAnalyzer.canonicalPalette.contains) ? .alreadyCanonical : .needsMapping, id)
            XCTAssertEqual(try prepared.mappingProposal.acceptedImage().indices, expanded(observed["indices"] as! [[Int]]), id)
            XCTAssertEqual(prepared.transparentPixelMask, expanded(observed["transparentMaskRuns"] as! [[Int]]).map { $0 == 1 }, id)
            if let listed = observed["sourceColors"] as? [[Int]] {
                XCTAssertEqual(colors(prepared.sourceColors), listed, id)
                XCTAssertEqual(colors(prepared.mappingProposal.proposedTargetPalette), CanonicalPaletteTestSupport.colors(observed["proposedPalette"] as! [[Int]]), id)
            } else {
                XCTAssertEqual(try prepared.accept().indexedImage.indices, expanded(observed["indices"] as! [[Int]]), id)
                XCTAssertEqual(prepared.mappingProposal.proposedMappings.map { $0.targetIndex }, try C64ImageImportAnalyzer.sourceColors(in: image.rgba).map { color in UInt8(ColodorePaletteReference.expectedDefaultVICII.firstIndex(where: { $0.r == color.r && $0.g == color.g && $0.b == color.b })!) }, id)
            }
        }
    }

    func testNativeDecodeAndPreparationPreserveFrozenRasterOrderAndMetadata() throws {
        let inputs = try fixture("cases")["pngCases"] as! [[String: Any]]
        let expected = try fixture("expected")["pngCases"] as! [[String: Any]]
        var compared = 0
        for (input, observed) in zip(inputs, expected) {
            let reference = observed["reviewedPreparation"] as! [String: Any]
            guard let raster = reference["decodedRGBA"] as? [String: Any] else { continue }
            let data = try png(input["path"] as! String), image = try C64NativeImageConversion.decode(data)
            XCTAssertEqual(image.width, reference["width"] as? Int); XCTAssertEqual(image.height, reference["height"] as? Int)
            XCTAssertEqual(image.rgba, pixels(raster), input["id"] as! String)
            XCTAssertEqual(image.colorSpace, .deviceRGB); XCTAssertEqual(image.alphaMode, .premultiplied)
            if input["id"] as? String == "fully-transparent" {
                XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: data)) { XCTAssertEqual($0 as? C64ImagePreparationError, .noVisiblePixels) }
                continue
            }
            let prepared = try C64ImageImportPreparation.prepare(data: data)
            XCTAssertEqual(prepared.sourceImage, image)
            XCTAssertEqual(colors(prepared.sourceColors), reference["sourceColors"] as? [[Int]])
            XCTAssertEqual(colors(prepared.mappingProposal.proposedTargetPalette), CanonicalPaletteTestSupport.colors(reference["proposedPalette"] as! [[Int]]))
            XCTAssertEqual(try prepared.mappingProposal.acceptedImage().indices, expanded(reference["indices"] as! [[Int]]))
            XCTAssertEqual(prepared.hasTransparency, reference["hasTransparency"] as? Bool)
            XCTAssertEqual(prepared.status, prepared.sourceColors.allSatisfy(C64ImageImportAnalyzer.canonicalPalette.contains) ? .alreadyCanonical : .needsMapping)
            XCTAssertNotNil(prepared.pngMetadata)
            XCTAssertEqual(prepared.sourceColorCount, reference["colorCount"] as? Int)
            compared += 1
        }
        XCTAssertEqual(compared, 9)
        let oriented = try C64ImageImportPreparation.prepare(data: png("png/orientation-tagged.png"))
        XCTAssertEqual(oriented.pngMetadata?.width, 2); XCTAssertEqual(oriented.pngMetadata?.height, 3)
        XCTAssertEqual(oriented.sourceImage.width, 3); XCTAssertEqual(oriented.sourceImage.height, 2)
        let indexed = try C64ImageImportPreparation.prepare(data: png("png/canonical-indexed.png"))
        XCTAssertFalse(indexed.pngMetadata!.declaresCanonicalC64Palette)
        XCTAssertEqual(indexed.status, .needsMapping, "Decoded drift is preserved; a declaration does not claim exact decoded colors")
    }

    func testPartialEmptyMalformedAndOverLimitInputsHaveStructuredFailures() throws {
        for path in ["png/canonical-partial-trns.png", "png/partial-truecolor.png"] {
            XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: png(path))) { error in
                guard case .partiallyTransparentPixel = error as? C64ImagePreparationError else { return XCTFail("Expected partial-alpha rejection") }
            }
        }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: png("png/fully-transparent.png"))) { XCTAssertEqual($0 as? C64ImagePreparationError, .noVisiblePixels) }
        for (path, count) in [("png/seventeen-colors.png", C64SourceColorCount.exact(17)), ("png/nineteen-colors.png", .exact(19)), ("png/diagnostic-budget-exceeded.png", .exceeds(256))] {
            XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: png(path))) { XCTAssertEqual($0 as? C64ImagePreparationError, .tooManyColors(count: count, maximum: 16)) }
        }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: png("png/not-a-png.png"))) { XCTAssertEqual($0 as? C64ImagePreparationError, .unreadableImage) }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: png("png/truncated-header.png"))) { error in
            guard case .malformedPNG = error as? C64ImagePreparationError else { return XCTFail("Expected malformed metadata rejection") }
        }
    }

    func testCheckedGeometryLimitsAndDiagnosticsRejectBeforeResultAllocation() throws {
        XCTAssertThrowsError(try C64DecodedRGBAImage(width: Int.max, height: 2, rgba: [])) { XCTAssertEqual($0 as? C64ImagePreparationError, .dimensionOverflow(width: Int.max, height: 2)) }
        let image = try C64DecodedRGBAImage(width: 2, height: 1, rgba: [0, 0, 0, 255, 0, 0, 0, 255])
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(image, diagnosticColorLimit: 1)) { XCTAssertEqual($0 as? C64ImagePreparationError, .invalidDiagnosticColorLimit(1)) }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: Data(), diagnosticColorLimit: 1)) { XCTAssertEqual($0 as? C64ImagePreparationError, .invalidDiagnosticColorLimit(1)) }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(image, limits: .init(maximumPixelCount: 0))) { XCTAssertEqual($0 as? C64ImagePreparationError, .invalidLimits) }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(image, limits: .init(maximumPixelCount: 1))) { error in
            guard case .imageTooLarge = error as? C64ImagePreparationError else { return XCTFail("Expected explicit size rejection") }
        }
        XCTAssertThrowsError(try C64ImageImportPreparation.prepare(data: png("png/canonical-indexed.png"), limits: .init(maximumPixelCount: 1))) { error in
            guard case .imageTooLarge = error as? C64ImagePreparationError else { return XCTFail("Expected pre-decode size rejection") }
        }
        XCTAssertThrowsError(try C64NativeImageConversion.rgba(from: CIImage(color: CIColor(red: 1, green: 0, blue: 0)))) { XCTAssertEqual($0 as? C64ImagePreparationError, .invalidImageExtent) }
    }

    func testCanonicalResultsKeepMasksAndOwnedSnapshots() throws {
        var rgba: [UInt8] = [175, 60, 88, 255, 46, 44, 155, 0]
        let source = try C64DecodedRGBAImage(width: 2, height: 1, rgba: rgba)
        let prepared = try C64ImageImportPreparation.prepare(source)
        rgba[0] = 0
        XCTAssertEqual(prepared.status, .alreadyCanonical); XCTAssertEqual(prepared.canonicalImage?.indices, [2, 0])
        XCTAssertEqual(prepared.transparentPixelMask, [false, true]); XCTAssertTrue(prepared.hasTransparency)
        XCTAssertEqual(prepared.sourceImage.rgba[0], 175)
        var returned = prepared.sourceImage.rgba; returned[0] = 255
        XCTAssertEqual(prepared.sourceImage.rgba[0], 175)
        let encoded = try C64IndexedPNGEncoder.encode(prepared.mappingProposal.acceptedImage(), transparentPixels: prepared.transparentPixelMask)
        let metadata = try C64PNGMetadata.read(from: encoded)
        XCTAssertEqual(metadata.canonicalPaletteLayout, .sixteenColorsAndTransparency)
        func sendable<T: Sendable>(_ value: T) {}
        sendable(source); sendable(prepared); sendable(prepared.status); sendable(C64ImagePreparationError.noVisiblePixels)
    }

    func testNativeConversionsRetainRowsAlphaAndValidatePremultiplication() throws {
        let source = try C64DecodedRGBAImage(width: 2, height: 2, rgba: [129, 51, 56, 255, 117, 206, 200, 255, 46, 44, 155, 255, 237, 241, 113, 255], colorSpace: .deviceRGB)
        let cg = try C64NativeImageConversion.cgImage(from: source)
        XCTAssertEqual(try C64NativeImageConversion.rgba(from: cg).rgba, source.rgba)
        XCTAssertEqual(try C64NativeImageConversion.rgba(from: C64NativeImageConversion.ciImage(from: source)).rgba, source.rgba)
        let alpha = try C64DecodedRGBAImage(width: 2, height: 1, rgba: [200, 100, 50, 128, 46, 44, 155, 0], colorSpace: .deviceRGB)
        let converted = try C64NativeImageConversion.rgba(from: C64NativeImageConversion.cgImage(from: alpha))
        XCTAssertEqual(converted.rgba, [100, 50, 25, 128, 0, 0, 0, 0])
        XCTAssertEqual(alpha.rgba, [200, 100, 50, 128, 46, 44, 155, 0])
        XCTAssertThrowsError(try C64DecodedRGBAImage(width: 1, height: 1, rgba: [200, 0, 0, 128], alphaMode: .premultiplied)) { XCTAssertEqual($0 as? C64ImagePreparationError, .invalidPremultipliedPixel(offset: 0)) }
    }

    func testPreparationCanReturnCheckedValuesFromDetachedWork() async throws {
        let data = try png("png/canonical-binary.png")
        let prepared = try await Task.detached {
            try C64ImageImportPreparation.prepare(data: data)
        }.value
        XCTAssertEqual(try prepared.accept().indexedImage.indices, [2, 0, 1])
        XCTAssertEqual(prepared.transparentPixelMask, [false, true, false])
        let colors = await Task.detached { prepared.sourceColors }.value
        XCTAssertEqual(colors, prepared.sourceColors)
    }

    func testNativeTIFFInputUsesSamePreparationWithoutInventingPNGMetadata() throws {
        let image = try C64ImageImportPreparation.prepare(data: png("png/canonical-truecolor.png")).sourceImage
        let cg = try C64NativeImageConversion.cgImage(from: image)
        let rep = NSBitmapImageRep(cgImage: cg)
        let tiff = try XCTUnwrap(rep.tiffRepresentation)
        let prepared = try C64ImageImportPreparation.prepare(data: tiff)
        XCTAssertNil(prepared.pngMetadata); XCTAssertEqual(prepared.sourceImage.rgba, image.rgba)
        XCTAssertEqual(prepared.status, .needsMapping)
    }
}
