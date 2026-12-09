import Foundation

/// The largest picture a decoder accepts. Decoders check an image's header against the limits before decoding its
/// raster.
public struct CRTImageLimits: Equatable, Sendable {
    public let maximumPixelCount: Int
    public let maximumDimension: Int

    public static let `default` = CRTImageLimits()

    public init(maximumPixelCount: Int = 16_777_216, maximumDimension: Int = 16_384) {
        self.maximumPixelCount = maximumPixelCount
        self.maximumDimension = maximumDimension
    }

    /// The RGBA8 byte count of a picture of the given size within the limits.
    func validate(width: Int, height: Int) throws -> Int {
        guard maximumPixelCount > 0, maximumDimension > 0 else { throw CRTImageError.invalidLimits }
        let bytes = try Self.byteCount(width: width, height: height)
        guard width <= maximumDimension, height <= maximumDimension, bytes / 4 <= maximumPixelCount else {
            throw CRTImageError.imageTooLarge(width: width, height: height,
                                              maximumPixelCount: maximumPixelCount, maximumDimension: maximumDimension)
        }
        return bytes
    }

    static func byteCount(width: Int, height: Int) throws -> Int {
        guard width > 0, height > 0 else { throw CRTImageError.invalidDimensions(width: width, height: height) }
        let (pixels, pixelOverflow) = width.multipliedReportingOverflow(by: height)
        let (count, byteOverflow) = pixels.multipliedReportingOverflow(by: 4)
        guard !pixelOverflow, !byteOverflow else { throw CRTImageError.dimensionOverflow(width: width, height: height) }
        return count
    }
}

/// Why a picture could not be read or taken as RGBA bytes.
public enum CRTImageError: Error, Equatable, Sendable {
    case invalidDimensions(width: Int, height: Int)
    case dimensionOverflow(width: Int, height: Int)
    case invalidLimits
    case imageTooLarge(width: Int, height: Int, maximumPixelCount: Int, maximumDimension: Int)
    /// RGBA bytes that are not `width * height * 4` of them.
    case invalidByteCount(expected: Int, actual: Int)
    /// A color channel above its pixel's alpha, at the pixel's byte offset.
    case invalidPremultipliedPixel(offset: Int)
    case unreadableImage
    case imageConversionFailed
}
