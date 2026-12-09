// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "CRTDisplayKit",
    platforms: [
        .macOS(.v15)
    ],
    products: [
        .library(name: "CRTDisplayKit", targets: ["CRTDisplayKit"]),
        .executable(name: "crtdisplaykit", targets: ["CRTDisplayKitCLI"])
    ],
    targets: [
        .target(
            name: "CRTDisplayKit",
            resources: [.copy("Resources/VICEShaders.metal"), .copy("Resources/CRTGeomDeluxe.metal")]
        ),
        .executableTarget(
            name: "CRTDisplayKitCLI",
            dependencies: ["CRTDisplayKit"],
            path: "Sources/CRTDisplayKitCLI"
        ),
        .testTarget(
            name: "CRTDisplayKitTests",
            dependencies: ["CRTDisplayKit"],
            resources: [.copy("Resources")]
        )
    ],
    swiftLanguageModes: [.v5]
)
