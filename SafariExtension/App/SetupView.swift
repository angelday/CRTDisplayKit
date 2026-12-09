// The app's only window: what the extension does, whether Safari has it on,
// and the button that opens Safari's settings at it. The state is read again
// whenever the app comes back to the front, which is when the user returns
// from turning it on or off in Safari.

import AppKit
import SwiftUI

struct SetupView: View {
    private let safariExtension = EmbeddedSafariExtension.current
    private let isRunningFromTemporaryLocation = EmbeddedSafariExtension.isRunningFromTemporaryLocation

    @State private var isEnabled: Bool?
    @State private var safariSettingsFailed = false

    var body: some View {
        VStack(spacing: 18) {
            Image(nsImage: NSApp.applicationIconImage)
                .resizable()
                .frame(width: 96, height: 96)
                .accessibilityHidden(true)

            VStack(spacing: 6) {
                Text("CRT View")
                    .font(.title.bold())
                Text("Shows C64 artwork on C64GFX, CSDb, MobyGames, and Lemon64 in Safari on an emulated PAL CRT.")
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            }

            if isRunningFromTemporaryLocation {
                Label("Move CRT View to your Applications folder and open it from there. Safari can't keep an extension that runs from a disk image or from your Downloads folder.",
                      systemImage: "exclamationmark.triangle.fill")
                    .symbolRenderingMode(.multicolor)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let isEnabled {
                Label(isEnabled ? "On in Safari" : "Off in Safari",
                      systemImage: isEnabled ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isEnabled ? .green : .secondary)
            }

            if let safariExtension {
                Button("Open Safari Settings…") {
                    Task { safariSettingsFailed = !(await safariExtension.showInSafariSettings()) }
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .keyboardShortcut(.defaultAction)
            }

            Text(instructions)
                .font(.callout)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            Divider()

            Text("When an installed app can open the artwork, an **Inspect in** link under the picture hands it over.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(28)
        .frame(width: 440)
        .task { await refresh() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            Task { await refresh() }
        }
    }

    private var instructions: String {
        if safariSettingsFailed {
            return "Safari didn't open its settings. You'll find CRT View in Safari → Settings → Extensions."
        }
        if isEnabled == true {
            return "Allow it on c64gfx.com, csdb.dk, mobygames.com, and lemon64.com from its toolbar button in Safari. You can quit this app: the extension works without it."
        }
        return "Turn on CRT View in Safari's Extensions settings, then allow it on c64gfx.com, csdb.dk, mobygames.com, and lemon64.com from its toolbar button. You can quit this app afterwards: the extension works without it."
    }

    private func refresh() async {
        isEnabled = await safariExtension?.isEnabledInSafari()
    }
}
