import AppKit
import SwiftUI

@main
struct VICECRTPoCApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var model = ViewerModel()

    var body: some Scene {
        Window("VICE CRT PoC", id: "main") {
            ContentView(model: model)
        }
        .defaultSize(width: 1360, height: 820)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("Open PNG...") { model.isImporterPresented = true }
                    .keyboardShortcut("o", modifiers: .command)
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationWillFinishLaunching(_ notification: Notification) {
        // A binary started from Terminal may otherwise get no Dock icon or menu bar.
        NSApp.setActivationPolicy(.regular)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        ProgressLog.write("launched")
        NSApp.activate()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

/// Progress lines on standard error, visible in Terminal and in Xcode's console.
enum ProgressLog {
    static func write(_ message: String) {
        FileHandle.standardError.write(Data("VICECRTPoC: \(message)\n".utf8))
    }
}

enum LaunchArguments {
    /// The first path argument, resolved against the current directory. Arguments starting with `-` are
    /// ignored, as is the value following a Cocoa user-default argument such as `-NSDocumentRevisionsDebugMode YES`.
    static func imageURL(_ arguments: [String] = CommandLine.arguments) -> URL? {
        var skipNext = false
        for argument in arguments.dropFirst() {
            if skipNext {
                skipNext = false
                continue
            }
            if argument.hasPrefix("-") {
                skipNext = argument.hasPrefix("-NS") || argument.hasPrefix("-Apple")
                continue
            }
            let current = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
            return URL(fileURLWithPath: argument, relativeTo: current).standardizedFileURL
        }
        return nil
    }
}
