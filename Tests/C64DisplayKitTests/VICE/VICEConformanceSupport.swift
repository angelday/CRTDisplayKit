import CryptoKit
import Foundation
import ImageIO
@testable import C64DisplayKit
import XCTest

enum VICEConformance {
    static let repositoryDirectory = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    static let resourceDirectory = Bundle.module.resourceURL!.appendingPathComponent("Resources/VICE")
    static let referenceDirectory = resourceDirectory.appendingPathComponent("Reference")

    /// A test image from `Resources/VICE/TestImages`.
    static func testImageURL(_ name: String) -> URL {
        resourceDirectory.appendingPathComponent("TestImages/\(name).png")
    }

    /// An image imported with C64DisplayKit, as the renderer receives it.
    static func importImage(_ url: URL) throws -> C64IndexedImage {
        try C64ImageImportPreparation.prepare(data: Data(contentsOf: url)).accept().indexedImage
    }

    /// An imported image as the renderer's frame of its own size.
    static func importFrame(_ url: URL) throws -> VICEFrame {
        VICEFrame(try importImage(url))
    }

    /// VICE's defaults with contrast and saturation at 1000.
    static let pulledBack = C64VICESettings(contrast: 1000, saturation: 1000)

    /// The first proof-of-concept settings, `poc` in the reference frames.
    static let firstProofOfConcept = C64VICESettings(
        brightness: 1006, contrast: 1032, saturation: 1011, tint: 908, gamma: 1000, blur: 500,
        scanlineShade: 750, oddLinePhase: 1250, oddLineOffset: 750, uOnlyDelayLine: false)

    /// The second proof-of-concept settings, `poc2` in the reference frames: contrast and saturation at 1000 and
    /// tint 908. The app preset has since moved its tint to VICE's default.
    static let secondProofOfConcept = C64VICESettings(
        brightness: 1006, contrast: 1000, saturation: 1000, tint: 908, gamma: 1000, blur: 500,
        scanlineShade: 750, oddLinePhase: 1250, oddLineOffset: 750, uOnlyDelayLine: false)

    static let stress = C64VICESettings(
        brightness: 1300, contrast: 1800, saturation: 1900, tint: 1500, gamma: 2200, blur: 1000,
        scanlineShade: 300, oddLinePhase: 0, oddLineOffset: 1700, uOnlyDelayLine: false)

    enum FrameName: String {
        case strikeforce, random
    }

    enum SettingsName: String {
        case poc, poc2, `default`, stress

        var settings: C64VICESettings {
            switch self {
            case .poc: VICEConformance.firstProofOfConcept
            case .poc2: VICEConformance.secondProofOfConcept
            case .default: C64VICESettings(contrast: 1250, saturation: 1250)
            case .stress: VICEConformance.stress
            }
        }
    }

    /// One conformance vector: a frame, settings, delay line, model, and SHA-256 hashes of RGBA output.
    struct Vector: CustomStringConvertible {
        let model: C64VICEModel
        let frame: FrameName
        let settings: SettingsName
        let uOnly: Bool
        /// The hash of the reference frame, VICE's renderer output.
        let hash: String
        /// The hash of this renderer's output: the reference hash, except for the random frame, whose reference
        /// frames differ from VICE at the ends of each row (see `isRowEndColumn`).
        let outputHash: String

        var description: String { "\(model.rawValue) \(frame.rawValue) \(settings.rawValue) \(uOnly ? "u-only" : "full")" }
    }

    private static func vectors(_ model: C64VICEModel, _ hashes: [String], randomOutputHashes: [String]) -> [Vector] {
        let layout: [(FrameName, SettingsName, Bool)] = [
            (.strikeforce, .poc, false), (.strikeforce, .poc, true), (.strikeforce, .poc2, false), (.strikeforce, .poc2, true),
            (.random, .poc, false), (.random, .poc, true), (.random, .default, false), (.random, .default, true),
            (.random, .stress, false),
        ]
        precondition(hashes.count == layout.count)
        var outputHashes = randomOutputHashes.makeIterator()
        let vectors = zip(layout, hashes).map { entry, hash in
            Vector(model: model, frame: entry.0, settings: entry.1, uOnly: entry.2, hash: hash,
                   outputHash: entry.0 == .random ? outputHashes.next()! : hash)
        }
        precondition(outputHashes.next() == nil)
        return vectors
    }

    /// The output columns that read beyond the ends of a source row: 0...3 and the last three.
    ///
    /// The random frame's reference frames come from VICE's renderer run on a buffer that held index 0 beyond each
    /// row's ends. VICE's draw buffer holds raster lines back to back, so there a row's ends continue into the
    /// adjacent rows, as the renderer models it. Frames with uniform index 0 borders, such as Strikeforce, read
    /// the same either way.
    static func isRowEndColumn(_ x: Int, width: Int) -> Bool {
        x < 4 || x >= width - 3
    }

    /// Hashes of VICE 3.10's output, the frames in `Reference`.
    static let all: [Vector] = vectors(.mos6569, [
        "e72fe5413b0f5156a54e520d8884a8ed1d145dc1a23f66484b0e72744ea4148b",
        "69f2c3016ef4b7fce187435cfdc3c7ec4d907c33e93c64bf1d90efeec0153a31",
        "2ca05ac76075a0ec9ce748c3e04539a612a671a91c3815e490178595c078ae62",
        "4c332dfbb8738761108f5c69582584a9c15e5727db49aad41d099bf8ac138182",
        "06498d236fe17abfdd86efaabeb7e76f19ad7d5d4f5e3b34bd6728260ba57592",
        "ba96bd84f534e27e480d6603d571d226d3b19349ad261169a5499339f276d793",
        "63e00c03f5d869986cc965ef189794de03f6f65aa76688875faccd1b8d9dc42f",
        "6c167a77b0521bc64baebcb8fac3ad397a6db5746845325a057422519634106c",
        "b697f1d12fa5a47d85cf9f8abda8d90f1213f1756773700e1b206bf63b79b87c",
    ], randomOutputHashes: [
        "28db379a467d6844a4f55bdbc099b2e12cce036185eefac8d3b60331369c8427",
        "c698d66b3dabe3f74ea0d18c3c169ccf4cd284c5267e0d92083181207ad3ebed",
        "8edd40a371fa01434205f77979322a1f29e8778507628cad40ae8686ade6e6d5",
        "08d252b818675a9856cceaff36bffa8f5524ee85051cbeeb400e679e694f6d9a",
        "1f21840155f3b49067d1c77fbfa8e3c4cf264226caeceac7df6d650989bcb057",
    ]) + vectors(.mos8565, [
        "0030cf22932c3ea1fc0f8c6c51df3ff0bc3d0d17fd0a1d3cc4b9f1fc56087d77",
        "37b9bfe2aa53718923a9887d5d0aad63ff3bb0bb029adfb4b5d6a825d9405c9c",
        "3ed138396ed4938ab6e0e30ae1b3473d81a9aa55a2a4f93fc5b21edc1bea942b",
        "a4513feb29643d2fd34649c4cd52299f8880e9df4b14b56666ce57e2a3cba2d1",
        "ecaa046fd9e0701a3966876914a270682a4ee37a927368f018162f67b21201f2",
        "9fd71627ad04762f6abb5a52cc0ec72156281107e30096de61f46f0486e6a23e",
        "87562d13b621b829fe134210ffef32a76c4d8a58d5de8e54eb9adcfee53efa9c",
        "b0ccb579cffb778a2e97e226cdf1c0d56c7b14e006d8fd37bb2a86fc0e5e2b19",
        "0e05c322aadcba12cae20dc9f2695302c4356e4bb86a11b1c2e62907fa4f54ab",
    ], randomOutputHashes: [
        "26227cbdef16e0d090304f217f7c5c8a94ae745cce64baf9660217b48a5e5964",
        "dade8d7e0bee0bb7f73f74c36a6d992dc05b67c202041585dbf8ea0e378d75b9",
        "98681cec347f622d33a67967f31ed8ef696607ba7364d2d34f36f99af6ed728d",
        "b10c3694cdc0eb35821170bf53d05701bb9075173b39f0fb09db24b7f511baad",
        "037bf8dce87500e6c67e0187ada90372e76009db5ea793efd2b0cef3c12ec143",
    ])

    /// The Strikeforce frame: `TestImages/strikeforce.png`, the picture on VICE's normal-border screen with its black
    /// border, imported with C64DisplayKit. Its size makes it start on raster line 16, as VICE shows it.
    static func strikeforceFrame() throws -> VICEFrame {
        let frame = try importFrame(testImageURL("strikeforce"))
        XCTAssertEqual(frame.width, 384)
        XCTAssertEqual(frame.height, 272)
        XCTAssertEqual(frame.firstRasterLine, 16)
        return frame
    }

    /// The random frame: row-major indices from a linear congruential sequence.
    static func randomFrame() -> VICEFrame {
        var state: UInt64 = 12345
        var indices = [UInt8]()
        indices.reserveCapacity(384 * 272)
        for _ in 0..<(384 * 272) {
            state = (state &* 1_103_515_245 &+ 12345) % (1 << 31)
            indices.append(UInt8((state >> 16) % 16))
        }
        return VICEFrame(width: 384, height: 272, firstRasterLine: 16, indices: indices)
    }

    static func frame(_ name: FrameName) throws -> VICEFrame {
        switch name {
        case .strikeforce: try strikeforceFrame()
        case .random: randomFrame()
        }
    }

    static func sha256(_ bytes: [UInt8]) -> String {
        SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    }

    static func referenceURL(_ vector: Vector) -> URL {
        referenceDirectory.appendingPathComponent("\(vector.frame.rawValue)-2x-\(vector.settings.rawValue)-"
            + "\(vector.uOnly ? "u-only" : "full")-\(vector.model.rawValue).png")
    }

    static func render(_ vector: Vector) throws -> C64RenderedImage {
        var settings = vector.settings.settings
        settings.uOnlyDelayLine = vector.uOnly
        settings.model = vector.model
        return VICERenderEngine.render(try frame(vector.frame), settings: settings)
    }

    /// Decoded RGBA bytes of a reference PNG, read from the image's data provider without color conversion.
    static func referenceImage(_ url: URL) throws -> C64RenderedImage {
        let source = try XCTUnwrap(CGImageSourceCreateWithURL(url as CFURL, nil), "Cannot open \(url.path)")
        let image = try XCTUnwrap(CGImageSourceCreateImageAtIndex(source, 0, nil), "Cannot decode \(url.path)")
        XCTAssertEqual(image.bitsPerComponent, 8)
        XCTAssertEqual(image.bitsPerPixel, 32)
        let data = try XCTUnwrap(image.dataProvider?.data as Data?)
        let rowBytes = image.bytesPerRow
        var rgba = [UInt8]()
        rgba.reserveCapacity(image.width * image.height * 4)
        for y in 0..<image.height {
            rgba.append(contentsOf: data[(y * rowBytes)..<(y * rowBytes + image.width * 4)])
        }
        return C64RenderedImage(width: image.width, height: image.height, rgba: rgba)
    }

    /// Describes where two images differ: the first differing pixels and the extent of the differences.
    static func differenceReport(_ actual: C64RenderedImage, _ expected: C64RenderedImage, limit: Int = 8,
                                 excludingColumn excluded: (Int) -> Bool = { _ in false }) -> String {
        guard actual.width == expected.width, actual.height == expected.height else {
            return "size \(actual.width)x\(actual.height), expected \(expected.width)x\(expected.height)"
        }
        var lines = [String]()
        var count = 0
        var maxDelta = 0
        var minX = Int.max, minY = Int.max, maxX = -1, maxY = -1
        for p in 0..<(actual.width * actual.height) where !excluded(p % actual.width) {
            let a = Array(actual.rgba[(p * 4)..<(p * 4 + 4)])
            let e = Array(expected.rgba[(p * 4)..<(p * 4 + 4)])
            guard a != e else { continue }
            count += 1
            let x = p % actual.width
            let y = p / actual.width
            minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
            maxDelta = max(maxDelta, zip(a, e).map { abs(Int($0) - Int($1)) }.max() ?? 0)
            if lines.count < limit { lines.append("(\(x),\(y)) got \(a) expected \(e)") }
        }
        guard count > 0 else { return "no differing pixels" }
        return "\(count) differing pixels in x \(minX)...\(maxX), y \(minY)...\(maxY), max channel delta \(maxDelta); "
            + lines.joined(separator: "; ")
    }
}
