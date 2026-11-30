import Foundation

/// A frame of VIC-II color indices; row `y` lies on raster line `firstRasterLine + y`.
///
/// The renderer reads the frame as VICE's draw buffer holds it: rows back to back with no gap, so a pixel beyond
/// either end of a row is the adjacent row's pixel from the other end, and index 0 on the raster lines above and
/// below the frame, which VICE clears and does not draw.
struct VICEFrame: Equatable, Sendable {
    let width: Int
    let height: Int
    let firstRasterLine: Int
    /// Row-major indices.
    let indices: [UInt8]

    /// The raster line of the display window's first line.
    static let displayWindowFirstRasterLine = 51
    /// VICE's normal-border screen, its default.
    static let normalScreenSize = (width: 384, height: 272)
    /// VICE's full-border screen, the most it shows at once.
    static let fullScreenSize = (width: 408, height: 293)

    init(width: Int, height: Int, firstRasterLine: Int, indices: [UInt8]) {
        precondition(width > 0 && height > 0, "Frame dimensions must be positive")
        precondition(indices.count == width * height, "Index count must equal width x height")
        self.width = width
        self.height = height
        self.firstRasterLine = firstRasterLine
        self.indices = indices
    }

    /// A frame of an image's indices, starting on the raster line its size implies.
    init(width: Int, height: Int, indices: [UInt8]) {
        self.init(width: width, height: height, firstRasterLine: Self.firstRasterLine(width: width, height: height),
                  indices: indices)
    }

    /// A frame filled with one index.
    init(width: Int, height: Int, firstRasterLine: Int? = nil, filledWith index: UInt8) {
        self.init(width: width, height: height,
                  firstRasterLine: firstRasterLine ?? Self.firstRasterLine(width: width, height: height),
                  indices: Array(repeating: index, count: width * height))
    }

    /// A frame of an image's indices, starting on the raster line its size implies.
    init(_ image: C64IndexedImage) {
        self.init(width: image.width, height: image.height, indices: image.indices)
    }

    /// The raster line VICE shows an image's first row on. A screenshot of VICE's normal-border screen (384x272)
    /// starts on line 16 and one of its full-border screen (408x293) on line 8. Any other image starts on line 51,
    /// the display window's first line, so a 320x200 image is VICE's display window without borders. A row's
    /// output depends on whether its raster line is odd.
    static func firstRasterLine(width: Int, height: Int) -> Int {
        if width == normalScreenSize.width && height == normalScreenSize.height { return 16 }
        if width == fullScreenSize.width && height == fullScreenSize.height { return 8 }
        return displayWindowFirstRasterLine
    }

    /// Whether VICE could show the whole frame at once: a larger frame is a multi-screen image, of which VICE
    /// shows one screen at a time.
    var fitsVICEScreen: Bool {
        width <= Self.fullScreenSize.width && height <= Self.fullScreenSize.height
    }

    /// Whether row `y` lies on an odd raster line.
    func isOddRow(_ y: Int) -> Bool {
        (firstRasterLine + y) & 1 != 0
    }
}
