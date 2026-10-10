// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Test-only capture of supplied native helpers; no production import path is replaced.

import Foundation
import AppKit
import CoreImage
import C64DisplayKit
nonisolated private func c64Tuple(_ color: C64RGBColor) -> (r: UInt8, g: UInt8, b: UInt8) {
    (r: color.r, g: color.g, b: color.b)
}

private enum PendingImageImportError: LocalizedError {
    case unreadableImage
    case partialTransparency
    /// - Parameter count: nil when the image ran past the counting limit, where
    ///   the exact figure costs a full pass over the pixels and reads as noise.
    case tooManyColors(count: Int?)

    /// Naming the specific problem beats a generic heading, since the heading is
    /// the part of an alert that actually gets read.
    var promptTitle: String {
        switch self {
        case .unreadableImage:
            return "Unreadable Image"
        case .partialTransparency:
            return "Partial Transparency"
        case .tooManyColors:
            return "Too Many Colors"
        }
    }

    var errorDescription: String? {
        switch self {
        case .unreadableImage:
            return "The selected image could not be read."
        case .partialTransparency:
            return "This image uses partial transparency. C64 imports support fully opaque or fully transparent pixels only."
        case .tooManyColors(let count):
            return tooManyColorsMessage(count: count)
        }
    }
}


private struct PendingImageImport: Identifiable {
    nonisolated fileprivate struct RenderedRGBA {
        let width: Int
        let height: Int
        let bytes: [UInt8]
    }

    let id = UUID()
    let data: Data
    let sourceURL: URL?
    let image: NSImage
    let ciImage: CIImage
    let canonicalPreviewImage: NSImage?
    let displayName: String
    let resolutionLabel: String
    /// What the file says it is, or nil for a source that does not say. Only
    /// PNG is read here, which is what the import is given: C64GFX downloads,
    /// VICE captures, and the app's own exports are all PNG.
    let sourceFormatLabel: String?
    let carriesSourcePalette: Bool
    /// How many entries the source's palette declares, when it declares one.
    /// Not the same number as `colorCount`, which is how many the artwork
    /// reaches - a file can carry sixteen entries and draw with eleven.
    let sourcePaletteEntryCount: Int?
    let suggestedPNGFilename: String
    let pixelSize: CGSize
    let extractedColors: [C64RGBColor]
    let proposedPalette: [C64RGBColor]
    let colorCount: Int
    let canPreviewCanonicalMapping: Bool
    let hasTransparency: Bool
    private let mappingProposal: C64PaletteMappingProposal?

    var sourceColorTuples: [(r: UInt8, g: UInt8, b: UInt8)] {
        extractedColors.map(c64Tuple)
    }

    /// True when every opaque color in the image is already a canonical C64
    /// color, whatever container the image arrived in. Transparent pixels are
    /// absent from `extractedColors`, so they neither add a color nor block this.
    var usesOnlyCanonicalColors: Bool {
        guard !extractedColors.isEmpty else { return false }
        let canonicalColors = Set(C64ImageImportAnalyzer.canonicalPalette)
        return extractedColors.allSatisfy(canonicalColors.contains)
    }

    // Detached import preparation creates these images locally. After it
    // returns, the main actor owns review and preview access to this value.
    nonisolated init(data: Data, sourceURL: URL?) throws {
        guard let image = NSImage(data: data) else { throw PendingImageImportError.unreadableImage }
        guard let tiff = image.tiffRepresentation,
              let ciImage = CIImage(data: tiff) else { throw PendingImageImportError.unreadableImage }

        self.data = data
        self.sourceURL = sourceURL
        self.image = image
        self.ciImage = ciImage
        self.displayName = sourceURL?.lastPathComponent ?? "Dropped image"
        self.suggestedPNGFilename = Self.suggestedPNGFilename(from: sourceURL)

        let sourceFormat = pngSourceFormat(data)
        self.sourceFormatLabel = sourceFormat?.displayName
        self.carriesSourcePalette = sourceFormat?.isIndexed == true
        self.sourcePaletteEntryCount = sourceFormat.flatMap { $0.isIndexed ? $0.palette?.count : nil }

        var proposedRect = CGRect(origin: .zero, size: image.size)
        if let cgImage = image.cgImage(forProposedRect: &proposedRect, context: nil, hints: nil) {
            self.resolutionLabel = "\(cgImage.width)×\(cgImage.height)"
            self.pixelSize = CGSize(width: CGFloat(cgImage.width), height: CGFloat(cgImage.height))
        } else {
            self.resolutionLabel = "\(Int(image.size.width))×\(Int(image.size.height))"
            self.pixelSize = image.size
        }

        let importMapping: (sourceColors: [C64RGBColor], proposedPalette: [C64RGBColor], proposal: C64PaletteMappingProposal?)
        do {
            importMapping = try Self.displayKitImportMapping(from: ciImage, sourceData: data)
        } catch let problem as PendingImageImportError {
            // Already a diagnosis rather than a raw failure - the color-count
            // rejection arrives this way - so it passes through instead of
            // being flattened into "could not be read" by the catch-all below.
            throw problem
        } catch C64ImageImportError.partiallyTransparentPixel {
            throw PendingImageImportError.partialTransparency
        } catch {
            throw PendingImageImportError.unreadableImage
        }
        let colors = importMapping.sourceColors
        let palette = colors.count <= C64ImageImportAnalyzer.maximumSourceColors ? importMapping.proposedPalette : []
        self.extractedColors = colors
        self.proposedPalette = palette
        self.colorCount = colors.count
        self.mappingProposal = importMapping.proposal
        self.hasTransparency = importMapping.proposal?.hasTransparency ?? false

        if colors.count <= 16 {
            if let remappedImage = remapImageWithPalette(ciImage, sourceColors: colors.map(c64Tuple), targetPalette: palette.map(c64Tuple)) {
                let remappedRep = NSCIImageRep(ciImage: remappedImage)
                let remappedNSImage = NSImage(size: remappedRep.size)
                remappedNSImage.addRepresentation(remappedRep)
                self.canonicalPreviewImage = remappedNSImage
                self.canPreviewCanonicalMapping = true
            } else {
                self.canonicalPreviewImage = nil
                self.canPreviewCanonicalMapping = false
            }
        } else {
            self.canonicalPreviewImage = nil
            self.canPreviewCanonicalMapping = false
        }
    }

    func canonicalPreviewImage(with palette: [C64RGBColor]) -> NSImage? {
        guard colorCount <= 16,
              palette.count >= extractedColors.count,
              let remappedImage = remapImageWithPalette(ciImage,
                                                        sourceColors: extractedColors.map(c64Tuple),
                                                        targetPalette: palette.map(c64Tuple)) else {
            return nil
        }

        let remappedRep = NSCIImageRep(ciImage: remappedImage)
        let remappedNSImage = NSImage(size: remappedRep.size)
        remappedNSImage.addRepresentation(remappedRep)
        return remappedNSImage
    }

    func indexedPNGData(with palette: [C64RGBColor]) -> Data? {
        guard let indexedImage = indexedImage(with: palette),
              let mappingProposal else { return nil }
        return try? C64IndexedPNGEncoder.encode(indexedImage,
                                                 transparentPixels: mappingProposal.transparentPixelMask)
    }

    func indexedImage(with palette: [C64RGBColor]) -> C64IndexedImage? {
        guard colorCount <= C64ImageImportAnalyzer.maximumSourceColors,
              palette.count >= extractedColors.count,
              let mappingProposal else {
            return nil
        }

        let canonicalIndexByColor = Dictionary(uniqueKeysWithValues: C64ImageImportAnalyzer.canonicalPalette.enumerated().map { index, color in
            (color, UInt8(index))
        })

        var mappings: [C64SourceColorMapping] = []
        mappings.reserveCapacity(mappingProposal.sourceColors.count)
        for (sourceIndex, sourceColor) in mappingProposal.sourceColors.enumerated() {
            guard let targetIndex = canonicalIndexByColor[palette[sourceIndex]] else {
                return nil
            }
            mappings.append(C64SourceColorMapping(sourceColor: sourceColor,
                                                  targetIndex: targetIndex))
        }

        return try? mappingProposal.indexedImage(applying: mappings)
    }

    nonisolated private static func displayKitImportMapping(from image: CIImage,
                                                sourceData: Data) throws -> (sourceColors: [C64RGBColor], proposedPalette: [C64RGBColor], proposal: C64PaletteMappingProposal?) {
        guard let rendered = renderedRGBA(from: image) else {
            throw PendingImageImportError.unreadableImage
        }

        do {
            // Over the limit the import stops here rather than opening a review
            // that has nothing to review: every mapping the sheet exists to
            // propose or edit assigns one source color to one canonical index,
            // and there are not enough indices to go around. Fully transparent
            // pixels never reached this count, so they cost nothing.
            let scan = try C64ImageImportAnalyzer.scanSourceColors(in: rendered.bytes,
                                                                   stoppingAfter: countedSourceColorLimit)
            guard !scan.exceededLimit else {
                throw PendingImageImportError.tooManyColors(count: nil)
            }
            guard scan.colors.count <= C64ImageImportAnalyzer.maximumSourceColors else {
                throw PendingImageImportError.tooManyColors(count: scan.colors.count)
            }

            // Taken in the order the scan met them, which is the order they are
            // shown in. `scanSourceColors` walks `rendered.bytes` from its first
            // pixel, and `renderedRGBA` writes that buffer top row first, so the
            // first swatch is the color of the artwork's top left pixel.
            let sourceColors = sourcePaletteOrder(for: scan.colors, sourceData: sourceData)

            let proposal = C64PaletteMappingProposal(width: rendered.width,
                                                     height: rendered.height,
                                                     rgba: rendered.bytes,
                                                     sourceColors: sourceColors,
                                                     proposedMappings: C64ImageImportAnalyzer.proposedMappings(for: sourceColors))
            return (sourceColors,
                    proposal.proposedTargetPalette,
                    proposal)
        } catch C64ImageImportError.noPixels {
            return ([], [], nil)
        }
    }

    /// Puts the decoded colors back into the order the source file states, when
    /// it states one. An indexed PNG names its own order in `PLTE`, and decoding
    /// to RGBA is what loses it.
    ///
    /// A truecolor PNG states nothing - a color per pixel and no palette at all
    /// - so there is nothing to restore and `sourceColors` arrives in the order
    /// the scan met the colors, which is what it keeps. That is the common case
    /// rather than the corner one: VICE screen captures are RGBA, and so is most
    /// of the C64 artwork that reaches the import.
    ///
    /// Encounter order is not an arrangement and is not meant to read as one.
    /// The row this feeds is labelled the original order, and for a truecolor
    /// file the honest answer to "what order were these in" is that there was
    /// none - so the row shows the accident of which pixel came first rather
    /// than a tidy ramp the app invented, which looked like a property of the
    /// file and was not. Nothing is lost by dropping the ramp: the row a reader
    /// compares this against is the remapped one, and that is in canonical C64
    /// index order, so lightness was never the axis either row was read on.
    ///
    /// Anything the palette does not account for keeps its incoming position at
    /// the end, so a file whose palette entries no longer match the decoded
    /// pixels degrades to the order it would have had rather than dropping a
    /// color.
    nonisolated fileprivate static func sourcePaletteOrder(for sourceColors: [C64RGBColor],
                                           sourceData: Data) -> [C64RGBColor] {
        guard let paletteOrder = indexedPNGPaletteOrder(sourceData) else { return sourceColors }

        var unplaced = sourceColors
        var ordered = [C64RGBColor]()
        for entry in paletteOrder {
            let entryColor = C64RGBColor(r: entry.r, g: entry.g, b: entry.b)
            guard let nearest = unplaced.indices.min(by: { lhs, rhs in
                squaredDistance(unplaced[lhs], entryColor) < squaredDistance(unplaced[rhs], entryColor)
            }), squaredDistance(unplaced[nearest], entryColor) <= paletteEntryMatchDistance else {
                continue
            }
            ordered.append(unplaced.remove(at: nearest))
        }
        return ordered + unplaced
    }

    /// How far a decoded color may sit from the palette entry it came from and
    /// still be taken for that entry, as a squared RGB distance.
    ///
    /// An exact match was the obvious rule and finds almost nothing: decoding an
    /// indexed PNG through `NSImage` and Core Image moves values by about one
    /// level - measured at exactly 1 on four of seven entries in a synthetic
    /// file, where the same seven colors written as truecolor survived
    /// untouched - so most entries missed and the palette order was quietly
    /// dropped for the scan order it was meant to replace. Four levels per
    /// channel is far more slack than that drift needs and far less than it
    /// takes to reach a neighbor: the closest pair in the C64 palette, gray and
    /// light gray, are 55 levels apart on every channel.
    nonisolated private static let paletteEntryMatchDistance = 3 * 4 * 4

    nonisolated private static func squaredDistance(_ lhs: C64RGBColor, _ rhs: C64RGBColor) -> Int {
        let deltaRed = Int(lhs.r) - Int(rhs.r)
        let deltaGreen = Int(lhs.g) - Int(rhs.g)
        let deltaBlue = Int(lhs.b) - Int(rhs.b)
        return deltaRed * deltaRed + deltaGreen * deltaGreen + deltaBlue * deltaBlue
    }

    nonisolated fileprivate static func renderedRGBA(from image: CIImage) -> RenderedRGBA? {
        let extent = image.extent
        guard extent.width > 0, extent.height > 0 else { return nil }

        let width = Int(extent.width)
        let height = Int(extent.height)
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        let context = CIContext()
        context.render(image,
                       toBitmap: &bytes,
                       rowBytes: width * 4,
                       bounds: extent,
                       format: .RGBA8,
                       colorSpace: CGColorSpaceCreateDeviceRGB())

        return RenderedRGBA(width: width,
                            height: height,
                            bytes: bytes)
    }

    nonisolated private static func suggestedPNGFilename(from sourceURL: URL?) -> String {
        let invalidCharacters = CharacterSet(charactersIn: "/:\\?%*|\"<>")
        let basename = sourceURL?
            .deletingPathExtension()
            .lastPathComponent
            .components(separatedBy: invalidCharacters)
            .joined(separator: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        guard let basename, !basename.isEmpty else {
            return "c64-indexed.png"
        }

        return "\(basename)-c64-indexed.png"
    }
}


// Accessors are test-only and leave the captured private implementations intact.
func reviewedPreparation(_ data: Data, permutation: [Int]? = nil) throws -> [String: Any] {
    let value = try PendingImageImport(data: data, sourceURL: nil)
    let rgba = PendingImageImport.renderedRGBA(from: value.ciImage)!
    let palette = permutation.map { order in order.map { value.proposedPalette[$0] } } ?? value.proposedPalette
    var result: [String: Any] = ["width": rgba.width, "height": rgba.height,
        "decodedRGBA": encodePixels(rgba.bytes), "sourceColors": colorsJSON(value.extractedColors),
        "proposedPalette": colorsJSON(value.proposedPalette), "colorCount": value.colorCount,
        "usesOnlyCanonicalColors": value.usesOnlyCanonicalColors, "hasTransparency": value.hasTransparency,
        "canPreview": value.canPreviewCanonicalMapping]
    if let indexed = value.indexedImage(with: palette) {
        result["indices"] = encodeRuns(indexed.indices)
        result["indexedPNG_SHA256"] = sha256(value.indexedPNGData(with: palette)!)
    }
    let preview = permutation == nil ? value.canonicalPreviewImage : value.canonicalPreviewImage(with: palette)
    if let preview, let tiff = preview.tiffRepresentation,
       let ci = CIImage(data: tiff), let pixels = PendingImageImport.renderedRGBA(from: ci) {
        result["previewRGBA"] = encodePixels(pixels.bytes)
    }
    return result
}
func sourceOrder(_ colors: [C64RGBColor], data: Data) -> [C64RGBColor] {
    PendingImageImport.sourcePaletteOrder(for: colors, sourceData: data)
}
func consumerError(_ error: Error) -> [String: Any] {
    switch error {
    case PendingImageImportError.unreadableImage: return ["code": "unreadableImage"]
    case PendingImageImportError.partialTransparency: return ["code": "partialTransparency"]
    case PendingImageImportError.tooManyColors(let count): return ["code": "tooManyColors", "count": count.map { $0 as Any } ?? NSNull()]
    default: return ["code": "unexpected", "description": String(describing: error)]
    }
}
