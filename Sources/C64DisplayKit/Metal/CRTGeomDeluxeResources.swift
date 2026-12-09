import Foundation
import Metal

/// The shader's `CRTGeomDeluxeParameters`: the settings' sliders, clamped, and the flat picture's overscan.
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

    init(_ settings: C64CRTGeomDeluxeSettings) {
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
}

/// The source-sized working textures and coefficients for MAME 0.289's still-image Deluxe preset.
final class CRTGeomDeluxeResources {
    private struct Reduction {
        let output: MTLTexture
        let gain: Float
    }

    private let pipelines: CRTGeomDeluxePipelines
    private let filtered: MTLTexture?
    private let lowpassTaps: [Float]
    private let reductions: [Reduction]
    private let phosphor: MTLTexture
    private let horizontal: MTLTexture
    private let blur: MTLTexture
    private let width: Int
    private let height: Int

    init(pipelines: CRTGeomDeluxePipelines, width: Int, height: Int) throws {
        self.pipelines = pipelines
        // The default cutoff and transition width are 1000 and 80 pixels per scanline.
        // Below 960 source pixels, the entire transition is above Nyquist.
        if width < 960 {
            filtered = nil
            lowpassTaps = []
        } else {
            filtered = try pipelines.texture(width: width, height: height)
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
            lowpassTaps = taps
        }

        var reductions: [Reduction] = []
        var reducedWidth = width
        var reducedHeight = height
        var normalization = 1 / Float(width * height)
        repeat {
            reducedWidth = (reducedWidth + 7) / 8
            reducedHeight = (reducedHeight + 7) / 8
            normalization *= 64
            let target = try pipelines.texture(width: reducedWidth, height: reducedHeight)
            reductions.append(Reduction(output: target, gain: reducedWidth == 1 && reducedHeight == 1 ? normalization : 1))
        } while reducedWidth > 1 || reducedHeight > 1
        self.reductions = reductions

        phosphor = try pipelines.texture(width: width, height: height)
        horizontal = try pipelines.texture(width: width, height: height)
        blur = try pipelines.texture(width: width, height: height)
        self.width = width
        self.height = height
    }

    /// The halation blur's taps along each axis, then their normalization: the Gaussian is `blurWidth / 320` of the
    /// tube's width wide, so the vertical one is scaled by the tube's 0.75 aspect.
    private func gaussianTaps(blurWidth: Float) -> [[Float]] {
        [Float(width), Float(height) / 0.75].map { extent in
            let radius = blurWidth * extent / 320
            var taps = (0...8).map { exp(-Float($0 * $0) / radius / radius) }
            taps.append(1 / (1 + 2 * taps.dropFirst().reduce(0, +)))
            return taps
        }
    }

    func encode(input: MTLTexture, output: MTLTexture, commands: MTLCommandBuffer,
                settings: C64CRTGeomDeluxeSettings) throws {
        var parameters = CRTGeomDeluxeParameters(settings)
        let signal: MTLTexture
        if let filtered {
            try encode(pipelines.lowpass, input: input, output: filtered, commands: commands) { encoder in
                lowpassTaps.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 0) }
            }
            signal = filtered
        } else {
            signal = input
        }

        var average = signal
        for reduction in reductions {
            var gain = reduction.gain
            try encode(pipelines.average, input: average, output: reduction.output, commands: commands) { encoder in
                encoder.setBytes(&gain, length: MemoryLayout<Float>.size, index: 0)
            }
            average = reduction.output
        }
        try encode(pipelines.phosphor, input: signal, output: phosphor, commands: commands) { encoder in
            encoder.setBytes(&parameters.tubeGamma, length: MemoryLayout<Float>.size, index: 0)
        }

        let gaussianTaps = gaussianTaps(blurWidth: parameters.blurWidth)
        for (axis, inputs) in [(phosphor, horizontal), (horizontal, blur)].enumerated() {
            var vertical = UInt32(axis)
            try encode(pipelines.gaussian, input: inputs.0, output: inputs.1, commands: commands) { encoder in
                encoder.setBytes(&vertical, length: MemoryLayout<UInt32>.size, index: 0)
                gaussianTaps[axis].withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 1) }
                encoder.setBytes(&parameters.tubeGamma, length: MemoryLayout<Float>.size, index: 2)
            }
        }

        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = output
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else {
            throw C64RendererError.renderFailed
        }
        encoder.setRenderPipelineState(settings.curvature ? pipelines.curved : pipelines.flat)
        encoder.setFragmentTexture(phosphor, index: 0)
        encoder.setFragmentTexture(blur, index: 1)
        encoder.setFragmentTexture(average, index: 2)
        encoder.setVertexBytes(&parameters, length: MemoryLayout<CRTGeomDeluxeParameters>.size, index: 0)
        encoder.setFragmentBytes(&parameters, length: MemoryLayout<CRTGeomDeluxeParameters>.size, index: 0)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
    }

    private func encode(_ pipeline: MTLComputePipelineState, input: MTLTexture, output: MTLTexture,
                        commands: MTLCommandBuffer, configure: (MTLComputeCommandEncoder) -> Void = { _ in }) throws {
        guard let encoder = commands.makeComputeCommandEncoder() else { throw C64RendererError.renderFailed }
        encoder.setTexture(input, index: 0)
        encoder.setTexture(output, index: 1)
        configure(encoder)
        CRTGeomDeluxePipelines.dispatch(pipeline, encoder: encoder, output: output)
        encoder.endEncoding()
    }
}
