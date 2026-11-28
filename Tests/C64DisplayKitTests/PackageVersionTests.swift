import C64DisplayKit
import Foundation
import XCTest

final class PackageVersionTests: XCTestCase {
    private struct JavaScriptPackage: Decodable {
        let version: String
    }

    func testSwiftAndJavaScriptDeclareTheSameVersion() throws {
        let packageRoot = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
        let manifest = try Data(contentsOf: packageRoot.appendingPathComponent("JavaScript/package.json"))
        let javaScriptPackage = try JSONDecoder().decode(JavaScriptPackage.self, from: manifest)

        XCTAssertEqual(C64DisplayKitVersion.current, javaScriptPackage.version)
    }

    func testVersionIsSemantic() {
        XCTAssertNotNil(C64DisplayKitVersion.current.wholeMatch(of: #/\d+\.\d+\.\d+/#))
    }
}
