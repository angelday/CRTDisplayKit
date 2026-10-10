// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import Foundation
import C64DisplayKit

func color(_ value: [String: Any]) -> C64RGBColor { .init(r: UInt8(value["r"] as! Int), g: UInt8(value["g"] as! Int), b: UInt8(value["b"] as! Int)) }
func colors(_ input: [C64RGBColor]) -> [[String: Int]] { input.map { ["r": Int($0.r), "g": Int($0.g), "b": Int($0.b)] } }
func mappings(_ input: [C64SourceColorMapping]) -> [[String: Any]] { input.map { ["sourceColor": colors([$0.sourceColor])[0], "targetIndex": Int($0.targetIndex)] } }
func raster(_ value: [String: Any]) throws -> C64DecodedRGBAImage {
    try C64DecodedRGBAImage(width: value["width"] as! Int, height: value["height"] as! Int,
        rgba: (value["rgba"] as! [Int]).map(UInt8.init), colorSpace: value["colorSpace"] as? String == "deviceRGB" ? .deviceRGB : .sRGB,
        alphaMode: value["alphaMode"] as? String == "premultiplied" ? .premultiplied : .straight)
}
func limits(_ value: [String: Any]?) -> C64ImagePreparationLimits {
    .init(maximumPixelCount: value?["maximumPixelCount"] as? Int ?? 16_777_216, maximumDimension: value?["maximumDimension"] as? Int ?? 16_384)
}
func metadata(_ bytes: [Int]?) throws -> C64PNGMetadata? { try bytes.map { try C64PNGMetadata.read(from: Data($0.map(UInt8.init))) } }
func metadataTrace(_ value: C64PNGMetadata?) -> Any {
    guard let v = value else { return NSNull() }
    return ["width": v.width, "height": v.height, "bitDepth": Int(v.bitDepth), "colorType": Int(v.colorType.rawValue),
        "interlaceMethod": Int(v.interlaceMethod), "palette": v.palette.map(colors) as Any? ?? NSNull(),
        "transparencyBytes": v.transparencyBytes?.map(Int.init) as Any? ?? NSNull(), "isIndexed": v.isIndexed,
        "paletteEntryCount": v.paletteEntryCount as Any? ?? NSNull(), "indexedPaletteAlpha": v.indexedPaletteAlpha?.map(Int.init) as Any? ?? NSNull(),
        "hasPartialPaletteTransparency": v.hasPartialPaletteTransparency,
        "canonicalPaletteLayout": v.canonicalPaletteLayout.map { $0 == .sixteenColors ? "sixteenColors" : "sixteenColorsAndTransparency" } as Any? ?? NSNull(),
        "declaresCanonicalC64Palette": v.declaresCanonicalC64Palette] as [String: Any]
}
func acceptedTrace(_ a: C64AcceptedImageImport) throws -> [String: Any] {
    ["sourceColors": colors(a.sourceColors), "acceptedMappings": mappings(a.acceptedMappings),
     "width": a.sourceImage.width, "height": a.sourceImage.height, "sourceRGBA": a.sourceImage.rgba.map(Int.init),
     "colorSpace": a.sourceImage.colorSpace == .sRGB ? "sRGB" : "deviceRGB", "alphaMode": a.sourceImage.alphaMode == .straight ? "straight" : "premultiplied",
     "indices": a.indexedImage.indices.map(Int.init), "mask": a.transparentPixelMask.map { $0 ? 1 : 0 }, "hasTransparency": a.hasTransparency,
     "used": a.usedCanonicalIndices.map(Int.init), "unused": a.unusedCanonicalIndices.map(Int.init), "preview": try a.canonicalPreview().rgba.map(Int.init)]
}
func edit(_ commands: [[String: Any]], _ state: inout C64PaletteMappingState) throws {
    for op in commands {
        switch op["op"] as! String {
        case "assign": try state.assign(op["color"].map { color($0 as! [String: Any]) } ?? state.sourceColors[op["sourceIndex"] as! Int], to: UInt8(op["targetIndex"] as! Int))
        case "swap": try state.swap(state.sourceColors[op["first"] as! Int], with: state.sourceColors[op["second"] as! Int])
        case "reset": state.resetToInitialMappings()
        case "replace": try state.replaceMappings(state.sourceColors.enumerated().map { .init(sourceColor: $0.element, targetIndex: UInt8((op["targets"] as! [Int])[$0.offset])) })
        default: fatalError("Unknown verification edit")
        }
    }
}
func prepare(_ value: [String: Any], bytes: [Int]? = nil, options: [String: Any] = [:]) throws -> C64PreparedImageImport {
    try C64ImageImportPreparation.prepare(raster(value), metadata: metadata(bytes),
        diagnosticColorLimit: options["diagnosticColorLimit"] as? Int ?? 256, limits: limits(options["limits"] as? [String: Any]))
}
func execute(_ input: [String: Any]) throws -> [String: Any] {
    switch input["type"] as! String {
    case "mapping":
        var state = try C64PaletteMappingState(sourceColors: (input["sourceColors"] as! [[String: Any]]).map(color),
            mappings: (input["mappings"] as! [[String: Any]]).map { .init(sourceColor: color($0["sourceColor"] as! [String: Any]), targetIndex: UInt8($0["targetIndex"] as! Int)) })
        try edit(input["edits"] as? [[String: Any]] ?? [], &state)
        return ["sourceColors": colors(state.sourceColors), "mappings": mappings(state.mappings), "row": state.targetPaletteIndices.map(Int.init)]
    case "metadata": return ["metadata": try metadataTrace(metadata(input["metadataBytes"] as? [Int]))]
    case "scan":
        let result = try C64ImageImportAnalyzer.scanSourceColors(in: (input["rgba"] as! [Int]).map(UInt8.init), stoppingAfter: input["limit"] as! Int)
        return ["colors": colors(result.colors), "exceededLimit": result.exceededLimit]
    case "ordering": return ["colors": colors(C64SourcePaletteOrdering.orderedColors((input["colors"] as! [[String: Any]]).map(color), metadata: try metadata(input["metadataBytes"] as? [Int])))]
    case "alignment":
        let first = try raster(input["first"] as! [String: Any]), second = try raster(input["second"] as! [String: Any])
        var result: [String: Any] = ["evenIndex": C64RelatedPhasePreparation.evenColumnPhaseIndex(first, second) as Any? ?? NSNull(),
            "reversedEvenIndex": C64RelatedPhasePreparation.evenColumnPhaseIndex(second, first) as Any? ?? NSNull(),
            "firstBias": C64RelatedPhasePreparation.evenColumnPairingBias(first) as Any? ?? NSNull(), "secondBias": C64RelatedPhasePreparation.evenColumnPairingBias(second) as Any? ?? NSNull()]
        do { result["rgba"] = try C64RelatedPhasePreparation.reconstructIntent(evenColumns: first, oddColumns: second).rgba.map(Int.init) }
        catch { result["reconstructionError"] = errorTrace(error) }
        return result
    case "phase":
        let pair = try C64RelatedPhasePreparation.prepare(phaseA: prepare(input["phaseA"] as! [String: Any]), phaseB: prepare(input["phaseB"] as! [String: Any]),
            evenColumnPhase: input["evenColumnPhase"] as? String == "phaseA" ? .phaseA : .phaseB, limits: limits(input["limits"] as? [String: Any]))
        var state = try pair.intent.makeMappingState()
        try edit(input["edits"] as? [[String: Any]] ?? [], &state)
        let result = try pair.accept(using: state)
        return ["intent": try acceptedTrace(result.intent), "phaseA": try acceptedTrace(result.phaseA), "phaseB": try acceptedTrace(result.phaseB),
            "sharedMappings": mappings(result.sharedMappings), "phaseOnlyMappings": mappings(result.phaseOnlyMappings), "phaseOnlyColors": colors(pair.phaseOnlyColors),
            "row": state.targetPaletteIndices.map(Int.init), "evenColumnPhase": result.evenColumnPhase == .phaseA ? "phaseA" : "phaseB"]
    default:
        let prepared = try prepare(input["image"] as! [String: Any], bytes: input["metadataBytes"] as? [Int], options: input)
        var state = try prepared.makeMappingState()
        let initial = try prepared.accept()
        try edit(input["edits"] as? [[String: Any]] ?? [], &state)
        let accepted: C64AcceptedImageImport
        if let supplied = input["explicitMappings"] as? [[String: Any]] {
            accepted = try prepared.accept(mappings: supplied.map { .init(sourceColor: color($0["sourceColor"] as! [String: Any]), targetIndex: UInt8($0["targetIndex"] as! Int)) })
        } else { accepted = try prepared.accept(using: state) }
        return ["status": prepared.status == .alreadyCanonical ? "alreadyCanonical" : "needsMapping", "sourceColors": colors(prepared.sourceColors),
            "proposedMappings": mappings(prepared.mappingProposal.proposedMappings), "row": state.targetPaletteIndices.map(Int.init),
            "mappings": mappings(state.mappings), "metadata": metadataTrace(prepared.pngMetadata), "initial": try acceptedTrace(initial), "accepted": try acceptedTrace(accepted)]
    }
}
func errorTrace(_ error: Error) -> [String: Any] {
    func result(_ domain: String, _ code: String, _ details: [String: Any] = [:]) -> [String: Any] { ["domain": domain, "code": code, "details": details] }
    switch error {
    case C64ImagePreparationError.invalidDimensions(let w, let h): return result("preparation", "invalidDimensions", ["width": w, "height": h])
    case C64ImagePreparationError.dimensionOverflow(let w, let h): return result("preparation", "dimensionOverflow", ["width": w, "height": h])
    case C64ImagePreparationError.invalidRGBACount(let e, let a): return result("preparation", "invalidRGBACount", ["expected": e, "actual": a])
    case C64ImagePreparationError.invalidLimits: return result("preparation", "invalidLimits")
    case C64ImagePreparationError.imageTooLarge(let w, let h, let pixels, let dimension): return result("preparation", "imageTooLarge", ["width": w, "height": h, "maximumPixelCount": pixels, "maximumDimension": dimension])
    case C64ImagePreparationError.invalidDiagnosticColorLimit(let v): return result("preparation", "invalidDiagnosticColorLimit", ["limit": v])
    case C64ImagePreparationError.noVisiblePixels: return result("preparation", "noVisiblePixels")
    case C64ImagePreparationError.partiallyTransparentPixel(let a): return result("preparation", "partiallyTransparentPixel", ["alpha": Int(a)])
    case C64ImagePreparationError.invalidPremultipliedPixel(let o): return result("preparation", "invalidPremultipliedPixel", ["offset": o])
    case C64ImagePreparationError.tooManyColors(let c, let m):
        let count: [String: Any]; switch c { case .exact(let v): count = ["kind": "exact", "value": v]; case .exceeds(let v): count = ["kind": "exceeds", "value": v] }
        return result("preparation", "tooManyColors", ["count": count, "maximum": m])
    case C64ImageImportError.tooManyColors(let c, let m): return result("mapping", "tooManyColors", ["count": c, "maximum": m])
    case C64ImageImportError.noPixels: return result("mapping", "noPixels")
    case C64ImageImportError.invalidRGBACount(let e, let a): return result("mapping", "invalidRGBACount", ["expected": e, "actual": a])
    case C64ImageImportError.partiallyTransparentPixel(let a): return result("mapping", "partiallyTransparentPixel", ["alpha": Int(a)])
    case C64ImageImportError.missingSourceColor(let c): return result("mapping", "missingSourceColor", ["sourceColor": colors([c])[0]])
    case C64ImageImportError.duplicateSourceColor(let c): return result("mapping", "duplicateSourceColor", ["sourceColor": colors([c])[0]])
    case C64ImageImportError.duplicateTargetIndex(let i): return result("mapping", "duplicateTargetIndex", ["targetIndex": Int(i)])
    case C64ImageImportError.invalidTargetIndex(let i): return result("mapping", "invalidTargetIndex", ["targetIndex": Int(i)])
    case C64RelatedPhaseError.mismatchedDimensions: return result("relatedPhase", "mismatchedDimensions")
    case C64RelatedPhaseError.incompatiblePixelFormat: return result("relatedPhase", "incompatiblePixelFormat")
    case C64RelatedPhaseError.tooManySourceColors(let c, let m): return result("relatedPhase", "tooManySourceColors", ["count": c, "maximum": m])
    case C64PNGMetadataError.invalidSignature: return result("pngMetadata", "invalidSignature")
    case C64PNGMetadataError.truncatedChunk: return result("pngMetadata", "truncatedChunk")
    case C64PNGMetadataError.invalidHeader: return result("pngMetadata", "invalidHeader")
    case C64PNGMetadataError.invalidPalette: return result("pngMetadata", "invalidPalette")
    case C64PNGMetadataError.invalidTransparency: return result("pngMetadata", "invalidTransparency")
    case C64PNGMetadataError.invalidChunkType: return result("pngMetadata", "invalidChunkType")
    case C64PNGMetadataError.invalidChunkOrder(let c): return result("pngMetadata", "invalidChunkOrder", ["chunk": c])
    case C64PNGMetadataError.invalidChunkChecksum(let c): return result("pngMetadata", "invalidChunkChecksum", ["chunk": c])
    case C64PNGMetadataError.unsupportedCriticalChunk(let c): return result("pngMetadata", "unsupportedCriticalChunk", ["chunk": c])
    case C64PNGMetadataError.missingImageData: return result("pngMetadata", "missingImageData")
    case C64PNGMetadataError.missingEnd: return result("pngMetadata", "missingEnd")
    default: fatalError("Unmodeled verification error: \(error)")
    }
}
@main struct Main {
    static func main() throws {
        let args = CommandLine.arguments
        if args[1] == "decode" {
            let root = URL(fileURLWithPath: args[2]), inputs = try JSONSerialization.jsonObject(with: Data(contentsOf: root.appendingPathComponent("cases.json"))) as! [String: Any]
            var decoded: [[String: Any]] = []
            for input in inputs["pngCases"] as! [[String: Any]] {
                let bytes = try Data(contentsOf: root.appendingPathComponent(input["path"] as! String))
                guard let prepared = try? C64ImageImportPreparation.prepare(data: bytes) else { continue }
                decoded.append(["id": input["id"]!, "width": prepared.sourceImage.width, "height": prepared.sourceImage.height,
                    "rgba": prepared.sourceImage.rgba.map(Int.init), "colorSpace": "deviceRGB", "alphaMode": "premultiplied", "metadataBytes": bytes.map(Int.init)])
            }
            try JSONSerialization.data(withJSONObject: decoded, options: [.sortedKeys]).write(to: URL(fileURLWithPath: args[3])); return
        }
        let input = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: args[1]))) as! [String: Any]
        let results = (input["cases"] as! [[String: Any]]).map { item -> [String: Any] in
            do { return ["id": item["id"]!, "result": try execute(item)] }
            catch { return ["id": item["id"]!, "error": errorTrace(error)] }
        }
        let report: [String: Any] = ["schemaVersion": 1, "cases": results]
        let data = try JSONSerialization.data(withJSONObject: report, options: [.sortedKeys])
        try data.write(to: URL(fileURLWithPath: args[2]))
        print("Native public import oracle wrote \(results.count) observations.")
    }
}
