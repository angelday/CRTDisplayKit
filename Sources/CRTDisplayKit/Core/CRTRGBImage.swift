import CoreGraphics
import Foundation
import ImageIO

/// A picture in its own colors, such as a screenshot of another system, a photo, or artwork with more than sixteen
/// colors. Both renderers draw it: `CRTRenderer.render(_:output:deviceScale:)` with `.rgb(image)`, or
/// `CRTMetalRenderer` and `CRTMetalSession` on the GPU.
///
/// The bytes are sRGB-encoded RGBA8 with premultiplied alpha, top row first, so the color channels are the picture
/// over black. The renderers draw them that way and ignore alpha. Presentation outputs apply `pixelAspect`.
///
/// ```swift
/// let picture = try CRTRGBImage(data: pngData, pixelAspect: .amigaPAL)
/// let output = try CRTRenderer.crtGeomDeluxe(.default).render(.rgb(picture), output: .presentation3x)
/// ```
public struct CRTRGBImage: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]
    /// The shape of the picture's pixels, which presentation outputs apply.
    public var pixelAspect: CRTPixelAspect

    /// Takes premultiplied sRGB RGBA8 bytes, `width * height * 4` of them. A color channel above its pixel's alpha
    /// throws `CRTImageError.invalidPremultipliedPixel`.
    public init(width: Int, height: Int, rgba: [UInt8], pixelAspect: CRTPixelAspect = .square) throws {
        let count = try CRTImageLimits.byteCount(width: width, height: height)
        guard rgba.count == count else { throw CRTImageError.invalidByteCount(expected: count, actual: rgba.count) }
        for offset in stride(from: 0, to: count, by: 4)
        where rgba[offset] > rgba[offset + 3] || rgba[offset + 1] > rgba[offset + 3] || rgba[offset + 2] > rgba[offset + 3] {
            throw CRTImageError.invalidPremultipliedPixel(offset: offset)
        }
        self.width = width
        self.height = height
        self.rgba = rgba
        self.pixelAspect = pixelAspect
    }

    /// Decodes the first image in any format ImageIO reads and converts its colors to sRGB. The header is checked
    /// against `limits` before the raster is decoded.
    public init(data: Data, pixelAspect: CRTPixelAspect = .square, limits: CRTImageLimits = .default) throws {
        guard let source = CGImageSourceCreateWithData(data as CFData,
                                                       [kCGImageSourceShouldCache: false] as CFDictionary) else {
            throw CRTImageError.unreadableImage
        }
        if let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
           let width = properties[kCGImagePropertyPixelWidth] as? NSNumber,
           let height = properties[kCGImagePropertyPixelHeight] as? NSNumber {
            _ = try limits.validate(width: width.intValue, height: height.intValue)
        }
        guard let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            throw CRTImageError.unreadableImage
        }
        try self.init(cgImage: image, pixelAspect: pixelAspect, limits: limits)
    }

    /// Draws `cgImage` into sRGB at its own size, converting from its color space.
    public init(cgImage image: CGImage, pixelAspect: CRTPixelAspect = .square,
                limits: CRTImageLimits = .default) throws {
        let width = image.width
        let height = image.height
        let count = try limits.validate(width: width, height: height)
        guard let space = CGColorSpace(name: CGColorSpace.sRGB) else { throw CRTImageError.imageConversionFailed }
        var rgba = [UInt8](repeating: 0, count: count)
        try rgba.withUnsafeMutableBytes { pixels in
            guard let context = CGContext(data: pixels.baseAddress, width: width, height: height,
                                          bitsPerComponent: 8, bytesPerRow: width * 4, space: space,
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
                throw CRTImageError.imageConversionFailed
            }
            context.interpolationQuality = .none
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        self.width = width
        self.height = height
        self.rgba = rgba
        self.pixelAspect = pixelAspect
    }

    /// The picture as an image tagged sRGB with its premultiplied alpha, without changing its bytes: the sharp view
    /// of the picture the CRT draws over black.
    public func cgImage() throws -> CGImage {
        guard let image = sRGBImage(width: width, height: height, rgba: rgba) else {
            throw CRTImageError.imageConversionFailed
        }
        return image
    }
}
