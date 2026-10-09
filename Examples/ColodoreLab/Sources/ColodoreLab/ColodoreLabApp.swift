// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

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
