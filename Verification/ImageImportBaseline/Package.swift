// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "ImageImportBaseline", platforms: [.macOS(.v15)],
    products: [.executable(name: "image-import-baseline", targets: ["BaselineCapture"])],
    dependencies: [.package(path: "../..")],
    targets: [.executableTarget(name: "BaselineCapture", dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")])],
    swiftLanguageModes: [.v5])
