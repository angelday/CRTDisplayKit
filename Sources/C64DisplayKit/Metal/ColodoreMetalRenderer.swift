import Foundation
import Metal

/// An image size's buffers for `ColodoreMetalRenderer`, rendering the indices it holds. The public front door is
/// `C64MetalSession`, which renders through this.
final class ColodoreMetalSession {
    let width: Int
    let height: Int

    private let renderer: ColodoreMetalRenderer
    private let resources: MetalRenderResources
    private var indices: [UInt8]

    fileprivate init(renderer: ColodoreMetalRenderer,
                     resources: MetalRenderResources,
                     indices: [UInt8]) {
        self.renderer = renderer
        self.resources = resources
        self.indices = indices
        self.width = resources.width
        self.height = resources.height
    }

    /// Replaces the indices later renders read, keeping every buffer the session has built.
    ///
    /// A manifest animation cycles through dozens of frames of one artwork. Giving each frame its own session gave
    /// each its own copy of the settings-derived signal buffers and its own output-sized buffers: tens of megabytes
    /// for a short loop, and a full Colodore signal rebuild on nearly every frame while a calibration control was
    /// moving. One session keeps all of that shared. A render already encoded keeps the indices and settings it was
    /// encoded with: each encode copies them into buffers no command buffer in flight still reads.
    func update(image: C64IndexedImage) throws {
        try image.validate()
        guard image.width == width, image.height == height else {
            throw C64DisplayRendererError.invalidDimensions(width: image.width, height: image.height)
        }
        indices = image.indices
    }

    @discardableResult
    func encodeRender(settings: C64ColodoreSettings = .default,
                      output: C64DisplayOutput = .presentation3x,
                      into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws -> C64DisplayImageSize {
        try encodeRender(indices: indices, settings: settings, output: output, into: texture,
                         commandBuffer: commandBuffer)
    }

    /// As `encodeRender(settings:output:into:commandBuffer:)` for the validated indices of an image of the session's
    /// size, without replacing the session's own.
    @discardableResult
    func encodeRender(indices: [UInt8],
                      settings: C64ColodoreSettings,
                      output: C64DisplayOutput,
                      into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws -> C64DisplayImageSize {
        let outputSize = try output.renderedSize(forWidth: width, height: height)
        guard try renderer.encodeRenderPath(resources: resources,
                                            indices: indices,
                                            settings: settings,
                                            outputSize: outputSize,
                                            commandBuffer: commandBuffer,
                                            destinationTexture: texture) != nil else {
            throw C64DisplayRendererError.backendUnavailable
        }
        return outputSize
    }
}

/// Renders indexed images with Colodore on the GPU, within the documented tolerances of `C64ColodoreRenderer`.
struct ColodoreMetalRenderer {
    private let device: MTLDevice?
    private let libraryBundle: Bundle
    private let commandQueue: MTLCommandQueue?
    private let signalPipelineState: MTLComputePipelineState?
    private let presentationPipelineState: MTLComputePipelineState?
    private let scanlineMaskPipelineState: MTLComputePipelineState?
    private let scanlineCompositePipelineState: MTLComputePipelineState?

    init(device: MTLDevice? = MTLCreateSystemDefaultDevice()) {
        self.init(device: device,
                  libraryBundle: .module)
    }

    init(device: MTLDevice?,
         libraryBundle: Bundle) {
        self.device = device
        self.libraryBundle = libraryBundle
        self.commandQueue = device?.makeCommandQueue()

        let library = Self.makeShaderLibrary(device: device, bundle: libraryBundle)
        self.signalPipelineState = Self.makePipelineState(device: device,
                                                          library: library,
                                                          functionName: "c64_index_to_palette_rgba")
        self.presentationPipelineState = Self.makePipelineState(device: device,
                                                               library: library,
                                                               functionName: "c64_bilinear_scale_rgba")
        self.scanlineMaskPipelineState = Self.makePipelineState(device: device,
                                                               library: library,
                                                               functionName: "c64_bilinear_scale_mask")
        self.scanlineCompositePipelineState = Self.makePipelineState(device: device,
                                                                    library: library,
                                                                    functionName: "c64_apply_scanline_mask")
    }

    /// Uses an explicitly supplied compiled library when present, otherwise
    /// compiles the package-owned source once when creating this renderer.
    /// Source resources keep command-line package builds independent of the
    /// optional Metal compiler toolchain. Frame rendering reuses the pipelines.
    private static func makeShaderLibrary(device: MTLDevice?, bundle: Bundle) -> MTLLibrary? {
        guard let device else { return nil }
        if bundle.url(forResource: "default", withExtension: "metallib") != nil {
            return try? device.makeDefaultLibrary(bundle: bundle)
        }
        guard let sourceURL = bundle.url(forResource: "C64DisplayShaders", withExtension: "metal"),
              let source = try? String(contentsOf: sourceURL, encoding: .utf8) else {
            return nil
        }
        return try? device.makeLibrary(source: source, options: nil)
    }

    private static func makePipelineState(device: MTLDevice?,
                                          library: MTLLibrary?,
                                          functionName: String) -> MTLComputePipelineState? {
        guard let device,
              let function = library?.makeFunction(name: functionName) else {
            return nil
        }

        return try? device.makeComputePipelineState(function: function)
    }

    func render(_ image: C64IndexedImage,
                       settings: C64ColodoreSettings = .default,
                       output: C64DisplayOutput = .presentation3x) throws -> C64RenderedImage {
        try image.validate()
        let outputSize = try output.renderedSize(for: image)

        guard let commandQueue else {
            throw C64DisplayRendererError.backendUnavailable
        }

        guard let commandBuffer = commandQueue.makeCommandBuffer(),
              let plan = try encodeRenderPath(image,
                                              settings: settings,
                                              outputSize: outputSize,
                                              commandBuffer: commandBuffer,
                                              destinationTexture: nil) else {
            throw C64DisplayRendererError.backendUnavailable
        }

        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()

        guard commandBuffer.error == nil else {
            throw C64DisplayRendererError.renderFailed
        }

        let pointer = plan.finalOutputBuffer.contents().bindMemory(to: UInt8.self,
                                                                   capacity: plan.outputPixelCount * 4)
        let rgba = Array(UnsafeBufferPointer(start: pointer, count: plan.outputPixelCount * 4))
        return C64RenderedImage(width: outputSize.width, height: outputSize.height, rgba: rgba)
    }

    func makeTexture(for image: C64IndexedImage,
                     output: C64DisplayOutput = .presentation3x) throws -> MTLTexture {
        try image.validate()
        let outputSize = try output.renderedSize(for: image)
        guard let device, let texture = MetalTextures.make(device: device, size: outputSize) else {
            throw C64DisplayRendererError.backendUnavailable
        }
        return texture
    }

    func makeSession(for image: C64IndexedImage) throws -> ColodoreMetalSession {
        try image.validate()
        guard let device,
              let resources = MetalRenderResources(device: device, width: image.width, height: image.height) else {
            throw C64DisplayRendererError.backendUnavailable
        }
        return ColodoreMetalSession(renderer: self, resources: resources, indices: image.indices)
    }

    func renderTexture(_ image: C64IndexedImage,
                       settings: C64ColodoreSettings = .default,
                       output: C64DisplayOutput = .presentation3x) throws -> MetalRenderedTexture {
        let texture = try makeTexture(for: image, output: output)
        return try renderTexture(image, settings: settings, output: output, into: texture)
    }

    func renderTexture(_ image: C64IndexedImage,
                       settings: C64ColodoreSettings = .default,
                       output: C64DisplayOutput = .presentation3x,
                       into texture: MTLTexture) throws -> MetalRenderedTexture {
        try image.validate()
        let outputSize = try output.renderedSize(for: image)

        guard let commandQueue,
              let commandBuffer = commandQueue.makeCommandBuffer(),
              try encodeRenderPath(image,
                                   settings: settings,
                                   outputSize: outputSize,
                                   commandBuffer: commandBuffer,
                                   destinationTexture: texture) != nil else {
            throw C64DisplayRendererError.backendUnavailable
        }

        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()

        guard commandBuffer.error == nil else {
            throw C64DisplayRendererError.renderFailed
        }

        return MetalRenderedTexture(width: outputSize.width,
                                       height: outputSize.height,
                                       texture: texture)
    }

    @discardableResult
    func encodeRender(_ image: C64IndexedImage,
                             settings: C64ColodoreSettings = .default,
                             output: C64DisplayOutput = .presentation3x,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> C64DisplayImageSize {
        try image.validate()
        let outputSize = try output.renderedSize(for: image)

        guard try encodeRenderPath(image,
                                   settings: settings,
                                   outputSize: outputSize,
                                   commandBuffer: commandBuffer,
                                   destinationTexture: texture) != nil else {
            throw C64DisplayRendererError.backendUnavailable
        }

        return outputSize
    }

    private func encodeRenderPath(_ image: C64IndexedImage,
                                  settings: C64ColodoreSettings,
                                  outputSize: C64DisplayImageSize,
                                  commandBuffer: MTLCommandBuffer,
                                  destinationTexture: MTLTexture?) throws -> MetalRenderPlan? {
        guard let device,
              let resources = MetalRenderResources(device: device, width: image.width, height: image.height) else {
            return nil
        }

        return try encodeRenderPath(resources: resources,
                                    indices: image.indices,
                                    settings: settings,
                                    outputSize: outputSize,
                                    commandBuffer: commandBuffer,
                                    destinationTexture: destinationTexture)
    }

    fileprivate func encodeRenderPath(resources: MetalRenderResources,
                                      indices: [UInt8],
                                      settings: C64ColodoreSettings,
                                      outputSize: C64DisplayImageSize,
                                      commandBuffer: MTLCommandBuffer,
                                      destinationTexture: MTLTexture?) throws -> MetalRenderPlan? {
        guard let signalPipelineState else {
            return nil
        }

        let pixelCount = resources.pixelCount
        let outputPixelCount = outputSize.width * outputSize.height
        let usesPresentationPass = outputSize.width != resources.width || outputSize.height != resources.height
        let usesScanlinePass = usesPresentationPass && settings.scanLines
        let geometry = MetalPresentationGeometry.geometry(sourceWidth: resources.width,
                                                          sourceHeight: resources.height,
                                                          outputSize: outputSize)
        let pixelCountValue = UInt32(pixelCount)
        let widthValue = UInt32(resources.width)
        let delayLineEnabledValue: UInt32 = settings.delayLine ? 1 : 0
        let chromaSubsamplingEnabledValue: UInt32 = settings.chromaSubsampling ? 1 : 0
        let fullChromaDelayValue: UInt32 = settings.delayType == .fullChroma ? 1 : 0
        let outputPixelCountValue = UInt32(outputPixelCount)
        let sourceHeightValue = UInt32(resources.height)
        let outputWidthValue = UInt32(outputSize.width)
        let drawWidthValue = UInt32(geometry.drawWidth)
        let drawHeightValue = UInt32(geometry.drawHeight)
        let offsetYValue = geometry.offsetY
        let scanlineCadenceValue = UInt32(geometry.scanlineCadence)

        if usesPresentationPass && presentationPipelineState == nil {
            return nil
        }

        if usesScanlinePass && (scanlineMaskPipelineState == nil || scanlineCompositePipelineState == nil) {
            return nil
        }

        if let destinationTexture {
            guard destinationTexture.pixelFormat == .rgba8Unorm,
                  destinationTexture.width == outputSize.width,
                  destinationTexture.height == outputSize.height else {
                throw C64DisplayRendererError.invalidDestination(expected: outputSize)
            }
        }

        guard let outputResources = resources.outputResources(outputSize: outputSize,
                                                              usesPresentationPass: usesPresentationPass,
                                                              usesScanlinePass: usesScanlinePass),
              let slot = resources.uploadPool.acquire() else {
            return nil
        }
        guard let encoder = commandBuffer.makeComputeCommandEncoder() else {
            resources.uploadPool.release(slot)
            return nil
        }
        resources.upload(indices: indices, settings: settings, into: slot)
        resources.uploadPool.release(slot, after: commandBuffer)

        encoder.setComputePipelineState(signalPipelineState)
        encoder.setBuffer(slot.indexBuffer, offset: 0, index: 0)
        encoder.setBuffer(slot.paletteBuffer, offset: 0, index: 1)
        encoder.setBuffer(resources.signalOutputBuffer, offset: 0, index: 2)
        encoder.setC64Bytes(pixelCountValue, index: 3)
        encoder.setC64Bytes(widthValue, index: 4)
        encoder.setC64Bytes(delayLineEnabledValue, index: 5)
        encoder.setBuffer(slot.signalRowsBuffer, offset: 0, index: 6)
        encoder.setC64Bytes(chromaSubsamplingEnabledValue, index: 7)
        encoder.setC64Bytes(fullChromaDelayValue, index: 8)
        encoder.setBuffer(resources.sourceScanlineMaskBuffer, offset: 0, index: 9)

        let threadsPerThreadgroup = MTLSize(width: min(signalPipelineState.maxTotalThreadsPerThreadgroup, 256),
                                            height: 1,
                                            depth: 1)
        let threadgroups = MTLSize(width: (pixelCount + threadsPerThreadgroup.width - 1) / threadsPerThreadgroup.width,
                                   height: 1,
                                   depth: 1)
        encoder.dispatchThreadgroups(threadgroups, threadsPerThreadgroup: threadsPerThreadgroup)
        encoder.endEncoding()

        if usesPresentationPass {
            guard let presentationPipelineState,
                  let presentationEncoder = commandBuffer.makeComputeCommandEncoder() else {
                return nil
            }

            presentationEncoder.setComputePipelineState(presentationPipelineState)
            presentationEncoder.setBuffer(resources.signalOutputBuffer, offset: 0, index: 0)
            presentationEncoder.setBuffer(outputResources.finalOutputBuffer, offset: 0, index: 1)
            presentationEncoder.setC64Bytes(outputPixelCountValue, index: 2)
            presentationEncoder.setC64Bytes(widthValue, index: 3)
            presentationEncoder.setC64Bytes(sourceHeightValue, index: 4)
            presentationEncoder.setC64Bytes(outputWidthValue, index: 5)
            presentationEncoder.setC64Bytes(drawWidthValue, index: 6)
            presentationEncoder.setC64Bytes(drawHeightValue, index: 7)
            presentationEncoder.setC64Bytes(offsetYValue, index: 8)

            let presentationThreadsPerThreadgroup = MTLSize(width: min(presentationPipelineState.maxTotalThreadsPerThreadgroup, 256),
                                                            height: 1,
                                                            depth: 1)
            let presentationThreadgroups = MTLSize(width: (outputPixelCount + presentationThreadsPerThreadgroup.width - 1) / presentationThreadsPerThreadgroup.width,
                                                   height: 1,
                                                   depth: 1)
            presentationEncoder.dispatchThreadgroups(presentationThreadgroups,
                                                     threadsPerThreadgroup: presentationThreadsPerThreadgroup)
            presentationEncoder.endEncoding()

            if usesScanlinePass {
                guard let scanlineMaskPipelineState,
                      let scanlineCompositePipelineState,
                      let outputScanlineMaskBuffer = outputResources.outputScanlineMaskBuffer,
                      let maskEncoder = commandBuffer.makeComputeCommandEncoder() else {
                    return nil
                }

                maskEncoder.setComputePipelineState(scanlineMaskPipelineState)
                maskEncoder.setBuffer(resources.sourceScanlineMaskBuffer, offset: 0, index: 0)
                maskEncoder.setBuffer(outputScanlineMaskBuffer, offset: 0, index: 1)
                maskEncoder.setC64Bytes(outputPixelCountValue, index: 2)
                maskEncoder.setC64Bytes(widthValue, index: 3)
                maskEncoder.setC64Bytes(sourceHeightValue, index: 4)
                maskEncoder.setC64Bytes(outputWidthValue, index: 5)
                maskEncoder.setC64Bytes(drawWidthValue, index: 6)
                maskEncoder.setC64Bytes(drawHeightValue, index: 7)
                maskEncoder.setC64Bytes(offsetYValue, index: 8)

                let maskThreadsPerThreadgroup = MTLSize(width: min(scanlineMaskPipelineState.maxTotalThreadsPerThreadgroup, 256),
                                                        height: 1,
                                                        depth: 1)
                let maskThreadgroups = MTLSize(width: (outputPixelCount + maskThreadsPerThreadgroup.width - 1) / maskThreadsPerThreadgroup.width,
                                               height: 1,
                                               depth: 1)
                maskEncoder.dispatchThreadgroups(maskThreadgroups,
                                                 threadsPerThreadgroup: maskThreadsPerThreadgroup)
                maskEncoder.endEncoding()

                guard let compositeEncoder = commandBuffer.makeComputeCommandEncoder() else {
                    return nil
                }

                compositeEncoder.setComputePipelineState(scanlineCompositePipelineState)
                compositeEncoder.setBuffer(outputResources.finalOutputBuffer, offset: 0, index: 0)
                compositeEncoder.setBuffer(outputScanlineMaskBuffer, offset: 0, index: 1)
                compositeEncoder.setC64Bytes(outputPixelCountValue, index: 2)
                compositeEncoder.setC64Bytes(outputWidthValue, index: 3)
                compositeEncoder.setC64Bytes(scanlineCadenceValue, index: 4)

                let compositeThreadsPerThreadgroup = MTLSize(width: min(scanlineCompositePipelineState.maxTotalThreadsPerThreadgroup, 256),
                                                             height: 1,
                                                             depth: 1)
                let compositeThreadgroups = MTLSize(width: (outputPixelCount + compositeThreadsPerThreadgroup.width - 1) / compositeThreadsPerThreadgroup.width,
                                                    height: 1,
                                                    depth: 1)
                compositeEncoder.dispatchThreadgroups(compositeThreadgroups,
                                                      threadsPerThreadgroup: compositeThreadsPerThreadgroup)
                compositeEncoder.endEncoding()
            }
        }

        if let destinationTexture {
            guard let blitEncoder = commandBuffer.makeBlitCommandEncoder() else {
                return nil
            }

            blitEncoder.copy(from: outputResources.finalOutputBuffer,
                             sourceOffset: 0,
                             sourceBytesPerRow: outputSize.width * MemoryLayout<MetalRGBA>.stride,
                             sourceBytesPerImage: outputPixelCount * MemoryLayout<MetalRGBA>.stride,
                             sourceSize: MTLSize(width: outputSize.width,
                                                 height: outputSize.height,
                                                 depth: 1),
                             to: destinationTexture,
                             destinationSlice: 0,
                             destinationLevel: 0,
                             destinationOrigin: MTLOrigin(x: 0, y: 0, z: 0))
            blitEncoder.endEncoding()
        }

        return MetalRenderPlan(finalOutputBuffer: outputResources.finalOutputBuffer,
                               outputPixelCount: outputPixelCount)
    }
}

private struct MetalRenderPlan {
    let finalOutputBuffer: MTLBuffer
    let outputPixelCount: Int
}

/// The buffers the CPU fills for one Colodore render: its indices and the settings-derived signal buffers.
private final class ColodoreUploadSlot {
    let indexBuffer: MTLBuffer
    let paletteBuffer: MTLBuffer
    let signalRowsBuffer: MTLBuffer
    /// The settings the signal buffers hold.
    var settings: C64ColodoreSettings?

    init?(device: MTLDevice, pixelCount: Int, paletteLength: Int, signalRowsLength: Int) {
        guard let indexBuffer = device.makeBuffer(length: max(pixelCount, 1), options: .storageModeShared),
              let paletteBuffer = device.makeBuffer(length: paletteLength, options: .storageModeShared),
              let signalRowsBuffer = device.makeBuffer(length: signalRowsLength, options: .storageModeShared) else {
            return nil
        }
        self.indexBuffer = indexBuffer
        self.paletteBuffer = paletteBuffer
        self.signalRowsBuffer = signalRowsBuffer
    }
}

fileprivate final class MetalRenderResources {
    let width: Int
    let height: Int
    let pixelCount: Int
    /// The indices and signal buffers of each render in flight.
    let uploadPool: MetalUploadPool<ColodoreUploadSlot>
    let signalOutputBuffer: MTLBuffer
    let sourceScanlineMaskBuffer: MTLBuffer

    private let device: MTLDevice
    private var outputResourcesByKey: [MetalOutputResourceKey: MetalOutputResources] = [:]
    /// The signal buffers of the settings rendered last.
    private var signalBuffers: (settings: C64ColodoreSettings, paletteBytes: [UInt8], signalRows: [MetalYUV])?

    private static let paletteLength = C64ColodoreSettings.default.metalSignalPaletteBytes.count
    private static let signalRowsLength = C64ColodoreSettings.default.metalSignalRows.count
        * MemoryLayout<MetalYUV>.stride

    init?(device: MTLDevice, width: Int, height: Int) {
        self.device = device
        self.width = width
        self.height = height
        let pixelCount = width * height
        self.pixelCount = pixelCount

        let paletteLength = Self.paletteLength
        let signalRowsLength = Self.signalRowsLength
        uploadPool = MetalUploadPool {
            ColodoreUploadSlot(device: device, pixelCount: pixelCount, paletteLength: paletteLength,
                               signalRowsLength: signalRowsLength)
        }
        guard let signalOutputBuffer = device.makeBuffer(length: pixelCount * MemoryLayout<MetalRGBA>.stride,
                                                         options: .storageModeShared),
              let sourceScanlineMaskBuffer = device.makeBuffer(length: pixelCount,
                                                               options: .storageModeShared) else {
            return nil
        }

        self.signalOutputBuffer = signalOutputBuffer
        self.sourceScanlineMaskBuffer = sourceScanlineMaskBuffer
    }

    /// Writes one render's indices into its slot and, when the slot holds other settings, the signal buffers.
    ///
    /// The signal buffers are a pure function of the settings, and building them runs the full Colodore color
    /// science: a signal-palette build plus 544 RGB conversions for the direct and delay-line entries. Laced phase
    /// playback renders at the display's refresh rate, so the buffers of the settings rendered last are kept, and a
    /// slot that already holds them is not written again.
    func upload(indices: [UInt8], settings: C64ColodoreSettings, into slot: ColodoreUploadSlot) {
        copy(indices, to: slot.indexBuffer)
        guard slot.settings != settings else { return }
        let buffers: (paletteBytes: [UInt8], signalRows: [MetalYUV])
        if let signalBuffers, signalBuffers.settings == settings {
            buffers = (signalBuffers.paletteBytes, signalBuffers.signalRows)
        } else {
            buffers = settings.metalSignalBuffers()
            signalBuffers = (settings, buffers.paletteBytes, buffers.signalRows)
        }
        copy(buffers.paletteBytes, to: slot.paletteBuffer)
        copy(buffers.signalRows, to: slot.signalRowsBuffer)
        slot.settings = settings
    }

    func outputResources(outputSize: C64DisplayImageSize,
                         usesPresentationPass: Bool,
                         usesScanlinePass: Bool) -> MetalOutputResources? {
        let key = MetalOutputResourceKey(width: outputSize.width,
                                         height: outputSize.height,
                                         usesPresentationPass: usesPresentationPass,
                                         usesScanlinePass: usesScanlinePass)
        if let resources = outputResourcesByKey[key] {
            return resources
        }

        let outputPixelCount = outputSize.width * outputSize.height
        let finalOutputBuffer: MTLBuffer?
        if usesPresentationPass {
            finalOutputBuffer = device.makeBuffer(length: outputPixelCount * MemoryLayout<MetalRGBA>.stride,
                                                  options: .storageModeShared)
        } else {
            finalOutputBuffer = signalOutputBuffer
        }

        let outputScanlineMaskBuffer = usesScanlinePass
            ? device.makeBuffer(length: outputPixelCount, options: .storageModeShared)
            : nil

        guard let finalOutputBuffer,
              !usesScanlinePass || outputScanlineMaskBuffer != nil else {
            return nil
        }

        let resources = MetalOutputResources(finalOutputBuffer: finalOutputBuffer,
                                             outputScanlineMaskBuffer: outputScanlineMaskBuffer)
        outputResourcesByKey[key] = resources
        return resources
    }

    private func copy<T>(_ values: [T], to buffer: MTLBuffer) {
        values.withUnsafeBytes { bytes in
            guard let baseAddress = bytes.baseAddress else { return }
            buffer.contents().copyMemory(from: baseAddress,
                                         byteCount: min(bytes.count, buffer.length))
        }
    }
}

private struct MetalOutputResources {
    let finalOutputBuffer: MTLBuffer
    let outputScanlineMaskBuffer: MTLBuffer?
}

private struct MetalOutputResourceKey: Hashable {
    let width: Int
    let height: Int
    let usesPresentationPass: Bool
    let usesScanlinePass: Bool
}

private extension MTLComputeCommandEncoder {
    func setC64Bytes<T: BitwiseCopyable>(_ value: T, index: Int) {
        var mutableValue = value
        setBytes(&mutableValue,
                 length: MemoryLayout<T>.stride,
                 index: index)
    }
}

private struct MetalRGBA {
    var r: UInt8
    var g: UInt8
    var b: UInt8
    var a: UInt8
}

private struct MetalYUV {
    var y: Float
    var u: Float
    var v: Float
}

private struct MetalPresentationGeometry {
    let drawWidth: Int
    let drawHeight: Int
    let offsetY: Float
    let scanlineCadence: Int

    static func geometry(sourceWidth: Int,
                         sourceHeight: Int,
                         outputSize: C64DisplayImageSize) -> MetalPresentationGeometry {
        if let scale = presentationScale(sourceWidth: sourceWidth,
                                         sourceHeight: sourceHeight,
                                         outputSize: outputSize) {
            return MetalPresentationGeometry(drawWidth: outputSize.width,
                                             drawHeight: sourceHeight * scale,
                                             offsetY: -Float(scale - 1) / 2.0,
                                             scanlineCadence: scanlineCadence(forPresentationScale: scale))
        }

        return MetalPresentationGeometry(drawWidth: outputSize.width,
                                         drawHeight: outputSize.height,
                                         offsetY: 0,
                                         scanlineCadence: scanlineCadence(sourceWidth: sourceWidth,
                                                                         sourceHeight: sourceHeight,
                                                                         outputSize: outputSize))
    }

    private static func presentationScale(sourceWidth: Int,
                                          sourceHeight: Int,
                                          outputSize: C64DisplayImageSize) -> Int? {
        guard sourceWidth > 0, sourceHeight > 1 else { return nil }
        for scale in 1...8 {
            let aspectWidth = Int((Double(sourceWidth * scale) * 15.0 / 16.0).rounded())
            let presentationHeight = (sourceHeight - 1) * scale + 1
            if outputSize.width == aspectWidth && outputSize.height == presentationHeight {
                return scale
            }
        }
        return nil
    }

    private static func scanlineCadence(sourceWidth: Int,
                                        sourceHeight: Int,
                                        outputSize: C64DisplayImageSize) -> Int {
        if let scale = squarePixelScale(sourceWidth: sourceWidth,
                                        sourceHeight: sourceHeight,
                                        outputSize: outputSize) {
            return scanlineCadence(forPresentationScale: scale)
        }

        return 3
    }

    private static func squarePixelScale(sourceWidth: Int,
                                         sourceHeight: Int,
                                         outputSize: C64DisplayImageSize) -> Int? {
        guard sourceWidth > 0, sourceHeight > 0 else { return nil }
        for scale in 1...8 {
            if outputSize.width == sourceWidth * scale && outputSize.height == sourceHeight * scale {
                return scale
            }
        }
        return nil
    }

    private static func scanlineCadence(forPresentationScale scale: Int) -> Int {
        // Pepto's Colodore JS uses shift = 0 for "double" and 1 otherwise,
        // then clears rows with i += 2 + shift.
        scale == 2 ? 2 : 3
    }
}

private extension C64ColodoreSettings {
    /// Both GPU buffers derive from one signal-palette build, so this produces
    /// them together rather than letting each rebuild the palette on its own.
    func metalSignalBuffers() -> (paletteBytes: [UInt8], signalRows: [MetalYUV]) {
        let rowValues = metalSignalRowValues
        return (metalSignalPaletteBytes(from: rowValues),
                Self.metalSignalRowsBuffer(from: rowValues))
    }

    var metalSignalPaletteBytes: [UInt8] {
        metalSignalPaletteBytes(from: metalSignalRowValues)
    }

    var metalSignalRows: [MetalYUV] {
        Self.metalSignalRowsBuffer(from: metalSignalRowValues)
    }

    private func metalSignalPaletteBytes(from signalRows: [[ColodoreYUV]]) -> [UInt8] {
        let settings = ColodoreSettingsReference(brightness: brightness,
                                                 contrast: contrast,
                                                 saturation: saturation,
                                                 earlyLuma: chipRevision == .vicIIFirst)
        var bytes: [UInt8] = []
        bytes.reserveCapacity((32 + 512) * 4)

        for lineSignals in signalRows {
            for signal in lineSignals {
                appendRGBABytes(from: signal, settings: settings, into: &bytes)
            }
        }

        for line in 0..<2 {
            let previousLine = line == 0 ? 1 : 0
            for currentSignal in signalRows[line] {
                for previousSignal in signalRows[previousLine] {
                    let delayedSignal = ColodoreYUV(y: currentSignal.y,
                                                    u: (currentSignal.u + previousSignal.u) / 2.0,
                                                    v: delayType == .fullChroma
                                                        ? (currentSignal.v + previousSignal.v) / 2.0
                                                        : currentSignal.v)
                    appendRGBABytes(from: delayedSignal, settings: settings, into: &bytes)
                }
            }
        }

        return bytes
    }

    private static func metalSignalRowsBuffer(from signalRows: [[ColodoreYUV]]) -> [MetalYUV] {
        signalRows.flatMap { row in
            row.map { signal in
                MetalYUV(y: Float(signal.y),
                         u: Float(signal.u),
                         v: Float(signal.v))
            }
        }
    }

    private var metalSignalRowValues: [[ColodoreYUV]] {
        let settings = ColodoreSettingsReference(brightness: brightness,
                                                 contrast: contrast,
                                                 saturation: saturation,
                                                 earlyLuma: chipRevision == .vicIIFirst)
        let signalPalette = ColodoreSignalRenderer.vicIISignalPalette(settings: settings)

        return (0..<2).map { line in
            signalPalette.map { signal in
                hanoverBars
                    ? ColodoreSignalRenderer.signal(signal, applyingHanoverBarsForLine: line)
                    : signal
            }
        }
    }

    /// Appends in place rather than returning an array: this runs 544 times per
    /// palette build, and a fresh four-byte array for each was pure garbage.
    private func appendRGBABytes(from signal: ColodoreYUV,
                                 settings: ColodoreSettingsReference,
                                 into bytes: inout [UInt8]) {
        let bufferedSignal = ColodoreYUV(y: Double(ColodoreByteMath.byte(signal.y)),
                                         u: signal.u,
                                         v: signal.v)
        let color = ColodoreSignalRenderer.renderRGB(signal: bufferedSignal,
                                                     settings: settings)
        bytes.append(color.r)
        bytes.append(color.g)
        bytes.append(color.b)
        bytes.append(255)
    }
}
