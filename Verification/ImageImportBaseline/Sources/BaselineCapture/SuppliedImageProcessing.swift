// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Test-only capture of supplied native helpers; no production import path is replaced.

//
//  ImageProcessing.swift
//  c64 shader
//
//  Image color extraction and palette remapping
//

import Foundation
import CoreImage
import AppKit
import ImageIO
import UniformTypeIdentifiers
import C64DisplayKit

// MARK: - Canonical Indexed PNG Detection

/// Recognizes a PNG that already carries the canonical C64 palette, so it can
/// load directly instead of going through Review Color Indexing. This reads the
/// palette out of the file without decoding it; an image that carries the
/// canonical colors without carrying a canonical palette is recognized later,
/// from the decoded color set, and loads directly just the same.
///
/// Two palette shapes qualify, matching what `C64IndexedPNGEncoder` writes:
/// the 16 canonical colors on their own, and those 16 plus the reserved
/// transparent entry at index 16 that the encoder adds for binary transparency.
/// The reserved form must prove itself with a `tRNS` chunk that marks only that
/// entry transparent; without one a 17th palette entry is simply a 17th color.
func isCanonicalC64IndexedPNG(_ data: Data) -> Bool {
    let bytes = [UInt8](data)
    let pngSignature: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
    guard bytes.count >= pngSignature.count,
          Array(bytes.prefix(pngSignature.count)) == pngSignature else {
        return false
    }

    var offset = pngSignature.count
    var isIndexedPNG = false
    var palette: [(r: UInt8, g: UInt8, b: UInt8)]?
    var transparency: [UInt8]?

    while offset + 12 <= bytes.count {
        guard let chunkLength = pngChunkLength(in: bytes, at: offset) else { return false }
        let chunkTypeStart = offset + 4
        let chunkDataStart = offset + 8
        let chunkDataEnd = chunkDataStart + chunkLength.length
        let nextChunkOffset = chunkDataEnd + 4

        guard chunkLength.isValid,
              chunkDataEnd <= bytes.count,
              nextChunkOffset <= bytes.count else {
            return false
        }

        let chunkType = String(decoding: bytes[chunkTypeStart..<chunkDataStart], as: UTF8.self)

        switch chunkType {
        case "IHDR":
            guard chunkLength.length == 13 else { return false }
            let bitDepth = bytes[chunkDataStart + 8]
            let colorType = bytes[chunkDataStart + 9]
            isIndexedPNG = colorType == 3 && [1, 2, 4, 8].contains(bitDepth)

        case "PLTE":
            let entryCount = chunkLength.length / 3
            guard chunkLength.length % 3 == 0,
                  entryCount == c64Palette.count || entryCount == c64Palette.count + 1 else {
                return false
            }
            var colors: [(r: UInt8, g: UInt8, b: UInt8)] = []
            colors.reserveCapacity(entryCount)
            for colorOffset in stride(from: chunkDataStart, to: chunkDataEnd, by: 3) {
                colors.append((r: bytes[colorOffset],
                               g: bytes[colorOffset + 1],
                               b: bytes[colorOffset + 2]))
            }
            palette = colors

        case "tRNS":
            transparency = Array(bytes[chunkDataStart..<chunkDataEnd])

        case "IDAT", "IEND":
            break

        default:
            break
        }

        if chunkType == "IEND" {
            break
        }

        offset = nextChunkOffset
    }

    guard isIndexedPNG, let palette else { return false }

    let carriesCanonicalPalette = zip(palette.prefix(c64Palette.count), c64Palette)
        .allSatisfy { candidate, canonical in
            candidate.r == canonical.r &&
            candidate.g == canonical.g &&
            candidate.b == canonical.b
        }
    guard carriesCanonicalPalette else { return false }

    // Plain 16-color canonical image. Any tRNS here belongs to a canonical
    // entry rather than a reserved one, and its transparency survives the
    // direct load through the decoded alpha channel, so it is left alone.
    guard palette.count == c64Palette.count + 1 else { return true }

    // Reserved-entry form: index 16 must be the only transparent entry.
    guard let transparency, transparency.count == palette.count else { return false }
    return transparency.prefix(c64Palette.count).allSatisfy { $0 == 255 }
        && transparency[c64Palette.count] == 0
}

/// What a PNG declares itself to be, read out of its header rather than out of
/// a decoded bitmap.
///
/// The decoder cannot answer this. Everything arrives back from `NSImage` as
/// RGBA, so by then an indexed file is indistinguishable from a truecolor one
/// that happens to use few colors - and the palette that told them apart is
/// gone with it.
nonisolated struct PNGSourceFormat: Sendable {
    let colorType: UInt8
    let bitDepth: UInt8
    /// The `PLTE` entries in file order, present only when the file carries one.
    let palette: [(r: UInt8, g: UInt8, b: UInt8)]?

    var isIndexed: Bool { colorType == 3 }

    /// The format in PNG's own vocabulary, for showing to a reader.
    var displayName: String {
        switch colorType {
        case 0: return "Grayscale"
        case 2: return "RGB"
        case 3: return "Indexed"
        case 4: return "Grayscale + alpha"
        case 6: return "RGBA"
        default: return "Unknown"
        }
    }
}

/// How many distinct colors are worth counting before the answer stops being a
/// number and becomes "far too many".
///
/// Sixteen times the limit being enforced. High enough that an image which
/// nearly fits still gets a real figure to work from, low enough that a
/// photograph is refused after a few hundred pixels rather than a few million.
nonisolated let countedSourceColorLimit = 256

/// Why an image was refused for having too many colors, in one wording both
/// import routes share - a drop that goes through the review sheet, and one that
/// loads directly - so a single condition does not get two explanations
/// depending on which way the artwork arrived.
///
/// How much it says depends on how close the image came. Near the limit the
/// image is plausibly someone's artwork and what to do about it is worth a line;
/// past the counting limit there is nothing to advise and the sentence stops.
///
/// Deliberately says nothing about the file's format. Naming a lossy source and
/// pointing it at PNG was tried and is wrong: re-saving a lossy file losslessly
/// keeps every color the encoder added, so the advice fails exactly as the
/// import did. Only the original artwork would have helped, and this app has no
/// way to know whether one still exists.
///
/// - Parameter count: nil when counting stopped at `countedSourceColorLimit`,
///   which is how a photograph arrives here.
func tooManyColorsMessage(count: Int?) -> String {
    // Nothing useful follows this. A picture with hundreds of thousands of
    // colors was never C64 artwork, and telling whoever dropped a holiday snap
    // to reduce its palette answers a question they were not asking.
    guard let count else {
        return "This image uses far more than the 16 colors a Commodore 64 can show."
    }

    return """
    This image uses \(count) colors. A Commodore 64 image can use at most 16. Reduce the palette to 16 colors or \
    fewer and import it again. Fully transparent pixels are not counted.
    """
}

/// The palette an indexed PNG carries, in the file's own order.
///
/// This is the one place a source image states a palette order outright, so it
/// is the order the import shows rather than one derived from the decoded
/// pixels. Returns nil for anything else - a truecolor PNG, or another format
/// entirely - where no such order exists and the arrangement the analyzer made
/// is all there is.
///
/// Entries are returned whole, including any the image never uses; the caller
/// keeps the ones its color set actually contains.
nonisolated func indexedPNGPaletteOrder(_ data: Data) -> [(r: UInt8, g: UInt8, b: UInt8)]? {
    guard let format = pngSourceFormat(data), format.isIndexed else { return nil }
    return format.palette
}

nonisolated func pngSourceFormat(_ data: Data) -> PNGSourceFormat? {
    let bytes = [UInt8](data)
    let pngSignature: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
    guard bytes.count >= pngSignature.count,
          Array(bytes.prefix(pngSignature.count)) == pngSignature else {
        return nil
    }

    var offset = pngSignature.count
    var colorType: UInt8?
    var bitDepth: UInt8 = 0
    var palette: [(r: UInt8, g: UInt8, b: UInt8)]?

    while offset + 12 <= bytes.count {
        guard let chunkLength = pngChunkLength(in: bytes, at: offset) else { return nil }
        let chunkTypeStart = offset + 4
        let chunkDataStart = offset + 8
        let chunkDataEnd = chunkDataStart + chunkLength.length
        let nextChunkOffset = chunkDataEnd + 4

        guard chunkLength.isValid,
              chunkDataEnd <= bytes.count,
              nextChunkOffset <= bytes.count else {
            return nil
        }

        let chunkType = String(decoding: bytes[chunkTypeStart..<chunkDataStart], as: UTF8.self)

        switch chunkType {
        case "IHDR":
            guard chunkLength.length == 13 else { return nil }
            bitDepth = bytes[chunkDataStart + 8]
            colorType = bytes[chunkDataStart + 9]

        case "PLTE":
            guard chunkLength.length % 3 == 0 else { return nil }
            var colors: [(r: UInt8, g: UInt8, b: UInt8)] = []
            colors.reserveCapacity(chunkLength.length / 3)
            for colorOffset in stride(from: chunkDataStart, to: chunkDataEnd, by: 3) {
                colors.append((r: bytes[colorOffset],
                               g: bytes[colorOffset + 1],
                               b: bytes[colorOffset + 2]))
            }
            palette = colors

        default:
            break
        }

        if chunkType == "IEND" {
            break
        }

        offset = nextChunkOffset
    }

    guard let colorType else { return nil }
    return PNGSourceFormat(colorType: colorType, bitDepth: bitDepth, palette: palette)
}

nonisolated private func pngChunkLength(in bytes: [UInt8], at offset: Int) -> (length: Int, isValid: Bool)? {
    guard offset + 4 <= bytes.count else { return nil }
    let value = bytes[offset..<offset + 4].reduce(UInt32(0)) { partial, byte in
        (partial << 8) | UInt32(byte)
    }
    let maxRemainingBytes = bytes.count - offset - 12
    guard value <= UInt32(max(0, maxRemainingBytes)) else {
        return (0, false)
    }
    return (Int(value), true)
}

// MARK: - Laced Phase Reconstruction

/// Rebuilds the artistic intent a laced pair stands for, by interleaving the
/// two phase images column by column.
///
/// A laced artwork is drawn at half the horizontal resolution twice, with the
/// two halves offset from each other by one pixel, and the display alternates
/// them faster than the eye separates them. Each phase therefore carries the
/// colors for alternating pixel columns - one holds pairs starting on even
/// columns, the other pairs starting on odd ones - and taking one column from
/// each in turn recovers the full-resolution picture the viewer perceives.
/// The bundled laced samples confirm the shape: interleaving their phases
/// reproduces their authored intent images exactly.
///
/// Which phase owns the even columns depends on how the pair was produced and
/// cannot be recovered from the images, so the caller supplies it.
func lacedIntentImage(evenColumns: CIImage, oddColumns: CIImage) -> CGImage? {
    let extent = evenColumns.extent.integral
    guard extent == oddColumns.extent.integral,
          extent.width > 0,
          extent.height > 0 else {
        return nil
    }

    let width = Int(extent.width)
    let height = Int(extent.height)
    let context = CIContext()

    var interleaved = [UInt8](repeating: 0, count: width * height * 4)
    var oddPixels = [UInt8](repeating: 0, count: width * height * 4)
    context.render(evenColumns,
                   toBitmap: &interleaved,
                   rowBytes: width * 4,
                   bounds: extent,
                   format: .RGBA8,
                   colorSpace: CGColorSpaceCreateDeviceRGB())
    context.render(oddColumns,
                   toBitmap: &oddPixels,
                   rowBytes: width * 4,
                   bounds: extent,
                   format: .RGBA8,
                   colorSpace: CGColorSpaceCreateDeviceRGB())

    // The even-column phase is already in place, so only the odd columns are
    // overwritten. Both buffers are premultiplied and stay that way, since
    // whole pixels are copied rather than color channels alone.
    for y in 0..<height {
        let rowOffset = y * width * 4
        for x in stride(from: 1, to: width, by: 2) {
            let offset = rowOffset + x * 4
            interleaved[offset] = oddPixels[offset]
            interleaved[offset + 1] = oddPixels[offset + 1]
            interleaved[offset + 2] = oddPixels[offset + 2]
            interleaved[offset + 3] = oddPixels[offset + 3]
        }
    }

    guard let provider = CGDataProvider(data: Data(interleaved) as CFData),
          let cgImage = CGImage(width: width,
                                height: height,
                                bitsPerComponent: 8,
                                bitsPerPixel: 32,
                                bytesPerRow: width * 4,
                                space: CGColorSpaceCreateDeviceRGB(),
                                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                provider: provider,
                                decode: nil,
                                shouldInterpolate: false,
                                intent: .defaultIntent) else {
        return nil
    }

    return cgImage
}

/// Which of two phase images supplies the even pixel columns of the artwork they
/// combine into, read off the images themselves.
///
/// A laced phase is drawn at half the horizontal resolution, so its pixels come
/// in equal pairs, and the two phases are offset from each other by one pixel:
/// one pairs up from even columns, the other from odd ones. Where each phase's
/// pairs actually fall is what decides which supplies which, and it is visible in
/// the pixels - so it does not have to be assumed from the order the files
/// arrived in, which only says what the artist named them.
///
/// Returns `nil` when the two do not disagree clearly enough to call, which is
/// what artwork drawn at full horizontal resolution looks like.
func lacedEvenColumnPhaseIndex(_ first: CIImage, _ second: CIImage) -> Int? {
    guard let firstBias = evenColumnPairingBias(first),
          let secondBias = evenColumnPairingBias(second) else {
        return nil
    }

    let difference = firstBias - secondBias
    guard abs(difference) >= 0.02 else { return nil }
    return difference > 0 ? 0 : 1
}

/// How much more an image's horizontally adjacent pixels match up in pairs
/// starting on even columns than in pairs starting on odd ones, from `-1` for
/// entirely odd-aligned to `1` for entirely even-aligned.
private func evenColumnPairingBias(_ image: CIImage) -> Double? {
    let extent = image.extent.integral
    guard extent.width >= 2, extent.height >= 1 else { return nil }

    let width = Int(extent.width)
    let height = Int(extent.height)
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    CIContext().render(image,
                       toBitmap: &pixels,
                       rowBytes: width * 4,
                       bounds: extent,
                       format: .RGBA8,
                       colorSpace: CGColorSpaceCreateDeviceRGB())

    var evenMatches = 0, evenPairs = 0
    var oddMatches = 0, oddPairs = 0
    for y in 0..<height {
        let rowOffset = y * width * 4
        for x in 0..<(width - 1) {
            let left = rowOffset + x * 4
            let right = left + 4
            let isPair = pixels[left] == pixels[right]
                && pixels[left + 1] == pixels[right + 1]
                && pixels[left + 2] == pixels[right + 2]
                && pixels[left + 3] == pixels[right + 3]

            if x.isMultiple(of: 2) {
                evenPairs += 1
                if isPair { evenMatches += 1 }
            } else {
                oddPairs += 1
                if isPair { oddMatches += 1 }
            }
        }
    }

    guard evenPairs > 0, oddPairs > 0 else { return nil }
    return Double(evenMatches) / Double(evenPairs) - Double(oddMatches) / Double(oddPairs)
}

/// PNG bytes for an image assembled in memory, so a reconstruction can enter the
/// same import path a dropped file takes. Written straight from the `CGImage`,
/// which keeps the pixels from being resampled or color-converted on the way.
func pngData(from cgImage: CGImage) -> Data? {
    let data = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(data,
                                                             UTType.png.identifier as CFString,
                                                             1,
                                                             nil) else {
        return nil
    }

    CGImageDestinationAddImage(destination, cgImage, nil)
    guard CGImageDestinationFinalize(destination) else { return nil }
    return data as Data
}

// MARK: - Optimal Palette Assignment

/// Find the optimal assignment of source colors to C64 palette colors
/// using CIEDE2000 distance and the Hungarian algorithm.
/// Returns ALL 16 C64 palette colors: first the ones optimally matched to source colors,
/// then the unused ones (for swapping).
func optimalPaletteAssignment(sourceColors: [(r: UInt8, g: UInt8, b: UInt8)]) -> [(r: UInt8, g: UInt8, b: UInt8)] {
    guard !sourceColors.isEmpty else { return c64Palette }
    
    let n = sourceColors.count
    let m = c64Palette.count
    
    // Convert source colors to LAB
    let sourceLabs = sourceColors.map { rgbToLab(r: $0.r, g: $0.g, b: $0.b) }
    
    // Build cost matrix: cost[i][j] = CIEDE2000 distance from sourceColors[i] to c64Palette[j]
    var costMatrix = [[Double]](repeating: [Double](repeating: 0, count: m), count: n)
    for i in 0..<n {
        for j in 0..<m {
            costMatrix[i][j] = ciede2000(lab1: sourceLabs[i], lab2: c64PaletteLab[j])
        }
    }
    
    // Find optimal assignment
    let assignment = hungarianAlgorithm(costMatrix: costMatrix)
    
    // Build result: assigned colors first, then unused colors
    let usedIndices = Set(assignment)
    var result = assignment.map { c64Palette[$0] }
    
    // Add unused C64 colors at the end
    for (index, color) in c64Palette.enumerated() {
        if !usedIndices.contains(index) {
            result.append(color)
        }
    }
    
    return result
}

// MARK: - Color Extraction

/// Extract unique colors from a CIImage, sorted by luminance
func extractColors(_ image: CIImage) -> [(r: UInt8, g: UInt8, b: UInt8)] {
    let context = CIContext()
    let extent = image.extent
    
    guard extent.width > 0 && extent.height > 0 else { return [] }
    
    let width = Int(extent.width)
    let height = Int(extent.height)
    
    var pixelData = [UInt8](repeating: 0, count: width * height * 4)
    context.render(image, toBitmap: &pixelData, rowBytes: width * 4, bounds: extent, format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
    
    var uniqueColors = Set<UInt32>()
    for i in stride(from: 0, to: pixelData.count, by: 4) {
        guard pixelData[i + 3] != 0 else { continue }
        let r = pixelData[i]
        let g = pixelData[i + 1]
        let b = pixelData[i + 2]
        let colorKey = (UInt32(r) << 16) | (UInt32(g) << 8) | UInt32(b)
        uniqueColors.insert(colorKey)
    }
    
    // Convert to array and sort by luminance
    let sortedColors = uniqueColors.sorted { c1, c2 in
        let r1 = UInt8((c1 >> 16) & 0xFF)
        let g1 = UInt8((c1 >> 8) & 0xFF)
        let b1 = UInt8(c1 & 0xFF)
        let r2 = UInt8((c2 >> 16) & 0xFF)
        let g2 = UInt8((c2 >> 8) & 0xFF)
        let b2 = UInt8(c2 & 0xFF)
        let lab1 = rgbToLab(r: r1, g: g1, b: b1)
        let lab2 = rgbToLab(r: r2, g: g2, b: b2)
        return lab1.L < lab2.L
    }
    
    return sortedColors.map { color in
        (r: UInt8((color >> 16) & 0xFF), g: UInt8((color >> 8) & 0xFF), b: UInt8(color & 0xFF))
    }
}

// MARK: - Image Remapping

/// Remap an image using source colors mapped to a target palette
/// sourceColors: the unique colors found in source, sorted by luminance
/// targetPalette: the palette to map to (can be reordered)
nonisolated func remapImageWithPalette(_ image: CIImage, sourceColors: [(r: UInt8, g: UInt8, b: UInt8)], targetPalette: [(r: UInt8, g: UInt8, b: UInt8)]) -> CIImage? {
    let context = CIContext()
    let extent = image.extent
    
    guard extent.width > 0 && extent.height > 0 else { return nil }
    guard !sourceColors.isEmpty && !targetPalette.isEmpty else { return nil }
    
    let width = Int(extent.width)
    let height = Int(extent.height)
    
    // Build mapping from source color -> target color
    // For each source color, find its nearest match in sourceColors list, then use same index in targetPalette
    var colorMapping = [UInt32: (r: UInt8, g: UInt8, b: UInt8)]()
    for sourceColor in sourceColors {
        let sourceKey = (UInt32(sourceColor.r) << 16) | (UInt32(sourceColor.g) << 8) | UInt32(sourceColor.b)
        
        // Find index in sourceColors by finding nearest match (for exact match)
        var bestIndex = 0
        var bestDistance = Double.greatestFiniteMagnitude
        for (index, sc) in sourceColors.enumerated() {
            let dr = Double(sourceColor.r) - Double(sc.r)
            let dg = Double(sourceColor.g) - Double(sc.g)
            let db = Double(sourceColor.b) - Double(sc.b)
            let distance = dr*dr + dg*dg + db*db
            if distance < bestDistance {
                bestDistance = distance
                bestIndex = index
            }
        }
        
        // Map to target palette at same index
        let targetIndex = min(bestIndex, targetPalette.count - 1)
        colorMapping[sourceKey] = targetPalette[targetIndex]
    }
    
    // Render CIImage to raw RGBA pixels
    var pixelData = [UInt8](repeating: 0, count: width * height * 4)
    context.render(image, toBitmap: &pixelData, rowBytes: width * 4, bounds: extent, format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
    
    // Repaint each pixel
    for i in stride(from: 0, to: pixelData.count, by: 4) {
        // The buffer is premultiplied, and it is handed back to CoreGraphics
        // as premultipliedLast below. Painting a palette color into a fully
        // transparent pixel would leave RGB greater than alpha, which is not a
        // representable premultiplied value. Import already rejects partial
        // transparency, so alpha here is strictly 0 or 255: clear the color
        // channels and move on.
        guard pixelData[i + 3] != 0 else {
            pixelData[i] = 0
            pixelData[i + 1] = 0
            pixelData[i + 2] = 0
            continue
        }

        let r = pixelData[i]
        let g = pixelData[i + 1]
        let b = pixelData[i + 2]
        let colorKey = (UInt32(r) << 16) | (UInt32(g) << 8) | UInt32(b)

        if let newColor = colorMapping[colorKey] {
            pixelData[i] = newColor.r
            pixelData[i + 1] = newColor.g
            pixelData[i + 2] = newColor.b
        } else {
            // Fallback: find nearest source color
            var bestIndex = 0
            var bestDistance = Double.greatestFiniteMagnitude
            for (index, sc) in sourceColors.enumerated() {
                let dr = Double(r) - Double(sc.r)
                let dg = Double(g) - Double(sc.g)
                let db = Double(b) - Double(sc.b)
                let distance = dr*dr + dg*dg + db*db
                if distance < bestDistance {
                    bestDistance = distance
                    bestIndex = index
                }
            }
            let targetIndex = min(bestIndex, targetPalette.count - 1)
            let newColor = targetPalette[targetIndex]
            pixelData[i] = newColor.r
            pixelData[i + 1] = newColor.g
            pixelData[i + 2] = newColor.b
        }
    }
    
    return premultipliedRGBAImage(width: width, height: height, pixelData: pixelData)
}

/// Repaints pixels by color, in one pass.
///
/// One pass rather than one per color, because the replacements can name each
/// other: switching off black and gray together turns black into gray and gray
/// into black, and doing that in two passes would have the second undo or
/// double-apply the first depending on which ran first. Reading the original
/// color of every pixel exactly once removes the ordering question.
///
/// Transparent pixels are left alone: they carry no color to match, and
/// painting one would break the premultiplied buffer.
func replaceColors(_ image: CIImage,
                   replacing replacements: [(from: (r: UInt8, g: UInt8, b: UInt8),
                                             to: (r: UInt8, g: UInt8, b: UInt8))]) -> CIImage? {
    guard !replacements.isEmpty else { return image }

    let extent = image.extent
    guard extent.width > 0, extent.height > 0 else { return nil }

    let width = Int(extent.width)
    let height = Int(extent.height)
    var table = [UInt32: (r: UInt8, g: UInt8, b: UInt8)]()
    for replacement in replacements {
        table[paletteKey(r: replacement.from.r, g: replacement.from.g, b: replacement.from.b)] = replacement.to
    }

    var pixelData = [UInt8](repeating: 0, count: width * height * 4)
    CIContext().render(image,
                       toBitmap: &pixelData,
                       rowBytes: width * 4,
                       bounds: extent,
                       format: .RGBA8,
                       colorSpace: CGColorSpaceCreateDeviceRGB())

    for i in stride(from: 0, to: pixelData.count, by: 4) {
        guard pixelData[i + 3] != 0,
              let replacement = table[paletteKey(r: pixelData[i], g: pixelData[i + 1], b: pixelData[i + 2])] else {
            continue
        }
        pixelData[i] = replacement.r
        pixelData[i + 1] = replacement.g
        pixelData[i + 2] = replacement.b
    }

    return premultipliedRGBAImage(width: width, height: height, pixelData: pixelData)
}

nonisolated private func premultipliedRGBAImage(width: Int, height: Int, pixelData: [UInt8]) -> CIImage? {
    guard let providerRef = CGDataProvider(data: Data(pixelData) as CFData) else { return nil }
    guard let cgImage = CGImage(
        width: width,
        height: height,
        bitsPerComponent: 8,
        bitsPerPixel: 32,
        bytesPerRow: width * 4,
        space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
        provider: providerRef,
        decode: nil,
        shouldInterpolate: false,
        intent: .defaultIntent
    ) else { return nil }

    return CIImage(cgImage: cgImage)
}

// MARK: - Indexed PNG Export

private func paletteKey(r: UInt8, g: UInt8, b: UInt8) -> UInt32 {
    (UInt32(r) << 16) | (UInt32(g) << 8) | UInt32(b)
}

private func nearestSourceColorIndex(r: UInt8, g: UInt8, b: UInt8, sourceColors: [(r: UInt8, g: UInt8, b: UInt8)]) -> Int {
    var bestIndex = 0
    var bestDistance = Double.greatestFiniteMagnitude

    for (index, sourceColor) in sourceColors.enumerated() {
        let dr = Double(r) - Double(sourceColor.r)
        let dg = Double(g) - Double(sourceColor.g)
        let db = Double(b) - Double(sourceColor.b)
        let distance = dr * dr + dg * dg + db * db
        if distance < bestDistance {
            bestDistance = distance
            bestIndex = index
        }
    }

    return bestIndex
}

private func makeIndexedPixelData(_ image: CIImage, sourceColors: [(r: UInt8, g: UInt8, b: UInt8)], targetPalette: [(r: UInt8, g: UInt8, b: UInt8)]) -> (width: Int, height: Int, indices: [UInt8], transparentPixels: [Bool])? {
    let context = CIContext()
    let extent = image.extent.integral

    guard extent.width > 0 && extent.height > 0 else { return nil }
    guard !sourceColors.isEmpty else { return nil }

    let width = Int(extent.width)
    let height = Int(extent.height)

    var sourceIndexByColor = [UInt32: Int]()
    for (index, color) in sourceColors.enumerated() {
        sourceIndexByColor[paletteKey(r: color.r, g: color.g, b: color.b)] = index
    }

    var canonicalIndexByColor = [UInt32: UInt8]()
    for (index, color) in c64Palette.enumerated() {
        canonicalIndexByColor[paletteKey(r: color.r, g: color.g, b: color.b)] = UInt8(index)
    }

    let targetCanonicalIndices: [UInt8] = targetPalette.map { color in
        canonicalIndexByColor[paletteKey(r: color.r, g: color.g, b: color.b)] ?? 0
    }

    var rgbaPixels = [UInt8](repeating: 0, count: width * height * 4)
    context.render(image,
                   toBitmap: &rgbaPixels,
                   rowBytes: width * 4,
                   bounds: extent,
                   format: .RGBA8,
                   colorSpace: CGColorSpaceCreateDeviceRGB())

    var indexedPixels = [UInt8](repeating: 0, count: width * height)
    var transparentPixels = [Bool](repeating: false, count: width * height)
    var outputOffset = 0

    for pixelOffset in stride(from: 0, to: rgbaPixels.count, by: 4) {
        let alpha = rgbaPixels[pixelOffset + 3]
        guard alpha == 0 || alpha == 255 else { return nil }
        if alpha == 0 {
            transparentPixels[outputOffset] = true
            outputOffset += 1
            continue
        }
        let r = rgbaPixels[pixelOffset]
        let g = rgbaPixels[pixelOffset + 1]
        let b = rgbaPixels[pixelOffset + 2]
        let key = paletteKey(r: r, g: g, b: b)

        let sourceIndex = sourceIndexByColor[key] ?? nearestSourceColorIndex(r: r, g: g, b: b, sourceColors: sourceColors)
        let canonicalIndex = targetCanonicalIndices[min(sourceIndex, targetCanonicalIndices.count - 1)]

        indexedPixels[outputOffset] = canonicalIndex
        outputOffset += 1
    }

    return (width, height, indexedPixels, transparentPixels)
}

func canonicalIndexedPixelDataFromPaletteAssignment(_ image: CIImage,
                                                    sourceColors: [(r: UInt8, g: UInt8, b: UInt8)],
                                                    targetPalette: [(r: UInt8, g: UInt8, b: UInt8)]) -> (width: Int, height: Int, indices: [UInt8])? {
    guard let indexed = makeIndexedPixelData(image,
                                              sourceColors: sourceColors,
                                              targetPalette: targetPalette) else {
        return nil
    }
    return (indexed.width, indexed.height, indexed.indices)
}

func indexedPNGDataFromPaletteAssignment(_ image: CIImage, sourceColors: [(r: UInt8, g: UInt8, b: UInt8)], targetPalette: [(r: UInt8, g: UInt8, b: UInt8)]) -> Data? {
    guard let indexedImage = makeIndexedPixelData(image, sourceColors: sourceColors, targetPalette: targetPalette) else {
        return nil
    }

    let image = C64IndexedImage(width: indexedImage.width,
                                height: indexedImage.height,
                                indices: indexedImage.indices)
    return try? C64IndexedPNGEncoder.encode(image,
                                             transparentPixels: indexedImage.transparentPixels)
}
