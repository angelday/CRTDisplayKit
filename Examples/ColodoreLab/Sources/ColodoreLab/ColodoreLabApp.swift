import SwiftUI

@main
struct ColodoreLabApp: App {
    var body: some Scene {
        Window("Colodore Lab", id: "colodore-lab") {
            ColodoreLabView()
        }
        .defaultSize(width: 1040, height: 700)
    }
}
