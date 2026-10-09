// swift-tools-version: 6.0
// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import PackageDescription

let package = Package(
    name: "C64DisplayKit",
    platforms: [
        .macOS(.v15)
    ],
    products: [
        .library(name: "C64DisplayKit", targets: ["C64DisplayKit"]),
        .executable(name: "c64displaykit", targets: ["C64DisplayKitCLI"])
    ],
    targets: [
        .target(
            name: "C64DisplayKit",
            resources: [.copy("Resources/C64DisplayShaders.metal")]
        ),
        .executableTarget(
            name: "C64DisplayKitCLI",
            dependencies: ["C64DisplayKit"],
            path: "Sources/C64DisplayKitCLI"
        ),
        .testTarget(
            name: "C64DisplayKitTests",
            dependencies: ["C64DisplayKit"],
            resources: [.copy("Resources")]
        )
    ],
    swiftLanguageModes: [.v5]
)
