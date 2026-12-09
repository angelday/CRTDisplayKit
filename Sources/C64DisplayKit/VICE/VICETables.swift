import Foundation

/// Values derived from one settings change.
struct VICETables: Sendable {
    let model: C64VICEModel

    /// Chroma scale `S`.
    let chromaScale: Float
    /// Whole-unit tint `T`.
    let tint: Int32
    /// Side and center luma weights `ws` and `wc`.
    let sideWeight: Int32
    let centerWeight: Int32
    /// Odd-line chroma gain `K`; even lines use 32.
    let oddLineGain: Int32
    static let evenLineGain: Int32 = 32

    /// Per-entry tables: the model's sixteen indices, or a full-color picture's colors.
    let luma: [Int32]
    let side: [Int32]
    let center: [Int32]
    let evenU: [Int32]
    let evenV: [Int32]
    let oddU: [Int32]
    let oddV: [Int32]

    /// Tone curve for picture rows over channel values -256...511.
    let picture: [UInt8]
    static let pictureRange = -256...511
    /// Shaded curve for between-line rows over the sum of two channel values, -512...1023, evaluated at half
    /// that sum.
    let between: [UInt8]
    static let betweenRange = -512...1023

    init(settings: C64VICESettings) {
        self.init(settings: settings, model: settings.model)
    }

    init(settings: C64VICESettings, model: C64VICEModel) {
        self.init(settings: settings, model: model, even: VICEColorModel.evenLine(model),
                  odd: VICEColorModel.oddLine(model))
    }

    /// Tables whose entries are a full-color picture's colors (`VICEFullColor`) rather than the model's sixteen.
    /// An entry has the same color on both line kinds, so its odd-line chroma equals its even-line chroma; the
    /// odd-line gain still applies.
    init(settings: C64VICESettings, fullColor colors: [VICEColorModel.LineColor]) {
        self.init(settings: settings, model: settings.model, even: colors, odd: nil)
    }

    /// `odd` holds the odd-line colors at phase 180; nil gives the odd lines the even lines' chroma.
    private init(settings: C64VICESettings, model: C64VICEModel, even: [VICEColorModel.LineColor],
                 odd: [VICEColorModel.LineColor]?) {
        self.model = model

        let s = settings
        chromaScale = (Float(s.saturation) * f32("0.256")) * f32("1.75")
        tint = Self.truncated((Float(s.tint) * f32("0.025")) - 25)
        let ws = Int32(truncatingIfNeeded: 64 * s.blur / 1000)
        sideWeight = ws
        centerWeight = 255 - 2 * ws
        oddLineGain = Self.truncated(((Float(s.oddLineOffset) * f32("0.00075")) + f32("0.25")) * 32)

        let scaleS = chromaScale
        let tintF = Float(tint)
        luma = even.map { Self.truncated($0.y * 256) }
        side = luma.map { $0 &* ws }
        center = luma.map { $0 &* (255 - 2 * ws) }
        evenU = even.map { Self.truncated($0.p * scaleS) }
        evenV = even.map { Self.truncated(($0.q + tintF) * scaleS) }
        if let odd {
            oddU = odd.map { 0 &- Self.truncated($0.p * scaleS) }
            oddV = odd.map { 0 &- Self.truncated(($0.q - tintF) * scaleS) }
        } else {
            oddU = evenU
            oddV = evenV
        }

        let curve = ToneCurve(settings: settings)
        picture = Self.pictureRange.map { k in
            UInt8(min(255, Self.truncated(curve.g(Float(k)))))
        }
        let shade = curve.shade
        between = Self.betweenRange.map { n in
            let x = Float(Double(n) / 2)
            return UInt8(min(255, Self.truncated(curve.g(x) * shade)))
        }
    }

    /// Rounds toward zero; non-finite or out-of-range values, unreachable within the settings ranges, saturate.
    @inline(__always) static func truncated(_ x: Float) -> Int32 {
        guard x.isFinite else { return x.isNaN ? 0 : (x > 0 ? Int32.max : Int32.min) }
        let t = x.rounded(.towardZero)
        if t >= 2_147_483_648 { return Int32.max }
        if t < -2_147_483_648 { return Int32.min }
        return Int32(t)
    }

    @inline(__always) func pictureValue(_ channel: Int32) -> UInt8 {
        let k = min(max(Int(channel), Self.pictureRange.lowerBound), Self.pictureRange.upperBound)
        return picture[k + 256]
    }

    @inline(__always) func betweenValue(_ n: Int32) -> UInt8 {
        let k = min(max(Int(n), Self.betweenRange.lowerBound), Self.betweenRange.upperBound)
        return between[k - Self.betweenRange.lowerBound]
    }
}

/// The tone curve `G` shared by picture and between-line rows.
struct ToneCurve {
    let brightness: Float
    let contrast: Float
    let gamma: Float
    let shade: Float
    let factor: Double

    init(settings: C64VICESettings) {
        brightness = Float(settings.brightness - 1000) * f32("0.128")
        contrast = Float(settings.contrast) / 1000
        gamma = Float(settings.gamma) / 1000
        shade = Float(settings.scanlineShade) / 1000
        factor = pow(255, Double(1 - gamma))
    }

    @inline(__always) func g(_ x: Float) -> Float {
        let x1 = (x + brightness) * contrast
        if x1 <= 0 { return 0 }
        return max(0, Float(factor * pow(Double(x1), Double(gamma))))
    }
}
