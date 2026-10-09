// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

public typealias C64DisplayCPURenderer = C64DisplayCPUReferenceRenderer

public struct C64DisplayCPUReferenceRenderer: C64DisplayRendering {
    public init() {}

    public func render(_ image: C64IndexedImage,
                       settings: C64DisplaySettings = .default,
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

private extension C64DisplaySettings {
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

public extension C64DisplaySettings {
    /// The 16 RGB colors produced by the current VIC-II signal calibration,
    /// before image-dependent display effects such as chroma delay are applied.
    func displayPalette() -> [C64RGBColor] {
        ColodoreSignalRenderer.renderRGBPalette(settings: colodoreSettings).map { color in
            C64RGBColor(r: color.r, g: color.g, b: color.b)
        }
    }
}

private extension C64DelayType {
    var colodoreDelayType: ColodoreDelayTypeReference {
        switch self {
        case .uOnly1084:
            return .uOnly1084
        case .fullChroma:
            return .fullChroma
        }
    }
}
