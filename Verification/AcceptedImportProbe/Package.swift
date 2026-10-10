// swift-tools-version: 6.0
// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import PackageDescription
let package = Package(name: "AcceptedImportProbe", platforms: [.macOS(.v15)],
    products: [.executable(name: "accepted-import-probe", targets: ["AcceptedImportProbe"])],
    dependencies: [.package(path: "../..")],
    targets: [.executableTarget(name: "AcceptedImportProbe", dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")])],
    swiftLanguageModes: [.v5])
