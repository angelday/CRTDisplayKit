// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "AcceptedImportProbe", platforms: [.macOS(.v15)],
    products: [.executable(name: "accepted-import-probe", targets: ["AcceptedImportProbe"])],
    dependencies: [.package(path: "../..")],
    targets: [.executableTarget(name: "AcceptedImportProbe", dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")])],
    swiftLanguageModes: [.v5])
