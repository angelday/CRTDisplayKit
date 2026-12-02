import C64DisplayKit
import CoreGraphics
import Foundation
import Metal

// A separate package consumer: resource access is tested through public APIs.
// Metal absence is a failure rather than a skipped packaging check.
struct ProbeFailure: Error, CustomStringConvertible {
    let description: String
}

func require(_ condition: Bool, _ message: String) throws {
    guard condition else { throw ProbeFailure(description: message) }
}

func compare(_ candidate: C64RenderedImage,
             against reference: C64RenderedImage,
             label: String,
             maximum: Int,
             meanLimit: Double) throws {
    try require(candidate.width == reference.width && candidate.height == reference.height,
                "\(label): output dimensions differ")
    try require(candidate.rgba.count == reference.rgba.count,
                "\(label): RGBA lengths differ")
    var largest = 0
    var total = 0
    for offset in stride(from: 0, to: reference.rgba.count, by: 4) {
        try require(candidate.rgba[offset + 3] == 255, "\(label): output is not opaque")
        for channel in 0..<3 {
            let difference = abs(Int(candidate.rgba[offset + channel]) - Int(reference.rgba[offset + channel]))
            largest = max(largest, difference)
            total += difference
        }
    }
    let mean = Double(total) / Double(reference.width * reference.height * 3)
    try require(largest <= maximum && mean <= meanLimit,
                "\(label): max \(largest), mean \(mean) exceeds \(maximum) / \(meanLimit)")
    print("\(label): \(candidate.width)x\(candidate.height), max \(largest), mean \(String(format: "%.6f", mean))")
}

func pixels(from texture: MTLTexture, queue: MTLCommandQueue) throws -> [UInt8] {
    let byteCount = texture.width * texture.height * 4
    guard let buffer = texture.device.makeBuffer(length: byteCount, options: .storageModeShared),
          let commands = queue.makeCommandBuffer(),
          let encoder = commands.makeBlitCommandEncoder() else {
        throw ProbeFailure(description: "Could not create texture readback resources")
    }
    encoder.copy(from: texture,
                 sourceSlice: 0,
                 sourceLevel: 0,
                 sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                 sourceSize: MTLSize(width: texture.width, height: texture.height, depth: 1),
                 to: buffer,
                 destinationOffset: 0,
                 destinationBytesPerRow: texture.width * 4,
                 destinationBytesPerImage: byteCount)
    encoder.endEncoding()
    commands.commit()
    commands.waitUntilCompleted()
    if let error = commands.error { throw error }
    let pointer = buffer.contents().bindMemory(to: UInt8.self, capacity: byteCount)
    return Array(UnsafeBufferPointer(start: pointer, count: byteCount))
}

func readback(_ texture: MTLTexture, size: C64DisplayImageSize, queue: MTLCommandQueue) throws -> C64RenderedImage {
    C64RenderedImage(width: size.width, height: size.height, rgba: try pixels(from: texture, queue: queue))
}

func runProbe() throws {
    guard let device = MTLCreateSystemDefaultDevice(),
          let queue = device.makeCommandQueue() else {
        throw ProbeFailure(description: "Metal is required for this packaging probe")
    }
    print("Metal device: \(device.name)")
    let metal = C64MetalRenderer(device: device)
    let width = 320
    let height = 200
    let indices = (0..<(width * height)).map { offset in
        UInt8(((offset % width) / 8 + (offset / width) / 4) % 16)
    }
    let image = C64IndexedImage(width: width, height: height, indices: indices)
    try image.validate()

    let colodore = C64Renderer.colodore(.default)
    let signal = try metal.render(image, renderer: colodore, output: .signalRGB)
    try compare(signal, against: colodore.render(image, output: .signalRGB),
                label: "Signal RGB", maximum: 0, meanLimit: 0)

    let withoutScanlines = C64Renderer.colodore(C64ColodoreSettings(scanLines: false))
    try compare(metal.render(image, renderer: withoutScanlines, output: .presentation3x),
                against: withoutScanlines.render(image, output: .presentation3x),
                label: "Presentation 3x without scanlines", maximum: 1, meanLimit: 0.020)

    let presentation = try metal.render(image, renderer: colodore, output: .presentation3x)
    try require(presentation.width == 900 && presentation.height == 598,
                "Standard presentation 3x dimensions changed")
    try compare(presentation, against: colodore.render(image, output: .presentation3x),
                label: "Presentation 3x with scanlines", maximum: 2, meanLimit: 0.020)

    let viceSettings = C64VICESettings(brightness: 1100, contrast: 1000, saturation: 1300, tint: 900,
                                       uOnlyDelayLine: true, model: .mos6569R1)
    let vice = C64Renderer.vice(viceSettings)
    let vicePresentation = try metal.render(image, renderer: vice, output: .presentation3x)
    try require(vicePresentation.width == 900 && vicePresentation.height == 600,
                "VICE presentation 3x dimensions changed")
    try compare(vicePresentation, against: vice.render(image, output: .presentation3x),
                label: "VICE presentation 3x", maximum: 0, meanLimit: 0)
    let viceRetina = try metal.render(image, renderer: vice, output: .presentation2x, deviceScale: 2)
    try require(viceRetina.width == 1200 && viceRetina.height == 800, "VICE device-scale dimensions changed")
    // VICE leaves the outermost device columns transparent where its window is wider than its picture.
    try require(viceRetina == vice.render(image, output: .presentation2x, deviceScale: 2),
                "VICE presentation 2x at device scale 2 differs from CPU rendering")
    print("VICE presentation 2x at device scale 2: 1200x800, exact byte match")

    // One session, both renderers, different images and settings, encoded without waiting between frames.
    let session = try metal.makeSession(width: width, height: height)
    let updated = C64IndexedImage(width: width, height: height, indices: indices.map { ($0 + 1) % 16 })
    let calibrated = C64Renderer.colodore(C64ColodoreSettings(brightness: 55, contrast: 95, saturation: 60,
                                                             hanoverBars: true, delayType: .uOnly1084,
                                                             chipRevision: .vicIIFirst))
    let frames: [(C64IndexedImage, C64Renderer)] = [(image, colodore), (updated, calibrated), (image, vice),
                                                     (updated, .default), (image, colodore)]
    var pending: [(MTLTexture, C64DisplayImageSize, C64IndexedImage, C64Renderer, MTLCommandBuffer)] = []
    for (frame, renderer) in frames {
        let texture = try metal.makeTexture(renderer: renderer, output: .presentation2x,
                                            width: width, height: height)
        guard let commands = queue.makeCommandBuffer() else {
            throw ProbeFailure(description: "Could not create session command buffer")
        }
        let size = try session.encodeRender(frame, renderer: renderer, output: .presentation2x,
                                            into: texture, commandBuffer: commands)
        commands.commit()
        pending.append((texture, size, frame, renderer, commands))
    }
    for (number, frame) in pending.enumerated() {
        frame.4.waitUntilCompleted()
        if let error = frame.4.error { throw error }
        let expected = try metal.render(frame.2, renderer: frame.3, output: .presentation2x)
        try require(try readback(frame.0, size: frame.1, queue: queue) == expected,
                    "Session frame \(number + 1) differs from Metal rendering")
    }
    print("Session frames across renderers, images, and settings in flight together: exact byte matches")

    let rgba = indices.flatMap { index -> [UInt8] in
        let color = C64ImageImportAnalyzer.canonicalPalette[Int(index)]
        return [color.r, color.g, color.b, 255]
    }
    let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba, width: width, height: height)
    try require(analysis == .alreadyCanonical(image), "Canonical import changed the indexed image")
    let png = try C64IndexedPNGEncoder.encode(image)
    try require(Array(png.prefix(8)) == [137, 80, 78, 71, 13, 10, 26, 10], "PNG signature is invalid")
    let calibratedPNG = try C64IndexedPNGEncoder.encode(image, palette: calibrated.displayPalette)
    try require(try C64PNGMetadata.read(from: calibratedPNG).palette == calibrated.displayPalette,
                "Indexed PNG palette was not written")
    try require(C64Renderer.default.displayPalette.count == 16, "Display palette is unavailable")
    let pixelsImage = try image.pixels(palette: C64Renderer.default.displayPalette)
    let cgImage = try C64NativeImageConversion.cgImage(from: pixelsImage)
    try require(cgImage.width == width && cgImage.colorSpace?.name == CGColorSpace.sRGB,
                "Pixels image is not an sRGB image of the source size")
    print("Public import, indexed PNG, palette, Pixels, and CGImage APIs: available")
    print("Native package probe passed. This synthetic probe is not the fixture golden suite.")
}

do {
    try runProbe()
} catch {
    FileHandle.standardError.write(Data("Native package probe failed: \(error)\n".utf8))
    exit(1)
}
