import Foundation

/// The picture's colors before CRT-Geom Deluxe's passes: MAME's screen brightness and contrast, then the color
/// saturation of MAME's HLSL color pass, with eight bits per channel after each, as MAME's textures keep them.
///
/// MAME applies brightness and contrast to every screen before its shader chain, through a 256-entry table per channel
/// (`apply_brightness_contrast_gamma` in `rendutil.h`). The Deluxe chain has no saturation, so it is taken from the
/// HLSL chain's color pass (`fs_saturation`). At the defaults nothing changes: MAME skips its table then, and a
/// saturation of 1 keeps every color.
struct CRTGeomDeluxeColorAdjustment: Sendable {
    /// Each channel's byte after brightness and contrast, or nil when both are at their defaults.
    private let levels: [UInt8]?
    /// The saturation, or nil at its default.
    private let saturation: Float?

    init(_ settings: CRTGeomDeluxeSettings) {
        let settings = settings.clamped
        // MAME's sliders hold thousandths, which `float(newval) * 0.001F` turns into the screen's settings.
        let brightness = Float(Int32((settings.brightness * 1000).rounded())) * 0.001
        let contrast = Float(Int32((settings.contrast * 1000).rounded())) * 0.001
        if brightness != 1 || contrast != 1 {
            levels = (0...255).map { value in
                // At MAME's default gamma of 1, whose power changes nothing.
                let unit = Float(value) * (1 / 255 as Float)
                let adjusted = min(max(unit * contrast + brightness - 1, 0), 1)
                // Truncated, as `u8(result * 255.0f)` does.
                return UInt8(adjusted * 255)
            }
        } else {
            levels = nil
        }
        let saturation = Float(settings.saturation)
        self.saturation = saturation == 1 ? nil : saturation
    }

    /// Whether every color stays as it is.
    var isIdentity: Bool { levels == nil && saturation == nil }

    func callAsFunction(_ color: C64RGBColor) -> C64RGBColor {
        let (r, g, b) = adjusted(color.r, color.g, color.b)
        return C64RGBColor(r: r, g: g, b: b)
    }

    /// Adjusts the first three bytes of every `stride` bytes, leaving any others, such as alpha, as they are.
    func apply(to bytes: inout [UInt8], stride: Int) {
        guard !isIdentity else { return }
        let count = bytes.count / stride
        bytes.withUnsafeMutableBufferPointer { bytes in
            let bytes = bytes
            let rows = max(1, min(count / 4096, ProcessInfo.processInfo.activeProcessorCount * 4))
            DispatchQueue.concurrentPerform(iterations: rows) { row in
                for pixel in (count * row / rows)..<(count * (row + 1) / rows) {
                    let offset = pixel * stride
                    (bytes[offset], bytes[offset + 1], bytes[offset + 2])
                        = adjusted(bytes[offset], bytes[offset + 1], bytes[offset + 2])
                }
            }
        }
    }

    @inline(__always) private func adjusted(_ r: UInt8, _ g: UInt8, _ b: UInt8) -> (UInt8, UInt8, UInt8) {
        var (r, g, b) = (r, g, b)
        if let levels {
            (r, g, b) = (levels[Int(r)], levels[Int(g)], levels[Int(b)])
        }
        guard let saturation else { return (r, g, b) }
        let unit = CRTGeomDeluxeTexel.unit
        let (red, green, blue) = (unit[Int(r)], unit[Int(g)], unit[Int(b)])
        let grey = red * 0.299 + green * 0.587 + blue * 0.114
        return (CRTGeomDeluxeTexel.byte(grey + (red - grey) * saturation),
                CRTGeomDeluxeTexel.byte(grey + (green - grey) * saturation),
                CRTGeomDeluxeTexel.byte(grey + (blue - grey) * saturation))
    }
}

/// A channel of one of the shaders' `.rgba8Unorm` textures.
enum CRTGeomDeluxeTexel {
    /// Each byte's unit value.
    static let unit: [Float] = (0...255).map { Float($0) / 255 }

    /// A unit value written to an eight-bit texture: clamped, rounded to the nearest byte, and 0 for not a number.
    @inline(__always) static func byte(_ value: Float) -> UInt8 {
        guard value > 0 else { return 0 }
        guard value < 1 else { return 255 }
        return UInt8((value * 255).rounded(.toNearestOrEven))
    }
}
