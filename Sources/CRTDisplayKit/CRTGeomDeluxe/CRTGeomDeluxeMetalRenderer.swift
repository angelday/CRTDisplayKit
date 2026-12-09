import Foundation
import Metal

/// The immutable Metal state shared by every CRT-Geom Deluxe session.
final class CRTGeomDeluxeMetalRenderer: @unchecked Sendable {
    private let queue: MTLCommandQueue?
    private let pipelines: CRTGeomDeluxePipelines?

    init(device: MTLDevice?) {
        queue = device?.makeCommandQueue()
        pipelines = device.flatMap { try? CRTGeomDeluxePipelines(device: $0) }
    }

    func makeSession(width: Int, height: Int) throws -> CRTGeomDeluxeMetalSession {
        guard let pipelines else { throw CRTRendererError.backendUnavailable }
        return try CRTGeomDeluxeMetalSession(pipelines: pipelines, width: width, height: height)
    }

    func render(_ picture: CRTPicture, settings: CRTGeomDeluxeSettings, output: CRTDisplayOutput,
                deviceScale: Int) throws -> CRTRenderedImage {
        let size = try CRTRenderer.crtGeomDeluxe(settings).renderedSize(for: output, of: picture,
                                                                        deviceScale: deviceScale)
        guard let commands = queue?.makeCommandBuffer() else { throw CRTRendererError.backendUnavailable }
        let session = try makeSession(width: picture.width, height: picture.height)
        let texture = try session.encode(picture, settings: settings, size: size, commands: commands)
        return try Self.readback(texture, commands: commands)
    }

    private static func readback(_ texture: MTLTexture, commands: MTLCommandBuffer) throws -> CRTRenderedImage {
        let width = texture.width
        let height = texture.height
        let rowBytes = width * 4
        let stride = (rowBytes + 255) & ~255
        guard let buffer = texture.device.makeBuffer(length: stride * height, options: .storageModeShared),
              let blit = commands.makeBlitCommandEncoder() else { throw CRTRendererError.renderFailed }
        blit.copy(from: texture, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                  sourceSize: MTLSize(width: width, height: height, depth: 1), to: buffer,
                  destinationOffset: 0, destinationBytesPerRow: stride, destinationBytesPerImage: stride * height)
        blit.endEncoding()
        commands.commit()
        commands.waitUntilCompleted()
        guard commands.status == .completed else { throw CRTRendererError.renderFailed }
        var rgba = [UInt8](repeating: 0, count: rowBytes * height)
        rgba.withUnsafeMutableBytes { bytes in
            for y in 0..<height {
                bytes.baseAddress!.advanced(by: y * rowBytes)
                    .copyMemory(from: buffer.contents().advanced(by: y * stride), byteCount: rowBytes)
            }
        }
        return CRTRenderedImage(width: width, height: height, rgba: rgba)
    }
}

/// One size's working textures. All GPU passes are encoded on the caller's queue.
///
/// Either input fills the source-sized texture the passes read: indices through the canonical palette, or a
/// full-color picture's premultiplied bytes, each through the settings' color adjustment on the CPU, as the CPU
/// renderer does, so both start from the same bytes.
final class CRTGeomDeluxeMetalSession {
    private static let palette = C64ImageImportAnalyzer.canonicalPalette

    private let pipelines: CRTGeomDeluxePipelines
    private let input: MTLTexture
    private let indexPool: MetalUploadPool<MetalIndexSlot>
    private let pixelPool: MetalUploadPool<MetalIndexSlot>
    private let resources: CRTGeomDeluxeResources
    private var output: MTLTexture?

    fileprivate init(pipelines: CRTGeomDeluxePipelines, width: Int, height: Int) throws {
        self.pipelines = pipelines
        input = try pipelines.texture(width: width, height: height)
        indexPool = MetalUploadPool { MetalIndexSlot(device: pipelines.device, count: width * height) }
        pixelPool = MetalUploadPool { MetalIndexSlot(device: pipelines.device, count: width * height * 4) }
        resources = try CRTGeomDeluxeResources(pipelines: pipelines, width: width, height: height)
    }

    /// Encodes a render of a picture of the session's size into the session's target of `size`.
    func encode(_ picture: CRTPicture, settings: CRTGeomDeluxeSettings, size: CRTImageSize,
                commands: MTLCommandBuffer) throws -> MTLTexture {
        switch picture {
        case .c64(let image): try encode(indices: image.indices, settings: settings, size: size, commands: commands)
        case .rgb(let image): try encode(pixels: image.rgba, settings: settings, size: size, commands: commands)
        }
    }

    private func encode(indices: [UInt8], settings: CRTGeomDeluxeSettings, size: CRTImageSize,
                commands: MTLCommandBuffer) throws -> MTLTexture {
        let target = try target(size: size)
        guard let slot = indexPool.acquire() else { throw CRTRendererError.backendUnavailable }
        guard let encoder = commands.makeComputeCommandEncoder() else {
            indexPool.release(slot)
            throw CRTRendererError.renderFailed
        }
        slot.write(indices)
        indexPool.release(slot, after: commands)
        encoder.setBuffer(slot.buffer, offset: 0, index: 0)
        let adjustment = CRTGeomDeluxeColorAdjustment(settings)
        let palette = Self.palette.map { color in
            let color = adjustment(color)
            return SIMD4(color.r, color.g, color.b, 255)
        }
        palette.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 1) }
        encoder.setTexture(input, index: 0)
        CRTGeomDeluxePipelines.dispatch(pipelines.indexed, encoder: encoder, output: input)
        encoder.endEncoding()
        try resources.encode(input: input, output: target, commands: commands, settings: settings)
        return target
    }

    /// Draws premultiplied sRGB RGBA bytes of the session's size.
    private func encode(pixels rgba: [UInt8], settings: CRTGeomDeluxeSettings, size: CRTImageSize,
                commands: MTLCommandBuffer) throws -> MTLTexture {
        let target = try target(size: size)
        guard let slot = pixelPool.acquire() else { throw CRTRendererError.backendUnavailable }
        guard let blit = commands.makeBlitCommandEncoder() else {
            pixelPool.release(slot)
            throw CRTRendererError.renderFailed
        }
        var rgba = rgba
        CRTGeomDeluxeColorAdjustment(settings).apply(to: &rgba, stride: 4)
        slot.write(rgba)
        pixelPool.release(slot, after: commands)
        let rowBytes = input.width * 4
        blit.copy(from: slot.buffer, sourceOffset: 0, sourceBytesPerRow: rowBytes,
                  sourceBytesPerImage: rowBytes * input.height,
                  sourceSize: MTLSize(width: input.width, height: input.height, depth: 1),
                  to: input, destinationSlice: 0, destinationLevel: 0,
                  destinationOrigin: MTLOrigin(x: 0, y: 0, z: 0))
        blit.endEncoding()
        try resources.encode(input: input, output: target, commands: commands, settings: settings)
        return target
    }

    private func target(size: CRTImageSize) throws -> MTLTexture {
        if let output, output.width == size.width, output.height == size.height {
            return output
        }
        let target = try pipelines.texture(width: size.width, height: size.height, usage: .renderTarget)
        output = target
        return target
    }
}

final class CRTGeomDeluxePipelines: @unchecked Sendable {
    let device: MTLDevice
    let curved: MTLRenderPipelineState
    let flat: MTLRenderPipelineState
    let indexed: MTLComputePipelineState
    let lowpass: MTLComputePipelineState
    let average: MTLComputePipelineState
    let phosphor: MTLComputePipelineState
    let gaussian: MTLComputePipelineState

    init(device: MTLDevice) throws {
        self.device = device
        guard let url = Bundle.module.url(forResource: "CRTGeomDeluxe", withExtension: "metal") else {
            throw CRTRendererError.backendUnavailable
        }
        let library = try device.makeLibrary(source: String(contentsOf: url, encoding: .utf8), options: nil)
        func render(curvature: Bool) throws -> MTLRenderPipelineState {
            var enabled = curvature
            let constants = MTLFunctionConstantValues()
            constants.setConstantValue(&enabled, type: .bool, index: 0)
            let pipeline = MTLRenderPipelineDescriptor()
            pipeline.vertexFunction = library.makeFunction(name: "crt_geom_vertex")
            pipeline.fragmentFunction = try library.makeFunction(name: "crt_geom_deluxe_fragment", constantValues: constants)
            pipeline.colorAttachments[0].pixelFormat = .rgba8Unorm
            return try device.makeRenderPipelineState(descriptor: pipeline)
        }
        func compute(_ name: String) throws -> MTLComputePipelineState {
            guard let function = library.makeFunction(name: name) else { throw CRTRendererError.backendUnavailable }
            return try device.makeComputePipelineState(function: function)
        }
        curved = try render(curvature: true)
        flat = try render(curvature: false)
        indexed = try compute("crt_geom_deluxe_indexed")
        lowpass = try compute("crt_geom_deluxe_lowpass")
        average = try compute("crt_geom_deluxe_average8")
        phosphor = try compute("crt_geom_deluxe_phosphor")
        gaussian = try compute("crt_geom_deluxe_gaussian")
    }

    func texture(width: Int, height: Int, usage: MTLTextureUsage = [.shaderRead, .shaderWrite]) throws -> MTLTexture {
        guard (1...16_384).contains(width), (1...16_384).contains(height) else {
            throw CRTRendererError.invalidDimensions(width: width, height: height)
        }
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: width,
                                                                   height: height, mipmapped: false)
        descriptor.storageMode = .private
        descriptor.usage = usage
        guard let texture = device.makeTexture(descriptor: descriptor) else { throw CRTRendererError.renderFailed }
        return texture
    }

    static func dispatch(_ pipeline: MTLComputePipelineState, encoder: MTLComputeCommandEncoder, output: MTLTexture) {
        encoder.setComputePipelineState(pipeline)
        let width = pipeline.threadExecutionWidth
        let height = pipeline.maxTotalThreadsPerThreadgroup / width
        encoder.dispatchThreads(MTLSize(width: output.width, height: output.height, depth: 1),
                                threadsPerThreadgroup: MTLSize(width: width, height: height, depth: 1))
    }
}
