import C64DisplayKit
import CoreGraphics
import ImageIO
import Metal
import XCTest

/// The rendering surface a consumer sees, through a plain import: `C64Renderer`, `C64MetalRenderer` and its
/// sessions, the Pixels image, indexed PNG export with a display palette, and the sRGB image.
final class PublicRenderingAPITests: XCTestCase {
    private static let adjustedVICE = C64VICESettings(brightness: 1100, contrast: 900, saturation: 1300, tint: 900,
                                                      uOnlyDelayLine: true, model: .mos6569R1)
    private static let softVICE = C64VICESettings(saturation: 600, gamma: 1800, blur: 1000, scanlineShade: 300,
                                                  model: .mos6569)
    private static let viceRenderers: [C64Renderer] = [.default, .vice(adjustedVICE), .vice(softVICE)]
    /// Every slider moved away from MAME's preset.
    private static let tunedDeluxe = C64CRTGeomDeluxeSettings(maskStrength: 0.7, maskBrightBoost: 0.15, spotSize: 0.42,
                                                              spotGrowth: 0.3, rasterBloom: 0.06, halation: 0.25,
                                                              blurWidth: 5, radius: 1.5, crtGamma: 3.1)
    private static let deluxeRenderers: [C64Renderer] = [.crtGeomDeluxe(.default),
                                                         .crtGeomDeluxe(C64CRTGeomDeluxeSettings(curvature: false)),
                                                         .crtGeomDeluxe(tunedDeluxe)]
    private static let renderers = viceRenderers + deluxeRenderers

    private var device: MTLDevice!
    private var queue: MTLCommandQueue!
    private var metal: C64MetalRenderer!

    override func setUpWithError() throws {
        device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for the public rendering tests.")
        queue = try XCTUnwrap(device.makeCommandQueue())
        metal = C64MetalRenderer(device: device)
    }

    // MARK: C64Renderer

    func testRendererMatchesTheRenderersSizeAndPalette() throws {
        let image = Self.pattern(width: 96, height: 64)
        for output in [C64DisplayOutput.presentation2x, .presentation3x, .squarePixels(scale: 2)] {
            for settings in [C64VICESettings.default, Self.adjustedVICE, Self.softVICE] {
                let rendered = try C64Renderer.vice(settings).render(image, output: output)
                XCTAssertEqual(rendered, try C64VICERenderer().render(image, settings: settings, output: output))
                XCTAssertEqual(try C64Renderer.vice(settings).renderedSize(for: output, of: image),
                               C64ImageSize(width: rendered.width, height: rendered.height))
                XCTAssertEqual(C64Renderer.vice(settings).displayPalette, settings.displayPalette())
            }
        }
        XCTAssertEqual(C64Renderer.default, .vice(.default))
    }

    func testDeviceScaleAddsDevicePixels() throws {
        let image = Self.pattern(width: 96, height: 64)
        let vice = C64Renderer.default
        let viceSize = try vice.renderedSize(for: .presentation2x, of: image)
        let viceRetina = try vice.render(image, output: .presentation2x, deviceScale: 2)
        XCTAssertEqual(C64ImageSize(width: viceRetina.width, height: viceRetina.height),
                       C64ImageSize(width: viceSize.width * 2, height: viceSize.height * 2))
        XCTAssertEqual(try vice.renderedSize(for: .presentation2x, of: image, deviceScale: 2),
                       C64ImageSize(width: viceRetina.width, height: viceRetina.height))

        XCTAssertThrowsError(try vice.render(image, deviceScale: 0)) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidScale(0))
        }
        XCTAssertThrowsError(try vice.renderedSize(for: .presentation2x, of: image, deviceScale: -1)) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidScale(-1))
        }
    }

    func testCRTGeomDeluxeExpandsIndicesUsingTheCanonicalPalette() throws {
        let image = Self.pattern(width: 96, height: 64)
        let palette = C64ImageImportAnalyzer.canonicalPalette
        let pixels = try image.pixels(palette: palette)
        var renders: [C64RenderedImage] = []
        for case .crtGeomDeluxe(let settings) in Self.deluxeRenderers {
            let renderer = C64Renderer.crtGeomDeluxe(settings)
            XCTAssertEqual(renderer.displayPalette, palette)
            for output in [C64DisplayOutput.presentation2x, .presentation3x, .squarePixels(scale: 2)] {
                XCTAssertEqual(try renderer.renderedSize(for: output, of: image, deviceScale: 2),
                               try C64Renderer.default.renderedSize(for: output, of: image, deviceScale: 2))
            }

            let picture = try C64FullColorImage(width: image.width, height: image.height, rgba: pixels.rgba)
            let rgb = try metal.render(picture, renderer: renderer, output: .squarePixels(scale: 2))
            let indexed = try renderer.render(image, output: .squarePixels(scale: 2))
            XCTAssertEqual(indexed, rgb, "\(settings)")
            XCTAssertTrue(indexed.rgba.enumerated().contains { $0.offset.isMultiple(of: 4) && $0.element > 0 })
            XCTAssertTrue(stride(from: 3, to: indexed.rgba.count, by: 4).allSatisfy { indexed.rgba[$0] == 255 })
            renders.append(indexed)
        }
        // Both keep the preset's rounded corners; only the curved one bends the picture.
        XCTAssertEqual(renders[0].rgba[0..<4], [0, 0, 0, 255])
        XCTAssertEqual(renders[1].rgba[0..<4], [0, 0, 0, 255])
        XCTAssertNotEqual(renders[0], renders[1])
        XCTAssertEqual(C64CRTGeomDeluxeSettings.default, C64CRTGeomDeluxeSettings(curvature: true))
    }

    /// A full-color picture draws its own colors over black at the renderer's sizes, through either renderer,
    /// through a session as through the one-shot render, and keeps square pixels at `.squarePixels(scale:)`. VICE's
    /// GPU output is its CPU output, byte for byte.
    func testFullColorPicturesRenderThroughBothRenderers() throws {
        let width = 40, height = 30
        let picture = try Self.gradient(width: width, height: height)
        let session = try metal.makeSession(width: width, height: height)
        let renderers = Self.deluxeRenderers + [.vice(.default), .vice(C64VICESettings(saturation: 1600, tint: 1300))]
        for renderer in renderers {
            for (output, deviceScale) in [(C64DisplayOutput.squarePixels(scale: 3), 1), (.presentation2x, 2)] {
                let rendered = try metal.render(picture, renderer: renderer, output: output, deviceScale: deviceScale)
                let size = try renderer.renderedSize(for: output, width: width, height: height, deviceScale: deviceScale)
                XCTAssertEqual(C64ImageSize(width: rendered.width, height: rendered.height), size)
                XCTAssertEqual(try renderer.render(picture, output: output, deviceScale: deviceScale), rendered,
                               "\(renderer) \(output)")
                if case .crtGeomDeluxe = renderer {
                    XCTAssertTrue(stride(from: 3, to: rendered.rgba.count, by: 4).allSatisfy { rendered.rgba[$0] == 255 })
                }

                let texture = try metal.makeTexture(renderer: renderer, output: output, width: width, height: height,
                                                    deviceScale: deviceScale)
                let commandBuffer = try XCTUnwrap(queue.makeCommandBuffer())
                XCTAssertEqual(try session.encodeRender(picture, renderer: renderer, output: output,
                                                        deviceScale: deviceScale, into: texture,
                                                        commandBuffer: commandBuffer), size)
                let buffer = try encodeReadback(of: texture, into: commandBuffer)
                commandBuffer.commit()
                commandBuffer.waitUntilCompleted()
                XCTAssertEqual(C64RenderedImage(width: size.width, height: size.height,
                                                rgba: bytes(of: buffer, count: size.width * size.height * 4)),
                               rendered, "\(renderer) \(output)")
            }
        }
        // The same picture's VICE and CRT-Geom Deluxe renders differ.
        XCTAssertNotEqual(try metal.render(picture, renderer: .default, output: .squarePixels(scale: 3)),
                          try metal.render(picture, renderer: .crtGeomDeluxe(.default), output: .squarePixels(scale: 3)))
        XCTAssertEqual(try C64Renderer.crtGeomDeluxe(.default).renderedSize(for: .squarePixels(scale: 3),
                                                                             width: width, height: height),
                       C64ImageSize(width: width * 3, height: height * 3))

        let commandBuffer = try XCTUnwrap(queue.makeCommandBuffer())
        defer { commandBuffer.commit() }
        let texture = try metal.makeTexture(renderer: .crtGeomDeluxe(.default), output: .squarePixels(scale: 2),
                                            width: width, height: height)
        let other = try Self.gradient(width: width + 1, height: height)
        for renderer in [C64Renderer.default, .crtGeomDeluxe(.default)] {
            XCTAssertThrowsError(try session.encodeRender(other, renderer: renderer, output: .squarePixels(scale: 2),
                                                          into: texture, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64RendererError, .invalidDimensions(width: width + 1, height: height))
            }
            XCTAssertThrowsError(try session.encodeRender(picture, renderer: renderer, output: .squarePixels(scale: 3),
                                                          into: texture, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64RendererError,
                               .invalidDestination(expected: C64ImageSize(width: width * 3, height: height * 3)))
            }
            XCTAssertThrowsError(try C64MetalRenderer(device: nil).render(picture, renderer: renderer,
                                                                          output: .squarePixels(scale: 2))) { error in
                XCTAssertEqual(error as? C64RendererError, .backendUnavailable)
            }
        }
    }

    /// Decoding converts to sRGB and premultiplies, and the byte initializer checks what it is given.
    func testFullColorPicturesDecodeToPremultipliedSRGB() throws {
        let straight: [UInt8] = [255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 200, 100, 50, 255]
        let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
        let source = try XCTUnwrap(CGImage(width: 2, height: 2, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: 8,
                                           space: space,
                                           bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                                           provider: try XCTUnwrap(CGDataProvider(data: Data(straight) as CFData)),
                                           decode: nil, shouldInterpolate: false, intent: .defaultIntent))
        let picture = try C64FullColorImage(cgImage: source)
        XCTAssertEqual(picture.width, 2)
        XCTAssertEqual(picture.height, 2)
        XCTAssertEqual(Array(picture.rgba[0..<4]), [255, 0, 0, 255])
        XCTAssertEqual(picture.rgba[7], 128)
        XCTAssertLessThanOrEqual(picture.rgba[5], 128)
        XCTAssertEqual(Array(picture.rgba[8..<12]), [0, 0, 0, 0])
        XCTAssertEqual(Array(picture.rgba[12..<16]), [200, 100, 50, 255])

        let png = NSMutableData()
        let destination = try XCTUnwrap(CGImageDestinationCreateWithData(png, "public.png" as CFString, 1, nil))
        CGImageDestinationAddImage(destination, source, nil)
        XCTAssertTrue(CGImageDestinationFinalize(destination))
        XCTAssertEqual(try C64FullColorImage(data: png as Data), picture)
        XCTAssertEqual(try C64NativeImageConversion.cgImage(from: picture).width, 2)

        XCTAssertThrowsError(try C64FullColorImage(data: Data([1, 2, 3])))
        XCTAssertThrowsError(try C64FullColorImage(width: 2, height: 1, rgba: [0, 0, 0, 255])) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidIndexCount(expected: 8, actual: 4))
        }
        XCTAssertThrowsError(try C64FullColorImage(width: 0, height: 1, rgba: [])) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidDimensions(width: 0, height: 1))
        }
        XCTAssertThrowsError(try C64FullColorImage(width: 1, height: 1, rgba: [200, 0, 0, 100]))
    }

    // MARK: Metal

    func testMetalRenderMatchesTheCPU() throws {
        let image = Self.pattern(width: 96, height: 64)
        for deviceScale in [1, 2] {
            for renderer in Self.viceRenderers {
                for output in [C64DisplayOutput.presentation2x, .presentation3x] {
                    XCTAssertEqual(try metal.render(image, renderer: renderer, output: output, deviceScale: deviceScale),
                                   try renderer.render(image, output: output, deviceScale: deviceScale), "\(renderer)")
                }
            }
        }
    }

    /// Frames with different images and settings are encoded without waiting, so earlier frames are still in flight
    /// while later ones write their indices and settings. Each frame keeps its own bytes.
    func testSessionFramesInFlightKeepTheirOwnImageAndSettings() throws {
        let width = 96, height = 64
        let first = Self.pattern(width: width, height: height)
        let second = Self.pattern(width: width, height: height, shift: 7)
        let session = try metal.makeSession(width: width, height: height)
        XCTAssertEqual(session.width, width)
        XCTAssertEqual(session.height, height)

        var frames: [(C64IndexedImage, C64Renderer)] = []
        for round in 0..<3 {
            for (number, renderer) in Self.renderers.enumerated() {
                frames.append(((round + number).isMultiple(of: 2) ? first : second, renderer))
            }
        }
        var pending: [(buffer: MTLBuffer, size: C64ImageSize, commandBuffer: MTLCommandBuffer)] = []
        for (image, renderer) in frames {
            let texture = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                                width: width, height: height)
            let commandBuffer = try XCTUnwrap(queue.makeCommandBuffer())
            let size = try session.encodeRender(image, renderer: renderer, output: .presentation2x,
                                                into: texture, commandBuffer: commandBuffer)
            pending.append((try encodeReadback(of: texture, into: commandBuffer), size, commandBuffer))
            commandBuffer.commit()
        }
        for ((image, renderer), frame) in zip(frames, pending) {
            frame.commandBuffer.waitUntilCompleted()
            XCTAssertNil(frame.commandBuffer.error)
            let readback = C64RenderedImage(width: frame.size.width, height: frame.size.height,
                                            rgba: bytes(of: frame.buffer, count: frame.size.width * frame.size.height * 4))
            XCTAssertEqual(readback, try metal.render(image, renderer: renderer, output: .presentation2x), "\(renderer)")
            XCTAssertEqual(readback, try renderer.render(image, output: .presentation2x), "\(renderer)")
        }
    }

    func testSessionRendersAtTheDisplaysDeviceScale() throws {
        let image = Self.pattern(width: 96, height: 64)
        let session = try metal.makeSession(width: image.width, height: image.height)
        for renderer in Self.renderers {
            let texture = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                                width: image.width, height: image.height, deviceScale: 2)
            let commandBuffer = try XCTUnwrap(queue.makeCommandBuffer())
            let size = try session.encodeRender(image, renderer: renderer, output: .presentation2x, deviceScale: 2,
                                                into: texture, commandBuffer: commandBuffer)
            XCTAssertEqual(size, try renderer.renderedSize(for: .presentation2x, of: image, deviceScale: 2))
            let buffer = try encodeReadback(of: texture, into: commandBuffer)
            commandBuffer.commit()
            commandBuffer.waitUntilCompleted()
            XCTAssertEqual(C64RenderedImage(width: size.width, height: size.height,
                                            rgba: bytes(of: buffer, count: size.width * size.height * 4)),
                           try metal.render(image, renderer: renderer, output: .presentation2x, deviceScale: 2))
        }
    }

    func testSessionRejectsWrongImagesAndDestinations() throws {
        let image = Self.pattern(width: 96, height: 64)
        let session = try metal.makeSession(width: image.width, height: image.height)
        let commandBuffer = try XCTUnwrap(queue.makeCommandBuffer())
        defer { commandBuffer.commit() }
        for renderer in Self.renderers {
            let expected = try renderer.renderedSize(for: .presentation2x, of: image)
            let small = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                              width: image.width / 2, height: image.height)
            XCTAssertThrowsError(try session.encodeRender(image, renderer: renderer, output: .presentation2x,
                                                          into: small, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64RendererError, .invalidDestination(expected: expected))
            }
            let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm,
                                                                      width: expected.width, height: expected.height,
                                                                      mipmapped: false)
            descriptor.usage = [.shaderRead, .shaderWrite]
            let bgra = try XCTUnwrap(device.makeTexture(descriptor: descriptor))
            XCTAssertThrowsError(try session.encodeRender(image, renderer: renderer, output: .presentation2x,
                                                          into: bgra, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64RendererError, .invalidDestination(expected: expected))
            }
            let texture = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                                width: image.width, height: image.height)
            let other = Self.pattern(width: image.width, height: image.height + 1)
            XCTAssertThrowsError(try session.encodeRender(other, renderer: renderer, output: .presentation2x,
                                                          into: texture, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64RendererError,
                               .invalidDimensions(width: image.width, height: image.height + 1))
            }
        }
        XCTAssertThrowsError(try metal.makeSession(width: 0, height: 1))
        XCTAssertThrowsError(try C64MetalRenderer(device: nil).makeSession(width: 8, height: 8)) { error in
            XCTAssertEqual(error as? C64RendererError, .backendUnavailable)
        }
        XCTAssertThrowsError(try C64MetalRenderer(device: nil).render(image, renderer: .default)) { error in
            XCTAssertEqual(error as? C64RendererError, .backendUnavailable)
        }
    }

    // MARK: Pixels and sRGB images

    func testPixelsDrawEachSettingsPaletteAtSourceSize() throws {
        let open = C64IndexedImage(width: 16, height: 1, indices: Array(UInt8(0)...UInt8(15)))
        let blink = C64IndexedImage(width: 16, height: 1, indices: open.indices.reversed())
        var renderers = Self.renderers
        renderers += C64VICEModel.allCases.map { .vice(C64VICESettings(model: $0)) }
        renderers += [C64VICESettings(brightness: 1400), C64VICESettings(contrast: 600),
                      C64VICESettings(saturation: 0)].map { .vice($0) }
        for renderer in renderers {
            let palette = renderer.displayPalette
            for frame in [open, blink] {
                let pixels = try frame.pixels(palette: palette)
                XCTAssertEqual(pixels.width, 16)
                XCTAssertEqual(pixels.height, 1)
                XCTAssertEqual(pixels.rgba, frame.indices.flatMap { index -> [UInt8] in
                    let color = palette[Int(index)]
                    return [color.r, color.g, color.b, 255]
                }, "\(renderer)")
            }
        }
        XCTAssertEqual(try open.pixels().rgba,
                       C64ImageImportAnalyzer.canonicalPalette.flatMap { [$0.r, $0.g, $0.b, 255] })
    }

    func testPixelsLeaveMaskedPixelsTransparentAndRejectBadInput() throws {
        let image = C64IndexedImage(width: 4, height: 1, indices: [1, 2, 3, 4])
        let palette = C64Renderer.default.displayPalette
        let pixels = try image.pixels(palette: palette, transparentPixels: [false, true, false, true])
        XCTAssertEqual(Array(pixels.rgba[4..<8]), [0, 0, 0, 0])
        XCTAssertEqual(Array(pixels.rgba[12..<16]), [0, 0, 0, 0])
        XCTAssertEqual(Array(pixels.rgba[0..<4]), [palette[1].r, palette[1].g, palette[1].b, 255])
        XCTAssertThrowsError(try image.pixels(palette: Array(palette.prefix(15)))) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidPaletteCount(15))
        }
        XCTAssertThrowsError(try image.pixels(transparentPixels: [true])) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidIndexCount(expected: 4, actual: 1))
        }
        XCTAssertThrowsError(try C64IndexedImage(width: 1, height: 1, indices: [16]).pixels())
    }

    func testSRGBImageKeepsTheRenderedBytes() throws {
        let rendered = try C64Renderer.default.render(Self.pattern(width: 24, height: 16), output: .presentation2x)
        let image = try C64NativeImageConversion.cgImage(from: rendered)
        XCTAssertEqual(image.width, rendered.width)
        XCTAssertEqual(image.height, rendered.height)
        XCTAssertEqual(image.colorSpace?.name, CGColorSpace.sRGB)
        XCTAssertEqual(image.alphaInfo, .premultipliedLast)
        let data = try XCTUnwrap(image.dataProvider?.data as Data?)
        XCTAssertEqual([UInt8](data), rendered.rgba)
        XCTAssertThrowsError(try C64NativeImageConversion.cgImage(from: C64RenderedImage(width: 2, height: 2,
                                                                                         rgba: [0, 0, 0, 0])))
    }

    // MARK: Indexed PNG with a display palette

    func testDisplayPaletteChangesOnlyThePaletteChunk() throws {
        let image = Self.paletteImage
        let canonical = try C64IndexedPNGEncoder.encode(image)
        for renderer in Self.renderers {
            let palette = renderer.displayPalette
            let output = try C64IndexedPNGEncoder.encode(image, palette: palette)
            let metadata = try C64PNGMetadata.read(from: output)
            XCTAssertEqual(metadata.palette, palette)
            XCTAssertEqual(metadata.width, 17)
            XCTAssertEqual(metadata.height, 2)
            XCTAssertEqual(metadata.bitDepth, 4)
            XCTAssertEqual(metadata.colorType, .indexed)
            XCTAssertEqual(Self.chunks(output), Self.chunks(canonical))
            XCTAssertNoThrow(try C64ImageImportPreparation.prepare(data: output))
        }
    }

    func testTransparentSlotAndMaskStayIntactWhenVisibleBlackIsBrightened() throws {
        let image = Self.paletteImage
        let mask = (0..<34).map { $0 % 5 == 0 }
        let canonical = try C64IndexedPNGEncoder.encode(image, transparentPixels: mask)
        let palette = C64VICESettings(brightness: 2000).displayPalette()
        XCTAssertNotEqual(palette[0], C64RGBColor(r: 0, g: 0, b: 0))
        let output = try C64IndexedPNGEncoder.encode(image, transparentPixels: mask, palette: palette)
        let metadata = try C64PNGMetadata.read(from: output)
        XCTAssertEqual(metadata.palette, palette + [C64RGBColor(r: 0, g: 0, b: 0)])
        XCTAssertEqual(metadata.transparencyBytes, Array(repeating: UInt8(255), count: 16) + [0])
        XCTAssertEqual(metadata.bitDepth, 8)
        XCTAssertEqual(Self.chunks(output), Self.chunks(canonical))
        XCTAssertEqual(try C64ImageImportPreparation.prepare(data: output).transparentPixelMask, mask)
    }

    func testDuplicateDisplayColorsKeepAllSixteenSlots() throws {
        let image = Self.paletteImage
        let palette = C64VICESettings(saturation: 0, model: .mos6569R1).displayPalette()
        XCTAssertLessThan(Set(palette.map { UInt32($0.r) << 16 | UInt32($0.g) << 8 | UInt32($0.b) }).count, 16)
        let output = try C64IndexedPNGEncoder.encode(image, palette: palette)
        let metadata = try C64PNGMetadata.read(from: output)
        XCTAssertEqual(metadata.paletteEntryCount, 16)
        XCTAssertEqual(metadata.palette, palette)
        XCTAssertEqual(Self.chunks(output), Self.chunks(try C64IndexedPNGEncoder.encode(image)))
    }

    func testCanonicalPaletteKeepsTheDefaultBytesAndBadPalettesFail() throws {
        let image = Self.paletteImage
        let mask = (0..<34).map { $0.isMultiple(of: 3) }
        XCTAssertEqual(try C64IndexedPNGEncoder.encode(image, palette: C64ImageImportAnalyzer.canonicalPalette),
                       try C64IndexedPNGEncoder.encode(image))
        XCTAssertEqual(try C64IndexedPNGEncoder.encode(image, transparentPixels: mask,
                                                       palette: C64ImageImportAnalyzer.canonicalPalette),
                       try C64IndexedPNGEncoder.encode(image, transparentPixels: mask))
        let short = Array(C64Renderer.default.displayPalette.prefix(15))
        XCTAssertThrowsError(try C64IndexedPNGEncoder.encode(image, palette: short)) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidPaletteCount(15))
        }
        XCTAssertThrowsError(try C64IndexedPNGEncoder.encode(image, transparentPixels: mask, palette: short)) { error in
            XCTAssertEqual(error as? C64RendererError, .invalidPaletteCount(15))
        }
    }

    // MARK: Support

    private static var paletteImage: C64IndexedImage {
        C64IndexedImage(width: 17, height: 2, indices: (0..<34).map { UInt8($0 % 16) })
    }

    /// Opaque colors that are not C64 colors.
    private static func gradient(width: Int, height: Int) throws -> C64FullColorImage {
        var rgba: [UInt8] = []
        for y in 0..<height {
            for x in 0..<width {
                rgba += [UInt8(x * 255 / max(width - 1, 1)), UInt8(y * 255 / max(height - 1, 1)), UInt8((x + y) % 256), 255]
            }
        }
        return try C64FullColorImage(width: width, height: height, rgba: rgba)
    }

    private static func pattern(width: Int, height: Int, shift: Int = 0) -> C64IndexedImage {
        C64IndexedImage(width: width, height: height, indices: (0..<(width * height)).map { offset in
            UInt8(((offset % width) / 4 + (offset / width) / 3 + shift) % 16)
        })
    }

    /// The PNG's chunks in order, without the palette chunk.
    private static func chunks(_ data: Data, excluding excluded: String = "PLTE") -> [Data] {
        var result: [Data] = []
        var offset = 8
        while offset + 12 <= data.count {
            let length = (0..<4).reduce(0) { ($0 << 8) | Int(data[offset + $1]) }
            let type = String(decoding: data[(offset + 4)..<(offset + 8)], as: UTF8.self)
            let end = offset + 12 + length
            if type != excluded { result.append(data.subdata(in: offset..<end)) }
            offset = end
        }
        return result
    }

    private func encodeReadback(of texture: MTLTexture, into commandBuffer: MTLCommandBuffer) throws -> MTLBuffer {
        let count = texture.width * texture.height * 4
        let buffer = try XCTUnwrap(device.makeBuffer(length: count, options: .storageModeShared))
        let blit = try XCTUnwrap(commandBuffer.makeBlitCommandEncoder())
        blit.copy(from: texture, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                  sourceSize: MTLSize(width: texture.width, height: texture.height, depth: 1), to: buffer,
                  destinationOffset: 0, destinationBytesPerRow: texture.width * 4, destinationBytesPerImage: count)
        blit.endEncoding()
        return buffer
    }

    private func bytes(of buffer: MTLBuffer, count: Int) -> [UInt8] {
        Array(UnsafeBufferPointer(start: buffer.contents().bindMemory(to: UInt8.self, capacity: count), count: count))
    }
}
