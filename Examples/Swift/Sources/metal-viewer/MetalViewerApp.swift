import AppKit
import C64DisplayKit
import SwiftUI

// metal-viewer [picture.png]: shows a C64 picture through either renderer, or as sharp pixels, and adjusts the
// renderer's settings live.

@main
struct MetalViewerApp: App {
    private let picture = Picture.load()

    init() {
        // A SwiftPM executable is not an app bundle; make it a regular app with a menu bar and a window.
        NSApplication.shared.setActivationPolicy(.regular)
    }

    var body: some Scene {
        WindowGroup(picture.title) {
            ViewerView(image: picture.image)
                .onAppear { NSApplication.shared.activate() }
        }
        .windowResizability(.contentSize)
    }
}

struct Picture {
    let title: String
    let image: C64IndexedImage

    /// The PNG named on the command line, mapped to the sixteen C64 color indices, or color bars without one.
    static func load() -> Picture {
        guard CommandLine.arguments.count > 1 else {
            let width = 320, height = 200
            let bars = (0..<(width * height)).map { UInt8(($0 % width) / 20) }
            return Picture(title: "Color bars", image: C64IndexedImage(width: width, height: height, indices: bars))
        }
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        do {
            let prepared = try C64ImageImportPreparation.prepare(data: Data(contentsOf: url))
            return Picture(title: url.lastPathComponent, image: try prepared.accept().indexedImage)
        } catch {
            FileHandle.standardError.write(Data("metal-viewer: \(url.path): \(error)\n".utf8))
            exit(1)
        }
    }
}

struct ViewerView: View {
    let image: C64IndexedImage

    @State private var usesVICE = true
    @State private var showsPixels = false
    @State private var vice = C64VICESettings.default
    @State private var colodore = C64ColodoreSettings.default
    @State private var output = C64DisplayOutput.presentation2x

    private var renderer: C64Renderer {
        usesVICE ? .vice(vice) : .colodore(colodore)
    }

    var body: some View {
        // The view's size in points is the output size at one device pixel per point.
        let size = (try? renderer.renderedSize(for: output, of: image))
            ?? C64DisplayImageSize(width: image.width, height: image.height)
        HStack(alignment: .top, spacing: 20) {
            Group {
                if showsPixels {
                    pixels
                } else {
                    C64DisplayView(content: C64DisplayContent(image: image, renderer: renderer, output: output))
                }
            }
            .frame(width: CGFloat(size.width), height: CGFloat(size.height))
            controls
                .frame(width: 340)
        }
        .padding(20)
        .fixedSize()
    }

    /// The indices through the renderer's display palette, enlarged without smoothing.
    @ViewBuilder private var pixels: some View {
        if let pixels = try? image.pixels(palette: renderer.displayPalette),
           let picture = try? C64NativeImageConversion.cgImage(from: pixels) {
            Image(decorative: picture, scale: 1)
                .resizable()
                .interpolation(.none)
        }
    }

    private var controls: some View {
        Form {
            Picker("Renderer", selection: $usesVICE) {
                Text("VICE").tag(true)
                Text("Colodore").tag(false)
            }
            Picker("Show", selection: $showsPixels) {
                Text("Display").tag(false)
                Text("Pixels").tag(true)
            }
            Picker("Output", selection: $output) {
                Text("2x").tag(C64DisplayOutput.presentation2x)
                Text("3x").tag(C64DisplayOutput.presentation3x)
            }
            if usesVICE {
                Picker("VIC-II", selection: $vice.model) {
                    ForEach(C64VICEModel.allCases) { Text($0.rawValue).tag($0) }
                }
                ForEach([C64VICESettings.Setting.brightness, .contrast, .saturation, .tint, .gamma, .blur,
                         .scanlineShade]) { setting in
                    LabeledContent(setting.title) {
                        Slider(value: Binding(get: { Double(vice[setting]) },
                                              set: { vice[setting] = Int($0.rounded()) }),
                               in: Double(setting.range.lowerBound)...Double(setting.range.upperBound))
                        Text(setting.displayString(for: vice[setting]))
                            .monospacedDigit()
                            .frame(width: 56, alignment: .trailing)
                    }
                }
                Toggle("U-only delay line", isOn: $vice.uOnlyDelayLine)
            } else {
                Picker("VIC-II", selection: $colodore.chipRevision) {
                    Text("Later revisions").tag(C64ColodoreChipRevision.vicIINormal)
                    Text("First revision").tag(C64ColodoreChipRevision.vicIIFirst)
                }
                Slider(value: $colodore.brightness, in: 0...100) { Text("Brightness") }
                Slider(value: $colodore.contrast, in: 0...100) { Text("Contrast") }
                Slider(value: $colodore.saturation, in: 0...100) { Text("Saturation") }
                Toggle("Scanlines", isOn: $colodore.scanLines)
                Toggle("Delay line", isOn: $colodore.delayLine)
            }
            Button("Reset") {
                vice = .default
                colodore = .default
            }
        }
    }
}
