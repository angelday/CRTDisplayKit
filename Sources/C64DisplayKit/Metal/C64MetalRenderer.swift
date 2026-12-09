import Foundation
import Metal

/// Renders indexed images and full-color pictures on the GPU, through either renderer. VICE produces the CPU
/// renderer's bytes exactly.
///
/// Creating one compiles the shaders, so make one for the app, off the main thread if the first frame
/// must not wait for it, and keep it. Construction does not fail; without a device or shaders, renders throw
/// `C64RendererError.backendUnavailable`.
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
    private let vice: VICEMetalRenderer
    private let deluxe: CRTGeomDeluxeMetalRenderer

    /// Uses the package's shaders, or a compiled `default.metallib` in `libraryBundle` holding the VICE kernels.
    /// Compile such a library with fast math off, as the package compiles its sources, to keep the output exact.
    public init(device: MTLDevice? = MTLCreateSystemDefaultDevice(), libraryBundle: Bundle? = nil) {
        self.device = device
        let bundle = libraryBundle ?? .module
        vice = VICEMetalRenderer(device: device, libraryBundle: bundle)
        deluxe = CRTGeomDeluxeMetalRenderer(device: device)
    }

    /// A session for images of one size. It keeps that size's buffers across renders.
    public func makeSession(width: Int, height: Int) throws -> C64MetalSession {
        guard width > 0, height > 0 else {
            throw C64RendererError.invalidDimensions(width: width, height: height)
        }
        guard device != nil else { throw C64RendererError.backendUnavailable }
        return C64MetalSession(renderer: self, width: width, height: height)
    }

    /// A private `.rgba8Unorm` texture of the output's size, for `C64MetalSession.encodeRender` to write and shaders
    /// to read.
    public func makeTexture(renderer: C64Renderer, output: C64DisplayOutput, width: Int, height: Int,
                            deviceScale: Int = 1) throws -> MTLTexture {
        let size = try renderer.renderedSize(for: output, width: width, height: height, deviceScale: deviceScale)
        guard let device, let texture = MetalTextures.make(device: device, size: size) else {
            throw C64RendererError.backendUnavailable
        }
        return texture
    }

    /// Renders and waits, returning the bytes. For repeated rendering, encode through a session instead.
    public func render(_ image: C64IndexedImage, renderer: C64Renderer, output: C64DisplayOutput = .presentation3x,
                       deviceScale: Int = 1) throws -> C64RenderedImage {
        switch renderer {
        case .vice(let settings):
            return try vice.render(image, settings: settings, output: output, deviceScale: deviceScale)
        case .crtGeomDeluxe(let settings):
            return try deluxe.render(image, settings: settings, output: output, deviceScale: deviceScale)
        }
    }

    /// Renders a full-color picture and waits, returning the bytes, as `C64Renderer.render(_:output:deviceScale:)`
    /// does. `.squarePixels(scale:)` keeps the picture's proportions; the presentation outputs apply the C64's PAL
    /// aspect.
    public func render(_ picture: C64FullColorImage, renderer: C64Renderer, output: C64DisplayOutput,
                       deviceScale: Int = 1) throws -> C64RenderedImage {
        switch renderer {
        case .vice(let settings):
            return try vice.render(picture, settings: settings, output: output, deviceScale: deviceScale)
        case .crtGeomDeluxe(let settings):
            guard device != nil else { throw C64RendererError.backendUnavailable }
            return try deluxe.render(picture, settings: settings, output: output, deviceScale: deviceScale)
        }
    }

    fileprivate func makeVICESession(width: Int, height: Int) throws -> VICEMetalSession {
        try vice.makeSession(width: width, height: height)
    }

    fileprivate func makeDeluxeSession(width: Int, height: Int) throws -> CRTGeomDeluxeMetalSession {
        try deluxe.makeSession(width: width, height: height)
    }
}

/// Renders images of one size into textures from a caller's command buffers.
///
/// Encoding copies the image's indices or pixels into buffers that no command buffer in flight still reads, and the
/// settings' tables into the command stream, so the next frame can be encoded while earlier ones are drawing, with
/// a different image or different settings. Buffers that only the GPU writes are shared, and Metal orders their use across command
/// buffers on one queue. Use a session from one thread at a time, encode its renders on one command queue, and
/// commit the command buffers you encode into: one that is never committed keeps the buffers it was given.
public final class C64MetalSession {
    public let width: Int
    public let height: Int

    private let renderer: C64MetalRenderer
    private var vice: VICEMetalSession?
    private var deluxe: CRTGeomDeluxeMetalSession?

    fileprivate init(renderer: C64MetalRenderer, width: Int, height: Int) {
        self.renderer = renderer
        self.width = width
        self.height = height
    }

    /// Encodes a render of `image`, which must have the session's size, into `texture` and returns the output size.
    ///
    /// The texture must be `.rgba8Unorm` with the size `renderer.renderedSize(for:width:height:deviceScale:)`
    /// gives, such as a drawable of a layer with `framebufferOnly` off; anything else throws
    /// `C64RendererError.invalidDestination`. The bytes are sRGB-encoded: tag the layer or image sRGB.
    @discardableResult
    public func encodeRender(_ image: C64IndexedImage,
                             renderer: C64Renderer,
                             output: C64DisplayOutput = .presentation3x,
                             deviceScale: Int = 1,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> C64ImageSize {
        try image.validate()
        guard image.width == width, image.height == height else {
            throw C64RendererError.invalidDimensions(width: image.width, height: image.height)
        }
        switch renderer {
        case .vice(let settings):
            return try viceSession().encodeRender(indices: image.indices, settings: settings, output: output,
                                                  deviceScale: deviceScale, into: texture,
                                                  commandBuffer: commandBuffer)
        case .crtGeomDeluxe(let settings):
            let size = try deluxeDestinationSize(settings: settings, output: output, deviceScale: deviceScale,
                                                 texture: texture)
            let rendered = try deluxeSession().encode(indices: image.indices, settings: settings, size: size,
                                                      commands: commandBuffer)
            try copy(rendered, size: size, into: texture, commandBuffer: commandBuffer)
            return size
        }
    }

    /// Encodes a render of the full-color `picture`, which must have the session's size, into `texture` and returns
    /// the output size. The texture follows the rules of the indexed `encodeRender`; the pixels are those of
    /// `C64MetalRenderer.render(_:renderer:output:deviceScale:)` for the picture.
    @discardableResult
    public func encodeRender(_ picture: C64FullColorImage,
                             renderer: C64Renderer,
                             output: C64DisplayOutput,
                             deviceScale: Int = 1,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> C64ImageSize {
        guard picture.width == width, picture.height == height else {
            throw C64RendererError.invalidDimensions(width: picture.width, height: picture.height)
        }
        switch renderer {
        case .vice(let settings):
            return try viceSession().encodeRender(pixels: picture.rgba, settings: settings, output: output,
                                                  deviceScale: deviceScale, into: texture,
                                                  commandBuffer: commandBuffer)
        case .crtGeomDeluxe(let settings):
            let size = try deluxeDestinationSize(settings: settings, output: output, deviceScale: deviceScale,
                                                 texture: texture)
            let rendered = try deluxeSession().encode(pixels: picture.rgba, settings: settings, size: size,
                                                      commands: commandBuffer)
            try copy(rendered, size: size, into: texture, commandBuffer: commandBuffer)
            return size
        }
    }

    private func viceSession() throws -> VICEMetalSession {
        let session = try vice ?? renderer.makeVICESession(width: width, height: height)
        vice = session
        return session
    }

    private func deluxeDestinationSize(settings: C64CRTGeomDeluxeSettings, output: C64DisplayOutput,
                                       deviceScale: Int, texture: MTLTexture) throws -> C64ImageSize {
        let size = try C64Renderer.crtGeomDeluxe(settings).renderedSize(for: output, width: width, height: height,
                                                                        deviceScale: deviceScale)
        guard texture.pixelFormat == .rgba8Unorm, texture.width == size.width, texture.height == size.height else {
            throw C64RendererError.invalidDestination(expected: size)
        }
        return size
    }

    private func deluxeSession() throws -> CRTGeomDeluxeMetalSession {
        let session = try deluxe ?? renderer.makeDeluxeSession(width: width, height: height)
        deluxe = session
        return session
    }

    private func copy(_ rendered: MTLTexture, size: C64ImageSize, into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws {
        guard let blit = commandBuffer.makeBlitCommandEncoder() else { throw C64RendererError.renderFailed }
        let origin = MTLOrigin(x: 0, y: 0, z: 0)
        blit.copy(from: rendered, sourceSlice: 0, sourceLevel: 0, sourceOrigin: origin,
                  sourceSize: MTLSize(width: size.width, height: size.height, depth: 1),
                  to: texture, destinationSlice: 0, destinationLevel: 0, destinationOrigin: origin)
        blit.endEncoding()
    }
}
