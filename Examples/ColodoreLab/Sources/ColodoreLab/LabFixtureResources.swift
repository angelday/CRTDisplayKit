import AppKit
import Foundation

enum LabFixtureResources {
    static func image(named name: String) -> NSImage? {
        guard let url = Bundle.module.url(forResource: name,
                                          withExtension: "png",
                                          subdirectory: "Resources/Goldens") else {
            return nil
        }
        return NSImage(contentsOf: url)
    }
}
