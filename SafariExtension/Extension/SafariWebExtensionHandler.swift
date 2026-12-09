import AppKit
import Foundation
import SafariServices

/// The native side Safari requires of every web extension.
///
/// CRT View does its work in the web extension resources. The one native
/// question it asks is which installed app, if any, opens artwork handed over
/// with a `crtview-inspect://` link. Safari reports an error for a link no app
/// handles, so the Inspect link appears only when one does, and it names that
/// app. background.js asks with `{"type": "inspectorApp"}` and gets
/// `{"available": true, "name": "<app name>"}` or `{"available": false}`.
/// Any other request is completed with no answer.
///
/// An app takes part by registering the `crtview-inspect` URL scheme. It can
/// set `CRTViewInspectorName` in its Info.plist to a shorter name for the
/// link; otherwise the link uses its display name.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    static let inspectScheme = "crtview-inspect"
    static let inspectorNameKey = "CRTViewInspectorName"
    static let maximumNameLength = 40

    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        let message = item?.userInfo?[SFExtensionMessageKey] as? [String: Any]
        guard message?["type"] as? String == "inspectorApp" else {
            context.completeRequest(returningItems: nil, completionHandler: nil)
            return
        }

        let answer: [String: Any]
        if let name = Self.inspectorName() {
            answer = ["available": true, "name": name]
        } else {
            answer = ["available": false]
        }
        let response = NSExtensionItem()
        response.userInfo = [SFExtensionMessageKey: answer]
        context.completeRequest(returningItems: [response], completionHandler: nil)
    }

    /// The name of the app LaunchServices would open a `crtview-inspect://`
    /// link with, or nil when no app handles the scheme.
    static func inspectorName() -> String? {
        guard let probe = URL(string: "\(inspectScheme)://open"),
              let appURL = NSWorkspace.shared.urlForApplication(toOpen: probe)
        else { return nil }

        let info = Bundle(url: appURL)?.infoDictionary ?? [:]
        let candidates = [
            info[inspectorNameKey] as? String,
            info["CFBundleDisplayName"] as? String,
            info["CFBundleName"] as? String,
            appURL.deletingPathExtension().lastPathComponent
        ]
        for candidate in candidates {
            let name = candidate?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if !name.isEmpty {
                return String(name.prefix(maximumNameLength))
            }
        }
        return nil
    }
}
