@testable import CRTDisplayKit
import CoreGraphics
import Foundation
import ImageIO
import XCTest

/// `Resources/VICE/stage-vectors.json` pins the VICE renderer's intermediate values for the C++ renderer under `Cpp/`:
/// the color model's line colors, pictures as the renderer receives them, each case's shader parameters and tables,
/// each presentation's bicubic taps, and SHA-256 hashes of `VICERenderer`'s double-size frame and presented outputs.
/// The C++ renderers must reproduce all of them exactly. The pictures include `renderer-vectors.json`'s, imported as
/// the Swift renderer receives them, so that a renderer without the import can render that file's outputs.
///
/// Set `CRTDISPLAYKIT_WRITE_VECTORS` to the repository's path to write the file again, only for an intentional,
/// reviewed change to the Swift renderer.
final class VICEStageVectorTests: XCTestCase {
    private let resources = Bundle.module.resourceURL!.appendingPathComponent("Resources")

    func testVectorsMatchTheRenderer() throws {
        let stored = try JSONDecoder().decode(Vectors.self, from: Data(contentsOf: resources
            .appendingPathComponent("VICE/stage-vectors.json")))
        let expected = try vectors()
        XCTAssertEqual(stored.description, expected.description)
        XCTAssertEqual(stored.colorModel, expected.colorModel)
        XCTAssertEqual(stored.images.keys.sorted(), expected.images.keys.sorted())
        for (name, image) in expected.images {
            XCTAssertEqual(stored.images[name], image, name)
        }
        XCTAssertEqual(stored.conformance, expected.conformance)
        XCTAssertEqual(stored.cases.map(\.label), expected.cases.map(\.label))
        for (stored, expected) in zip(stored.cases, expected.cases) {
            XCTAssertEqual(stored, expected, stored.label)
        }
    }

    func testWriteVectors() throws {
        guard let repository = ProcessInfo.processInfo.environment["CRTDISPLAYKIT_WRITE_VECTORS"] else {
            throw XCTSkip("Set CRTDISPLAYKIT_WRITE_VECTORS to the repository's path to write the vectors.")
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        try encoder.encode(try vectors()).write(to: URL(fileURLWithPath: repository)
            .appendingPathComponent("Tests/CRTDisplayKitTests/Resources/VICE/stage-vectors.json"))
    }

    // MARK: The vectors

    private func vectors() throws -> Vectors {
        let rendererImages = try JSONDecoder().decode(RendererImages.self, from: Data(contentsOf: resources
            .appendingPathComponent("VICE/renderer-vectors.json"))).images
        var pictures: [String: CRTPicture] = [
            "c64-40x25": .c64(try indexedImage("CRTGeomDeluxe/c64-40x25.png")),
            "one-column": .c64(C64IndexedImage(width: 1, height: 3, indices: [1, 7, 14])),
            "rgb-40x25": .rgb(try rgbImage("CRTGeomDeluxe/rgb-40x25.png", pixelAspect: .square)),
        ]
        for (name, path) in rendererImages {
            pictures[name] = .c64(try VICEConformance.importImage(resources.appendingPathComponent(path)))
        }
        var stress = VICEConformance.stress
        stress.uOnlyDelayLine = true
        var oldPAL = stress
        oldPAL.model = .mos6569R1
        var poc = VICEConformance.firstProofOfConcept
        poc.model = .mos6569
        let cases: [(String, String, CRTPixelAspect, VICESettings, [(CRTDisplayOutput, Int)])] = [
            ("c64-40x25 default", "c64-40x25", .c64PAL, .default,
             [(.presentation2x, 1), (.presentation3x, 1), (.presentation2x, 2), (.squarePixels(scale: 3), 1)]),
            ("c64-40x25 6569R1 stress u-only", "c64-40x25", .c64PAL, oldPAL, [(.presentation3x, 1)]),
            ("one column default", "one-column", .c64PAL, .default, [(.presentation2x, 1)]),
            ("strikeforce 6569 poc", "strikeforce", .c64PAL, poc, [(.presentation2x, 1)]),
            ("rgb-40x25 square default", "rgb-40x25", .square, .default, [(.presentation3x, 1), (.presentation2x, 2)]),
            ("rgb-40x25 snes stress u-only", "rgb-40x25", .snes, stress, [(.presentation2x, 1), (.presentation3x, 2)]),
        ]
        return Vectors(
            description: "Intermediate values of the Swift VICE renderer that the C++ renderers must reproduce exactly. "
                + "colorModel holds each VIC-II model's line colors in index order as [y, p, q]. An image's pixels are "
                + "its C64 indices, one byte each, or its premultiplied RGBA, in base64; the images of "
                + "renderer-vectors.json are imported as the Swift renderer receives them. A case renders an image at "
                + "a pixel aspect, which C64 art ignores. tables is the channel and frame stages' table block: the "
                + "side, center, evenU, evenV, oddU and oddV tables as 16 little-endian int32 each, then the 768 "
                + "picture bytes over channel values -256...511 and the 1536 between-line bytes over sums "
                + "-512...1023, in base64. fullColor is the full-color channel stage's parameters. A presentation's "
                + "taps are four texel indices, little-endian int32, and four weights, little-endian float32, per "
                + "device column or row inside the image, in base64. conformance holds the renderer's double-size "
                + "frames of VICE's conformance vectors; the random frame is 384x272 from raster line 16, its indices "
                + "(s >> 16) % 16 for s = (1103515245 s + 12345) % 2^31 starting from s = 12345. Hashes are SHA-256 of "
                + "RGBA bytes; pixels outside the image are transparent black.",
            colorModel: Dictionary(uniqueKeysWithValues: VICIIModel.allCases.map { model in
                (model.rawValue, ColorModel(even: VICEColorModel.evenLine(model).map { [$0.y, $0.p, $0.q] },
                                            odd: VICEColorModel.oddLine(model).map { [$0.y, $0.p, $0.q] }))
            }),
            images: pictures.mapValues(Image.init),
            conformance: VICEConformance.all.map { vector in
                var settings = vector.settings.settings
                settings.uOnlyDelayLine = vector.uOnly
                settings.model = vector.model
                return Conformance(frame: vector.frame == .random ? "random" : "strikeforce",
                                   settings: Settings(settings), sha256: vector.outputHash)
            },
            cases: try cases.map { label, image, pixelAspect, settings, outputs in
                var picture = try XCTUnwrap(pictures[image])
                if case .rgb(var rgb) = picture {
                    rgb.pixelAspect = pixelAspect
                    picture = .rgb(rgb)
                }
                return try stageCase(label: label, image: image, picture: picture, settings: settings,
                                     outputs: outputs)
            })
    }

    private func stageCase(label: String, image: String, picture: CRTPicture, settings: VICESettings,
                           outputs: [(CRTDisplayOutput, Int)]) throws -> Case {
        let tables = VICETables(settings: settings)
        var tableBytes = [UInt8]()
        for table in [tables.side, tables.center, tables.evenU, tables.evenV, tables.oddU, tables.oddV] {
            tableBytes += Self.bytes(table.map { UInt32(bitPattern: $0) })
        }
        tableBytes += tables.picture + tables.between
        let renderer = VICERenderer()
        let frame = try renderer.renderFrame(picture, settings: settings)
        XCTAssertEqual([frame.width, frame.height], [2 * picture.width, 2 * picture.height], label)
        return Case(
            label: label, image: image, pixelAspect: picture.pixelAspect.value, settings: Settings(settings),
            firstRasterLine: VICEFrame.firstRasterLine(width: picture.width, height: picture.height),
            oddLineGain: tables.oddLineGain, uOnlyDelayLine: settings.uOnlyDelayLine,
            tables: Data(tableBytes).base64EncodedString(), fullColor: FullColor(tables),
            frameSHA256: VICEConformance.sha256(frame.rgba),
            presentations: try outputs.map { output, deviceScale in
                try presentation(picture, settings: settings, output: output, deviceScale: deviceScale)
            })
    }

    /// The taps and output of one presentation, computed as `VICEMetalRenderer` computes them.
    private func presentation(_ picture: CRTPicture, settings: VICESettings, output: CRTDisplayOutput,
                              deviceScale: Int) throws -> Presentation {
        let pixelAspect = picture.pixelAspect
        let mode = try VICERenderer.presentation(for: output, pixelAspect: pixelAspect, deviceScale: deviceScale)
        XCTAssertTrue(mode.presents, "The frame itself is the case's frame")
        let window = try VICERenderer.renderedSize(for: output, width: picture.width, height: picture.height,
                                                   pixelAspect: pixelAspect)
        let view = VICEView(width: window.width, height: window.height, scale: deviceScale)
        let frameWidth = 2 * picture.width
        let frameHeight = 2 * picture.height
        let geometry = try XCTUnwrap(VICEPresentationGeometry(textureWidth: frameWidth, textureHeight: frameHeight,
                                                              view: view, aspectMode: mode.aspectMode,
                                                              pixelAspect: pixelAspect))
        let columns = VICEPresentation.Taps(coordinates: geometry.columns.map(geometry.textureX(column:)),
                                            texels: frameWidth)
        let rows = VICEPresentation.Taps(coordinates: geometry.rows.map(geometry.textureY(row:)),
                                         texels: frameHeight)
        let rendered = try VICERenderer().render(picture, settings: settings, output: output,
                                                 deviceScale: deviceScale)
        XCTAssertEqual([rendered.width, rendered.height], [view.deviceWidth, view.deviceHeight])
        return Presentation(
            output: Self.outputNames[output]!, deviceScale: deviceScale, width: rendered.width,
            height: rendered.height, firstColumn: geometry.columns.lowerBound, columnCount: geometry.columns.count,
            firstRow: geometry.rows.lowerBound, rowCount: geometry.rows.count, columnTaps: Taps(columns),
            rowTaps: Taps(rows), sha256: VICEConformance.sha256(rendered.rgba))
    }

    private static let outputNames: [CRTDisplayOutput: String] = [
        .presentation2x: "presentation2x", .presentation3x: "presentation3x",
        .squarePixels(scale: 2): "square2x", .squarePixels(scale: 3): "square3x",
    ]

    fileprivate static func bytes(_ values: [UInt32]) -> [UInt8] {
        values.flatMap { value in (0..<4).map { UInt8(truncatingIfNeeded: value >> (8 * $0)) } }
    }

    // MARK: Images

    /// The PNG's own bytes, opaque.
    private func rgbImage(_ path: String, pixelAspect: CRTPixelAspect) throws -> CRTRGBImage {
        let raw = try rawRGBA(path)
        return try CRTRGBImage(width: raw.width, height: raw.height, rgba: raw.rgba, pixelAspect: pixelAspect)
    }

    /// A picture in canonical colors as their indices.
    private func indexedImage(_ path: String) throws -> C64IndexedImage {
        let raw = try rawRGBA(path)
        let palette = C64ImageImportAnalyzer.canonicalPalette
        let indices = try stride(from: 0, to: raw.rgba.count, by: 4).map { offset in
            let color = C64RGBColor(r: raw.rgba[offset], g: raw.rgba[offset + 1], b: raw.rgba[offset + 2])
            return UInt8(try XCTUnwrap(palette.firstIndex(of: color), "\(path) is not in canonical colors"))
        }
        return C64IndexedImage(width: raw.width, height: raw.height, indices: indices)
    }

    private func rawRGBA(_ path: String) throws -> (width: Int, height: Int, rgba: [UInt8]) {
        let data = try Data(contentsOf: resources.appendingPathComponent(path))
        let source = try XCTUnwrap(CGImageSourceCreateWithData(data as CFData, nil))
        let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil))
        let bytes = try XCTUnwrap(image.dataProvider?.data as Data?)
        let channels = image.bitsPerPixel / 8
        XCTAssertEqual(image.bitsPerComponent, 8)
        XCTAssertTrue([3, 4].contains(channels))
        var rgba = [UInt8]()
        rgba.reserveCapacity(image.width * image.height * 4)
        for y in 0..<image.height {
            for x in 0..<image.width {
                let offset = y * image.bytesPerRow + x * channels
                rgba += [bytes[offset], bytes[offset + 1], bytes[offset + 2], 255]
            }
        }
        return (image.width, image.height, rgba)
    }
}

// MARK: The file's shape

private struct Vectors: Codable, Equatable {
    let description: String
    let colorModel: [String: ColorModel]
    let images: [String: Image]
    let conformance: [Conformance]
    let cases: [Case]
}

/// A frame of the random sequence, or an image's name, at settings.
private struct Conformance: Codable, Equatable {
    let frame: String
    let settings: Settings
    let sha256: String
}

private struct RendererImages: Decodable {
    let images: [String: String]
}

/// Line colors as [y, p, q].
private struct ColorModel: Codable, Equatable {
    let even: [[Float]]
    let odd: [[Float]]
}

private struct Image: Codable, Equatable {
    let width: Int
    let height: Int
    /// "indices" or "rgba".
    let input: String
    let pixels: String

    init(_ picture: CRTPicture) {
        width = picture.width
        height = picture.height
        switch picture {
        case .c64(let image):
            input = "indices"
            pixels = Data(image.indices).base64EncodedString()
        case .rgb(let image):
            input = "rgba"
            pixels = Data(image.rgba).base64EncodedString()
        }
    }
}

private struct Case: Codable, Equatable {
    let label: String
    let image: String
    let pixelAspect: Float
    let settings: Settings
    let firstRasterLine: Int
    let oddLineGain: Int32
    let uOnlyDelayLine: Bool
    let tables: String
    let fullColor: FullColor
    let frameSHA256: String
    let presentations: [Presentation]
}

/// VICE resource integers.
private struct Settings: Codable, Equatable {
    let brightness, contrast, saturation, tint, gamma, blur, scanlineShade, oddLinePhase, oddLineOffset: Int
    let uOnlyDelayLine: Bool
    let model: String

    init(_ settings: VICESettings) {
        brightness = settings.brightness
        contrast = settings.contrast
        saturation = settings.saturation
        tint = settings.tint
        gamma = settings.gamma
        blur = settings.blur
        scanlineShade = settings.scanlineShade
        oddLinePhase = settings.oddLinePhase
        oddLineOffset = settings.oddLineOffset
        uOnlyDelayLine = settings.uOnlyDelayLine
        model = settings.model.rawValue
    }
}

private struct FullColor: Codable, Equatable {
    let yR, yG, yB, pR, pG, pB, qR, qG, qB, chromaScale, tint: Float
    let sideWeight, centerWeight: Int32

    init(_ tables: VICETables) {
        let k = VICEFullColor.coefficients
        yR = k.yR
        yG = k.yG
        yB = k.yB
        pR = k.pR
        pG = k.pG
        pB = k.pB
        qR = k.qR
        qG = k.qG
        qB = k.qB
        chromaScale = tables.chromaScale
        tint = Float(tables.tint)
        sideWeight = tables.sideWeight
        centerWeight = tables.centerWeight
    }
}

private struct Presentation: Codable, Equatable {
    let output: String
    let deviceScale: Int
    let width: Int
    let height: Int
    let firstColumn: Int
    let columnCount: Int
    let firstRow: Int
    let rowCount: Int
    let columnTaps: Taps
    let rowTaps: Taps
    let sha256: String
}

private struct Taps: Codable, Equatable {
    let index: String
    let weight: String

    init(_ taps: VICEPresentation.Taps) {
        index = Data(VICEStageVectorTests.bytes(taps.index.map { UInt32(bitPattern: Int32($0)) }))
            .base64EncodedString()
        weight = Data(VICEStageVectorTests.bytes(taps.weight.map(\.bitPattern))).base64EncodedString()
    }
}
