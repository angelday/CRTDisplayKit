import Foundation
import Metal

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
        if let taps = CRTGeomDeluxeParameters.lowpassTaps(width: width) {
            filtered = try pipelines.texture(width: width, height: height)
            lowpassTaps = taps
        } else {
            filtered = nil
            lowpassTaps = []
        }

        var reductions: [Reduction] = []
        for reduction in CRTGeomDeluxeParameters.reductions(width: width, height: height) {
            let target = try pipelines.texture(width: reduction.width, height: reduction.height)
            reductions.append(Reduction(output: target, gain: reduction.gain))
        }
        self.reductions = reductions

        phosphor = try pipelines.texture(width: width, height: height)
        horizontal = try pipelines.texture(width: width, height: height)
        blur = try pipelines.texture(width: width, height: height)
        self.width = width
        self.height = height
    }

    func encode(input: MTLTexture, output: MTLTexture, commands: MTLCommandBuffer,
                settings: CRTGeomDeluxeSettings) throws {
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

        let gaussianTaps = CRTGeomDeluxeParameters.gaussianTaps(width: width, height: height,
                                                              blurWidth: parameters.blurWidth)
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
            throw CRTRendererError.renderFailed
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
        guard let encoder = commands.makeComputeCommandEncoder() else { throw CRTRendererError.renderFailed }
        encoder.setTexture(input, index: 0)
        encoder.setTexture(output, index: 1)
        configure(encoder)
        CRTGeomDeluxePipelines.dispatch(pipeline, encoder: encoder, output: output)
        encoder.endEncoding()
    }
}
