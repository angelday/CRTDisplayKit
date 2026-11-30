import C64DisplayKit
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

func runProbe() throws {
    guard let device = MTLCreateSystemDefaultDevice(),
          let queue = device.makeCommandQueue() else {
        throw ProbeFailure(description: "Metal is required for this packaging probe")
    }
    print("Metal device: \(device.name)")
    let cpu = C64DisplayCPUReferenceRenderer()
    let metal = C64DisplayMetalRenderer(device: device)
    let width = 320
    let height = 200
    let indices = (0..<(width * height)).map { offset in
        UInt8(((offset % width) / 8 + (offset / width) / 4) % 16)
    }
    let image = C64IndexedImage(width: width, height: height, indices: indices)
    try image.validate()

    let signal = try metal.render(image, output: .signalRGB)
    try compare(signal, against: cpu.render(image, output: .signalRGB),
                label: "Signal RGB", maximum: 0, meanLimit: 0)

    let withoutScanlines = C64DisplaySettings(scanLines: false)
    try compare(metal.render(image, settings: withoutScanlines, output: .presentation3x),
                against: cpu.render(image, settings: withoutScanlines, output: .presentation3x),
                label: "Presentation 3x without scanlines", maximum: 1, meanLimit: 0.020)

    let presentation = try metal.render(image, output: .presentation3x)
    try require(presentation.width == 900 && presentation.height == 598,
                "Standard presentation 3x dimensions changed")
    try compare(presentation, against: cpu.render(image, output: .presentation3x),
                label: "Presentation 3x with scanlines", maximum: 2, meanLimit: 0.020)

    let texture = try metal.renderTexture(image, output: .presentation3x)
    try require(try pixels(from: texture.texture, queue: queue) == presentation.rgba,
                "Texture output differs from the byte-rendering path")
    print("Texture path: exact byte match")

    let session = try metal.makeSession(for: image)
    let destination = try metal.makeTexture(for: image, output: .presentation2x)
    let updated = C64IndexedImage(width: width, height: height, indices: indices.map { ($0 + 1) % 16 })
    let calibrated = C64DisplaySettings(brightness: 55,
                                       contrast: 95,
                                       saturation: 60,
                                       hanoverBars: true,
                                       delayType: .uOnly1084,
                                       chipRevision: .vicIIFirst)
    let sessionCases = [(image, C64DisplaySettings.default), (updated, calibrated), (image, C64DisplaySettings.default)]
    for (number, pair) in sessionCases.enumerated() {
        // Each render completes before the session's resources are updated.
        try session.update(image: pair.0)
        guard let commands = queue.makeCommandBuffer() else {
            throw ProbeFailure(description: "Could not create session command buffer")
        }
        let size = try session.encodeRender(settings: pair.1, output: .presentation2x,
                                            into: destination, commandBuffer: commands)
        commands.commit()
        commands.waitUntilCompleted()
        if let error = commands.error { throw error }
        try require(size.width == 600 && size.height == 399, "Standard presentation 2x dimensions changed")
        let readback = C64RenderedImage(width: size.width, height: size.height,
                                        rgba: try pixels(from: destination, queue: queue))
        let expected = try metal.render(pair.0, settings: pair.1, output: .presentation2x)
        try require(readback == expected, "Session update \(number + 1) differs from fresh Metal rendering")
    }
    print("Session image/settings updates and restoration: exact byte matches")

    let viceCPU = C64VICERenderer()
    let viceMetal = C64VICEMetalRenderer(device: device)
    let viceSettings = C64VICESettings(brightness: 1100, contrast: 1000, saturation: 1300, tint: 900,
                                       uOnlyDelayLine: true, model: .mos6569R1)
    try compare(viceMetal.renderFrame(image, settings: viceSettings),
                against: viceCPU.renderFrame(image, settings: viceSettings),
                label: "VICE frame", maximum: 0, meanLimit: 0)
    let vicePresentation = try viceMetal.render(image, settings: viceSettings, output: .presentation3x)
    try require(vicePresentation.width == 900 && vicePresentation.height == 600,
                "VICE presentation 3x dimensions changed")
    try compare(vicePresentation, against: viceCPU.render(image, settings: viceSettings, output: .presentation3x),
                label: "VICE presentation 3x", maximum: 0, meanLimit: 0)
    let viceTexture = try viceMetal.renderTexture(image, settings: viceSettings, output: .presentation3x)
    try require(try pixels(from: viceTexture.texture, queue: queue) == vicePresentation.rgba,
                "VICE texture output differs from the byte-rendering path")
    let viceSession = try viceMetal.makeSession(for: image)
    let viceDestination = try viceMetal.makeTexture(for: image, output: .presentation2x)
    for (number, pair) in [(image, C64VICESettings.default), (updated, viceSettings),
                           (image, C64VICESettings.default)].enumerated() {
        try viceSession.update(image: pair.0)
        guard let commands = queue.makeCommandBuffer() else {
            throw ProbeFailure(description: "Could not create VICE session command buffer")
        }
        let size = try viceSession.encodeRender(settings: pair.1, output: .presentation2x,
                                                into: viceDestination, commandBuffer: commands)
        commands.commit()
        commands.waitUntilCompleted()
        if let error = commands.error { throw error }
        try require(size.width == 600 && size.height == 400, "VICE presentation 2x dimensions changed")
        let readback = C64RenderedImage(width: size.width, height: size.height,
                                        rgba: try pixels(from: viceDestination, queue: queue))
        try require(readback == viceCPU.render(pair.0, settings: pair.1, output: .presentation2x),
                    "VICE session update \(number + 1) differs from CPU rendering")
    }
    print("VICE texture and session paths: exact byte matches")

    let rgba = indices.flatMap { index -> [UInt8] in
        let color = C64ImageImportAnalyzer.canonicalPalette[Int(index)]
        return [color.r, color.g, color.b, 255]
    }
    let analysis = try C64ImageImportAnalyzer.analyze(rgba: rgba, width: width, height: height)
    try require(analysis == .alreadyCanonical(image), "Canonical import changed the indexed image")
    let png = try C64IndexedPNGEncoder.encode(image)
    try require(Array(png.prefix(8)) == [137, 80, 78, 71, 13, 10, 26, 10], "PNG signature is invalid")
    try require(C64DisplaySettings.default.displayPalette().count == 16, "Display palette is unavailable")
    print("Public import, indexed PNG, and palette APIs: available")
    print("Native package probe passed. This synthetic probe is not the fixture golden suite.")
}

do {
    try runProbe()
} catch {
    FileHandle.standardError.write(Data("Native package probe failed: \(error)\n".utf8))
    exit(1)
}
