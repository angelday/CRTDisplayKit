import CRTDisplayKit
import CoreGraphics
import Darwin
import Foundation
import ImageIO
import UniformTypeIdentifiers

do {
    let invocation = try CLIInvocation(arguments: Array(CommandLine.arguments.dropFirst()))
    switch invocation {
    case .printConfiguration:
        print(try VICEConfiguration.defaultJSON())
    case .printVersion:
        print(CRTDisplayKitVersion.current)
    case .render(let command):
        try run(command)
    case .palette(let command):
        try runPalette(command)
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

private func run(_ command: RenderCommand) throws {
    switch command.outputMode {
    case .indexedPNG:
        let input = try loadC64Input(at: command.inputURL)
        let outputURL = try resolvedOutputURL(inputURL: command.inputURL, outputPath: command.outputPath,
                                              defaultSuffix: "c64-indexed")
        let transparent = input.transparentPixels.contains(true)
        if isPAM(outputURL) {
            // The indices the PNG holds, 16 where it is transparent.
            let indices = zip(input.image.indices, input.transparentPixels).map { $1 ? 16 : $0 }
            let data = pamData(width: input.image.width, height: input.image.height, depth: 1,
                               tupleType: "GRAYSCALE", samples: indices)
            try writeOutputData(data, to: outputURL)
            print("output: canonical indexed PAM")
            print("transparency: \(transparent ? "index 16" : "none")")
            print("bytes: \(data.count)")
        } else {
            let pngData = try C64IndexedPNGEncoder.encode(input.image,
                                                           transparentPixels: input.transparentPixels)
            try writeOutputData(pngData, to: outputURL)
            print("output: canonical indexed PNG")
            print("transparency: \(transparent ? "palette entry 16" : "none")")
            print("bytes: \(pngData.count)")
        }
        print("wrote: \(outputURL.path)")

    case .render(let options):
        try runRender(command, options: options)
    }
}

/// Pictures render through the chosen renderer, or VICE for C64 art and CRT-Geom Deluxe for anything else. --kind says
/// which a picture is. Without it, a picture is not C64 art when C64 import refuses it, for more than sixteen colors or
/// partial transparency, or its colors are not C64 colors. It then renders its own colors over black with its pixel
/// aspect, square unless --pixel-aspect says otherwise.
private func runRender(_ command: RenderCommand, options: RenderOptions) throws {
    let decoded = try loadRGBAImage(at: command.inputURL)
    let c64: (image: C64IndexedImage, kind: String)?
    var fullColorReason: String?
    if options.kind == .rgb {
        c64 = nil
        fullColorReason = options.usesFullColor ? "--full-color" : "--kind rgb"
    } else {
        do {
            let analysis = try C64ImageImportAnalyzer.analyze(rgba: decoded.rgba, width: decoded.width,
                                                              height: decoded.height)
            if options.kind == nil, case .needsMapping(let proposal) = analysis, !proposal.hasC64Colors {
                c64 = nil
                fullColorReason = String(format: "not C64 colors, one is %.1f from its nearest",
                                         proposal.largestProposedColorDistance)
            } else {
                c64 = try indexedImage(from: analysis)
            }
        } catch let error as C64ImageImportError where options.kind == nil && error.isFullColorInput {
            c64 = nil
            fullColorReason = error.fullColorReason
        }
    }
    print("input file: \(command.inputURL.path)")
    print("crtdisplaykit")

    let picture: CRTPicture
    var colorSpace = CGColorSpaceCreateDeviceRGB()
    if let c64 {
        guard !transparentPixelMask(from: decoded).contains(true) else {
            throw CLIError.cannotRenderTransparentImage
        }
        guard options.pixelAspect == nil else { throw CLIError.pixelAspectRequiresRGB }
        print("import: \(c64.kind)")
        print("input: \(c64.image.width)x\(c64.image.height) indexed C64 pixels")
        picture = .c64(c64.image)
    } else {
        guard let sRGB = CGColorSpace(name: CGColorSpace.sRGB) else {
            throw CLIError.couldNotCreateBitmapContext
        }
        // Read again as sRGB: the picture's own colors are drawn, not mapped to C64 indices.
        let source = try CRTRGBImage(data: Data(contentsOf: command.inputURL),
                                     pixelAspect: options.pixelAspect ?? .square)
        colorSpace = sRGB
        print("import: full color (\(fullColorReason ?? "not C64 art")), drawn over black")
        print("input: \(source.width)x\(source.height) sRGB pixels, pixel aspect \(pixelAspectLabel(source.pixelAspect))")
        picture = .rgb(source)
    }
    let renderer = options.renderer ?? RendererChoice(picture.defaultRenderer)
    let output = options.squarePixels ? options.scale.squarePixelOutput : options.scale.presentationOutput
    let rendered: CRTRenderedImage
    switch renderer {
    case .vice:
        rendered = try CRTRenderer.vice(options.vice).render(picture, output: output)
        if case .c64 = picture {
            print("renderer: VICE, VIC-II \(options.vice.model.rawValue)")
        } else {
            // The VIC-II model chooses the sixteen measured colors, which a full-color picture does not use.
            print("renderer: VICE")
        }
        print("settings: \(options.configurationURL?.path ?? "default")")
    case .crtGeomDeluxe:
        rendered = try CRTRenderer.crtGeomDeluxe(options.deluxe).render(picture, output: output)
        print("renderer: \(renderer.name)")
    }
    if renderer == .crtGeomDeluxe, options.deluxe.curvature { print("curvature: on") }
    if renderer == .crtGeomDeluxe,
       crtGeomDeluxeColorOptions.contains(where: { options.deluxe[$0.setting] != $0.setting.defaultValue }) {
        let colors = crtGeomDeluxeColorOptions.map { option in
            "\(option.setting.rawValue) \(option.setting.displayString(for: options.deluxe[option.setting]))"
        }
        print("colors: \(colors.joined(separator: ", "))")
    }
    if options.squarePixels { print("pixels: square") }
    let outputURL = try resolvedOutputURL(inputURL: command.inputURL, outputPath: command.outputPath,
                                          defaultSuffix: options.defaultSuffix(for: renderer))
    try writeRendered(rendered, to: outputURL, colorSpace: colorSpace)
    print("scale: \(options.scale.label)")
    print("output: \(rendered.width)x\(rendered.height) RGBA")
    print("bytes: \(rendered.rgba.count)")
    print("wrote: \(outputURL.path)")
}

/// A preset's name, or the value.
private func pixelAspectLabel(_ aspect: CRTPixelAspect) -> String {
    CRTPixelAspect.presets.first { $0.aspect == aspect }?.name ?? String(aspect.value)
}

private extension C64ImageImportError {
    /// The refusals that make a picture full-color input rather than a broken C64 picture.
    var isFullColorInput: Bool {
        switch self {
        case .tooManyColors, .partiallyTransparentPixel: true
        default: false
        }
    }

    var fullColorReason: String {
        switch self {
        case .tooManyColors(let count, _): "\(count) colors"
        case .partiallyTransparentPixel: "partial transparency"
        default: "\(self)"
        }
    }
}

private func runPalette(_ command: PaletteCommand) throws {
    let palette = command.settings.displayPalette()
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

    let image = CRTRenderedImage(width: palette.count * swatchWidth,
                                 height: swatchHeight,
                                 rgba: rgba)
    try writeRendered(image, to: command.outputURL)
    print("crtdisplaykit")
    print("output: display palette \(image.width)x\(image.height) RGBA")
    print("wrote: \(command.outputURL.path)")
}

private enum CLIInvocation {
    case printConfiguration
    case printVersion
    case render(RenderCommand)
    case palette(PaletteCommand)

    init(arguments: [String]) throws {
        if arguments.first == "config" {
            guard arguments.count == 1 else { throw CLIError.configDoesNotAcceptArguments }
            self = .printConfiguration
        } else if arguments == ["--version"] {
            self = .printVersion
        } else if arguments.first == "--palette" {
            self = .palette(try PaletteCommand(arguments: Array(arguments.dropFirst())))
        } else {
            self = .render(try RenderCommand(arguments: arguments))
        }
    }
}

/// Writes VICE's display palette for a VICE configuration and `--vicii-model`, as `--render` takes them.
private struct PaletteCommand {
    let outputURL: URL
    let settings: VICESettings

    init(arguments: [String]) throws {
        guard let outputPath = arguments.first else {
            throw CLIError.missingPaletteOutput
        }
        guard !outputPath.hasPrefix("-") else {
            throw CLIError.missingPaletteOutput
        }

        var configurationURL: URL?
        var viciiModel: VICIIModel?
        var index = 1
        func value(for option: String) throws -> String {
            index += 1
            guard index < arguments.count else { throw CLIError.missingOptionValue(option) }
            return arguments[index]
        }
        while index < arguments.count {
            let argument = arguments[index]
            switch argument {
            case "--config":
                configurationURL = resolvedURL(for: try value(for: "config"))
            case "--vicii-model":
                let argument = try value(for: "vicii-model")
                guard let model = VICIIModel(configurationValue: argument) else {
                    throw CLIError.invalidVICIIModel(argument)
                }
                viciiModel = model
            default:
                if argument.hasPrefix("--config=") {
                    let path = String(argument.dropFirst("--config=".count))
                    guard !path.isEmpty else { throw CLIError.missingOptionValue("config") }
                    configurationURL = resolvedURL(for: path)
                } else {
                    throw CLIError.unknownOption(argument)
                }
            }
            index += 1
        }

        var settings = try configurationURL.map(loadVICESettings) ?? .default
        if let viciiModel {
            settings.model = viciiModel
        }
        self.settings = settings
        outputURL = resolvedURL(for: outputPath)
        try FileManager.default.createDirectory(at: outputURL.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
    }
}

private struct RenderCommand {
    let inputURL: URL
    let outputPath: String?
    let outputMode: OutputMode

    init(arguments: [String]) throws {
        var renderScale: RenderScale?
        var renderer: RendererChoice?
        var configurationURL: URL?
        // Set by --curvature or --no-curvature; otherwise CRT-Geom Deluxe's default, flat.
        var curvature: Bool?
        var usesSquarePixels = false
        var kind: PictureKind?
        var usesFullColor = false
        var deluxeColors: [CRTGeomDeluxeSettings.Setting: Double] = [:]
        var viciiModel: VICIIModel?
        var pixelAspect: CRTPixelAspect?
        var positionalArguments: [String] = []
        var index = 0

        while index < arguments.count {
            let argument = arguments[index]

            if argument == "--help" || argument == "-h" {
                throw CLIError.helpRequested
            } else if argument == "--render" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingOptionValue("render")
                }
                renderScale = try RenderScale(argument: arguments[index])
            } else if argument.hasPrefix("--render=") {
                let value = String(argument.dropFirst("--render=".count))
                renderScale = try RenderScale(argument: value)
            } else if argument == "--renderer" || argument.hasPrefix("--renderer=") {
                let value: String
                if argument == "--renderer" {
                    index += 1
                    guard index < arguments.count else { throw CLIError.missingOptionValue("renderer") }
                    value = arguments[index]
                } else {
                    value = String(argument.dropFirst("--renderer=".count))
                }
                guard let choice = RendererChoice(rawValue: value.lowercased()) else {
                    throw CLIError.invalidRenderer(value)
                }
                renderer = choice
            } else if argument == "--kind" || argument.hasPrefix("--kind=") {
                let value: String
                if argument == "--kind" {
                    index += 1
                    guard index < arguments.count else { throw CLIError.missingOptionValue("kind") }
                    value = arguments[index]
                } else {
                    value = String(argument.dropFirst("--kind=".count))
                }
                guard let choice = PictureKind(rawValue: value.lowercased()) else {
                    throw CLIError.invalidKind(value)
                }
                kind = choice
            } else if argument == "--curvature" {
                curvature = true
            } else if argument == "--no-curvature" {
                curvature = false
            } else if argument == "--config" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingOptionValue("config")
                }
                configurationURL = resolvedURL(for: arguments[index])
            } else if argument.hasPrefix("--config=") {
                let value = String(argument.dropFirst("--config=".count))
                guard !value.isEmpty else {
                    throw CLIError.missingOptionValue("config")
                }
                configurationURL = resolvedURL(for: value)
            } else if argument == "--vicii-model" {
                index += 1
                guard index < arguments.count else {
                    throw CLIError.missingOptionValue("vicii-model")
                }
                guard let model = VICIIModel(configurationValue: arguments[index]) else {
                    throw CLIError.invalidVICIIModel(arguments[index])
                }
                viciiModel = model
            } else if argument == "--pixel-aspect" || argument.hasPrefix("--pixel-aspect=") {
                let value: String
                if argument == "--pixel-aspect" {
                    index += 1
                    guard index < arguments.count else { throw CLIError.missingOptionValue("pixel-aspect") }
                    value = arguments[index]
                } else {
                    value = String(argument.dropFirst("--pixel-aspect=".count))
                }
                guard let aspect = CRTPixelAspect.presets.first(where: { $0.name == value.lowercased() })?.aspect
                        ?? Float(value).flatMap(CRTPixelAspect.init) else {
                    throw CLIError.invalidPixelAspect(value)
                }
                pixelAspect = aspect
            } else if argument == "--square-pixels" {
                usesSquarePixels = true
            } else if argument == "--full-color" {
                usesFullColor = true
            } else if let option = crtGeomDeluxeColorOptions.first(where: {
                argument == "--\($0.name)" || argument.hasPrefix("--\($0.name)=")
            }) {
                let value: String
                if argument == "--\(option.name)" {
                    index += 1
                    guard index < arguments.count else { throw CLIError.missingOptionValue(option.name) }
                    value = arguments[index]
                } else {
                    value = String(argument.dropFirst("--\(option.name)=".count))
                }
                guard let number = Double(value), option.setting.range.contains(number) else {
                    throw CLIError.invalidCRTGeomDeluxeValue(option: option.name, value: value,
                                                             range: option.setting.range)
                }
                deluxeColors[option.setting] = number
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

        if usesFullColor {
            guard kind != .c64 else { throw CLIError.fullColorRequiresRGB }
            kind = .rgb
        }

        let resolvedOutputMode: OutputMode
        if let renderScale {
            // A renderer's own options choose it, as --renderer does.
            let usesVICEOptions = configurationURL != nil || viciiModel != nil
            let usesDeluxeOptions = curvature != nil || !deluxeColors.isEmpty
            if usesVICEOptions && usesDeluxeOptions {
                throw CLIError.conflictingRendererOptions
            }
            if usesVICEOptions {
                guard renderer != .crtGeomDeluxe else { throw CLIError.viceOptionsRequireVICE }
                renderer = .vice
            }
            if usesDeluxeOptions {
                guard renderer != .vice else { throw CLIError.curvatureRequiresCRTGeomDeluxe }
                renderer = .crtGeomDeluxe
            }
            var deluxe = CRTGeomDeluxeSettings.default
            deluxe.curvature = curvature ?? deluxe.curvature
            for (setting, value) in deluxeColors {
                deluxe[setting] = value
            }
            var settings = try configurationURL.map(loadVICESettings) ?? .default
            if let viciiModel {
                settings.model = viciiModel
            }
            resolvedOutputMode = .render(RenderOptions(scale: renderScale,
                                                       squarePixels: usesSquarePixels,
                                                       kind: kind,
                                                       usesFullColor: usesFullColor,
                                                       pixelAspect: pixelAspect,
                                                       renderer: renderer,
                                                       vice: settings,
                                                       configurationURL: configurationURL,
                                                       deluxe: deluxe))
        } else {
            guard configurationURL == nil else {
                throw CLIError.configurationRequiresRender
            }
            guard !usesSquarePixels, kind == nil, viciiModel == nil, renderer == nil, curvature == nil,
                  pixelAspect == nil, deluxeColors.isEmpty else {
                throw CLIError.renderOptionsRequireRender
            }
            resolvedOutputMode = .indexedPNG
        }
        inputURL = resolvedURL(for: firstArgument)
        outputPath = positionalArguments.dropFirst().first
        outputMode = resolvedOutputMode
    }
}

private enum OutputMode {
    case indexedPNG
    case render(RenderOptions)
}

private struct RenderOptions {
    let scale: RenderScale
    let squarePixels: Bool
    /// What the picture is, from --kind or --full-color; nil decides by its colors.
    let kind: PictureKind?
    /// Whether --full-color chose the kind, which the report names.
    let usesFullColor: Bool
    /// A picture in its own colors' pixel aspect; nil is square.
    let pixelAspect: CRTPixelAspect?
    /// Chosen by --renderer or by a renderer's own options. Without either, the picture's default renderer draws it.
    let renderer: RendererChoice?
    let vice: VICESettings
    let configurationURL: URL?
    let deluxe: CRTGeomDeluxeSettings

    func defaultSuffix(for renderer: RendererChoice) -> String {
        let curved = renderer == .crtGeomDeluxe && deluxe.curvature ? "-curved" : ""
        return "\(renderer.rawValue)\(curved)-\(scale.label)"
    }
}

/// CRT-Geom Deluxe's color sliders, under the names of <crt-monitor>'s attributes, in MAME's units. Computed: a stored
/// global declared below main.swift's top-level code is not yet initialized when that code runs.
private var crtGeomDeluxeColorOptions: [(name: String, setting: CRTGeomDeluxeSettings.Setting)] {
    [("crt-geom-deluxe-brightness", .brightness),
     ("crt-geom-deluxe-contrast", .contrast),
     ("crt-geom-deluxe-saturation", .saturation)]
}

private enum PictureKind: String {
    case c64
    case rgb
}

private enum RendererChoice: String {
    case vice
    case crtGeomDeluxe = "crt-geom-deluxe"

    init(_ renderer: CRTRenderer) {
        switch renderer {
        case .vice: self = .vice
        case .crtGeomDeluxe: self = .crtGeomDeluxe
        }
    }

    var name: String {
        switch self {
        case .vice: "VICE"
        case .crtGeomDeluxe: "CRT-Geom Deluxe (MAME 0.289 preset)"
        }
    }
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

    var presentationOutput: CRTDisplayOutput {
        switch self {
        case .two:
            return .presentation2x
        case .three:
            return .presentation3x
        }
    }

    var squarePixelOutput: CRTDisplayOutput {
        .squarePixels(scale: factor)
    }

    var factor: Int {
        switch self {
        case .two:
            return 2
        case .three:
            return 3
        }
    }

    var label: String { "\(factor)x" }
}

private struct RGBAImage {
    let width: Int
    let height: Int
    let rgba: [UInt8]
}

private func resolvedURL(for path: String) -> URL {
    if path.hasPrefix("/") {
        return URL(fileURLWithPath: path).standardizedFileURL
    }

    return URL(fileURLWithPath: path,
               relativeTo: URL(fileURLWithPath: FileManager.default.currentDirectoryPath)).standardizedFileURL
}

private func loadVICESettings(_ configurationURL: URL) throws -> VICESettings {
    let data: Data
    do {
        data = try Data(contentsOf: configurationURL)
    } catch {
        throw CLIError.couldNotReadConfiguration(configurationURL.path)
    }

    do {
        return try JSONDecoder().decode(VICEConfiguration.self, from: data).settings()
    } catch let error as VICEConfigurationError {
        throw CLIError.invalidConfiguration(path: configurationURL.path, reason: error.description)
    } catch {
        throw CLIError.invalidConfiguration(path: configurationURL.path, reason: error.localizedDescription)
    }
}

private func resolvedOutputURL(inputURL: URL, outputPath: String?, defaultSuffix: String) throws -> URL {
    let path = outputPath ?? "\(inputURL.deletingPathExtension().lastPathComponent)-\(defaultSuffix).png"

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
    let (pixelCount, pixelOverflow) = width.multipliedReportingOverflow(by: height)
    let (byteCount, byteOverflow) = pixelCount.multipliedReportingOverflow(by: 4)
    guard !pixelOverflow, !byteOverflow else {
        throw C64ImagePreparationError.dimensionOverflow(width: width, height: height)
    }
    var rgba = [UInt8](repeating: 0, count: byteCount)
    let bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue

    try rgba.withUnsafeMutableBytes { pixels in
        guard let context = CGContext(data: pixels.baseAddress,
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
    }

    return RGBAImage(width: width, height: height, rgba: rgba)
}

private func loadC64Input(at url: URL) throws -> (image: C64IndexedImage, transparentPixels: [Bool]) {
    let sourceImage = try loadRGBAImage(at: url)
    let (image, importKind) = try indexedImage(from: C64ImageImportAnalyzer.analyze(rgba: sourceImage.rgba,
                                                                                    width: sourceImage.width,
                                                                                    height: sourceImage.height))
    print("input file: \(url.path)")
    print("crtdisplaykit")
    print("import: \(importKind)")
    print("input: \(image.width)x\(image.height) indexed C64 pixels")
    return (image, transparentPixelMask(from: sourceImage))
}

private func indexedImage(from analysis: C64ImageImportAnalysis) throws -> (image: C64IndexedImage, kind: String) {
    switch analysis {
    case .alreadyCanonical(let indexedImage):
        return (indexedImage, "already canonical")
    case .needsMapping(let proposal):
        return (try proposal.acceptedImage(), "mapped automatically")
    }
}

private func transparentPixelMask(from sourceImage: RGBAImage) -> [Bool] {
    stride(from: 3, to: sourceImage.rgba.count, by: 4).map { sourceImage.rgba[$0] == 0 }
}

/// Whether an output path names a PAM, which the tool writes instead of a PNG.
private func isPAM(_ url: URL) -> Bool {
    url.pathExtension.lowercased() == "pam"
}

/// A Netpbm PAM: a text header, then 8-bit samples, the top row first, uncompressed, so that a program can read the
/// pixels without a PNG decoder.
private func pamData(width: Int, height: Int, depth: Int, tupleType: String, samples: [UInt8]) -> Data {
    var data = Data("P7\nWIDTH \(width)\nHEIGHT \(height)\nDEPTH \(depth)\nMAXVAL 255\nTUPLTYPE \(tupleType)\nENDHDR\n".utf8)
    data.append(contentsOf: samples)
    return data
}

private func writeOutputData(_ data: Data, to url: URL) throws {
    do {
        try data.write(to: url, options: .atomic)
    } catch {
        throw isPAM(url) ? CLIError.couldNotWritePAM(url.path) : CLIError.couldNotWritePNG(url.path)
    }
}

/// Rendered pixels as an RGBA PAM, or as a PNG tagged with the color space.
private func writeRendered(_ image: CRTRenderedImage, to url: URL,
                           colorSpace: CGColorSpace = CGColorSpaceCreateDeviceRGB()) throws {
    if isPAM(url) {
        try writeOutputData(pamData(width: image.width, height: image.height, depth: 4, tupleType: "RGB_ALPHA",
                                    samples: image.rgba),
                            to: url)
    } else {
        try writeRenderedPNG(image, to: url, colorSpace: colorSpace)
    }
}

private func writeRenderedPNG(_ image: CRTRenderedImage, to url: URL, colorSpace: CGColorSpace) throws {
    guard let provider = CGDataProvider(data: Data(image.rgba) as CFData),
          let cgImage = CGImage(width: image.width,
                                height: image.height,
                                bitsPerComponent: 8,
                                bitsPerPixel: 32,
                                bytesPerRow: image.width * 4,
                                space: colorSpace,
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
      crtdisplaykit input.png [output.png]
      crtdisplaykit --render 2x|3x [render options] input.png [output.png]
      crtdisplaykit --palette output.png [--config settings.json] [--vicii-model model]
      crtdisplaykit config
      crtdisplaykit --version
      crtdisplaykit --help

    Without --render, crtdisplaykit writes a canonical indexed PNG of C64 art.
    If output.png is omitted, the output is <input>-c64-indexed.png.

    --render draws a picture through a CRT renderer: VICE for C64 art and
    CRT-Geom Deluxe for anything else, unless --renderer chooses. 2x and 3x
    keep the picture's pixel aspect; --square-pixels writes square pixels
    instead. VICE reproduces VICE 3.10's PAL CRT emulation: for C64 art, 2x
    is VICE's window at double size and 3x the same frame scaled up as VICE
    shows it, with true aspect. Its settings use VICE's resource scales from
    a VICE JSON configuration (crtdisplaykit config) and --vicii-model.
    CRT-Geom Deluxe draws MAME 0.289's CRT-Geom Deluxe preset in the same
    sizes. Images render as they are, without added borders, and C64 art
    must be opaque.

    --kind says what the picture is: c64 maps it to the C64's color indices,
    whatever its colors, and rgb renders its own colors over black, with
    square pixels or the pixels --pixel-aspect describes. Without it, a
    picture is C64 art when it has at most 16 colors, no partial
    transparency, and C64 colors, each within 22 (CIEDE2000) of the C64
    color it maps to. Indexed export always maps the picture. VICE reads a
    picture's own colors as colors of the canonical palette's space, so its
    settings move them as they move the C64's colors; the VIC-II model does
    not apply to them. If output.png is omitted, the output is
    <input>-<renderer>-<scale>.png, with -curved before the scale when
    curvature is on.

    Indexed output uses the frozen VICE 3.10 8565 factory palette (125% color
    and contrast), independent of display settings.
    --palette writes VICE's colors without CRT effects as a PNG, 16x20 pixels
    per color, for the same configuration and model as --render.

    An output path ending in .pam writes a Netpbm PAM instead of a PNG, with
    the same pixels uncompressed: RGBA for renders and palettes, and one
    sample per pixel for indexed output, its canonical index, or 16 where
    the pixel is transparent.

    Options:
      --render 2x|3x
          Write a 2x or 3x CRT-filtered PNG.
      --renderer vice|crt-geom-deluxe
          Choose the renderer (default vice for C64 art, crt-geom-deluxe
          otherwise). --config and --vicii-model choose VICE, and
          --curvature, --no-curvature, and --crt-geom-deluxe-* choose
          CRT-Geom Deluxe.
      --kind c64|rgb
          Render the picture as C64 art or in its own colors, instead of
          deciding by its colors. C64 art has at most 16 colors.
      --pixel-aspect square|c64|amiga-pal|amiga-ntsc|snes|mega-drive|neo-geo|vga|<n>
          The pixel aspect (width over height) of a picture in its own
          colors, for 2x and 3x (default square). C64 art always uses the
          C64's PAL aspect.
      --full-color
          The same as --kind rgb.
      --curvature
          Draw CRT-Geom Deluxe's picture on a curved tube with rounded
          corners, as MAME's preset does.
      --no-curvature
          Draw CRT-Geom Deluxe's picture flat (default).
      --crt-geom-deluxe-brightness 0.1-2
      --crt-geom-deluxe-contrast 0.1-2
      --crt-geom-deluxe-saturation 0-4
          MAME's Screen Brightness, Screen Contrast, and Color Saturation
          for CRT-Geom Deluxe (default 1, which leaves the colors as they
          are).
      --palette output.png
          Write the 16-color display palette as a PNG.
      --config settings.json
          Use a VICE JSON configuration with --render or --palette.
      --vicii-model 6569r1|6569|8565
          Select the VIC-II model (default 8565), overriding the configuration.
      --square-pixels
          Render square pixels instead of the picture's pixel aspect.
      config
          Print the versioned default VICE configuration to standard output.

    """
    fileHandle.write(Data(usage.utf8))
}

enum CLIError: Error, CustomStringConvertible {
    case helpRequested
    case missingInput
    case tooManyArguments
    case missingPaletteOutput
    case missingOptionValue(String)
    case invalidScale(String)
    case unknownOption(String)
    case configurationRequiresRender
    case renderOptionsRequireRender
    case invalidRenderer(String)
    case invalidKind(String)
    case fullColorRequiresRGB
    case invalidPixelAspect(String)
    case pixelAspectRequiresRGB
    case conflictingRendererOptions
    case curvatureRequiresCRTGeomDeluxe
    case viceOptionsRequireVICE
    case invalidCRTGeomDeluxeValue(option: String, value: String, range: ClosedRange<Double>)
    case configDoesNotAcceptArguments
    case invalidVICIIModel(String)
    case cannotRenderTransparentImage
    case couldNotReadConfiguration(String)
    case invalidConfiguration(path: String, reason: String)
    case couldNotDecodePNG(String)
    case couldNotCreateBitmapContext
    case couldNotCreateCGImage
    case couldNotCreateImageDestination(String)
    case couldNotWritePNG(String)
    case couldNotWritePAM(String)

    var description: String {
        switch self {
        case .helpRequested:
            return "help requested"
        case .missingInput:
            return "missing input path"
        case .tooManyArguments:
            return "too many arguments"
        case .missingPaletteOutput:
            return "--palette requires an output PNG"
        case .missingOptionValue(let option):
            return "missing value for --\(option)"
        case .invalidScale(let value):
            return "invalid scale \(value); expected 2 or 3"
        case .unknownOption(let option):
            return "unknown option \(option)"
        case .configurationRequiresRender:
            return "--config requires --render 2x or --render 3x"
        case .renderOptionsRequireRender:
            return "render options require --render 2x or --render 3x"
        case .invalidRenderer(let value):
            return "invalid renderer \(value); expected vice or crt-geom-deluxe"
        case .invalidKind(let value):
            return "invalid kind \(value); expected c64 or rgb"
        case .fullColorRequiresRGB:
            return "--full-color is --kind rgb and does not go with --kind c64"
        case .invalidPixelAspect(let value):
            let names = CRTPixelAspect.presets.map(\.name).joined(separator: ", ")
            return "invalid pixel aspect \(value); expected \(names), or a number from 0.25 to 4"
        case .pixelAspectRequiresRGB:
            return "--pixel-aspect applies to pictures in their own colors; C64 art uses the C64's PAL aspect unless --kind rgb is given"
        case .conflictingRendererOptions:
            return "--curvature, --no-curvature, and --crt-geom-deluxe-* are CRT-Geom Deluxe options; --config and --vicii-model are VICE options"
        case .curvatureRequiresCRTGeomDeluxe:
            return "--curvature, --no-curvature, and --crt-geom-deluxe-* require --renderer crt-geom-deluxe"
        case .viceOptionsRequireVICE:
            return "--config and --vicii-model require --renderer vice"
        case .invalidCRTGeomDeluxeValue(let option, let value, let range):
            let bounds = [range.lowerBound, range.upperBound].map { $0 == $0.rounded() ? String(Int($0)) : String($0) }
            return "invalid --\(option) \(value); expected a number from \(bounds[0]) to \(bounds[1])"
        case .configDoesNotAcceptArguments:
            return "config does not accept arguments"
        case .invalidVICIIModel(let value):
            return "invalid VIC-II model \(value); expected 6569r1, 6569, or 8565"
        case .cannotRenderTransparentImage:
            return "cannot render an image with transparency; use default indexed PNG output"
        case .couldNotReadConfiguration(let path):
            return "could not read configuration at \(path)"
        case .invalidConfiguration(let path, let reason):
            return "invalid configuration at \(path): \(reason)"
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
        case .couldNotWritePAM(let path):
            return "could not write PAM at \(path)"
        }
    }

    var exitCode: Int32 {
        switch self {
        case .missingInput,
             .tooManyArguments,
             .missingPaletteOutput,
             .missingOptionValue,
             .invalidScale,
             .unknownOption,
             .configurationRequiresRender,
             .renderOptionsRequireRender,
             .invalidRenderer,
             .invalidKind,
             .fullColorRequiresRGB,
             .invalidPixelAspect,
             .conflictingRendererOptions,
             .curvatureRequiresCRTGeomDeluxe,
             .viceOptionsRequireVICE,
             .invalidCRTGeomDeluxeValue,
             .configDoesNotAcceptArguments,
             .invalidVICIIModel:
            return 64
        case .helpRequested,
             .pixelAspectRequiresRGB,
             .couldNotDecodePNG,
             .cannotRenderTransparentImage,
             .couldNotReadConfiguration,
             .invalidConfiguration,
             .couldNotCreateBitmapContext,
             .couldNotCreateCGImage,
             .couldNotCreateImageDestination,
             .couldNotWritePNG,
             .couldNotWritePAM:
            return 1
        }
    }
}
