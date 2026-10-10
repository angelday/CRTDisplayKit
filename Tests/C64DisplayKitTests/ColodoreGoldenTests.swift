// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import AppKit
import C64DisplayKit
import Compression
import ImageIO
import Metal
import XCTest

final class ColodoreGoldenTests: XCTestCase {
    private static let acceptedMaxChannelDifference = 4
    private static let acceptedMeanChannelDifference = 0.6
    private static let acceptedMetalPresentationMaxChannelDifference = 1
    private static let acceptedMetalPresentationMeanChannelDifference = 0.02
    private static let acceptedMetalScanlinePresentationMaxChannelDifference = 2
    private static let acceptedMetalScanlinePresentationMeanChannelDifference = 0.02

    private let renderer = C64DisplayCPUReferenceRenderer()
    private let fixtures = [
        GoldenFixture(name: "Strikeforce",
                      inputResource: "strikeforce-canonical-display-input-320x200",
                      peptoStageResource: "pepto-colodore-strikeforce-display-rgb-320x200",
                      peptoPresentationResource: "pepto-colodore-strikeforce-900x598"),
        GoldenFixture(name: "Deus Ex Machina Intro",
                      inputResource: "deus-ex-machina-intro-canonical-display-input-320x200",
                      peptoStageResource: "pepto-colodore-deus-ex-machina-intro-display-rgb-320x200",
                      peptoPresentationResource: "pepto-colodore-deus-ex-machina-intro-900x598"),
        GoldenFixture(name: "Chroma Stress",
                      inputResource: "colodore-chroma-stress-canonical",
                      peptoStageResource: "colodore-chroma-stress-display-rgb-320x200",
                      peptoPresentationResource: "colodore-chroma-stress-900x598"),
    ]
    private let importPNGFixtures = [
        ImportPNGFixture(name: "129117",
                         filename: "129117.png"),
        ImportPNGFixture(name: "Iron Lord title screen",
                         filename: "15699738-iron-lord-commodore-64-title-screen.png"),
        ImportPNGFixture(name: "Iron Lord entering your family castle",
                         filename: "15699768-iron-lord-commodore-64-entering-your-family-castle.png"),
    ]

    func testDefaultPaletteMatchesColodoreReference() {
        XCTAssertEqual(ColodorePaletteReference.generateVICII(),
                       ColodorePaletteReference.expectedDefaultVICII)
    }

    func testSignalRGBStageMatchesPeptoGoldens() throws {
        let peptoFixtureSettings = C64DisplaySettings(brightness: 50,
                                                      contrast: 100,
                                                      saturation: 50,
                                                      scanLines: true,
                                                      hanoverBars: true,
                                                      chromaSubsampling: true,
                                                      delayLine: true,
                                                      delayType: .uOnly1084,
                                                      chipRevision: .vicIINormal)
        for fixture in fixtures {
            let indexedImage = try indexedImage(for: fixture)
            let candidate = try renderer.render(c64Image(from: indexedImage),
                                                settings: peptoFixtureSettings,
                                                output: .signalRGB)
            let reference = try loadPixels(named: fixture.peptoStageResource)
            let diff = try PixelDiff(reference: reference,
                                     candidate: PixelBuffer(data: candidate.rgba,
                                                            width: candidate.width,
                                                            height: candidate.height))

            assert(diff: diff, fixture: fixture.name, stage: "Signal RGB 320x200")
        }
    }

    func testPresentationOutputMatchesPeptoGoldens() throws {
        let peptoFixtureSettings = C64DisplaySettings(brightness: 50,
                                                      contrast: 100,
                                                      saturation: 50,
                                                      scanLines: true,
                                                      hanoverBars: true,
                                                      chromaSubsampling: true,
                                                      delayLine: true,
                                                      delayType: .uOnly1084,
                                                      chipRevision: .vicIINormal)
        for fixture in fixtures {
            let indexedImage = try indexedImage(for: fixture)
            let candidate = try renderer.render(c64Image(from: indexedImage),
                                                settings: peptoFixtureSettings,
                                                output: .presentation3x)
            let reference = try loadPixels(named: fixture.peptoPresentationResource)
            let diff = try PixelDiff(reference: reference,
                                     candidate: PixelBuffer(data: candidate.rgba,
                                                            width: candidate.width,
                                                            height: candidate.height))

            assert(diff: diff, fixture: fixture.name, stage: "Colodore Display 900x598")
        }
    }

    func testPublicRendererOutputSizes() throws {
        let image = C64IndexedImage(width: 320,
                                    height: 200,
                                    indices: [UInt8](repeating: 0, count: 320 * 200))

        XCTAssertEqual(try renderer.render(image, output: .signalRGB).size, PixelSize(width: 320, height: 200))
        XCTAssertEqual(try renderer.render(image, output: .presentation2x).size, PixelSize(width: 600, height: 399))
        XCTAssertEqual(try renderer.render(image, output: .presentation3x).size, PixelSize(width: 900, height: 598))
        XCTAssertEqual(try renderer.render(image, output: .squarePixels(scale: 3)).size, PixelSize(width: 960, height: 600))
    }

    func testCoreOutputGeometrySupportsArbitraryExpandedRasters() throws {
        XCTAssertEqual(try C64DisplayOutput.signalRGB.renderedSize(forWidth: 384, height: 272),
                       C64DisplayImageSize(width: 384, height: 272))
        XCTAssertEqual(try C64DisplayOutput.presentation2x.renderedSize(forWidth: 384, height: 272),
                       C64DisplayImageSize(width: 720, height: 543))
        XCTAssertEqual(try C64DisplayOutput.presentation3x.renderedSize(forWidth: 384, height: 272),
                       C64DisplayImageSize(width: 1080, height: 814))
        XCTAssertEqual(try C64DisplayOutput.squarePixels(scale: 2).renderedSize(forWidth: 384, height: 272),
                       C64DisplayImageSize(width: 768, height: 544))
    }

    func testDisplayKitDefaultsMatchPublicContract() {
        XCTAssertEqual(C64DisplaySettings.default,
                       C64DisplaySettings(brightness: 50,
                                          contrast: 100,
                                          saturation: 50,
                                          scanLines: true,
                                          hanoverBars: false,
                                          chromaSubsampling: true,
                                          delayLine: true,
                                          delayType: .fullChroma,
                                          chipRevision: .vicIINormal))
    }

    func testScanlineCadenceFollowsPeptoDoubleAndTripleSizes() throws {
        let image = C64IndexedImage(width: 320,
                                    height: 200,
                                    indices: [UInt8](repeating: 12, count: 320 * 200))
        let baseSettings = C64DisplaySettings(scanLines: false,
                                              hanoverBars: false,
                                              chromaSubsampling: false,
                                              delayLine: false)
        let scanlineSettings = C64DisplaySettings(scanLines: true,
                                                  hanoverBars: false,
                                                  chromaSubsampling: false,
                                                  delayLine: false)

        let doubleBaseline = try renderer.render(image, settings: baseSettings, output: .presentation2x)
        let doubleScanlines = try renderer.render(image, settings: scanlineSettings, output: .presentation2x)
        XCTAssertEqual(try rowDelta(doubleScanlines, from: doubleBaseline, y: 20), 0)
        XCTAssertGreaterThan(try rowDelta(doubleScanlines, from: doubleBaseline, y: 21), 0)
        XCTAssertEqual(try rowDelta(doubleScanlines, from: doubleBaseline, y: 22), 0)
        XCTAssertGreaterThan(try rowDelta(doubleScanlines, from: doubleBaseline, y: 23), 0)

        let squareDoubleBaseline = try renderer.render(image, settings: baseSettings, output: .squarePixels(scale: 2))
        let squareDoubleScanlines = try renderer.render(image, settings: scanlineSettings, output: .squarePixels(scale: 2))
        XCTAssertEqual(try rowDelta(squareDoubleScanlines, from: squareDoubleBaseline, y: 20), 0)
        XCTAssertGreaterThan(try rowDelta(squareDoubleScanlines, from: squareDoubleBaseline, y: 21), 0)
        XCTAssertEqual(try rowDelta(squareDoubleScanlines, from: squareDoubleBaseline, y: 22), 0)
        XCTAssertGreaterThan(try rowDelta(squareDoubleScanlines, from: squareDoubleBaseline, y: 23), 0)

        let tripleBaseline = try renderer.render(image, settings: baseSettings, output: .presentation3x)
        let tripleScanlines = try renderer.render(image, settings: scanlineSettings, output: .presentation3x)
        XCTAssertEqual(try rowDelta(tripleScanlines, from: tripleBaseline, y: 30), 0)
        XCTAssertGreaterThan(try rowDelta(tripleScanlines, from: tripleBaseline, y: 31), 0)
        XCTAssertGreaterThan(try rowDelta(tripleScanlines, from: tripleBaseline, y: 32), 0)
        XCTAssertEqual(try rowDelta(tripleScanlines, from: tripleBaseline, y: 33), 0)
    }

    func testMetalSignalRGBPalettePathMatchesCPUReference() throws {
        let metalRenderer = C64DisplayMetalRenderer()
        let settingsCases = [
            ("no display effects", C64DisplaySettings(scanLines: false,
                                                      hanoverBars: false,
                                                      chromaSubsampling: false,
                                                      delayLine: false)),
            ("Hanover bars only", C64DisplaySettings(scanLines: false,
                                                     hanoverBars: true,
                                                     chromaSubsampling: false,
                                                     delayLine: false)),
            ("delay line only", C64DisplaySettings(scanLines: false,
                                                   hanoverBars: false,
                                                   chromaSubsampling: false,
                                                   delayLine: true)),
            ("Hanover bars plus delay line", C64DisplaySettings(scanLines: false,
                                                                hanoverBars: true,
                                                                chromaSubsampling: false,
                                                                delayLine: true)),
            ("full chroma delay line", C64DisplaySettings(scanLines: false,
                                                          hanoverBars: true,
                                                          chromaSubsampling: false,
                                                          delayLine: true,
                                                          delayType: .fullChroma)),
            ("chroma subsampling only", C64DisplaySettings(scanLines: false,
                                                           hanoverBars: false,
                                                           chromaSubsampling: true,
                                                           delayLine: false)),
            ("Hanover bars plus chroma subsampling", C64DisplaySettings(scanLines: false,
                                                                        hanoverBars: true,
                                                                        chromaSubsampling: true,
                                                                        delayLine: false)),
            ("chroma subsampling plus delay line", C64DisplaySettings(scanLines: false,
                                                                      hanoverBars: false,
                                                                      chromaSubsampling: true,
                                                                      delayLine: true)),
            ("Hanover bars plus chroma subsampling plus delay line", C64DisplaySettings(scanLines: false,
                                                                                       hanoverBars: true,
                                                                                       chromaSubsampling: true,
                                                                                       delayLine: true)),
            ("Hanover bars plus chroma subsampling plus full chroma delay line", C64DisplaySettings(scanLines: false,
                                                                                                   hanoverBars: true,
                                                                                                   chromaSubsampling: true,
                                                                                                   delayLine: true,
                                                                                                   delayType: .fullChroma)),
        ]

        for (settingsLabel, settings) in settingsCases {
            for fixture in fixtures {
                let indexedImage = try c64Image(from: indexedImage(for: fixture))
                let reference = try renderer.render(indexedImage,
                                                    settings: settings,
                                                    output: .signalRGB)
                let candidate: C64RenderedImage
                do {
                    candidate = try metalRenderer.render(indexedImage,
                                                         settings: settings,
                                                         output: .signalRGB)
                } catch {
                    XCTFail("\(fixture.name) \(settingsLabel) Metal signalRGB palette path threw \(error).")
                    continue
                }

                XCTAssertEqual(candidate.width, reference.width, "\(fixture.name) \(settingsLabel) width")
                XCTAssertEqual(candidate.height, reference.height, "\(fixture.name) \(settingsLabel) height")
                XCTAssertEqual(candidate.rgba.count, reference.rgba.count, "\(fixture.name) \(settingsLabel) byte count")
                if let mismatch = zip(candidate.rgba, reference.rgba).enumerated().first(where: { $0.element.0 != $0.element.1 }) {
                    XCTFail("\(fixture.name) \(settingsLabel) first Metal/CPU byte mismatch at \(mismatch.offset): metal \(mismatch.element.0), cpu \(mismatch.element.1).")
                }
            }
        }
    }

    func testMetalPresentationPathMatchesCPUReference() throws {
        let metalRenderer = C64DisplayMetalRenderer()
        let settingsCases = [
            ("no display effects", C64DisplaySettings(scanLines: false,
                                                      hanoverBars: false,
                                                      chromaSubsampling: false,
                                                      delayLine: false)),
            ("default signal effects", C64DisplaySettings(scanLines: false)),
            ("scanlines only", C64DisplaySettings(scanLines: true,
                                                  hanoverBars: false,
                                                  chromaSubsampling: false,
                                                  delayLine: false)),
            ("default display effects", C64DisplaySettings()),
        ]

        for (settingsLabel, settings) in settingsCases {
            for fixture in fixtures {
                let indexedImage = try c64Image(from: indexedImage(for: fixture))
                let reference = try renderer.render(indexedImage,
                                                    settings: settings,
                                                    output: .presentation3x)
                let candidate: C64RenderedImage
                do {
                    candidate = try metalRenderer.render(indexedImage,
                                                         settings: settings,
                                                         output: .presentation3x)
                } catch {
                    XCTFail("\(fixture.name) \(settingsLabel) Metal presentation path threw \(error).")
                    continue
                }

                XCTAssertEqual(candidate.width, reference.width, "\(fixture.name) \(settingsLabel) width")
                XCTAssertEqual(candidate.height, reference.height, "\(fixture.name) \(settingsLabel) height")
                XCTAssertEqual(candidate.rgba.count, reference.rgba.count, "\(fixture.name) \(settingsLabel) byte count")

                let diff = try PixelDiff(reference: reference.pixelBuffer,
                                         candidate: candidate.pixelBuffer)
                let context = "\(fixture.name) \(settingsLabel) Metal presentation: \(diff.summary)"
                let acceptedMaxChannelDifference = settings.scanLines
                    ? Self.acceptedMetalScanlinePresentationMaxChannelDifference
                    : Self.acceptedMetalPresentationMaxChannelDifference
                let acceptedMeanChannelDifference = settings.scanLines
                    ? Self.acceptedMetalScanlinePresentationMeanChannelDifference
                    : Self.acceptedMetalPresentationMeanChannelDifference

                XCTAssertLessThanOrEqual(diff.maxChannelDifference,
                                         acceptedMaxChannelDifference,
                                         context)
                XCTAssertLessThanOrEqual(diff.meanChannelDifference,
                                         acceptedMeanChannelDifference,
                                         context)
            }
        }
    }

    func testMetalTexturePathMatchesByteRenderer() throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(),
                                   "Metal is required for the full golden suite.")
        let commandQueue = try XCTUnwrap(device.makeCommandQueue(),
                                         "A Metal command queue is required for this test.")

        let metalRenderer = C64DisplayMetalRenderer(device: device)
        let indexedImage = try c64Image(from: indexedImage(for: fixtures[0]))
        let byteReference = try metalRenderer.render(indexedImage, output: .presentation3x)
        let textureResult = try metalRenderer.renderTexture(indexedImage, output: .presentation3x)
        let texturePixels = try pixels(from: textureResult.texture,
                                       width: textureResult.width,
                                       height: textureResult.height,
                                       commandQueue: commandQueue)

        XCTAssertEqual(textureResult.width, byteReference.width)
        XCTAssertEqual(textureResult.height, byteReference.height)
        XCTAssertEqual(texturePixels, byteReference.rgba)

        let session = try metalRenderer.makeSession(for: indexedImage)
        let sessionTexture = try metalRenderer.makeTexture(for: indexedImage, output: .presentation3x)
        let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
        try session.encodeRender(output: .presentation3x,
                                 into: sessionTexture,
                                 commandBuffer: commandBuffer)
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        XCTAssertNil(commandBuffer.error)

        let sessionPixels = try pixels(from: sessionTexture,
                                       width: byteReference.width,
                                       height: byteReference.height,
                                       commandQueue: commandQueue)
        XCTAssertEqual(sessionPixels, byteReference.rgba)
    }

    /// A session uploads its settings-derived signal buffers only when the
    /// settings change, so a live calibration drag must still take effect on a
    /// session that has already rendered — in both directions.
    func testSessionPicksUpSettingsChangesAcrossRenders() throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(),
                                   "Metal is required for the full golden suite.")
        let commandQueue = try XCTUnwrap(device.makeCommandQueue(),
                                         "A Metal command queue is required for this test.")

        let metalRenderer = C64DisplayMetalRenderer(device: device)
        let indexedImage = try c64Image(from: indexedImage(for: fixtures[0]))
        var brighter = C64DisplaySettings.default
        brighter.brightness = 80

        let defaultReference = try metalRenderer.render(indexedImage,
                                                        settings: .default,
                                                        output: .presentation3x)
        let brighterReference = try metalRenderer.render(indexedImage,
                                                         settings: brighter,
                                                         output: .presentation3x)
        XCTAssertNotEqual(defaultReference.rgba, brighterReference.rgba,
                          "Brightness must change the rendered output for this test to mean anything.")

        let session = try metalRenderer.makeSession(for: indexedImage)
        let texture = try metalRenderer.makeTexture(for: indexedImage, output: .presentation3x)

        func renderThroughSession(_ settings: C64DisplaySettings) throws -> [UInt8] {
            let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
            try session.encodeRender(settings: settings,
                                     output: .presentation3x,
                                     into: texture,
                                     commandBuffer: commandBuffer)
            commandBuffer.commit()
            commandBuffer.waitUntilCompleted()
            XCTAssertNil(commandBuffer.error)
            return try pixels(from: texture,
                              width: defaultReference.width,
                              height: defaultReference.height,
                              commandQueue: commandQueue)
        }

        XCTAssertEqual(try renderThroughSession(.default), defaultReference.rgba)
        XCTAssertEqual(try renderThroughSession(brighter), brighterReference.rgba)
        XCTAssertEqual(try renderThroughSession(.default), defaultReference.rgba)
    }

    func testAcceptedImportMappingRendersThroughMetalAt2xDefaults() throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice(),
                                   "Metal is required for the full golden suite.")
        let commandQueue = try XCTUnwrap(device.makeCommandQueue(),
                                         "A Metal command queue is required for this test.")

        let blackish = C64RGBColor(r: 5, g: 5, b: 5)
        let redish = C64RGBColor(r: 124, g: 45, b: 52)
        let cyanish = C64RGBColor(r: 115, g: 205, b: 199)
        let greenish = C64RGBColor(r: 86, g: 170, b: 77)
        let blueish = C64RGBColor(r: 46, g: 44, b: 155)
        let whiteish = C64RGBColor(r: 248, g: 248, b: 248)
        let sourceColors = [blackish, redish, cyanish, greenish, blueish, whiteish]

        var importedPixels: [C64RGBColor] = []
        for y in 0..<8 {
            for x in 0..<16 {
                importedPixels.append(sourceColors[((x / 4) + y) % sourceColors.count])
            }
        }

        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgbaBytes(importedPixels),
                                                          width: 16,
                                                          height: 8)

        guard case .needsMapping(let proposal) = analysis else {
            return XCTFail("Near-C64 RGB pixels should require a proposal before rendering.")
        }

        let acceptedImage = try proposal.acceptedImage()
        XCTAssertEqual(acceptedImage.width, 16)
        XCTAssertEqual(acceptedImage.height, 8)
        XCTAssertEqual(acceptedImage.indices.count, 16 * 8)
        XCTAssertGreaterThan(Set(acceptedImage.indices).count, 1)

        let output = C64DisplayOutput.presentation2x
        XCTAssertEqual(try output.renderedSize(for: acceptedImage),
                       C64DisplayImageSize(width: 30, height: 15))

        let cpuReference = try renderer.render(acceptedImage,
                                               settings: .default,
                                               output: output)
        let metalRenderer = C64DisplayMetalRenderer(device: device)
        let metalBytes = try metalRenderer.render(acceptedImage,
                                                  settings: .default,
                                                  output: output)

        XCTAssertEqual(metalBytes.width, cpuReference.width)
        XCTAssertEqual(metalBytes.height, cpuReference.height)
        XCTAssertEqual(metalBytes.rgba.count, cpuReference.rgba.count)
        XCTAssertTrue(stride(from: 3, to: metalBytes.rgba.count, by: 4).allSatisfy { metalBytes.rgba[$0] == 255 })

        var uniqueMetalRGBValues = Set<UInt32>()
        for offset in stride(from: 0, to: metalBytes.rgba.count, by: 4) {
            let red = UInt32(metalBytes.rgba[offset]) << 16
            let green = UInt32(metalBytes.rgba[offset + 1]) << 8
            let blue = UInt32(metalBytes.rgba[offset + 2])
            uniqueMetalRGBValues.insert(red | green | blue)
        }
        XCTAssertGreaterThan(uniqueMetalRGBValues.count, 1)

        let diff = try PixelDiff(reference: cpuReference.pixelBuffer,
                                 candidate: metalBytes.pixelBuffer)
        XCTAssertLessThanOrEqual(diff.maxChannelDifference,
                                 Self.acceptedMetalScanlinePresentationMaxChannelDifference,
                                 diff.summary)
        XCTAssertLessThanOrEqual(diff.meanChannelDifference,
                                 Self.acceptedMetalScanlinePresentationMeanChannelDifference,
                                 diff.summary)

        let session = try metalRenderer.makeSession(for: acceptedImage)
        let sessionTexture = try metalRenderer.makeTexture(for: acceptedImage, output: output)
        let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
        try session.encodeRender(settings: .default,
                                 output: output,
                                 into: sessionTexture,
                                 commandBuffer: commandBuffer)
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()
        XCTAssertNil(commandBuffer.error)

        let sessionPixels = try pixels(from: sessionTexture,
                                       width: metalBytes.width,
                                       height: metalBytes.height,
                                       commandQueue: commandQueue)
        XCTAssertEqual(sessionPixels, metalBytes.rgba)
    }

    func testMetalRendererReportsUnavailableForUnsupportedPaths() {
        let renderer = C64DisplayMetalRenderer(device: nil)
        let image = C64IndexedImage(width: 1, height: 1, indices: [0])

        XCTAssertThrowsError(try renderer.render(image,
                                                 settings: C64DisplaySettings(scanLines: false),
                                                 output: .signalRGB)) { error in
            XCTAssertEqual(error as? C64DisplayRendererError, .backendUnavailable)
        }
    }

    func testImportAnalyzerLoadsCanonicalPalettePixelsDirectly() throws {
        let colors = C64ImageImportAnalyzer.canonicalPalette
        let rgba = rgbaBytes([
            colors[0],
            colors[2],
            colors[6],
            colors[15],
        ])

        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba,
                                                          width: 2,
                                                          height: 2)

        guard case .alreadyCanonical(let indexedImage) = analysis else {
            return XCTFail("Canonical Colodore pixels should not require a mapping proposal.")
        }

        XCTAssertEqual(indexedImage, C64IndexedImage(width: 2,
                                                     height: 2,
                                                     indices: [0, 2, 6, 15]))
    }

    func testImportAnalyzerRejectsImagesOverSixteenColors() throws {
        let colors = (0..<17).map { index in
            C64RGBColor(r: UInt8(index),
                        g: UInt8(index * 3),
                        b: UInt8(index * 7))
        }

        XCTAssertThrowsError(try C64ImageImportAnalyzer.analyze(rgba: rgbaBytes(colors),
                                                                width: 17,
                                                                height: 1)) { error in
            XCTAssertEqual(error as? C64ImageImportError,
                           .tooManyColors(count: 17, maximum: 16))
        }
    }

    func testImportAnalyzerExcludesFullyTransparentPixelsFromMapping() throws {
        let visibleRed = C64RGBColor(r: 124, g: 45, b: 52)
        let transparentBlue = C64RGBColor(r: 46, g: 44, b: 155)
        let rgba = [
            visibleRed.r, visibleRed.g, visibleRed.b, 255,
            transparentBlue.r, transparentBlue.g, transparentBlue.b, 0,
        ]

        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba,
                                                          width: 2,
                                                          height: 1)

        guard case .needsMapping(let proposal) = analysis else {
            return XCTFail("Visible pixels should produce a mapping proposal.")
        }

        XCTAssertEqual(proposal.sourceColors, [visibleRed])
        XCTAssertEqual(proposal.transparentPixelMask, [false, true])
        let acceptedImage = try proposal.acceptedImage()
        XCTAssertEqual(acceptedImage.indices, [2, 0])
    }

    func testImportAnalyzerRejectsPartialTransparency() {
        let red = C64RGBColor(r: 124, g: 45, b: 52)
        XCTAssertThrowsError(try C64ImageImportAnalyzer.analyze(rgba: [red.r, red.g, red.b, 128],
                                                                width: 1,
                                                                height: 1)) { error in
            XCTAssertEqual(error as? C64ImageImportError,
                           .partiallyTransparentPixel(alpha: 128))
        }
    }

    func testImportAnalyzerProposesDeterministicC64Mappings() throws {
        let blackish = C64RGBColor(r: 5, g: 5, b: 5)
        let redish = C64RGBColor(r: 124, g: 45, b: 52)
        let cyanish = C64RGBColor(r: 115, g: 205, b: 199)
        let whiteish = C64RGBColor(r: 248, g: 248, b: 248)
        let rgba = rgbaBytes([cyanish, redish, whiteish, blackish])

        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba,
                                                          width: 4,
                                                          height: 1)

        guard case .needsMapping(let proposal) = analysis else {
            return XCTFail("Near-C64 RGB pixels should produce a mapping proposal.")
        }

        // Pixel order is the analyzer's output order: it sees pixels and no
        // palette, so the only order it can report is the one it met them in.
        // The proposed palette stays aligned to that.
        XCTAssertEqual(proposal.sourceColors, [cyanish, redish, whiteish, blackish])
        XCTAssertEqual(mappingDictionary(from: proposal.proposedMappings), [
            blackish: 0,
            redish: 2,
            cyanish: 3,
            whiteish: 1,
        ])
        XCTAssertEqual(proposal.proposedTargetPalette.prefix(4), [
            C64ImageImportAnalyzer.canonicalPalette[3],
            C64ImageImportAnalyzer.canonicalPalette[2],
            C64ImageImportAnalyzer.canonicalPalette[1],
            C64ImageImportAnalyzer.canonicalPalette[0],
        ])
        XCTAssertEqual(proposal.proposedTargetPalette.count, 16)

        // Unchanged by the reordering above, and the point of asserting it
        // here: each pixel resolves through its own color, so which row a color
        // is listed on never reaches the image.
        let acceptedImage = try proposal.acceptedImage()
        XCTAssertEqual(acceptedImage.indices, [3, 2, 1, 0])
    }

    func testImportPNGFixturesAnalyzeAndRenderAt3x() throws {
        for fixture in importPNGFixtures {
            let source = try loadImportFixture(fixture)
            let analysis = try C64ImageImportAnalyzer.analyze(rgba: source.data,
                                                              width: source.width,
                                                              height: source.height)
            let image: C64IndexedImage
            switch analysis {
            case .alreadyCanonical(let indexedImage):
                image = indexedImage
            case .needsMapping(let proposal):
                image = try proposal.acceptedImage()
            }

            XCTAssertEqual(image.width, 320, "\(fixture.name) imported width")
            XCTAssertEqual(image.height, 200, "\(fixture.name) imported height")
            XCTAssertEqual(image.indices.count, 320 * 200, "\(fixture.name) index count")

            let rendered = try renderer.render(image, output: .presentation3x)
            XCTAssertEqual(rendered.width, 900, "\(fixture.name) rendered width")
            XCTAssertEqual(rendered.height, 598, "\(fixture.name) rendered height")
            XCTAssertEqual(rendered.rgba.count, 900 * 598 * 4, "\(fixture.name) rendered byte count")
        }
    }

    func testImportProposalAppliesCallerRevisedMapping() throws {
        let blackish = C64RGBColor(r: 5, g: 5, b: 5)
        let whiteish = C64RGBColor(r: 248, g: 248, b: 248)
        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgbaBytes([blackish, whiteish, blackish]),
                                                          width: 3,
                                                          height: 1)

        guard case .needsMapping(let proposal) = analysis else {
            return XCTFail("Near-C64 RGB pixels should produce a mapping proposal.")
        }

        let revisedMappings = [
            C64SourceColorMapping(sourceColor: blackish, targetIndex: 6),
            C64SourceColorMapping(sourceColor: whiteish, targetIndex: 1),
        ]
        let revisedImage = try proposal.indexedImage(applying: revisedMappings)

        XCTAssertEqual(revisedImage.indices, [6, 1, 6])
    }

    func testImportProposalRejectsDuplicateTargetMappings() throws {
        let blackish = C64RGBColor(r: 5, g: 5, b: 5)
        let whiteish = C64RGBColor(r: 248, g: 248, b: 248)
        let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgbaBytes([blackish, whiteish]),
                                                          width: 2,
                                                          height: 1)

        guard case .needsMapping(let proposal) = analysis else {
            return XCTFail("Near-C64 RGB pixels should produce a mapping proposal.")
        }

        XCTAssertThrowsError(try proposal.indexedImage(applying: [
            C64SourceColorMapping(sourceColor: blackish, targetIndex: 1),
            C64SourceColorMapping(sourceColor: whiteish, targetIndex: 1),
        ])) { error in
            XCTAssertEqual(error as? C64ImageImportError, .duplicateTargetIndex(1))
        }
    }

    func testIndexedPNGEncoderWritesCanonicalPaletteAndPackedIndices() throws {
        let image = C64IndexedImage(width: 3,
                                    height: 2,
                                    indices: [0, 1, 2,
                                              3, 4, 5])

        let png = try C64IndexedPNGEncoder.encode(image)
        let bytes = [UInt8](png)
        XCTAssertEqual(Array(bytes.prefix(8)), [137, 80, 78, 71, 13, 10, 26, 10])

        let chunks = try pngChunks(in: bytes)
        XCTAssertEqual(chunks.map(\.type), ["IHDR", "PLTE", "IDAT", "IEND"])

        let ihdr = try XCTUnwrap(chunks.first { $0.type == "IHDR" }?.payload)
        XCTAssertEqual(ihdr, [
            0, 0, 0, 3,
            0, 0, 0, 2,
            4,
            3,
            0,
            0,
            0,
        ])

        let plte = try XCTUnwrap(chunks.first { $0.type == "PLTE" }?.payload)
        XCTAssertEqual(plte.count, C64ImageImportAnalyzer.canonicalPalette.count * 3)
        XCTAssertEqual(plte, C64ImageImportAnalyzer.canonicalPalette.flatMap { [$0.r, $0.g, $0.b] })

        let idat = try XCTUnwrap(chunks.first { $0.type == "IDAT" }?.payload)
        XCTAssertEqual(try inflatedZlibPayload(from: idat), [
            0, 0x01, 0x20,
            0, 0x34, 0x50,
        ])
    }

    func testIndexedPNGEncoderWritesTransparentPaletteEntry() throws {
        let image = C64IndexedImage(width: 3, height: 1, indices: [2, 6, 1])
        let png = try C64IndexedPNGEncoder.encode(image,
                                                   transparentPixels: [false, true, false])
        let chunks = try pngChunks(in: [UInt8](png))

        XCTAssertEqual(chunks.map(\.type), ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"])
        let ihdr = try XCTUnwrap(chunks.first { $0.type == "IHDR" }?.payload)
        XCTAssertEqual(ihdr[8], 8)
        let plte = try XCTUnwrap(chunks.first { $0.type == "PLTE" }?.payload)
        XCTAssertEqual(plte.count, 17 * 3)
        // Canonical imports recognize the palette by matching the first
        // 16 palette entries, so the reserved transparent entry must be
        // appended after them rather than displacing any of them.
        XCTAssertEqual(Array(plte.prefix(16 * 3)),
                       C64ImageImportAnalyzer.canonicalPalette.flatMap { [$0.r, $0.g, $0.b] })
        XCTAssertEqual(try XCTUnwrap(chunks.first { $0.type == "tRNS" }?.payload),
                       [UInt8](repeating: 255, count: 16) + [0])
        let idat = try XCTUnwrap(chunks.first { $0.type == "IDAT" }?.payload)
        XCTAssertEqual(try inflatedZlibPayload(from: idat), [0, 2, 16, 1])
    }

    private func indexedImage(for fixture: GoldenFixture) throws -> ColodoreIndexedImage {
        let cgImage = try loadCGImage(named: fixture.inputResource)
        let indexedImage = try XCTUnwrap(ColodoreIndexedImage(cgImage: cgImage,
                                                              palette: ColodorePaletteReference.expectedDefaultVICII))
        XCTAssertTrue(indexedImage.allColorsMatched,
                      "\(fixture.name) contains colors outside the canonical Colodore palette: \(indexedImage.unmatchedColors.map(\.hexString).joined(separator: ", "))")
        XCTAssertEqual(indexedImage.width, 320, "\(fixture.name) should enter the renderer as expanded display pixels.")
        XCTAssertEqual(indexedImage.height, 200, "\(fixture.name) should enter the renderer as a 200-line display image.")
        return indexedImage
    }

    private func c64Image(from indexedImage: ColodoreIndexedImage) -> C64IndexedImage {
        C64IndexedImage(width: indexedImage.width,
                        height: indexedImage.height,
                        indices: indexedImage.indices)
    }

    private func rowDelta(_ candidate: C64RenderedImage, from reference: C64RenderedImage, y: Int) throws -> Int {
        XCTAssertEqual(candidate.width, reference.width)
        XCTAssertEqual(candidate.height, reference.height)
        XCTAssertTrue((0..<candidate.height).contains(y))

        let rowStart = y * candidate.width * 4
        var total = 0
        for offset in stride(from: rowStart, to: rowStart + candidate.width * 4, by: 4) {
            total += abs(Int(candidate.rgba[offset]) - Int(reference.rgba[offset]))
            total += abs(Int(candidate.rgba[offset + 1]) - Int(reference.rgba[offset + 1]))
            total += abs(Int(candidate.rgba[offset + 2]) - Int(reference.rgba[offset + 2]))
        }
        return total
    }

    private func rgbaBytes(_ colors: [C64RGBColor]) -> [UInt8] {
        colors.flatMap { color in
            [color.r, color.g, color.b, 255]
        }
    }

    private func mappingDictionary(from mappings: [C64SourceColorMapping]) -> [C64RGBColor: UInt8] {
        Dictionary(uniqueKeysWithValues: mappings.map { ($0.sourceColor, $0.targetIndex) })
    }

    private func pngChunks(in bytes: [UInt8]) throws -> [(type: String, payload: [UInt8])] {
        var offset = 8
        var chunks: [(type: String, payload: [UInt8])] = []

        while offset < bytes.count {
            XCTAssertLessThanOrEqual(offset + 12, bytes.count)
            let length = Int(bigEndianUInt32(bytes, at: offset))
            let typeStart = offset + 4
            let payloadStart = offset + 8
            let payloadEnd = payloadStart + length
            let crcEnd = payloadEnd + 4
            XCTAssertLessThanOrEqual(crcEnd, bytes.count)

            let type = String(decoding: bytes[typeStart..<payloadStart], as: UTF8.self)
            chunks.append((type: type, payload: Array(bytes[payloadStart..<payloadEnd])))
            offset = crcEnd

            if type == "IEND" {
                break
            }
        }

        return chunks
    }

    /// The scanlines an IDAT carries, whichever way the encoder wrote them.
    ///
    /// This used to parse stored deflate blocks by hand, which asserted the
    /// encoding as much as the content: it read the block header, trusted the
    /// length field, and sliced the payload out. Now that the encoder deflates
    /// when that is smaller and stores only when it is not, a test written that
    /// way passes or fails on which branch a four-byte fixture happened to take
    /// rather than on the bytes being right. Inflating covers both branches and
    /// checks the thing the test is named for.
    ///
    /// The zlib header is still asserted, because the encoder writes that
    /// framing itself in both branches and a wrong one would be its bug.
    private func inflatedZlibPayload(from bytes: [UInt8]) throws -> [UInt8] {
        XCTAssertGreaterThanOrEqual(bytes.count, 7)
        XCTAssertEqual(Array(bytes.prefix(2)), [0x78, 0x01])

        let deflated = Data(bytes.dropFirst(2).dropLast(4))
        let capacity = max(bytes.count * 16, 1024)
        var inflated = [UInt8](repeating: 0, count: capacity)
        let written = deflated.withUnsafeBytes { source -> Int in
            guard let sourceBase = source.bindMemory(to: UInt8.self).baseAddress else { return 0 }
            return compression_decode_buffer(&inflated, capacity,
                                             sourceBase, deflated.count,
                                             nil, COMPRESSION_ZLIB)
        }
        XCTAssertGreaterThan(written, 0, "IDAT did not inflate")

        let payload = Array(inflated.prefix(written))
        XCTAssertEqual(bigEndianUInt32(Array(bytes.suffix(4)), at: 0),
                       adler32(payload),
                       "adler32 trailer does not match the inflated payload")
        return payload
    }

    private func adler32(_ bytes: [UInt8]) -> UInt32 {
        var a: UInt32 = 1
        var b: UInt32 = 0
        for byte in bytes {
            a = (a + UInt32(byte)) % 65_521
            b = (b + a) % 65_521
        }
        return (b << 16) | a
    }

    private func bigEndianUInt32(_ bytes: [UInt8], at offset: Int) -> UInt32 {
        (UInt32(bytes[offset]) << 24) |
        (UInt32(bytes[offset + 1]) << 16) |
        (UInt32(bytes[offset + 2]) << 8) |
        UInt32(bytes[offset + 3])
    }

    private func assert(diff: PixelDiff, fixture: String, stage: String) {
        let context = "\(fixture) \(stage): \(diff.summary)"
        XCTAssertLessThanOrEqual(diff.maxChannelDifference,
                                 Self.acceptedMaxChannelDifference,
                                 context)
        XCTAssertLessThanOrEqual(diff.meanChannelDifference,
                                 Self.acceptedMeanChannelDifference,
                                 context)
    }

    private func loadPixels(named resourceName: String) throws -> PixelBuffer {
        let cgImage = try loadCGImage(named: resourceName)
        let width = cgImage.width
        let height = cgImage.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)

        let context = try XCTUnwrap(CGContext(data: &pixels,
                                              width: width,
                                              height: height,
                                              bitsPerComponent: 8,
                                              bytesPerRow: width * 4,
                                              space: CGColorSpaceCreateDeviceRGB(),
                                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.interpolationQuality = .none
        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))

        return PixelBuffer(data: pixels, width: width, height: height)
    }

    private func loadImportFixture(_ fixture: ImportPNGFixture) throws -> PixelBuffer {
        let directory = fixture.filename == "129117.png" ? "ImportPNGs" : "PaletteMappings"
        let url = try bundledFixtureURL(named: fixture.filename, subdirectory: directory)
        let imageSource = try XCTUnwrap(CGImageSourceCreateWithURL(url as CFURL, nil),
                                        "Could not load \(url.path)")
        let cgImage = try XCTUnwrap(CGImageSourceCreateImageAtIndex(imageSource, 0, nil),
                                    "Could not decode \(url.path)")
        let width = cgImage.width
        let height = cgImage.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)

        let context = try XCTUnwrap(CGContext(data: &pixels,
                                              width: width,
                                              height: height,
                                              bitsPerComponent: 8,
                                              bytesPerRow: width * 4,
                                              space: CGColorSpaceCreateDeviceRGB(),
                                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.interpolationQuality = .none
        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))

        return PixelBuffer(data: pixels, width: width, height: height)
    }

    private func loadCGImage(named resourceName: String) throws -> CGImage {
        let url = try bundledFixtureURL(named: resourceName + ".png", subdirectory: "Goldens")
        let imageSource = try XCTUnwrap(CGImageSourceCreateWithURL(url as CFURL, nil),
                                        "Could not load \(url.path)")
        return try XCTUnwrap(CGImageSourceCreateImageAtIndex(imageSource, 0, nil),
                             "Could not decode \(url.path)")
    }

    private func pixels(from texture: MTLTexture,
                        width: Int,
                        height: Int,
                        commandQueue: MTLCommandQueue) throws -> [UInt8] {
        let byteCount = width * height * 4
        let readbackBuffer = try XCTUnwrap(texture.device.makeBuffer(length: byteCount,
                                                                     options: .storageModeShared))
        let commandBuffer = try XCTUnwrap(commandQueue.makeCommandBuffer())
        let blitEncoder = try XCTUnwrap(commandBuffer.makeBlitCommandEncoder())
        blitEncoder.copy(from: texture,
                         sourceSlice: 0,
                         sourceLevel: 0,
                         sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                         sourceSize: MTLSize(width: width, height: height, depth: 1),
                         to: readbackBuffer,
                         destinationOffset: 0,
                         destinationBytesPerRow: width * 4,
                         destinationBytesPerImage: byteCount)
        blitEncoder.endEncoding()
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()

        XCTAssertNil(commandBuffer.error)

        let pointer = readbackBuffer.contents().bindMemory(to: UInt8.self, capacity: byteCount)
        return Array(UnsafeBufferPointer(start: pointer, count: byteCount))
    }

    private func bundledFixtureURL(named filename: String, subdirectory: String) throws -> URL {
        try XCTUnwrap(Bundle.module.url(forResource: filename,
                                        withExtension: nil,
                                        subdirectory: "Resources/" + subdirectory),
                       "Missing package fixture: \(subdirectory)/\(filename)")
    }

}

private struct GoldenFixture {
    let name: String
    let inputResource: String
    let peptoStageResource: String
    let peptoPresentationResource: String
}

private struct ImportPNGFixture {
    let name: String
    let filename: String
}

private struct PixelBuffer {
    let data: [UInt8]
    let width: Int
    let height: Int
}

private struct PixelSize: Equatable {
    let width: Int
    let height: Int
}

private extension C64RenderedImage {
    var size: PixelSize {
        PixelSize(width: width, height: height)
    }

    var pixelBuffer: PixelBuffer {
        PixelBuffer(data: rgba, width: width, height: height)
    }
}

private struct PixelDiff {
    let mismatchedPixels: Int
    let pixelCount: Int
    let maxChannelDifference: Int
    let meanChannelDifference: Double

    var summary: String {
        "\(mismatchedPixels) / \(pixelCount) px, max \(maxChannelDifference), mean \(String(format: "%.3f", meanChannelDifference))"
    }

    init(reference: PixelBuffer, candidate: PixelBuffer) throws {
        XCTAssertEqual(reference.width, candidate.width)
        XCTAssertEqual(reference.height, candidate.height)
        XCTAssertEqual(reference.data.count, candidate.data.count)

        pixelCount = reference.width * reference.height
        var mismatchedPixels = 0
        var maxChannelDifference = 0
        var channelDifferenceTotal = 0

        for pixelIndex in 0..<pixelCount {
            let offset = pixelIndex * 4
            var pixelMismatch = false

            for channel in 0..<3 {
                let difference = abs(Int(reference.data[offset + channel]) - Int(candidate.data[offset + channel]))
                if difference > 0 {
                    pixelMismatch = true
                }
                maxChannelDifference = max(maxChannelDifference, difference)
                channelDifferenceTotal += difference
            }

            if pixelMismatch {
                mismatchedPixels += 1
            }
        }

        self.mismatchedPixels = mismatchedPixels
        self.maxChannelDifference = maxChannelDifference
        self.meanChannelDifference = Double(channelDifferenceTotal) / Double(pixelCount * 3)
    }
}
