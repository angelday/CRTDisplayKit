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
            throw C64DisplayRendererError.invalidDimensions(width: width, height: height)
        }

        let expectedCount = width * height
        guard indices.count == expectedCount else {
            throw C64DisplayRendererError.invalidIndexCount(expected: expectedCount,
                                                            actual: indices.count)
        }

        if let invalidIndex = indices.first(where: { $0 > 15 }) {
            throw C64DisplayRendererError.invalidColorIndex(invalidIndex)
        }
    }
}

/// Rendered pixels: tightly packed RGBA bytes, rows top first, sRGB-encoded.
///
/// Renderer output is opaque except where a renderer documents transparent pixels; transparent pixels are all zero,
/// so the bytes read the same as straight or premultiplied alpha.
public struct C64RenderedImage: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]

    public init(width: Int, height: Int, rgba: [UInt8]) {
        self.width = width
        self.height = height
        self.rgba = rgba
    }
}

public struct C64DisplayImageSize: Equatable, Hashable, Sendable {
    public let width: Int
    public let height: Int

    public init(width: Int, height: Int) {
        self.width = width
        self.height = height
    }
}

/// The geometry of a rendered output. Each renderer defines the exact sizes; see `C64Renderer.renderedSize`.
public enum C64DisplayOutput: Equatable, Hashable, Sendable {
    /// The signal at source size, without presentation scanlines. Colodore only.
    case signalRGB
    case presentation2x
    case presentation3x
    /// Aspect-correct presentation at an integer scale.
    case presentation(scale: Int)
    /// Square pixels at an integer scale.
    case squarePixels(scale: Int)

    /// Colodore's size for this output. VICE uses its window sizes instead; `C64Renderer.renderedSize` answers for
    /// either renderer.
    public func renderedSize(forWidth width: Int, height: Int) throws -> C64DisplayImageSize {
        guard width > 0, height > 0 else {
            throw C64DisplayRendererError.invalidDimensions(width: width, height: height)
        }

        switch self {
        case .signalRGB:
            return C64DisplayImageSize(width: width, height: height)
        case .presentation2x:
            return try aspectCorrectPresentationSize(scale: 2, width: width, height: height)
        case .presentation3x:
            return try aspectCorrectPresentationSize(scale: 3, width: width, height: height)
        case .presentation(let scale):
            return try aspectCorrectPresentationSize(scale: scale, width: width, height: height)
        case .squarePixels(let scale):
            guard scale > 0 else { throw C64DisplayRendererError.invalidScale(scale) }
            return C64DisplayImageSize(width: width * scale,
                                       height: height * scale)
        }
    }

    public func renderedSize(for image: C64IndexedImage) throws -> C64DisplayImageSize {
        try image.validate()
        return try renderedSize(forWidth: image.width, height: image.height)
    }

    private func aspectCorrectPresentationSize(scale: Int,
                                               width: Int,
                                               height: Int) throws -> C64DisplayImageSize {
        guard scale > 0 else { throw C64DisplayRendererError.invalidScale(scale) }
        return C64DisplayImageSize(width: Int((Double(width) * Double(scale) * 15.0 / 16.0).rounded()),
                                   height: (height - 1) * scale + 1)
    }
}

public enum C64DisplayRendererError: Error, Equatable {
    case invalidDimensions(width: Int, height: Int)
    case invalidIndexCount(expected: Int, actual: Int)
    case invalidColorIndex(UInt8)
    case invalidScale(Int)
    /// The renderer has no such output, such as VICE's `.signalRGB`.
    case unsupportedOutput(C64DisplayOutput)
    /// A palette without exactly sixteen colors.
    case invalidPaletteCount(Int)
    /// A destination texture that is not `.rgba8Unorm` at the output's size, which is given.
    case invalidDestination(expected: C64DisplayImageSize)
    /// No Metal device, or the shaders, pipelines, or buffers could not be created.
    case backendUnavailable
    case renderFailed
}
