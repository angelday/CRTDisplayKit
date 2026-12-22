import Foundation

/// What a renderer draws: C64 art as color indices, or any other picture in its own colors.
///
/// ```swift
/// let picture = try CRTPicture(data: pngData, kind: .c64)
/// let output = try CRTRenderer.vice().render(picture, output: .presentation3x)
/// ```
public enum CRTPicture: Equatable, Sendable {
    /// C64 art: VICE draws the indices as the VIC-II's colors, and presentation outputs apply `CRTPixelAspect.c64PAL`.
    case c64(C64IndexedImage)
    /// A picture in its own colors, with its own pixel aspect.
    case rgb(CRTRGBImage)

    /// How `init(data:kind:pixelAspect:limits:)` reads an image.
    public enum Kind: Equatable, Hashable, Sendable {
        /// C64 art when it is: at most sixteen colors, no partial transparency, and C64 colors, which
        /// `C64ImageImportPreparation.prepareC64Art(data:limits:)` decides. Its own colors otherwise.
        case automatic
        /// C64 art, whatever its colors. One the import can't map, with more than sixteen colors or partial
        /// transparency, throws its `C64ImagePreparationError`.
        case c64
        /// Its own colors, even C64 art's.
        case rgb
    }

    /// Decodes an image and reads it as `kind` says. C64 art takes the proposed mapping, with fully transparent pixels
    /// drawn as index 0, and always has the C64's pixel aspect. Any other picture keeps its own sRGB colors and has
    /// `pixelAspect`.
    public init(data: Data, kind: Kind = .automatic, pixelAspect: CRTPixelAspect = .square,
                limits: CRTImageLimits = .default) throws {
        let prepared: C64PreparedImageImport? = switch kind {
        case .automatic: try C64ImageImportPreparation.prepareC64Art(data: data, limits: limits)
        case .c64: try C64ImageImportPreparation.prepare(data: data, limits: limits)
        case .rgb: nil
        }
        if let prepared {
            self = .c64(try prepared.accept().indexedImage)
        } else {
            self = .rgb(try CRTRGBImage(data: data, pixelAspect: pixelAspect, limits: limits))
        }
    }

    public var width: Int {
        switch self {
        case .c64(let image): image.width
        case .rgb(let image): image.width
        }
    }

    public var height: Int {
        switch self {
        case .c64(let image): image.height
        case .rgb(let image): image.height
        }
    }

    /// The shape of the picture's pixels, which presentation outputs apply: VICE's PAL aspect for C64 art.
    public var pixelAspect: CRTPixelAspect {
        switch self {
        case .c64: .c64PAL
        case .rgb(let image): image.pixelAspect
        }
    }

    /// VICE at its factory settings for C64 art, and CRT-Geom Deluxe's preset for any other picture. Either renderer
    /// draws either kind of picture.
    public var defaultRenderer: CRTRenderer {
        switch self {
        case .c64: .vice(.default)
        case .rgb: .crtGeomDeluxe(.default)
        }
    }

    /// Validates C64 indices; an RGB image is valid by construction.
    public func validate() throws {
        if case .c64(let image) = self { try image.validate() }
    }
}
