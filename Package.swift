// swift-tools-version: 6.0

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
            resources: [.copy("Resources/C64DisplayShaders.metal"), .copy("Resources/C64VICEShaders.metal")]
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
