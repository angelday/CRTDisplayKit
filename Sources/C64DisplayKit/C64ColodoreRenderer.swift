import Foundation

/// Settings for Colodore, Pepto's model of the VIC-II video signal: calibration on Colodore's 0...100 scales and the
/// display effects.
public struct C64ColodoreSettings: Equatable, Hashable, Sendable {
    public var brightness: Double
    public var contrast: Double
    public var saturation: Double

    public var scanLines: Bool
    public var hanoverBars: Bool
    public var chromaSubsampling: Bool
    public var delayLine: Bool
    public var delayType: C64ColodoreDelayType
    public var chipRevision: C64ColodoreChipRevision

    public static let `default` = C64ColodoreSettings()

    public init(brightness: Double = 50,
                contrast: Double = 100,
                saturation: Double = 50,
                scanLines: Bool = true,
                hanoverBars: Bool = false,
                chromaSubsampling: Bool = true,
                delayLine: Bool = true,
                delayType: C64ColodoreDelayType = .uOnly1084,
                chipRevision: C64ColodoreChipRevision = .vicIINormal) {
        self.brightness = brightness
        self.contrast = contrast
        self.saturation = saturation
        self.scanLines = scanLines
        self.hanoverBars = hanoverBars
        self.chromaSubsampling = chromaSubsampling
        self.delayLine = delayLine
        self.delayType = delayType
        self.chipRevision = chipRevision
    }
}

/// The PAL delay line Colodore models: the 1084S monitor's U-only delay, or the full chroma delay.
public enum C64ColodoreDelayType: Equatable, Hashable, Sendable {
    case uOnly1084
    case fullChroma
}

/// Colodore's VIC-II luminance levels: the first revision's five, or the nine of later revisions.
public enum C64ColodoreChipRevision: Equatable, Hashable, Sendable {
    case vicIINormal
    case vicIIFirst
}

/// Renders indexed images with Colodore on the CPU. `C64Renderer.colodore(_:)` reaches the same renderer.
public struct C64ColodoreRenderer {
    public init() {}

    /// Colodore's output is defined at one pixel per point; `C64DisplayOutput.renderedSize(forWidth:height:)` gives
    /// its size.
    public func render(_ image: C64IndexedImage,
                       settings: C64ColodoreSettings = .default,
                       output: C64DisplayOutput = .presentation3x) throws -> C64RenderedImage {
        try image.validate()

        let renderSpec = try output.renderSpec(forWidth: image.width, height: image.height)
        let internalImage = ColodoreIndexedImage(width: image.width,
                                                 height: image.height,
                                                 indices: image.indices,
                                                 palette: ColodorePaletteReference.expectedDefaultVICII)

        guard let internalImage,
              let rendered = internalImage.renderedOutputPixels(settings: settings.colodoreSettings,
                                                                displayEffects: settings.colodoreDisplayEffects,
                                                                outputSize: renderSpec.size,
                                                                scalingMode: .manualBilinear,
                                                                appliesScanlines: renderSpec.allowsScanlines && settings.scanLines) else {
            throw C64DisplayRendererError.renderFailed
        }

        return C64RenderedImage(width: rendered.width,
                                height: rendered.height,
                                rgba: rendered.pixels)
    }
}

private struct C64RenderSpec {
    let size: ColodoreRenderSize
    let allowsScanlines: Bool
}

private extension C64DisplayOutput {
    func renderSpec(forWidth width: Int, height: Int) throws -> C64RenderSpec {
        let outputSize = try renderedSize(forWidth: width, height: height)
        return C64RenderSpec(size: ColodoreRenderSize(width: outputSize.width,
                                                      height: outputSize.height),
                             allowsScanlines: allowsScanlines)
    }

    var allowsScanlines: Bool {
        self != .signalRGB
    }
}

extension C64ColodoreSettings {
    var colodoreSettings: ColodoreSettingsReference {
        ColodoreSettingsReference(brightness: brightness,
                                  contrast: contrast,
                                  saturation: saturation,
                                  earlyLuma: chipRevision == .vicIIFirst)
    }

    var colodoreDisplayEffects: ColodoreDisplayEffectsReference {
        ColodoreDisplayEffectsReference(hanoverBars: hanoverBars,
                                        chromaSubsampling: chromaSubsampling,
                                        delayLine: delayLine,
                                        delayType: delayType.colodoreDelayType)
    }
}

public extension C64ColodoreSettings {
    /// The 16 RGB colors produced by the current VIC-II signal calibration,
    /// before image-dependent display effects such as chroma delay are applied.
    func displayPalette() -> [C64RGBColor] {
        ColodoreSignalRenderer.renderRGBPalette(settings: colodoreSettings).map { color in
            C64RGBColor(r: color.r, g: color.g, b: color.b)
        }
    }
}

private extension C64ColodoreDelayType {
    var colodoreDelayType: ColodoreDelayTypeReference {
        switch self {
        case .uOnly1084:
            return .uOnly1084
        case .fullChroma:
            return .fullChroma
        }
    }
}
