import Foundation

/// The versioned JSON configuration of the VICE renderer, separate from the shared display configuration. Values use
/// VICE's resource scales. Decode with JSONDecoder, then call `settings()` to validate the version, ranges, and values.
public struct C64VICEConfiguration: Codable, Equatable {
    public static let currentVersion = 1

    public let version: Int
    public let brightness: Int
    public let contrast: Int
    public let saturation: Int
    public let tint: Int
    public let gamma: Int
    public let blur: Int
    public let scanlineShade: Int
    public let oddLinePhase: Int
    public let oddLineOffset: Int
    /// `full` or `u-only`.
    public let delayLine: String
    /// `6569r1`, `6569`, or `8565`.
    public let viciiModel: String

    private enum CodingKeys: String, CodingKey, CaseIterable {
        case version, brightness, contrast, saturation, tint, gamma, blur
        case scanlineShade = "scanline_shade"
        case oddLinePhase = "odd_line_phase"
        case oddLineOffset = "odd_line_offset"
        case delayLine = "delay_line"
        case viciiModel = "vicii_model"
    }

    public init(settings: C64VICESettings) {
        version = Self.currentVersion
        brightness = settings.brightness
        contrast = settings.contrast
        saturation = settings.saturation
        tint = settings.tint
        gamma = settings.gamma
        blur = settings.blur
        scanlineShade = settings.scanlineShade
        oddLinePhase = settings.oddLinePhase
        oddLineOffset = settings.oddLineOffset
        delayLine = settings.uOnlyDelayLine ? "u-only" : "full"
        viciiModel = settings.model.configurationValue
    }

    public init(from decoder: Decoder) throws {
        let keys = try decoder.container(keyedBy: VICEConfigurationKey.self).allKeys.map(\.stringValue)
        let unexpected = keys.filter { CodingKeys(rawValue: $0) == nil }.sorted()
        guard unexpected.isEmpty else { throw C64VICEConfigurationError.unexpectedKeys(unexpected) }
        let container = try decoder.container(keyedBy: CodingKeys.self)
        version = try container.decode(Int.self, forKey: .version)
        brightness = try container.decode(Int.self, forKey: .brightness)
        contrast = try container.decode(Int.self, forKey: .contrast)
        saturation = try container.decode(Int.self, forKey: .saturation)
        tint = try container.decode(Int.self, forKey: .tint)
        gamma = try container.decode(Int.self, forKey: .gamma)
        blur = try container.decode(Int.self, forKey: .blur)
        scanlineShade = try container.decode(Int.self, forKey: .scanlineShade)
        oddLinePhase = try container.decode(Int.self, forKey: .oddLinePhase)
        oddLineOffset = try container.decode(Int.self, forKey: .oddLineOffset)
        delayLine = try container.decode(String.self, forKey: .delayLine)
        viciiModel = try container.decode(String.self, forKey: .viciiModel)
    }

    /// The validated settings.
    public func settings() throws -> C64VICESettings {
        guard version == Self.currentVersion else { throw C64VICEConfigurationError.unsupportedVersion(version) }
        var settings = C64VICESettings()
        let values: [(C64VICESettings.Setting, Int)] = [
            (.brightness, brightness), (.contrast, contrast), (.saturation, saturation), (.tint, tint), (.gamma, gamma),
            (.blur, blur), (.scanlineShade, scanlineShade), (.oddLinePhase, oddLinePhase), (.oddLineOffset, oddLineOffset),
        ]
        for (setting, value) in values {
            guard setting.range.contains(value) else {
                throw C64VICEConfigurationError.outOfRange(key: setting.configurationKey, value: value, range: setting.range)
            }
            settings[setting] = value
        }
        switch delayLine {
        case "full": settings.uOnlyDelayLine = false
        case "u-only": settings.uOnlyDelayLine = true
        default: throw C64VICEConfigurationError.invalidValue(key: "delay_line", value: delayLine, expected: "full or u-only")
        }
        guard let model = C64VICEModel(configurationValue: viciiModel) else {
            throw C64VICEConfigurationError.invalidValue(key: "vicii_model", value: viciiModel,
                                                         expected: "6569r1, 6569, or 8565")
        }
        settings.model = model
        return settings
    }

    /// The default configuration as pretty-printed JSON with sorted keys.
    public static func defaultJSON() throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        guard let json = String(data: try encoder.encode(Self(settings: .default)), encoding: .utf8) else {
            throw C64VICEConfigurationError.couldNotEncodeConfiguration
        }
        return json
    }
}

public enum C64VICEConfigurationError: Error, Equatable, CustomStringConvertible {
    case couldNotEncodeConfiguration
    case unexpectedKeys([String])
    case unsupportedVersion(Int)
    case outOfRange(key: String, value: Int, range: ClosedRange<Int>)
    case invalidValue(key: String, value: String, expected: String)

    public var description: String {
        switch self {
        case .couldNotEncodeConfiguration:
            "could not encode default VICE configuration"
        case .unexpectedKeys(let keys):
            "unknown key\(keys.count == 1 ? "" : "s") \(keys.joined(separator: ", "))"
        case .unsupportedVersion(let version):
            "unsupported version \(version); expected \(C64VICEConfiguration.currentVersion)"
        case .outOfRange(let key, let value, let range):
            "\(key) is \(value); expected an integer from \(range.lowerBound) through \(range.upperBound)"
        case .invalidValue(let key, let value, let expected):
            "\(key) is \(value); expected \(expected)"
        }
    }
}

extension C64VICESettings.Setting {
    /// The key in the JSON configuration.
    var configurationKey: String {
        switch self {
        case .brightness: "brightness"
        case .contrast: "contrast"
        case .saturation: "saturation"
        case .tint: "tint"
        case .gamma: "gamma"
        case .blur: "blur"
        case .scanlineShade: "scanline_shade"
        case .oddLinePhase: "odd_line_phase"
        case .oddLineOffset: "odd_line_offset"
        }
    }
}

private struct VICEConfigurationKey: CodingKey {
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
