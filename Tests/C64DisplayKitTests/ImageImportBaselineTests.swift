import XCTest
import Foundation
import CryptoKit
@testable import C64DisplayKit

final class ImageImportBaselineTests: XCTestCase {
    private func fixture(_ name: String) throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1"))
        let value = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        XCTAssertEqual(value["schemaVersion"] as? Int, 1)
        return value
    }
    private func pixels(_ value: [String: Any]) -> [UInt8] {
        let palette = value["colors"] as! [[Int]], runs = value["runs"] as! [[Int]]
        return runs.flatMap { run in Array(repeating: palette[run[0]].map(UInt8.init), count: run[1]).flatMap { $0 } }
    }
    private func indexRuns(_ values: [UInt8]) -> [[Int]] {
        var result: [[Int]] = []
        for value in values {
            if result.last?.first == Int(value) { result[result.count - 1][1] += 1 }
            else { result.append([Int(value), 1]) }
        }
        return result
    }
    private func colors(_ values: [C64RGBColor]) -> [[Int]] { values.map { [Int($0.r), Int($0.g), Int($0.b)] } }
    private func errorRecord(_ error: Error) -> NSDictionary {
        switch error {
        case C64ImageImportError.invalidDimensions(let width, let height): return ["code": "invalidDimensions", "width": width, "height": height]
        case C64ImageImportError.invalidRGBACount(let expected, let actual): return ["code": "invalidRGBACount", "expected": expected, "actual": actual]
        case C64ImageImportError.noPixels: return ["code": "noPixels"]
        case C64ImageImportError.tooManyColors(let count, let maximum): return ["code": "tooManyColors", "count": count, "maximum": maximum]
        case C64ImageImportError.partiallyTransparentPixel(let alpha): return ["code": "partialTransparency", "alpha": Int(alpha)]
        case C64ImageImportError.duplicateTargetIndex(let index): return ["code": "duplicateTargetIndex", "index": Int(index)]
        default: return ["code": "unexpected", "description": String(describing: error)]
        }
    }
    private func expectedCases(_ group: String) throws -> [String: [String: Any]] {
        let cases = try fixture("expected")[group] as! [[String: Any]]
        return Dictionary(uniqueKeysWithValues: cases.map { ($0["id"] as! String, $0) })
    }
    private func accepted(_ analysis: C64ImageImportAnalysis) throws -> C64IndexedImage {
        switch analysis {
        case .alreadyCanonical(let image): return image
        case .needsMapping(let proposal): return try proposal.acceptedImage()
        }
    }
    private func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }

    func testRawRGBAImportMatchesFrozenNativeBehavior() throws {
        let expected = try expectedCases("rawCases")
        let inputs = try fixture("cases")["rawCases"] as! [[String: Any]]
        XCTAssertEqual(inputs.count, 19)
        for input in inputs {
            let id = input["id"] as! String, baseline = try XCTUnwrap(expected[id])
            do {
                let analysis = try C64ImageImportAnalyzer.analyze(rgba: pixels(input["pixels"] as! [String: Any]), width: input["width"] as! Int, height: input["height"] as! Int)
                XCTAssertNotEqual(baseline["status"] as? String, "failed", id)
                switch analysis {
                case .alreadyCanonical:
                    XCTAssertEqual(baseline["status"] as? String, "alreadyCanonical", id)
                case .needsMapping(let proposal):
                    if baseline["status"] as? String == "alreadyCanonical" {
                        XCTAssertEqual(proposal.proposedMappings.map { Int($0.targetIndex) },
                                       proposal.sourceColors.map { color in
                            ColodorePaletteReference.expectedDefaultVICII.firstIndex { $0.r == color.r && $0.g == color.g && $0.b == color.b }!
                        }, id)
                    } else {
                        XCTAssertEqual(colors(proposal.sourceColors), baseline["sourceColors"] as? [[Int]], id)
                        XCTAssertEqual(proposal.proposedMappings.map { Int($0.targetIndex) }, baseline["targetIndices"] as? [Int], id)
                        XCTAssertEqual(colors(proposal.proposedTargetPalette),
                                       CanonicalPaletteTestSupport.colors(baseline["proposedPalette"] as! [[Int]]), id)
                    }
                    XCTAssertEqual(indexRuns(proposal.transparentPixelMask.map { $0 ? UInt8(1) : UInt8(0) }), baseline["transparentMaskRuns"] as? [[Int]], id)
                }
                XCTAssertEqual(indexRuns(try accepted(analysis).indices), baseline["indices"] as? [[Int]], id)
            } catch {
                XCTAssertEqual(baseline["status"] as? String, "failed", id)
                XCTAssertEqual(errorRecord(error), baseline["error"] as? NSDictionary, id)
            }
        }
    }

    func testBoundedColorDiagnosticsMatchFrozenNativeBehavior() throws {
        let expected = try expectedCases("rawCases")
        for input in try fixture("cases")["rawCases"] as! [[String: Any]] {
            let id = input["id"] as! String, baseline = expected[id]!["scan"] as! NSDictionary
            do {
                let scan = try C64ImageImportAnalyzer.scanSourceColors(in: pixels(input["pixels"] as! [String: Any]), stoppingAfter: input["scanLimit"] as! Int)
                XCTAssertEqual(colors(scan.colors), baseline["colors"] as? [[Int]], id)
                XCTAssertEqual(scan.exceededLimit, baseline["exceededLimit"] as? Bool, id)
            } catch { XCTAssertEqual(errorRecord(error), baseline["error"] as? NSDictionary, id) }
        }
    }

    func testAcceptedAndRevisedIndicesEncodeFrozenPNGBytes() throws {
        let expected = try expectedCases("rawCases")
        var acceptedCount = 0, revisedCount = 0
        for input in try fixture("cases")["rawCases"] as! [[String: Any]] {
            let id = input["id"] as! String, baseline = expected[id]!
            guard baseline["status"] as? String != "failed" else { continue }
            let rgba = pixels(input["pixels"] as! [String: Any])
            let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba, width: input["width"] as! Int, height: input["height"] as! Int)
            let mask = stride(from: 3, to: rgba.count, by: 4).map { rgba[$0] == 0 }
            XCTAssertEqual(hash(CanonicalPaletteTestSupport.legacyPNG(try C64IndexedPNGEncoder.encode(accepted(analysis), transparentPixels: mask))), baseline["indexedPNG_SHA256"] as? String, id)
            acceptedCount += 1
            if let revised = input["revisedMappings"] as? [[Int]], case .needsMapping(let proposal) = analysis {
                let mappings = revised.map { C64SourceColorMapping(sourceColor: C64RGBColor(r: UInt8($0[0]), g: UInt8($0[1]), b: UInt8($0[2])), targetIndex: UInt8($0[3])) }
                do {
                    let image = try proposal.indexedImage(applying: mappings)
                    XCTAssertEqual(indexRuns(image.indices), baseline["revisedIndices"] as? [[Int]], id)
                    XCTAssertEqual(hash(CanonicalPaletteTestSupport.legacyPNG(try C64IndexedPNGEncoder.encode(image, transparentPixels: mask))), baseline["revisedPNG_SHA256"] as? String, id)
                } catch { XCTAssertEqual(errorRecord(error), baseline["revisedError"] as? NSDictionary, id) }
                revisedCount += 1
            }
        }
        XCTAssertEqual(acceptedCount, 12); XCTAssertEqual(revisedCount, 2)
    }

    func testSharedFixtureHashesAndCoverageRemainPinned() throws {
        let manifest = try fixture("manifest")
        let root = try XCTUnwrap(Bundle.module.url(forResource: "cases", withExtension: "json", subdirectory: "Resources/ImageImportBaseline/v1")).deletingLastPathComponent()
        for file in manifest["files"] as! [[String: Any]] {
            let data = try Data(contentsOf: root.appendingPathComponent(file["path"] as! String))
            XCTAssertEqual(hash(data), file["sha256"] as? String, file["path"] as! String)
            XCTAssertEqual(data.count, file["bytes"] as? Int)
        }
        let observed = try fixture("expected")
        for (group, count) in [("rawCases", 19), ("pngCases", 17), ("sourceOrderCases", 5), ("assignmentTieCases", 2), ("editCases", 6), ("phaseCases", 5), ("phaseMappingCases", 2)] {
            let cases = observed[group] as! [[String: Any]]
            XCTAssertEqual(cases.count, count, group)
            XCTAssertEqual(Set(cases.map { $0["id"] as! String }).count, count, group)
        }
    }
}
