// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

struct C64KnownPalette {
    let id: String
    let mappings: [C64RGBColor: UInt8]
}

enum C64KnownPalettes {
    // Require complete coverage of the visible palette and agreement across
    // all covering profiles. Caller-reserved targets remain authoritative.
    static func mappings(for colors: [C64RGBColor], targetIndices: [UInt8],
                         palettes: [C64KnownPalette] = C64KnownPaletteData.palettes) -> [C64SourceColorMapping]? {
        guard !colors.isEmpty else { return nil }
        var agreed: [UInt8]?
        for palette in palettes {
            let targets = colors.compactMap { palette.mappings[$0] }
            guard targets.count == colors.count else { continue }
            guard Set(targets).count == targets.count else { return nil }
            if let previous = agreed, previous != targets { return nil }
            agreed = targets
        }
        guard let targets = agreed, targets.allSatisfy(Set(targetIndices).contains) else { return nil }
        return zip(colors, targets).map { C64SourceColorMapping(sourceColor: $0.0, targetIndex: $0.1) }
    }
}
