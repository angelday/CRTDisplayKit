// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

/// The versioned JSON display configuration. Decode with JSONDecoder, then
/// call displaySettings() to validate version, control ranges, and enum values.
public struct C64DisplayConfiguration: Codable {
    public static let currentVersion = 1

    public let version: Int
    public let brightness: Double
    public let contrast: Double
    public let saturation: Double
    public let scanLines: Bool
    public let hanoverBars: Bool
    public let chromaSubsampling: Bool
    public let delayLine: Bool
    public let delayType: String
    public let chipRevision: String

    private enum CodingKeys: String, CodingKey, CaseIterable {
        case version
        case brightness
        case contrast
        case saturation
        case scanLines = "scan_lines"
        case hanoverBars = "hanover_bars"
        case chromaSubsampling = "chroma_subsampling"
        case delayLine = "delay_line"
        case delayType = "delay_type"
        case chipRevision = "chip_revision"
    }

    public init(settings: C64DisplaySettings) {
        version = Self.currentVersion
        brightness = settings.brightness
        contrast = settings.contrast
        saturation = settings.saturation
        scanLines = settings.scanLines
        hanoverBars = settings.hanoverBars
        chromaSubsampling = settings.chromaSubsampling
        delayLine = settings.delayLine
        delayType = settings.delayType.configurationValue
        chipRevision = settings.chipRevision.configurationValue
    }

    public init(from decoder: Decoder) throws {
        let allKeys = try decoder.container(keyedBy: AnyCodingKey.self).allKeys
        let unexpectedKeys = allKeys.map(\.stringValue)
            .filter { CodingKeys(rawValue: $0) == nil }
            .sorted()
        guard unexpectedKeys.isEmpty else {
            throw C64DisplayConfigurationError.unexpectedKeys(unexpectedKeys)
        }

        let container = try decoder.container(keyedBy: CodingKeys.self)
        version = try container.decode(Int.self, forKey: .version)
        brightness = try container.decode(Double.self, forKey: .brightness)
        contrast = try container.decode(Double.self, forKey: .contrast)
        saturation = try container.decode(Double.self, forKey: .saturation)
        scanLines = try container.decode(Bool.self, forKey: .scanLines)
        hanoverBars = try container.decode(Bool.self, forKey: .hanoverBars)
        chromaSubsampling = try container.decode(Bool.self, forKey: .chromaSubsampling)
        delayLine = try container.decode(Bool.self, forKey: .delayLine)
        delayType = try container.decode(String.self, forKey: .delayType)
        chipRevision = try container.decode(String.self, forKey: .chipRevision)
    }

    public func displaySettings() throws -> C64DisplaySettings {
        guard version == Self.currentVersion else {
            throw C64DisplayConfigurationError.unsupportedVersion(version)
        }

        for (key, value) in [("brightness", brightness),
                             ("contrast", contrast),
                             ("saturation", saturation)] {
            guard value.isFinite, (0...100).contains(value) else {
                throw C64DisplayConfigurationError.invalidNumber(key: key, value: value)
            }
        }

        guard let resolvedDelayType = C64DelayType(configurationValue: delayType) else {
            throw C64DisplayConfigurationError.invalidValue(key: "delay_type",
                                                         value: delayType,
                                                         expected: "full-chroma or u-only-1084")
        }
        guard let resolvedChipRevision = C64ChipRevision(configurationValue: chipRevision) else {
            throw C64DisplayConfigurationError.invalidValue(key: "chip_revision",
                                                         value: chipRevision,
                                                         expected: "vicii-normal or vicii-first")
        }

        return C64DisplaySettings(brightness: brightness,
                                  contrast: contrast,
                                  saturation: saturation,
                                  scanLines: scanLines,
                                  hanoverBars: hanoverBars,
                                  chromaSubsampling: chromaSubsampling,
                                  delayLine: delayLine,
                                  delayType: resolvedDelayType,
                                  chipRevision: resolvedChipRevision)
    }

    public static func defaultJSON() throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let data = try encoder.encode(Self(settings: .default))
        guard let json = String(data: data, encoding: .utf8) else {
            throw C64DisplayConfigurationError.couldNotEncodeConfiguration
        }
        return json
    }
}

private struct AnyCodingKey: CodingKey {
    let stringValue: String
    let intValue: Int?

    init?(stringValue: String) {
        self.stringValue = stringValue
        intValue = nil
    }

    init?(intValue: Int) {
        stringValue = String(intValue)
        self.intValue = intValue
    }
}

public enum C64DisplayConfigurationError: Error, CustomStringConvertible {
    case couldNotEncodeConfiguration
    case unexpectedKeys([String])
    case unsupportedVersion(Int)
    case invalidNumber(key: String, value: Double)
    case invalidValue(key: String, value: String, expected: String)

    public var description: String {
        switch self {
        case .couldNotEncodeConfiguration:
            return "could not encode default configuration"
        case .unexpectedKeys(let keys):
            return "unknown key\(keys.count == 1 ? "" : "s") \(keys.joined(separator: ", "))"
        case .unsupportedVersion(let version):
            return "unsupported version \(version); expected \(C64DisplayConfiguration.currentVersion)"
        case .invalidNumber(let key, let value):
            return "\(key) is \(value); expected a finite number from 0 through 100"
        case .invalidValue(let key, let value, let expected):
            return "\(key) is \(value); expected \(expected)"
        }
    }
}

public extension C64DelayType {
    init?(configurationValue: String) {
        switch configurationValue {
        case "full-chroma":
            self = .fullChroma
        case "u-only-1084":
            self = .uOnly1084
        default:
            return nil
        }
    }

    var configurationValue: String {
        switch self {
        case .fullChroma:
            return "full-chroma"
        case .uOnly1084:
            return "u-only-1084"
        }
    }
}

public extension C64ChipRevision {
    init?(configurationValue: String) {
        switch configurationValue {
        case "vicii-normal":
            self = .vicIINormal
        case "vicii-first":
            self = .vicIIFirst
        default:
            return nil
        }
    }

    var configurationValue: String {
        switch self {
        case .vicIINormal:
            return "vicii-normal"
        case .vicIIFirst:
            return "vicii-first"
        }
    }
}

