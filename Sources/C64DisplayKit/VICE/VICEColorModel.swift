import Foundation

/// The nearest `f32` to a decimal constant, parsed with correct rounding.
@inline(__always) func f32(_ decimal: String) -> Float {
    guard let value = Float(decimal) else { preconditionFailure("Invalid decimal constant \(decimal)") }
    return value
}

/// The nearest `f64` to a decimal constant, parsed with correct rounding.
@inline(__always) func f64(_ decimal: String) -> Double {
    guard let value = Double(decimal) else { preconditionFailure("Invalid decimal constant \(decimal)") }
    return value
}

/// A PAL VIC-II chip model, as x64sc offers them. Each has its own measured color table; nothing else differs.
public enum C64VICEModel: String, CaseIterable, Identifiable, Sendable {
    /// The first PAL VIC-II revision, with five luminance levels: x64sc's 6569R1, or "old PAL".
    case mos6569R1 = "6569R1"
    /// The original PAL VIC-II in its later revisions, with nine luminance levels.
    case mos6569 = "6569"
    /// The later PAL VIC-II, and x64sc's default.
    case mos8565 = "8565"

    /// x64sc's default.
    public static let `default` = C64VICEModel.mos8565

    public var id: String { rawValue }

    /// The value in VICE configuration files and command lines: `6569r1`, `6569`, or `8565`.
    public var configurationValue: String { rawValue.lowercased() }

    public init?(configurationValue: String) {
        guard let model = Self.allCases.first(where: { $0.configurationValue == configurationValue.lowercased() }) else {
            return nil
        }
        self = model
    }
}

/// The VIC-II PAL color model: measured luminance and per-line chroma for the sixteen indices.
enum VICEColorModel {
    /// One color's luminance and chroma in 0...255 units for one line kind.
    struct LineColor: Equatable, Sendable {
        /// Luminance `Y`.
        let y: Float
        /// Blue difference `P`.
        let p: Float
        /// Red difference `Q`.
        let q: Float
    }

    struct Measurement {
        let luminance: String
        let evenAngle: String
        let evenAmplitude: String
        let oddAngle: String
        let oddAmplitude: String
        let sign: Int
    }

    /// Measured values in index order, kept as decimal text so each converts with one correct rounding.
    static func measurements(_ model: C64VICEModel) -> [Measurement] {
        switch model {
        case .mos6569R1: measurements6569R1
        case .mos6569: measurements6569
        case .mos8565: measurements8565
        }
    }

    static let measurements6569: [Measurement] = [
        Measurement(luminance: "0.000", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "1.000", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "0.306", evenAngle: "89.00", evenAmplitude: "0.202", oddAngle: "102.00", oddAmplitude: "0.232", sign: 1),
        Measurement(luminance: "0.639", evenAngle: "89.25", evenAmplitude: "0.191", oddAngle: "101.75", oddAmplitude: "0.228", sign: -1),
        Measurement(luminance: "0.363", evenAngle: "-131.50", evenAmplitude: "0.226", oddAngle: "-120.50", oddAmplitude: "0.211", sign: -1),
        Measurement(luminance: "0.500", evenAngle: "235.45", evenAmplitude: "0.222", oddAngle: "247.95", oddAmplitude: "0.205", sign: 1),
        Measurement(luminance: "0.237", evenAngle: "-372.40", evenAmplitude: "0.234", oddAngle: "3.60", oddAmplitude: "0.200", sign: 1),
        Measurement(luminance: "0.763", evenAngle: "-11.40", evenAmplitude: "0.231", oddAngle: "2.60", oddAmplitude: "0.191", sign: -1),
        Measurement(luminance: "0.363", evenAngle: "-58.00", evenAmplitude: "0.213", oddAngle: "-45.50", oddAmplitude: "0.221", sign: -1),
        Measurement(luminance: "0.237", evenAngle: "140.00", evenAmplitude: "0.226", oddAngle: "153.00", oddAmplitude: "0.202", sign: 1),
        Measurement(luminance: "0.500", evenAngle: "89.00", evenAmplitude: "0.202", oddAngle: "102.00", oddAmplitude: "0.232", sign: 1),
        Measurement(luminance: "0.306", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "0.461", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "0.763", evenAngle: "-124.55", evenAmplitude: "0.222", oddAngle: "-112.05", oddAmplitude: "0.205", sign: 1),
        Measurement(luminance: "0.461", evenAngle: "-372.40", evenAmplitude: "0.234", oddAngle: "3.60", oddAmplitude: "0.200", sign: 1),
        Measurement(luminance: "0.639", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
    ]

    /// The 8565's luminances and signs equal the 6569's; its angles and amplitudes differ.
    static let measurements8565: [Measurement] = [
        Measurement(luminance: "0.000", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "1.000", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "0.306", evenAngle: "93.50", evenAmplitude: "0.212", oddAngle: "111.50", oddAmplitude: "0.215", sign: 1),
        Measurement(luminance: "0.639", evenAngle: "93.00", evenAmplitude: "0.215", oddAngle: "110.00", oddAmplitude: "0.217", sign: -1),
        Measurement(luminance: "0.363", evenAngle: "-137.00", evenAmplitude: "0.214", oddAngle: "-121.00", oddAmplitude: "0.213", sign: -1),
        Measurement(luminance: "0.500", evenAngle: "231.70", evenAmplitude: "0.216", oddAngle: "245.70", oddAmplitude: "0.212", sign: 1),
        Measurement(luminance: "0.237", evenAngle: "-384.40", evenAmplitude: "0.215", oddAngle: "-5.40", oddAmplitude: "0.213", sign: 1),
        Measurement(luminance: "0.763", evenAngle: "-10.40", evenAmplitude: "0.215", oddAngle: "-19.40", oddAmplitude: "0.214", sign: -1),
        Measurement(luminance: "0.363", evenAngle: "-60.00", evenAmplitude: "0.211", oddAngle: "-48.00", oddAmplitude: "0.215", sign: -1),
        Measurement(luminance: "0.237", evenAngle: "146.50", evenAmplitude: "0.212", oddAngle: "145.50", oddAmplitude: "0.213", sign: 1),
        Measurement(luminance: "0.500", evenAngle: "93.50", evenAmplitude: "0.212", oddAngle: "111.50", oddAmplitude: "0.215", sign: 1),
        Measurement(luminance: "0.306", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "0.461", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
        Measurement(luminance: "0.763", evenAngle: "-128.30", evenAmplitude: "0.216", oddAngle: "-114.30", oddAmplitude: "0.212", sign: 1),
        Measurement(luminance: "0.461", evenAngle: "-384.40", evenAmplitude: "0.215", oddAngle: "-5.40", oddAmplitude: "0.213", sign: 1),
        Measurement(luminance: "0.639", evenAngle: "0", evenAmplitude: "0.000", oddAngle: "0", oddAmplitude: "0.000", sign: 0),
    ]

    /// The 6569R1's chroma equals the 6569's; it has five luminance levels: 0, 0.237, 0.500, 0.763, and 1.
    static let measurements6569R1: [Measurement] = zip(measurements6569, [
        "0.000", "1.000", "0.237", "0.763", "0.500", "0.500", "0.237", "0.763",
        "0.500", "0.237", "0.500", "0.237", "0.500", "0.763", "0.500", "0.763",
    ]).map { m, luminance in
        Measurement(luminance: luminance, evenAngle: m.evenAngle, evenAmplitude: m.evenAmplitude,
                    oddAngle: m.oddAngle, oddAmplitude: m.oddAmplitude, sign: m.sign)
    }

    static let colorCount = 16

    private static let lines: [C64VICEModel: (even: [LineColor], odd: [LineColor])] = Dictionary(
        uniqueKeysWithValues: C64VICEModel.allCases.map { model in
            let measurements = Self.measurements(model)
            return (model, (measurements.map { lineColor($0, odd: false) }, measurements.map { lineColor($0, odd: true) }))
        })

    /// Even-line colors (phase 0) in index order.
    static func evenLine(_ model: C64VICEModel) -> [LineColor] {
        lines[model]!.even
    }

    /// Odd-line colors (phase 180) in index order.
    static func oddLine(_ model: C64VICEModel) -> [LineColor] {
        lines[model]!.odd
    }

    static func lineColor(_ m: Measurement, odd: Bool) -> LineColor {
        let y = Float(f64(m.luminance) * 256)
        let amplitude = Float(f64(odd ? m.oddAmplitude : m.evenAmplitude) * 256)
        let a = amplitude / f32("1.75")
        let phase: Float = odd ? 180 : 0
        let t = f32(odd ? m.oddAngle : m.evenAngle) + phase
        let radiansPerDegree = Double.pi / 180
        let u = Float(Double(a) * cos(Double(t) * radiansPerDegree))
        let v = Float(Double(a) * sin(Double(t) * radiansPerDegree))
        var p = u / f32("0.493111")
        var q = v / f32("0.877283")
        switch m.sign {
        case 0:
            p = 0
            q = 0
        case -1:
            p = -p
            q = -q
        default:
            break
        }
        return LineColor(y: y, p: p, q: q)
    }
}
