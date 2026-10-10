// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

/// Associates used decoded colors with declared indexed-PNG palette order.
/// This changes listing order only; it never changes or merges source colors.
public enum C64SourcePaletteOrdering {
    /// Truecolor/no-metadata input keeps encounter order. Indexed input puts
    /// associated colors in PLTE order and appends unmatched colors unchanged.
    /// The squared RGB distance limit of 48 preserves native decoder drift
    /// compatibility; equivalent nearest candidates retain encounter order.
    public static func orderedColors(_ sourceColors: [C64RGBColor], metadata: C64PNGMetadata?) -> [C64RGBColor] {
        guard let metadata, metadata.isIndexed, let paletteOrder = metadata.palette else { return sourceColors }
        var unplaced = sourceColors
        var ordered: [C64RGBColor] = []
        for entryColor in paletteOrder {
            guard let nearest = unplaced.indices.min(by: { lhs, rhs in
                squaredDistance(unplaced[lhs], entryColor) < squaredDistance(unplaced[rhs], entryColor)
            }), squaredDistance(unplaced[nearest], entryColor) <= 3 * 4 * 4 else { continue }
            ordered.append(unplaced.remove(at: nearest))
        }
        return ordered + unplaced
    }

    private static func squaredDistance(_ lhs: C64RGBColor, _ rhs: C64RGBColor) -> Int {
        let red = Int(lhs.r) - Int(rhs.r), green = Int(lhs.g) - Int(rhs.g), blue = Int(lhs.b) - Int(rhs.b)
        return red * red + green * green + blue * blue
    }
}
