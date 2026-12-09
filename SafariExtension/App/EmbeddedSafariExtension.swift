// The Safari Web Extension this app contains. Opening the app registers it
// with Safari, but Safari leaves every new extension off and only the user
// can turn one on, so all the app can do is read its state and open Safari's
// settings at it.

import Foundation
import SafariServices

struct EmbeddedSafariExtension {
    static let extensionPoint = "com.apple.Safari.web-extension"

    /// The Safari Web Extension in this build's PlugIns, or nil in a build
    /// without one, so the window never offers to open Safari at nothing.
    static let current = find(in: .main)

    let identifier: String

    /// Found by extension point rather than by file name, so renaming the
    /// extension target does not quietly break the window's button.
    static func find(in bundle: Bundle) -> EmbeddedSafariExtension? {
        guard let plugIns = bundle.builtInPlugInsURL,
              let contents = try? FileManager.default.contentsOfDirectory(at: plugIns,
                                                                          includingPropertiesForKeys: nil)
        else { return nil }

        for url in contents.sorted(by: { $0.lastPathComponent < $1.lastPathComponent })
        where url.pathExtension == "appex" {
            guard let appex = Bundle(url: url),
                  let identifier = appex.bundleIdentifier,
                  let attributes = appex.object(forInfoDictionaryKey: "NSExtension") as? [String: Any],
                  attributes["NSExtensionPointIdentifier"] as? String == extensionPoint
            else { continue }
            return EmbeddedSafariExtension(identifier: identifier)
        }
        return nil
    }

    /// Whether Safari has the extension turned on, or nil when Safari cannot
    /// say, as when it has not registered this copy of the app.
    nonisolated func isEnabledInSafari() async -> Bool? {
        try? await SFSafariExtensionManager.stateOfSafariExtension(withIdentifier: identifier).isEnabled
    }

    /// Opens Safari's Extensions settings with the extension selected,
    /// launching Safari if it is not running. Returns false when Safari
    /// refuses, which leaves the user to find it there themselves.
    nonisolated func showInSafariSettings() async -> Bool {
        do {
            try await SFSafariApplication.showPreferencesForExtension(withIdentifier: identifier)
            return true
        } catch {
            return false
        }
    }

    /// Whether this copy is running from somewhere Safari cannot keep it: a
    /// mounted disk image, or the read-only copy Gatekeeper runs an app from
    /// when it was opened in place after downloading. Safari registers the
    /// extension at the app's path, so a copy there disappears with it.
    static var isRunningFromTemporaryLocation: Bool {
        let path = Bundle.main.bundlePath
        return path.hasPrefix("/Volumes/") || path.contains("/AppTranslocation/")
    }
}
