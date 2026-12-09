// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "CRTDisplayKitExamples",
    platforms: [.macOS(.v15)],
    dependencies: [.package(name: "CRTDisplayKit", path: "../..")],
    targets: [
        .executableTarget(
            name: "render-png",
            dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")]
        ),
        .executableTarget(
            name: "metal-viewer",
            dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")]
        )
    ],
    swiftLanguageModes: [.v5]
)
