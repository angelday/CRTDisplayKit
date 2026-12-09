// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "ImageImportBaseline", platforms: [.macOS(.v15)],
    products: [.executable(name: "image-import-baseline", targets: ["BaselineCapture"])],
    dependencies: [.package(name: "CRTDisplayKit", path: "../..")],
    targets: [.executableTarget(name: "BaselineCapture", dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")])],
    swiftLanguageModes: [.v5])
