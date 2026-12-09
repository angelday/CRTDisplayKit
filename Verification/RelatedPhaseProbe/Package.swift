// swift-tools-version: 6.0
import PackageDescription
let package = Package(name: "RelatedPhaseProbe", platforms: [.macOS(.v15)],
    products: [.executable(name: "related-phase-probe", targets: ["RelatedPhaseProbe"])],
    dependencies: [.package(name: "CRTDisplayKit", path: "../..")],
    targets: [.executableTarget(name: "RelatedPhaseProbe", dependencies: [.product(name: "CRTDisplayKit", package: "CRTDisplayKit")])],
    swiftLanguageModes: [.v5])
