import Foundation

/// CRT-Geom Deluxe's settings: its curvature switch, nine of the preset's MAME sliders, and three of MAME's color
/// sliders, in MAME's units. MAME 0.289's Deluxe preset supplies every value not listed here, and `default` is the
/// preset with its colors unchanged, drawn flat. The renderer clamps each slider to its `Setting.range`, as MAME's
/// slider menu does.
public struct CRTGeomDeluxeSettings: Equatable, Hashable, Sendable {
    /// Draws the picture on a curved tube with rounded corners, as the preset does. Off, the default, draws it flat.
    public var curvature: Bool
    /// MAME's "Screen Brightness": an offset added to every channel before the shader, with 1 adding nothing.
    public var brightness: Double
    /// MAME's "Screen Contrast": a gain on every channel before the shader, with 1 leaving it as it is.
    public var contrast: Double
    /// MAME's "Color Saturation", from its HLSL color pass: 0 is grey, 1 leaves the colors as they are, and more
    /// strengthens them. Applied after brightness and contrast.
    public var saturation: Double
    /// MAME's "Shadow mask strength": how much light the aperture mask blocks.
    public var maskStrength: Double
    /// MAME's "Shadow mask brightness boost": how much of the blocked light bright colors get back.
    public var maskBrightBoost: Double
    /// MAME's "Spot size minimum": the scanline beam's width at black, in scanlines.
    public var spotSize: Double
    /// MAME's "Spot size dilation": how much wider the beam grows at full brightness.
    public var spotGrowth: Double
    /// MAME's "Raster bloom amplitude": how much the picture grows and brightens as its average brightness rises
    /// above half, and shrinks and dims below it.
    public var rasterBloom: Double
    /// MAME's "Halation amplitude": the share of each pixel taken by the blurred glow of the phosphors.
    public var halation: Double
    /// MAME's "Halation blur width": the glow's width, in 1/320ths of the picture's width.
    public var blurWidth: Double
    /// MAME's "Radius of curvature": the tube's radius, relative to its width; smaller is more curved. A flat
    /// picture does not use it.
    public var radius: Double
    /// MAME's "Gamma of simulated CRT": the tube's response, which shapes the beam, the glow, and the mask.
    public var crtGamma: Double

    public init(curvature: Bool = false, maskStrength: Double = 0.4, maskBrightBoost: Double = 0.4,
                spotSize: Double = 0.3, spotGrowth: Double = 0.1, rasterBloom: Double = 0.01, halation: Double = 0.1,
                blurWidth: Double = 2.0, radius: Double = 3.5, crtGamma: Double = 2.4, brightness: Double = 1,
                contrast: Double = 1, saturation: Double = 1) {
        self.curvature = curvature
        self.brightness = brightness
        self.contrast = contrast
        self.saturation = saturation
        self.maskStrength = maskStrength
        self.maskBrightBoost = maskBrightBoost
        self.spotSize = spotSize
        self.spotGrowth = spotGrowth
        self.rasterBloom = rasterBloom
        self.halation = halation
        self.blurWidth = blurWidth
        self.radius = radius
        self.crtGamma = crtGamma
    }

    /// MAME's preset, flat, with the colors as they are.
    public static let `default` = CRTGeomDeluxeSettings()

    public subscript(setting: Setting) -> Double {
        get { self[keyPath: setting.keyPath] }
        set { self[keyPath: setting.keyPath] = newValue }
    }

    /// The settings with each slider inside its range. A value that is not a number takes the preset's.
    public var clamped: CRTGeomDeluxeSettings {
        var value = self
        for setting in Setting.allCases {
            value[setting] = setting.clamp(value[setting])
        }
        return value
    }

    /// The sliders, with MAME's names, ranges, and steps: the color sliders, then the preset's sliders in the order of
    /// MAME's slider menu.
    public enum Setting: String, CaseIterable, Identifiable, Sendable {
        case brightness, contrast, saturation
        case maskStrength, maskBrightBoost, spotSize, spotGrowth, rasterBloom, halation, blurWidth, radius, crtGamma

        public var id: String { rawValue }

        /// MAME's name for the slider.
        public var title: String {
            switch self {
            case .brightness: "Screen Brightness"
            case .contrast: "Screen Contrast"
            case .saturation: "Color Saturation"
            case .maskStrength: "Shadow mask strength"
            case .maskBrightBoost: "Shadow mask brightness boost"
            case .spotSize: "Spot size minimum"
            case .spotGrowth: "Spot size dilation"
            case .rasterBloom: "Raster bloom amplitude"
            case .halation: "Halation amplitude"
            case .blurWidth: "Halation blur width"
            case .radius: "Radius of curvature"
            case .crtGamma: "Gamma of simulated CRT"
            }
        }

        public var range: ClosedRange<Double> {
            switch self {
            case .brightness, .contrast: 0.1...2
            case .saturation: 0...4
            case .maskStrength, .maskBrightBoost: 0...1
            case .spotSize: 0.1...0.5
            case .spotGrowth: 0...0.4
            case .rasterBloom: 0...0.1
            case .halation: 0...0.3
            case .blurWidth: 0.1...8
            case .radius: 0.5...10
            case .crtGamma: 0.7...4
            }
        }

        /// The slider's step in MAME.
        public var step: Double {
            switch self {
            case .contrast, .maskStrength, .maskBrightBoost, .crtGamma: 0.05
            case .brightness, .saturation, .spotSize, .spotGrowth, .halation: 0.01
            case .rasterBloom: 0.001
            case .blurWidth, .radius: 0.1
            }
        }

        /// The preset's value, or the value that leaves the colors as they are.
        public var defaultValue: Double { CRTGeomDeluxeSettings.default[self] }

        public var keyPath: WritableKeyPath<CRTGeomDeluxeSettings, Double> {
            switch self {
            case .brightness: \.brightness
            case .contrast: \.contrast
            case .saturation: \.saturation
            case .maskStrength: \.maskStrength
            case .maskBrightBoost: \.maskBrightBoost
            case .spotSize: \.spotSize
            case .spotGrowth: \.spotGrowth
            case .rasterBloom: \.rasterBloom
            case .halation: \.halation
            case .blurWidth: \.blurWidth
            case .radius: \.radius
            case .crtGamma: \.crtGamma
            }
        }

        /// The value with as many decimals as the step has: `0.40`, `0.010`, `3.5`.
        public func displayString(for value: Double) -> String {
            let digits: Int
            switch step {
            case 0.001: digits = 3
            case 0.1: digits = 1
            default: digits = 2
            }
            return String(format: "%.\(digits)f", value)
        }

        /// `value` inside the range, or the preset's value for one that is not a number.
        public func clamp(_ value: Double) -> Double {
            value.isNaN ? defaultValue : min(max(value, range.lowerBound), range.upperBound)
        }
    }
}
