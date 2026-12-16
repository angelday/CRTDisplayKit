@testable import CRTDisplayKit
import CoreGraphics
import CryptoKit
import Foundation
import ImageIO
import Metal
import XCTest

/// CRT-Geom Deluxe's agreement across its implementations. The CPU renderer is the reference; Metal, and in the
/// browser JavaScript and WebGL, must stay within `CRTGeomDeluxeTolerance` of it. `Resources/CRTGeomDeluxe/
/// renderer-vectors.json` pins the CPU renderer's outputs, which the JavaScript renderer's Node tests compare with the
/// same tolerance. `Resources/VICE/rgb-renderer-vectors.json` pins VICE's outputs for a picture in its own colors,
/// which the JavaScript renderer must reproduce exactly.
///
/// Set `CRTDISPLAYKIT_WRITE_VECTORS` to the repository's path to write both files again, only for an intentional,
/// reviewed change to the Swift renderers.
final class CRTGeomDeluxeVectorTests: XCTestCase {
    private let resources = Bundle.module.resourceURL!.appendingPathComponent("Resources")

    // MARK: The tolerance

    /// Every channel within 1 when the shader's nine sliders are at the preset, curved or flat; otherwise at most 0.1%
    /// of pixels more than 1 apart in some channel and a mean difference of at most 0.03 per channel. MAME's final pass
    /// sums the three scanlines nearest each pixel, so the picture steps where that window moves on by a row; with a wide
    /// beam the step is visible, and a pixel on it can land on either side of it on another processor.
    func testMetalStaysWithinTheToleranceOfTheCPU() throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for CRT-Geom Deluxe.")
        let metal = CRTMetalRenderer(device: device)
        let pictures: [(String, CRTPicture)] = [
            ("strikeforce", .c64(try importImage("VICE/TestImages/strikeforce-320x200.png"))),
            ("c64-40x25", .c64(try indexedImage("CRTGeomDeluxe/c64-40x25.png"))),
            ("rgb-40x25 snes", .rgb(try rgbImage("CRTGeomDeluxe/rgb-40x25.png", pixelAspect: .snes))),
            ("rgb-960x6", .rgb(try rgbImage("CRTGeomDeluxe/rgb-960x6.png", pixelAspect: .square))),
        ]
        let outputs: [(String, CRTDisplayOutput, Int)] = [
            ("2x", .presentation2x, 1), ("3x", .presentation3x, 1), ("square 2x", .squarePixels(scale: 2), 1),
            ("2x @2", .presentation2x, 2),
        ]
        var worst = CRTGeomDeluxeTolerance.Difference(maximum: 0, shareOverOne: 0, mean: 0)
        for (pictureName, picture) in pictures {
            for (settingsName, settings) in Self.settings {
                let renderer = CRTRenderer.crtGeomDeluxe(settings)
                for (outputName, output, deviceScale) in outputs {
                    let cpu = try renderer.render(picture, output: output, deviceScale: deviceScale)
                    let gpu = try metal.render(picture, renderer: renderer, output: output, deviceScale: deviceScale)
                    let label = "\(pictureName), \(settingsName), \(outputName)"
                    XCTAssertEqual([gpu.width, gpu.height], [cpu.width, cpu.height], label)
                    let difference = CRTGeomDeluxeTolerance.difference(cpu.rgba, gpu.rgba)
                    XCTAssertTrue(CRTGeomDeluxeTolerance.accepts(difference, settings: settings),
                                  "\(label): \(difference)")
                    worst = CRTGeomDeluxeTolerance.Difference(maximum: max(worst.maximum, difference.maximum),
                                                              shareOverOne: max(worst.shareOverOne, difference.shareOverOne),
                                                              mean: max(worst.mean, difference.mean))
                }
            }
        }
        print("CRT-Geom Deluxe Metal against the CPU, worst case: \(worst)")
    }

    func testTheToleranceTellsPresetsFromMovedSliders() {
        XCTAssertTrue(CRTGeomDeluxeTolerance.isShaderPreset(.default))
        XCTAssertTrue(CRTGeomDeluxeTolerance.isShaderPreset(CRTGeomDeluxeSettings(curvature: false, brightness: 1.5,
                                                                                  contrast: 0.5, saturation: 2)))
        XCTAssertFalse(CRTGeomDeluxeTolerance.isShaderPreset(CRTGeomDeluxeSettings(halation: 0.2)))
        let close = CRTGeomDeluxeTolerance.Difference(maximum: 1, shareOverOne: 0, mean: 0.01)
        let outlier = CRTGeomDeluxeTolerance.Difference(maximum: 26, shareOverOne: 0.0005, mean: 0.02)
        XCTAssertTrue(CRTGeomDeluxeTolerance.accepts(close, settings: .default))
        XCTAssertFalse(CRTGeomDeluxeTolerance.accepts(outlier, settings: .default))
        XCTAssertTrue(CRTGeomDeluxeTolerance.accepts(outlier, settings: CRTGeomDeluxeSettings(spotSize: 0.5)))
        XCTAssertFalse(CRTGeomDeluxeTolerance.accepts(.init(maximum: 2, shareOverOne: 0.002, mean: 0.01),
                                                      settings: CRTGeomDeluxeSettings(spotSize: 0.5)))
        XCTAssertFalse(CRTGeomDeluxeTolerance.accepts(.init(maximum: 1, shareOverOne: 0, mean: 0.04),
                                                      settings: CRTGeomDeluxeSettings(spotSize: 0.5)))
    }

    // MARK: Vectors for the JavaScript renderers

    func testCPUOutputsMatchTheDeluxeVectors() throws {
        let vectors = try JSONDecoder().decode(DeluxeVectors.self, from: Data(contentsOf: resources
            .appendingPathComponent("CRTGeomDeluxe/renderer-vectors.json")))
        XCTAssertEqual(vectors.outputs.count, Self.deluxeOutputs.count)
        for (vector, expected) in zip(vectors.outputs, try deluxeVectors()) {
            XCTAssertEqual(vector.label, expected.label)
            XCTAssertEqual([vector.width, vector.height], [expected.width, expected.height], vector.label)
            XCTAssertEqual(vector.sha256, expected.sha256, vector.label)
        }
    }

    func testVICERGBOutputsMatchTheVectors() throws {
        let vectors = try JSONDecoder().decode(VICERGBVectors.self, from: Data(contentsOf: resources
            .appendingPathComponent("VICE/rgb-renderer-vectors.json")))
        let expected = try viceRGBVectors()
        XCTAssertEqual(vectors.outputs.count, expected.count)
        for (vector, expected) in zip(vectors.outputs, expected) {
            XCTAssertEqual(vector.label, expected.label)
            XCTAssertEqual([vector.width, vector.height], [expected.width, expected.height], vector.label)
            XCTAssertEqual(vector.sha256, expected.sha256, vector.label)
        }
    }

    func testWriteVectors() throws {
        guard let repository = ProcessInfo.processInfo.environment["CRTDISPLAYKIT_WRITE_VECTORS"] else {
            throw XCTSkip("Set CRTDISPLAYKIT_WRITE_VECTORS to the repository's path to write the vectors.")
        }
        let directory = URL(fileURLWithPath: repository).appendingPathComponent("Tests/CRTDisplayKitTests/Resources")
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        let deluxe = DeluxeVectors(
            description: "Swift CRT-Geom Deluxe CPU outputs that the JavaScript renderer must reproduce within the tolerance "
                + "CRTGeomDeluxeVectorTests describes. A c64 picture maps each pixel's canonical color to its index; an rgb "
                + "picture is the PNG's own bytes. rgb holds the output's red, green, and blue bytes, deflated (RFC 1951) "
                + "and in base64; every output pixel is opaque. Settings are CRTGeomDeluxeSettings in MAME's units.",
            tolerance: .init(presetMaximum: 1, shareOverOne: CRTGeomDeluxeTolerance.maximumShareOverOne,
                             mean: CRTGeomDeluxeTolerance.maximumMean),
            images: Self.images, outputs: try deluxeVectors())
        try encoder.encode(deluxe).write(to: directory.appendingPathComponent("CRTGeomDeluxe/renderer-vectors.json"))
        let vice = VICERGBVectors(
            description: "Swift VICE outputs for a picture in its own colors that the JavaScript renderer must reproduce "
                + "exactly: the PNG's own bytes, VICE resource integers, and SHA-256 hashes of the RGBA bytes. An output "
                + "with a deviceScale is VICE's window at that many device pixels per point.",
            images: ["rgb": Self.images["rgb"]!], outputs: try viceRGBVectors())
        try encoder.encode(vice).write(to: directory.appendingPathComponent("VICE/rgb-renderer-vectors.json"))
    }

    // MARK: The vectors

    private static let images = ["c64": "CRTGeomDeluxe/c64-40x25.png", "rgb": "CRTGeomDeluxe/rgb-40x25.png",
                                 "wide": "CRTGeomDeluxe/rgb-960x6.png"]

    /// The preset on a curved tube, the flat tube, and, curved, the color sliders alone, every slider moved, and each
    /// range's ends.
    private static let settings: [(String, CRTGeomDeluxeSettings)] = {
        var minimum = CRTGeomDeluxeSettings(curvature: true)
        var maximum = CRTGeomDeluxeSettings(curvature: true)
        for setting in CRTGeomDeluxeSettings.Setting.allCases {
            minimum[setting] = setting.range.lowerBound
            maximum[setting] = setting.range.upperBound
        }
        return [
            ("preset", CRTGeomDeluxeSettings(curvature: true)),
            ("flat", CRTGeomDeluxeSettings(curvature: false)),
            ("colors", CRTGeomDeluxeSettings(curvature: true, brightness: 1.2, contrast: 0.85, saturation: 1.6)),
            ("moved", CRTGeomDeluxeSettings(curvature: true, maskStrength: 0.6, maskBrightBoost: 0.25, spotSize: 0.38,
                                            spotGrowth: 0.2, rasterBloom: 0.04, halation: 0.2, blurWidth: 3.5,
                                            radius: 2.2, crtGamma: 2.8, brightness: 0.9, contrast: 1.15,
                                            saturation: 0.7)),
            ("minimum", minimum),
            ("maximum", maximum),
        ]
    }()

    private struct DeluxeOutput {
        let image: String
        let pixelAspect: CRTPixelAspect?
        let settings: String
        let output: String
        let deviceScale: Int
    }

    private static let deluxeOutputs: [DeluxeOutput] = [
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "preset", output: "presentation2x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "preset", output: "presentation3x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "flat", output: "square2x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "colors", output: "presentation2x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "moved", output: "presentation2x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "minimum", output: "presentation2x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "maximum", output: "presentation2x", deviceScale: 1),
        DeluxeOutput(image: "c64", pixelAspect: nil, settings: "preset", output: "presentation2x", deviceScale: 2),
        DeluxeOutput(image: "rgb", pixelAspect: .square, settings: "preset", output: "presentation2x", deviceScale: 1),
        DeluxeOutput(image: "rgb", pixelAspect: .snes, settings: "preset", output: "presentation3x", deviceScale: 1),
        DeluxeOutput(image: "rgb", pixelAspect: .square, settings: "moved", output: "square3x", deviceScale: 1),
        DeluxeOutput(image: "wide", pixelAspect: .square, settings: "flat", output: "square2x", deviceScale: 1),
    ]

    private static let displayOutputs: [String: CRTDisplayOutput] = [
        "presentation2x": .presentation2x, "presentation3x": .presentation3x,
        "square2x": .squarePixels(scale: 2), "square3x": .squarePixels(scale: 3),
    ]

    private func picture(_ image: String, pixelAspect: CRTPixelAspect?) throws -> CRTPicture {
        let path = try XCTUnwrap(Self.images[image])
        if let pixelAspect {
            return .rgb(try rgbImage(path, pixelAspect: pixelAspect))
        }
        return .c64(try indexedImage(path))
    }

    private func deluxeVectors() throws -> [DeluxeVector] {
        let settings = Dictionary(uniqueKeysWithValues: Self.settings)
        return try Self.deluxeOutputs.map { item in
            let values = try XCTUnwrap(settings[item.settings])
            let output = try XCTUnwrap(Self.displayOutputs[item.output])
            let rendered = try CRTRenderer.crtGeomDeluxe(values)
                .render(try picture(item.image, pixelAspect: item.pixelAspect), output: output, deviceScale: item.deviceScale)
            var rgb = [UInt8]()
            rgb.reserveCapacity(rendered.width * rendered.height * 3)
            for offset in stride(from: 0, to: rendered.rgba.count, by: 4) {
                XCTAssertEqual(rendered.rgba[offset + 3], 255)
                rgb += rendered.rgba[offset..<(offset + 3)]
            }
            let compressed = try (Data(rgb) as NSData).compressed(using: .zlib) as Data
            return DeluxeVector(image: item.image, pixelAspect: item.pixelAspect?.value, settings: .init(values),
                                output: item.output, deviceScale: item.deviceScale == 1 ? nil : item.deviceScale,
                                width: rendered.width, height: rendered.height,
                                sha256: Self.sha256(rendered.rgba), rgb: compressed.base64EncodedString())
        }
    }

    private func viceRGBVectors() throws -> [VICERGBVector] {
        let other = VICESettings(brightness: 1100, contrast: 1300, saturation: 1400, tint: 1080, gamma: 1100,
                                 blur: 600, scanlineShade: 700, oddLineOffset: 900, uOnlyDelayLine: true)
        let items: [(CRTPixelAspect, VICESettings, String, Int)] = [
            (.square, .default, "presentation2x", 1),
            (.snes, .default, "presentation2x", 1),
            (.snes, .default, "presentation3x", 1),
            (.amigaPAL, other, "presentation3x", 1),
            (.snes, other, "square3x", 1),
            (.snes, .default, "presentation2x", 2),
            (.square, other, "presentation3x", 2),
        ]
        return try items.map { pixelAspect, settings, output, deviceScale in
            let rendered = try CRTRenderer.vice(settings).render(.rgb(try rgbImage(Self.images["rgb"]!,
                                                                                   pixelAspect: pixelAspect)),
                                                                 output: try XCTUnwrap(Self.displayOutputs[output]),
                                                                 deviceScale: deviceScale)
            return VICERGBVector(image: "rgb", pixelAspect: pixelAspect.value, settings: .init(settings), output: output,
                                 deviceScale: deviceScale == 1 ? nil : deviceScale, width: rendered.width,
                                 height: rendered.height, sha256: Self.sha256(rendered.rgba))
        }
    }

    // MARK: Pictures

    /// A PNG's own bytes as RGBA, without color conversion, so both languages read the same values.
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

    private func importImage(_ path: String) throws -> C64IndexedImage {
        try C64ImageImportPreparation.prepare(data: Data(contentsOf: resources.appendingPathComponent(path)))
            .accept().indexedImage
    }

    private static func sha256(_ bytes: [UInt8]) -> String {
        SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    }

    // MARK: Files

    private struct Settings: Codable {
        let curvature: Bool
        let brightness, contrast, saturation, maskStrength, maskBrightBoost, spotSize, spotGrowth, rasterBloom,
            halation, blurWidth, radius, crtGamma: Double

        init(_ settings: CRTGeomDeluxeSettings) {
            curvature = settings.curvature
            brightness = settings.brightness
            contrast = settings.contrast
            saturation = settings.saturation
            maskStrength = settings.maskStrength
            maskBrightBoost = settings.maskBrightBoost
            spotSize = settings.spotSize
            spotGrowth = settings.spotGrowth
            rasterBloom = settings.rasterBloom
            halation = settings.halation
            blurWidth = settings.blurWidth
            radius = settings.radius
            crtGamma = settings.crtGamma
        }
    }

    private struct DeluxeVector: Codable {
        let image: String
        /// Absent for C64 art, which always has VICE's PAL aspect.
        let pixelAspect: Float?
        let settings: Settings
        let output: String
        let deviceScale: Int?
        let width: Int
        let height: Int
        let sha256: String
        let rgb: String

        var label: String {
            "\(image) \(output) @\(deviceScale ?? 1) \(pixelAspect.map { "\($0)" } ?? "c64") \(settings.curvature)"
                + " \(settings.spotSize) \(settings.brightness)"
        }
    }

    private struct Tolerance: Codable {
        let presetMaximum: Int
        let shareOverOne: Double
        let mean: Double
    }

    private struct DeluxeVectors: Codable {
        let description: String
        let tolerance: Tolerance
        let images: [String: String]
        let outputs: [DeluxeVector]
    }

    private struct VICEValues: Codable {
        let brightness, contrast, saturation, tint, gamma, blur, scanlineShade, oddLinePhase, oddLineOffset: Int
        let uOnlyDelayLine: Bool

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
        }
    }

    private struct VICERGBVector: Codable {
        let image: String
        let pixelAspect: Float
        let settings: VICEValues
        let output: String
        let deviceScale: Int?
        let width: Int
        let height: Int
        let sha256: String

        var label: String {
            "\(image) \(output) @\(deviceScale ?? 1) \(pixelAspect) \(settings.brightness)"
        }
    }

    private struct VICERGBVectors: Codable {
        let description: String
        let images: [String: String]
        let outputs: [VICERGBVector]
    }
}

/// How far another CRT-Geom Deluxe implementation may stray from the CPU renderer's bytes.
enum CRTGeomDeluxeTolerance {
    struct Difference: CustomStringConvertible {
        /// The largest difference in any color channel.
        let maximum: Int
        /// The share of pixels with some color channel more than 1 apart.
        let shareOverOne: Double
        /// The mean difference per color channel.
        let mean: Double

        var description: String {
            "largest \(maximum), \(String(format: "%.5f", shareOverOne * 100))% of pixels over 1, mean \(String(format: "%.4f", mean))"
        }
    }

    static let maximumShareOverOne = 0.001
    static let maximumMean = 0.03

    /// The differences between two RGBA renders of one size, over the color channels.
    static func difference(_ reference: [UInt8], _ other: [UInt8]) -> Difference {
        precondition(reference.count == other.count)
        var maximum = 0
        var overOne = 0
        var total = 0
        for offset in stride(from: 0, to: reference.count, by: 4) {
            var pixel = 0
            for channel in 0..<3 {
                let difference = abs(Int(reference[offset + channel]) - Int(other[offset + channel]))
                pixel = max(pixel, difference)
                total += difference
            }
            maximum = max(maximum, pixel)
            if pixel > 1 { overOne += 1 }
        }
        let pixels = reference.count / 4
        return Difference(maximum: maximum, shareOverOne: Double(overOne) / Double(pixels),
                          mean: Double(total) / Double(pixels * 3))
    }

    /// Whether the nine sliders the shader reads are MAME's preset, whatever the curvature and the colors.
    static func isShaderPreset(_ settings: CRTGeomDeluxeSettings) -> Bool {
        let preset = CRTGeomDeluxeSettings.default
        return CRTGeomDeluxeSettings.Setting.allCases
            .filter { ![.brightness, .contrast, .saturation].contains($0) }
            .allSatisfy { settings[$0] == preset[$0] }
    }

    static func accepts(_ difference: Difference, settings: CRTGeomDeluxeSettings) -> Bool {
        if isShaderPreset(settings) {
            return difference.maximum <= 1
        }
        return difference.shareOverOne <= maximumShareOverOne && difference.mean <= maximumMean
    }
}
