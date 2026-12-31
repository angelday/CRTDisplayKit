@testable import CRTDisplayKit
import XCTest

/// Every conformance vector, VICE 3.11's double-size output for both VIC-II models.
final class VICEConformanceTests: XCTestCase {
    func testHashes6569() throws {
        try checkHashes(.mos6569)
    }

    func testHashes8565() throws {
        try checkHashes(.mos8565)
    }

    /// The 6569R1 has no reference frames. These hashes are of the renderer's output for Strikeforce, which matched
    /// VICE 3.10's window byte for byte when VICE ran the picture as a 6569R1 (`-VICIImodel 6569r1`), and which
    /// VICE 3.11's renderer produces too.
    func testHashes6569R1() throws {
        var pulledBack = VICESettings.default
        pulledBack.contrast = 1000
        pulledBack.saturation = 1000
        var pulledBackUOnly = pulledBack
        pulledBackUOnly.uOnlyDelayLine = true
        let vectors: [(String, VICESettings, String)] = [
            ("contrast and saturation 1000, full delay line", pulledBack,
             "4c4d5163044d7a66311287649a8d654cf9261409cf13be0132a0d245220fcdde"),
            ("contrast and saturation 1000, U-only delay line", pulledBackUOnly,
             "d7e99da5de073ca529ae142559d986904cea36944998816f17bfe41dd74d67fa"),
            ("VICE defaults", VICESettings(contrast: 1250, saturation: 1250), "7a63b1d678597471d832216c91f27137ae970bb67ef9a983d38ffb3cbf60ab2a"),
        ]
        let frame = try VICEConformance.strikeforceFrame()
        for (name, settings, hash) in vectors {
            var settings = settings
            settings.model = .mos6569R1
            let image = VICERenderEngine.render(frame, settings: settings)
            XCTAssertEqual(VICEConformance.sha256(image.rgba), hash, name)
        }
    }

    func testVectorTablesAreComplete() {
        XCTAssertEqual(VICEConformance.all.count, 18)
        XCTAssertEqual(Set(VICEConformance.all.map(\.hash)).count, 18)
        XCTAssertEqual(Set(VICEConformance.all.map(\.outputHash)).count, 18)
    }

    func testThe6569And8565DifferOnlyInChroma() {
        let a = VICETables(settings: VICEConformance.pulledBack, model: .mos6569)
        let b = VICETables(settings: VICEConformance.pulledBack, model: .mos8565)
        XCTAssertEqual(a.luma, b.luma)
        XCTAssertEqual(a.picture, b.picture)
        XCTAssertEqual(a.between, b.between)
        XCTAssertNotEqual(a.evenU, b.evenU)
        XCTAssertNotEqual(a.oddV, b.oddV)
    }

    /// The first revision has the 6569's chroma and five luminance levels.
    func testThe6569R1DiffersFromThe6569OnlyInLuminance() {
        let r1 = VICETables(settings: VICEConformance.pulledBack, model: .mos6569R1)
        let r5 = VICETables(settings: VICEConformance.pulledBack, model: .mos6569)
        XCTAssertEqual(r1.evenU, r5.evenU)
        XCTAssertEqual(r1.evenV, r5.evenV)
        XCTAssertEqual(r1.oddU, r5.oddU)
        XCTAssertEqual(r1.oddV, r5.oddV)
        XCTAssertNotEqual(r1.luma, r5.luma)
        XCTAssertEqual(Set(r1.luma).count, 5)
        XCTAssertEqual(Set(r5.luma).count, 9)
        XCTAssertEqual(VICIIModel.allCases.map(\.rawValue), ["6569R1", "6569", "8565"])
    }

    func testDefaultModelIsThe8565() throws {
        let frame = try VICEConformance.strikeforceFrame()
        XCTAssertEqual(VICIIModel.default, .mos8565)
        XCTAssertEqual(VICESettings.default.model, .mos8565)
        XCTAssertEqual(VICERenderEngine.render(frame, settings: VICEConformance.pulledBack),
                       VICERenderEngine.render(frame, settings: VICESettings(contrast: 1000, saturation: 1000, model: .mos8565)))
    }

    func testOddLinePhaseChangesNoOutput() throws {
        let frames = try [VICEConformance.strikeforceFrame(), VICEConformance.randomFrame()]
        for model in VICIIModel.allCases {
            for frame in frames {
                for base in [VICEConformance.pulledBack, VICEConformance.firstProofOfConcept, VICEConformance.stress] {
                    for uOnly in [false, true] {
                        var settings = base
                        settings.uOnlyDelayLine = uOnly
                        settings.model = model
                        let expected = VICERenderEngine.render(frame, settings: settings)
                        for phase in [0, 1, 999, 1250, 2000] {
                            settings.oddLinePhase = phase
                            let output = VICERenderEngine.render(frame, settings: settings)
                            XCTAssertEqual(output, expected, "Odd-line phase \(phase) changed \(model.rawValue) output")
                        }
                    }
                }
            }
        }
    }

    // MARK: Helpers

    private func checkHashes(_ model: VICIIModel) throws {
        for vector in VICEConformance.all where vector.model == model {
            let image = try VICEConformance.render(vector)
            XCTAssertEqual(image.width, 768)
            XCTAssertEqual(image.height, 544)
            let url = VICEConformance.referenceURL(vector)
            if vector.outputHash != vector.hash {
                let reference = try VICEConformance.referenceImage(url)
                let report = VICEConformance.differenceReport(image, reference) {
                    VICEConformance.isRowEndColumn($0, width: image.width)
                }
                XCTAssertEqual(report, "no differing pixels", "\(vector) against \(url.lastPathComponent) away from the row ends")
            }
            let hash = VICEConformance.sha256(image.rgba)
            guard hash != vector.outputHash else { continue }
            let reference = try VICEConformance.referenceImage(url)
            XCTFail("\(vector): hash \(hash) differs from \(vector.outputHash). Against \(url.lastPathComponent): "
                + VICEConformance.differenceReport(image, reference))
        }
    }
}
