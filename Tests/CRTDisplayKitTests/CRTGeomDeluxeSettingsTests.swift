import CRTDisplayKit
import Metal
import XCTest

/// CRT-Geom Deluxe's sliders: MAME's preset, names, ranges, and steps, that each one reaches the CPU renderer and the
/// shaders, that both clamp them as MAME's slider menu does, and that the color sliders follow MAME's arithmetic.
final class CRTGeomDeluxeSettingsTests: XCTestCase {
    private var metal: CRTMetalRenderer!

    override func setUpWithError() throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for CRT-Geom Deluxe.")
        metal = CRTMetalRenderer(device: device)
    }

    /// The values of MAME 0.289's screen sliders (src/frontend/mame/ui/ui.cpp), its HLSL chain's saturation
    /// (bgfx/chains/hlsl.json) at the value that changes nothing, and bgfx/chains/crt-geom-deluxe.json.
    func testSettingsAreMAMEsSliders() throws {
        typealias Slider = (title: String, value: Double, range: ClosedRange<Double>, step: Double)
        let mame: [CRTGeomDeluxeSettings.Setting: Slider] = [
            .brightness: ("Screen Brightness", 1, 0.1...2, 0.01),
            .contrast: ("Screen Contrast", 1, 0.1...2, 0.05),
            .saturation: ("Color Saturation", 1, 0...4, 0.01),
            .maskStrength: ("Shadow mask strength", 0.4, 0...1, 0.05),
            .maskBrightBoost: ("Shadow mask brightness boost", 0.4, 0...1, 0.05),
            .spotSize: ("Spot size minimum", 0.3, 0.1...0.5, 0.01),
            .spotGrowth: ("Spot size dilation", 0.1, 0...0.4, 0.01),
            .rasterBloom: ("Raster bloom amplitude", 0.01, 0...0.1, 0.001),
            .halation: ("Halation amplitude", 0.1, 0...0.3, 0.01),
            .blurWidth: ("Halation blur width", 2.0, 0.1...8, 0.1),
            .radius: ("Radius of curvature", 3.5, 0.5...10, 0.1),
            .crtGamma: ("Gamma of simulated CRT", 2.4, 0.7...4, 0.05),
        ]
        XCTAssertEqual(CRTGeomDeluxeSettings.Setting.allCases,
                       [.brightness, .contrast, .saturation, .maskStrength, .maskBrightBoost, .spotSize, .spotGrowth, .rasterBloom, .halation, .blurWidth,
                        .radius, .crtGamma])
        for setting in CRTGeomDeluxeSettings.Setting.allCases {
            let slider = try XCTUnwrap(mame[setting])
            XCTAssertEqual(setting.title, slider.title)
            XCTAssertEqual(setting.defaultValue, slider.value, setting.title)
            XCTAssertEqual(CRTGeomDeluxeSettings.default[setting], slider.value, setting.title)
            XCTAssertEqual(setting.range, slider.range, setting.title)
            XCTAssertEqual(setting.step, slider.step, setting.title)
        }
        XCTAssertFalse(CRTGeomDeluxeSettings.default.curvature)
        XCTAssertEqual(CRTGeomDeluxeSettings.Setting.maskStrength.displayString(for: 0.4), "0.40")
        XCTAssertEqual(CRTGeomDeluxeSettings.Setting.rasterBloom.displayString(for: 0.01), "0.010")
        XCTAssertEqual(CRTGeomDeluxeSettings.Setting.radius.displayString(for: 3.5), "3.5")
    }

    /// Each slider changes the picture on the CPU and in Metal, except the radius of a flat one.
    func testEverySliderReachesTheRenderers() throws {
        let picture = try Self.picture(width: 64, height: 48)
        for curvature in [true, false] {
            let base = CRTGeomDeluxeSettings(curvature: curvature)
            let reference = try renders(picture, base)
            for setting in CRTGeomDeluxeSettings.Setting.allCases {
                var moved = base
                moved[setting] = setting.range.upperBound
                let rendered = try renders(picture, moved)
                for (backend, (image, referenceImage)) in zip(["CPU", "Metal"], zip(rendered, reference)) {
                    if setting == .radius, !curvature {
                        XCTAssertEqual(image, referenceImage, "\(setting.title), \(backend)")
                    } else {
                        XCTAssertNotEqual(image, referenceImage, "\(setting.title), curvature \(curvature), \(backend)")
                    }
                }
            }
        }
    }

    /// MAME's brightness and contrast, `(value * contrast) + brightness - 1` truncated to a byte, then its saturation,
    /// in the colors Pixels views use. The preset leaves the canonical palette as it is.
    func testColorSlidersFollowMAME() throws {
        let canonical = C64ImageImportAnalyzer.canonicalPalette
        let black = C64RGBColor(r: 0, g: 0, b: 0)
        let white = C64RGBColor(r: 255, g: 255, b: 255)
        XCTAssertEqual(Array(canonical.prefix(2)), [black, white])
        XCTAssertEqual(CRTRenderer.crtGeomDeluxe(.default).displayPalette, canonical)

        func colors(_ change: (inout CRTGeomDeluxeSettings) -> Void) -> [C64RGBColor] {
            var settings = CRTGeomDeluxeSettings()
            change(&settings)
            return CRTRenderer.crtGeomDeluxe(settings).displayPalette
        }
        let half = C64RGBColor(r: 127, g: 127, b: 127)
        XCTAssertEqual(colors { $0.brightness = 1.5 }.prefix(2), [half, white])
        XCTAssertEqual(colors { $0.brightness = 0.5 }.prefix(2), [black, half])
        XCTAssertEqual(colors { $0.contrast = 0.5 }.prefix(2), [black, half])
        XCTAssertEqual(colors { $0.contrast = 2 }.prefix(2), [black, white])

        let grey = colors { $0.saturation = 0 }
        XCTAssertEqual(grey.prefix(2), [black, white])
        for (color, original) in zip(grey, canonical) {
            XCTAssertTrue(color.r == color.g && color.g == color.b, "\(original) → \(color)")
            let luma = (Float(original.r) * 0.299 + Float(original.g) * 0.587 + Float(original.b) * 0.114)
            XCTAssertEqual(Float(color.r), luma, accuracy: 0.51, "\(original)")
        }
        XCTAssertEqual(colors { $0.saturation = 1 }, canonical)
        XCTAssertNotEqual(colors { $0.saturation = 2 }, canonical)
    }

    /// The color sliders recolor the picture before the CRT, on the CPU and in Metal, for C64 art and pictures in their
    /// own colors alike: each draws as its colors already adjusted would with the colors left alone.
    func testColorSlidersAdjustThePictureBeforeTheCRT() throws {
        var settings = CRTGeomDeluxeSettings()
        settings.brightness = 1.2
        settings.contrast = 0.8
        settings.saturation = 1.6
        var neutral = settings
        neutral.brightness = 1
        neutral.contrast = 1
        neutral.saturation = 1
        let adjusting = CRTRenderer.crtGeomDeluxe(settings)
        let plain = CRTRenderer.crtGeomDeluxe(neutral)

        let (width, height) = (40, 30)
        let indices = (0..<(width * height)).map { UInt8(($0 % width / 4 + $0 / width / 3) % 16) }
        func picture(_ palette: [C64RGBColor]) throws -> CRTPicture {
            .rgb(try CRTRGBImage(width: width, height: height,
                                 rgba: indices.flatMap { [palette[Int($0)].r, palette[Int($0)].g, palette[Int($0)].b, 255] },
                                 pixelAspect: .c64PAL))
        }
        let c64 = CRTPicture.c64(C64IndexedImage(width: width, height: height, indices: indices))
        let canonical = try picture(C64ImageImportAnalyzer.canonicalPalette)
        let adjusted = try picture(adjusting.displayPalette)
        XCTAssertNotEqual(adjusting.displayPalette, C64ImageImportAnalyzer.canonicalPalette)

        let expected = try plain.render(adjusted)
        XCTAssertEqual(try adjusting.render(c64), expected)
        XCTAssertEqual(try adjusting.render(canonical), expected)
        let expectedMetal = try metal.render(adjusted, renderer: plain)
        XCTAssertEqual(try metal.render(c64, renderer: adjusting), expectedMetal)
        XCTAssertEqual(try metal.render(canonical, renderer: adjusting), expectedMetal)
    }

    /// Out-of-range values draw as the nearest end of their range, and a value that is not a number as the preset, on a
    /// curved tube, which uses the radius.
    func testTheRendererClampsSliders() throws {
        let picture = try Self.picture(width: 48, height: 32)
        let curved = CRTGeomDeluxeSettings(curvature: true)
        var outside = curved
        var ends = curved
        for (number, setting) in CRTGeomDeluxeSettings.Setting.allCases.enumerated() {
            let low = number.isMultiple(of: 2)
            outside[setting] = low ? setting.range.lowerBound - 5 : setting.range.upperBound + 5
            ends[setting] = low ? setting.range.lowerBound : setting.range.upperBound
        }
        XCTAssertEqual(outside.clamped, ends)
        XCTAssertEqual(try renders(picture, outside), try renders(picture, ends))

        var notANumber = curved
        notANumber.halation = .nan
        notANumber.radius = .nan
        XCTAssertEqual(notANumber.clamped, curved)
        XCTAssertEqual(try renders(picture, notANumber), try renders(picture, curved))
    }

    /// The CPU render, then the Metal render.
    private func renders(_ picture: CRTRGBImage, _ settings: CRTGeomDeluxeSettings) throws -> [CRTRenderedImage] {
        let renderer = CRTRenderer.crtGeomDeluxe(settings)
        return [try renderer.render(.rgb(picture), output: .squarePixels(scale: 3)),
                try metal.render(.rgb(picture), renderer: renderer, output: .squarePixels(scale: 3))]
    }

    /// Bright and dark bands over a gradient, so the beam, mask, glow, and bloom all have something to act on.
    private static func picture(width: Int, height: Int) throws -> CRTRGBImage {
        var rgba: [UInt8] = []
        for y in 0..<height {
            for x in 0..<width {
                let band = (x / 6 + y / 5).isMultiple(of: 2)
                rgba += band ? [255, 240, 200, 255] : [UInt8(x * 255 / width), 40, UInt8(y * 255 / height), 255]
            }
        }
        return try CRTRGBImage(width: width, height: height, rgba: rgba)
    }
}
