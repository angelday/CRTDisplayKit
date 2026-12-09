import CoreGraphics
import Foundation
import ImageIO

/// A picture in its own colors rather than C64 indices, such as a photo, a screenshot from another system, or
/// artwork with more than sixteen colors. Both renderers draw it: `C64Renderer.render(_:output:deviceScale:)`, or
/// `C64MetalRenderer` and `C64MetalSession` on the GPU.
///
/// The bytes are sRGB-encoded RGBA8 with premultiplied alpha, top row first, so the color channels are the picture
/// over black. The renderers draw them that way and ignore alpha.
///
/// ```swift
/// let picture = try C64FullColorImage(data: pngData)
/// let output = try metal.render(picture, renderer: .vice(.default), output: .squarePixels(scale: 3))
/// ```
public struct C64FullColorImage: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]

    /// Takes premultiplied sRGB RGBA8 bytes, `width * height * 4` of them. A color channel above its pixel's alpha
    /// throws `C64ImagePreparationError.invalidPremultipliedPixel`.
    public init(width: Int, height: Int, rgba: [UInt8]) throws {
        guard width > 0, height > 0 else { throw C64RendererError.invalidDimensions(width: width, height: height) }
        let (pixels, pixelOverflow) = width.multipliedReportingOverflow(by: height)
        let (count, byteOverflow) = pixels.multipliedReportingOverflow(by: 4)
        guard !pixelOverflow, !byteOverflow else {
            throw C64ImagePreparationError.dimensionOverflow(width: width, height: height)
        }
        guard rgba.count == count else { throw C64RendererError.invalidIndexCount(expected: count, actual: rgba.count) }
        for offset in stride(from: 0, to: count, by: 4)
        where rgba[offset] > rgba[offset + 3] || rgba[offset + 1] > rgba[offset + 3] || rgba[offset + 2] > rgba[offset + 3] {
            throw C64ImagePreparationError.invalidPremultipliedPixel(offset: offset)
        }
        self.width = width
        self.height = height
        self.rgba = rgba
    }

    /// Decodes the first image in any format ImageIO reads and converts its colors to sRGB. The header is checked
    /// against `limits` before the raster is decoded.
    public init(data: Data, limits: C64ImagePreparationLimits = .default) throws {
        guard let source = CGImageSourceCreateWithData(data as CFData,
                                                       [kCGImageSourceShouldCache: false] as CFDictionary) else {
            throw C64ImagePreparationError.unreadableImage
        }
        if let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
           let width = properties[kCGImagePropertyPixelWidth] as? NSNumber,
           let height = properties[kCGImagePropertyPixelHeight] as? NSNumber {
            _ = try limits.validate(width: width.intValue, height: height.intValue)
        }
        guard let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            throw C64ImagePreparationError.unreadableImage
        }
        try self.init(cgImage: image, limits: limits)
    }

    /// Draws `cgImage` into sRGB at its own size, converting from its color space.
    public init(cgImage image: CGImage, limits: C64ImagePreparationLimits = .default) throws {
        let width = image.width
        let height = image.height
        let count = try limits.validate(width: width, height: height)
        guard let space = CGColorSpace(name: CGColorSpace.sRGB) else {
            throw C64ImagePreparationError.imageConversionFailed
        }
        var rgba = [UInt8](repeating: 0, count: count)
        try rgba.withUnsafeMutableBytes { pixels in
            guard let context = CGContext(data: pixels.baseAddress, width: width, height: height,
                                          bitsPerComponent: 8, bytesPerRow: width * 4, space: space,
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
                throw C64ImagePreparationError.imageConversionFailed
            }
            context.interpolationQuality = .none
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        self.width = width
        self.height = height
        self.rgba = rgba
    }
}
