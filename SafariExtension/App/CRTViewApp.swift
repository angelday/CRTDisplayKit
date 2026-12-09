// The app that carries the CRT View Safari extension. macOS installs a Safari
// Web Extension only inside an app, so this app exists to be opened once: that
// registers the extension, and its one window shows whether the extension is
// on and opens Safari's settings at it. The extension does not need the app
// afterwards.

import AppKit
import SwiftUI

@main
struct CRTViewApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        Window("CRT View", id: "setup") {
            SetupView()
        }
        .windowResizability(.contentSize)
        .commands {
            CommandGroup(replacing: .newItem) {}
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}
