// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

/// How the initial source-color assignments were obtained after validation.
/// Recognition is a statement about registered identities, not artwork origin.
public struct C64SourcePaletteRecognition: Equatable, Sendable {
    public enum Kind: String, Equatable, Sendable {
        case canonical
        case known
        case inferred
    }
    public let kind: Kind
    /// All covering profiles that agree on the used identities, sorted by ID.
    /// Canonical decoded RGB has no asserted source-profile identity.
    public let paletteIDs: [String]
    public var isRecognized: Bool { kind != .inferred }

    static let canonical = C64SourcePaletteRecognition(kind: .canonical, paletteIDs: [])
    static let inferred = C64SourcePaletteRecognition(kind: .inferred, paletteIDs: [])
    static func known(_ ids: [String]) -> C64SourcePaletteRecognition {
        C64SourcePaletteRecognition(kind: .known, paletteIDs: ids.sorted())
    }
}
