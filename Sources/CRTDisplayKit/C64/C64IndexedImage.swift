import Foundation

/// A C64 picture as color indices, `0...15` in the canonical order, one byte per pixel, rows top first.
public struct C64IndexedImage: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let indices: [UInt8]

    public init(width: Int, height: Int, indices: [UInt8]) {
        self.width = width
        self.height = height
        self.indices = indices
    }

    public func validate() throws {
        guard width > 0, height > 0 else {
            throw CRTRendererError.invalidDimensions(width: width, height: height)
        }

        let expectedCount = width * height
        guard indices.count == expectedCount else {
            throw CRTRendererError.invalidIndexCount(expected: expectedCount,
                                                     actual: indices.count)
        }

        if let invalidIndex = indices.first(where: { $0 > 15 }) {
            throw CRTRendererError.invalidColorIndex(invalidIndex)
        }
    }
}

public extension C64IndexedImage {
    /// The image drawn through a sixteen-color palette at its own size, one pixel per index, as a sharp Pixels view
    /// shows it before nearest-neighbor enlargement. Pixels marked in `transparentPixels` are transparent zeros;
    /// every other pixel is opaque.
    ///
    /// Pass `CRTRenderer.displayPalette` to match a renderer's colors, or leave the canonical palette.
    func pixels(palette: [C64RGBColor] = C64ImageImportAnalyzer.canonicalPalette,
                transparentPixels: [Bool]? = nil) throws -> CRTRenderedImage {
        try validate()
        guard palette.count == 16 else { throw CRTRendererError.invalidPaletteCount(palette.count) }
        if let transparentPixels, transparentPixels.count != indices.count {
            throw CRTRendererError.invalidIndexCount(expected: indices.count, actual: transparentPixels.count)
        }
        let words = palette.map { UInt32($0.r) | UInt32($0.g) << 8 | UInt32($0.b) << 16 | 0xFF00_0000 }
        var rgba = [UInt8](repeating: 0, count: indices.count * 4)
        rgba.withUnsafeMutableBytes { bytes in
            let target = bytes.bindMemory(to: UInt32.self)
            for pixel in indices.indices where transparentPixels?[pixel] != true {
                target[pixel] = words[Int(indices[pixel])].littleEndian
            }
        }
        return CRTRenderedImage(width: width, height: height, rgba: rgba)
    }
}
