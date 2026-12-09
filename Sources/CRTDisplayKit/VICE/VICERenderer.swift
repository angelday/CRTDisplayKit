import Foundation

/// Renders pictures with VICE 3.10's VIC-II PAL CRT emulation: x64sc with the CRT filter at double size, and
/// the window presentation of its GTK3 frontend.
///
/// Images render as they are: no border is added, removed, or cropped. A row's output depends on whether its raster
/// line is odd, so the first row's raster line follows from the image size: a 384x272 screenshot of VICE's
/// normal-border screen starts on line 16, a 408x293 one of its full-border screen on line 8, and any other image
/// on line 51, the display window's first line, so a 320x200 image is VICE's display window without borders.
public struct VICERenderer {
    public init() {}

    /// VICE's double-size CRT output, `2 * width` by `2 * height`.
    ///
    /// C64 indices match VICE's output byte for byte. A picture in its own colors enters VICE's PAL filter where an
    /// index's measured color would, as luminance and color difference, and goes through the same blur, delay line,
    /// tone curve and scanlines. Its pixel is read as a color of the canonical palette's space, VICE's CRT-off colors
    /// at its factory settings, so at those settings a canonical color comes out close to its index's output, and the
    /// calibration moves a picture's colors as it moves the C64's. The VIC-II model has no effect on it: its measured
    /// colors are the sixteen indices'. The picture is drawn over black, its alpha ignored, on the raster lines an
    /// indexed image of its size lies on.
    public func renderFrame(_ picture: CRTPicture, settings: VICESettings = .default) throws -> CRTRenderedImage {
        switch picture {
        case .c64(let image):
            try image.validate()
            return VICERenderEngine.render(VICEFrame(image), settings: settings)
        case .rgb(let image):
            return VICERenderEngine.render(image, settings: settings)
        }
    }

    /// The picture as VICE shows it at an output size, in a window of VICE's on a display with `deviceScale` device
    /// pixels per point.
    ///
    /// Presentation outputs use VICE's true aspect mode with the picture's pixel aspect: for C64 art,
    /// `.presentation2x` is the window VICE opens with at double size (600x400 points for a 320x200 image) and
    /// `.presentation3x` the same double-size frame scaled up with VICE's bicubic filter, as VICE shows it in a window
    /// enlarged to 3x (900x600 points), since VICE renders its CRT only at double size. Square-pixel outputs, and
    /// presentation outputs of square pixels, present the frame with the aspect off, except that the scale 2 output
    /// at one pixel per point is the double-size frame itself.
    ///
    /// The output has `deviceScale` pixels per point on each side. VICE filters its frame directly into the device
    /// pixels, so the output for `deviceScale` 2 is VICE's window on a Retina display, not the one-pixel-per-point
    /// output enlarged; show it with one output pixel per device pixel. VICE's window is up to a point wider than
    /// the image, and at device scales above one its outermost columns can fall outside the image, where VICE shows
    /// its background; those pixels are transparent, so the host's background shows there. Every other pixel is
    /// opaque. Presentation is computed on the CPU and matches VICE's window on an Apple GPU within 1 per channel.
    public func render(_ picture: CRTPicture, settings: VICESettings = .default,
                       output: CRTDisplayOutput = .presentation3x, deviceScale: Int = 1) throws -> CRTRenderedImage {
        let presentation = try Self.presentation(for: output, pixelAspect: picture.pixelAspect,
                                                 deviceScale: deviceScale)
        let frame = try renderFrame(picture, settings: settings)
        guard presentation.presents else { return frame }
        return VICEPresentation.present(frame, scale: presentation.scale, deviceScale: deviceScale,
                                        aspectMode: presentation.aspectMode, pixelAspect: picture.pixelAspect)
    }

    /// The size, in pixels, that `render(_:settings:output:deviceScale:)` produces for a picture of the given size
    /// and pixel aspect: VICE's window size in points times `deviceScale`.
    public static func renderedSize(for output: CRTDisplayOutput, width: Int, height: Int,
                                    pixelAspect: CRTPixelAspect = .c64PAL,
                                    deviceScale: Int = 1) throws -> CRTImageSize {
        guard width > 0, height > 0 else { throw CRTRendererError.invalidDimensions(width: width, height: height) }
        let presentation = try presentation(for: output, pixelAspect: pixelAspect, deviceScale: deviceScale)
        let size = VICEPresentation.windowSize(textureWidth: 2 * width, textureHeight: 2 * height,
                                               scale: presentation.scale, aspectMode: presentation.aspectMode,
                                               pixelAspect: pixelAspect)
        return CRTImageSize(width: size.width * deviceScale, height: size.height * deviceScale)
    }

    /// The raster line VICE shows the first row of an image of the given size on.
    public static func firstRasterLine(width: Int, height: Int) -> Int {
        VICEFrame.firstRasterLine(width: width, height: height)
    }

    /// VICE's normal-border screen, its default, and the most of a multi-screen image it shows at once by default.
    public static let normalScreenSize = CRTImageSize(width: VICEFrame.normalScreenSize.width,
                                                      height: VICEFrame.normalScreenSize.height)

    /// Whether VICE could show an image of the given size at once, up to its 408x293 full-border screen. A larger
    /// image is a multi-screen image, of which VICE shows one screen at a time. Rendered whole, any screen-sized part
    /// matches VICE's output for that part except at its edges, because the CRT filter reaches only two pixels to
    /// either side and one line up or down.
    public static func fitsVICEScreen(width: Int, height: Int) -> Bool {
        width <= VICEFrame.fullScreenSize.width && height <= VICEFrame.fullScreenSize.height
    }

    /// The scale and aspect mode of an output at a device scale, and whether the frame is presented in VICE's window:
    /// the scale 2 output with the aspect off at one pixel per point is the double-size frame itself. Square pixels
    /// turn the aspect off, which true mode would reproduce exactly.
    static func presentation(for output: CRTDisplayOutput, pixelAspect: CRTPixelAspect = .c64PAL,
                             deviceScale: Int = 1) throws -> (scale: Int, aspectMode: VICEAspectMode, presents: Bool) {
        let presentation: (scale: Int, aspectMode: VICEAspectMode)
        let trueAspect: VICEAspectMode = pixelAspect == .square ? .off : .trueAspect
        switch output {
        case .presentation2x: presentation = (2, trueAspect)
        case .presentation3x: presentation = (3, trueAspect)
        case .presentation(let scale): presentation = (scale, trueAspect)
        case .squarePixels(let scale): presentation = (scale, .off)
        }
        guard presentation.scale > 0 else { throw CRTRendererError.invalidScale(presentation.scale) }
        guard deviceScale > 0 else { throw CRTRendererError.invalidScale(deviceScale) }
        let frameItself = presentation.scale == 2 && presentation.aspectMode == .off && deviceScale == 1
        return (presentation.scale, presentation.aspectMode, !frameItself)
    }
}
