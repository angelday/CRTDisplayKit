import AppKit
import SwiftUI
import UniformTypeIdentifiers
import C64DisplayKit

struct ContentView: View {
    @Bindable var model: ViewerModel

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: 0) {
                Group {
                    if model.image == nil {
                        EmptyStateView(message: model.errorMessage)
                    } else {
                        switch model.viewMode {
                        case .exact: ExactFrameView(frame: model.frame, zoom: model.zoom)
                        case .vice: VICEPresentationView(model: model)
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                Divider()
                StatusBar(model: model)
            }
            Divider()
            SettingsPanel(model: model)
        }
        .navigationTitle(model.fileURL?.lastPathComponent ?? "VICE CRT PoC")
        .toolbar {
            ToolbarItem(placement: .navigation) {
                Button {
                    model.isImporterPresented = true
                } label: {
                    Label("Open PNG...", systemImage: "folder")
                }
                .labelStyle(.titleAndIcon)
                .help("Open a PNG image (Cmd-O)")
            }
            ToolbarItem(placement: .navigation) {
                Menu {
                    ForEach(Sample.all) { sample in
                        Button("\(sample.title), \(sample.author)  \(sample.size)") {
                            if let url = sample.url { model.load(url) }
                        }
                        .disabled(sample.url == nil)
                    }
                } label: {
                    Label("Samples", systemImage: "photo.on.rectangle")
                }
                .labelStyle(.titleAndIcon)
                .help("Open a bundled sample image")
            }
            ToolbarItem {
                Picker("Mode", selection: $model.viewMode) {
                    ForEach(ViewMode.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
            }
            ToolbarItem {
                Picker("Size", selection: $model.viceViewSize) {
                    ForEach(VICEViewSize.allCases) { Text($0.rawValue).tag($0) }
                }
                .disabled(model.viewMode != .vice)
                .help("VICE's window at double size, as it opens, enlarged to 3x, or filling the space")
            }
            ToolbarItem {
                Picker("Zoom", selection: $model.zoom) {
                    ForEach(1...3, id: \.self) { Text("\($0) device px").tag($0) }
                }
                .disabled(model.viewMode != .exact)
                .help("Device pixels per frame pixel, nearest neighbor")
            }
        }
        .fileImporter(isPresented: $model.isImporterPresented, allowedContentTypes: [.png]) { result in
            switch result {
            case let .success(url): model.load(url)
            case let .failure(error): model.reportImporterError(error)
            }
        }
        .background(WindowObserver(model: model))
    }
}

private struct EmptyStateView: View {
    let message: String?

    var body: some View {
        VStack(spacing: 8) {
            Text(message ?? "Open a PNG to render it with VICE's PAL CRT model.")
                .foregroundStyle(message == nil ? Color.secondary : Color.red)
            Text("Open PNG... (Cmd-O)").font(.caption).foregroundStyle(.secondary)
        }
        .padding()
    }
}

/// The renderer's output at device-pixel zoom with nearest-neighbor sampling.
private struct ExactFrameView: View {
    let frame: RenderedFrame?
    let zoom: Int
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        GeometryReader { geometry in
            ScrollView([.horizontal, .vertical]) {
                if let frame {
                    let imageSize = CGSize(width: CGFloat(frame.image.width * zoom) / displayScale,
                                           height: CGFloat(frame.image.height * zoom) / displayScale)
                    let content = CGSize(width: max(imageSize.width, geometry.size.width),
                                         height: max(imageSize.height, geometry.size.height))
                    ZStack(alignment: .topLeading) {
                        Color.clear.frame(width: content.width, height: content.height)
                        Image(decorative: frame.cgImage, scale: displayScale / CGFloat(zoom))
                            .interpolation(.none)
                            .offset(x: pixelAligned((content.width - imageSize.width) / 2),
                                    y: pixelAligned((content.height - imageSize.height) / 2))
                    }
                }
            }
        }
        .background(Color.black)
    }

    private func pixelAligned(_ points: CGFloat) -> CGFloat {
        (points * displayScale).rounded(.down) / displayScale
    }
}

/// The rendered frame as VICE's window shows it: VICE's presentation in a window of whole points, by default the
/// size VICE's window opens with at double size, centered in the available space. For an image rendered whole, it
/// presents the viewport, which scrolling moves.
private struct VICEPresentationView: View {
    let model: ViewerModel
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        GeometryReader { geometry in
            let available = (width: Int(geometry.size.width.rounded(.down)), height: Int(geometry.size.height.rounded(.down)))
            let window = windowSize(available: available)
            let view = C64VICEView(width: window.width, height: window.height, scale: max(1, Int(displayScale.rounded())))
            let canvas = CGSize(width: CGFloat(view.width), height: CGFloat(view.height))
            ZStack(alignment: .topLeading) {
                Color(nsColor: .underPageBackgroundColor)
                ZStack(alignment: .topLeading) {
                    Color(cgColor: backgroundColor)
                    if let presentation = model.presentation {
                        // Until a resize applies, the previous presentation stays centered at its own size.
                        Image(decorative: presentation.cgImage, scale: CGFloat(presentation.key.view.scale))
                            .interpolation(.none)
                            .frame(width: canvas.width, height: canvas.height)
                            .clipped()
                    }
                    if let viewport = model.viewport, let frame = model.image,
                       let layout = C64VICEPresentationGeometry(textureWidth: 2 * viewport.width,
                                                                textureHeight: 2 * viewport.height, view: view,
                                                                aspectMode: model.aspectMode) {
                        // Points per frame pixel in the presented image.
                        let scale = CGSize(width: CGFloat(layout.x1 - layout.x0) / displayScale / CGFloat(viewport.width),
                                           height: CGFloat(layout.y1 - layout.y0) / displayScale / CGFloat(viewport.height))
                        ViewportScroller(model: model, viewSize: canvas, scale: scale,
                                         hiddenWidth: frame.width - viewport.width,
                                         hiddenHeight: frame.height - viewport.height)
                            .id(model.sourceID)
                    }
                }
                .frame(width: canvas.width, height: canvas.height)
                .clipped()
                .offset(x: CGFloat((available.width - view.width) / 2), y: CGFloat((available.height - view.height) / 2))
            }
            .onChange(of: view, initial: true) { _, view in model.viewSizeChanged(view) }
        }
    }

    /// VICE's window size in whole points: its size at 2x or 3x, within the available space, or all the available
    /// space.
    private func windowSize(available: (width: Int, height: Int)) -> (width: Int, height: Int) {
        guard let scale = model.viceViewSize.scale, let texture = model.textureSize else { return available }
        let window = C64VICEPresentation.windowSize(textureWidth: texture.width, textureHeight: texture.height,
                                                    scale: scale, aspectMode: model.aspectMode)
        return (min(window.width, available.width), min(window.height, available.height))
    }

    /// The background in the display's color space, so it reaches the display unconverted.
    private var backgroundColor: CGColor {
        let level = CGFloat(model.background) / 255
        return CGColor(colorSpace: model.colorSpace, components: [level, level, level, 1])
            ?? CGColor(gray: level, alpha: 1)
    }
}

/// An invisible scroll view over the presented image whose content offset is the viewport's position, so the
/// trackpad, mouse wheel, and scroll bars move the viewport over an image rendered whole.
private struct ViewportScroller: View {
    let model: ViewerModel
    let viewSize: CGSize
    let scale: CGSize
    /// Frame pixels outside the viewport along each axis.
    let hiddenWidth: Int
    let hiddenHeight: Int

    var body: some View {
        ScrollView([.horizontal, .vertical]) {
            Color.clear.frame(width: viewSize.width + CGFloat(hiddenWidth) * scale.width,
                              height: viewSize.height + CGFloat(hiddenHeight) * scale.height)
        }
        .onScrollGeometryChange(for: CGPoint.self, of: { $0.contentOffset }) { _, offset in
            model.moveViewport(toX: Int((offset.x / scale.width).rounded()),
                               y: Int((offset.y / scale.height).rounded()))
        }
    }
}

private struct StatusBar: View {
    let model: ViewerModel

    var body: some View {
        HStack(spacing: 16) {
            if let url = model.fileURL, let image = model.image {
                Text(url.lastPathComponent).fontWeight(.medium)
                let fitsScreen = C64VICERenderer.fitsVICEScreen(width: image.width, height: image.height)
                Text("Image \(image.width)x\(image.height)\(fitsScreen ? "" : ", multi-screen"), row 0 on raster line "
                    + "\(C64VICERenderer.firstRasterLine(width: image.width, height: image.height))")
                if let frame = model.frame {
                    Text("Rendered \(frame.image.width)x\(frame.image.height)")
                    Text("Render \(ViewerModel.milliseconds(frame.duration))")
                }
                if model.viewMode == .vice, let viewport = model.viewport {
                    Text("Viewport \(viewport.width)x\(viewport.height) at \(viewport.x),\(viewport.y), scroll to move")
                }
                if model.viewMode == .vice, let presentation = model.presentation {
                    let view = presentation.key.view
                    let geometry = presentation.geometry
                    Text("View \(view.width)x\(view.height) pt, image \(geometry.columns.count)x\(geometry.rows.count) px")
                    Text("Presentation \(ViewerModel.milliseconds(presentation.duration))")
                }
            } else {
                Text("No image")
            }
            Spacer()
            if let error = model.errorMessage, model.image != nil {
                Text(error).foregroundStyle(.red).lineLimit(1)
            }
        }
        .font(.callout)
        .monospacedDigit()
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
    }
}

/// Finds the window to bring it to the front and keeps the display color space current.
private struct WindowObserver: NSViewRepresentable {
    let model: ViewerModel

    func makeNSView(context: Context) -> ObserverView {
        let view = ObserverView()
        view.model = model
        return view
    }

    func updateNSView(_ nsView: ObserverView, context: Context) {}

    final class ObserverView: NSView {
        weak var model: ViewerModel?
        private var observers: [NSObjectProtocol] = []

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            for observer in observers { NotificationCenter.default.removeObserver(observer) }
            observers = []
            guard let window else { return }
            for name in [NSWindow.didChangeScreenNotification, NSWindow.didChangeScreenProfileNotification,
                         NSWindow.didEnterFullScreenNotification, NSWindow.didExitFullScreenNotification] {
                observers.append(NotificationCenter.default.addObserver(forName: name, object: window, queue: .main) {
                    [weak self] _ in
                    MainActor.assumeIsolated { self?.screenChanged() }
                })
            }
            DispatchQueue.main.async { [weak self] in
                guard let self, let window = self.window else { return }
                window.makeKeyAndOrderFront(nil)
                NSApp.activate()
                self.screenChanged()
                ProgressLog.write("window opened")
                self.model?.start()
            }
        }

        private func screenChanged() {
            model?.updateColorSpace(for: window?.screen)
            model?.updateFullScreen(window?.styleMask.contains(.fullScreen) ?? false)
        }

        deinit {
            for observer in observers { NotificationCenter.default.removeObserver(observer) }
        }
    }
}
