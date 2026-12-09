// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "BrowserImportParity", platforms: [.macOS(.v15)],
    products: [.executable(name: "native-import-parity", targets: ["ImportParity"])],
    dependencies: [.package(name: "CRTDisplayKit", path: "../../..")],
    targets: [.executableTarget(name: "ImportParity", dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")])],
    swiftLanguageModes: [.v5])
