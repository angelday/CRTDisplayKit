import Foundation
import Metal

/// Renders indexed images on the GPU with either renderer, producing the CPU renderers' bytes: VICE exactly, and
/// Colodore within the tolerances in Testing.
///
/// Creating one compiles both renderers' shaders, so make one for the app, off the main thread if the first frame
/// must not wait for it, and keep it. Construction does not fail; without a device or shaders, renders throw
/// `C64DisplayRendererError.backendUnavailable`.
///
/// ```swift
/// let metal = C64MetalRenderer(device: device)
/// let session = try metal.makeSession(width: image.width, height: image.height)
/// try session.encodeRender(image, renderer: .vice(settings), output: .presentation2x, deviceScale: 2,
///                          into: drawable.texture, commandBuffer: commandBuffer)
/// ```
public final class C64MetalRenderer: @unchecked Sendable {
    // Immutable after initialization; Metal devices, queues, and pipeline states are thread-safe.
    public let device: MTLDevice?
    private let colodore: ColodoreMetalRenderer
    private let vice: VICEMetalRenderer

    /// Uses the package's shaders, or a compiled `default.metallib` in `libraryBundle` holding both renderers'
    /// kernels. Compile such a library with fast math off, as the package compiles its sources, to keep VICE's
    /// output exact.
    public init(device: MTLDevice? = MTLCreateSystemDefaultDevice(), libraryBundle: Bundle? = nil) {
        self.device = device
        let bundle = libraryBundle ?? .module
        colodore = ColodoreMetalRenderer(device: device, libraryBundle: bundle)
        vice = VICEMetalRenderer(device: device, libraryBundle: bundle)
    }

    /// A session for images of one size. It keeps that size's buffers across renders.
    public func makeSession(width: Int, height: Int) throws -> C64MetalSession {
        guard width > 0, height > 0 else {
            throw C64DisplayRendererError.invalidDimensions(width: width, height: height)
        }
        guard device != nil else { throw C64DisplayRendererError.backendUnavailable }
        return C64MetalSession(renderer: self, width: width, height: height)
    }

    /// A private `.rgba8Unorm` texture of the output's size, for `C64MetalSession.encodeRender` to write and shaders
    /// to read.
    public func makeTexture(renderer: C64Renderer, output: C64DisplayOutput, width: Int, height: Int,
                            deviceScale: Int = 1) throws -> MTLTexture {
        let size = try renderer.renderedSize(for: output, width: width, height: height, deviceScale: deviceScale)
        guard let device, let texture = MetalTextures.make(device: device, size: size) else {
            throw C64DisplayRendererError.backendUnavailable
        }
        return texture
    }

    /// Renders and waits, returning the bytes. For repeated rendering, encode through a session instead.
    public func render(_ image: C64IndexedImage, renderer: C64Renderer, output: C64DisplayOutput = .presentation3x,
                       deviceScale: Int = 1) throws -> C64RenderedImage {
        switch renderer {
        case .vice(let settings):
            return try vice.render(image, settings: settings, output: output, deviceScale: deviceScale)
        case .colodore(let settings):
            guard deviceScale > 0 else { throw C64DisplayRendererError.invalidScale(deviceScale) }
            return try colodore.render(image, settings: settings, output: output)
        }
    }

    fileprivate func makeVICESession(for image: C64IndexedImage) throws -> VICEMetalSession {
        try vice.makeSession(for: image)
    }

    fileprivate func makeColodoreSession(for image: C64IndexedImage) throws -> ColodoreMetalSession {
        try colodore.makeSession(for: image)
    }
}

/// Renders images of one size into textures, with either renderer, from a caller's command buffers.
///
/// Encoding copies the image's indices, and Colodore's settings, into buffers that no command buffer in flight
/// still reads, so the next frame can be encoded while earlier ones are drawing, with a different image or
/// different settings. Buffers that only the GPU writes are shared, and Metal orders their use across command
/// buffers on one queue. Use a session from one thread at a time, encode its renders on one command queue, and
/// commit the command buffers you encode into: one that is never committed keeps the buffers it was given.
///
/// Each renderer's buffers are made the first time it draws, so switching renderers keeps both.
public final class C64MetalSession {
    public let width: Int
    public let height: Int

    private let renderer: C64MetalRenderer
    private var vice: VICEMetalSession?
    private var colodore: ColodoreMetalSession?

    fileprivate init(renderer: C64MetalRenderer, width: Int, height: Int) {
        self.renderer = renderer
        self.width = width
        self.height = height
    }

    /// Encodes a render of `image`, which must have the session's size, into `texture` and returns the output size.
    ///
    /// The texture must be `.rgba8Unorm` with the size `renderer.renderedSize(for:width:height:deviceScale:)`
    /// gives, such as a drawable of a layer with `framebufferOnly` off; anything else throws
    /// `C64DisplayRendererError.invalidDestination`. The bytes are sRGB-encoded: tag the layer or image sRGB.
    @discardableResult
    public func encodeRender(_ image: C64IndexedImage,
                             renderer: C64Renderer,
                             output: C64DisplayOutput = .presentation3x,
                             deviceScale: Int = 1,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> C64DisplayImageSize {
        try image.validate()
        guard image.width == width, image.height == height else {
            throw C64DisplayRendererError.invalidDimensions(width: image.width, height: image.height)
        }
        switch renderer {
        case .vice(let settings):
            let session = try vice ?? self.renderer.makeVICESession(for: image)
            vice = session
            return try session.encodeRender(indices: image.indices, settings: settings, output: output,
                                            deviceScale: deviceScale, into: texture, commandBuffer: commandBuffer)
        case .colodore(let settings):
            guard deviceScale > 0 else { throw C64DisplayRendererError.invalidScale(deviceScale) }
            let session = try colodore ?? self.renderer.makeColodoreSession(for: image)
            colodore = session
            return try session.encodeRender(indices: image.indices, settings: settings, output: output,
                                            into: texture, commandBuffer: commandBuffer)
        }
    }
}
