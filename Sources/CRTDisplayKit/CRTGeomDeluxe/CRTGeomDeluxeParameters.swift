import Foundation

/// The shader's `CRTGeomDeluxeParameters`: the settings' sliders, clamped, and the flat picture's overscan. The CPU
/// renderer takes the same values, and both renderers take their filter taps from here.
struct CRTGeomDeluxeParameters {
    var radius: Float
    var tubeGamma: Float
    var spotSize: Float
    var spotGrowth: Float
    var maskStrength: Float
    var maskBrightBoost: Float
    var halation: Float
    var blurWidth: Float
    var rasterBloom: Float
    var overscan: Float

    init(_ settings: CRTGeomDeluxeSettings) {
        let settings = settings.clamped
        radius = Float(settings.radius)
        tubeGamma = Float(settings.crtGamma)
        spotSize = Float(settings.spotSize)
        spotGrowth = Float(settings.spotGrowth)
        maskStrength = Float(settings.maskStrength)
        maskBrightBoost = Float(settings.maskBrightBoost)
        halation = Float(settings.halation)
        blurWidth = Float(settings.blurWidth)
        rasterBloom = Float(settings.rasterBloom)
        overscan = 1
    }

    /// The horizontal low-pass filter's center tap and its taps 1 to 7 pixels away on either side, or nil for a
    /// picture narrower than 960 pixels. The default cutoff and transition width are 1000 and 80 pixels per scanline;
    /// below 960 source pixels, the entire transition is above Nyquist.
    static func lowpassTaps(width: Int) -> [Float]? {
        guard width >= 960 else { return nil }
        let halfCutoff = 500 / Float(width)
        let halfTransition = 40 / Float(width)
        let start = halfCutoff - 0.5 * halfTransition
        let end = halfCutoff + 0.5 * halfTransition
        let overNyquist = max(0, end - 0.5)
        var taps = [end + start - overNyquist * overNyquist / (end - start)]
        for offset in 1...7 {
            let angle = 2 * Float.pi * Float(offset)
            taps.append(2 * (cos(angle * start) - cos(angle * min(end, 0.5))) / (angle * angle * (end - start)))
        }
        return taps
    }

    /// The halation blur's taps along each axis, then their normalization: the Gaussian is `blurWidth / 320` of the
    /// tube's width wide, so the vertical one is scaled by the tube's 0.75 aspect.
    static func gaussianTaps(width: Int, height: Int, blurWidth: Float) -> [[Float]] {
        [Float(width), Float(height) / 0.75].map { extent in
            let radius = blurWidth * extent / 320
            var taps = (0...8).map { exp(-Float($0 * $0) / radius / radius) }
            taps.append(1 / (1 + 2 * taps.dropFirst().reduce(0, +)))
            return taps
        }
    }

    /// The sizes of the 8x8 averaging passes that reduce the picture to one pixel, with each pass's gain: 1, except
    /// for the last, which turns the sums of the partial blocks along the edges into the picture's mean.
    static func reductions(width: Int, height: Int) -> [(width: Int, height: Int, gain: Float)] {
        var reductions: [(width: Int, height: Int, gain: Float)] = []
        var reducedWidth = width
        var reducedHeight = height
        var normalization = 1 / Float(width * height)
        repeat {
            reducedWidth = (reducedWidth + 7) / 8
            reducedHeight = (reducedHeight + 7) / 8
            normalization *= 64
            let last = reducedWidth == 1 && reducedHeight == 1
            reductions.append((reducedWidth, reducedHeight, last ? normalization : 1))
        } while reducedWidth > 1 || reducedHeight > 1
        return reductions
    }
}
