import AppKit
import CRTDisplayKit
import MetalKit
import SwiftUI

/// What the view shows: an image, the renderer that draws it, and the output.
struct C64DisplayContent: Equatable {
    var image: C64IndexedImage
    var renderer: CRTRenderer
    var output: CRTDisplayOutput
}

/// Rendered C64 output for SwiftUI. Frame it at `renderer.renderedSize(for: output, of: image)` in points; it
/// renders into the display's device pixels.
struct C64DisplayView: NSViewRepresentable {
    var content: C64DisplayContent

    func makeNSView(context: Context) -> C64MetalView {
        C64MetalView()
    }

    func updateNSView(_ view: C64MetalView, context: Context) {
        view.content = content
    }
}

/// A Metal view that renders through one `CRTMetalSession` whenever its content or its display changes.
final class C64MetalView: MTKView {
    /// One renderer for the whole app: creating it compiles the shaders.
    static let renderer = CRTMetalRenderer()

    var content: C64DisplayContent? {
        didSet {
            if content != oldValue { invalidate() }
        }
    }

    private let queue: MTLCommandQueue?
    private var session: CRTMetalSession?
    private var deviceScale = 1

    init() {
        queue = Self.renderer.device?.makeCommandQueue()
        super.init(frame: .zero, device: Self.renderer.device)
        colorPixelFormat = .rgba8Unorm                      // The format the renderers write.
        framebufferOnly = false                             // They copy their output into the drawable.
        colorspace = CGColorSpace(name: CGColorSpace.sRGB)  // Their bytes are sRGB-encoded.
        autoResizeDrawable = false                          // The drawable is the render's size, set below.
        enableSetNeedsDisplay = true                        // Draw when something changes, not every frame.
        isPaused = true
    }

    required init(coder: NSCoder) {
        fatalError("init(coder:) is not used")
    }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        invalidate()
    }

    override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        invalidate()  // Moved to a display with another scale.
    }

    private func invalidate() {
        deviceScale = max(1, Int((window?.backingScaleFactor ?? 1).rounded()))
        guard let content,
              let size = try? content.renderer.renderedSize(for: content.output, of: .c64(content.image),
                                                            deviceScale: deviceScale) else { return }
        drawableSize = CGSize(width: size.width, height: size.height)
        needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let content, let queue, let drawable = currentDrawable,
              let commandBuffer = queue.makeCommandBuffer() else { return }
        do {
            if session?.width != content.image.width || session?.height != content.image.height {
                session = try Self.renderer.makeSession(width: content.image.width, height: content.image.height)
            }
            try session?.encodeRender(.c64(content.image), renderer: content.renderer, output: content.output,
                                      deviceScale: deviceScale, into: drawable.texture, commandBuffer: commandBuffer)
            commandBuffer.present(drawable)
        } catch {
            NSLog("C64 render failed: %@", String(describing: error))
        }
        commandBuffer.commit()
    }
}
