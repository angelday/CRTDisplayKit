import AppKit
import Observation
import C64DisplayKit

enum ViewMode: String, CaseIterable, Identifiable {
    case exact = "Exact frame"
    case vice = "VICE view"

    var id: String { rawValue }
}

struct RenderKey: Equatable, Sendable {
    let sourceID: Int
    let settings: C64VICESettings
}

struct RenderedFrame {
    let key: RenderKey
    let image: C64RenderedImage
    let cgImage: CGImage
    let duration: Duration
}

/// How large VICE view draws VICE's window.
enum VICEViewSize: String, CaseIterable, Identifiable {
    /// The drawing area VICE's window opens with at double size.
    case double = "2x"
    /// VICE's window enlarged to 3x: the double-size frame scaled up with the bicubic filter.
    case triple = "3x"
    /// All the available space, as when VICE's window is enlarged to fill it.
    case fill = "Fill"

    var id: String { rawValue }

    /// Points per source pixel vertically, or nil to fill the space.
    var scale: Int? {
        switch self {
        case .double: 2
        case .triple: 3
        case .fill: nil
        }
    }
}

/// A rectangle in frame pixels.
struct PixelRect: Equatable, Sendable {
    var x: Int
    var y: Int
    var width: Int
    var height: Int
}

struct PresentationKey: Equatable {
    let render: RenderKey
    let view: C64VICEView
    let aspectMode: C64VICEAspectMode
    let background: UInt8
    let viewport: PixelRect?
}

struct PresentedImage {
    let key: PresentationKey
    let geometry: C64VICEPresentationGeometry
    let image: C64RenderedImage
    let cgImage: CGImage
    let duration: Duration
}

/// Owns the loaded frame, the settings, and the rendered images. Rendering and presentation scaling run
/// off the main thread one step at a time; each step reads the current state, so a newer change
/// supersedes any older one that has not started.
@MainActor
@Observable
final class ViewerModel {
    var settings = C64VICESettings.proofOfConcept() { didSet { reconcile() } }
    /// The VIC-II model, a machine setting that the CRT presets keep.
    var vicIIModel: C64VICEModel {
        get { settings.model }
        set { settings.model = newValue }
    }
    /// VICE's aspect mode, used in VICE view mode.
    var aspectMode = C64VICEAspectMode.trueAspect { didSet { reconcile() } }
    var viceViewSize = VICEViewSize.double
    var viewMode = ViewMode.exact { didSet { reconcile() } }
    /// Device pixels per frame pixel in exact frame mode.
    var zoom = 1
    var isImporterPresented = false

    private(set) var fileURL: URL?
    /// The imported image, which renders as it is.
    private(set) var image: C64IndexedImage?
    /// For a multi-screen image, the part VICE view presents: VICE shows one screen of it at a time, so this is the
    /// size of VICE's normal screen, or less where the image is smaller. It starts at the top left.
    private(set) var viewport: PixelRect?
    private(set) var errorMessage: String?
    /// The rendered double-size frame, shown in exact frame mode and presented in VICE view mode.
    private(set) var frame: RenderedFrame?
    private(set) var presentation: PresentedImage?
    /// The display's color space; images are tagged with it so they reach the display unconverted.
    private(set) var colorSpace: CGColorSpace = ViewerModel.colorSpace(of: NSScreen.main)
    /// VICE shows black around the image in full screen and gray in a window.
    private(set) var isFullScreen = false

    /// Changes with every loaded image, so views can start afresh for it.
    private(set) var sourceID = 0
    @ObservationIgnored private var started = false
    @ObservationIgnored private var stepsRunning = false
    @ObservationIgnored private var reportedFirstRender = false
    @ObservationIgnored private var presentationView: C64VICEView?
    @ObservationIgnored private var resizeTask: Task<Void, Never>?

    /// The gray level around the image in VICE view mode.
    var background: UInt8 {
        isFullScreen ? C64VICEPresentation.fullScreenBackground : C64VICEPresentation.windowBackground
    }

    /// Loads the image named on the command line, once the window exists.
    func start() {
        guard !started else { return }
        started = true
        if let url = LaunchArguments.imageURL() { load(url) }
    }

    func load(_ url: URL) {
        let scoped = url.startAccessingSecurityScopedResource()
        Task {
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            do {
                let image = try await Task.detached(priority: .userInitiated) {
                    try C64ImageImportPreparation.prepare(data: Data(contentsOf: url)).accept().indexedImage
                }.value
                fileURL = url
                sourceID += 1
                self.image = image
                errorMessage = nil
                let fitsScreen = C64VICERenderer.fitsVICEScreen(width: image.width, height: image.height)
                if fitsScreen {
                    viewport = nil
                } else {
                    let screen = C64VICERenderer.normalScreenSize
                    viewport = PixelRect(x: 0, y: 0, width: min(screen.width, image.width),
                                         height: min(screen.height, image.height))
                }
                ProgressLog.write("loaded \(url.path) (\(image.width)x\(image.height), first row on raster line "
                    + "\(C64VICERenderer.firstRasterLine(width: image.width, height: image.height))"
                    + "\(fitsScreen ? "" : ", multi-screen"))")
                reconcile()
            } catch {
                let message = (error as? LocalizedError)?.errorDescription ?? String(describing: error)
                errorMessage = "Cannot load \(url.lastPathComponent): \(message)"
                ProgressLog.write("load error for \(url.path): \(message)")
            }
        }
    }

    /// The size of the texture VICE view presents: the rendered frame, or the viewport's part of it.
    var textureSize: (width: Int, height: Int)? {
        if let viewport { return (2 * viewport.width, 2 * viewport.height) }
        guard let image else { return nil }
        return (2 * image.width, 2 * image.height)
    }

    /// Moves the viewport of an image rendered whole, keeping it inside the image.
    func moveViewport(toX x: Int, y: Int) {
        guard var viewport, let image else { return }
        viewport.x = min(max(x, 0), image.width - viewport.width)
        viewport.y = min(max(y, 0), image.height - viewport.height)
        guard viewport != self.viewport else { return }
        self.viewport = viewport
        reconcile()
    }

    func reportImporterError(_ error: Error) {
        errorMessage = "Cannot open the file: \(error.localizedDescription)"
        ProgressLog.write("open panel error: \(error.localizedDescription)")
    }

    /// Records the VICE view's size. The first size applies at once; later ones are debounced.
    func viewSizeChanged(_ view: C64VICEView) {
        resizeTask?.cancel()
        guard presentationView != nil else {
            presentationView = view
            reconcile()
            return
        }
        resizeTask = Task {
            try? await Task.sleep(for: .milliseconds(150))
            guard !Task.isCancelled else { return }
            presentationView = view
            reconcile()
        }
    }

    func updateFullScreen(_ fullScreen: Bool) {
        guard fullScreen != isFullScreen else { return }
        isFullScreen = fullScreen
        reconcile()
    }

    func updateColorSpace(for screen: NSScreen?) {
        let space = Self.colorSpace(of: screen)
        guard space != colorSpace else { return }
        colorSpace = space
        if let frame {
            self.frame = RenderedFrame(key: frame.key, image: frame.image, cgImage: Self.cgImage(frame.image, space),
                                       duration: frame.duration)
        }
        if let presentation {
            self.presentation = PresentedImage(key: presentation.key, geometry: presentation.geometry,
                                               image: presentation.image,
                                               cgImage: Self.cgImage(presentation.image, space),
                                               duration: presentation.duration)
        }
    }

    // MARK: Rendering steps

    private enum Step {
        case render(RenderKey, C64IndexedImage)
        case present(PresentationKey, C64RenderedImage)
    }

    private func nextStep() -> Step? {
        guard let image else { return nil }
        let key = RenderKey(sourceID: sourceID, settings: settings)
        guard let frame, frame.key == key else { return .render(key, image) }
        guard viewMode == .vice, let view = presentationView, view.width > 0, view.height > 0 else { return nil }
        let presentationKey = PresentationKey(render: key, view: view, aspectMode: aspectMode,
                                              background: background, viewport: viewport)
        return presentation?.key == presentationKey ? nil : .present(presentationKey, frame.image)
    }

    private func reconcile() {
        guard !stepsRunning else { return }
        stepsRunning = true
        Task { await runSteps() }
    }

    private func runSteps() async {
        defer { stepsRunning = false }
        while let step = nextStep() {
            switch step {
            case let .render(key, source):
                let (image, duration) = await Task.detached(priority: .userInitiated) {
                    var image: C64RenderedImage?
                    let duration = ContinuousClock().measure {
                        // Imported images always have valid indices.
                        image = try! C64VICERenderer().renderFrame(source, settings: key.settings)
                    }
                    return (image!, duration)
                }.value
                self.frame = RenderedFrame(key: key, image: image, cgImage: Self.cgImage(image, colorSpace),
                                           duration: duration)
                if !reportedFirstRender {
                    reportedFirstRender = true
                    ProgressLog.write("first render done: \(image.width)x\(image.height) in \(Self.milliseconds(duration))")
                }
            case let .present(key, frame):
                let (image, texture, duration) = await Task.detached(priority: .userInitiated) {
                    var image: C64RenderedImage?
                    var texture = frame
                    let duration = ContinuousClock().measure {
                        if let viewport = key.viewport { texture = Self.crop(frame, viewport) }
                        image = C64VICEPresentation.present(texture, in: key.view, aspectMode: key.aspectMode,
                                                            background: key.background)
                    }
                    return (image!, (width: texture.width, height: texture.height), duration)
                }.value
                let geometry = C64VICEPresentationGeometry(textureWidth: texture.width, textureHeight: texture.height,
                                                           view: key.view, aspectMode: key.aspectMode)!
                presentation = PresentedImage(key: key, geometry: geometry, image: image,
                                              cgImage: Self.cgImage(image, colorSpace), duration: duration)
            }
        }
    }

    // MARK: Images

    /// The rendered output of a rectangle of frame pixels, two output pixels per frame pixel each way.
    nonisolated private static func crop(_ image: C64RenderedImage, _ rect: PixelRect) -> C64RenderedImage {
        let width = 2 * rect.width
        let height = 2 * rect.height
        var rgba = [UInt8]()
        rgba.reserveCapacity(width * height * 4)
        for y in (2 * rect.y)..<(2 * rect.y + height) {
            let start = (y * image.width + 2 * rect.x) * 4
            rgba += image.rgba[start..<(start + width * 4)]
        }
        return C64RenderedImage(width: width, height: height, rgba: rgba)
    }

    private static func colorSpace(of screen: NSScreen?) -> CGColorSpace {
        if let space = screen?.colorSpace?.cgColorSpace, space.model == .rgb { return space }
        return CGColorSpaceCreateDeviceRGB()
    }

    private static func cgImage(_ image: C64RenderedImage, _ space: CGColorSpace) -> CGImage {
        let provider = CGDataProvider(data: Data(image.rgba) as CFData)!
        return CGImage(width: image.width, height: image.height, bitsPerComponent: 8, bitsPerPixel: 32,
                       bytesPerRow: image.width * 4, space: space,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue),
                       provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
    }

    static func milliseconds(_ duration: Duration) -> String {
        let ms = Double(duration.components.seconds) * 1000 + Double(duration.components.attoseconds) / 1e15
        return String(format: "%.1f ms", ms)
    }
}
