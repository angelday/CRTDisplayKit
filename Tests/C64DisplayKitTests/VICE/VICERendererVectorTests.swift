@testable import C64DisplayKit
import Foundation
import XCTest

/// `Resources/VICE/renderer-vectors.json` pins this renderer's presented outputs and CRT-off palettes. The
/// JavaScript renderer's Node tests check the same file, so the two renderers cannot drift apart unnoticed.
final class VICERendererVectorTests: XCTestCase {
    private struct Settings: Decodable {
        let brightness, contrast, saturation, tint, gamma, blur, scanlineShade, oddLinePhase, oddLineOffset: Int
        let uOnlyDelayLine: Bool
        let model: String

        var value: C64VICESettings {
            C64VICESettings(brightness: brightness, contrast: contrast, saturation: saturation, tint: tint, gamma: gamma,
                            blur: blur, scanlineShade: scanlineShade, oddLinePhase: oddLinePhase,
                            oddLineOffset: oddLineOffset, uOnlyDelayLine: uOnlyDelayLine,
                            model: C64VICEModel(rawValue: model)!)
        }
    }

    private struct Output: Decodable {
        let image: String
        let settings: Settings
        let output: String
        let width: Int
        let height: Int
        let sha256: String
    }

    private struct Palette: Decodable {
        let settings: Settings
        let colors: [String]
    }

    private struct Vectors: Decodable {
        let images: [String: String]
        let outputs: [Output]
        let palettes: [Palette]
    }

    private let resources = Bundle.module.resourceURL!.appendingPathComponent("Resources")

    private func vectors() throws -> Vectors {
        try JSONDecoder().decode(Vectors.self, from: Data(contentsOf: resources.appendingPathComponent("VICE/renderer-vectors.json")))
    }

    func testPresentedOutputsMatchTheVectors() throws {
        let vectors = try vectors()
        let outputs: [String: C64DisplayOutput] = [
            "presentation2x": .presentation2x, "presentation3x": .presentation3x,
            "square2x": .squarePixels(scale: 2), "square3x": .squarePixels(scale: 3),
        ]
        var images: [String: C64IndexedImage] = [:]
        for (name, path) in vectors.images {
            images[name] = try VICEConformance.importImage(resources.appendingPathComponent(path))
        }
        XCTAssertEqual(vectors.outputs.count, 9)
        for vector in vectors.outputs {
            let output = try XCTUnwrap(outputs[vector.output])
            let rendered = try C64VICERenderer().render(try XCTUnwrap(images[vector.image]), settings: vector.settings.value,
                                                        output: output)
            let label = "\(vector.image) \(vector.output) \(vector.settings.model)"
            XCTAssertEqual(rendered.width, vector.width, label)
            XCTAssertEqual(rendered.height, vector.height, label)
            XCTAssertEqual(VICEConformance.sha256(rendered.rgba), vector.sha256, label)
        }
    }

    func testPalettesMatchTheVectors() throws {
        let vectors = try vectors()
        XCTAssertEqual(vectors.palettes.count, 5)
        for vector in vectors.palettes {
            let colors = vector.settings.value.displayPalette().map { String(format: "%02x%02x%02x", $0.r, $0.g, $0.b) }
            XCTAssertEqual(colors, vector.colors, vector.settings.model)
        }
    }
}
