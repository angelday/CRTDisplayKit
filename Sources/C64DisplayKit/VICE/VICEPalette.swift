import Foundation

extension C64VICESettings {
    /// VICE's palette for these settings with its CRT filter off: the sixteen colors VICE draws without the CRT
    /// emulation and writes into its screenshots, in index order.
    ///
    /// It uses the model's even-line colors and brightness, contrast, saturation, tint, and gamma, as VICE's internal
    /// palette does; blur, scanline shade, the odd-line settings, and the delay line apply only to the CRT filter.
    /// Unlike the CRT filter, it applies tint without rounding it to whole units.
    public func displayPalette() -> [C64RGBColor] {
        let saturation = Float(saturation) / 1000
        let tint = Float(tint) / (Float(2000) / Float(50)) - 25
        let curve = ToneCurve(settings: self)
        return VICEColorModel.evenLine(model).map { color in
            let cb = color.p * saturation
            let cr = (color.q + tint) * saturation
            let r = color.y + f32("1.402") * cr
            let g = color.y - f32("0.344136") * cb - f32("0.714136") * cr
            let b = color.y + f32("1.772") * cb
            return C64RGBColor(r: Self.paletteChannel(r, curve), g: Self.paletteChannel(g, curve),
                               b: Self.paletteChannel(b, curve))
        }
    }

    /// Rounds a YCbCr conversion to a byte, then applies the tone curve and rounds again, as VICE does.
    private static func paletteChannel(_ value: Float, _ curve: ToneCurve) -> UInt8 {
        let linear = min(max(VICETables.truncated(value + 0.5), 0), 255)
        return UInt8(min(VICETables.truncated(curve.g(Float(linear)) + 0.5), 255))
    }
}
