import CRTDisplayKit
import CoreGraphics
import ImageIO
import Metal
import XCTest

/// The front door for any picture: the C64-art rule that `CRTPicture(data:)` applies, the default renderer for each
/// kind of picture, and the pixel aspect that presentation outputs apply to a picture in its own colors.
final class PictureInputTests: XCTestCase {
    // MARK: Pixel aspect

    func testPixelAspectPresetsAndLimits() throws {
        XCTAssertEqual(CRTPixelAspect.c64PAL.value, VICEPresentation.palPixelAspect)
        XCTAssertEqual(CRTPixelAspect.square.value, 1)
        XCTAssertEqual(CRTPixelAspect.snes.value, Float(8.0 / 7.0))
        XCTAssertEqual(CRTPixelAspect.amigaNTSC.value, Float(6.0 / 7.0))
        XCTAssertEqual(CRTPixelAspect.megaDrive.value, Float(32.0 / 35.0))
        XCTAssertEqual(CRTPixelAspect.neoGeo.value, Float(45.0 / 44.0))
        XCTAssertEqual(CRTPixelAspect.vga.value, Float(5.0 / 6.0))
        XCTAssertEqual(CRTPixelAspect.amigaPAL.value, Float(7.375 / 7.09379))
        XCTAssertEqual(Set(CRTPixelAspect.presets.map(\.name)).count, CRTPixelAspect.presets.count)
        XCTAssertEqual(CRTPixelAspect(Float(1)), .square)
        XCTAssertEqual(try XCTUnwrap(CRTPixelAspect(0.25)).value, 0.25)
        XCTAssertEqual(try XCTUnwrap(CRTPixelAspect(Double(4))).value, 4)
        for value: Float in [0, -1, 0.2, 4.5, .nan, .infinity] {
            XCTAssertNil(CRTPixelAspect(value), "\(value)")
        }
    }

    /// The window is the frame's size with the width times the aspect, rounded up, as VICE's true aspect mode sizes
    /// its window for the C64.
    func testPresentationSizesApplyThePictureAspect() throws {
        let picture = try Self.gradient(width: 320, height: 256, pixelAspect: .amigaPAL)
        for renderer in [CRTRenderer.vice(.default), .crtGeomDeluxe(.default)] {
            for (output, scale) in [(CRTDisplayOutput.presentation2x, 2), (.presentation3x, 3), (.presentation(scale: 4), 4)] {
                let width = Int((Float(320 * scale) * CRTPixelAspect.amigaPAL.value).rounded(.up))
                XCTAssertEqual(try renderer.renderedSize(for: output, of: .rgb(picture)),
                               CRTImageSize(width: width, height: 256 * scale), "\(renderer) \(output)")
                XCTAssertEqual(try renderer.renderedSize(for: output, of: .rgb(picture), deviceScale: 2),
                               CRTImageSize(width: 2 * width, height: 512 * scale))
            }
            XCTAssertEqual(try renderer.renderedSize(for: .squarePixels(scale: 3), of: .rgb(picture)),
                           CRTImageSize(width: 960, height: 768))
        }
        XCTAssertEqual(try CRTRenderer.vice(.default).renderedSize(for: .presentation2x, width: 320, height: 200,
                                                                   pixelAspect: .c64PAL),
                       CRTImageSize(width: 600, height: 400))
    }

    /// Square pixels turn the aspect off, so a square picture's presentation is its square-pixel output.
    func testSquarePicturesPresentAsSquarePixels() throws {
        let picture = CRTPicture.rgb(try Self.gradient(width: 40, height: 30, pixelAspect: .square))
        let metal = CRTMetalRenderer()
        for renderer in [CRTRenderer.vice(.default), .crtGeomDeluxe(.default)] {
            for scale in [2, 3] {
                for deviceScale in [1, 2] {
                    XCTAssertEqual(try renderer.render(picture, output: .presentation(scale: scale), deviceScale: deviceScale),
                                   try renderer.render(picture, output: .squarePixels(scale: scale), deviceScale: deviceScale),
                                   "\(renderer) \(scale)x at \(deviceScale) on the CPU")
                    XCTAssertEqual(try metal.render(picture, renderer: renderer, output: .presentation(scale: scale),
                                                    deviceScale: deviceScale),
                                   try metal.render(picture, renderer: renderer, output: .squarePixels(scale: scale),
                                                    deviceScale: deviceScale),
                                   "\(renderer) \(scale)x at \(deviceScale)")
                }
            }
        }
    }

    /// A full-color picture with the C64's aspect is presented exactly as a C64 frame is, and other aspects reach
    /// VICE's presentation on the CPU and in Metal alike.
    func testVICEPresentsEachAspectOnTheCPUAndInMetal() throws {
        let metal = CRTMetalRenderer()
        let session = try metal.makeSession(width: 48, height: 36)
        let queue = try XCTUnwrap(metal.device?.makeCommandQueue())
        for aspect in [CRTPixelAspect.c64PAL, .amigaPAL, .snes, .vga, try XCTUnwrap(CRTPixelAspect(Float(0.5)))] {
            let picture = try Self.gradient(width: 48, height: 36, pixelAspect: aspect)
            let frame = try VICERenderer().renderFrame(.rgb(picture))
            for scale in [2, 3] {
                for deviceScale in [1, 2] {
                    let expected = VICEPresentation.present(frame, scale: scale, deviceScale: deviceScale,
                                                            pixelAspect: aspect)
                    let output = CRTDisplayOutput.presentation(scale: scale)
                    let label = "\(aspect.value) \(scale)x at \(deviceScale)"
                    XCTAssertEqual(try VICERenderer().render(.rgb(picture), output: output, deviceScale: deviceScale),
                                   expected, label)
                    XCTAssertEqual(try metal.render(.rgb(picture), renderer: .vice(.default), output: output,
                                                    deviceScale: deviceScale), expected, label)
                    let texture = try metal.makeTexture(for: .rgb(picture), renderer: .vice(.default), output: output,
                                                        deviceScale: deviceScale)
                    let commands = try XCTUnwrap(queue.makeCommandBuffer())
                    let size = try session.encodeRender(.rgb(picture), renderer: .vice(.default), output: output,
                                                        deviceScale: deviceScale, into: texture,
                                                        commandBuffer: commands)
                    commands.commit()
                    commands.waitUntilCompleted()
                    XCTAssertEqual(size, CRTImageSize(width: expected.width, height: expected.height), label)
                    XCTAssertEqual(try Self.bytes(of: texture, device: metal.device!), expected.rgba, label)
                }
            }
        }
    }

    // MARK: The C64-art rule

    func testPicturesFromDataFollowTheC64ArtRule() throws {
        let canonical = C64ImageImportAnalyzer.canonicalPalette
        var c64: [UInt8] = []
        for offset in 0..<(16 * 4) {
            let color = canonical[offset % 16]
            c64 += [color.r, color.g, color.b, 255]
        }
        let c64Picture = try CRTPicture(data: Self.png(width: 16, height: 4, rgba: c64), pixelAspect: .snes)
        guard case .c64(let image) = c64Picture else { return XCTFail("canonical colors are C64 art") }
        XCTAssertEqual(image.indices, (0..<64).map { UInt8($0 % 16) })
        XCTAssertEqual(c64Picture.pixelAspect, .c64PAL, "C64 art keeps the C64's aspect")
        XCTAssertEqual(c64Picture.defaultRenderer, .vice(.default))

        // Seventeen colors are too many for the C64.
        var many = c64
        many += [1, 2, 3, 255, 1, 2, 3, 255, 1, 2, 3, 255, 1, 2, 3, 255]
        let manyPicture = try CRTPicture(data: Self.png(width: 17, height: 4, rgba: many), pixelAspect: .snes)
        guard case .rgb(let rgb) = manyPicture else { return XCTFail("seventeen colors are not C64 art") }
        XCTAssertEqual(rgb.pixelAspect, .snes)
        XCTAssertEqual(manyPicture.pixelAspect, .snes)
        XCTAssertEqual(manyPicture.defaultRenderer, .crtGeomDeluxe(.default))
        XCTAssertEqual(Array(rgb.rgba[0..<4]), [canonical[0].r, canonical[0].g, canonical[0].b, 255])

        // Sixteen colors that are not C64 colors: EGA's palette.
        let egaColors: [UInt32] = [0x000000, 0x0000AA, 0x00AA00, 0x00AAAA, 0xAA0000, 0xAA00AA, 0xAA5500, 0xAAAAAA,
                                   0x555555, 0x5555FF, 0x55FF55, 0x55FFFF, 0xFF5555, 0xFF55FF, 0xFFFF55, 0xFFFFFF]
        let ega: [UInt8] = egaColors.flatMap { color -> [UInt8] in
            [UInt8(color >> 16), UInt8(color >> 8 & 0xFF), UInt8(color & 0xFF), 255]
        }
        let egaData = try Self.png(width: 16, height: 1, rgba: ega)
        XCTAssertNil(try C64ImageImportPreparation.prepareC64Art(data: egaData))
        guard case .rgb = try CRTPicture(data: egaData) else { return XCTFail("EGA colors are not C64 colors") }

        // Partial transparency is not C64 art; an empty image is an error, not a picture.
        let partial: [UInt8] = [0, 0, 0, 255, 128, 128, 128, 128]
        XCTAssertNil(try C64ImageImportPreparation.prepareC64Art(data: Self.png(width: 2, height: 1, rgba: partial)))
        XCTAssertThrowsError(try CRTPicture(data: Self.png(width: 1, height: 1, rgba: [0, 0, 0, 0]))) { error in
            XCTAssertEqual(error as? C64ImagePreparationError, .noVisiblePixels)
        }
        XCTAssertThrowsError(try CRTPicture(data: Data([1, 2, 3])))
    }

    func testANamedKindReadsAPictureWhateverItsColors() throws {
        // Four reds, more than the C64 has, and a clear pixel.
        let reds = try Self.png(width: 5, height: 1, rgba: [0xFF, 0, 0, 255, 0xE0, 0, 0, 255, 0xC0, 0, 0, 255,
                                                            0xA0, 0, 0, 255, 0, 0, 0, 0])
        guard case .rgb = try CRTPicture(data: reds) else { return XCTFail("four reds are not C64 colors") }
        let mapped = try CRTPicture(data: reds, kind: .c64, pixelAspect: .snes)
        guard case .c64(let image) = mapped else { return XCTFail("a picture named C64 art is C64 art") }
        XCTAssertEqual(image, try C64ImageImportPreparation.prepare(data: reds).accept().indexedImage)
        XCTAssertEqual(mapped.pixelAspect, .c64PAL)

        let blackAndWhite = try Self.png(width: 2, height: 1, rgba: [0, 0, 0, 255, 255, 255, 255, 255])
        guard case .c64 = try CRTPicture(data: blackAndWhite) else { return XCTFail("black and white are C64 colors") }
        let kept = try CRTPicture(data: blackAndWhite, kind: .rgb, pixelAspect: .snes)
        guard case .rgb(let rgb) = kept else { return XCTFail("a picture named RGB keeps its colors") }
        XCTAssertEqual(rgb.rgba, [0, 0, 0, 255, 255, 255, 255, 255])
        XCTAssertEqual(kept.pixelAspect, .snes)

        // A named kind never falls back to the other.
        let seventeen = try Self.png(width: 17, height: 1, rgba: (0..<17).flatMap { [UInt8($0 * 15), 0, 0, 255] })
        XCTAssertThrowsError(try CRTPicture(data: seventeen, kind: .c64)) { error in
            guard case .tooManyColors = error as? C64ImagePreparationError else { return XCTFail("\(error)") }
        }
        let partial = try Self.png(width: 1, height: 1, rgba: [255, 255, 255, 128])
        XCTAssertThrowsError(try CRTPicture(data: partial, kind: .c64)) { error in
            guard case .partiallyTransparentPixel = error as? C64ImagePreparationError else {
                return XCTFail("\(error)")
            }
        }
    }

    func testRenderersWithoutSettingsUseTheDefaults() {
        XCTAssertEqual(CRTRenderer.vice(), .vice(.default))
        XCTAssertEqual(CRTRenderer.crtGeomDeluxe(), .crtGeomDeluxe(.default))
    }

    func testPictureValidationAndSize() throws {
        let image = C64IndexedImage(width: 3, height: 2, indices: [0, 1, 2, 3, 4, 16])
        XCTAssertEqual(CRTPicture.c64(image).width, 3)
        XCTAssertEqual(CRTPicture.c64(image).height, 2)
        XCTAssertThrowsError(try CRTPicture.c64(image).validate()) { error in
            XCTAssertEqual(error as? CRTRendererError, .invalidColorIndex(16))
        }
        XCTAssertThrowsError(try CRTRenderer.vice(.default).renderedSize(for: .presentation2x, of: .c64(image)))
        let picture = try Self.gradient(width: 5, height: 4, pixelAspect: .vga)
        XCTAssertNoThrow(try CRTPicture.rgb(picture).validate())
        XCTAssertEqual(CRTPicture.rgb(picture).width, 5)
        XCTAssertEqual(CRTPicture.rgb(picture).height, 4)
    }

    // MARK: Helpers

    private static func gradient(width: Int, height: Int, pixelAspect: CRTPixelAspect) throws -> CRTRGBImage {
        var rgba: [UInt8] = []
        for y in 0..<height {
            for x in 0..<width {
                rgba += [UInt8(x * 255 / max(width - 1, 1)), UInt8(y * 255 / max(height - 1, 1)),
                         UInt8((x * 7 + y * 3) % 256), 255]
            }
        }
        return try CRTRGBImage(width: width, height: height, rgba: rgba, pixelAspect: pixelAspect)
    }

    /// Straight RGBA as an sRGB PNG.
    private static func png(width: Int, height: Int, rgba: [UInt8]) throws -> Data {
        let space = try XCTUnwrap(CGColorSpace(name: CGColorSpace.sRGB))
        let provider = try XCTUnwrap(CGDataProvider(data: Data(rgba) as CFData))
        let image = try XCTUnwrap(CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32,
                                          bytesPerRow: width * 4, space: space,
                                          bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                                          provider: provider, decode: nil, shouldInterpolate: false,
                                          intent: .defaultIntent))
        let data = NSMutableData()
        let destination = try XCTUnwrap(CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil))
        CGImageDestinationAddImage(destination, image, nil)
        XCTAssertTrue(CGImageDestinationFinalize(destination))
        return data as Data
    }

    private static func bytes(of texture: MTLTexture, device: MTLDevice) throws -> [UInt8] {
        let queue = try XCTUnwrap(device.makeCommandQueue())
        let rowBytes = texture.width * 4
        let buffer = try XCTUnwrap(device.makeBuffer(length: rowBytes * texture.height, options: .storageModeShared))
        let commands = try XCTUnwrap(queue.makeCommandBuffer())
        let blit = try XCTUnwrap(commands.makeBlitCommandEncoder())
        blit.copy(from: texture, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                  sourceSize: MTLSize(width: texture.width, height: texture.height, depth: 1), to: buffer,
                  destinationOffset: 0, destinationBytesPerRow: rowBytes,
                  destinationBytesPerImage: rowBytes * texture.height)
        blit.endEncoding()
        commands.commit()
        commands.waitUntilCompleted()
        return Array(UnsafeBufferPointer(start: buffer.contents().bindMemory(to: UInt8.self, capacity: buffer.length),
                                         count: buffer.length))
    }
}
