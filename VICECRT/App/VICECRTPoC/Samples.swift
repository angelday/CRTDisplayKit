import C64DisplayKit
import Foundation

/// Images bundled with the app: a normal-screen picture and multi-screen images that are rendered whole.
struct Sample: Identifiable {
    let resource: String
    let title: String
    let author: String
    let size: String

    var id: String { resource }
    var url: URL? { Bundle.main.url(forResource: resource, withExtension: "png") }

    static let all = [
        Sample(resource: "129117", title: "Strikeforce", author: "Prowler", size: "320x200"),
        Sample(resource: "x-marks-the-spot-end-screen", title: "X Marks the Spot (End screen)", author: "Razorback",
               size: "1664x1152"),
        Sample(resource: "bigflower", title: "Comaland 100% (Bigflower)", author: "Mirage", size: "1600x264"),
        Sample(resource: "ad-astra", title: "Ad Astra", author: "Sulevi", size: "2400x208"),
    ]
}

extension C64VICESettings {
    /// The proof of concept's preset: VICE's defaults with contrast and saturation at 100%, for a VIC-II model.
    static func proofOfConcept(model: C64VICEModel = .default) -> C64VICESettings {
        C64VICESettings(contrast: 1000, saturation: 1000, model: model)
    }

    /// VICE's defaults for a VIC-II model.
    static func viceDefaults(model: C64VICEModel = .default) -> C64VICESettings {
        C64VICESettings(contrast: 1250, saturation: 1250, model: model)
    }
}
