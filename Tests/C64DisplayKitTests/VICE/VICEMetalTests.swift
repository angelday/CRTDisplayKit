@testable import C64DisplayKit
import Metal
import XCTest

/// The Metal VICE renderer against the CPU renderer, byte for byte, and textures and sessions against the Metal
/// bytes.
final class VICEMetalTests: XCTestCase {
    private var device: MTLDevice!
    private var commandQueue: MTLCommandQueue!
    private var renderer: VICEMetalRenderer!

    override func setUpWithError() throws {
        device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for the VICE Metal tests.")
        commandQueue = try XCTUnwrap(device.makeCommandQueue())
        renderer = VICEMetalRenderer(device: device)
    }

    // MARK: Frames

    func testConformanceVectorsMatchTheirHashes() throws {
        for vector in VICEConformance.all {
            var settings = vector.settings.settings
            settings.uOnlyDelayLine = vector.uOnly
            settings.model = vector.model
            let frame = try VICEConformance.frame(vector.frame)
            let output = try renderer.renderFrame(image(frame), settings: settings)
            XCTAssertEqual(VICEConformance.sha256(output.rgba), vector.outputHash, "\(vector)")
        }
    }

    func testFramesMatchTheCPURendererForEveryModelAndSetting() throws {
        let frames = try [
            VICEConformance.strikeforceFrame(),
            randomFrame(width: 320, height: 200, seed: 1),
            randomFrame(width: 408, height: 293, seed: 2),
            randomFrame(width: 37, height: 11, seed: 3),
            randomFrame(width: 2, height: 1, seed: 4),
        ]
        for frame in frames {
            for model in C64VICEModel.allCases {
                for (name, base) in Self.settingsSweep {
                    for uOnly in [false, true] {
                        var settings = base
                        settings.model = model
                        settings.uOnlyDelayLine = uOnly
                        let expected = VICERenderEngine.render(frame, settings: settings)
                        let output = try renderer.renderFrame(image(frame), settings: settings)
                        let label = "\(frame.width)x\(frame.height) \(model.rawValue) \(name) \(uOnly ? "u-only" : "full")"
                        XCTAssertEqual(output.width, expected.width, label)
                        XCTAssertEqual(output.height, expected.height, label)
                        guard output != expected else { continue }
                        XCTFail("\(label): " + VICEConformance.differenceReport(output, expected))
                    }
                }
            }
        }
    }

    func testMultiScreenImageMatchesTheCPURenderer() throws {
        let image = try VICEConformance.importImage(VICEConformance.testImageURL("bigflower"))
        let expected = try C64VICERenderer().renderFrame(image)
        let output = try renderer.renderFrame(image)
        XCTAssertEqual(output, expected, VICEConformance.differenceReport(output, expected))
    }

    // MARK: Presentation

    func testPresentationsMatchTheCPURenderer() throws {
        let images = try [
            image(VICEConformance.strikeforceFrame()),
            image(randomFrame(width: 320, height: 200, seed: 6)),
            image(randomFrame(width: 408, height: 293, seed: 7)),
            image(randomFrame(width: 101, height: 37, seed: 8)),
        ]
        let outputs: [C64DisplayOutput] = [.presentation2x, .presentation3x, .presentation(scale: 4),
                                           .squarePixels(scale: 1), .squarePixels(scale: 2), .squarePixels(scale: 3)]
        let settingsList = [C64VICESettings.default, VICEConformance.stress]
        for image in images {
            for output in outputs {
                for settings in settingsList {
                    let expected = try C64VICERenderer().render(image, settings: settings, output: output)
                    let actual = try renderer.render(image, settings: settings, output: output)
                    guard actual != expected else { continue }
                    XCTFail("\(image.width)x\(image.height) \(output): "
                        + VICEConformance.differenceReport(actual, expected))
                }
            }
        }
    }

    func testDeviceScalePresentationsMatchTheCPURenderer() throws {
        let images = try [
            image(VICEConformance.strikeforceFrame()),
            image(randomFrame(width: 101, height: 37, seed: 15)),
        ]
        let outputs: [C64DisplayOutput] = [.presentation2x, .presentation3x, .squarePixels(scale: 2),
                                           .squarePixels(scale: 3)]
        for image in images {
            for output in outputs {
                for deviceScale in [2, 3] {
                    let expected = try C64VICERenderer().render(image, settings: VICEConformance.stress, output: output,
                                                                deviceScale: deviceScale)
                    let actual = try renderer.render(image, settings: VICEConformance.stress, output: output,
                                                     deviceScale: deviceScale)
                    guard actual != expected else { continue }
                    XCTFail("\(image.width)x\(image.height) \(output) @\(deviceScale): "
                        + VICEConformance.differenceReport(actual, expected))
                }
            }
        }
        let image = try image(randomFrame(width: 320, height: 200, seed: 16))
        XCTAssertThrowsError(try renderer.render(image, deviceScale: 0)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidScale(0))
        }
    }

    func testRenderedSizesMatchTheCPURenderer() throws {
        let image = try image(randomFrame(width: 320, height: 200, seed: 9))
        XCTAssertEqual(try renderer.render(image, output: .presentation2x).width, 600)
        XCTAssertEqual(try renderer.render(image, output: .presentation2x).height, 400)
        XCTAssertEqual(try renderer.render(image, output: .presentation3x).width, 900)
        XCTAssertEqual(try renderer.render(image, output: .presentation3x).height, 600)
        XCTAssertEqual(try renderer.renderFrame(image).width, 640)
        XCTAssertEqual(try renderer.renderFrame(image).height, 400)
    }

    // MARK: Textures and sessions

    func testTexturesAndSessionsMatchTheMetalBytes() throws {
        let image = try image(VICEConformance.strikeforceFrame())
        let cases: [(C64DisplayOutput, Int)] = [(.presentation3x, 1), (.squarePixels(scale: 2), 1),
                                                (.presentation2x, 2), (.squarePixels(scale: 2), 2)]
        for (output, deviceScale) in cases {
            let label = "\(output) @\(deviceScale)"
            let reference = try renderer.render(image, settings: VICEConformance.firstProofOfConcept, output: output,
                                                deviceScale: deviceScale)

            let rendered = try renderer.renderTexture(image, settings: VICEConformance.firstProofOfConcept,
                                                      output: output, deviceScale: deviceScale)
            XCTAssertEqual(rendered.width, reference.width)
            XCTAssertEqual(rendered.height, reference.height)
            XCTAssertEqual(try pixels(of: rendered.texture), reference.rgba, "\(label) texture")

            let session = try renderer.makeSession(for: image)
            let texture = try renderer.makeTexture(for: image, output: output, deviceScale: deviceScale)
            let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
            let size = try session.encodeRender(settings: VICEConformance.firstProofOfConcept, output: output,
                                                deviceScale: deviceScale, into: texture, commandBuffer: commandBuffer)
            commandBuffer.commit()
            commandBuffer.waitUntilCompleted()
            XCTAssertNil(commandBuffer.error)
            XCTAssertEqual(size, C64DisplayImageSize(width: reference.width, height: reference.height))
            XCTAssertEqual(try pixels(of: texture), reference.rgba, "\(label) session")

            let encodedTexture = try renderer.makeTexture(for: image, output: output, deviceScale: deviceScale)
            let encodedBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
            try renderer.encodeRender(image, settings: VICEConformance.firstProofOfConcept, output: output,
                                      deviceScale: deviceScale, into: encodedTexture, commandBuffer: encodedBuffer)
            encodedBuffer.commit()
            encodedBuffer.waitUntilCompleted()
            XCTAssertEqual(try pixels(of: encodedTexture), reference.rgba, "\(label) encoded")
        }
    }

    /// A session moved between displays alternates device scales; each keeps its own presentation taps.
    func testSessionFollowsDeviceScaleChanges() throws {
        let image = try image(randomFrame(width: 320, height: 200, seed: 17))
        let session = try renderer.makeSession(for: image)
        for deviceScale in [1, 2, 1, 2] {
            let texture = try renderer.makeTexture(for: image, output: .presentation2x, deviceScale: deviceScale)
            let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
            try session.encodeRender(output: .presentation2x, deviceScale: deviceScale, into: texture,
                                     commandBuffer: commandBuffer)
            commandBuffer.commit()
            commandBuffer.waitUntilCompleted()
            XCTAssertEqual(try pixels(of: texture),
                           try renderer.render(image, output: .presentation2x, deviceScale: deviceScale).rgba,
                           "@\(deviceScale)")
        }
    }

    /// A session caches the tables of the settings it rendered last; a calibration drag must still reach it in
    /// both directions, and other output sizes must not disturb it.
    func testSessionFollowsSettingsAndOutputChanges() throws {
        let image = try image(randomFrame(width: 320, height: 200, seed: 10))
        var brighter = C64VICESettings.appDefaultForTests
        brighter.brightness = 1300
        let session = try renderer.makeSession(for: image)

        func render(_ settings: C64VICESettings, _ output: C64DisplayOutput) throws -> [UInt8] {
            let texture = try renderer.makeTexture(for: image, output: output)
            let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
            try session.encodeRender(settings: settings, output: output, into: texture, commandBuffer: commandBuffer)
            commandBuffer.commit()
            commandBuffer.waitUntilCompleted()
            return try pixels(of: texture)
        }

        let base = try renderer.render(image, settings: .appDefaultForTests, output: .presentation3x).rgba
        let bright = try renderer.render(image, settings: brighter, output: .presentation3x).rgba
        let base2x = try renderer.render(image, settings: .appDefaultForTests, output: .presentation2x).rgba
        XCTAssertNotEqual(base, bright)
        XCTAssertEqual(try render(.appDefaultForTests, .presentation3x), base)
        XCTAssertEqual(try render(brighter, .presentation3x), bright)
        XCTAssertEqual(try render(.appDefaultForTests, .presentation2x), base2x)
        XCTAssertEqual(try render(.appDefaultForTests, .presentation3x), base)
    }

    func testSessionUpdateRendersTheNewImage() throws {
        let first = try image(randomFrame(width: 320, height: 200, seed: 11))
        let second = try image(randomFrame(width: 320, height: 200, seed: 12))
        let session = try renderer.makeSession(for: first)
        try session.update(image: second)
        let texture = try renderer.makeTexture(for: second)
        let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
        try session.encodeRender(into: texture, commandBuffer: commandBuffer)
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        XCTAssertEqual(try pixels(of: texture), try renderer.render(second).rgba)

        XCTAssertThrowsError(try session.update(image: image(randomFrame(width: 384, height: 272, seed: 13)))) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidDimensions(width: 384, height: 272))
        }
    }

    // MARK: Errors

    func testErrors() throws {
        let image = try image(randomFrame(width: 320, height: 200, seed: 14))
        XCTAssertThrowsError(try renderer.render(image, output: .signalRGB)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .unsupportedOutput(.signalRGB))
        }
        XCTAssertThrowsError(try renderer.render(image, output: .presentation(scale: 0))) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidScale(0))
        }
        XCTAssertThrowsError(try VICEMetalRenderer(device: nil).render(image)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .backendUnavailable)
        }
        XCTAssertThrowsError(try VICEMetalRenderer(device: nil).makeSession(for: image)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .backendUnavailable)
        }
        let wrongSize = try renderer.makeTexture(for: image, output: .presentation2x)
        let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
        XCTAssertThrowsError(try renderer.encodeRender(image, output: .presentation3x, into: wrongSize,
                                                       commandBuffer: commandBuffer)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidDestination(expected: C64DisplayImageSize(width: 900, height: 600)))
        }
        XCTAssertThrowsError(try renderer.render(C64IndexedImage(width: 2, height: 2, indices: [0, 1, 2, 16]))) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidColorIndex(16))
        }
    }

    // MARK: Helpers

    /// Each setting at its limits, and settings that wrap VICE's 32-bit sums.
    private static let settingsSweep: [(String, C64VICESettings)] = [
        ("default", .default),
        ("poc", VICEConformance.firstProofOfConcept),
        ("stress", VICEConformance.stress),
        ("minimum", C64VICESettings(brightness: 0, contrast: 0, saturation: 0, tint: 0, gamma: 0, blur: 0,
                                    scanlineShade: 0, oddLinePhase: 0, oddLineOffset: 0)),
        ("maximum", C64VICESettings(brightness: 2000, contrast: 2000, saturation: 2000, tint: 2000, gamma: 4000,
                                    blur: 1000, scanlineShade: 1000, oddLinePhase: 2000, oddLineOffset: 2000)),
        ("mixed", C64VICESettings(brightness: 700, contrast: 1600, saturation: 2000, tint: 300, gamma: 2500,
                                  blur: 120, scanlineShade: 900, oddLinePhase: 100, oddLineOffset: 0)),
    ]

    private func image(_ frame: VICEFrame) throws -> C64IndexedImage {
        let image = C64IndexedImage(width: frame.width, height: frame.height, indices: frame.indices)
        XCTAssertEqual(VICEFrame.firstRasterLine(width: frame.width, height: frame.height), frame.firstRasterLine)
        return image
    }

    private func randomFrame(width: Int, height: Int, seed: UInt64) -> VICEFrame {
        var state = seed &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
        let indices = (0..<(width * height)).map { _ -> UInt8 in
            state = state &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
            return UInt8(truncatingIfNeeded: state >> 60)
        }
        return VICEFrame(width: width, height: height, indices: indices)
    }

    private func pixels(of texture: MTLTexture) throws -> [UInt8] {
        let count = texture.width * texture.height * 4
        let buffer = try XCTUnwrap(device.makeBuffer(length: count, options: .storageModeShared))
        let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
        let blit = try XCTUnwrap(commandBuffer.makeBlitCommandEncoder())
        blit.copy(from: texture, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                  sourceSize: MTLSize(width: texture.width, height: texture.height, depth: 1), to: buffer,
                  destinationOffset: 0, destinationBytesPerRow: texture.width * 4, destinationBytesPerImage: count)
        blit.endEncoding()
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        XCTAssertNil(commandBuffer.error)
        return Array(UnsafeBufferPointer(start: buffer.contents().bindMemory(to: UInt8.self, capacity: count),
                                         count: count))
    }
}

private extension C64VICESettings {
    /// Contrast and saturation at 1000, the app-style defaults used where the exact values do not matter.
    static let appDefaultForTests = C64VICESettings.default
}
