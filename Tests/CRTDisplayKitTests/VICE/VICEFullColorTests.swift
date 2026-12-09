@testable import CRTDisplayKit
import Metal
import XCTest

/// VICE drawing full-color pictures: how a pixel enters the filter, the CPU engine against its indexed path where
/// the two must agree, and the Metal kernel against the CPU byte for byte.
final class VICEFullColorTests: XCTestCase {
    private static let settingsSweep: [(String, VICESettings)] = [
        ("default", .default),
        ("stress", VICEConformance.stress),
        ("minimum", VICESettings(brightness: 0, contrast: 0, saturation: 0, tint: 0, gamma: 0, blur: 0,
                                    scanlineShade: 0, oddLinePhase: 0, oddLineOffset: 0)),
        ("maximum", VICESettings(brightness: 2000, contrast: 2000, saturation: 2000, tint: 2000, gamma: 4000,
                                    blur: 1000, scanlineShade: 1000, oddLinePhase: 2000, oddLineOffset: 2000)),
        ("mixed", VICESettings(brightness: 700, contrast: 1600, saturation: 2000, tint: 300, gamma: 2500,
                                  blur: 120, scanlineShade: 900, oddLinePhase: 100, oddLineOffset: 0)),
    ]

    /// A pixel is read as a color of the canonical palette's space: VICE's CRT-off conversion at its factory
    /// settings takes the pixel's luminance and color differences back to its bytes, within rounding.
    func testPixelsEnterAsColorsOfTheCanonicalPalettesSpace() {
        let factory = VICESettings.default
        XCTAssertEqual([factory.brightness, factory.tint, factory.gamma], [1000, 1000, 1000],
                       "The inverse assumes a neutral brightness, tint and gamma")
        let saturation = Float(factory.saturation) / 1000
        let curve = ToneCurve(settings: factory)
        func channel(_ value: Float) -> Int {
            let linear = min(max(VICETables.truncated(value + 0.5), 0), 255)
            return Int(min(VICETables.truncated(curve.g(Float(linear)) + 0.5), 255))
        }
        var colors = C64ImageImportAnalyzer.canonicalPalette.map { ($0.r, $0.g, $0.b) }
        colors += [(255, 0, 0), (0, 255, 0), (0, 0, 255), (17, 130, 200), (250, 240, 230), (128, 128, 128)]
        for (r, g, b) in colors {
            let color = VICEFullColor.lineColor(r: r, g: g, b: b)
            let cb = color.p * saturation
            let cr = color.q * saturation
            let back = [channel(color.y + f32("1.402") * cr),
                        channel(color.y - f32("0.344136") * cb - f32("0.714136") * cr),
                        channel(color.y + f32("1.772") * cb)]
            for (value, original) in zip(back, [r, g, b]) {
                XCTAssertLessThanOrEqual(abs(value - Int(original)), 1, "\((r, g, b)) came back as \(back)")
            }
        }
    }

    /// Black is index 0's signal, so a black picture renders as a frame of index 0, the cleared lines around it
    /// included, on every raster line layout.
    func testBlackRendersAsIndexZero() throws {
        for (width, height) in [(320, 200), (384, 272), (408, 293), (37, 11), (2, 1), (1, 1), (1, 5)] {
            let picture = try CRTRGBImage(width: width, height: height,
                                                rgba: [UInt8](repeating: 0, count: width * height * 4))
            let indexed = C64IndexedImage(width: width, height: height,
                                          indices: [UInt8](repeating: 0, count: width * height))
            for (name, settings) in Self.settingsSweep {
                XCTAssertEqual(try VICERenderer().renderFrame(.rgb(picture), settings: settings),
                               try VICERenderer().renderFrame(.c64(indexed), settings: settings),
                               "\(width)x\(height) \(name)")
            }
        }
    }

    /// The VIC-II model chooses the sixteen measured colors, which a full-color picture does not use; without
    /// saturation, every pixel is gray.
    func testTheModelDoesNotApplyAndSaturationZeroIsGray() throws {
        let picture = try Self.randomPicture(width: 40, height: 17, seed: 9)
        let reference = try VICERenderer().renderFrame(.rgb(picture), settings: VICESettings(model: .mos8565))
        for model in VICIIModel.allCases {
            XCTAssertEqual(try VICERenderer().renderFrame(.rgb(picture), settings: VICESettings(model: model)), reference)
        }
        let gray = try VICERenderer().renderFrame(.rgb(picture), settings: VICESettings(saturation: 0, tint: 1700))
        for offset in stride(from: 0, to: gray.rgba.count, by: 4) {
            XCTAssertEqual(gray.rgba[offset], gray.rgba[offset + 1])
            XCTAssertEqual(gray.rgba[offset], gray.rgba[offset + 2])
        }
        XCTAssertNotEqual(reference, try VICERenderer().renderFrame(.rgb(picture), settings: VICESettings(tint: 1300)))
    }

    func testMetalFramesMatchTheCPURenderer() throws {
        let metal = try Self.metalRenderer()
        let pictures = try [
            Self.randomPicture(width: 320, height: 200, seed: 1),
            Self.randomPicture(width: 384, height: 272, seed: 2),
            Self.randomPicture(width: 408, height: 293, seed: 3),
            Self.randomPicture(width: 37, height: 11, seed: 4),
            Self.randomPicture(width: 2, height: 1, seed: 5),
            Self.randomPicture(width: 1, height: 5, seed: 6),
        ]
        for picture in pictures {
            for (name, base) in Self.settingsSweep {
                for uOnly in [false, true] {
                    var settings = base
                    settings.uOnlyDelayLine = uOnly
                    let expected = try VICERenderer().renderFrame(.rgb(picture), settings: settings)
                    let output = try metal.render(.rgb(picture), settings: settings, output: .squarePixels(scale: 2))
                    let label = "\(picture.width)x\(picture.height) \(name) \(uOnly ? "u-only" : "full")"
                    guard output != expected else { continue }
                    XCTFail("\(label): " + VICEConformance.differenceReport(output, expected))
                }
            }
        }
    }

    func testMetalPresentationsMatchTheCPURenderer() throws {
        let metal = try Self.metalRenderer()
        // The presentation is the indexed path's, tested there at full size.
        let pictures = try [Self.randomPicture(width: 64, height: 40, seed: 7),
                            Self.randomPicture(width: 101, height: 37, seed: 8)]
        let outputs: [CRTDisplayOutput] = [.presentation2x, .presentation3x, .squarePixels(scale: 1),
                                           .squarePixels(scale: 2), .squarePixels(scale: 3)]
        for picture in pictures {
            for output in outputs {
                for deviceScale in [1, 2] {
                    for settings in [VICESettings.default, VICEConformance.stress] {
                        let expected = try VICERenderer().render(.rgb(picture), settings: settings, output: output,
                                                                    deviceScale: deviceScale)
                        let rendered = try metal.render(.rgb(picture), settings: settings, output: output,
                                                        deviceScale: deviceScale)
                        XCTAssertEqual(rendered, expected,
                                       "\(picture.width)x\(picture.height) \(output) @\(deviceScale)x")
                    }
                }
            }
        }
    }

    /// One-pixel-wide indexed frames render on the CPU too, as the GPU always has.
    func testOnePixelWideIndexedFramesMatchTheGPU() throws {
        let metal = try Self.metalRenderer()
        for (width, height) in [(1, 1), (1, 7)] {
            let image = C64IndexedImage(width: width, height: height,
                                        indices: (0..<(width * height)).map { UInt8($0 % 16) })
            XCTAssertEqual(try metal.renderFrame(.c64(image)), try VICERenderer().renderFrame(.c64(image)))
        }
    }

    private static func metalRenderer() throws -> VICEMetalRenderer {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for the VICE Metal tests.")
        return VICEMetalRenderer(device: device)
    }

    /// Random premultiplied pixels, mostly opaque, some partly or fully transparent.
    private static func randomPicture(width: Int, height: Int, seed: UInt64) throws -> CRTRGBImage {
        var state = seed &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
        func next() -> UInt8 {
            state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
            return UInt8(truncatingIfNeeded: state >> 56)
        }
        var rgba = [UInt8]()
        rgba.reserveCapacity(width * height * 4)
        for _ in 0..<(width * height) {
            let alpha: UInt8 = next() < 200 ? 255 : next()
            for _ in 0..<3 {
                rgba.append(UInt8(Int(next()) * Int(alpha) / 255))
            }
            rgba.append(alpha)
        }
        return try CRTRGBImage(width: width, height: height, rgba: rgba)
    }
}
