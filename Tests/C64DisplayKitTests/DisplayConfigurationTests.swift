// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import C64DisplayKit
import Foundation
import XCTest

final class DisplayConfigurationTests: XCTestCase {
    private var defaultObject: [String: Any] {
        ["version": 1, "brightness": 50, "contrast": 100, "saturation": 50,
         "scan_lines": true, "hanover_bars": false, "chroma_subsampling": true,
         "delay_line": true, "delay_type": "full-chroma", "chip_revision": "vicii-normal"]
    }

    private func decode(_ object: [String: Any]) throws -> C64DisplayConfiguration {
        try JSONDecoder().decode(C64DisplayConfiguration.self,
                                 from: JSONSerialization.data(withJSONObject: object))
    }

    func testDefaultJSONPreservesVersionOneCLIContract() throws {
        let data = Data(try C64DisplayConfiguration.defaultJSON().utf8)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? NSDictionary)
        XCTAssertEqual(object, defaultObject as NSDictionary)
        XCTAssertEqual(try JSONDecoder().decode(C64DisplayConfiguration.self, from: data).displaySettings(), .default)
    }

    func testCustomSettingsRoundTripWithoutLosingEffectsOrRevision() throws {
        let settings = C64DisplaySettings(brightness: 55, contrast: 95, saturation: 60,
                                          scanLines: false, hanoverBars: true,
                                          chromaSubsampling: false, delayLine: false,
                                          delayType: .uOnly1084, chipRevision: .vicIIFirst)
        let data = try JSONEncoder().encode(C64DisplayConfiguration(settings: settings))
        let result = try JSONDecoder().decode(C64DisplayConfiguration.self, from: data)
        XCTAssertEqual(try result.displaySettings(), settings)
    }

    func testUnknownFieldsAreRejectedRatherThanIgnored() throws {
        var object = defaultObject
        object["gamma"] = 2.2
        object["tint"] = 0
        XCTAssertThrowsError(try decode(object)) { error in
            guard case .unexpectedKeys(let keys) = error as? C64DisplayConfigurationError else {
                return XCTFail("Unexpected error: \(error)")
            }
            XCTAssertEqual(keys, ["gamma", "tint"])
        }
    }

    func testMissingFieldsDoNotFallBackToDefaults() throws {
        var object = defaultObject
        object.removeValue(forKey: "contrast")
        XCTAssertThrowsError(try decode(object)) { error in
            guard case DecodingError.keyNotFound(let key, _) = error else {
                return XCTFail("Unexpected error: \(error)")
            }
            XCTAssertEqual(key.stringValue, "contrast")
        }
    }

    func testUnsupportedSchemaVersionIsRejected() throws {
        var object = defaultObject
        object["version"] = 2
        let configuration = try decode(object)
        XCTAssertThrowsError(try configuration.displaySettings()) { error in
            guard case .unsupportedVersion(2) = error as? C64DisplayConfigurationError else {
                return XCTFail("Unexpected error: \(error)")
            }
        }
    }

    func testUnknownDelayAndChipValuesAreRejected() throws {
        for key in ["delay_type", "chip_revision"] {
            var object = defaultObject
            object[key] = "unknown"
            let configuration = try decode(object)
            XCTAssertThrowsError(try configuration.displaySettings()) { error in
                guard case .invalidValue(let actualKey, let value, _) = error as? C64DisplayConfigurationError else {
                    return XCTFail("Unexpected error: \(error)")
                }
                XCTAssertEqual(actualKey, key)
                XCTAssertEqual(value, "unknown")
            }
        }
    }

    func testCalibrationBoundsAreEnforcedForEveryControl() throws {
        for key in ["brightness", "contrast", "saturation"] {
            for value in [-1, 101] {
                var object = defaultObject
                object[key] = value
                let configuration = try decode(object)
                XCTAssertThrowsError(try configuration.displaySettings()) { error in
                    guard case .invalidNumber(let actualKey, _) = error as? C64DisplayConfigurationError else {
                        return XCTFail("Unexpected error: \(error)")
                    }
                    XCTAssertEqual(actualKey, key)
                }
            }
        }
    }

    func testNonFiniteSettingsCannotBecomeAValidConfiguration() {
        for value in [Double.nan, Double.infinity, -Double.infinity] {
            let configuration = C64DisplayConfiguration(settings: C64DisplaySettings(brightness: value))
            XCTAssertThrowsError(try configuration.displaySettings()) { error in
                guard case .invalidNumber(let key, _) = error as? C64DisplayConfigurationError else {
                    return XCTFail("Unexpected error: \(error)")
                }
                XCTAssertEqual(key, "brightness")
            }
        }
    }
}
