import Foundation
import Metal

/// An image uploaded for `C64VICEMetalRenderer`, with the buffers its renders reuse.
public final class C64VICEMetalSession {
    public let width: Int
    public let height: Int

    private let renderer: C64VICEMetalRenderer
    private let resources: VICEMetalResources

    fileprivate init(renderer: C64VICEMetalRenderer, resources: VICEMetalResources) {
        self.renderer = renderer
        self.resources = resources
        width = resources.width
        height = resources.height
    }

    /// Replaces the indices this session renders, keeping its buffers. The image must have the session's size.
    ///
    /// The caller owns the synchronization: a command buffer that has not completed can still read the indices, so
    /// cycle a few sessions rather than rewriting the one that just drew.
    public func update(image: C64IndexedImage) throws {
        try image.validate()
        guard image.width == width, image.height == height else {
            throw C64DisplayRendererError.invalidDimensions(width: image.width, height: image.height)
        }
        resources.updateIndices(image.indices)
    }

    /// Encodes a render into `texture`, an `.rgba8Unorm` texture of the output's size at `deviceScale`, and returns
    /// that size.
    @discardableResult
    public func encodeRender(settings: C64VICESettings = .default,
                             output: C64DisplayOutput = .presentation3x,
                             deviceScale: Int = 1,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> C64DisplayImageSize {
        try renderer.encode(resources: resources, settings: settings, output: output, deviceScale: deviceScale,
                            commandBuffer: commandBuffer, destinationTexture: texture).size
    }
}

/// Renders indexed images with VICE 3.10's VIC-II PAL CRT emulation on the GPU, with the outputs, sizes, and errors
/// of `C64VICERenderer`.
///
/// The CRT filter is integer arithmetic and table lookups, and the presentation applies the CPU's bicubic taps in
/// the same order in `f32` without fused multiply-adds, so every output equals `C64VICERenderer`'s byte for byte.
public struct C64VICEMetalRenderer {
    private let device: MTLDevice?
    private let commandQueue: MTLCommandQueue?
    private let pipelines: VICEMetalPipelines?

    public init(device: MTLDevice? = MTLCreateSystemDefaultDevice()) {
        self.init(device: device, libraryBundle: .module)
    }

    /// Uses the bundle's compiled `default.metallib` when it holds the VICE kernels, otherwise compiles the
    /// package-owned shader source once, here. Renders reuse the pipelines.
    public init(device: MTLDevice?, libraryBundle: Bundle) {
        self.device = device
        commandQueue = device?.makeCommandQueue()
        pipelines = device.flatMap { VICEMetalPipelines(device: $0, bundle: libraryBundle) }
    }

    /// The double-size CRT frame, `2 * width` by `2 * height`, equal to `C64VICERenderer.renderFrame`.
    public func renderFrame(_ image: C64IndexedImage, settings: C64VICESettings = .default) throws -> C64RenderedImage {
        try render(image, settings: settings, output: .squarePixels(scale: 2))
    }

    /// The image as VICE shows it at an output size and device scale, as
    /// `C64VICERenderer.render(_:settings:output:deviceScale:)` describes.
    public func render(_ image: C64IndexedImage,
                       settings: C64VICESettings = .default,
                       output: C64DisplayOutput = .presentation3x,
                       deviceScale: Int = 1) throws -> C64RenderedImage {
        let resources = try makeResources(for: image)
        guard let commandBuffer = commandQueue?.makeCommandBuffer() else {
            throw C64DisplayRendererError.backendUnavailable
        }
        let plan = try encode(resources: resources, settings: settings, output: output, deviceScale: deviceScale,
                              commandBuffer: commandBuffer, destinationTexture: nil)
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        guard commandBuffer.error == nil else { throw C64DisplayRendererError.renderFailed }

        let count = plan.size.width * plan.size.height * 4
        let bytes = UnsafeBufferPointer(start: plan.output.contents().bindMemory(to: UInt8.self, capacity: count),
                                        count: count)
        return C64RenderedImage(width: plan.size.width, height: plan.size.height, rgba: Array(bytes))
    }

    /// A private `.rgba8Unorm` texture of the output's size at `deviceScale` for an image, for
    /// `renderTexture(_:settings:output:deviceScale:into:)`.
    public func makeTexture(for image: C64IndexedImage, output: C64DisplayOutput = .presentation3x,
                            deviceScale: Int = 1) throws -> MTLTexture {
        try image.validate()
        let size = try C64VICERenderer.renderedSize(for: output, width: image.width, height: image.height,
                                                    deviceScale: deviceScale)
        guard let device else { throw C64DisplayRendererError.backendUnavailable }
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: size.width,
                                                                  height: size.height, mipmapped: false)
        descriptor.usage = [.shaderRead]
        descriptor.storageMode = .private
        guard let texture = device.makeTexture(descriptor: descriptor) else {
            throw C64DisplayRendererError.backendUnavailable
        }
        return texture
    }

    /// A session that keeps an image's buffers across renders, for repeated rendering of one image or of images of
    /// one size.
    public func makeSession(for image: C64IndexedImage) throws -> C64VICEMetalSession {
        C64VICEMetalSession(renderer: self, resources: try makeResources(for: image))
    }

    public func renderTexture(_ image: C64IndexedImage,
                              settings: C64VICESettings = .default,
                              output: C64DisplayOutput = .presentation3x,
                              deviceScale: Int = 1) throws -> C64MetalRenderedTexture {
        try renderTexture(image, settings: settings, output: output, deviceScale: deviceScale,
                          into: makeTexture(for: image, output: output, deviceScale: deviceScale))
    }

    public func renderTexture(_ image: C64IndexedImage,
                              settings: C64VICESettings = .default,
                              output: C64DisplayOutput = .presentation3x,
                              deviceScale: Int = 1,
                              into texture: MTLTexture) throws -> C64MetalRenderedTexture {
        let resources = try makeResources(for: image)
        guard let commandBuffer = commandQueue?.makeCommandBuffer() else {
            throw C64DisplayRendererError.backendUnavailable
        }
        let size = try encode(resources: resources, settings: settings, output: output, deviceScale: deviceScale,
                              commandBuffer: commandBuffer, destinationTexture: texture).size
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        guard commandBuffer.error == nil else { throw C64DisplayRendererError.renderFailed }
        return C64MetalRenderedTexture(width: size.width, height: size.height, texture: texture)
    }

    /// Encodes a render into a caller-owned command buffer and texture and returns the output size.
    @discardableResult
    public func encodeRender(_ image: C64IndexedImage,
                             settings: C64VICESettings = .default,
                             output: C64DisplayOutput = .presentation3x,
                             deviceScale: Int = 1,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> C64DisplayImageSize {
        try encode(resources: makeResources(for: image), settings: settings, output: output, deviceScale: deviceScale,
                   commandBuffer: commandBuffer, destinationTexture: texture).size
    }

    private func makeResources(for image: C64IndexedImage) throws -> VICEMetalResources {
        try image.validate()
        guard let device, let resources = VICEMetalResources(device: device, image: image) else {
            throw C64DisplayRendererError.backendUnavailable
        }
        return resources
    }

    fileprivate func encode(resources: VICEMetalResources,
                            settings: C64VICESettings,
                            output: C64DisplayOutput,
                            deviceScale: Int,
                            commandBuffer: MTLCommandBuffer,
                            destinationTexture: MTLTexture?) throws -> VICEMetalRenderPlan {
        let presentation = try C64VICERenderer.presentation(for: output, deviceScale: deviceScale)
        let window = try C64VICERenderer.renderedSize(for: output, width: resources.width, height: resources.height)
        let size = C64DisplayImageSize(width: window.width * deviceScale, height: window.height * deviceScale)
        guard let pipelines else { throw C64DisplayRendererError.backendUnavailable }
        if let destinationTexture {
            guard destinationTexture.pixelFormat == .rgba8Unorm,
                  destinationTexture.width == size.width,
                  destinationTexture.height == size.height else {
                throw C64DisplayRendererError.renderFailed
            }
        }

        let presents = presentation.presents
        let presentationResources = presents
            ? resources.presentationResources(width: window.width, height: window.height, deviceScale: deviceScale,
                                              aspectMode: presentation.aspectMode)
            : nil
        guard !presents || presentationResources != nil,
              let encoder = commandBuffer.makeComputeCommandEncoder() else {
            throw C64DisplayRendererError.backendUnavailable
        }

        var crt = resources.crtState(for: settings)
        let frameWidth = 2 * resources.width
        let frameHeight = 2 * resources.height

        encoder.setComputePipelineState(pipelines.channels)
        encoder.setBuffer(resources.indexBuffer, offset: 0, index: 0)
        encoder.setBuffer(resources.channelBuffer, offset: 0, index: 1)
        encoder.setBytes(&crt.parameters, length: MemoryLayout<VICECRTParameters>.stride, index: 2)
        crt.tables.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 3) }
        encoder.dispatch(pipelines.channels, width: frameWidth, height: resources.height + 1)

        encoder.setComputePipelineState(pipelines.frame)
        encoder.setBuffer(resources.channelBuffer, offset: 0, index: 0)
        encoder.setBuffer(resources.frameBuffer, offset: 0, index: 1)
        encoder.dispatch(pipelines.frame, width: frameWidth, height: frameHeight)

        var finalOutput = resources.frameBuffer
        if let presentationResources {
            var parameters = presentationResources.parameters
            encoder.setComputePipelineState(pipelines.present)
            encoder.setBuffer(resources.frameBuffer, offset: 0, index: 0)
            encoder.setBuffer(presentationResources.outputBuffer, offset: 0, index: 1)
            encoder.setBuffer(presentationResources.columnIndexBuffer, offset: 0, index: 2)
            encoder.setBuffer(presentationResources.columnWeightBuffer, offset: 0, index: 3)
            encoder.setBuffer(presentationResources.rowIndexBuffer, offset: 0, index: 4)
            encoder.setBuffer(presentationResources.rowWeightBuffer, offset: 0, index: 5)
            encoder.setBytes(&parameters, length: MemoryLayout<VICEPresentationParameters>.stride, index: 6)
            VICEMetalResources.unitValues.withUnsafeBytes {
                encoder.setBytes($0.baseAddress!, length: $0.count, index: 7)
            }
            encoder.dispatch(pipelines.present, width: size.width, height: size.height)
            finalOutput = presentationResources.outputBuffer
        }
        encoder.endEncoding()

        if let destinationTexture {
            guard let blit = commandBuffer.makeBlitCommandEncoder() else {
                throw C64DisplayRendererError.backendUnavailable
            }
            blit.copy(from: finalOutput, sourceOffset: 0, sourceBytesPerRow: size.width * 4,
                      sourceBytesPerImage: size.width * size.height * 4,
                      sourceSize: MTLSize(width: size.width, height: size.height, depth: 1),
                      to: destinationTexture, destinationSlice: 0, destinationLevel: 0,
                      destinationOrigin: MTLOrigin(x: 0, y: 0, z: 0))
            blit.endEncoding()
        }
        return VICEMetalRenderPlan(output: finalOutput, size: size)
    }
}

private struct VICEMetalRenderPlan {
    let output: MTLBuffer
    let size: C64DisplayImageSize
}

/// The three kernels, built once per renderer.
private final class VICEMetalPipelines {
    let channels: MTLComputePipelineState
    let frame: MTLComputePipelineState
    let present: MTLComputePipelineState

    init?(device: MTLDevice, bundle: Bundle) {
        guard let library = Self.library(device: device, bundle: bundle),
              let channels = Self.pipeline("vice_crt_channels", library, device),
              let frame = Self.pipeline("vice_crt_frame", library, device),
              let present = Self.pipeline("vice_present", library, device) else {
            return nil
        }
        self.channels = channels
        self.frame = frame
        self.present = present
    }

    /// Safe math, so that the presentation's sums are not reassociated.
    private static func library(device: MTLDevice, bundle: Bundle) -> MTLLibrary? {
        if bundle.url(forResource: "default", withExtension: "metallib") != nil,
           let library = try? device.makeDefaultLibrary(bundle: bundle),
           library.functionNames.contains("vice_crt_channels") {
            return library
        }
        guard let url = bundle.url(forResource: "C64VICEShaders", withExtension: "metal"),
              let source = try? String(contentsOf: url, encoding: .utf8) else {
            return nil
        }
        let options = MTLCompileOptions()
        options.mathMode = .safe
        options.mathFloatingPointFunctions = .precise
        return try? device.makeLibrary(source: source, options: options)
    }

    private static func pipeline(_ name: String, _ library: MTLLibrary,
                                 _ device: MTLDevice) -> MTLComputePipelineState? {
        guard let function = library.makeFunction(name: name) else { return nil }
        return try? device.makeComputePipelineState(function: function)
    }
}

/// `VICECRTParameters` in the shader.
private struct VICECRTParameters {
    var width: UInt32
    var height: UInt32
    var firstRasterLine: Int32
    var oddLineGain: Int32
    var uOnlyDelayLine: UInt32
}

/// `VICEPresentationParameters` in the shader.
private struct VICEPresentationParameters {
    var frameWidth: UInt32
    var frameHeight: UInt32
    var outputWidth: UInt32
    var outputHeight: UInt32
    var firstColumn: UInt32
    var columnCount: UInt32
    var firstRow: UInt32
    var rowCount: UInt32
    /// The RGBA bytes outside the image, packed with red in the low byte; 0 is transparent, as the renderers output.
    var background: UInt32
}

private struct VICEPresentationKey: Hashable {
    let width: Int
    let height: Int
    let deviceScale: Int
    let aspectMode: C64VICEAspectMode
}

/// The output buffer and taps of one output size, which do not depend on the settings.
private struct VICEPresentationResources {
    let parameters: VICEPresentationParameters
    let outputBuffer: MTLBuffer
    let columnIndexBuffer: MTLBuffer
    let columnWeightBuffer: MTLBuffer
    let rowIndexBuffer: MTLBuffer
    let rowWeightBuffer: MTLBuffer
}

private final class VICEMetalResources {
    let width: Int
    let height: Int
    let firstRasterLine: Int
    let indexBuffer: MTLBuffer
    /// One row of channel values per source row and one more, `2 * width` columns of four `Int16`s.
    let channelBuffer: MTLBuffer
    /// The double-size frame.
    let frameBuffer: MTLBuffer

    /// `Float(i) / 255`, as the CPU presentation computes it.
    static let unitValues: [Float] = (0...255).map { Float($0) / 255 }

    private let device: MTLDevice
    private var presentations: [VICEPresentationKey: VICEPresentationResources] = [:]
    /// The tables of the settings rendered last. A calibration drag changes them per frame; anything else renders
    /// with the same settings repeatedly.
    private var crt: (settings: C64VICESettings, state: (parameters: VICECRTParameters, tables: [UInt8]))?

    init?(device: MTLDevice, image: C64IndexedImage) {
        self.device = device
        width = image.width
        height = image.height
        firstRasterLine = VICEFrame.firstRasterLine(width: image.width, height: image.height)
        guard let indexBuffer = image.indices.withUnsafeBytes({ bytes in
                  device.makeBuffer(bytes: bytes.baseAddress!, length: bytes.count, options: .storageModeShared)
              }),
              let channelBuffer = device.makeBuffer(length: (height + 1) * 2 * width * 8,
                                                    options: .storageModePrivate),
              let frameBuffer = device.makeBuffer(length: 4 * width * height * 4, options: .storageModeShared) else {
            return nil
        }
        self.indexBuffer = indexBuffer
        self.channelBuffer = channelBuffer
        self.frameBuffer = frameBuffer
    }

    func updateIndices(_ indices: [UInt8]) {
        indices.withUnsafeBytes { bytes in
            guard let base = bytes.baseAddress else { return }
            indexBuffer.contents().copyMemory(from: base, byteCount: min(bytes.count, indexBuffer.length))
        }
    }

    /// The shader parameters and tables for settings. The tables reach the GPU as bytes copied at encoding, so a
    /// render still in flight keeps the tables it was encoded with.
    func crtState(for settings: C64VICESettings) -> (parameters: VICECRTParameters, tables: [UInt8]) {
        if let crt, crt.settings == settings { return crt.state }
        let tables = VICETables(settings: settings)
        var bytes = [UInt8]()
        bytes.reserveCapacity(6 * 16 * 4 + tables.picture.count + tables.between.count)
        for table in [tables.side, tables.center, tables.evenU, tables.evenV, tables.oddU, tables.oddV] {
            precondition(table.count == VICEColorModel.colorCount)
            table.withUnsafeBytes { bytes.append(contentsOf: $0) }
        }
        bytes.append(contentsOf: tables.picture)
        bytes.append(contentsOf: tables.between)
        let parameters = VICECRTParameters(width: UInt32(width), height: UInt32(height),
                                           firstRasterLine: Int32(firstRasterLine),
                                           oddLineGain: tables.oddLineGain,
                                           uOnlyDelayLine: settings.uOnlyDelayLine ? 1 : 0)
        let state = (parameters: parameters, tables: bytes)
        crt = (settings, state)
        return state
    }

    /// The presentation of the double-size frame in VICE's window of a size in points, `deviceScale` pixels per
    /// point, with the frame's bicubic taps.
    func presentationResources(width windowWidth: Int, height windowHeight: Int, deviceScale: Int,
                               aspectMode: C64VICEAspectMode) -> VICEPresentationResources? {
        let key = VICEPresentationKey(width: windowWidth, height: windowHeight, deviceScale: deviceScale,
                                      aspectMode: aspectMode)
        if let resources = presentations[key] { return resources }

        let frameWidth = 2 * width
        let frameHeight = 2 * height
        let view = C64VICEView(width: windowWidth, height: windowHeight, scale: deviceScale)
        let outputWidth = view.deviceWidth
        let outputHeight = view.deviceHeight
        guard let geometry = C64VICEPresentationGeometry(textureWidth: frameWidth, textureHeight: frameHeight,
                                                         view: view, aspectMode: aspectMode) else {
            return nil
        }
        let columns = geometry.columns
        let rows = geometry.rows
        let columnTaps = C64VICEPresentation.Taps(coordinates: columns.map(geometry.textureX(column:)),
                                                  texels: frameWidth)
        let rowTaps = C64VICEPresentation.Taps(coordinates: rows.map(geometry.textureY(row:)), texels: frameHeight)

        guard let outputBuffer = device.makeBuffer(length: outputWidth * outputHeight * 4,
                                                   options: .storageModeShared),
              let columnIndexBuffer = makeBuffer(columnTaps.index.map(Int32.init)),
              let columnWeightBuffer = makeBuffer(columnTaps.weight),
              let rowIndexBuffer = makeBuffer(rowTaps.index.map(Int32.init)),
              let rowWeightBuffer = makeBuffer(rowTaps.weight) else {
            return nil
        }
        let parameters = VICEPresentationParameters(
            frameWidth: UInt32(frameWidth), frameHeight: UInt32(frameHeight),
            outputWidth: UInt32(outputWidth), outputHeight: UInt32(outputHeight),
            firstColumn: UInt32(columns.lowerBound), columnCount: UInt32(columns.count),
            firstRow: UInt32(rows.lowerBound), rowCount: UInt32(rows.count),
            background: 0)
        let resources = VICEPresentationResources(parameters: parameters,
                                                  outputBuffer: outputBuffer, columnIndexBuffer: columnIndexBuffer,
                                                  columnWeightBuffer: columnWeightBuffer,
                                                  rowIndexBuffer: rowIndexBuffer, rowWeightBuffer: rowWeightBuffer)
        presentations[key] = resources
        return resources
    }

    private func makeBuffer<T>(_ values: [T]) -> MTLBuffer? {
        guard !values.isEmpty else {
            return device.makeBuffer(length: MemoryLayout<T>.stride, options: .storageModeShared)
        }
        return values.withUnsafeBytes { bytes in
            device.makeBuffer(bytes: bytes.baseAddress!, length: bytes.count, options: .storageModeShared)
        }
    }
}

private extension MTLComputeCommandEncoder {
    /// Dispatches whole threadgroups over a `width` by `height` grid; the kernels skip positions outside it.
    func dispatch(_ pipeline: MTLComputePipelineState, width: Int, height: Int) {
        guard width > 0, height > 0 else { return }
        let threadWidth = pipeline.threadExecutionWidth
        let threadHeight = max(1, pipeline.maxTotalThreadsPerThreadgroup / threadWidth)
        let threadgroup = MTLSize(width: threadWidth, height: threadHeight, depth: 1)
        let threadgroups = MTLSize(width: (width + threadWidth - 1) / threadWidth,
                                   height: (height + threadHeight - 1) / threadHeight, depth: 1)
        dispatchThreadgroups(threadgroups, threadsPerThreadgroup: threadgroup)
    }
}
