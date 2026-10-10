// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import Foundation
import AppKit
import CoreImage
import CryptoKit
import C64DisplayKit

func sha256(_ data: Data) -> String { SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() }
func colorsJSON(_ colors: [C64RGBColor]) -> [[Int]] { colors.map { [Int($0.r), Int($0.g), Int($0.b)] } }
func colors(_ values: [[Int]]) -> [C64RGBColor] { values.map { C64RGBColor(r: UInt8($0[0]), g: UInt8($0[1]), b: UInt8($0[2])) } }
func expandPixels(_ value: [String: Any]) -> [UInt8] {
    let palette = value["colors"] as! [[Int]], runs = value["runs"] as! [[Int]]
    return runs.flatMap { run in Array(repeating: palette[run[0]].map(UInt8.init), count: run[1]).flatMap { $0 } }
}
func encodeRuns(_ values: [UInt8]) -> [[Int]] {
    var result: [[Int]] = []
    for value in values {
        if result.last?.first == Int(value) { result[result.count - 1][1] += 1 }
        else { result.append([Int(value), 1]) }
    }
    return result
}
func encodePixels(_ values: [UInt8]) -> [String: Any] {
    var palette: [[Int]] = [], plane: [UInt8] = []
    for offset in stride(from: 0, to: values.count, by: 4) {
        let color = values[offset..<offset + 4].map(Int.init)
        let index: Int
        if let existing = palette.firstIndex(of: color) { index = existing }
        else { index = palette.count; palette.append(color) }
        // Observed images can exceed 256 colors; encode runs directly in that
        // case instead of truncating a palette index to a byte.
        if index > 255 { return ["rgbaBytes": values.map(Int.init)] }
        plane.append(UInt8(index))
    }
    return ["colors": palette, "runs": encodeRuns(plane)]
}
func libraryError(_ error: Error) -> [String: Any] {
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
func rawTrace(_ input: [String: Any]) -> [String: Any] {
    let rgba = expandPixels(input["pixels"] as! [String: Any]), width = input["width"] as! Int, height = input["height"] as! Int
    var result: [String: Any] = ["id": input["id"]!, "transparentMaskRuns": encodeRuns(stride(from: 3, to: rgba.count, by: 4).map { rgba[$0] == 0 ? UInt8(1) : UInt8(0) })]
    do {
        let scan = try C64ImageImportAnalyzer.scanSourceColors(in: rgba, stoppingAfter: input["scanLimit"] as! Int)
        result["scan"] = ["colors": colorsJSON(scan.colors), "exceededLimit": scan.exceededLimit]
    } catch { result["scan"] = ["error": libraryError(error)] }
    do {
        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba, width: width, height: height)
        let indexed: C64IndexedImage
        switch analysis {
        case .alreadyCanonical(let image): result["status"] = "alreadyCanonical"; indexed = image
        case .needsMapping(let proposal):
            result["status"] = "needsMapping"; result["sourceColors"] = colorsJSON(proposal.sourceColors)
            result["targetIndices"] = proposal.proposedMappings.map { Int($0.targetIndex) }
            result["proposedPalette"] = colorsJSON(proposal.proposedTargetPalette)
            indexed = try proposal.acceptedImage()
            if let revised = input["revisedMappings"] as? [[Int]] {
                do {
                    let mappings = revised.map { C64SourceColorMapping(sourceColor: C64RGBColor(r: UInt8($0[0]), g: UInt8($0[1]), b: UInt8($0[2])), targetIndex: UInt8($0[3])) }
                    let revised = try proposal.indexedImage(applying: mappings)
                    result["revisedIndices"] = encodeRuns(revised.indices)
                    result["revisedPNG_SHA256"] = sha256(try C64IndexedPNGEncoder.encode(revised, transparentPixels: proposal.transparentPixelMask))
                } catch { result["revisedError"] = libraryError(error) }
            }
        }
        result["indices"] = encodeRuns(indexed.indices)
        let mask = stride(from: 3, to: rgba.count, by: 4).map { rgba[$0] == 0 }
        result["indexedPNG_SHA256"] = sha256(try C64IndexedPNGEncoder.encode(indexed, transparentPixels: mask))
    } catch { result["status"] = "failed"; result["error"] = libraryError(error) }
    return result
}
func decodedImage(_ data: Data) -> CIImage? {
    guard let image = NSImage(data: data), let tiff = image.tiffRepresentation else { return nil }
    return CIImage(data: tiff)
}
func rgba(_ image: CIImage) -> [UInt8] {
    let size = image.extent, width = Int(size.width), height = Int(size.height)
    var bytes = [UInt8](repeating: 0, count: width * height * 4)
    CIContext().render(image, toBitmap: &bytes, rowBytes: width * 4, bounds: size, format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
    return bytes
}
func legacyTrace(_ data: Data) -> [String: Any] {
    guard let image = decodedImage(data) else { return ["error": ["code": "unreadableImage"]] }
    let source = extractColors(image), palette = source.count <= 16 ? optimalPaletteAssignment(sourceColors: source) : []
    var result: [String: Any] = ["sourceColors": source.map { [Int($0.r), Int($0.g), Int($0.b)] }]
    if source.count > 16 { result["error"] = ["code": "tooManyColors", "count": source.count]; return result }
    result["proposedPalette"] = palette.map { [Int($0.r), Int($0.g), Int($0.b)] }
    if let remapped = remapImageWithPalette(image, sourceColors: source, targetPalette: palette) { result["previewRGBA"] = encodePixels(rgba(remapped)) }
    if let indexed = canonicalIndexedPixelDataFromPaletteAssignment(image, sourceColors: source, targetPalette: palette) { result["indices"] = encodeRuns(indexed.indices) }
    if let png = indexedPNGDataFromPaletteAssignment(image, sourceColors: source, targetPalette: palette) { result["indexedPNG_SHA256"] = sha256(png) }
    return result
}
func pngTrace(_ input: [String: Any], root: URL) throws -> [String: Any] {
    let data = try Data(contentsOf: root.appendingPathComponent(input["path"] as! String))
    let canonical = isCanonicalC64IndexedPNG(data)
    var result: [String: Any] = ["id": input["id"]!, "canonicalContainerShortcut": canonical, "legacyHelpers": legacyTrace(data)]
    if let format = pngSourceFormat(data) {
        result["metadata"] = ["colorType": Int(format.colorType), "bitDepth": Int(format.bitDepth), "isIndexed": format.isIndexed,
            "palette": format.palette?.map { [Int($0.r), Int($0.g), Int($0.b)] } as Any? ?? NSNull()]
    } else { result["metadata"] = NSNull() }
    do {
        let prepared = try reviewedPreparation(data); result["reviewedPreparation"] = prepared
        result["singleImageRoute"] = canonical ? "canonicalContainerShortcut" : (prepared["usesOnlyCanonicalColors"] as! Bool ? "canonicalDecodedColors" : "review")
        if input["id"] as! String == "binary-truecolor" {
            var edits: [[String: Any]] = []
            for (name, target) in [("occupied", 1), ("unused", 6)] {
                var permutation = Array(0..<16); permutation.swapAt(0, target)
                edits.append(["id": name, "result": try reviewedPreparation(data, permutation: permutation)])
            }
            result["reviewedEdits"] = edits
        }
    } catch {
        result["reviewedPreparation"] = ["error": consumerError(error)]
        result["singleImageRoute"] = canonical ? "canonicalContainerShortcut" : "preparationError"
    }
    return result
}
func editTrace(_ input: [String: Any]) -> [String: Any] {
    var palette = input["workingIndices"] as! [Int], selected: Int? = nil, commits = 0
    let count = input["sourceCount"] as! Int
    // Captured click-commit semantics only; no SwiftUI gesture is exercised.
    for index in input["taps"] as? [Int] ?? [] {
        if let first = selected {
            if first == index { selected = nil }
            else if first >= count && index >= count { selected = index }
            else { palette.swapAt(first, index); selected = nil; commits += 1 }
        } else { selected = index }
    }
    if let drag = input["drag"] as? [Int], drag[0] != drag[1] { palette.swapAt(drag[0], drag[1]); commits += 1 }
    return ["id": input["id"]!, "workingIndices": palette, "selectedIndex": selected.map { $0 as Any } ?? NSNull(), "commitCount": commits]
}
func ciImage(_ pixels: [UInt8], width: Int, height: Int) -> CIImage {
    CIImage(bitmapData: Data(pixels), bytesPerRow: width * 4, size: CGSize(width: width, height: height), format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
}
func phaseTrace(_ input: [String: Any]) -> [String: Any] {
    let width = input["width"] as! Int, height = input["height"] as! Int
    let first = ciImage(expandPixels(input["first"] as! [String: Any]), width: width, height: height)
    let second = ciImage(expandPixels(input["second"] as! [String: Any]), width: input["secondWidth"] as? Int ?? width, height: height)
    var result: [String: Any] = ["id": input["id"]!, "firstEvenColumnIndex": lacedEvenColumnPhaseIndex(first, second).map { $0 as Any } ?? NSNull(),
        "reversedEvenColumnIndex": lacedEvenColumnPhaseIndex(second, first).map { $0 as Any } ?? NSNull()]
    if let combined = lacedIntentImage(evenColumns: first, oddColumns: second) { result["interleavedRGBA"] = encodePixels(rgba(CIImage(cgImage: combined))) }
    else { result["reconstruction"] = "dimensionMismatch" }
    return result
}
func phaseMappingTrace(_ input: [String: Any]) -> [String: Any] {
    let intent = colors(input["intentColors"] as! [[Int]]), targets = input["intentTargetIndices"] as! [Int], phase = colors(input["phaseColors"] as! [[Int]]), proposed = input["phaseProposedIndices"] as! [Int]
    var inherited: [C64RGBColor: Int] = [:]
    for (i,color) in intent.enumerated() { inherited[color] = targets[i] }
    let result = phase.enumerated().map { inherited[$0.element] ?? proposed[$0.offset] }
    return ["id": input["id"]!, "targetIndices": result, "oneToOne": Set(result).count == result.count]
}
func snapshot(root: URL) throws -> [String: Any] {
    let spec = try JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("cases.json"))) as! [String: Any]
    precondition(spec["schemaVersion"] as! Int == 1)
    return ["schemaVersion": 1, "rawCases": (spec["rawCases"] as! [[String: Any]]).map(rawTrace),
        "pngCases": try (spec["pngCases"] as! [[String: Any]]).map { try pngTrace($0, root: root) },
        "sourceOrderCases": try (spec["sourceOrderCases"] as! [[String: Any]]).map { input in
            ["id": input["id"]!, "colors": colorsJSON(sourceOrder(colors(input["colors"] as! [[Int]]), data: try Data(contentsOf: root.appendingPathComponent(input["png"] as! String))))]
        }, "assignmentTieCases": (spec["assignmentTieCases"] as! [[String: Any]]).map { input in
            ["id": input["id"]!, "assignment": hungarianAlgorithm(costMatrix: (input["costs"] as! [[Int]]).map { $0.map(Double.init) })]
        }, "editCases": (spec["editCases"] as! [[String: Any]]).map(editTrace),
        "phaseCases": (spec["phaseCases"] as! [[String: Any]]).map(phaseTrace),
        "phaseMappingCases": (spec["phaseMappingCases"] as! [[String: Any]]).map(phaseMappingTrace)]
}
do {
    guard CommandLine.arguments.count == 4, ["capture", "verify"].contains(CommandLine.arguments[1]) else {
        throw NSError(domain: "Baseline", code: 1, userInfo: [NSLocalizedDescriptionKey: "usage: image-import-baseline capture|verify FIXTURE_DIRECTORY OUTPUT_OR_EXPECTED_JSON"])
    }
    let actual = try JSONSerialization.data(withJSONObject: snapshot(root: URL(fileURLWithPath: CommandLine.arguments[2])), options: [.prettyPrinted, .sortedKeys])
    let path = URL(fileURLWithPath: CommandLine.arguments[3])
    if CommandLine.arguments[1] == "capture" { try (actual + Data([10])).write(to: path); print("Captured baseline: \(path.path)") }
    else {
        let expected = try JSONSerialization.jsonObject(with: Data(contentsOf: path)) as! NSDictionary
        let observed = try JSONSerialization.jsonObject(with: actual) as! NSDictionary
        guard expected == observed else { throw NSError(domain: "Baseline", code: 2, userInfo: [NSLocalizedDescriptionKey: "Captured behavior differs from the frozen baseline; expected data was not rewritten."]) }
        print("Frozen native import baseline matches all cases.")
    }
} catch { fputs("\(error)\n", stderr); exit(1) }
