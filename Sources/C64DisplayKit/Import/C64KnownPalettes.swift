// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

struct C64KnownPalette {
    let id: String
    let mappings: [C64RGBColor: UInt8]
    let aliases: [String]
    let ambiguousColors: Set<C64RGBColor>

    init(id: String, mappings: [C64RGBColor: UInt8], aliases: [String] = [], ambiguousColors: Set<C64RGBColor> = []) {
        self.id = id
        self.mappings = mappings
        self.aliases = aliases
        self.ambiguousColors = ambiguousColors
    }
}

struct C64KnownPaletteMatch {
    let mappings: [C64SourceColorMapping]
    let paletteIDs: [String]
}

enum C64KnownPalettes {
    // Require complete coverage of the visible palette and agreement across
    // all covering profiles. Caller-reserved targets remain authoritative.
    static func mappings(for colors: [C64RGBColor], targetIndices: [UInt8],
                         palettes: [C64KnownPalette] = C64KnownPaletteData.palettes) -> [C64SourceColorMapping]? {
        match(for: colors, targetIndices: targetIndices, palettes: palettes)?.mappings
    }

    static func match(for colors: [C64RGBColor], targetIndices: [UInt8],
                      palettes: [C64KnownPalette] = C64KnownPaletteData.palettes) -> C64KnownPaletteMatch? {
        guard !colors.isEmpty else { return nil }
        var ids: [String] = []
        var agreed: [UInt8]?
        for palette in palettes {
            guard colors.allSatisfy({ palette.mappings[$0] != nil || palette.ambiguousColors.contains($0) }) else { continue }
            guard colors.allSatisfy({ !palette.ambiguousColors.contains($0) }) else { return nil }
            let targets = colors.compactMap { palette.mappings[$0] }
            guard targets.count == colors.count else { continue }
            guard Set(targets).count == targets.count else { return nil }
            if let previous = agreed, previous != targets { return nil }
            agreed = targets
            ids.append(palette.id)
            ids.append(contentsOf: palette.aliases)
        }
        guard let targets = agreed, targets.allSatisfy(Set(targetIndices).contains) else { return nil }
        return C64KnownPaletteMatch(mappings: zip(colors, targets).map { C64SourceColorMapping(sourceColor: $0.0, targetIndex: $0.1) }, paletteIDs: ids.sorted())
    }

    static func associateDeclaredColors(_ colors: [C64RGBColor], palette: [C64RGBColor]) -> [C64RGBColor]? {
        let unique = Set(palette)
        var selected: [C64RGBColor] = []
        var used: Set<C64RGBColor> = []
        for color in colors {
            var nearest: C64RGBColor?
            var minimum = Int.max
            var tied = false
            for entry in unique {
                let dr = Int(color.r) - Int(entry.r), dg = Int(color.g) - Int(entry.g), db = Int(color.b) - Int(entry.b)
                let distance = dr * dr + dg * dg + db * db
                if distance < minimum { nearest = entry; minimum = distance; tied = false }
                else if distance == minimum { tied = true }
            }
            guard let entry = nearest, minimum <= 48, !tied, !used.contains(entry) else { return nil }
            selected.append(entry)
            used.insert(entry)
        }
        return selected
    }

    // The catalog lookup stays exact against PLTE. Only the association from
    // decoder RGB uses the established bound; it never changes source pixels.
    static func mappings(for colors: [C64RGBColor], metadata: C64PNGMetadata?) -> [C64SourceColorMapping]? {
        match(for: colors, metadata: metadata)?.mappings
    }

    static func match(for colors: [C64RGBColor], metadata: C64PNGMetadata?) -> C64KnownPaletteMatch? {
        guard let metadata, metadata.isIndexed, let palette = metadata.palette,
              let declared = associateDeclaredColors(colors, palette: palette),
              let known = match(for: declared, targetIndices: Array(UInt8(0)...UInt8(15))) else { return nil }
        return C64KnownPaletteMatch(mappings: zip(colors, known.mappings).map {
            C64SourceColorMapping(sourceColor: $0.0, targetIndex: $0.1.targetIndex)
        }, paletteIDs: known.paletteIDs)
    }

}
