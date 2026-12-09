// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "PreparedImportProbe", platforms: [.macOS(.v15)],
    products: [.executable(name: "prepared-import-probe", targets: ["PreparedImportProbe"])],
    dependencies: [.package(name: "CRTDisplayKit", path: "../..")],
    targets: [.executableTarget(name: "PreparedImportProbe", dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")])],
    swiftLanguageModes: [.v5])
