@testable import C64DisplayKit
import XCTest

/// VICE's palette with the CRT filter off. The expected values come from VICE 3.10's own palette functions
/// (`video_convert_cbm_to_ycbcr` and `video_convert_renderer_to_rgb_gamma` in `src/video/video-color.c`, with the
/// even-line tables of `src/vicii/vicii-color.c`), compiled unchanged with clang; contracting multiply-adds into
/// fused operations or not changes none of them.
final class VICEPaletteTests: XCTestCase {
    private func flat(_ palette: [C64RGBColor]) -> [UInt8] {
        palette.flatMap { [$0.r, $0.g, $0.b] }
    }

    func testDefaultsForEachModel() {
        let expected: [C64VICEModel: [UInt8]] = [
            .mos6569R1: [0, 0, 0, 255, 255, 255, 150, 38, 79, 175, 255, 243, 221, 105, 255, 94, 214, 56, 58, 49, 255,
                         255, 255, 59, 226, 145, 68, 129, 76, 0, 234, 121, 163, 76, 76, 76, 160, 160, 160, 178, 255, 141,
                         141, 133, 255, 244, 244, 244],
            .mos6569: [0, 0, 0, 255, 255, 255, 171, 60, 101, 135, 240, 203, 178, 61, 239, 94, 214, 56, 58, 49, 255, 255,
                       255, 59, 183, 100, 24, 129, 76, 0, 234, 121, 163, 98, 98, 98, 148, 148, 148, 178, 255, 141, 129,
                       120, 255, 205, 205, 205],
            .mos8565: [0, 0, 0, 255, 255, 255, 175, 60, 88, 126, 243, 214, 170, 64, 245, 98, 213, 50, 44, 61, 236, 255,
                       255, 70, 183, 99, 30, 119, 83, 0, 238, 123, 149, 98, 98, 98, 148, 148, 148, 183, 255, 134, 115,
                       133, 255, 205, 205, 205],
        ]
        for model in C64VICEModel.allCases {
            var settings = C64VICESettings(contrast: 1250, saturation: 1250)
            settings.model = model
            XCTAssertEqual(flat(settings.displayPalette()), expected[model], model.rawValue)
        }
    }

    func testOtherSettings() {
        XCTAssertEqual(flat(C64VICESettings(contrast: 1000, saturation: 1000).displayPalette()), [
            0, 0, 0, 255, 255, 255, 128, 54, 72, 113, 188, 169, 127, 60, 175, 88, 162, 58, 40, 51, 164, 204, 212, 84,
            136, 82, 37, 88, 65, 0, 177, 104, 121, 78, 78, 78, 118, 118, 118, 156, 229, 125, 97, 109, 221, 164, 164, 164,
        ])
        XCTAssertEqual(flat(C64VICESettings(brightness: 1200, contrast: 900, saturation: 1700, tint: 1300, gamma: 2200,
                                            model: .mos6569).displayPalette()), [
            4, 1, 1, 250, 234, 250, 121, 7, 30, 47, 146, 102, 123, 6, 198, 25, 123, 4, 18, 5, 250, 205, 180, 1, 130,
            22, 1, 74, 15, 1, 196, 27, 69, 40, 23, 28, 74, 50, 57, 79, 230, 31, 55, 28, 250, 127, 94, 105,
        ])
        XCTAssertEqual(flat(C64VICESettings(brightness: 800, contrast: 1600, saturation: 400, tint: 700, gamma: 600,
                                            model: .mos6569R1).displayPalette()), [
            0, 0, 0, 255, 255, 255, 126, 89, 103, 243, 255, 255, 209, 181, 229, 170, 213, 164, 87, 94, 173, 255, 255,
            218, 210, 193, 167, 118, 107, 0, 212, 186, 197, 94, 107, 103, 191, 198, 196, 244, 255, 239, 185, 190, 246,
            255, 255, 255,
        ])
    }

    /// Every palette of a grid over the five settings that apply, for each model, hashed in the order VICE's code
    /// produced them: models outermost, then saturation, brightness, contrast, gamma, and tint.
    func testSettingsGridMatchesVICE() {
        let saturations = [0, 500, 1000, 1250, 1600, 2000]
        let brightnesses = [0, 700, 1000, 1300, 2000]
        let contrasts = [0, 800, 1000, 1250, 2000]
        let gammas = [0, 500, 1000, 2200, 4000]
        let tints = [0, 900, 1000, 1100, 2000]
        var bytes: [UInt8] = []
        bytes.reserveCapacity(540_000)
        for model in C64VICEModel.allCases {
            for saturation in saturations {
                for brightness in brightnesses {
                    for contrast in contrasts {
                        for gamma in gammas {
                            for tint in tints {
                                let settings = C64VICESettings(brightness: brightness, contrast: contrast,
                                                               saturation: saturation, tint: tint, gamma: gamma,
                                                               model: model)
                                bytes += flat(settings.displayPalette())
                            }
                        }
                    }
                }
            }
        }
        XCTAssertEqual(bytes.count, 540_000)
        XCTAssertEqual(VICEConformance.sha256(bytes), "f3c3f0939a28211144717a16e2f81f4c4d842e54dd9dcd9b1a684fb790df24dd")
    }

    /// Blur, scanline shade, the odd-line settings, and the delay line belong to the CRT filter alone.
    func testCRTOnlySettingsLeaveThePaletteUnchanged() {
        let palette = C64VICESettings.default.displayPalette()
        let changed = C64VICESettings(blur: 0, scanlineShade: 1000, oddLinePhase: 0, oddLineOffset: 2000,
                                      uOnlyDelayLine: true)
        XCTAssertEqual(changed.displayPalette(), palette)
    }
}
