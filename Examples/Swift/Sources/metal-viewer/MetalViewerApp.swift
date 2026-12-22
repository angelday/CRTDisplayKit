import AppKit
import CRTDisplayKit
import SwiftUI

// metal-viewer [picture.png]: shows a picture through VICE's PAL CRT or CRT-Geom Deluxe, or as sharp pixels, and adjusts
// the renderer's settings live.

@main
struct MetalViewerApp: App {
    private let source = Source.load()

    init() {
        // A SwiftPM executable is not an app bundle; make it a regular app with a menu bar and a window.
        NSApplication.shared.setActivationPolicy(.regular)
    }

    var body: some Scene {
        WindowGroup(source.title) {
            ViewerView(source: source)
                .onAppear { NSApplication.shared.activate() }
        }
        .windowResizability(.contentSize)
    }
}

/// The picture's file, read again when its kind or pixel aspect changes.
struct Source {
    let title: String
    /// Nil shows C64 color bars.
    let data: Data?
    /// The picture as it opens, C64 art when its colors say so.
    let picture: CRTPicture

    func picture(kind: CRTPicture.Kind, pixelAspect: CRTPixelAspect) throws -> CRTPicture {
        guard let data else { return picture }
        return try CRTPicture(data: data, kind: kind, pixelAspect: pixelAspect)
    }

    /// The PNG named on the command line, or color bars without one.
    static func load() -> Source {
        guard CommandLine.arguments.count > 1 else {
            let width = 320, height = 200
            let bars = (0..<(width * height)).map { UInt8(($0 % width) / 20) }
            return Source(title: "Color bars", data: nil,
                          picture: .c64(C64IndexedImage(width: width, height: height, indices: bars)))
        }
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        do {
            let data = try Data(contentsOf: url)
            return Source(title: url.lastPathComponent, data: data, picture: try CRTPicture(data: data))
        } catch {
            FileHandle.standardError.write(Data("metal-viewer: \(url.path): \(error)\n".utf8))
            exit(1)
        }
    }
}

struct ViewerView: View {
    enum RendererChoice {
        case vice, crtGeomDeluxe
    }

    let source: Source

    @State private var picture: CRTPicture
    @State private var kind: CRTPicture.Kind
    @State private var pixelAspect = "square"
    @State private var rendererChoice: RendererChoice
    @State private var vice = VICESettings.default
    @State private var deluxe = CRTGeomDeluxeSettings.default
    @State private var output = CRTDisplayOutput.presentation2x
    @State private var showsPixels = false
    @State private var problem: String?

    init(source: Source) {
        self.source = source
        _picture = State(initialValue: source.picture)
        // Start with what the picture was read as and the renderer that suits it; the controls change either.
        switch source.picture {
        case .c64:
            _kind = State(initialValue: .c64)
            _rendererChoice = State(initialValue: .vice)
        case .rgb:
            _kind = State(initialValue: .rgb)
            _rendererChoice = State(initialValue: .crtGeomDeluxe)
        }
    }

    private var renderer: CRTRenderer {
        switch rendererChoice {
        case .vice: .vice(vice)
        case .crtGeomDeluxe: .crtGeomDeluxe(deluxe)
        }
    }

    var body: some View {
        // The view's size in points is the output size at one device pixel per point.
        let size = (try? renderer.renderedSize(for: output, of: picture))
            ?? CRTImageSize(width: picture.width, height: picture.height)
        HStack(alignment: .top, spacing: 20) {
            Group {
                if showsPixels {
                    pixels
                } else {
                    CRTDisplayView(content: CRTDisplayContent(picture: picture, renderer: renderer, output: output))
                }
            }
            .frame(width: CGFloat(size.width), height: CGFloat(size.height))
            controls
                .frame(width: 400)
        }
        .padding(20)
        .fixedSize()
        .onChange(of: kind) { readPicture() }
        .onChange(of: pixelAspect) { readPicture() }
    }

    private func readPicture() {
        let aspect = CRTPixelAspect.presets.first { $0.name == pixelAspect }?.aspect ?? .square
        do {
            picture = try source.picture(kind: kind, pixelAspect: aspect)
            problem = nil
        } catch {
            problem = "\(error)"  // Such as more than sixteen colors as C64 art. The last picture stays.
        }
    }

    /// The picture without its CRT, enlarged without smoothing: C64 indices in the renderer's display palette, or the
    /// picture's own colors.
    @ViewBuilder private var pixels: some View {
        if let image = try? sharpImage() {
            Image(decorative: image, scale: 1)
                .resizable()
                .interpolation(.none)
        }
    }

    private func sharpImage() throws -> CGImage {
        switch picture {
        case .c64(let image): try image.pixels(palette: renderer.displayPalette).cgImage()
        case .rgb(let image): try image.cgImage()
        }
    }

    private var controls: some View {
        Form {
            if source.data != nil {
                Picker("Picture", selection: $kind) {
                    Text("C64 art").tag(CRTPicture.Kind.c64)
                    Text("Own colors").tag(CRTPicture.Kind.rgb)
                }
                if kind == .rgb {
                    Picker("Pixel aspect", selection: $pixelAspect) {
                        ForEach(CRTPixelAspect.presets.map(\.name), id: \.self) { Text($0) }
                    }
                }
                if let problem {
                    Text(problem).foregroundStyle(.red)
                }
            }
            Picker("Renderer", selection: $rendererChoice) {
                Text("VICE").tag(RendererChoice.vice)
                Text("CRT-Geom Deluxe").tag(RendererChoice.crtGeomDeluxe)
            }
            Picker("Show", selection: $showsPixels) {
                Text("Display").tag(false)
                Text("Pixels").tag(true)
            }
            Picker("Output", selection: $output) {
                Text("2x").tag(CRTDisplayOutput.presentation2x)
                Text("3x").tag(CRTDisplayOutput.presentation3x)
            }
            switch rendererChoice {
            case .vice: viceControls
            case .crtGeomDeluxe: deluxeControls
            }
            Button("Reset") {
                switch rendererChoice {
                case .vice: vice = .default
                case .crtGeomDeluxe: deluxe = .default
                }
            }
        }
    }

    @ViewBuilder private var viceControls: some View {
        Picker("VIC-II", selection: $vice.model) {
            ForEach(VICIIModel.allCases) { Text($0.rawValue).tag($0) }
        }
        ForEach([VICESettings.Setting.brightness, .contrast, .saturation, .tint, .gamma, .blur,
                 .scanlineShade]) { setting in
            slider(setting.title, value: Binding(get: { Double(vice[setting]) },
                                                 set: { vice[setting] = Int($0.rounded()) }),
                   in: Double(setting.range.lowerBound)...Double(setting.range.upperBound),
                   text: setting.displayString(for: vice[setting]))
        }
        Toggle("U-only delay line", isOn: $vice.uOnlyDelayLine)
    }

    @ViewBuilder private var deluxeControls: some View {
        Toggle("Curvature", isOn: $deluxe.curvature)
        ForEach(CRTGeomDeluxeSettings.Setting.allCases) { setting in
            slider(setting.title, value: $deluxe[setting], in: setting.range,
                   text: setting.displayString(for: deluxe[setting]))
        }
    }

    private func slider(_ title: String, value: Binding<Double>, in range: ClosedRange<Double>,
                        text: String) -> some View {
        LabeledContent(title) {
            Slider(value: value, in: range)
            Text(text)
                .monospacedDigit()
                .frame(width: 56, alignment: .trailing)
        }
    }
}
