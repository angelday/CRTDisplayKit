import Foundation

/// How a full-color pixel enters VICE's PAL filter: at the point where an index's measured color would, as
/// luminance `Y` and the color differences `P` and `Q` in the color model's units. Everything after that point, the
/// blur, the delay line, the odd-line gain, the conversion to RGB, the tone curve and the scanlines, is the filter
/// C64 indices go through.
///
/// A pixel is read as a color of the canonical palette's space: VICE's CRT-off colors at its factory settings. The
/// mapping inverts that palette's conversion, BT.601 YCbCr with 125% saturation and 125% contrast, whose
/// brightness, tint and gamma are neutral. So a canonical color enters the filter close to how its index does, and
/// the calibration and the CRT move a picture's colors as they move the C64's. A pixel has the same color on even
/// and odd lines: the VIC-II's line-to-line chroma differences belong to its sixteen measured colors.
enum VICEFullColor {
    /// `Y`, `P` and `Q` as weighted sums of a pixel's red, green and blue bytes.
    struct Coefficients: Equatable, Sendable {
        let yR: Float, yG: Float, yB: Float
        let pR: Float, pG: Float, pB: Float
        let qR: Float, qG: Float, qB: Float
    }

    static let coefficients: Coefficients = {
        let factory = C64VICESettings.default
        let contrast = Double(factory.contrast) / 1000
        let saturation = Double(factory.saturation) / 1000
        // BT.601 luma weights, the ones VICE's palette conversion implies: 1.402 = 2(1 - kr), 1.772 = 2(1 - kb).
        let kr = 0.299
        let kg = 0.587
        let kb = 0.114
        // Before its tone curve the palette's channel is the byte over the contrast. Y is that channel's luma, and
        // P and Q are its Cb and Cr over the saturation.
        let p = contrast * 1.772 * saturation
        let q = contrast * 1.402 * saturation
        return Coefficients(yR: Float(kr / contrast), yG: Float(kg / contrast), yB: Float(kb / contrast),
                            pR: Float(-kr / p), pG: Float(-kg / p), pB: Float((1 - kb) / p),
                            qR: Float((1 - kr) / q), qG: Float(-kg / q), qB: Float(-kb / q))
    }()

    /// The color of a pixel's red, green and blue bytes. The sums run in this order, without fused multiply-adds,
    /// in the Metal kernel too.
    static func lineColor(r: UInt8, g: UInt8, b: UInt8) -> VICEColorModel.LineColor {
        let k = coefficients
        let red = Float(r)
        let green = Float(g)
        let blue = Float(b)
        let y = (k.yR * red + k.yG * green) + k.yB * blue
        let p = (k.pR * red + k.pG * green) + k.pB * blue
        let q = (k.qR * red + k.qG * green) + k.qB * blue
        return VICEColorModel.LineColor(y: y, p: p, q: q)
    }

    /// The frame of a full-color picture as the filter reads it: the picture's distinct colors are its table
    /// entries, with black first, which the cleared lines around the frame read as they read index 0.
    static func entries(of picture: C64FullColorImage) -> (entries: [Int], colors: [VICEColorModel.LineColor]) {
        var entries = [Int]()
        entries.reserveCapacity(picture.width * picture.height)
        var entryOfColor: [UInt32: Int] = [0: 0]
        var colors = [lineColor(r: 0, g: 0, b: 0)]
        picture.rgba.withUnsafeBufferPointer { rgba in
            for offset in stride(from: 0, to: rgba.count, by: 4) {
                let r = rgba[offset]
                let g = rgba[offset + 1]
                let b = rgba[offset + 2]
                let key = UInt32(r) | UInt32(g) << 8 | UInt32(b) << 16
                if let entry = entryOfColor[key] {
                    entries.append(entry)
                } else {
                    entryOfColor[key] = colors.count
                    entries.append(colors.count)
                    colors.append(lineColor(r: r, g: g, b: b))
                }
            }
        }
        return (entries, colors)
    }
}
