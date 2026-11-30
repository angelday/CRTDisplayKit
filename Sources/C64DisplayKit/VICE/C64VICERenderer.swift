import Foundation

public enum C64VICERendererError: Error, Equatable {
    /// VICE's CRT output is always double size, so `.signalRGB` has no VICE equivalent.
    case unsupportedOutput(C64DisplayOutput)
}

/// Renders indexed images with VICE 3.10's VIC-II PAL CRT emulation: x64sc with the CRT filter at double size, and
/// the window presentation of its GTK3 frontend.
///
/// Images render as they are: no border is added, removed, or cropped. A row's output depends on whether its raster
/// line is odd, so the first row's raster line follows from the image size: a 384x272 screenshot of VICE's
/// normal-border screen starts on line 16, a 408x293 one of its full-border screen on line 8, and any other image
/// on line 51, the display window's first line, so a 320x200 image is VICE's display window without borders.
public struct C64VICERenderer {
    public init() {}

    /// VICE's double-size CRT output, `2 * width` by `2 * height`, which matches VICE's output byte for byte.
    public func renderFrame(_ image: C64IndexedImage, settings: C64VICESettings = .default) throws -> C64RenderedImage {
        try image.validate()
        return VICERenderEngine.render(VICEFrame(image), settings: settings)
    }

    /// The image as VICE shows it at an output size, one pixel per point of VICE's window.
    ///
    /// Presentation outputs use VICE's true aspect: `.presentation2x` is the window VICE opens with at double size
    /// (600x400 for a 320x200 image) and `.presentation3x` the same double-size frame scaled up with VICE's bicubic
    /// filter, as VICE shows it in a window enlarged to 3x (900x600), since VICE renders its CRT only at double size.
    /// `.squarePixels(scale: 2)` is the double-size frame itself, and other square-pixel scales present it with the
    /// aspect off. `.signalRGB` is not supported. Presentation is computed on the CPU and matches VICE's window on an
    /// Apple GPU within 1 per channel.
    public func render(_ image: C64IndexedImage, settings: C64VICESettings = .default,
                       output: C64DisplayOutput = .presentation3x) throws -> C64RenderedImage {
        let presentation = try Self.presentation(for: output)
        let frame = try renderFrame(image, settings: settings)
        if presentation.scale == 2 && presentation.aspectMode == .off { return frame }
        return C64VICEPresentation.present(frame, scale: presentation.scale, aspectMode: presentation.aspectMode)
    }

    /// The size `render(_:settings:output:)` produces for an image of the given size.
    public static func renderedSize(for output: C64DisplayOutput, width: Int, height: Int) throws -> C64DisplayImageSize {
        guard width > 0, height > 0 else { throw C64DisplayRendererError.invalidDimensions(width: width, height: height) }
        let presentation = try presentation(for: output)
        let size = C64VICEPresentation.windowSize(textureWidth: 2 * width, textureHeight: 2 * height,
                                                  scale: presentation.scale, aspectMode: presentation.aspectMode)
        return C64DisplayImageSize(width: size.width, height: size.height)
    }

    /// The raster line VICE shows the first row of an image of the given size on.
    public static func firstRasterLine(width: Int, height: Int) -> Int {
        VICEFrame.firstRasterLine(width: width, height: height)
    }

    /// VICE's normal-border screen, its default, and the most of a multi-screen image it shows at once by default.
    public static let normalScreenSize = C64DisplayImageSize(width: VICEFrame.normalScreenSize.width,
                                                             height: VICEFrame.normalScreenSize.height)

    /// Whether VICE could show an image of the given size at once, up to its 408x293 full-border screen. A larger
    /// image is a multi-screen image, of which VICE shows one screen at a time. Rendered whole, any screen-sized part
    /// matches VICE's output for that part except at its edges, because the CRT filter reaches only two pixels to
    /// either side and one line up or down.
    public static func fitsVICEScreen(width: Int, height: Int) -> Bool {
        width <= VICEFrame.fullScreenSize.width && height <= VICEFrame.fullScreenSize.height
    }

    /// The scale and aspect mode of an output; `.squarePixels(scale: 2)` is the double-size frame itself.
    static func presentation(for output: C64DisplayOutput) throws -> (scale: Int, aspectMode: C64VICEAspectMode) {
        let presentation: (scale: Int, aspectMode: C64VICEAspectMode)
        switch output {
        case .signalRGB: throw C64VICERendererError.unsupportedOutput(output)
        case .presentation2x: presentation = (2, .trueAspect)
        case .presentation3x: presentation = (3, .trueAspect)
        case .presentation(let scale): presentation = (scale, .trueAspect)
        case .squarePixels(let scale): presentation = (scale, .off)
        }
        guard presentation.scale > 0 else { throw C64DisplayRendererError.invalidScale(presentation.scale) }
        return presentation
    }
}
