import Foundation
import Metal

/// Renders pictures on the GPU, C64 art and pictures in their own colors, through either renderer. VICE produces
/// the CPU renderer's bytes exactly.
///
/// Creating one compiles the shaders, so make one for the app, off the main thread if the first frame
/// must not wait for it, and keep it. Construction does not fail; without a device or shaders, renders throw
/// `CRTRendererError.backendUnavailable`.
///
/// ```swift
/// let metal = CRTMetalRenderer(device: device)
/// let session = try metal.makeSession(width: picture.width, height: picture.height)
/// try session.encodeRender(picture, renderer: .vice(settings), output: .presentation2x, deviceScale: 2,
///                          into: drawable.texture, commandBuffer: commandBuffer)
/// ```
public final class CRTMetalRenderer: @unchecked Sendable {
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

    /// A session for pictures of one size. It keeps that size's buffers across renders.
    public func makeSession(width: Int, height: Int) throws -> CRTMetalSession {
        guard width > 0, height > 0 else {
            throw CRTRendererError.invalidDimensions(width: width, height: height)
        }
        guard device != nil else { throw CRTRendererError.backendUnavailable }
        return CRTMetalSession(renderer: self, width: width, height: height)
    }

    /// A private `.rgba8Unorm` texture of the output's size for a picture, for `CRTMetalSession.encodeRender` to
    /// write and shaders to read.
    public func makeTexture(for picture: CRTPicture, renderer: CRTRenderer, output: CRTDisplayOutput,
                            deviceScale: Int = 1) throws -> MTLTexture {
        let size = try renderer.renderedSize(for: output, of: picture, deviceScale: deviceScale)
        guard let device, let texture = MetalTextures.make(device: device, size: size) else {
            throw CRTRendererError.backendUnavailable
        }
        return texture
    }

    /// Renders and waits, returning the bytes `CRTRenderer.render(_:output:deviceScale:)` returns. For repeated
    /// rendering, encode through a session instead.
    public func render(_ picture: CRTPicture, renderer: CRTRenderer, output: CRTDisplayOutput = .presentation2x,
                       deviceScale: Int = 1) throws -> CRTRenderedImage {
        switch renderer {
        case .vice(let settings):
            return try vice.render(picture, settings: settings, output: output, deviceScale: deviceScale)
        case .crtGeomDeluxe(let settings):
            guard device != nil else { throw CRTRendererError.backendUnavailable }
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

/// Renders pictures of one size into textures from a caller's command buffers.
///
/// Encoding copies the picture's indices or pixels into buffers that no command buffer in flight still reads, and
/// the settings' tables into the command stream, so the next frame can be encoded while earlier ones are drawing,
/// with a different picture or different settings. Buffers that only the GPU writes are shared, and Metal orders
/// their use across command buffers on one queue. Use a session from one thread at a time, encode its renders on one
/// command queue, and commit the command buffers you encode into: one that is never committed keeps the buffers it
/// was given.
public final class CRTMetalSession {
    public let width: Int
    public let height: Int

    private let renderer: CRTMetalRenderer
    private var vice: VICEMetalSession?
    private var deluxe: CRTGeomDeluxeMetalSession?

    fileprivate init(renderer: CRTMetalRenderer, width: Int, height: Int) {
        self.renderer = renderer
        self.width = width
        self.height = height
    }

    /// Encodes a render of `picture`, which must have the session's size, into `texture` and returns the output size.
    ///
    /// The texture must be `.rgba8Unorm` with the size `renderer.renderedSize(for:of:deviceScale:)` gives, such as a
    /// drawable of a layer with `framebufferOnly` off; anything else throws `CRTRendererError.invalidDestination`.
    /// The bytes are sRGB-encoded: tag the layer or image sRGB. They are those of
    /// `CRTMetalRenderer.render(_:renderer:output:deviceScale:)`.
    @discardableResult
    public func encodeRender(_ picture: CRTPicture,
                             renderer: CRTRenderer,
                             output: CRTDisplayOutput = .presentation2x,
                             deviceScale: Int = 1,
                             into texture: MTLTexture,
                             commandBuffer: MTLCommandBuffer) throws -> CRTImageSize {
        try picture.validate()
        guard picture.width == width, picture.height == height else {
            throw CRTRendererError.invalidDimensions(width: picture.width, height: picture.height)
        }
        switch (renderer, picture) {
        case (.vice(let settings), .c64(let image)):
            return try viceSession().encodeRender(indices: image.indices, settings: settings, output: output,
                                                  deviceScale: deviceScale, into: texture,
                                                  commandBuffer: commandBuffer)
        case (.vice(let settings), .rgb(let image)):
            return try viceSession().encodeRender(pixels: image.rgba, pixelAspect: image.pixelAspect,
                                                  settings: settings, output: output, deviceScale: deviceScale,
                                                  into: texture, commandBuffer: commandBuffer)
        case (.crtGeomDeluxe(let settings), _):
            let size = try renderer.renderedSize(for: output, of: picture, deviceScale: deviceScale)
            guard texture.pixelFormat == .rgba8Unorm, texture.width == size.width, texture.height == size.height else {
                throw CRTRendererError.invalidDestination(expected: size)
            }
            let rendered = try deluxeSession().encode(picture, settings: settings, size: size, commands: commandBuffer)
            try copy(rendered, size: size, into: texture, commandBuffer: commandBuffer)
            return size
        }
    }

    private func viceSession() throws -> VICEMetalSession {
        let session = try vice ?? renderer.makeVICESession(width: width, height: height)
        vice = session
        return session
    }

    private func deluxeSession() throws -> CRTGeomDeluxeMetalSession {
        let session = try deluxe ?? renderer.makeDeluxeSession(width: width, height: height)
        deluxe = session
        return session
    }

    private func copy(_ rendered: MTLTexture, size: CRTImageSize, into texture: MTLTexture,
                      commandBuffer: MTLCommandBuffer) throws {
        guard let blit = commandBuffer.makeBlitCommandEncoder() else { throw CRTRendererError.renderFailed }
        let origin = MTLOrigin(x: 0, y: 0, z: 0)
        blit.copy(from: rendered, sourceSlice: 0, sourceLevel: 0, sourceOrigin: origin,
                  sourceSize: MTLSize(width: size.width, height: size.height, depth: 1),
                  to: texture, destinationSlice: 0, destinationLevel: 0, destinationOrigin: origin)
        blit.endEncoding()
    }
}
