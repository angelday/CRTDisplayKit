import C64DisplayKit
import CoreGraphics
import Metal
import XCTest

/// The rendering surface a consumer sees, through a plain import: `C64Renderer`, `C64MetalRenderer` and its
/// sessions, the Pixels image, indexed PNG export with a display palette, and the sRGB image.
final class PublicRenderingAPITests: XCTestCase {
    private static let calibratedColodore = C64ColodoreSettings(brightness: 65, contrast: 80, saturation: 70,
                                                                hanoverBars: true, delayType: .fullChroma,
                                                                chipRevision: .vicIIFirst)
    private static let adjustedVICE = C64VICESettings(brightness: 1100, contrast: 900, saturation: 1300, tint: 900,
                                                      uOnlyDelayLine: true, model: .mos6569R1)
    private static let renderers: [C64Renderer] = [.default, .vice(adjustedVICE),
                                                   .colodore(.default), .colodore(calibratedColodore)]

    private var device: MTLDevice!
    private var queue: MTLCommandQueue!
    private var metal: C64MetalRenderer!

    override func setUpWithError() throws {
        device = try XCTUnwrap(MTLCreateSystemDefaultDevice(), "Metal is required for the public rendering tests.")
        queue = try XCTUnwrap(device.makeCommandQueue())
        metal = C64MetalRenderer(device: device)
    }

    // MARK: C64Renderer

    func testRendererMatchesEachRendererSizeAndPalette() throws {
        let image = Self.pattern(width: 96, height: 64)
        for output in [C64DisplayOutput.presentation2x, .presentation3x, .squarePixels(scale: 2)] {
            for settings in [C64VICESettings.default, Self.adjustedVICE] {
                let rendered = try C64Renderer.vice(settings).render(image, output: output)
                XCTAssertEqual(rendered, try C64VICERenderer().render(image, settings: settings, output: output))
                XCTAssertEqual(try C64Renderer.vice(settings).renderedSize(for: output, of: image),
                               C64DisplayImageSize(width: rendered.width, height: rendered.height))
                XCTAssertEqual(C64Renderer.vice(settings).displayPalette, settings.displayPalette())
            }
            for settings in [C64ColodoreSettings.default, Self.calibratedColodore] {
                let rendered = try C64Renderer.colodore(settings).render(image, output: output)
                XCTAssertEqual(rendered, try C64ColodoreRenderer().render(image, settings: settings, output: output))
                XCTAssertEqual(try C64Renderer.colodore(settings).renderedSize(for: output, of: image),
                               C64DisplayImageSize(width: rendered.width, height: rendered.height))
                XCTAssertEqual(C64Renderer.colodore(settings).displayPalette, settings.displayPalette())
            }
        }
        XCTAssertEqual(C64Renderer.default, .vice(.default))
    }

    func testDeviceScaleAddsVICEPixelsAndLeavesColodoreAtOnePixelPerPoint() throws {
        let image = Self.pattern(width: 96, height: 64)
        let vice = C64Renderer.default
        let viceSize = try vice.renderedSize(for: .presentation2x, of: image)
        let viceRetina = try vice.render(image, output: .presentation2x, deviceScale: 2)
        XCTAssertEqual(C64DisplayImageSize(width: viceRetina.width, height: viceRetina.height),
                       C64DisplayImageSize(width: viceSize.width * 2, height: viceSize.height * 2))
        XCTAssertEqual(try vice.renderedSize(for: .presentation2x, of: image, deviceScale: 2),
                       C64DisplayImageSize(width: viceRetina.width, height: viceRetina.height))

        let colodore = C64Renderer.colodore(.default)
        XCTAssertEqual(try colodore.render(image, output: .presentation2x, deviceScale: 2),
                       try colodore.render(image, output: .presentation2x))
        XCTAssertEqual(try colodore.renderedSize(for: .presentation2x, of: image, deviceScale: 2),
                       try colodore.renderedSize(for: .presentation2x, of: image))

        for renderer in [vice, colodore] {
            XCTAssertThrowsError(try renderer.render(image, deviceScale: 0)) { error in
                XCTAssertEqual(error as? C64DisplayRendererError, .invalidScale(0))
            }
            XCTAssertThrowsError(try renderer.renderedSize(for: .presentation2x, of: image, deviceScale: -1)) { error in
                XCTAssertEqual(error as? C64DisplayRendererError, .invalidScale(-1))
            }
        }
    }

    func testSignalRGBIsColodoreOnly() throws {
        let image = Self.pattern(width: 16, height: 8)
        XCTAssertNoThrow(try C64Renderer.colodore(.default).render(image, output: .signalRGB))
        XCTAssertThrowsError(try C64Renderer.default.render(image, output: .signalRGB)) { error in
            XCTAssertEqual(error as? C64DisplayRendererError, .unsupportedOutput(.signalRGB))
        }
    }

    // MARK: Metal

    func testMetalRenderMatchesTheCPU() throws {
        let image = Self.pattern(width: 96, height: 64)
        for deviceScale in [1, 2] {
            for settings in [C64VICESettings.default, Self.adjustedVICE] {
                let renderer = C64Renderer.vice(settings)
                XCTAssertEqual(try metal.render(image, renderer: renderer, output: .presentation2x,
                                                deviceScale: deviceScale),
                               try renderer.render(image, output: .presentation2x, deviceScale: deviceScale))
            }
        }
        for settings in [C64ColodoreSettings.default, Self.calibratedColodore] {
            let renderer = C64Renderer.colodore(settings)
            let gpu = try metal.render(image, renderer: renderer, output: .presentation3x)
            let cpu = try renderer.render(image, output: .presentation3x)
            XCTAssertEqual(gpu.width, cpu.width)
            XCTAssertEqual(gpu.height, cpu.height)
            let largest = zip(gpu.rgba, cpu.rgba).map { abs(Int($0) - Int($1)) }.max() ?? 0
            XCTAssertLessThanOrEqual(largest, 2, "Colodore Metal output drifted from the CPU renderer")
        }
    }

    /// Frames with different images, renderers, and Colodore settings are encoded without waiting, so earlier
    /// frames are still in flight while later ones write their indices and settings. Each frame keeps its own bytes.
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
        var pending: [(buffer: MTLBuffer, size: C64DisplayImageSize, commandBuffer: MTLCommandBuffer)] = []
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
            if case .vice = renderer {
                XCTAssertEqual(readback, try renderer.render(image, output: .presentation2x), "\(renderer)")
            }
        }
    }

    func testSessionRendersAtTheDisplaysDeviceScale() throws {
        let image = Self.pattern(width: 96, height: 64)
        let session = try metal.makeSession(width: image.width, height: image.height)
        for renderer in [C64Renderer.default, .colodore(.default)] {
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
        for renderer in [C64Renderer.default, .colodore(.default)] {
            let expected = try renderer.renderedSize(for: .presentation2x, of: image)
            let small = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                              width: image.width / 2, height: image.height)
            XCTAssertThrowsError(try session.encodeRender(image, renderer: renderer, output: .presentation2x,
                                                          into: small, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64DisplayRendererError, .invalidDestination(expected: expected))
            }
            let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm,
                                                                      width: expected.width, height: expected.height,
                                                                      mipmapped: false)
            descriptor.usage = [.shaderRead, .shaderWrite]
            let bgra = try XCTUnwrap(device.makeTexture(descriptor: descriptor))
            XCTAssertThrowsError(try session.encodeRender(image, renderer: renderer, output: .presentation2x,
                                                          into: bgra, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64DisplayRendererError, .invalidDestination(expected: expected))
            }
            let texture = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                                width: image.width, height: image.height)
            let other = Self.pattern(width: image.width, height: image.height + 1)
            XCTAssertThrowsError(try session.encodeRender(other, renderer: renderer, output: .presentation2x,
                                                          into: texture, commandBuffer: commandBuffer)) { error in
                XCTAssertEqual(error as? C64DisplayRendererError,
                               .invalidDimensions(width: image.width, height: image.height + 1))
            }
        }
        XCTAssertThrowsError(try metal.makeSession(width: 0, height: 1))
        XCTAssertThrowsError(try C64MetalRenderer(device: nil).makeSession(width: 8, height: 8)) { error in
            XCTAssertEqual(error as? C64DisplayRendererError, .backendUnavailable)
        }
        XCTAssertThrowsError(try C64MetalRenderer(device: nil).render(image, renderer: .default)) { error in
            XCTAssertEqual(error as? C64DisplayRendererError, .backendUnavailable)
        }
    }

    // MARK: Pixels and sRGB images

    func testPixelsDrawEachRenderersPaletteAtSourceSize() throws {
        let open = C64IndexedImage(width: 16, height: 1, indices: Array(UInt8(0)...UInt8(15)))
        let blink = C64IndexedImage(width: 16, height: 1, indices: open.indices.reversed())
        var renderers = Self.renderers
        renderers += C64VICEModel.allCases.map { .vice(C64VICESettings(model: $0)) }
        renderers += [C64ColodoreSettings(brightness: 70), C64ColodoreSettings(contrast: 40),
                      C64ColodoreSettings(saturation: 0)].map { .colodore($0) }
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
            XCTAssertEqual(error as? C64DisplayRendererError, .invalidPaletteCount(15))
        }
        XCTAssertThrowsError(try image.pixels(transparentPixels: [true])) { error in
            XCTAssertEqual(error as? C64DisplayRendererError, .invalidIndexCount(expected: 4, actual: 1))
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
        let palette = C64ColodoreSettings(brightness: 75).displayPalette()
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
        let palette = C64ColodoreSettings(brightness: 0, contrast: 0, saturation: 0).displayPalette()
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
            XCTAssertEqual(error as? C64DisplayRendererError, .invalidPaletteCount(15))
        }
        XCTAssertThrowsError(try C64IndexedPNGEncoder.encode(image, transparentPixels: mask, palette: short)) { error in
            XCTAssertEqual(error as? C64DisplayRendererError, .invalidPaletteCount(15))
        }
    }

    // MARK: Support

    private static var paletteImage: C64IndexedImage {
        C64IndexedImage(width: 17, height: 2, indices: (0..<34).map { UInt8($0 % 16) })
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
