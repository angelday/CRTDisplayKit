import C64DisplayKit
import Foundation
import ImageIO
import UniformTypeIdentifiers

// Renders a C64 picture as a CRT shows it: render-png input.png output.png [vice|colodore]

let arguments = CommandLine.arguments
let renderers: [String: C64Renderer] = ["vice": .default, "colodore": .colodore(.default)]
guard arguments.count == 3 || arguments.count == 4,
      let renderer = renderers[arguments.count == 4 ? arguments[3] : "vice"] else {
    FileHandle.standardError.write(Data("usage: render-png input.png output.png [vice|colodore]\n".utf8))
    exit(64)
}

do {
    // 1. Import: decode the picture and map its colors to the sixteen C64 color indices.
    let prepared = try C64ImageImportPreparation.prepare(data: Data(contentsOf: URL(fileURLWithPath: arguments[1])))
    let image = try prepared.accept().indexedImage

    // 2. Render on the CPU. The output is sRGB-encoded RGBA, three pixels per C64 pixel across.
    let rendered = try renderer.render(image, output: .presentation3x)

    // 3. Export, tagged sRGB.
    let picture = try C64NativeImageConversion.cgImage(from: rendered)
    guard let destination = CGImageDestinationCreateWithURL(URL(fileURLWithPath: arguments[2]) as CFURL,
                                                            UTType.png.identifier as CFString, 1, nil) else {
        throw CocoaError(.fileWriteUnknown)
    }
    CGImageDestinationAddImage(destination, picture, nil)
    guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
    print("\(arguments[2]): \(rendered.width)x\(rendered.height)")
} catch {
    FileHandle.standardError.write(Data("render-png: \(error)\n".utf8))
    exit(1)
}
