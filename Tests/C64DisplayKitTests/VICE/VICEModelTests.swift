@testable import C64DisplayKit
import XCTest

final class VICEReferenceFrameTests: XCTestCase {
    /// The reference frames decode to the conformance hashes, so they can locate differences.
    func testReferenceFramesMatchTheirHashes() throws {
        for vector in VICEConformance.all {
            let url = VICEConformance.referenceURL(vector)
            let image = try VICEConformance.referenceImage(url)
            XCTAssertEqual(image.width, 768)
            XCTAssertEqual(image.height, 544)
            XCTAssertEqual(VICEConformance.sha256(image.rgba), vector.hash, url.lastPathComponent)
        }
    }
}

final class VICEDerivedValueTests: XCTestCase {
    func testTintActsInWholeUnits() {
        XCTAssertEqual(VICETables(settings: VICEConformance.secondProofOfConcept).tint, -2)
        XCTAssertEqual(VICETables(settings: VICEConformance.pulledBack).tint, 0)
        XCTAssertEqual(VICETables(settings: .default).tint, 0)
    }

    func testLumaWeights() {
        let tables = VICETables(settings: .default)
        XCTAssertEqual(tables.sideWeight, 32)
        XCTAssertEqual(tables.centerWeight, 191)
        XCTAssertEqual(VICETables(settings: VICEConformance.stress).sideWeight, 64)
    }

    func testBetweenLineCurveIsShadedPictureCurveAtWholeSteps() {
        var settings = C64VICESettings.default
        settings.scanlineShade = 1000
        let tables = VICETables(settings: settings)
        XCTAssertEqual(tables.between.count, 1536)
        for k in VICETables.pictureRange {
            XCTAssertEqual(tables.between[(k + 256) * 2], tables.picture[k + 256], "k \(k)")
        }
    }
}

/// The renderer reads frames as VICE's draw buffer holds them.
final class VICEDrawBufferTests: XCTestCase {
    private func pixel(_ image: C64RenderedImage, _ x: Int, _ y: Int) -> [UInt8] {
        let p = (y * image.width + x) * 4
        return Array(image.rgba[p..<(p + 3)])
    }

    /// Raster lines lie back to back, so the column after a row's end is the next row's first pixel.
    func testRowEndsContinueIntoTheAdjacentRows() {
        var indices = [UInt8](repeating: 0, count: 16 * 4)
        indices[2 * 16] = 1
        let image = VICERenderEngine.render(VICEFrame(width: 16, height: 4, indices: indices), settings: .default)
        XCTAssertNotEqual(pixel(image, 31, 2), [0, 0, 0], "Row 1 ends next to row 2's first pixel")
        XCTAssertEqual(pixel(image, 31, 6), [0, 0, 0], "Row 3 ends next to the undrawn line below")
    }

    /// The lines above and below the frame hold index 0 whatever the border, except that a frame starting on raster
    /// line 0 takes row 0's own sums as the line above.
    func testLinesAroundTheFrameHoldIndexZero() {
        let fromLine16 = VICERenderEngine.render(VICEFrame(width: 16, height: 6, filledWith: 14), settings: .default)
        XCTAssertNotEqual(pixel(fromLine16, 16, 0), pixel(fromLine16, 16, 4), "Row 0 averages chroma with index 0")
        let fromLine0 = VICERenderEngine.render(VICEFrame(width: 16, height: 6, firstRasterLine: 0, filledWith: 14),
                                               settings: .default)
        XCTAssertEqual(pixel(fromLine0, 16, 0), pixel(fromLine0, 16, 4))
    }
}

final class VICESettingsFormatTests: XCTestCase {
    func testVICEDisplayFormat() {
        let poc = VICEConformance.pulledBack
        XCTAssertEqual(C64VICESettings.Setting.brightness.displayString(for: poc.brightness), "100.0%")
        XCTAssertEqual(C64VICESettings.Setting.brightness.displayString(for: 1006), "100.6%")
        XCTAssertEqual(C64VICESettings.Setting.contrast.displayString(for: poc.contrast), "100.0%")
        XCTAssertEqual(C64VICESettings.Setting.saturation.displayString(for: poc.saturation), "100.0%")
        XCTAssertEqual(C64VICESettings.Setting.contrast.displayString(for: 1032), "103.2%")
        XCTAssertEqual(C64VICESettings.Setting.tint.displayString(for: poc.tint), "+0.0%")
        XCTAssertEqual(C64VICESettings.Setting.tint.displayString(for: 908), "-2.3%")
        XCTAssertEqual(C64VICESettings.Setting.gamma.displayString(for: poc.gamma), "1.00")
        XCTAssertEqual(C64VICESettings.Setting.blur.displayString(for: poc.blur), "50.0%")
        XCTAssertEqual(C64VICESettings.Setting.oddLinePhase.displayString(for: poc.oddLinePhase), "+6.3°")
        XCTAssertEqual(C64VICESettings.Setting.oddLineOffset.displayString(for: poc.oddLineOffset), "-12.5%")
        XCTAssertEqual(C64VICESettings.Setting.gamma.displayString(for: 2345), "2.35")
        XCTAssertEqual(C64VICESettings.Setting.tint.displayString(for: 0), "-25.0%")
        XCTAssertEqual(C64VICESettings.Setting.tint.displayString(for: 2000), "+25.0%")
    }

    func testRangesCoverPresets() {
        for setting in C64VICESettings.Setting.allCases {
            XCTAssertTrue(setting.range.contains(C64VICESettings.default[setting]), setting.title)
        }
    }
}

final class VICEFrameTests: XCTestCase {
    /// VICE screenshots keep VICE's raster lines; every other image starts on the display window's first line.
    func testFirstRasterLineFollowsTheImageSize() {
        XCTAssertEqual(VICEFrame.firstRasterLine(width: 384, height: 272), 16)
        XCTAssertEqual(VICEFrame.firstRasterLine(width: 408, height: 293), 8)
        for (width, height) in [(320, 200), (100, 50), (384, 271), (1664, 1152)] {
            XCTAssertEqual(VICEFrame.firstRasterLine(width: width, height: height), 51, "\(width)x\(height)")
        }
        XCTAssertTrue(VICEFrame(width: 320, height: 200, filledWith: 1).isOddRow(0), "Raster line 51 is odd")
        XCTAssertFalse(VICEFrame(width: 384, height: 272, filledWith: 1).isOddRow(0))
    }

    func testImportedImagesKeepTheirSize() throws {
        let image = try VICEConformance.importImage(VICEConformance.repositoryDirectory.appendingPathComponent("Examples/129117.png"))
        XCTAssertEqual(image.width, 320)
        XCTAssertEqual(image.height, 200)
        XCTAssertEqual(C64VICERenderer.firstRasterLine(width: 320, height: 200), 51)
        XCTAssertTrue(C64VICERenderer.fitsVICEScreen(width: 320, height: 200))
        let frame = try C64VICERenderer().renderFrame(image)
        XCTAssertEqual(frame.width, 640)
        XCTAssertEqual(frame.height, 400)
    }

    /// Images render as they are: the frame is the imported image, with nothing added, removed, or cropped.
    func testImagesRenderAsTheyAre() throws {
        let files = [VICEConformance.repositoryDirectory.appendingPathComponent("Examples/129117.png")]
            + ["strikeforce", "bigflower", "ad-astra"].map(VICEConformance.testImageURL)
        for url in files {
            let indexed = try VICEConformance.importImage(url)
            let frame = VICEFrame(indexed)
            XCTAssertEqual(frame.width, indexed.width, url.lastPathComponent)
            XCTAssertEqual(frame.height, indexed.height, url.lastPathComponent)
            XCTAssertEqual(frame.indices, indexed.indices, url.lastPathComponent)
            let output = try C64VICERenderer().renderFrame(indexed)
            XCTAssertEqual(output.width, 2 * indexed.width, url.lastPathComponent)
            XCTAssertEqual(output.height, 2 * indexed.height, url.lastPathComponent)
        }
    }

    func testFramesLargerThanTheFullBorderScreenAreMultiScreen() {
        XCTAssertTrue(VICEFrame(width: 408, height: 293, filledWith: 0).fitsVICEScreen)
        XCTAssertFalse(VICEFrame(width: 409, height: 10, filledWith: 0).fitsVICEScreen)
        XCTAssertFalse(VICEFrame(width: 10, height: 294, filledWith: 0).fitsVICEScreen)
    }
}

final class VICEPresentationTests: XCTestCase {
    private func geometry(_ mode: C64VICEAspectMode, width: Int, height: Int, scale: Int = 2)
        throws -> C64VICEPresentationGeometry {
        try XCTUnwrap(C64VICEPresentationGeometry(textureWidth: 768, textureHeight: 544,
                                                  view: C64VICEView(width: width, height: height, scale: scale),
                                                  aspectMode: mode))
    }

    /// Where VICE's window draws the normal border's 768x544 texture, measured against VICE 3.10.
    func testVICEWindowGeometry() throws {
        struct Example {
            let mode: C64VICEAspectMode
            let width: Int
            let sx: Float
            let columns: ClosedRange<Int>
            let texture: (x: Double, width: Double)
        }
        let examples = [
            Example(mode: .off, width: 768, sx: 1, columns: 0...1535, texture: (-1.0, 1538.0)),
            Example(mode: .trueAspect, width: 768, sx: 0.93650794, columns: 49...1486, texture: (47.8, 1440.4)),
            Example(mode: .trueAspect, width: 1000, sx: 0.71923810, columns: 281...1718, texture: (280.0, 1439.9)),
        ]
        for example in examples {
            let name = "\(example.mode.rawValue) \(example.width)x544"
            let geometry = try geometry(example.mode, width: example.width, height: 544)
            XCTAssertEqual(geometry.sx, example.sx, accuracy: 1e-6, name)
            XCTAssertEqual(geometry.sy, 1, name)
            XCTAssertEqual(geometry.columns.first, example.columns.lowerBound, name)
            XCTAssertEqual(geometry.columns.last, example.columns.upperBound, name)
            XCTAssertEqual(geometry.rows, 0..<1088, name)
            let texture = geometry.wholeTexture
            XCTAssertEqual(texture.x, example.texture.x, accuracy: 0.05, name)
            XCTAssertEqual(texture.width, example.texture.width, accuracy: 0.05, name)
            XCTAssertEqual(texture.y, -1, accuracy: 0.05, name)
            XCTAssertEqual(texture.height, 1090, accuracy: 0.05, name)
        }
    }

    /// VICE's window opens at its minimum drawing area; for the normal screen this was measured as 720x544 points.
    func testVICEWindowSize() {
        let size = C64VICEPresentation.windowSize
        XCTAssertTrue(size(768, 544, 2, .trueAspect) == (720, 544))
        XCTAssertTrue(size(816, 586, 2, .trueAspect) == (765, 586))
        XCTAssertTrue(size(640, 400, 2, .trueAspect) == (600, 400))
        XCTAssertTrue(size(768, 544, 2, .off) == (768, 544))
        XCTAssertTrue(size(640, 400, 3, .trueAspect) == (900, 600))
        XCTAssertTrue(size(768, 544, 3, .trueAspect) == (1079, 816))
        XCTAssertTrue(size(640, 400, 3, .off) == (960, 600))
    }

    /// Scale 2 and 3 outputs are VICE's window at those sizes, one pixel per point, and 3x is the same double-size
    /// frame scaled up.
    func testScaledOutputs() throws {
        let frame = VICERenderEngine.render(try VICEConformance.importFrame(
            VICEConformance.repositoryDirectory.appendingPathComponent("Examples/129117.png")), settings: .default)
        XCTAssertEqual(frame.width, 640)
        let double = C64VICEPresentation.present(frame, scale: 2)
        let triple = C64VICEPresentation.present(frame, scale: 3)
        XCTAssertEqual(double.width, 600)
        XCTAssertEqual(double.height, 400)
        XCTAssertEqual(triple.width, 900)
        XCTAssertEqual(triple.height, 600)
        let view = C64VICEView(width: 900, height: 600, scale: 1)
        XCTAssertEqual(triple, C64VICEPresentation.present(frame, in: view))
        let square = C64VICEPresentation.present(frame, scale: 3, aspectMode: .off)
        XCTAssertEqual(square.width, 960)
        XCTAssertEqual(square.height, 600)
    }

    func testTallViewsLetterboxTheImage() throws {
        let geometry = try geometry(.trueAspect, width: 500, height: 1000, scale: 1)
        XCTAssertEqual(geometry.sx, 1)
        let height = 500 / (768.0 / 544.0 * 0.93650794)
        XCTAssertEqual(Double(geometry.y1 - geometry.y0), height, accuracy: 1e-3)
        XCTAssertEqual(geometry.columns, 0..<500)
        XCTAssertEqual(geometry.rows.count, Int(height.rounded()), accuracy: 1)
        XCTAssertEqual(geometry.rows.lowerBound + geometry.rows.upperBound, 1000, accuracy: 1)
    }

    /// The image edges sample half a point inside the texture, so at exactly twice the size in off mode the
    /// whole texture covers 1538x1090 device pixels from (-1, -1), and each device pixel samples the texel
    /// coordinate of its center within that rectangle.
    func testTexelCoordinatesFollowTheWholeTexture() throws {
        let geometry = try geometry(.off, width: 768, height: 544)
        let texture = geometry.wholeTexture
        for x in 0..<1536 {
            let expected = (Double(x) + 0.5 - texture.x) / texture.width * 768
            XCTAssertEqual(Double(geometry.textureX(column: x)), expected, accuracy: 1e-3, "column \(x)")
        }
        for y in 0..<1088 {
            let expected = (Double(y) + 0.5 - texture.y) / texture.height * 544
            XCTAssertEqual(Double(geometry.textureY(row: y)), expected, accuracy: 1e-3, "row \(y)")
        }
        XCTAssertEqual(geometry.textureX(column: 0), 0.5 + 0.5 * 767 / 1536, accuracy: 1e-5)
        XCTAssertEqual(geometry.textureX(column: 1535), 767.5 - 0.5 * 767 / 1536, accuracy: 1e-3)
    }

    func testKernelIsNormalizedAndContinuous() {
        let k = C64VICEPresentation.mitchellNetravali
        for f in stride(from: Float(0), through: 1, by: 0.125) {
            XCTAssertEqual(k(f + 1) + k(f) + k(1 - f) + k(2 - f), 1, accuracy: 1e-6)
        }
        XCTAssertEqual(k(1 - 1e-6), k(1 + 1e-6), accuracy: 1e-5)
        XCTAssertEqual(k(2), 0)
    }

    func testUniformFramesStayUniformInsideTheBackground() throws {
        for value: UInt8 in [0, 77, 255] {
            let pixel: [UInt8] = [value, 255 - value, value / 2, 255]
            let frame = C64RenderedImage(width: 768, height: 544, rgba: Array([[UInt8]](repeating: pixel, count: 768 * 544).joined()))
            for mode in C64VICEAspectMode.allCases {
                for (width, height, scale) in [(500, 272, 1), (359, 272, 1), (200, 300, 2), (9, 17, 1)] {
                    let name = "\(value) \(mode.rawValue) \(width)x\(height)@\(scale)"
                    let view = C64VICEView(width: width, height: height, scale: scale)
                    let geometry = try XCTUnwrap(C64VICEPresentationGeometry(textureWidth: 768, textureHeight: 544,
                                                                             view: view, aspectMode: mode))
                    let shown = try XCTUnwrap(C64VICEPresentation.present(frame, in: view, aspectMode: mode,
                                                                          background: 128))
                    XCTAssertEqual(shown.width, width * scale, name)
                    XCTAssertEqual(shown.height, height * scale, name)
                    var mismatches = 0
                    shown.rgba.withUnsafeBufferPointer { rgba in
                        for y in 0..<shown.height {
                            for x in 0..<shown.width {
                                let inside = geometry.columns.contains(x) && geometry.rows.contains(y)
                                let expected = inside ? pixel : [128, 128, 128, 255]
                                let p = (y * shown.width + x) * 4
                                for c in 0..<4 where rgba[p + c] != expected[c] { mismatches += 1 }
                            }
                        }
                    }
                    XCTAssertEqual(mismatches, 0, name)
                }
            }
        }
    }

    func testPresentationOfARenderedFrame() throws {
        let frame = VICERenderEngine.render(VICEConformance.randomFrame(), settings: VICEConformance.pulledBack)
        let view = C64VICEView(width: 1000, height: 544, scale: 2)
        let shown = try XCTUnwrap(C64VICEPresentation.present(frame, in: view, background: C64VICEPresentation.fullScreenBackground))
        XCTAssertEqual(shown.width, 2000)
        XCTAssertEqual(shown.height, 1088)
        XCTAssertEqual(Array(shown.rgba[(1088 * 2000 / 2 + 280) * 4..<(1088 * 2000 / 2 + 281) * 4]), [0, 0, 0, 255])
        XCTAssertNotEqual(Array(shown.rgba[(1088 * 2000 / 2 + 281) * 4..<(1088 * 2000 / 2 + 282) * 4]), [0, 0, 0, 255])
        XCTAssertNil(C64VICEPresentation.present(frame, in: C64VICEView(width: 0, height: 100, scale: 2)))
    }

    func testVICEDefaults() {
        XCTAssertEqual(C64VICEAspectMode.allCases, [.off, .trueAspect])
        XCTAssertEqual(C64VICEPresentation.windowBackground, 128)
    }
}

/// Images larger than VICE's screens, rendered whole.
final class VICELargeImageTests: XCTestCase {
    /// The test images and the SHA-256 of their whole render with the second proof-of-concept settings on the 8565.
    static let images: [(name: String, width: Int, height: Int, hash: String)] = [
        ("x-marks-the-spot-end-screen", 1664, 1152, "f83aed06d00d34189cc96a22acf71c17ff895e13621056ca5acd1a40b88e94d9"),
        ("bigflower", 1600, 264, "7d843708b01979cfefba728290e0225b2aa4f3d69f41aa35313497d3ec2f303b"),
        ("ad-astra", 2400, 208, "1fb1445ceaa81767bc878cdbf25b4ab585545f8eaa3a6a08545fd7e5a085be57"),
    ]

    private func frame(_ name: String) throws -> VICEFrame {
        try VICEConformance.importFrame(VICEConformance.testImageURL(name))
    }

    func testTestImagesRenderWhole() throws {
        for image in Self.images {
            let frame = try frame(image.name)
            XCTAssertFalse(frame.fitsVICEScreen, image.name)
            XCTAssertEqual(frame.width, image.width, image.name)
            XCTAssertEqual(frame.height, image.height, image.name)
            XCTAssertEqual(frame.firstRasterLine, 51, image.name)
            let output = VICERenderEngine.render(frame, settings: VICEConformance.secondProofOfConcept)
            XCTAssertEqual(output.width, 2 * image.width, image.name)
            XCTAssertEqual(output.height, 2 * image.height, image.name)
            XCTAssertEqual(VICEConformance.sha256(output.rgba), image.hash, image.name)
        }
    }

    /// A screen-sized part of a whole render equals that part rendered on its own on the same raster lines, except
    /// where the part alone reads beyond its edges: the four leftmost and three rightmost columns, the first two
    /// rows, which take the line above as index 0, and the last row, which repeats the part's last line.
    func testPartsOfAWholeRenderMatchThePartsRenderedAlone() throws {
        let frame = try frame("x-marks-the-spot-end-screen")
        var settings = VICEConformance.secondProofOfConcept
        for uOnly in [false, true] {
            settings.uOnlyDelayLine = uOnly
            let whole = VICERenderEngine.render(frame, settings: settings)
            for (left, top) in [(0, 0), (640, 400), (321, 123), (1280, 880)] {
                var indices = [UInt8]()
                for row in top..<(top + 272) {
                    indices += frame.indices[(row * frame.width + left)..<(row * frame.width + left + 384)]
                }
                let part = VICERenderEngine.render(VICEFrame(width: 384, height: 272, firstRasterLine: 51 + top,
                                                               indices: indices), settings: settings)
                var inside = 0
                var outside = 0
                for y in 0..<544 {
                    for x in 0..<768 {
                        let p = (y * 768 + x) * 4
                        let q = ((2 * top + y) * whole.width + 2 * left + x) * 4
                        guard part.rgba[p..<(p + 3)] != whole.rgba[q..<(q + 3)] else { continue }
                        if x < 4 || x >= 765 || y < 2 || y == 543 { outside += 1 } else { inside += 1 }
                    }
                }
                XCTAssertEqual(inside, 0, "part at (\(left), \(top)), u-only \(uOnly)")
                XCTAssertGreaterThan(outside, 0, "part at (\(left), \(top)) should differ at its edges")
            }
        }
    }
}

/// The public renderer and its configuration.
final class VICERendererTests: XCTestCase {
    private func strikeforce() throws -> C64IndexedImage {
        try VICEConformance.importImage(VICEConformance.repositoryDirectory.appendingPathComponent("Examples/129117.png"))
    }

    /// Outputs map to VICE's window: presentations in true aspect at 2x and 3x, square pixels with the aspect off, and
    /// square pixels at 2x as the double-size frame itself.
    func testOutputs() throws {
        let image = try strikeforce()
        let renderer = C64VICERenderer()
        let frame = try renderer.renderFrame(image)
        XCTAssertEqual(try renderer.render(image, output: .squarePixels(scale: 2)), frame)
        XCTAssertEqual(try renderer.render(image, output: .presentation2x), C64VICEPresentation.present(frame, scale: 2))
        XCTAssertEqual(try renderer.render(image, output: .presentation3x), C64VICEPresentation.present(frame, scale: 3))
        XCTAssertEqual(try renderer.render(image, output: .squarePixels(scale: 3)),
                       C64VICEPresentation.present(frame, scale: 3, aspectMode: .off))
        for (output, width, height) in [(C64DisplayOutput.presentation2x, 600, 400), (.presentation3x, 900, 600),
                                        (.presentation(scale: 4), 1199, 800), (.squarePixels(scale: 2), 640, 400),
                                        (.squarePixels(scale: 3), 960, 600)] {
            let size = try C64VICERenderer.renderedSize(for: output, width: 320, height: 200)
            XCTAssertEqual(size, C64DisplayImageSize(width: width, height: height), "\(output)")
            let rendered = try renderer.render(image, output: output)
            XCTAssertEqual(rendered.width, width, "\(output)")
            XCTAssertEqual(rendered.height, height, "\(output)")
        }
        XCTAssertThrowsError(try renderer.render(image, output: .signalRGB)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .unsupportedOutput(.signalRGB))
        }
        XCTAssertThrowsError(try renderer.render(image, output: .presentation(scale: 0))) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidScale(0))
        }
        XCTAssertThrowsError(try renderer.renderFrame(C64IndexedImage(width: 2, height: 1, indices: [0, 16])))
    }

    /// At more than one pixel per point, outputs are VICE's window filtered directly into the device pixels: the
    /// same window sizes in points, with a view of that many pixels per point, rather than the one-pixel-per-point
    /// output enlarged. Square pixels at 2x are presented too, since the frame no longer maps one to one. Columns
    /// outside the image, where VICE shows its background, are transparent.
    func testDeviceScaleOutputs() throws {
        let image = try strikeforce()
        let renderer = C64VICERenderer()
        let frame = try renderer.renderFrame(image)
        for (output, mode, width, height) in [(C64DisplayOutput.presentation2x, C64VICEAspectMode.trueAspect, 600, 400),
                                              (.presentation3x, .trueAspect, 900, 600),
                                              (.squarePixels(scale: 2), .off, 640, 400),
                                              (.squarePixels(scale: 3), .off, 960, 600)] {
            for deviceScale in [1, 2, 3] {
                let label = "\(output) @\(deviceScale)"
                let size = try C64VICERenderer.renderedSize(for: output, width: 320, height: 200,
                                                            deviceScale: deviceScale)
                XCTAssertEqual(size, C64DisplayImageSize(width: width * deviceScale, height: height * deviceScale), label)
                let rendered = try renderer.render(image, output: output, deviceScale: deviceScale)
                XCTAssertEqual(rendered.width, size.width, label)
                XCTAssertEqual(rendered.height, size.height, label)
                let view = C64VICEView(width: width, height: height, scale: deviceScale)
                let columns = try XCTUnwrap(C64VICEPresentationGeometry(textureWidth: frame.width,
                                                                        textureHeight: frame.height, view: view,
                                                                        aspectMode: mode)).columns
                for x in 0..<rendered.width {
                    let alpha = rendered.rgba[(rendered.height / 2 * rendered.width + x) * 4 + 3]
                    XCTAssertEqual(alpha, columns.contains(x) ? 255 : 0, "\(label) column \(x)")
                }
                if deviceScale == 1 {
                    XCTAssertEqual(columns, 0..<width, "\(label): every column is inside the image")
                    XCTAssertEqual(rendered, try renderer.render(image, output: output), label)
                    continue
                }
                XCTAssertEqual(rendered, C64VICEPresentation.present(frame, in: view, aspectMode: mode, background: nil),
                               label)
            }
        }
        let retina = try renderer.render(image, output: .squarePixels(scale: 2), deviceScale: 2)
        XCTAssertNotEqual(retina.rgba, enlarged(frame, by: 2).rgba,
                          "the double-size frame is filtered into device pixels, not repeated")
        // The 600-point window holds a 599.36-point image, so at 2x its outermost device columns are VICE's
        // background, which VICE's own window shows as gray.
        let window = try renderer.render(image, output: .presentation2x, deviceScale: 2)
        let row = window.height / 2 * window.width
        XCTAssertEqual(Array(window.rgba[(row * 4)..<(row * 4 + 8)]), [0, 0, 0, 0, window.rgba[row * 4 + 4],
                                                                       window.rgba[row * 4 + 5],
                                                                       window.rgba[row * 4 + 6], 255])
        let gray = try XCTUnwrap(C64VICEPresentation.present(frame, in: C64VICEView(width: 600, height: 400, scale: 2)))
        XCTAssertEqual(Array(gray.rgba[(row * 4)..<(row * 4 + 4)]), [128, 128, 128, 255])
        XCTAssertThrowsError(try renderer.render(image, output: .presentation2x, deviceScale: 0)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidScale(0))
        }
        XCTAssertThrowsError(try C64VICERenderer.renderedSize(for: .presentation2x, width: 320, height: 200,
                                                              deviceScale: -1)) {
            XCTAssertEqual($0 as? C64DisplayRendererError, .invalidScale(-1))
        }
    }

    private func enlarged(_ image: C64RenderedImage, by factor: Int) -> C64RenderedImage {
        var rgba = [UInt8](repeating: 0, count: image.rgba.count * factor * factor)
        let width = image.width * factor
        for y in 0..<(image.height * factor) {
            for x in 0..<width {
                let source = ((y / factor) * image.width + x / factor) * 4
                let target = (y * width + x) * 4
                for channel in 0..<4 { rgba[target + channel] = image.rgba[source + channel] }
            }
        }
        return C64RenderedImage(width: width, height: image.height * factor, rgba: rgba)
    }

    /// The VICE screenshot sizes keep VICE's screens; the renderer uses the settings' model.
    func testScreensAndModel() throws {
        XCTAssertEqual(C64VICERenderer.firstRasterLine(width: 384, height: 272), 16)
        XCTAssertEqual(C64VICERenderer.firstRasterLine(width: 408, height: 293), 8)
        XCTAssertEqual(C64VICERenderer.firstRasterLine(width: 320, height: 200), 51)
        XCTAssertTrue(C64VICERenderer.fitsVICEScreen(width: 408, height: 293))
        XCTAssertFalse(C64VICERenderer.fitsVICEScreen(width: 1600, height: 264))
        let image = try strikeforce()
        let r1 = try C64VICERenderer().renderFrame(image, settings: C64VICESettings(model: .mos6569R1))
        XCTAssertNotEqual(r1, try C64VICERenderer().renderFrame(image))
    }

    func testConfigurationRoundTripAndValidation() throws {
        let settings = C64VICESettings(contrast: 1000, saturation: 1000, uOnlyDelayLine: true, model: .mos6569R1)
        let data = try JSONEncoder().encode(C64VICEConfiguration(settings: settings))
        XCTAssertEqual(try JSONDecoder().decode(C64VICEConfiguration.self, from: data).settings(), settings)
        let defaults = try JSONDecoder().decode(C64VICEConfiguration.self, from: Data(C64VICEConfiguration.defaultJSON().utf8))
        XCTAssertEqual(try defaults.settings(), .default)
        XCTAssertTrue(try C64VICEConfiguration.defaultJSON().contains("\"vicii_model\" : \"8565\""))

        func decoded(_ json: String) throws -> C64VICESettings {
            try JSONDecoder().decode(C64VICEConfiguration.self, from: Data(json.utf8)).settings()
        }
        let valid = #"{"version":1,"brightness":1000,"contrast":1250,"saturation":1250,"tint":1000,"gamma":1000,"blur":500,"scanline_shade":750,"odd_line_phase":1250,"odd_line_offset":750,"delay_line":"full","vicii_model":"8565"}"#
        XCTAssertEqual(try decoded(valid), .default)
        XCTAssertThrowsError(try decoded(valid.replacingOccurrences(of: #""blur":500"#, with: #""blur":1001"#))) {
            XCTAssertEqual($0 as? C64VICEConfigurationError, .outOfRange(key: "blur", value: 1001, range: 0...1000))
        }
        XCTAssertThrowsError(try decoded(valid.replacingOccurrences(of: #""8565""#, with: #""6567""#)))
        XCTAssertThrowsError(try decoded(valid.replacingOccurrences(of: #""full""#, with: #""none""#)))
        XCTAssertThrowsError(try decoded(valid.replacingOccurrences(of: #""version":1"#, with: #""version":2"#)))
        XCTAssertThrowsError(try JSONDecoder().decode(C64VICEConfiguration.self,
                                                      from: Data(valid.replacingOccurrences(of: "{", with: #"{"filter":"bicubic","#).utf8))) {
            XCTAssertEqual($0 as? C64VICEConfigurationError, .unexpectedKeys(["filter"]))
        }
    }
}
