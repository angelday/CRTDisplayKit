import C64DisplayKit
import AppKit
import CoreGraphics
import Darwin
import Foundation
import ImageIO
import UniformTypeIdentifiers

do {
    let invocation = try CLIInvocation(arguments: Array(CommandLine.arguments.dropFirst()))
    switch invocation {
    case .printConfiguration(let renderer):
        switch renderer {
        case .colodore: print(try C64ColodoreConfiguration.defaultJSON())
        case .vice: print(try C64VICEConfiguration.defaultJSON())
        }
    case .printVersion:
        print(C64DisplayKitVersion.current)
    case .preview(let inputURL):
        try runPreview(inputURL)
    case .render(let command):
        try run(command)
    case .palette(let command):
        try runPalette(command)
    case .prg(let command):
        try runPRG(command)
    }
} catch CLIError.helpRequested {
    printUsage()
} catch let error as CLIError {
    FileHandle.standardError.write(Data("error: \(error)\n\n".utf8))
    printUsage(to: .standardError)
    Darwin.exit(error.exitCode)
} catch {
    FileHandle.standardError.write(Data("error: \(error)\n\n".utf8))
    printUsage(to: .standardError)
    Darwin.exit(1)
}

private func runPreview(_ inputURL: URL) throws {
    guard let image = NSImage(contentsOf: inputURL) else {
        throw CLIError.couldNotDecodePNG(inputURL.path)
    }

    let application = NSApplication.shared
    let delegate = PreviewApplicationDelegate()
    application.delegate = delegate
    application.setActivationPolicy(.regular)

    let imageView = NSImageView(frame: NSRect(origin: .zero, size: image.size))
    imageView.image = image
    imageView.imageAlignment = .alignCenter
    imageView.imageScaling = .scaleNone

    let window = NSWindow(contentRect: NSRect(origin: .zero, size: image.size),
                          styleMask: [.titled, .closable, .miniaturizable],
                          backing: .buffered,
                          defer: false)
    window.title = "C64 DisplayKit Input - \(Int(image.size.width))x\(Int(image.size.height))"
    window.contentView = imageView
    window.center()
    window.makeKeyAndOrderFront(nil)
    application.activate(ignoringOtherApps: true)
    application.run()
}

private final class PreviewApplicationDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

/// The command's JSON payload; analysis itself belongs to the library.
private struct MulticolorReport: Encodable {
    let version = 1
    let width: Int
    let height: Int
    let cellWidth: Int
    let cellHeight: Int
    let backgroundIndex: UInt8
    let backgroundCandidates: [UInt8]
    let clashes: [C64MulticolorClash]

    init(_ analysis: C64BitmapAnalysis) {
        width = analysis.width
        height = analysis.height
        cellWidth = analysis.layout.cellWidth
        cellHeight = analysis.layout.cellHeight
        backgroundIndex = analysis.backgroundIndex
        backgroundCandidates = analysis.backgroundCandidates
        clashes = analysis.multicolorClashes
    }
}

private struct BitmapReport: Encodable {
    let version = 1
    let analysis: C64BitmapAnalysis
}

private func run(_ command: RenderCommand) throws {
    let sourceImage = try loadRGBAImage(at: command.inputURL)
    let imported = try indexedImage(from: sourceImage)
    let image = imported.image
    let importKind = imported.kind
    let transparentPixels = transparentPixelMask(from: sourceImage)
    if case .render = command.outputMode,
       transparentPixels.contains(true) {
        throw CLIError.cannotRenderTransparentImage
    }
    print("input file: \(command.inputURL.path)")

    print("c64displaykit")
    print("import: \(importKind)")
    print("input: \(image.width)x\(image.height) indexed C64 pixels")

    switch command.outputMode {
    case .indexedPNG:
        let pngData = try C64IndexedPNGEncoder.encode(image,
                                                       transparentPixels: transparentPixels)
        try writePNGData(pngData, to: command.outputURL)
        print("output: canonical indexed PNG")
        print("transparency: \(transparentPixels.contains(true) ? "palette entry 16" : "none")")
        print("bytes: \(pngData.count)")

    case .render(let scale, let output, let renderer, let configurationURL):
        let rendered = try renderer.render(image, output: output)
        if case .vice(let settings) = renderer {
            print("renderer: VICE, VIC-II \(settings.model.rawValue)")
        }
        try writeRenderedPNG(rendered, to: command.outputURL)
        print("scale: \(scale.label)")
        print("settings: \(configurationURL?.path ?? "default")")
        print("output: \(rendered.width)x\(rendered.height) RGBA")
        print("bytes: \(rendered.rgba.count)")
    }

    if let reportURL = command.multicolorReportURL {
        let analysis = try C64BitmapAnalyzer.analyze(image,
            layout: command.multicolorPixelWidth == 1 ? .logicalPixels : .pairedPixels)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.keyEncodingStrategy = .convertToSnakeCase
        if command.usesBitmapReport {
            try encoder.encode(BitmapReport(analysis: analysis)).write(to: reportURL, options: .atomic)
            print("bitmap: \(analysis.cells.count) cells, \(analysis.cellsOverHiresLimit) over hires limit")
        } else {
            let report = MulticolorReport(analysis)
            try encoder.encode(report).write(to: reportURL, options: .atomic)
            print("multicolor: \(report.clashes.count) clash cells, background \(report.backgroundIndex)")
        }
        print("report: \(reportURL.path)")
    }
    print("wrote: \(command.outputURL.path)")
}

private func runPalette(_ command: PaletteCommand) throws {
    let palette = command.renderer.displayPalette
    let swatchWidth = 16
    let swatchHeight = 20
    var rgba = [UInt8](repeating: 0, count: palette.count * swatchWidth * swatchHeight * 4)

    for y in 0..<swatchHeight {
        for (index, color) in palette.enumerated() {
            for x in 0..<swatchWidth {
                let offset = (y * palette.count * swatchWidth + index * swatchWidth + x) * 4
                rgba[offset] = color.r
                rgba[offset + 1] = color.g
                rgba[offset + 2] = color.b
                rgba[offset + 3] = 255
            }
        }
    }

    let image = C64RenderedImage(width: palette.count * swatchWidth,
                                 height: swatchHeight,
                                 rgba: rgba)
    try writeRenderedPNG(image, to: command.outputURL)
    print("c64displaykit")
    print("output: display palette \(image.width)x\(image.height) RGBA")
    print("wrote: \(command.outputURL.path)")
}

/// The renderer a command uses: Pepto's Colodore model, the default, or VICE's PAL CRT emulation.
private enum RendererKind {
    case colodore
    case vice

    init(argument: String) throws {
        switch argument.lowercased() {
        case "colodore": self = .colodore
        case "vice": self = .vice
        default: throw CLIError.invalidRenderer(argument)
        }
    }
}

private enum CLIInvocation {
    case printConfiguration(RendererKind)
    case printVersion
    case preview(URL)
    case render(RenderCommand)
    case palette(PaletteCommand)
    case prg(PRGCommand)

    init(arguments: [String]) throws {
        if arguments.first == "config" {
            switch Array(arguments.dropFirst()) {
            case []:
                self = .printConfiguration(.colodore)
            case let options where options.count == 2 && options[0] == "--renderer":
                self = .printConfiguration(try RendererKind(argument: options[1]))
            case let options where options.count == 1 && options[0].hasPrefix("--renderer="):
                self = .printConfiguration(try RendererKind(argument: String(options[0].dropFirst("--renderer=".count))))
            default:
                throw CLIError.configDoesNotAcceptArguments
            }
        } else if arguments == ["--version"] {
            self = .printVersion
        } else if arguments.first == "--preview" {
            guard arguments.count >= 2 else {
                throw CLIError.missingPreviewInput
            }
            guard arguments.count == 2 else {
                throw CLIError.previewDoesNotAcceptOptions
            }
            self = .preview(resolvedURL(for: arguments[1]))
        } else if arguments.first == "--export-prg" || arguments.first == "--check-prg" {
            self = .prg(try PRGCommand(arguments: Array(arguments.dropFirst()), checkOnly: arguments.first == "--check-prg"))
        } else if arguments.first == "--palette" {
            self = .palette(try PaletteCommand(arguments: Array(arguments.dropFirst())))
        } else {
            self = .render(try RenderCommand(arguments: arguments))
        }
    }
}

private struct PRGCommandError: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

private struct PRGReport: Encodable {
    let version = 1
    let mode: C64BitmapMode
    let canExport: Bool
    let reason: String
    let clashCount: Int
}

private struct PRGCommand {
    let mode: C64BitmapMode
    let pixelWidth: Int
    let borderColor: UInt8
    let inputURL: URL
    let outputURL: URL?
    let reportURL: URL?

    init(arguments: [String], checkOnly: Bool) throws {
        guard let first = arguments.first, let mode = C64BitmapMode(rawValue: first) else {
            throw PRGCommandError("--check-prg and --export-prg require hires or multicolor")
        }
        var pixelWidth = 2, border = 0
        var report: URL?
        var positions: [String] = []
        var seen: Set<String> = []
        var index = 1
        while index < arguments.count {
            let option = arguments[index]
            if option == "--help" || option == "-h" { throw CLIError.helpRequested }
            if option.hasPrefix("-") {
                guard ["--bitmap-pixel-width", "--border-color", "--prg-report"].contains(option),
                      seen.insert(option).inserted, index + 1 < arguments.count else {
                    throw PRGCommandError("unknown, repeated, or incomplete PRG option: \(option)")
                }
                index += 1
                let value = arguments[index]
                switch option {
                case "--bitmap-pixel-width":
                    guard let number = Int(value), number == 1 || number == 2 else {
                        throw PRGCommandError("--bitmap-pixel-width must be 1 or 2")
                    }
                    pixelWidth = number
                case "--border-color":
                    guard let number = Int(value), (0...15).contains(number) else {
                        throw PRGCommandError("--border-color must be a C64 index from 0 to 15")
                    }
                    border = number
                default:
                    report = resolvedURL(for: value)
                }
            } else {
                positions.append(option)
            }
            index += 1
        }
        guard positions.count == (checkOnly ? 1 : 2) else {
            throw PRGCommandError(checkOnly ? "--check-prg requires input.png and --prg-report output.json"
                                  : "--export-prg requires input.png and output.prg")
        }
        let input = resolvedURL(for: positions[0])
        let output = checkOnly ? nil : resolvedURL(for: positions[1])
        guard output == nil || (output != input && output!.pathExtension.lowercased() == "prg") else {
            throw PRGCommandError("PRG output must use a .prg path distinct from input")
        }
        guard !checkOnly || report != nil else { throw PRGCommandError("--check-prg requires --prg-report output.json") }
        guard report == nil || (report != input && report != output && report!.pathExtension.lowercased() == "json") else {
            throw PRGCommandError("PRG report must use a .json path distinct from input and output")
        }
        self.mode = mode
        self.pixelWidth = pixelWidth
        borderColor = UInt8(border)
        inputURL = input
        outputURL = output
        reportURL = report
    }
}

private func runPRG(_ command: PRGCommand) throws {
    let picture: C64EncodedBitmap?
    let report: PRGReport
    do {
        let source = try loadRGBAImage(at: command.inputURL)
        guard !transparentPixelMask(from: source).contains(true) else {
            throw PRGCommandError("PRG input must be opaque; resolve transparent pixels before export.")
        }
        let image = try indexedImage(from: source).image
        picture = try C64BitmapEncoder.encode(image, mode: command.mode, pixelWidth: command.pixelWidth)
        report = PRGReport(mode: command.mode, canExport: true, reason: "Ready to export \(command.mode.rawValue).", clashCount: 0)
    } catch {
        picture = nil
        let count: Int
        if case C64BitmapEncodingError.clashes(_, let cells) = error { count = cells.count } else { count = 0 }
        report = PRGReport(mode: command.mode, canExport: false, reason: String(describing: error), clashCount: count)
    }
    if let url = command.reportURL {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.keyEncodingStrategy = .convertToSnakeCase
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try encoder.encode(report).write(to: url, options: .atomic)
    }
    if let output = command.outputURL {
        guard let picture else { throw PRGCommandError(report.reason) }
        let data = try C64PRGEncoder.encode(picture, borderColor: command.borderColor)
        try FileManager.default.createDirectory(at: output.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: output, options: .atomic)
        print("wrote: \(output.path) (\(data.count) bytes)")
    }
    print(report.reason)
}

/// Writes a renderer's display palette. Colodore, the default, takes its calibration flags; VICE takes its settings
/// from a VICE configuration and `--vicii-model`, as `--render` does.
private struct PaletteCommand {
    let outputURL: URL
    let renderer: C64Renderer

    init(arguments: [String]) throws {
        guard let outputPath = arguments.first else {
            throw CLIError.missingPaletteOutput
        }
        guard !outputPath.hasPrefix("-") else {
            throw CLIError.missingPaletteOutput
        }

        var settings = C64ColodoreSettings.default
        var rendererKind = RendererKind.colodore
        var configurationURL: URL?
        var viciiModel: C64VICEModel?
        var usesFirstRevision = false
        var colodoreOnlyOptions: [String] = []
        var index = 1
        func value(for option: String) throws -> String {
            index += 1
            guard index < arguments.count else { throw CLIError.missingRenderOptionValue(option) }
            return arguments[index]
        }
        while index < arguments.count {
            let argument = arguments[index]
            switch argument {
            case "--brightness", "--contrast", "--saturation":
                colodoreOnlyOptions.append(argument)
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingDisplayValue(String(argument.dropFirst(2)))
                }
                let name = String(argument.dropFirst(2))
                let value = try displayValue(named: name, argument: arguments[index])
                switch argument {
                case "--brightness": settings.brightness = value
                case "--contrast": settings.contrast = value
                default: settings.saturation = value
                }
            case "--vicii-first-revision":
                usesFirstRevision = true
            case "--renderer":
                rendererKind = try RendererKind(argument: try value(for: "renderer"))
            case "--config":
                configurationURL = resolvedURL(for: try value(for: "config"))
            case "--vicii-model":
                let argument = try value(for: "vicii-model")
                guard let model = C64VICEModel(configurationValue: argument) else {
                    throw CLIError.invalidVICIIModel(argument)
                }
                viciiModel = model
            default:
                if argument.hasPrefix("--renderer=") {
                    rendererKind = try RendererKind(argument: String(argument.dropFirst("--renderer=".count)))
                } else if argument.hasPrefix("--config=") {
                    let path = String(argument.dropFirst("--config=".count))
                    guard !path.isEmpty else { throw CLIError.missingConfigurationValue }
                    configurationURL = resolvedURL(for: path)
                } else {
                    throw CLIError.unknownOption(argument)
                }
            }
            index += 1
        }

        switch rendererKind {
        case .vice:
            if let option = colodoreOnlyOptions.first {
                throw CLIError.optionRequiresColodore(option)
            }
            var vice = try configurationURL.map(loadVICESettings) ?? .default
            if usesFirstRevision {
                guard viciiModel == nil || viciiModel == .mos6569R1 else { throw CLIError.conflictingVICIIModels }
                vice.model = .mos6569R1
            }
            if let viciiModel {
                vice.model = viciiModel
            }
            renderer = .vice(vice)
        case .colodore:
            guard viciiModel == nil else { throw CLIError.optionRequiresVICE("--vicii-model") }
            guard configurationURL == nil else { throw CLIError.optionRequiresVICE("--config with --palette") }
            if usesFirstRevision {
                settings.chipRevision = .vicIIFirst
            }
            renderer = .colodore(settings)
        }

        outputURL = resolvedURL(for: outputPath)
        try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
    }
}

private struct RenderCommand {
    let inputURL: URL
    let outputURL: URL
    let outputMode: OutputMode
    let multicolorReportURL: URL?
    let multicolorPixelWidth: Int
    let usesBitmapReport: Bool

    init(arguments: [String]) throws {
        var renderScale: RenderScale?
        var reportPath: String?
        var usesBitmapReport = false
        var pixelWidth: Int?
        var configurationURL: URL?
        var usesSquarePixels = false
        var brightness: Double?
        var contrast: Double?
        var saturation: Double?
        var usesVICIIOriginalRevision = false
        var scanLines: Bool?
        var hanoverBars: Bool?
        var chromaSubsampling: Bool?
        var delayLine: Bool?
        var delayType: C64ColodoreDelayType?
        var renderer: RendererKind?
        var viciiModel: C64VICEModel?
        var colodoreOnlyOptions: [String] = []
        var positionalArguments: [String] = []
        var index = 0

        while index < arguments.count {
            let argument = arguments[index]

            if argument == "--help" || argument == "-h" {
                throw CLIError.helpRequested
            } else if argument == "--render" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingRenderValue
                }
                renderScale = try RenderScale(argument: arguments[index])
            } else if argument.hasPrefix("--render=") {
                let value = String(argument.dropFirst("--render=".count))
                renderScale = try RenderScale(argument: value)
            } else if argument == "--config" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingConfigurationValue
                }
                configurationURL = resolvedURL(for: arguments[index])
            } else if argument.hasPrefix("--config=") {
                let value = String(argument.dropFirst("--config=".count))
                guard !value.isEmpty else {
                    throw CLIError.missingConfigurationValue
                }
                configurationURL = resolvedURL(for: value)
            } else if argument == "--multicolor-report" || argument == "--bitmap-report" {
                if reportPath != nil { throw CLIError.conflictingAnalysisReports }
                usesBitmapReport = argument == "--bitmap-report"
                index += 1
                guard index < arguments.count, !arguments[index].hasPrefix("-"), !arguments[index].isEmpty else {
                    throw CLIError.missingRenderOptionValue(usesBitmapReport ? "bitmap-report" : "multicolor-report")
                }
                reportPath = arguments[index]
            } else if argument == "--multicolor-pixel-width" || argument == "--bitmap-pixel-width" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingRenderOptionValue("multicolor-pixel-width")
                }
                guard let value = Int(arguments[index]), value == 1 || value == 2 else {
                    throw CLIError.invalidMulticolorPixelWidth(arguments[index])
                }
                pixelWidth = value
            } else if argument == "--renderer" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingRenderOptionValue("renderer")
                }
                renderer = try RendererKind(argument: arguments[index])
            } else if argument.hasPrefix("--renderer=") {
                renderer = try RendererKind(argument: String(argument.dropFirst("--renderer=".count)))
            } else if argument == "--vicii-model" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingRenderOptionValue("vicii-model")
                }
                guard let model = C64VICEModel(configurationValue: arguments[index]) else {
                    throw CLIError.invalidVICIIModel(arguments[index])
                }
                viciiModel = model
            } else if argument == "--square-pixels" {
                usesSquarePixels = true
            } else if argument == "--brightness" {
                colodoreOnlyOptions.append("--brightness")
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingDisplayValue("brightness")
                }
                brightness = try displayValue(named: "brightness", argument: arguments[index])
            } else if argument == "--contrast" {
                colodoreOnlyOptions.append("--contrast")
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingDisplayValue("contrast")
                }
                contrast = try displayValue(named: "contrast", argument: arguments[index])
            } else if argument == "--saturation" {
                colodoreOnlyOptions.append("--saturation")
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingDisplayValue("saturation")
                }
                saturation = try displayValue(named: "saturation", argument: arguments[index])
            } else if argument == "--vicii-first-revision" {
                usesVICIIOriginalRevision = true
            } else if argument == "--scanlines" {
                colodoreOnlyOptions.append("--scanlines")
                scanLines = true
            } else if argument == "--no-scanlines" {
                colodoreOnlyOptions.append("--no-scanlines")
                scanLines = false
            } else if argument == "--hanover-bars" {
                colodoreOnlyOptions.append("--hanover-bars")
                hanoverBars = true
            } else if argument == "--no-hanover-bars" {
                colodoreOnlyOptions.append("--no-hanover-bars")
                hanoverBars = false
            } else if argument == "--chroma-subsampling" {
                colodoreOnlyOptions.append("--chroma-subsampling")
                chromaSubsampling = true
            } else if argument == "--no-chroma-subsampling" {
                colodoreOnlyOptions.append("--no-chroma-subsampling")
                chromaSubsampling = false
            } else if argument == "--delay-line" {
                colodoreOnlyOptions.append("--delay-line")
                delayLine = true
            } else if argument == "--no-delay-line" {
                colodoreOnlyOptions.append("--no-delay-line")
                delayLine = false
            } else if argument == "--delay-type" {
                colodoreOnlyOptions.append("--delay-type")
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingRenderOptionValue("delay-type")
                }
                guard let resolvedDelayType = C64ColodoreDelayType(configurationValue: arguments[index]) else {
                    throw CLIError.invalidDelayType(arguments[index])
                }
                delayType = resolvedDelayType
            } else if argument.hasPrefix("-") {
                throw CLIError.unknownOption(argument)
            } else {
                positionalArguments.append(argument)
            }

            index += 1
        }

        guard let firstArgument = positionalArguments.first else {
            throw CLIError.missingInput
        }

        guard positionalArguments.count <= 2 else {
            throw CLIError.tooManyArguments
        }

        guard reportPath == nil || renderScale != nil else {
            throw CLIError.multicolorReportRequiresRender
        }
        guard pixelWidth == nil || reportPath != nil else {
            throw CLIError.multicolorPixelWidthRequiresReport
        }
        let resolvedReportURL = reportPath.map(resolvedURL(for:))
        if let resolvedReportURL {
            let input = resolvedURL(for: firstArgument)
            guard resolvedReportURL != input,
                  resolvedReportURL.pathExtension.lowercased() == "json" else {
                throw CLIError.invalidMulticolorReportPath
            }
            try FileManager.default.createDirectory(at: resolvedReportURL.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
        }
        let resolvedOutputMode: OutputMode
        if let renderScale, renderer == .vice {
            if let option = colodoreOnlyOptions.first {
                throw CLIError.optionRequiresColodore(option)
            }
            var settings = try configurationURL.map(loadVICESettings) ?? .default
            if usesVICIIOriginalRevision {
                guard viciiModel == nil || viciiModel == .mos6569R1 else { throw CLIError.conflictingVICIIModels }
                settings.model = .mos6569R1
            }
            if let viciiModel {
                settings.model = viciiModel
            }
            resolvedOutputMode = .render(scale: renderScale,
                                         output: usesSquarePixels ? renderScale.squarePixelOutput : renderScale.presentationOutput,
                                         renderer: .vice(settings),
                                         configurationURL: configurationURL)
        } else if let renderScale {
            var settings = try configurationURL.map(loadDisplaySettings) ?? .default
            if let brightness {
                settings.brightness = brightness
            }
            if let contrast {
                settings.contrast = contrast
            }
            if let saturation {
                settings.saturation = saturation
            }
            if usesVICIIOriginalRevision {
                settings.chipRevision = .vicIIFirst
            }
            if let scanLines {
                settings.scanLines = scanLines
            }
            if let hanoverBars {
                settings.hanoverBars = hanoverBars
            }
            if let chromaSubsampling {
                settings.chromaSubsampling = chromaSubsampling
            }
            if let delayLine {
                settings.delayLine = delayLine
            }
            if let delayType {
                settings.delayType = delayType
            }
            guard viciiModel == nil else { throw CLIError.optionRequiresVICE("--vicii-model") }
            resolvedOutputMode = .render(scale: renderScale,
                                         output: usesSquarePixels ? renderScale.squarePixelOutput : renderScale.presentationOutput,
                                         renderer: .colodore(settings),
                                         configurationURL: configurationURL)
        } else {
            guard configurationURL == nil else {
                throw CLIError.configurationRequiresRender
            }
            guard !usesSquarePixels,
                  brightness == nil,
                  contrast == nil,
                  saturation == nil,
                  !usesVICIIOriginalRevision,
                  scanLines == nil,
                  hanoverBars == nil,
                  chromaSubsampling == nil,
                  delayLine == nil,
                  delayType == nil,
                  renderer == nil,
                  viciiModel == nil else {
                throw CLIError.renderOptionsRequireRender
            }
            resolvedOutputMode = .indexedPNG
        }
        inputURL = resolvedURL(for: firstArgument)
        outputMode = resolvedOutputMode
        outputURL = try resolvedOutputURL(inputURL: inputURL,
                                          outputPath: positionalArguments.dropFirst().first,
                                          mode: resolvedOutputMode)
        guard resolvedReportURL != outputURL else {
            throw CLIError.invalidMulticolorReportPath
        }
        multicolorReportURL = resolvedReportURL
        multicolorPixelWidth = pixelWidth ?? 2
        self.usesBitmapReport = usesBitmapReport
    }
}

private enum OutputMode {
    case indexedPNG
    case render(scale: RenderScale,
                output: C64DisplayOutput,
                renderer: C64Renderer,
                configurationURL: URL?)
}

private enum RenderScale {
    case two
    case three

    init(argument: String) throws {
        switch argument.lowercased() {
        case "2", "2x":
            self = .two
        case "3", "3x":
            self = .three
        default:
            throw CLIError.invalidScale(argument)
        }
    }

    var presentationOutput: C64DisplayOutput {
        switch self {
        case .two:
            return .presentation2x
        case .three:
            return .presentation3x
        }
    }

    var squarePixelOutput: C64DisplayOutput {
        switch self {
        case .two:
            return .squarePixels(scale: 2)
        case .three:
            return .squarePixels(scale: 3)
        }
    }

    var label: String {
        switch self {
        case .two:
            return "2x"
        case .three:
            return "3x"
        }
    }
}

private struct RGBAImage {
    let width: Int
    let height: Int
    let rgba: [UInt8]
}

private func displayValue(named name: String, argument: String) throws -> Double {
    guard let value = Double(argument), value.isFinite, (0...100).contains(value) else {
        throw CLIError.invalidDisplayValue(name, argument)
    }
    return value
}

private func resolvedURL(for path: String) -> URL {
    if path.hasPrefix("/") {
        return URL(fileURLWithPath: path).standardizedFileURL
    }

    return URL(fileURLWithPath: path,
               relativeTo: URL(fileURLWithPath: FileManager.default.currentDirectoryPath)).standardizedFileURL
}

private func loadDisplaySettings(_ configurationURL: URL) throws -> C64ColodoreSettings {
    let data: Data
    do {
        data = try Data(contentsOf: configurationURL)
    } catch {
        throw CLIError.couldNotReadConfiguration(configurationURL.path)
    }

    do {
        let configuration = try JSONDecoder().decode(C64ColodoreConfiguration.self, from: data)
        return try configuration.settings()
    } catch let error as C64ColodoreConfigurationError {
        throw CLIError.invalidConfiguration(path: configurationURL.path,
                                            reason: error.description)
    } catch {
        throw CLIError.invalidConfiguration(path: configurationURL.path,
                                            reason: error.localizedDescription)
    }
}

private func loadVICESettings(_ configurationURL: URL) throws -> C64VICESettings {
    let data: Data
    do {
        data = try Data(contentsOf: configurationURL)
    } catch {
        throw CLIError.couldNotReadConfiguration(configurationURL.path)
    }

    do {
        return try JSONDecoder().decode(C64VICEConfiguration.self, from: data).settings()
    } catch let error as C64VICEConfigurationError {
        throw CLIError.invalidConfiguration(path: configurationURL.path, reason: error.description)
    } catch {
        throw CLIError.invalidConfiguration(path: configurationURL.path, reason: error.localizedDescription)
    }
}

private func resolvedOutputURL(inputURL: URL, outputPath: String?, mode: OutputMode) throws -> URL {
    let path = outputPath ?? {
        let basename = inputURL.deletingPathExtension().lastPathComponent
        switch mode {
        case .indexedPNG:
            return "\(basename)-c64-indexed.png"
        case .render(let scale, _, .colodore, _):
            return "\(basename)-displaykit-\(scale.label).png"
        case .render(let scale, _, .vice, _):
            return "\(basename)-vice-\(scale.label).png"
        }
    }()

    let outputURL: URL
    if path.hasPrefix("/") {
        outputURL = URL(fileURLWithPath: path)
    } else {
        outputURL = URL(fileURLWithPath: path,
                        relativeTo: URL(fileURLWithPath: FileManager.default.currentDirectoryPath))
    }

    let directoryURL = outputURL.deletingLastPathComponent()
    try FileManager.default.createDirectory(at: directoryURL,
                                            withIntermediateDirectories: true)
    return outputURL.standardizedFileURL
}

private func loadRGBAImage(at url: URL) throws -> RGBAImage {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw CLIError.couldNotDecodePNG(url.path)
    }

    let width = image.width
    let height = image.height
    var rgba = [UInt8](repeating: 0, count: width * height * 4)
    let bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue

    guard let context = CGContext(data: &rgba,
                                  width: width,
                                  height: height,
                                  bitsPerComponent: 8,
                                  bytesPerRow: width * 4,
                                  space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: bitmapInfo) else {
        throw CLIError.couldNotCreateBitmapContext
    }

    context.interpolationQuality = .none
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))

    return RGBAImage(width: width, height: height, rgba: rgba)
}

private func indexedImage(from sourceImage: RGBAImage) throws -> (image: C64IndexedImage, kind: String) {
    switch try C64ImageImportAnalyzer.analyze(rgba: sourceImage.rgba,
                                             width: sourceImage.width,
                                             height: sourceImage.height) {
    case .alreadyCanonical(let indexedImage):
        return (indexedImage, "already canonical")
    case .needsMapping(let proposal):
        return (try proposal.acceptedImage(), "mapped automatically")
    }
}

private func transparentPixelMask(from sourceImage: RGBAImage) -> [Bool] {
    stride(from: 3, to: sourceImage.rgba.count, by: 4).map { sourceImage.rgba[$0] == 0 }
}

private func writePNGData(_ data: Data, to url: URL) throws {
    do {
        try data.write(to: url, options: .atomic)
    } catch {
        throw CLIError.couldNotWritePNG(url.path)
    }
}

private func writeRenderedPNG(_ image: C64RenderedImage, to url: URL) throws {
    guard let provider = CGDataProvider(data: Data(image.rgba) as CFData),
          let cgImage = CGImage(width: image.width,
                                height: image.height,
                                bitsPerComponent: 8,
                                bitsPerPixel: 32,
                                bytesPerRow: image.width * 4,
                                space: CGColorSpaceCreateDeviceRGB(),
                                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                provider: provider,
                                decode: nil,
                                shouldInterpolate: false,
                                intent: .defaultIntent) else {
        throw CLIError.couldNotCreateCGImage
    }

    guard let destination = CGImageDestinationCreateWithURL(url as CFURL,
                                                           UTType.png.identifier as CFString,
                                                           1,
                                                           nil) else {
        throw CLIError.couldNotCreateImageDestination(url.path)
    }

    CGImageDestinationAddImage(destination, cgImage, nil)
    guard CGImageDestinationFinalize(destination) else {
        throw CLIError.couldNotWritePNG(url.path)
    }
}

private func printUsage(to fileHandle: FileHandle = .standardOutput) {
    let usage = """
    usage:
      c64displaykit input.png [output.png]
      c64displaykit --render 2x|3x [render options] input.png [output.png]
      c64displaykit --palette output.png [palette options]
      c64displaykit --check-prg hires|multicolor input.png --prg-report output.json [PRG options]
      c64displaykit --export-prg hires|multicolor input.png output.prg [PRG options]
      c64displaykit --preview input.png
      c64displaykit config [--renderer vice]
      c64displaykit --version
      c64displaykit --help

    Without --render, c64displaykit writes a canonical indexed PNG.
    If output.png is omitted, the output is <input>-c64-indexed.png.

    --render writes a CRT-filtered PNG using the default DisplayKit settings,
    a JSON configuration passed through --config, and optional render overrides.
    It accepts opaque input only. If output.png is omitted, the output is
    <input>-displaykit-<scale>x.png.

    --renderer vice renders with VICE's PAL CRT emulation instead of the default
    colodore renderer: 2x is VICE's window at double size and 3x the same frame
    scaled up as VICE shows it, with true aspect; --square-pixels at 2x writes
    the double-size frame itself. Its settings use VICE's resource scales from a
    VICE JSON configuration (c64displaykit config --renderer vice) and
    --vicii-model. Images render as they are, without added borders. If
    output.png is omitted, the output is <input>-vice-<scale>x.png.

    --preview opens the input PNG unchanged in a native DisplayKit window.

    Indexed output uses the frozen VICE 3.10 8565 factory palette (125% color
    and contrast), independent of display settings.
    --palette writes the current 16-color DisplayKit calibration palette as a PNG:
    a renderer's colors without CRT effects, 16x20 pixels per color. With
    --renderer vice it takes --config and --vicii-model as --render does.

    PRG options:
      --bitmap-pixel-width 1|2   Logical or paired input (default 2; hires requires 2).
      --border-color 0...15      Hardware border color (default 0).
      --prg-report output.json  Versioned eligibility report, required for --check-prg.

    PRG export uses opaque native indices, independent of CRT settings. Hires
    requires 320x200; multicolor requires 160x200 logical or 320x200 paired.
    Clashes prevent export. Load and RUN the program; reset to leave the viewer.

    Options:
      --render 2x|3x
          Write a 2× or 3× CRT-filtered PNG.
      --palette output.png
          Write the calibrated 16-color palette as a PNG.
      --config settings.json
          Use a JSON CRT configuration with --render; with --renderer vice, a
          VICE configuration, which --palette also accepts.
      --renderer colodore|vice
          Select the renderer (default colodore).
      --vicii-model 6569r1|6569|8565
          Select the VIC-II model for --renderer vice (default 8565).
      --bitmap-report output.json
          Write versioned bitmap cell facts alongside --render for hires or multicolor inspection.
      --bitmap-pixel-width 1|2
          Select logical 4x8 (1) or native 8x8 cells (2, default) for bitmap reports.
      --multicolor-report output.json
          Write a versioned multicolor cell-clash report alongside --render.
      --multicolor-pixel-width 1|2
          Analyze logical 4x8 cells (1) or paired 8x8 cells (2, default).
      --square-pixels
          Render square pixels instead of the default True Aspect presentation.
      --brightness 0...100
          Override CRT brightness for this render.
      --contrast 0...100
          Override CRT contrast for this render.
      --saturation 0...100
          Override CRT saturation for this render.
      --vicii-first-revision
          Use the first VIC-II revision tint for this render or palette; with
          --renderer vice, the 6569r1.
      --scanlines | --no-scanlines
          Enable or disable presentation scanlines for this render.
      --hanover-bars | --no-hanover-bars
          Enable or disable Hanover bars for this render.
      --chroma-subsampling | --no-chroma-subsampling
          Enable or disable chroma subsampling for this render.
      --delay-line | --no-delay-line
          Enable or disable the chroma delay line for this render.
      --delay-type full-chroma|u-only-1084
          Select the chroma delay-line model for this render.
      --preview input.png
          Open the supplied PNG unchanged in a native preview window.
      config [--renderer vice]
          Print the versioned default JSON configuration to standard output;
          with --renderer vice, the VICE configuration.

    """
    fileHandle.write(Data(usage.utf8))
}

enum CLIError: Error, CustomStringConvertible {
    case helpRequested
    case missingInput
    case tooManyArguments
    case missingRenderValue
    case missingPaletteOutput
    case missingPreviewInput
    case missingConfigurationValue
    case invalidScale(String)
    case unknownOption(String)
    case configurationRequiresRender
    case renderOptionsRequireRender
    case configDoesNotAcceptArguments
    case missingDisplayValue(String)
    case invalidDisplayValue(String, String)
    case missingRenderOptionValue(String)
    case invalidDelayType(String)
    case invalidRenderer(String)
    case invalidVICIIModel(String)
    case optionRequiresColodore(String)
    case optionRequiresVICE(String)
    case conflictingVICIIModels
    case previewDoesNotAcceptOptions
    case cannotRenderTransparentImage
    case conflictingAnalysisReports
    case multicolorReportRequiresRender
    case multicolorPixelWidthRequiresReport
    case invalidMulticolorPixelWidth(String)
    case invalidMulticolorReportPath
    case couldNotReadConfiguration(String)
    case invalidConfiguration(path: String, reason: String)
    case couldNotEncodeConfiguration
    case couldNotDecodePNG(String)
    case couldNotCreateBitmapContext
    case couldNotCreateCGImage
    case couldNotCreateImageDestination(String)
    case couldNotWritePNG(String)

    var description: String {
        switch self {
        case .helpRequested:
            return "help requested"
        case .missingInput:
            return "missing input path"
        case .tooManyArguments:
            return "too many arguments"
        case .missingRenderValue:
            return "missing value for --render"
        case .missingPaletteOutput:
            return "--palette requires an output PNG"
        case .missingPreviewInput:
            return "--preview requires an input PNG"
        case .missingConfigurationValue:
            return "missing value for --config"
        case .invalidScale(let value):
            return "invalid scale \(value); expected 2 or 3"
        case .unknownOption(let option):
            return "unknown option \(option)"
        case .configurationRequiresRender:
            return "--config requires --render 2x or --render 3x"
        case .renderOptionsRequireRender:
            return "render options require --render 2x or --render 3x"
        case .configDoesNotAcceptArguments:
            return "config does not accept arguments"
        case .missingDisplayValue(let name):
            return "missing value for --\(name)"
        case .invalidDisplayValue(let name, let value):
            return "invalid \(name) \(value); expected a finite value from 0 through 100"
        case .missingRenderOptionValue(let option):
            return "missing value for --\(option)"
        case .invalidDelayType(let value):
            return "invalid delay type \(value); expected full-chroma or u-only-1084"
        case .invalidRenderer(let value):
            return "invalid renderer \(value); expected colodore or vice"
        case .invalidVICIIModel(let value):
            return "invalid VIC-II model \(value); expected 6569r1, 6569, or 8565"
        case .optionRequiresColodore(let option):
            return "\(option) applies only to the colodore renderer; VICE settings come from --config"
        case .optionRequiresVICE(let option):
            return "\(option) requires --renderer vice"
        case .conflictingVICIIModels:
            return "--vicii-first-revision selects the 6569r1 and conflicts with --vicii-model"
        case .previewDoesNotAcceptOptions:
            return "--preview accepts exactly one input PNG"
        case .conflictingAnalysisReports:
            return "choose one of --bitmap-report or --multicolor-report"
        case .multicolorReportRequiresRender:
            return "--bitmap-report and --multicolor-report require --render 2x or --render 3x"
        case .multicolorPixelWidthRequiresReport:
            return "pixel-width options require --bitmap-report or --multicolor-report"
        case .invalidMulticolorPixelWidth(let value):
            return "invalid multicolor pixel width \(value); expected 1 or 2"
        case .invalidMulticolorReportPath:
            return "analysis report must use a .json path distinct from input and output"
        case .cannotRenderTransparentImage:
            return "cannot render an image with transparency; use default indexed PNG output"
        case .couldNotReadConfiguration(let path):
            return "could not read configuration at \(path)"
        case .invalidConfiguration(let path, let reason):
            return "invalid configuration at \(path): \(reason)"
        case .couldNotEncodeConfiguration:
            return "could not encode default configuration"
        case .couldNotDecodePNG(let path):
            return "could not decode PNG at \(path)"
        case .couldNotCreateBitmapContext:
            return "could not create RGBA bitmap context"
        case .couldNotCreateCGImage:
            return "could not create rendered CGImage"
        case .couldNotCreateImageDestination(let path):
            return "could not create PNG destination at \(path)"
        case .couldNotWritePNG(let path):
            return "could not write PNG at \(path)"
        }
    }

    var exitCode: Int32 {
        switch self {
        case .missingInput,
             .tooManyArguments,
             .missingRenderValue,
             .missingPaletteOutput,
             .missingPreviewInput,
             .missingConfigurationValue,
             .invalidScale,
             .unknownOption,
             .configurationRequiresRender,
             .renderOptionsRequireRender,
             .configDoesNotAcceptArguments,
             .missingDisplayValue,
             .invalidDisplayValue,
             .missingRenderOptionValue,
             .invalidDelayType,
             .invalidRenderer,
             .invalidVICIIModel,
             .optionRequiresColodore,
             .optionRequiresVICE,
             .conflictingVICIIModels,
             .previewDoesNotAcceptOptions,
             .conflictingAnalysisReports,
             .multicolorReportRequiresRender,
             .multicolorPixelWidthRequiresReport,
             .invalidMulticolorPixelWidth,
             .invalidMulticolorReportPath:
            return 64
        case .helpRequested,
             .couldNotDecodePNG,
             .cannotRenderTransparentImage,
             .couldNotReadConfiguration,
             .invalidConfiguration,
             .couldNotEncodeConfiguration,
             .couldNotCreateBitmapContext,
             .couldNotCreateCGImage,
             .couldNotCreateImageDestination,
             .couldNotWritePNG:
            return 1
        }
    }
}
