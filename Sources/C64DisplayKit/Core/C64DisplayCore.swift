// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

public struct C64IndexedImage: Equatable {
    public let width: Int
    public let height: Int
    public let indices: [UInt8]

    public init(width: Int, height: Int, indices: [UInt8]) {
        self.width = width
        self.height = height
        self.indices = indices
    }

    public func validate() throws {
        guard width > 0, height > 0 else {
            throw C64DisplayRendererError.invalidDimensions(width: width, height: height)
        }

        let expectedCount = width * height
        guard indices.count == expectedCount else {
            throw C64DisplayRendererError.invalidIndexCount(expected: expectedCount,
                                                            actual: indices.count)
        }

        if let invalidIndex = indices.first(where: { $0 > 15 }) {
            throw C64DisplayRendererError.invalidColorIndex(invalidIndex)
        }
    }
}

public struct C64RenderedImage: Equatable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]

    public init(width: Int, height: Int, rgba: [UInt8]) {
        self.width = width
        self.height = height
        self.rgba = rgba
    }
}

public protocol C64DisplayRendering {
    func render(_ image: C64IndexedImage,
                settings: C64DisplaySettings,
                output: C64DisplayOutput) throws -> C64RenderedImage
}

public struct C64DisplayImageSize: Equatable {
    public let width: Int
    public let height: Int

    public init(width: Int, height: Int) {
        self.width = width
        self.height = height
    }
}

public struct C64DisplaySettings: Equatable {
    public var brightness: Double
    public var contrast: Double
    public var saturation: Double

    public var scanLines: Bool
    public var hanoverBars: Bool
    public var chromaSubsampling: Bool
    public var delayLine: Bool
    public var delayType: C64DelayType
    public var chipRevision: C64ChipRevision

    public static let `default` = C64DisplaySettings()

    public init(brightness: Double = 50,
                contrast: Double = 100,
                saturation: Double = 50,
                scanLines: Bool = true,
                hanoverBars: Bool = false,
                chromaSubsampling: Bool = true,
                delayLine: Bool = true,
                delayType: C64DelayType = .fullChroma,
                chipRevision: C64ChipRevision = .vicIINormal) {
        self.brightness = brightness
        self.contrast = contrast
        self.saturation = saturation
        self.scanLines = scanLines
        self.hanoverBars = hanoverBars
        self.chromaSubsampling = chromaSubsampling
        self.delayLine = delayLine
        self.delayType = delayType
        self.chipRevision = chipRevision
    }
}

public enum C64DelayType: Equatable {
    case uOnly1084
    case fullChroma
}

public enum C64ChipRevision: Equatable {
    case vicIINormal
    case vicIIFirst
}

public enum C64DisplayOutput: Equatable {
    case signalRGB
    case presentation2x
    case presentation3x
    case presentation(scale: Int)
    case squarePixels(scale: Int)

    public func renderedSize(forWidth width: Int, height: Int) throws -> C64DisplayImageSize {
        guard width > 0, height > 0 else {
            throw C64DisplayRendererError.invalidDimensions(width: width, height: height)
        }

        switch self {
        case .signalRGB:
            return C64DisplayImageSize(width: width, height: height)
        case .presentation2x:
            return try aspectCorrectPresentationSize(scale: 2, width: width, height: height)
        case .presentation3x:
            return try aspectCorrectPresentationSize(scale: 3, width: width, height: height)
        case .presentation(let scale):
            return try aspectCorrectPresentationSize(scale: scale, width: width, height: height)
        case .squarePixels(let scale):
            guard scale > 0 else { throw C64DisplayRendererError.invalidScale(scale) }
            return C64DisplayImageSize(width: width * scale,
                                       height: height * scale)
        }
    }

    public func renderedSize(for image: C64IndexedImage) throws -> C64DisplayImageSize {
        try image.validate()
        return try renderedSize(forWidth: image.width, height: image.height)
    }

    private func aspectCorrectPresentationSize(scale: Int,
                                               width: Int,
                                               height: Int) throws -> C64DisplayImageSize {
        guard scale > 0 else { throw C64DisplayRendererError.invalidScale(scale) }
        return C64DisplayImageSize(width: Int((Double(width) * Double(scale) * 15.0 / 16.0).rounded()),
                                   height: (height - 1) * scale + 1)
    }
}

public enum C64DisplayRendererError: Error, Equatable {
    case invalidDimensions(width: Int, height: Int)
    case invalidIndexCount(expected: Int, actual: Int)
    case invalidColorIndex(UInt8)
    case invalidScale(Int)
    case backendUnavailable
    case renderFailed
}
