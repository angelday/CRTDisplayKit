import Compression
import Foundation

/// Writes indexed PNGs whose palette entries are the C64 color indices, in the canonical order.
///
/// The palette defaults to the frozen canonical colors, which import recognizes. Pass a renderer's
/// `displayPalette` to export what a sharp Pixels view of that renderer shows; the indices are the same either way.
public enum C64IndexedPNGEncoder {
    public static func encode(_ image: C64IndexedImage,
                              palette: [C64RGBColor] = C64ImageImportAnalyzer.canonicalPalette) throws -> Data {
        try image.validate()
        guard palette.count == 16 else { throw C64DisplayRendererError.invalidPaletteCount(palette.count) }

        let scanlineData = packedIndexedScanlines(width: image.width,
                                                  height: image.height,
                                                  indices: image.indices)
        let compressedScanlines = zlibData(scanlineData)

        var png = Data([137, 80, 78, 71, 13, 10, 26, 10])

        var header = Data()
        header.appendUInt32(UInt32(image.width))
        header.appendUInt32(UInt32(image.height))
        header.append(4) // 16-color indexed image
        header.append(3) // Indexed-color PNG
        header.append(0) // Compression
        header.append(0) // Filter
        header.append(0) // No interlace
        png.appendPNGChunk(type: "IHDR", payload: header)

        var paletteData = Data()
        paletteData.reserveCapacity(palette.count * 3)
        for color in palette {
            paletteData.append(color.r)
            paletteData.append(color.g)
            paletteData.append(color.b)
        }
        png.appendPNGChunk(type: "PLTE", payload: paletteData)
        png.appendPNGChunk(type: "IDAT", payload: compressedScanlines)
        png.appendPNGChunk(type: "IEND", payload: Data())

        return png
    }

    /// Encodes the sixteen colors plus one reserved PNG-only transparent entry at palette index 16 when any pixel is
    /// transparent. The renderer never receives that entry: its C64 index plane remains limited to 0...15.
    public static func encode(_ image: C64IndexedImage,
                              transparentPixels: [Bool],
                              palette: [C64RGBColor] = C64ImageImportAnalyzer.canonicalPalette) throws -> Data {
        try image.validate()
        guard palette.count == 16 else { throw C64DisplayRendererError.invalidPaletteCount(palette.count) }
        guard transparentPixels.count == image.indices.count else {
            throw C64DisplayRendererError.invalidIndexCount(expected: image.indices.count,
                                                            actual: transparentPixels.count)
        }
        guard transparentPixels.contains(true) else {
            return try encode(image, palette: palette)
        }

        let scanlineData = indexedScanlinesWithTransparency(width: image.width,
                                                            height: image.height,
                                                            indices: image.indices,
                                                            transparentPixels: transparentPixels)
        let compressedScanlines = zlibData(scanlineData)

        var png = Data([137, 80, 78, 71, 13, 10, 26, 10])

        var header = Data()
        header.appendUInt32(UInt32(image.width))
        header.appendUInt32(UInt32(image.height))
        header.append(8) // 17 palette entries require 8-bit indexed pixels.
        header.append(3) // Indexed-color PNG
        header.append(0)
        header.append(0)
        header.append(0)
        png.appendPNGChunk(type: "IHDR", payload: header)

        var paletteData = Data()
        paletteData.reserveCapacity((palette.count + 1) * 3)
        for color in palette {
            paletteData.append(color.r)
            paletteData.append(color.g)
            paletteData.append(color.b)
        }
        // RGB is irrelevant because tRNS makes this entry fully transparent.
        paletteData.append(0)
        paletteData.append(0)
        paletteData.append(0)
        png.appendPNGChunk(type: "PLTE", payload: paletteData)

        var transparency = Data(repeating: 255, count: palette.count)
        transparency.append(0)
        png.appendPNGChunk(type: "tRNS", payload: transparency)
        png.appendPNGChunk(type: "IDAT", payload: compressedScanlines)
        png.appendPNGChunk(type: "IEND", payload: Data())

        return png
    }

    private static func packedIndexedScanlines(width: Int, height: Int, indices: [UInt8]) -> Data {
        var data = Data()
        let bytesPerRow = (width + 1) / 2
        data.reserveCapacity(height * (1 + bytesPerRow))

        for row in 0..<height {
            data.append(0) // No filter
            let rowStart = row * width

            for column in stride(from: 0, to: width, by: 2) {
                let high = indices[rowStart + column] & 0x0F
                let low: UInt8
                if column + 1 < width {
                    low = indices[rowStart + column + 1] & 0x0F
                } else {
                    low = 0
                }
                data.append((high << 4) | low)
            }
        }

        return data
    }

    private static func indexedScanlinesWithTransparency(width: Int,
                                                         height: Int,
                                                         indices: [UInt8],
                                                         transparentPixels: [Bool]) -> Data {
        var data = Data()
        data.reserveCapacity(height * (width + 1))

        for row in 0..<height {
            data.append(0) // No filter
            let rowStart = row * width
            for column in 0..<width {
                let offset = rowStart + column
                data.append(transparentPixels[offset] ? 16 : indices[offset])
            }
        }

        return data
    }

    /// The image data as a zlib stream, compressed when that is smaller.
    ///
    /// Indexed C64 artwork is about the most compressible thing a PNG can
    /// carry - sixteen values over long flat runs - and this encoder used to
    /// store it verbatim, so a 408x293 layer wrote 120,002 bytes where about
    /// 5,000 would do. That cost is not confined to the bundled gallery: this
    /// is the encoder behind `File → Save Indexed PNG As…`, so it was the size
    /// of every indexed PNG anyone exported from the app.
    ///
    /// Stored blocks are kept as the fallback rather than deleted. They are the
    /// one form that cannot fail and cannot expand, which makes them the right
    /// answer when the compressor declines or when its output is not actually
    /// smaller - deflate can exceed its input on data with no redundancy, and a
    /// single-pixel image is mostly framing either way.
    private static func zlibData(_ data: Data) -> Data {
        let stored = zlibStoredData(data)
        guard let deflated = zlibDeflatedData(data), deflated.count < stored.count else {
            return stored
        }
        return deflated
    }

    private static func zlibDeflatedData(_ data: Data) -> Data? {
        guard !data.isEmpty else { return nil }

        // Room for the case where deflate expands: its worst case is a few
        // bytes of block framing per 64K of input, and this is far more.
        let capacity = data.count + (data.count / 8) + 64
        var deflated = [UInt8](repeating: 0, count: capacity)
        let written = data.withUnsafeBytes { source -> Int in
            guard let sourceBase = source.bindMemory(to: UInt8.self).baseAddress else { return 0 }
            return compression_encode_buffer(&deflated, capacity,
                                             sourceBase, data.count,
                                             nil, COMPRESSION_ZLIB)
        }
        guard written > 0 else { return nil }

        // `COMPRESSION_ZLIB` is raw DEFLATE, so the zlib framing is still ours
        // to write - the same two-byte header and adler32 trailer the stored
        // form uses. FLEVEL in that header is advisory and read by nothing.
        var result = Data([0x78, 0x01])
        result.append(contentsOf: deflated.prefix(written))
        result.appendUInt32(adler32(data))
        return result
    }

    private static func zlibStoredData(_ data: Data) -> Data {
        var result = Data([0x78, 0x01]) // zlib header, 32K window, no compression hint
        var offset = 0

        while offset < data.count {
            let remaining = data.count - offset
            let chunkSize = min(65_535, remaining)
            let isFinalChunk = offset + chunkSize == data.count

            result.append(isFinalChunk ? 0x01 : 0x00) // BFINAL + stored block

            let length = UInt16(chunkSize)
            let inverseLength = ~length
            result.append(UInt8(length & 0x00FF))
            result.append(UInt8((length >> 8) & 0x00FF))
            result.append(UInt8(inverseLength & 0x00FF))
            result.append(UInt8((inverseLength >> 8) & 0x00FF))

            result.append(data.subdata(in: offset..<(offset + chunkSize)))
            offset += chunkSize
        }

        result.appendUInt32(adler32(data))
        return result
    }

    private static func adler32(_ data: Data) -> UInt32 {
        let modulus: UInt32 = 65_521
        var a: UInt32 = 1
        var b: UInt32 = 0

        for byte in data {
            a = (a + UInt32(byte)) % modulus
            b = (b + a) % modulus
        }

        return (b << 16) | a
    }
}

private let c64IndexedPNGCRCTable: [UInt32] = {
    (0..<256).map { value in
        var c = UInt32(value)
        for _ in 0..<8 {
            if c & 1 == 1 {
                c = 0xEDB88320 ^ (c >> 1)
            } else {
                c >>= 1
            }
        }
        return c
    }
}()

private func c64IndexedPNGCRC32(_ data: Data) -> UInt32 {
    var crc: UInt32 = 0xFFFF_FFFF

    for byte in data {
        let tableIndex = Int((crc ^ UInt32(byte)) & 0xFF)
        crc = c64IndexedPNGCRCTable[tableIndex] ^ (crc >> 8)
    }

    return crc ^ 0xFFFF_FFFF
}

private extension Data {
    mutating func appendUInt32(_ value: UInt32) {
        var bigEndian = value.bigEndian
        Swift.withUnsafeBytes(of: &bigEndian) { bytes in
            append(contentsOf: bytes)
        }
    }

    mutating func appendPNGChunk(type: String, payload: Data) {
        let typeData = Data(type.utf8)
        appendUInt32(UInt32(payload.count))
        append(typeData)
        append(payload)

        var crcInput = Data()
        crcInput.reserveCapacity(typeData.count + payload.count)
        crcInput.append(typeData)
        crcInput.append(payload)
        appendUInt32(c64IndexedPNGCRC32(crcInput))
    }
}
