import CRTDisplayKit
import Metal
import XCTest

/// CRT-Geom Deluxe's sliders: MAME's preset, names, ranges, and steps, that each one reaches the CPU renderer and the
/// shaders, and that both clamp them as MAME's slider menu does.
final class CRTGeomDeluxeSettingsTests: XCTestCase {
    private var metal: CRTMetalRenderer!

    override func setUpWithError() throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for CRT-Geom Deluxe.")
        metal = CRTMetalRenderer(device: device)
    }

    /// The values of MAME 0.289's bgfx/chains/crt-geom-deluxe.json.
    func testSettingsAreMAMEsSliders() throws {
        typealias Slider = (title: String, value: Double, range: ClosedRange<Double>, step: Double)
        let mame: [CRTGeomDeluxeSettings.Setting: Slider] = [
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
                       [.maskStrength, .maskBrightBoost, .spotSize, .spotGrowth, .rasterBloom, .halation, .blurWidth,
                        .radius, .crtGamma])
        for setting in CRTGeomDeluxeSettings.Setting.allCases {
            let slider = try XCTUnwrap(mame[setting])
            XCTAssertEqual(setting.title, slider.title)
            XCTAssertEqual(setting.defaultValue, slider.value, setting.title)
            XCTAssertEqual(CRTGeomDeluxeSettings.default[setting], slider.value, setting.title)
            XCTAssertEqual(setting.range, slider.range, setting.title)
            XCTAssertEqual(setting.step, slider.step, setting.title)
        }
        XCTAssertTrue(CRTGeomDeluxeSettings.default.curvature)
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

    /// Out-of-range values draw as the nearest end of their range, and a value that is not a number as the preset.
    func testTheRendererClampsSliders() throws {
        let picture = try Self.picture(width: 48, height: 32)
        var outside = CRTGeomDeluxeSettings()
        var ends = CRTGeomDeluxeSettings()
        for (number, setting) in CRTGeomDeluxeSettings.Setting.allCases.enumerated() {
            let low = number.isMultiple(of: 2)
            outside[setting] = low ? setting.range.lowerBound - 5 : setting.range.upperBound + 5
            ends[setting] = low ? setting.range.lowerBound : setting.range.upperBound
        }
        XCTAssertEqual(outside.clamped, ends)
        XCTAssertEqual(try renders(picture, outside), try renders(picture, ends))

        var notANumber = CRTGeomDeluxeSettings()
        notANumber.halation = .nan
        notANumber.radius = .nan
        XCTAssertEqual(notANumber.clamped, .default)
        XCTAssertEqual(try renders(picture, notANumber), try renders(picture, .default))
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
