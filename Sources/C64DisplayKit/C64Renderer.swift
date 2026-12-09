import Foundation

/// Which renderer draws C64 indices or a full-color picture, with its settings. This is the front door to rendering:
/// it answers the output size, display palette, and rendered pixels. `C64MetalSession` takes the same value for live
/// rendering.
///
/// ```swift
/// let renderer = C64Renderer.vice(.default)
/// let size = try renderer.renderedSize(for: .presentation2x, width: 320, height: 200)
/// let output = try renderer.render(image, output: .presentation2x)
/// ```
public enum C64Renderer: Equatable, Hashable, Sendable {
    /// VICE 3.10's VIC-II PAL CRT emulation and the window presentation of its GTK3 frontend.
    case vice(C64VICESettings)
    /// MAME 0.289's CRT-Geom Deluxe preset drawing the canonical C64 palette. Requires Metal.
    case crtGeomDeluxe(C64CRTGeomDeluxeSettings)

    /// VICE at its factory settings.
    public static let `default` = C64Renderer.vice(.default)

    /// The size in pixels that `render(_:output:deviceScale:)` produces for an image of the given size.
    ///
    /// Both renderers use VICE's window geometry. `deviceScale` is the display's device pixels per point,
    /// such as `NSWindow.backingScaleFactor` rounded. Frame the view at the size for `deviceScale` 1,
    /// in points, and give it a drawable of the size for the display's scale.
    public func renderedSize(for output: C64DisplayOutput, width: Int, height: Int,
                             deviceScale: Int = 1) throws -> C64ImageSize {
        try C64VICERenderer.renderedSize(for: output, width: width, height: height, deviceScale: deviceScale)
    }

    /// As `renderedSize(for:width:height:deviceScale:)`, after validating the image.
    public func renderedSize(for output: C64DisplayOutput, of image: C64IndexedImage,
                             deviceScale: Int = 1) throws -> C64ImageSize {
        try image.validate()
        return try renderedSize(for: output, width: image.width, height: image.height, deviceScale: deviceScale)
    }

    /// The sixteen colors the renderer draws without its CRT effects, in index order: the palette for a sharp
    /// Pixels view of the same artwork beside the CRT output, and for indexed export of what that view shows.
    public var displayPalette: [C64RGBColor] {
        switch self {
        case .vice(let settings): settings.displayPalette()
        case .crtGeomDeluxe: C64ImageImportAnalyzer.canonicalPalette
        }
    }

    /// Renders VICE on the CPU and CRT-Geom Deluxe on Metal, waiting for the result.
    /// `C64MetalSession` encodes the same picture into a caller-owned command buffer.
    ///
    /// VICE leaves the outermost device columns transparent where its window is wider than its picture at device
    /// scales above one; every other pixel is opaque.
    public func render(_ image: C64IndexedImage, output: C64DisplayOutput = .presentation3x,
                       deviceScale: Int = 1) throws -> C64RenderedImage {
        switch self {
        case .vice(let settings):
            return try C64VICERenderer().render(image, settings: settings, output: output, deviceScale: deviceScale)
        case .crtGeomDeluxe(let settings):
            return try CRTGeomDeluxeMetalRenderer.shared.render(image, settings: settings, output: output,
                                                                deviceScale: deviceScale)
        }
    }
}

public extension C64Renderer {
    /// Renders a full-color picture, VICE on the CPU and CRT-Geom Deluxe on Metal, waiting for the result. Both draw
    /// it over black and output opaque pixels, apart from VICE's transparent window slack.
    ///
    /// `.squarePixels(scale:)` keeps the picture's proportions; the presentation outputs apply the C64's PAL aspect.
    /// VICE reads a pixel as a color of the canonical palette's space; see `C64VICERenderer.renderFrame(_:settings:)`.
    func render(_ picture: C64FullColorImage, output: C64DisplayOutput, deviceScale: Int = 1) throws -> C64RenderedImage {
        switch self {
        case .vice(let settings):
            return try C64VICERenderer().render(picture, settings: settings, output: output, deviceScale: deviceScale)
        case .crtGeomDeluxe(let settings):
            return try CRTGeomDeluxeMetalRenderer.shared.render(picture, settings: settings, output: output,
                                                                deviceScale: deviceScale)
        }
    }
}

public extension C64IndexedImage {
    /// The image drawn through a sixteen-color palette at its own size, one pixel per index, as a sharp Pixels view
    /// shows it before nearest-neighbor enlargement. Pixels marked in `transparentPixels` are transparent zeros;
    /// every other pixel is opaque.
    ///
    /// Pass `C64Renderer.displayPalette` to match a renderer's colors, or leave the canonical palette.
    func pixels(palette: [C64RGBColor] = C64ImageImportAnalyzer.canonicalPalette,
                transparentPixels: [Bool]? = nil) throws -> C64RenderedImage {
        try validate()
        guard palette.count == 16 else { throw C64RendererError.invalidPaletteCount(palette.count) }
        if let transparentPixels, transparentPixels.count != indices.count {
            throw C64RendererError.invalidIndexCount(expected: indices.count, actual: transparentPixels.count)
        }
        let words = palette.map { UInt32($0.r) | UInt32($0.g) << 8 | UInt32($0.b) << 16 | 0xFF00_0000 }
        var rgba = [UInt8](repeating: 0, count: indices.count * 4)
        rgba.withUnsafeMutableBytes { bytes in
            let target = bytes.bindMemory(to: UInt32.self)
            for pixel in indices.indices where transparentPixels?[pixel] != true {
                target[pixel] = words[Int(indices[pixel])].littleEndian
            }
        }
        return C64RenderedImage(width: width, height: height, rgba: rgba)
    }
}
