import CRTDisplayKit
import Foundation
import XCTest

final class PackageVersionTests: XCTestCase {
    private struct JavaScriptPackage: Decodable {
        let version: String
    }

    private let packageRoot = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()
        .deletingLastPathComponent()
        .deletingLastPathComponent()

    func testSwiftAndJavaScriptDeclareTheSameVersion() throws {
        let manifest = try Data(contentsOf: packageRoot.appendingPathComponent("JavaScript/package.json"))
        let javaScriptPackage = try JSONDecoder().decode(JavaScriptPackage.self, from: manifest)

        XCTAssertEqual(CRTDisplayKitVersion.current, javaScriptPackage.version)
    }

    func testSwiftAndCppDeclareTheSameVersion() throws {
        let header = try String(
            contentsOf: packageRoot.appendingPathComponent("Cpp/Include/crtdisplaykit/Version.hpp"),
            encoding: .utf8
        )
        let declaration = try XCTUnwrap(header.firstMatch(of: #/current = "([^"]*)"/#))

        XCTAssertEqual(CRTDisplayKitVersion.current, String(declaration.1))
    }

    func testVersionIsSemantic() {
        XCTAssertNotNil(CRTDisplayKitVersion.current.wholeMatch(of: #/\d+\.\d+\.\d+/#))
    }
}
