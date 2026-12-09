import Foundation

/// How VICE fits the frame to its view. VICE's custom aspect mode is intentionally not supported, and the filter is
/// always VICE's default, bicubic; VICE's nearest and linear filters are intentionally not supported.
public enum VICEAspectMode: String, CaseIterable, Identifiable, Sendable {
    /// Stretches the frame over the whole view.
    case off = "Off"
    /// Keeps the picture's pixel aspect, the PAL pixel aspect for C64 art; VICE's default.
    case trueAspect = "True"

    public var id: String { rawValue }
}

/// A view in points with an integer number of device pixels per point.
public struct VICEView: Equatable, Hashable, Sendable {
    public var width: Int
    public var height: Int
    public var scale: Int

    public init(width: Int, height: Int, scale: Int) {
        self.width = width
        self.height = height
        self.scale = scale
    }

    public var deviceWidth: Int { width * scale }
    public var deviceHeight: Int { height * scale }
}

/// Where the frame lands in a view and which texel coordinates each device pixel samples.
public struct VICEPresentationGeometry: Equatable, Sendable {
    public let view: VICEView
    public let textureWidth: Int
    public let textureHeight: Int
    /// The image's share of the view's width and height.
    public let sx: Float
    public let sy: Float
    /// The image rectangle in device pixels, not rounded.
    public let x0: Float
    public let x1: Float
    public let y0: Float
    public let y1: Float
    /// The device pixel columns and rows whose centers lie inside the image rectangle.
    public let columns: Range<Int>
    public let rows: Range<Int>

    /// The geometry of a `textureWidth x textureHeight` texture in a view, or nil for an empty view. True mode keeps
    /// `pixelAspect`.
    public init?(textureWidth: Int, textureHeight: Int, view: VICEView, aspectMode: VICEAspectMode,
                 pixelAspect: CRTPixelAspect = .c64PAL) {
        guard textureWidth > 0, textureHeight > 0, view.width > 0, view.height > 0, view.scale > 0 else { return nil }
        self.view = view
        self.textureWidth = textureWidth
        self.textureHeight = textureHeight

        let viewAspect = Float(view.width) / Float(view.height)
        let aspect = Float(textureWidth) / Float(textureHeight) * pixelAspect.value
        var sx: Float = 1
        var sy: Float = 1
        if aspectMode == .trueAspect {
            if aspect < viewAspect {
                sx = aspect / viewAspect
            } else {
                sy = viewAspect / aspect
            }
        }
        self.sx = sx
        self.sy = sy

        let deviceWidth = Float(view.deviceWidth)
        let deviceHeight = Float(view.deviceHeight)
        x0 = deviceWidth * (1 - sx) / 2
        x1 = deviceWidth * (1 + sx) / 2
        y0 = deviceHeight * (1 - sy) / 2
        y1 = deviceHeight * (1 + sy) / 2
        columns = Self.centers(from: x0, to: x1, limit: view.deviceWidth)
        rows = Self.centers(from: y0, to: y1, limit: view.deviceHeight)
    }

    /// The horizontal texel coordinate that device pixel column `x` samples; texel `i` spans `[i, i + 1)`.
    public func textureX(column x: Int) -> Float {
        Self.textureCoordinate(Float(x) + 0.5, from: x0, to: x1, points: view.width, texels: textureWidth)
    }

    /// The vertical texel coordinate that device pixel row `y` samples; texel row 0 is the top of the frame.
    public func textureY(row y: Int) -> Float {
        Self.textureCoordinate(Float(y) + 0.5, from: y0, to: y1, points: view.height, texels: textureHeight)
    }

    /// The rectangle the whole texture covers in device pixels. The image edges sample half a point's worth of
    /// texels inside the texture edges, so the texture extends slightly beyond the image on every side.
    public var wholeTexture: (x: Double, y: Double, width: Double, height: Double) {
        let width = Double(x1 - x0) * Double(view.width) / Double(view.width - 1)
        let height = Double(y1 - y0) * Double(view.height) / Double(view.height - 1)
        return (Double(x0 + x1) / 2 - width / 2, Double(y0 + y1) / 2 - height / 2, width, height)
    }

    private static func centers(from start: Float, to end: Float, limit: Int) -> Range<Int> {
        let first = min(limit, max(0, Int((start - 0.5).rounded(.up))))
        let last = min(limit, max(first, Int((end - 0.5).rounded(.up))))
        return first..<last
    }

    private static func textureCoordinate(_ center: Float, from start: Float, to end: Float, points: Int,
                                          texels: Int) -> Float {
        let t = (center - start) / (end - start)
        return (0.5 + t * Float(points - 1)) / Float(points) * Float(texels)
    }
}

/// VICE's GTK3 window presentation of the rendered double-size frame: aspect mode, centered image with its texture
/// inset, and the bicubic filter. VICE draws this on the GPU, so it is not reproduced byte for byte.
public enum VICEPresentation {
    /// The PAL pixel aspect of true mode for C64 art, as `f32`.
    public static let palPixelAspect = Float("0.93650794")!
    /// The background around the image in a window: gray 0.5.
    public static let windowBackground: UInt8 = 128
    /// The background around the image in full screen.
    public static let fullScreenBackground: UInt8 = 0
    // A nil background leaves the pixels around the image transparent, for a host to show its own background.

    /// The drawing area, in points, of VICE's window showing a rendered frame at an output scale, `scale` points per
    /// source pixel vertically. At scale 2 it is the minimum size VICE's window opens with: the texture's size,
    /// with the width multiplied by the pixel aspect in `f32` and rounded up in true mode. Other scales scale the
    /// texture size the same way, as when VICE's window is enlarged.
    public static func windowSize(textureWidth: Int, textureHeight: Int, scale: Int = 2,
                                  aspectMode: VICEAspectMode,
                                  pixelAspect: CRTPixelAspect = .c64PAL) -> (width: Int, height: Int) {
        let width = textureWidth * scale / 2
        let height = textureHeight * scale / 2
        switch aspectMode {
        case .off: return (width, height)
        case .trueAspect: return (Int((Float(width) * pixelAspect.value).rounded(.up)), height)
        }
    }

    /// Presents a rendered frame as VICE's window shows it at an output scale on a display with `deviceScale` device
    /// pixels per point. Scale 2 is the window VICE opens with at double size; scale 3 is the same double-size frame
    /// scaled up with the bicubic filter, as VICE shows it in a window enlarged to 3x, since VICE renders its CRT
    /// only at double size. For a 320x200 frame in true mode the windows are 600x400 and 900x600 points, and the
    /// output has `deviceScale` times as many pixels on each side: VICE filters the frame directly into the device
    /// pixels, so a Retina window (`deviceScale` 2) is not the one-pixel-per-point output enlarged.
    ///
    /// VICE rounds its true-aspect window width up to whole points, so the image is up to a point narrower than the
    /// window. At one pixel per point no pixel center falls in that slack; at higher device scales the outermost
    /// columns can, and VICE fills them with its background. They are transparent by default, as the renderers
    /// output them, so a host's own background shows there; pass `windowBackground` for VICE's window.
    public static func present(_ frame: CRTRenderedImage, scale: Int, deviceScale: Int = 1,
                               aspectMode: VICEAspectMode = .trueAspect, pixelAspect: CRTPixelAspect = .c64PAL,
                               background: UInt8? = nil) -> CRTRenderedImage {
        precondition(scale > 0, "Scale must be positive")
        precondition(deviceScale > 0, "Device scale must be positive")
        let size = windowSize(textureWidth: frame.width, textureHeight: frame.height, scale: scale,
                              aspectMode: aspectMode, pixelAspect: pixelAspect)
        return present(frame, in: VICEView(width: size.width, height: size.height, scale: deviceScale),
                       aspectMode: aspectMode, pixelAspect: pixelAspect, background: background)!
    }

    /// The Mitchell-Netravali cubic with `B = C = 1/3`.
    public static func mitchellNetravali(_ x: Float) -> Float {
        let b: Float = 1 / 3
        let c: Float = 1 / 3
        let ax = abs(x)
        if ax < 1 {
            return ((12 - 9 * b - 6 * c) * ax * ax * ax + (-18 + 12 * b + 6 * c) * ax * ax + (6 - 2 * b)) / 6
        }
        if ax < 2 {
            return ((-b - 6 * c) * ax * ax * ax + (6 * b + 30 * c) * ax * ax + (-12 * b - 48 * c) * ax
                + (8 * b + 24 * c)) / 6
        }
        return 0
    }

    /// The four texels and normalized bicubic weights each output position samples along one axis: texels
    /// `n - 2` through `n + 1` with `n = floor(p + 0.5)`, clamped to the texture.
    struct Taps {
        let count = 4
        var index: [Int] = []
        var weight: [Float] = []

        init(coordinates: [Float], texels: Int) {
            index.reserveCapacity(coordinates.count * count)
            weight.reserveCapacity(coordinates.count * count)
            for p in coordinates {
                let n = (p + 0.5).rounded(.down)
                let f = p + 0.5 - n
                let k = VICEPresentation.mitchellNetravali
                let w = [k(f + 1), k(f), k(1 - f), k(2 - f)]
                let sum = w[0] + w[1] + w[2] + w[3]
                for tap in 0..<4 { append(Int(n) - 2 + tap, w[tap] / sum, texels) }
            }
        }

        private mutating func append(_ texel: Int, _ value: Float, _ texels: Int) {
            index.append(min(max(texel, 0), texels - 1))
            weight.append(value)
        }
    }

    private static let unitValues: [Float] = (0...255).map { Float($0) / 255 }

    /// Presents a rendered frame in a view: a `deviceWidth x deviceHeight` image with the frame where VICE draws
    /// it and an opaque gray `background` elsewhere, or transparent pixels for a nil background. Returns nil for an
    /// empty view.
    ///
    /// Both axes' weights apply separably, horizontal first, in `f32` on `T / 255` without intermediate rounding;
    /// the GPU sums the 16 bicubic taps in one pass, and its filtering precision is its own.
    public static func present(_ frame: CRTRenderedImage, in view: VICEView,
                               aspectMode: VICEAspectMode = .trueAspect, pixelAspect: CRTPixelAspect = .c64PAL,
                               background: UInt8? = windowBackground) -> CRTRenderedImage? {
        guard let geometry = VICEPresentationGeometry(textureWidth: frame.width, textureHeight: frame.height,
                                                      view: view, aspectMode: aspectMode,
                                                      pixelAspect: pixelAspect) else { return nil }
        let width = view.deviceWidth
        let height = view.deviceHeight
        var rgba = [UInt8](repeating: background == nil ? 0 : 255, count: width * height * 4)
        if let background, background != 255 {
            for p in 0..<(width * height) {
                rgba[p * 4] = background
                rgba[p * 4 + 1] = background
                rgba[p * 4 + 2] = background
            }
        }
        let columns = geometry.columns
        let rows = geometry.rows
        guard !columns.isEmpty, !rows.isEmpty else { return CRTRenderedImage(width: width, height: height, rgba: rgba) }

        let columnTaps = Taps(coordinates: columns.map(geometry.textureX(column:)),
                              texels: frame.width)
        let rowTaps = Taps(coordinates: rows.map(geometry.textureY(row:)),
                           texels: frame.height)
        let imageWidth = columns.count
        let sourceWidth = frame.width

        // Horizontal pass over every texture row into unit RGB values.
        var horizontal = [Float](repeating: 0, count: frame.height * imageWidth * 3)
        frame.rgba.withUnsafeBufferPointer { source in
            unitValues.withUnsafeBufferPointer { unit in
                horizontal.withUnsafeMutableBufferPointer { target in
                    let target = target
                    DispatchQueue.concurrentPerform(iterations: frame.height) { y in
                        let sourceRow = y * sourceWidth * 4
                        var out = y * imageWidth * 3
                        for j in 0..<imageWidth {
                            var r: Float = 0, g: Float = 0, b: Float = 0
                            for k in 0..<columnTaps.count {
                                let w = columnTaps.weight[j * columnTaps.count + k]
                                let i = sourceRow + columnTaps.index[j * columnTaps.count + k] * 4
                                r += w * unit[Int(source[i])]
                                g += w * unit[Int(source[i + 1])]
                                b += w * unit[Int(source[i + 2])]
                            }
                            target[out] = r
                            target[out + 1] = g
                            target[out + 2] = b
                            out += 3
                        }
                    }
                }
            }
        }

        // Vertical pass into the image's device pixels.
        horizontal.withUnsafeBufferPointer { source in
            rgba.withUnsafeMutableBufferPointer { target in
                let target = target
                DispatchQueue.concurrentPerform(iterations: rows.count) { row in
                    var out = ((rows.lowerBound + row) * width + columns.lowerBound) * 4
                    for x in 0..<imageWidth {
                        var r: Float = 0, g: Float = 0, b: Float = 0
                        for k in 0..<rowTaps.count {
                            let w = rowTaps.weight[row * rowTaps.count + k]
                            let i = (rowTaps.index[row * rowTaps.count + k] * imageWidth + x) * 3
                            r += w * source[i]
                            g += w * source[i + 1]
                            b += w * source[i + 2]
                        }
                        target[out] = byte(r)
                        target[out + 1] = byte(g)
                        target[out + 2] = byte(b)
                        target[out + 3] = 255
                        out += 4
                    }
                }
            }
        }
        return CRTRenderedImage(width: width, height: height, rgba: rgba)
    }

    @inline(__always) private static func byte(_ value: Float) -> UInt8 {
        UInt8((255 * min(1, max(0, value))).rounded())
    }
}
