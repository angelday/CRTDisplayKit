// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "C64DisplayKitExamples",
    platforms: [.macOS(.v15)],
    dependencies: [.package(path: "../..")],
    targets: [
        .executableTarget(
            name: "render-png",
            dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")]
        ),
        .executableTarget(
            name: "metal-viewer",
            dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")]
        )
    ],
    swiftLanguageModes: [.v5]
)
