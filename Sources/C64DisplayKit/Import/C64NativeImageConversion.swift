import Foundation
import AppKit
import CoreImage
import ImageIO

/// Native image adapters. Native image objects remain local; returned byte
/// values can cross tasks without unchecked Sendable conformance.
public enum C64NativeImageConversion {
    /// Preserves the supplied NSImage -> TIFF -> Core Image -> DeviceRGB path.
    /// This is one preparation conversion pipeline, not a replacement codec.
    public static func decode(_ data: Data, limits: C64ImagePreparationLimits = .default) throws -> C64DecodedRGBAImage {
        _ = try limits.validate(width: 1, height: 1)
        // Header inspection avoids the ordinary raster decode for oversized
        // image data. The original decoder pipeline remains unchanged below.
        if let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
           let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
           let width = properties[kCGImagePropertyPixelWidth] as? NSNumber,
           let height = properties[kCGImagePropertyPixelHeight] as? NSNumber {
            _ = try limits.validate(width: width.intValue, height: height.intValue)
        }
        guard let image = NSImage(data: data) else { throw C64ImagePreparationError.unreadableImage }
        for representation in image.representations where representation.pixelsWide > 0 && representation.pixelsHigh > 0 {
            _ = try limits.validate(width: representation.pixelsWide, height: representation.pixelsHigh)
        }
        guard let tiff = image.tiffRepresentation, let ciImage = CIImage(data: tiff) else {
            throw C64ImagePreparationError.unreadableImage
        }
        return try rgba(from: ciImage, limits: limits)
    }

    public static func rgba(from image: CGImage, limits: C64ImagePreparationLimits = .default) throws -> C64DecodedRGBAImage {
        try rgba(from: CIImage(cgImage: image), limits: limits)
    }

    public static func rgba(from image: CIImage, limits: C64ImagePreparationLimits = .default) throws -> C64DecodedRGBAImage {
        let extent = image.extent
        guard !extent.isInfinite, !extent.isNull, extent.origin.x.isFinite, extent.origin.y.isFinite,
              extent.width.isFinite, extent.height.isFinite, extent.width > 0, extent.height > 0,
              extent.width.rounded(.down) == extent.width, extent.height.rounded(.down) == extent.height,
              extent.width < CGFloat(Int.max), extent.height < CGFloat(Int.max) else {
            throw C64ImagePreparationError.invalidImageExtent
        }
        let width = Int(extent.width), height = Int(extent.height)
        let count = try limits.validate(width: width, height: height)
        var bytes = [UInt8](repeating: 0, count: count)
        CIContext().render(image, toBitmap: &bytes, rowBytes: width * 4,
            bounds: extent, format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
        return try C64DecodedRGBAImage(width: width, height: height, rgba: bytes, colorSpace: .deviceRGB, alphaMode: .premultiplied)
    }

    /// Constructs a native preview without scaling. Straight-alpha input is
    /// premultiplied once for Core Graphics; source bytes stay unchanged.
    public static func cgImage(from image: C64DecodedRGBAImage) throws -> CGImage {
        var pixels = image.rgba
        for offset in stride(from: 0, to: pixels.count, by: 4) {
            let alpha = pixels[offset + 3]
            for channel in 0..<3 {
                if image.alphaMode == .premultiplied {
                    guard pixels[offset + channel] <= alpha else { throw C64ImagePreparationError.invalidPremultipliedPixel(offset: offset) }
                } else {
                    pixels[offset + channel] = UInt8((UInt16(pixels[offset + channel]) * UInt16(alpha) + 127) / 255)
                }
            }
        }
        let space: CGColorSpace
        switch image.colorSpace {
        case .deviceRGB: space = CGColorSpaceCreateDeviceRGB()
        case .sRGB:
            guard let sRGB = CGColorSpace(name: CGColorSpace.sRGB) else { throw C64ImagePreparationError.imageConversionFailed }
            space = sRGB
        }
        guard let provider = CGDataProvider(data: Data(pixels) as CFData),
              let result = CGImage(width: image.width, height: image.height, bitsPerComponent: 8, bitsPerPixel: 32,
                bytesPerRow: image.rowBytes, space: space,
                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else {
            throw C64ImagePreparationError.imageConversionFailed
        }
        return result
    }

    public static func ciImage(from image: C64DecodedRGBAImage) throws -> CIImage {
        CIImage(cgImage: try cgImage(from: image))
    }

    /// Rendered output as an image tagged sRGB, the color space renderer output is defined in, without copying or
    /// changing its bytes. Transparent pixels are zero and the rest opaque, so the bytes are already premultiplied.
    public static func cgImage(from image: C64RenderedImage) throws -> CGImage {
        guard image.width > 0, image.height > 0 else {
            throw C64RendererError.invalidDimensions(width: image.width, height: image.height)
        }
        guard image.rgba.count == image.width * image.height * 4 else {
            throw C64RendererError.invalidIndexCount(expected: image.width * image.height * 4,
                                                     actual: image.rgba.count)
        }
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let provider = CGDataProvider(data: Data(image.rgba) as CFData),
              let result = CGImage(width: image.width, height: image.height, bitsPerComponent: 8, bitsPerPixel: 32,
                                   bytesPerRow: image.width * 4, space: space,
                                   bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                   provider: provider, decode: nil, shouldInterpolate: false,
                                   intent: .defaultIntent) else {
            throw C64RendererError.renderFailed
        }
        return result
    }

    /// A full-color picture as an image tagged sRGB with its premultiplied alpha, without changing its bytes: the
    /// sharp view of the picture the CRT draws over black.
    public static func cgImage(from image: C64FullColorImage) throws -> CGImage {
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let provider = CGDataProvider(data: Data(image.rgba) as CFData),
              let result = CGImage(width: image.width, height: image.height, bitsPerComponent: 8, bitsPerPixel: 32,
                                   bytesPerRow: image.width * 4, space: space,
                                   bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                   provider: provider, decode: nil, shouldInterpolate: false,
                                   intent: .defaultIntent) else {
            throw C64ImagePreparationError.imageConversionFailed
        }
        return result
    }
}

public extension C64ImageImportPreparation {
    /// Original data is converted once and retained as one owned decoded raster.
    /// PNG facts are read separately and never bypass pixel/alpha validation.
    static func prepare(data: Data, diagnosticColorLimit: Int = 256,
                        limits: C64ImagePreparationLimits = .default) throws -> C64PreparedImageImport {
        guard diagnosticColorLimit >= C64ImageImportAnalyzer.maximumSourceColors else {
            throw C64ImagePreparationError.invalidDiagnosticColorLimit(diagnosticColorLimit)
        }
        _ = try limits.validate(width: 1, height: 1)
        let signature: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
        let metadata: C64PNGMetadata?
        if Array(data.prefix(signature.count)) == signature {
            do { metadata = try C64PNGMetadata.read(from: data) }
            catch let error as C64PNGMetadataError { throw C64ImagePreparationError.malformedPNG(error) }
            if let metadata { _ = try limits.validate(width: metadata.width, height: metadata.height) }
        } else { metadata = nil }
        let image = try C64NativeImageConversion.decode(data, limits: limits)
        return try prepare(image, metadata: metadata, diagnosticColorLimit: diagnosticColorLimit, limits: limits)
    }
}
