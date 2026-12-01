import Foundation

/// VICE's CRT settings as integers on VICE's resource scales, and the VIC-II model whose colors they apply to.
public struct C64VICESettings: Equatable, Hashable, Sendable {
    public var brightness: Int
    public var contrast: Int
    public var saturation: Int
    public var tint: Int
    public var gamma: Int
    public var blur: Int
    public var scanlineShade: Int
    /// Accepted and displayed, but it has no effect for this color model.
    public var oddLinePhase: Int
    public var oddLineOffset: Int
    /// VICE's "U-only Delayline" (1084 style) instead of the full PAL delay line.
    public var uOnlyDelayLine: Bool
    /// The VIC-II model, a machine setting in VICE.
    public var model: C64VICEModel

    public init(brightness: Int = 1000, contrast: Int = 1250, saturation: Int = 1250, tint: Int = 1000,
                gamma: Int = 1000, blur: Int = 500, scanlineShade: Int = 750, oddLinePhase: Int = 1250,
                oddLineOffset: Int = 750, uOnlyDelayLine: Bool = false, model: C64VICEModel = .default) {
        self.brightness = brightness
        self.contrast = contrast
        self.saturation = saturation
        self.tint = tint
        self.gamma = gamma
        self.blur = blur
        self.scanlineShade = scanlineShade
        self.oddLinePhase = oddLinePhase
        self.oddLineOffset = oddLineOffset
        self.uOnlyDelayLine = uOnlyDelayLine
        self.model = model
    }

    /// VICE's factory color settings, with x64sc's default VIC-II model, the 8565. The canonical palette is
    /// these settings' CRT-off colors.
    public static let `default` = C64VICESettings()

    public subscript(setting: Setting) -> Int {
        get { self[keyPath: setting.keyPath] }
        set { self[keyPath: setting.keyPath] = newValue }
    }

    /// The integer settings, in the order of VICE's settings dialog.
    public enum Setting: String, CaseIterable, Identifiable, Sendable {
        case brightness, contrast, saturation, tint, gamma, blur, scanlineShade, oddLinePhase, oddLineOffset

        public var id: String { rawValue }

        public var title: String {
            switch self {
            case .brightness: "Brightness"
            case .contrast: "Contrast"
            case .saturation: "Saturation"
            case .tint: "Tint"
            case .gamma: "Gamma"
            case .blur: "Blur"
            case .scanlineShade: "Scanline shade"
            case .oddLinePhase: "Odd-line phase"
            case .oddLineOffset: "Odd-line offset"
            }
        }

        public var range: ClosedRange<Int> {
            switch self {
            case .gamma: 0...4000
            case .blur, .scanlineShade: 0...1000
            default: 0...2000
            }
        }

        public var keyPath: WritableKeyPath<C64VICESettings, Int> {
            switch self {
            case .brightness: \.brightness
            case .contrast: \.contrast
            case .saturation: \.saturation
            case .tint: \.tint
            case .gamma: \.gamma
            case .blur: \.blur
            case .scanlineShade: \.scanlineShade
            case .oddLinePhase: \.oddLinePhase
            case .oddLineOffset: \.oddLineOffset
            }
        }

        /// VICE's settings dialog format for a raw value: `100.6%`, `-2.3%`, `1.00`, `+6.3°`.
        /// Rounding to the shown digits is half away from zero.
        public func displayString(for value: Int) -> String {
            switch self {
            case .brightness, .contrast, .saturation, .blur, .scanlineShade:
                return Self.decimal(value, divisor: 10, digits: 1, signed: false) + "%"
            case .tint:
                return Self.decimal(value - 1000, divisor: 40, digits: 1, signed: true) + "%"
            case .gamma:
                return Self.decimal(value, divisor: 1000, digits: 2, signed: false)
            case .oddLinePhase:
                return Self.decimal(value - 1000, divisor: 40, digits: 1, signed: true) + "°"
            case .oddLineOffset:
                return Self.decimal(value - 1000, divisor: 20, digits: 1, signed: true) + "%"
            }
        }

        /// Formats `numerator / divisor` exactly with integer arithmetic.
        private static func decimal(_ numerator: Int, divisor: Int, digits: Int, signed: Bool) -> String {
            var unit = 1
            for _ in 0..<digits { unit *= 10 }
            let magnitude = abs(numerator) * unit
            var scaled = magnitude / divisor
            if (magnitude % divisor) * 2 >= divisor { scaled += 1 }
            let whole = scaled / unit
            let fraction = String(scaled % unit)
            let padded = String(repeating: "0", count: digits - fraction.count) + fraction
            let sign = numerator < 0 && scaled != 0 ? "-" : (signed ? "+" : "")
            return "\(sign)\(whole).\(padded)"
        }
    }
}
