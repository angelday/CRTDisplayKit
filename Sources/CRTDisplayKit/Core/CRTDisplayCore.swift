import CoreGraphics
import Foundation

/// Rendered pixels: tightly packed RGBA bytes, rows top first, sRGB-encoded.
///
/// Renderer output is opaque except where a renderer documents transparent pixels; transparent pixels are all zero,
/// so the bytes read the same as straight or premultiplied alpha.
public struct CRTRenderedImage: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]

    public init(width: Int, height: Int, rgba: [UInt8]) {
        self.width = width
        self.height = height
        self.rgba = rgba
    }

    /// The pixels as an image tagged sRGB, the color space renderer output is defined in, without copying or
    /// changing them. Transparent pixels are zero and the rest opaque, so the bytes are already premultiplied.
    public func cgImage() throws -> CGImage {
        guard width > 0, height > 0 else { throw CRTRendererError.invalidDimensions(width: width, height: height) }
        guard rgba.count == width * height * 4 else {
            throw CRTRendererError.invalidIndexCount(expected: width * height * 4, actual: rgba.count)
        }
        guard let image = sRGBImage(width: width, height: height, rgba: rgba) else {
            throw CRTRendererError.renderFailed
        }
        return image
    }
}

/// Premultiplied sRGB RGBA8 bytes as a `CGImage`, or nil when Core Graphics refuses them.
func sRGBImage(width: Int, height: Int, rgba: [UInt8]) -> CGImage? {
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
          let provider = CGDataProvider(data: Data(rgba) as CFData) else { return nil }
    return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4,
                   space: space, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                   provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
}

public struct CRTImageSize: Equatable, Hashable, Sendable {
    public let width: Int
    public let height: Int

    public init(width: Int, height: Int) {
        self.width = width
        self.height = height
    }
}

/// The geometry of a rendered output. The renderer defines the exact sizes; see `CRTRenderer.renderedSize`.
public enum CRTDisplayOutput: Equatable, Hashable, Sendable {
    /// The picture's pixel aspect at scale 2, VICE's window at double size for C64 art.
    case presentation2x
    /// The picture's pixel aspect at scale 3.
    case presentation3x
    /// The picture's pixel aspect at an integer scale.
    case presentation(scale: Int)
    /// Square pixels at an integer scale.
    case squarePixels(scale: Int)
}

public enum CRTRendererError: Error, Equatable {
    case invalidDimensions(width: Int, height: Int)
    /// A count of indices, mask entries, or RGBA bytes that does not match the image's size.
    case invalidIndexCount(expected: Int, actual: Int)
    case invalidColorIndex(UInt8)
    case invalidScale(Int)
    /// A palette without exactly sixteen colors.
    case invalidPaletteCount(Int)
    /// A destination texture that is not `.rgba8Unorm` at the output's size, which is given.
    case invalidDestination(expected: CRTImageSize)
    /// No Metal device, or the shaders, pipelines, or buffers could not be created.
    case backendUnavailable
    case renderFailed
}
