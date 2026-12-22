import CRTDisplayKit
import Foundation
import ImageIO
import UniformTypeIdentifiers

// Renders a picture as a CRT shows it: render-png input.png output.png. C64 art goes through VICE's PAL CRT and
// anything else through CRT-Geom Deluxe, each picture's default renderer.

let arguments = CommandLine.arguments
guard arguments.count == 3 else {
    FileHandle.standardError.write(Data("usage: render-png input.png output.png\n".utf8))
    exit(64)
}

do {
    // 1. Read: C64 art is mapped to the sixteen C64 color indices, anything else kept in its own colors.
    // A tool that knows what it draws names it, as in CRTPicture(data: data, kind: .rgb, pixelAspect: .snes), and its
    // renderer, as in CRTRenderer.crtGeomDeluxe().
    let picture = try CRTPicture(data: Data(contentsOf: URL(fileURLWithPath: arguments[1])))

    // 2. Render. The output is sRGB-encoded RGBA, three pixels per source pixel down.
    let rendered = try picture.defaultRenderer.render(picture, output: .presentation3x)

    // 3. Export, tagged sRGB.
    let image = try rendered.cgImage()
    guard let destination = CGImageDestinationCreateWithURL(URL(fileURLWithPath: arguments[2]) as CFURL,
                                                            UTType.png.identifier as CFString, 1, nil) else {
        throw CocoaError(.fileWriteUnknown)
    }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
    print("\(arguments[2]): \(rendered.width)x\(rendered.height)")
} catch {
    FileHandle.standardError.write(Data("render-png: \(error)\n".utf8))
    exit(1)
}
