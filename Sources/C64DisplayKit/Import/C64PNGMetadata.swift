// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

public enum C64PNGColorType: UInt8, Equatable, Sendable {
    case grayscale = 0
    case rgb = 2
    case indexed = 3
    case grayscaleAlpha = 4
    case rgba = 6

    fileprivate func accepts(bitDepth: UInt8) -> Bool {
        switch self {
        case .grayscale: return [1, 2, 4, 8, 16].contains(bitDepth)
        case .indexed: return [1, 2, 4, 8].contains(bitDepth)
        case .rgb, .grayscaleAlpha, .rgba: return [8, 16].contains(bitDepth)
        }
    }
}

public enum C64PNGCanonicalPaletteLayout: Equatable, Sendable {
    /// Sixteen canonical entries; alpha must still be validated separately.
    case sixteenColors
    /// Sixteen opaque canonical entries plus transparent reserved entry 16.
    case sixteenColorsAndTransparency
}

public enum C64PNGMetadataError: Error, Equatable, Sendable {
    case invalidSignature
    case truncatedChunk
    case invalidChunkType
    case invalidChunkOrder(String)
    case invalidChunkChecksum(String)
    case invalidHeader
    case invalidPalette
    case invalidTransparency
    case missingImageData
    case missingEnd
    case unsupportedCriticalChunk(String)
}

/// Declared PNG facts, independent of decoded pixels and import acceptance.
/// Reading checks bounded chunk structure and checksums for IHDR/PLTE/tRNS/IEND.
/// It does not decompress IDAT, verify its checksum, or validate image pixels.
public struct C64PNGMetadata: Equatable, Sendable {
    /// IHDR dimensions; decoder orientation can change the decoded raster size.
    public let width: Int
    public let height: Int
    public let bitDepth: UInt8
    public let colorType: C64PNGColorType
    /// PNG interlace method (0/1), unrelated to alternating C64 display phases.
    public let interlaceMethod: UInt8
    /// All declared entries in file order, including unused entries.
    public let palette: [C64RGBColor]?
    /// Raw tRNS bytes; RGB/grayscale transparency keys are not palette alpha.
    public let transparencyBytes: [UInt8]?

    public var isIndexed: Bool { colorType == .indexed }
    public var paletteEntryCount: Int? { palette?.count }

    /// Omitted indexed tRNS entries are opaque. Nil for non-indexed input.
    public var indexedPaletteAlpha: [UInt8]? {
        guard isIndexed, let palette else { return nil }
        let stated = transparencyBytes ?? []
        return stated + [UInt8](repeating: 255, count: palette.count - stated.count)
    }

    public var hasPartialPaletteTransparency: Bool {
        indexedPaletteAlpha?.contains(where: { $0 != 0 && $0 != 255 }) ?? false
    }

    /// A palette declaration is not proof of valid decoded pixels or alpha.
    /// In particular, sixteen canonical entries can carry partial tRNS alpha.
    public var canonicalPaletteLayout: C64PNGCanonicalPaletteLayout? {
        let canonical = C64ImageImportAnalyzer.canonicalPalette
        guard isIndexed, let palette,
              palette.count == canonical.count || palette.count == canonical.count + 1,
              Array(palette.prefix(canonical.count)) == canonical else { return nil }
        if palette.count == canonical.count { return .sixteenColors }
        guard let alpha = transparencyBytes, alpha.count == palette.count,
              alpha.prefix(canonical.count).allSatisfy({ $0 == 255 }),
              alpha[canonical.count] == 0 else { return nil }
        return .sixteenColorsAndTransparency
    }

    public var declaresCanonicalC64Palette: Bool { canonicalPaletteLayout != nil }

    /// Reads metadata without copying or decoding compressed image bytes.
    /// A malformed metadata/header structure throws; decoder validation remains
    /// required even after a successful metadata read.
    public static func read(from data: Data) throws -> C64PNGMetadata {
        try data.withUnsafeBytes { (bytes: UnsafeRawBufferPointer) in
            let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
            guard bytes.count >= signature.count,
                  signature.indices.allSatisfy({ bytes[$0] == signature[$0] }) else {
                throw C64PNGMetadataError.invalidSignature
            }
            func integer(at offset: Int) -> UInt32 {
                (0..<4).reduce(UInt32(0)) { ($0 << 8) | UInt32(bytes[offset + $1]) }
            }
            var offset = signature.count
            var header: (width: Int, height: Int, depth: UInt8, type: C64PNGColorType, interlace: UInt8)?
            var palette: [C64RGBColor]?
            var transparency: [UInt8]?
            var sawImageData = false
            while offset < bytes.count {
                // Subtraction-based bounds precede every payload/end addition.
                guard bytes.count - offset >= 12 else { throw C64PNGMetadataError.truncatedChunk }
                let length32 = integer(at: offset)
                guard length32 <= 0x7FFF_FFFF,
                      UInt64(length32) <= UInt64(bytes.count - offset - 12) else {
                    throw C64PNGMetadataError.truncatedChunk
                }
                let length = Int(length32), start = offset + 8, end = start + length
                let typeBytes = Array(bytes[(offset + 4)..<start])
                guard typeBytes.allSatisfy({ (65...90).contains($0) || (97...122).contains($0) }),
                      typeBytes[2] & 0x20 == 0 else { throw C64PNGMetadataError.invalidChunkType }
                let type = String(decoding: typeBytes, as: UTF8.self)
                if header == nil && type != "IHDR" { throw C64PNGMetadataError.invalidChunkOrder(type) }
                // Bound metadata payloads before checksumming or allocating.
                switch type {
                case "IHDR": guard length == 13 else { throw C64PNGMetadataError.invalidHeader }
                case "PLTE": guard length > 0, length <= 768, length % 3 == 0 else { throw C64PNGMetadataError.invalidPalette }
                case "tRNS": guard length > 0, length <= 256 else { throw C64PNGMetadataError.invalidTransparency }
                case "IEND": guard length == 0 else { throw C64PNGMetadataError.invalidChunkOrder(type) }
                default: break
                }
                if ["IHDR", "PLTE", "tRNS", "IEND"].contains(type) {
                    guard metadataCRC32(bytes[(offset + 4)..<end]) == integer(at: end) else {
                        throw C64PNGMetadataError.invalidChunkChecksum(type)
                    }
                }
                switch type {
                case "IHDR":
                    guard header == nil, offset == signature.count else { throw C64PNGMetadataError.invalidChunkOrder(type) }
                    guard length == 13 else { throw C64PNGMetadataError.invalidHeader }
                    let width = integer(at: start), height = integer(at: start + 4)
                    guard width > 0, height > 0, width <= 0x7FFF_FFFF, height <= 0x7FFF_FFFF,
                          let colorType = C64PNGColorType(rawValue: bytes[start + 9]),
                          colorType.accepts(bitDepth: bytes[start + 8]),
                          bytes[start + 10] == 0, bytes[start + 11] == 0, bytes[start + 12] <= 1 else {
                        throw C64PNGMetadataError.invalidHeader
                    }
                    header = (Int(width), Int(height), bytes[start + 8], colorType, bytes[start + 12])
                case "PLTE":
                    guard !sawImageData, palette == nil, transparency == nil else { throw C64PNGMetadataError.invalidChunkOrder(type) }
                    guard let header, header.type != .grayscale, header.type != .grayscaleAlpha,
                          length > 0, length <= 768, length % 3 == 0,
                          header.type != .indexed || length / 3 <= 1 << Int(header.depth) else {
                        throw C64PNGMetadataError.invalidPalette
                    }
                    palette = stride(from: start, to: end, by: 3).map { C64RGBColor(r: bytes[$0], g: bytes[$0 + 1], b: bytes[$0 + 2]) }
                case "tRNS":
                    guard !sawImageData, transparency == nil else { throw C64PNGMetadataError.invalidChunkOrder(type) }
                    guard let header else { throw C64PNGMetadataError.invalidHeader }
                    switch header.type {
                    case .indexed:
                        guard let palette, length > 0, length <= palette.count else { throw C64PNGMetadataError.invalidTransparency }
                    case .grayscale: guard length == 2 else { throw C64PNGMetadataError.invalidTransparency }
                    case .rgb: guard length == 6 else { throw C64PNGMetadataError.invalidTransparency }
                    case .grayscaleAlpha, .rgba: throw C64PNGMetadataError.invalidTransparency
                    }
                    transparency = Array(bytes[start..<end])
                case "IDAT":
                    guard header?.type != .indexed || palette != nil else { throw C64PNGMetadataError.invalidPalette }
                    sawImageData = true
                case "IEND":
                    guard length == 0 else { throw C64PNGMetadataError.invalidChunkOrder(type) }
                    guard sawImageData else { throw C64PNGMetadataError.missingImageData }
                    guard let header else { throw C64PNGMetadataError.invalidHeader }
                    return C64PNGMetadata(width: header.width, height: header.height, bitDepth: header.depth,
                        colorType: header.type, interlaceMethod: header.interlace, palette: palette, transparencyBytes: transparency)
                default:
                    guard typeBytes[0] & 0x20 != 0 else { throw C64PNGMetadataError.unsupportedCriticalChunk(type) }
                }
                offset = end + 4
            }
            throw C64PNGMetadataError.missingEnd
        }
    }
}

// Same PNG polynomial as the package's indexed encoder; only small metadata
// chunks are inspected here, so this does not scan compressed pixel payloads.
private func metadataCRC32(_ bytes: Slice<UnsafeRawBufferPointer>) -> UInt32 {
    var crc: UInt32 = 0xFFFF_FFFF
    for byte in bytes {
        crc ^= UInt32(byte)
        for _ in 0..<8 { crc = crc & 1 == 1 ? 0xEDB8_8320 ^ (crc >> 1) : crc >> 1 }
    }
    return crc ^ 0xFFFF_FFFF
}
