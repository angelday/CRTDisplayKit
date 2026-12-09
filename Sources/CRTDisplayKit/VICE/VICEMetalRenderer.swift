import Foundation
import Metal

/// An image size's buffers for `VICEMetalRenderer`, rendering the indices it holds. The public front door is
/// `CRTMetalSession`, which renders through this.
final class VICEMetalSession {
    let width: Int
    let height: Int

    private let renderer: VICEMetalRenderer
    private let resources: VICEMetalResources
    private var indices: [UInt8]

    fileprivate init(renderer: VICEMetalRenderer, resources: VICEMetalResources, indices: [UInt8]) {
        self.renderer = renderer
        self.resources = resources
        self.indices = indices
        width = resources.width
        height = resources.height
    }

    /// Replaces the indices later renders read. A render already encoded keeps the indices it was encoded with:
    /// each encode copies them into a buffer no command buffer in flight still reads.
    func update(image: C64IndexedImage) throws {
        try image.validate()
        guard image.width == width, image.height == height else {
            throw CRTRendererError.invalidDimensions(width: image.width, height: image.height)
        }
        indices = image.indices
    }

    /// Encodes a render of the session's indices into `texture`, an `.rgba8Unorm` texture of the output's size at
    /// `deviceScale`, and returns that size.
    @discardableResult
    func encodeRender(settings: VICESettings = .default,
                      output: CRTDisplayOutput = .presentation3x,
                      deviceScale: Int = 1,
                      into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws -> CRTImageSize {
        try encodeRender(indices: indices, settings: settings, output: output, deviceScale: deviceScale,
                         into: texture, commandBuffer: commandBuffer)
    }

    /// As `encodeRender(settings:output:deviceScale:into:commandBuffer:)` for the validated indices of an image of
    /// the session's size, without replacing the session's own.
    @discardableResult
    func encodeRender(indices: [UInt8],
                      settings: VICESettings,
                      output: CRTDisplayOutput,
                      deviceScale: Int,
                      into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws -> CRTImageSize {
        try renderer.encode(resources: resources, input: .indices(indices), settings: settings, output: output,
                            deviceScale: deviceScale, commandBuffer: commandBuffer, destinationTexture: texture).size
    }

    /// As `encodeRender(indices:settings:output:deviceScale:into:commandBuffer:)` for the premultiplied RGBA of a
    /// full-color picture of the session's size.
    @discardableResult
    func encodeRender(pixels: [UInt8],
                      pixelAspect: CRTPixelAspect,
                      settings: VICESettings,
                      output: CRTDisplayOutput,
                      deviceScale: Int,
                      into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws -> CRTImageSize {
        try renderer.encode(resources: resources, input: .pixels(pixels, pixelAspect), settings: settings, output: output,
                            deviceScale: deviceScale, commandBuffer: commandBuffer, destinationTexture: texture).size
    }
}

/// What a render reads: C64 indices, or a full-color picture's premultiplied RGBA and pixel aspect.
private enum VICEMetalInput {
    case indices([UInt8])
    case pixels([UInt8], CRTPixelAspect)

    var pixelAspect: CRTPixelAspect {
        switch self {
        case .indices: .c64PAL
        case .pixels(_, let pixelAspect): pixelAspect
        }
    }
}

/// Renders indexed images and full-color pictures with VICE 3.10's VIC-II PAL CRT emulation on the GPU, with the
/// outputs, sizes, and errors of `VICERenderer`.
///
/// The CRT filter is integer arithmetic and table lookups, a full-color pixel's conversion repeats the CPU's `f32`
/// operations in their order, and the presentation applies the CPU's bicubic taps in the same order in `f32`, all
/// without fused multiply-adds, so every output equals `VICERenderer`'s byte for byte.
struct VICEMetalRenderer {
    private let device: MTLDevice?
    private let commandQueue: MTLCommandQueue?
    private let pipelines: VICEMetalPipelines?

    init(device: MTLDevice? = MTLCreateSystemDefaultDevice()) {
        self.init(device: device, libraryBundle: .module)
    }

    /// Uses the bundle's compiled `default.metallib` when it holds the VICE kernels, otherwise compiles the
    /// package-owned shader source once, here. Renders reuse the pipelines.
    init(device: MTLDevice?, libraryBundle: Bundle) {
        self.device = device
        commandQueue = device?.makeCommandQueue()
        pipelines = device.flatMap { VICEMetalPipelines(device: $0, bundle: libraryBundle) }
    }

    /// The double-size CRT frame, `2 * width` by `2 * height`, equal to `VICERenderer.renderFrame`.
    func renderFrame(_ picture: CRTPicture, settings: VICESettings = .default) throws -> CRTRenderedImage {
        try render(picture, settings: settings, output: .squarePixels(scale: 2))
    }

    /// The picture as VICE shows it at an output size and device scale, as
    /// `VICERenderer.render(_:settings:output:deviceScale:)` describes.
    func render(_ picture: CRTPicture,
                settings: VICESettings = .default,
                output: CRTDisplayOutput = .presentation3x,
                deviceScale: Int = 1) throws -> CRTRenderedImage {
        switch picture {
        case .c64(let image):
            return try render(.indices(image.indices), resources: makeResources(for: image), settings: settings,
                              output: output, deviceScale: deviceScale)
        case .rgb(let image):
            return try render(.pixels(image.rgba, image.pixelAspect),
                              resources: makeResources(width: image.width, height: image.height),
                              settings: settings, output: output, deviceScale: deviceScale)
        }
    }

    private func render(_ input: VICEMetalInput,
                        resources: VICEMetalResources,
                        settings: VICESettings,
                        output: CRTDisplayOutput,
                        deviceScale: Int) throws -> CRTRenderedImage {
        guard let commandBuffer = commandQueue?.makeCommandBuffer() else {
            throw CRTRendererError.backendUnavailable
        }
        let plan = try encode(resources: resources, input: input, settings: settings, output: output,
                              deviceScale: deviceScale, commandBuffer: commandBuffer, destinationTexture: nil)
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        guard commandBuffer.error == nil else { throw CRTRendererError.renderFailed }

        let count = plan.size.width * plan.size.height * 4
        let bytes = UnsafeBufferPointer(start: plan.output.contents().bindMemory(to: UInt8.self, capacity: count),
                                        count: count)
        return CRTRenderedImage(width: plan.size.width, height: plan.size.height, rgba: Array(bytes))
    }

    /// A private `.rgba8Unorm` texture of the output's size at `deviceScale` for an image.
    func makeTexture(for image: C64IndexedImage, output: CRTDisplayOutput = .presentation3x,
                     deviceScale: Int = 1) throws -> MTLTexture {
        try image.validate()
        let size = try VICERenderer.renderedSize(for: output, width: image.width, height: image.height,
                                                 deviceScale: deviceScale)
        guard let device, let texture = MetalTextures.make(device: device, size: size) else {
            throw CRTRendererError.backendUnavailable
        }
        return texture
    }

    /// A session that keeps an image size's buffers across renders.
    func makeSession(for image: C64IndexedImage) throws -> VICEMetalSession {
        VICEMetalSession(renderer: self, resources: try makeResources(for: image), indices: image.indices)
    }

    /// A session for pictures of one size, holding index 0 until it is given indices.
    func makeSession(width: Int, height: Int) throws -> VICEMetalSession {
        VICEMetalSession(renderer: self, resources: try makeResources(width: width, height: height),
                         indices: [UInt8](repeating: 0, count: width * height))
    }

    func renderTexture(_ image: C64IndexedImage,
                       settings: VICESettings = .default,
                       output: CRTDisplayOutput = .presentation3x,
                       deviceScale: Int = 1) throws -> MetalRenderedTexture {
        try renderTexture(image, settings: settings, output: output, deviceScale: deviceScale,
                          into: makeTexture(for: image, output: output, deviceScale: deviceScale))
    }

    func renderTexture(_ image: C64IndexedImage,
                       settings: VICESettings = .default,
                       output: CRTDisplayOutput = .presentation3x,
                       deviceScale: Int = 1,
                       into texture: MTLTexture) throws -> MetalRenderedTexture {
        let resources = try makeResources(for: image)
        guard let commandBuffer = commandQueue?.makeCommandBuffer() else {
            throw CRTRendererError.backendUnavailable
        }
        let size = try encode(resources: resources, input: .indices(image.indices), settings: settings,
                              output: output, deviceScale: deviceScale, commandBuffer: commandBuffer,
                              destinationTexture: texture).size
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        guard commandBuffer.error == nil else { throw CRTRendererError.renderFailed }
        return MetalRenderedTexture(width: size.width, height: size.height, texture: texture)
    }

    /// Encodes a render into a caller-owned command buffer and texture and returns the output size.
    @discardableResult
    func encodeRender(_ image: C64IndexedImage,
                      settings: VICESettings = .default,
                      output: CRTDisplayOutput = .presentation3x,
                      deviceScale: Int = 1,
                      into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws -> CRTImageSize {
        try encode(resources: makeResources(for: image), input: .indices(image.indices), settings: settings,
                   output: output, deviceScale: deviceScale, commandBuffer: commandBuffer,
                   destinationTexture: texture).size
    }

    private func makeResources(for image: C64IndexedImage) throws -> VICEMetalResources {
        try image.validate()
        return try makeResources(width: image.width, height: image.height)
    }

    private func makeResources(width: Int, height: Int) throws -> VICEMetalResources {
        guard width > 0, height > 0 else { throw CRTRendererError.invalidDimensions(width: width, height: height) }
        guard let device, let resources = VICEMetalResources(device: device, width: width, height: height) else {
            throw CRTRendererError.backendUnavailable
        }
        return resources
    }

    fileprivate func encode(resources: VICEMetalResources,
                            input: VICEMetalInput,
                            settings: VICESettings,
                            output: CRTDisplayOutput,
                            deviceScale: Int,
                            commandBuffer: MTLCommandBuffer,
                            destinationTexture: MTLTexture?) throws -> VICEMetalRenderPlan {
        let pixelAspect = input.pixelAspect
        let presentation = try VICERenderer.presentation(for: output, pixelAspect: pixelAspect,
                                                         deviceScale: deviceScale)
        let window = try VICERenderer.renderedSize(for: output, width: resources.width, height: resources.height,
                                                   pixelAspect: pixelAspect)
        let size = CRTImageSize(width: window.width * deviceScale, height: window.height * deviceScale)
        guard let pipelines else { throw CRTRendererError.backendUnavailable }
        if let destinationTexture {
            guard destinationTexture.pixelFormat == .rgba8Unorm,
                  destinationTexture.width == size.width,
                  destinationTexture.height == size.height else {
                throw CRTRendererError.invalidDestination(expected: size)
            }
        }

        let presents = presentation.presents
        let presentationResources = presents
            ? resources.presentationResources(width: window.width, height: window.height, deviceScale: deviceScale,
                                              aspectMode: presentation.aspectMode, pixelAspect: pixelAspect)
            : nil
        let pool: MetalUploadPool<MetalIndexSlot>
        let bytes: [UInt8]
        let channels: MTLComputePipelineState
        switch input {
        case .indices(let indices):
            pool = resources.indexPool
            bytes = indices
            channels = pipelines.channels
        case .pixels(let rgba, _):
            // Absent from a caller's compiled library that predates it.
            guard let fullColor = pipelines.channelsFullColor else { throw CRTRendererError.backendUnavailable }
            pool = resources.pixelPool
            bytes = rgba
            channels = fullColor
        }
        guard !presents || presentationResources != nil,
              let slot = pool.acquire() else {
            throw CRTRendererError.backendUnavailable
        }
        guard let encoder = commandBuffer.makeComputeCommandEncoder() else {
            pool.release(slot)
            throw CRTRendererError.backendUnavailable
        }
        slot.write(bytes)
        pool.release(slot, after: commandBuffer)

        var crt = resources.crtState(for: settings)
        let frameWidth = 2 * resources.width
        let frameHeight = 2 * resources.height

        encoder.setComputePipelineState(channels)
        encoder.setBuffer(slot.buffer, offset: 0, index: 0)
        encoder.setBuffer(resources.channelBuffer, offset: 0, index: 1)
        encoder.setBytes(&crt.parameters, length: MemoryLayout<VICECRTParameters>.stride, index: 2)
        crt.tables.withUnsafeBytes { encoder.setBytes($0.baseAddress!, length: $0.count, index: 3) }
        if case .pixels = input {
            encoder.setBytes(&crt.fullColor, length: MemoryLayout<VICEFullColorParameters>.stride, index: 4)
        }
        encoder.dispatch(channels, width: frameWidth, height: resources.height + 1)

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
                throw CRTRendererError.backendUnavailable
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
    let size: CRTImageSize
}

/// The kernels, built once per renderer.
private final class VICEMetalPipelines {
    let channels: MTLComputePipelineState
    /// Nil in a caller's compiled library that predates full-color pictures; indexed renders still work.
    let channelsFullColor: MTLComputePipelineState?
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
        channelsFullColor = Self.pipeline("vice_crt_channels_full_color", library, device)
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
        guard let url = bundle.url(forResource: "VICEShaders", withExtension: "metal"),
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

/// `VICEFullColorParameters` in the shader: thirteen 4-byte fields, laid out alike in both.
private struct VICEFullColorParameters {
    var yR: Float
    var yG: Float
    var yB: Float
    var pR: Float
    var pG: Float
    var pB: Float
    var qR: Float
    var qG: Float
    var qB: Float
    var chromaScale: Float
    var tint: Float
    var sideWeight: Int32
    var centerWeight: Int32

    init(tables: VICETables) {
        let k = VICEFullColor.coefficients
        yR = k.yR
        yG = k.yG
        yB = k.yB
        pR = k.pR
        pG = k.pG
        pB = k.pB
        qR = k.qR
        qG = k.qG
        qB = k.qB
        chromaScale = tables.chromaScale
        tint = Float(tables.tint)
        sideWeight = tables.sideWeight
        centerWeight = tables.centerWeight
    }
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
    let aspectMode: VICEAspectMode
    let pixelAspect: CRTPixelAspect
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

/// One settings change's shader inputs.
private struct VICECRTState {
    var parameters: VICECRTParameters
    var tables: [UInt8]
    var fullColor: VICEFullColorParameters
}

private final class VICEMetalResources {
    let width: Int
    let height: Int
    let firstRasterLine: Int
    /// The indices of each render in flight.
    let indexPool: MetalUploadPool<MetalIndexSlot>
    /// The full-color pixels of each render in flight, four bytes per pixel.
    let pixelPool: MetalUploadPool<MetalIndexSlot>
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
    private var crt: (settings: VICESettings, state: VICECRTState)?

    init?(device: MTLDevice, width: Int, height: Int) {
        self.device = device
        self.width = width
        self.height = height
        firstRasterLine = VICEFrame.firstRasterLine(width: width, height: height)
        let count = width * height
        indexPool = MetalUploadPool { MetalIndexSlot(device: device, count: count) }
        pixelPool = MetalUploadPool { MetalIndexSlot(device: device, count: 4 * count) }
        guard let channelBuffer = device.makeBuffer(length: (height + 1) * 2 * width * 8,
                                                    options: .storageModePrivate),
              let frameBuffer = device.makeBuffer(length: 4 * width * height * 4, options: .storageModeShared) else {
            return nil
        }
        self.channelBuffer = channelBuffer
        self.frameBuffer = frameBuffer
    }

    /// The shader parameters and tables for settings. The tables reach the GPU as bytes copied at encoding, so a
    /// render still in flight keeps the tables it was encoded with.
    func crtState(for settings: VICESettings) -> VICECRTState {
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
        let state = VICECRTState(parameters: parameters, tables: bytes,
                                 fullColor: VICEFullColorParameters(tables: tables))
        crt = (settings, state)
        return state
    }

    /// The presentation of the double-size frame in VICE's window of a size in points, `deviceScale` pixels per
    /// point, with the frame's bicubic taps.
    func presentationResources(width windowWidth: Int, height windowHeight: Int, deviceScale: Int,
                               aspectMode: VICEAspectMode,
                               pixelAspect: CRTPixelAspect) -> VICEPresentationResources? {
        let key = VICEPresentationKey(width: windowWidth, height: windowHeight, deviceScale: deviceScale,
                                      aspectMode: aspectMode, pixelAspect: pixelAspect)
        if let resources = presentations[key] { return resources }

        let frameWidth = 2 * width
        let frameHeight = 2 * height
        let view = VICEView(width: windowWidth, height: windowHeight, scale: deviceScale)
        let outputWidth = view.deviceWidth
        let outputHeight = view.deviceHeight
        guard let geometry = VICEPresentationGeometry(textureWidth: frameWidth, textureHeight: frameHeight,
                                                      view: view, aspectMode: aspectMode,
                                                      pixelAspect: pixelAspect) else {
            return nil
        }
        let columns = geometry.columns
        let rows = geometry.rows
        let columnTaps = VICEPresentation.Taps(coordinates: columns.map(geometry.textureX(column:)),
                                                  texels: frameWidth)
        let rowTaps = VICEPresentation.Taps(coordinates: rows.map(geometry.textureY(row:)), texels: frameHeight)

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
