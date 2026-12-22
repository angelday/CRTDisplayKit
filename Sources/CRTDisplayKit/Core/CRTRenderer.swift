import Foundation

/// Which renderer draws a picture, with its settings. This is the front door to rendering: it answers the output
/// size, display palette, and rendered pixels. `CRTMetalSession` takes the same value for live rendering.
///
/// Either renderer draws either kind of picture. `CRTPicture.defaultRenderer` picks VICE for C64 art and
/// CRT-Geom Deluxe for anything else.
///
/// ```swift
/// let renderer = CRTRenderer.vice()
/// let size = try renderer.renderedSize(for: .presentation2x, of: picture)
/// let output = try renderer.render(picture, output: .presentation2x)
/// ```
public enum CRTRenderer: Equatable, Hashable, Sendable {
    /// VICE 3.10's VIC-II PAL CRT emulation and the window presentation of its GTK3 frontend.
    case vice(VICESettings = .default)
    /// MAME 0.289's CRT-Geom Deluxe preset, drawn flat unless its settings curve the tube.
    case crtGeomDeluxe(CRTGeomDeluxeSettings = .default)

    /// The size in pixels that `render(_:output:deviceScale:)` produces for a picture of the given size and pixel
    /// aspect.
    ///
    /// Both renderers use VICE's window geometry. `deviceScale` is the display's device pixels per point,
    /// such as `NSWindow.backingScaleFactor` rounded. Frame the view at the size for `deviceScale` 1,
    /// in points, and give it a drawable of the size for the display's scale.
    public func renderedSize(for output: CRTDisplayOutput, width: Int, height: Int, pixelAspect: CRTPixelAspect,
                             deviceScale: Int = 1) throws -> CRTImageSize {
        try VICERenderer.renderedSize(for: output, width: width, height: height, pixelAspect: pixelAspect,
                                      deviceScale: deviceScale)
    }

    /// As `renderedSize(for:width:height:pixelAspect:deviceScale:)` for a picture, after validating it.
    public func renderedSize(for output: CRTDisplayOutput, of picture: CRTPicture,
                             deviceScale: Int = 1) throws -> CRTImageSize {
        try picture.validate()
        return try renderedSize(for: output, width: picture.width, height: picture.height,
                                pixelAspect: picture.pixelAspect, deviceScale: deviceScale)
    }

    /// The sixteen colors the renderer draws C64 indices in without its CRT effects, in index order: the palette for
    /// a sharp Pixels view of the same artwork beside the CRT output, and for indexed export of what that view shows.
    public var displayPalette: [C64RGBColor] {
        switch self {
        case .vice(let settings): settings.displayPalette()
        case .crtGeomDeluxe(let settings):
            C64ImageImportAnalyzer.canonicalPalette.map(CRTGeomDeluxeColorAdjustment(settings).callAsFunction)
        }
    }

    /// Renders on the CPU. `CRTMetalRenderer` renders the same picture on the GPU, and `CRTMetalSession` encodes it
    /// into a caller-owned command buffer.
    ///
    /// A picture in its own colors is drawn over black. VICE leaves the outermost device columns transparent where
    /// its window is wider than its picture at device scales above one; every other pixel is opaque.
    public func render(_ picture: CRTPicture, output: CRTDisplayOutput = .presentation2x,
                       deviceScale: Int = 1) throws -> CRTRenderedImage {
        switch self {
        case .vice(let settings):
            return try VICERenderer().render(picture, settings: settings, output: output, deviceScale: deviceScale)
        case .crtGeomDeluxe(let settings):
            return try CRTGeomDeluxeRenderer().render(picture, settings: settings, output: output,
                                                      deviceScale: deviceScale)
        }
    }
}
