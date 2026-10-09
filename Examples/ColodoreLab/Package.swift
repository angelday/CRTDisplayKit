// swift-tools-version: 6.0
// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import PackageDescription

let package = Package(
    name: "ColodoreLab",
    platforms: [.macOS(.v15)],
    products: [.executable(name: "colodore-lab", targets: ["ColodoreLab"])],
    dependencies: [.package(path: "../..")],
    targets: [
        .executableTarget(
            name: "ColodoreLab",
            dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")],
            resources: [.copy("Resources")]
        )
    ],
    swiftLanguageModes: [.v5]
)
