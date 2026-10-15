// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "NativePackageProbe",
    platforms: [.macOS(.v15)],
    products: [.executable(name: "native-package-probe", targets: ["NativePackageProbe"])],
    dependencies: [.package(path: "../..")],
    targets: [
        .executableTarget(
            name: "NativePackageProbe",
            dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")]
        )
    ],
    swiftLanguageModes: [.v5]
)
