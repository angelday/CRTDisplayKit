import Foundation

/// The shape of a picture's pixels as its system showed them on a 4:3 tube: a pixel's width divided by its height.
/// Presentation outputs apply it; square-pixel outputs ignore it.
///
/// C64 art always uses `c64PAL`, VICE's PAL aspect. A picture in its own colors is square unless it says otherwise.
/// The presets for other systems divide the square-pixel rate of a 240- or 288-line picture on a 4:3 tube,
/// 6 3/22 MHz for NTSC and 7.375 MHz for PAL, by the mode's pixel clock. A mode with twice as many pixels per line,
/// such as Amiga high resolution, has half its low-resolution aspect.
public struct CRTPixelAspect: Hashable, Sendable {
    /// Width over height, as `f32`, the precision of the presentation geometry.
    public let value: Float

    /// A pixel aspect from 1/4 to 4, or nil for anything else.
    public init?(_ value: Float) {
        guard value.isFinite, (0.25...4).contains(value) else { return nil }
        self.value = value
    }

    /// As `init?(_: Float)`, rounded to `f32`.
    public init?(_ value: Double) {
        self.init(Float(value))
    }

    private init(exactly value: Float) {
        self.value = value
    }

    /// Square pixels.
    public static let square = CRTPixelAspect(exactly: 1)
    /// VICE's PAL pixel aspect, 0.93650794, which its true aspect mode applies to the C64's pixels.
    public static let c64PAL = CRTPixelAspect(exactly: VICEPresentation.palPixelAspect)
    /// Amiga low resolution, 320 pixels wide, on PAL: 7.375 MHz over the 7.09379 MHz pixel clock.
    public static let amigaPAL = CRTPixelAspect(exactly: Float(7.375 / 7.09379))
    /// Amiga low resolution, 320 pixels wide, on NTSC: 6/7, against the 7.15909 MHz pixel clock.
    public static let amigaNTSC = CRTPixelAspect(exactly: Float(6.0 / 7.0))
    /// Super NES, 256 pixels wide, on NTSC: 8/7, against the 5.36932 MHz pixel clock. The Mega Drive's 256-pixel
    /// mode has the same clock and aspect.
    public static let snes = CRTPixelAspect(exactly: Float(8.0 / 7.0))
    /// Mega Drive, 320 pixels wide, on NTSC: 32/35, against the 6.71165 MHz pixel clock.
    public static let megaDrive = CRTPixelAspect(exactly: Float(32.0 / 35.0))
    /// Neo Geo, 320 pixels wide, on its 60 Hz monitor: 45/44, against the 6 MHz pixel clock.
    public static let neoGeo = CRTPixelAspect(exactly: Float(45.0 / 44.0))
    /// VGA's 320x200 mode on a 4:3 monitor: 5/6.
    public static let vga = CRTPixelAspect(exactly: Float(5.0 / 6.0))

    /// The presets by the names the command-line tool takes.
    public static let presets: [(name: String, aspect: CRTPixelAspect)] = [
        ("square", .square), ("c64", .c64PAL), ("amiga-pal", .amigaPAL), ("amiga-ntsc", .amigaNTSC),
        ("snes", .snes), ("mega-drive", .megaDrive), ("neo-geo", .neoGeo), ("vga", .vga),
    ]
}
