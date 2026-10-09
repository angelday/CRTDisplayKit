// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

public struct ColodoreRGB: Equatable {
    public let r: UInt8
    public let g: UInt8
    public let b: UInt8

    public init(r: UInt8, g: UInt8, b: UInt8) {
        self.r = r
        self.g = g
        self.b = b
    }

    public var hexString: String {
        String(format: "#%02x%02x%02x", r, g, b)
    }
}

public struct ColodoreSettingsReference: Equatable {
    public var brightness: Double
    public var contrast: Double
    public var saturation: Double
    public var sourceGamma: Double
    public var targetGamma: Double
    public var phase: Double
    public var contrastBoost: Double
    public var invertV: Bool
    public var earlyLuma: Bool

    public static let `default` = ColodoreSettingsReference()

    public init(brightness: Double = 50,
                contrast: Double = 100,
                saturation: Double = 50,
                sourceGamma: Double = 2.8,
                targetGamma: Double = 2.2,
                phase: Double = 0,
                contrastBoost: Double = 1.0 / 5.0,
                invertV: Bool = false,
                earlyLuma: Bool = false) {
        self.brightness = brightness
        self.contrast = contrast
        self.saturation = saturation
        self.sourceGamma = sourceGamma
        self.targetGamma = targetGamma
        self.phase = phase
        self.contrastBoost = contrastBoost
        self.invertV = invertV
        self.earlyLuma = earlyLuma
    }
}

public struct ColodoreDisplayEffectsReference: Equatable {
    public var hanoverBars: Bool
    public var chromaSubsampling: Bool
    public var delayLine: Bool
    public var delayType: ColodoreDelayTypeReference

    public static let `default` = ColodoreDisplayEffectsReference()
    public static let none = ColodoreDisplayEffectsReference(hanoverBars: false,
                                                            chromaSubsampling: false,
                                                            delayLine: false)

    public init(hanoverBars: Bool = true,
                chromaSubsampling: Bool = true,
                delayLine: Bool = true,
                delayType: ColodoreDelayTypeReference = .uOnly1084) {
        self.hanoverBars = hanoverBars
        self.chromaSubsampling = chromaSubsampling
        self.delayLine = delayLine
        self.delayType = delayType
    }
}

enum ColodoreByteMath {
    nonisolated static func byte(_ value: Double) -> UInt8 {
        guard value.isFinite else { return 0 }
        return UInt8(clamp(value.rounded(), 0, 255))
    }

    private nonisolated static func clamp(_ value: Double, _ lowerBound: Double, _ upperBound: Double) -> Double {
        min(max(value, lowerBound), upperBound)
    }
}

public enum ColodoreDelayTypeReference: Equatable {
    case uOnly1084
    case fullChroma

    public var label: String {
        switch self {
        case .uOnly1084:
            return "U Only 1084S"
        case .fullChroma:
            return "U + V Delay"
        }
    }
}

struct ColodoreYUV {
    var y: Double
    var u: Double
    var v: Double
}

enum ColodoreSignalRenderer {
    static func vicIISignalPalette(settings: ColodoreSettingsReference = .default) -> [ColodoreYUV] {
        let lumas = vicIILumas(earlyLuma: settings.earlyLuma)
        let angles: [Double?] = [
            nil,
            nil,
            4,
            4 + 8,
            2,
            2 + 8,
            7 + 8,
            7,
            5,
            6,
            4,
            nil,
            nil,
            2 + 8,
            7 + 8,
            nil,
        ]

        let contrast = settings.contrast / 100.0 + settings.contrastBoost
        let saturation = settings.saturation / 1.25
        let brightness = settings.brightness - 50

        return (0..<16).map { index in
            var y = luma(lumas[index])
            let chromaAngle = angles[index]
            var u = chromaAngle.map { saturation * cos(angle($0, phase: settings.phase)) } ?? 0
            var v = chromaAngle.map { saturation * sin(angle($0, phase: settings.phase)) } ?? 0
            if settings.invertV {
                v *= -1
            }

            y *= contrast
            u *= contrast
            v *= contrast
            y += brightness

            return ColodoreYUV(y: y, u: u, v: v)
        }
    }

    static func renderRGB(signal: ColodoreYUV,
                          settings: ColodoreSettingsReference = .default) -> ColodoreRGB {
        ColodoreRGB(
            r: ColodoreByteMath.byte(gammaPepto(yuv2r(signal.y, signal.v), settings: settings)),
            g: ColodoreByteMath.byte(gammaPepto(yuv2g(signal.y, signal.u, signal.v), settings: settings)),
            b: ColodoreByteMath.byte(gammaPepto(yuv2b(signal.y, signal.u), settings: settings))
        )
    }

    static func renderRGBPalette(settings: ColodoreSettingsReference = .default) -> [ColodoreRGB] {
        vicIISignalPalette(settings: settings).map { signal in
            renderRGB(signal: signal, settings: settings)
        }
    }

    static func signal(_ signal: ColodoreYUV, applyingHanoverBarsForLine line: Int) -> ColodoreYUV {
        let oddAngle = 360.0 / 16.0 * .pi / 180.0
        let oddCos = cos(oddAngle)
        let oddSin = sin(oddAngle)
        let lineSign = line.isMultiple(of: 2) ? 1.0 : -1.0

        return ColodoreYUV(y: signal.y,
                           u: signal.u * oddCos - signal.v * oddSin * lineSign,
                           v: signal.v * oddCos + signal.u * oddSin * lineSign)
    }

    private static func vicIILumas(earlyLuma: Bool) -> [Double] {
        if earlyLuma {
            var lumas = Array(repeating: 0.0, count: 16)
            lumas[0] = 0
            lumas[1] = 32
            lumas[2] = 8
            lumas[3] = 24
            lumas[4] = 16
            lumas[5] = lumas[4]
            lumas[6] = lumas[2]
            lumas[7] = lumas[3]
            lumas[8] = lumas[4]
            lumas[9] = lumas[2]
            lumas[10] = lumas[4]
            lumas[11] = lumas[2]
            lumas[12] = lumas[4]
            lumas[13] = lumas[3]
            lumas[14] = lumas[4]
            lumas[15] = lumas[3]
            return lumas
        }

        var lumas = Array(repeating: 0.0, count: 16)
        lumas[0] = 0
        lumas[1] = 32
        lumas[2] = 10
        lumas[3] = 20
        lumas[4] = 12
        lumas[5] = 16
        lumas[6] = 8
        lumas[7] = 24
        lumas[8] = lumas[4]
        lumas[9] = lumas[6]
        lumas[10] = lumas[5]
        lumas[11] = lumas[2]
        lumas[12] = 15
        lumas[13] = lumas[7]
        lumas[14] = lumas[12]
        lumas[15] = lumas[3]
        return lumas
    }

    private static func gammaPepto(_ value: Double, settings: ColodoreSettingsReference) -> Double {
        var value = clamp(value, 0, 255)

        var factor = pow(255, 1 - settings.sourceGamma)
        value = max(factor * pow(value, settings.sourceGamma), 0)

        factor = pow(255, 1 - 1 / settings.targetGamma)
        value = clamp(factor * pow(value, 1 / settings.targetGamma), 0, 255)

        return value
    }

    private static func yuv2r(_ y: Double, _ v: Double) -> Double {
        clamp(y + 1.140 * v, 0, 255)
    }

    private static func yuv2g(_ y: Double, _ u: Double, _ v: Double) -> Double {
        clamp(y - 0.396 * u - 0.581 * v, 0, 255)
    }

    private static func yuv2b(_ y: Double, _ u: Double) -> Double {
        clamp(y + 2.029 * u, 0, 255)
    }

    private static func luma(_ input: Double) -> Double {
        input * (256.0 / 32.0)
    }

    private static func angle(_ input: Double, phase: Double) -> Double {
        let factor = 360.0 / 16.0
        let rotate = factor / 2.0 + phase
        return (input * factor + rotate) * .pi / 180.0
    }

    private static func clamp(_ value: Double, _ lowerBound: Double, _ upperBound: Double) -> Double {
        min(max(value, lowerBound), upperBound)
    }
}

public enum ColodorePaletteReference {
    public static let expectedDefaultVICII: [ColodoreRGB] = [
        ColodoreRGB(r: 0x00, g: 0x00, b: 0x00),
        ColodoreRGB(r: 0xff, g: 0xff, b: 0xff),
        ColodoreRGB(r: 0x81, g: 0x33, b: 0x38),
        ColodoreRGB(r: 0x75, g: 0xce, b: 0xc8),
        ColodoreRGB(r: 0x8e, g: 0x3c, b: 0x97),
        ColodoreRGB(r: 0x56, g: 0xac, b: 0x4d),
        ColodoreRGB(r: 0x2e, g: 0x2c, b: 0x9b),
        ColodoreRGB(r: 0xed, g: 0xf1, b: 0x71),
        ColodoreRGB(r: 0x8e, g: 0x50, b: 0x29),
        ColodoreRGB(r: 0x55, g: 0x38, b: 0x00),
        ColodoreRGB(r: 0xc4, g: 0x6c, b: 0x71),
        ColodoreRGB(r: 0x4a, g: 0x4a, b: 0x4a),
        ColodoreRGB(r: 0x7b, g: 0x7b, b: 0x7b),
        ColodoreRGB(r: 0xa9, g: 0xff, b: 0x9f),
        ColodoreRGB(r: 0x70, g: 0x6d, b: 0xeb),
        ColodoreRGB(r: 0xb2, g: 0xb2, b: 0xb2),
    ]

    public static func generateVICII(settings: ColodoreSettingsReference = .default) -> [ColodoreRGB] {
        ColodoreSignalRenderer.renderRGBPalette(settings: settings)
    }
}
