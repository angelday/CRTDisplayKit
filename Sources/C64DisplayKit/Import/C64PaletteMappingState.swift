// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

/// Editable source-to-index assignments, independent of gestures and pixels.
/// Source order is stable. Unused row order preserves the native swap behavior;
/// the full target palette row is derived from assignments plus unused slots.
public struct C64PaletteMappingState: Equatable, Sendable {
    public let sourceColors: [C64RGBColor]
    private var targets: [UInt8]
    private var unused: [UInt8]
    private let initialTargets: [UInt8]
    private let initialUnused: [UInt8]

    public init(prepared: C64PreparedImageImport) throws {
        try self.init(sourceColors: prepared.sourceColors, mappings: prepared.mappingProposal.proposedMappings)
    }

    public init(sourceColors: [C64RGBColor], mappings: [C64SourceColorMapping]) throws {
        guard !sourceColors.isEmpty else { throw C64ImageImportError.noPixels }
        guard sourceColors.count <= C64ImageImportAnalyzer.maximumSourceColors else {
            throw C64ImageImportError.tooManyColors(count: sourceColors.count, maximum: C64ImageImportAnalyzer.maximumSourceColors)
        }
        var seen: Set<C64RGBColor> = []
        for color in sourceColors {
            guard seen.insert(color).inserted else { throw C64ImageImportError.duplicateSourceColor(color) }
        }
        let validated = try C64ImageImportAnalyzer.validatedMappingDictionary(sourceColors: sourceColors, mappings: mappings)
        let targets = sourceColors.map { validated[$0]! }
        let used = Set(targets)
        let unused = C64ImageImportAnalyzer.canonicalPalette.indices.map(UInt8.init).filter { !used.contains($0) }
        self.sourceColors = sourceColors; self.targets = targets; self.unused = unused
        self.initialTargets = targets; self.initialUnused = unused
    }

    public var mappings: [C64SourceColorMapping] {
        zip(sourceColors, targets).map { C64SourceColorMapping(sourceColor: $0.0, targetIndex: $0.1) }
    }
    public var usedTargetIndices: [UInt8] { targets.sorted() }
    /// Unused slots in the preserved presentation row order.
    public var unusedTargetIndices: [UInt8] { unused }
    public var targetPaletteIndices: [UInt8] { targets + unused }
    public var targetPalette: [C64RGBColor] { targetPaletteIndices.map { C64ImageImportAnalyzer.canonicalPalette[Int($0)] } }

    public func targetIndex(for sourceColor: C64RGBColor) -> UInt8? {
        sourceColors.firstIndex(of: sourceColor).map { targets[$0] }
    }
    public func sourceColor(assignedTo targetIndex: UInt8) -> C64RGBColor? {
        targets.firstIndex(of: targetIndex).map { sourceColors[$0] }
    }

    /// Occupied targets swap source assignments. Unused targets receive this
    /// source and keep its released target in the same unused presentation slot.
    public mutating func assign(_ sourceColor: C64RGBColor, to targetIndex: UInt8) throws {
        guard Int(targetIndex) < C64ImageImportAnalyzer.canonicalPalette.count else {
            throw C64ImageImportError.invalidTargetIndex(targetIndex)
        }
        let source = try sourceIndex(sourceColor)
        guard targets[source] != targetIndex else { return }
        if let occupied = targets.firstIndex(of: targetIndex) {
            targets.swapAt(source, occupied)
        } else {
            // Every canonical target is partitioned between targets and unused.
            let slot = unused.firstIndex(of: targetIndex)!
            let released = targets[source]
            targets[source] = targetIndex; unused[slot] = released
        }
    }

    public mutating func swap(_ first: C64RGBColor, with second: C64RGBColor) throws {
        let a = try sourceIndex(first), b = try sourceIndex(second)
        targets.swapAt(a, b)
    }

    /// Validates the complete replacement before changing any state. Existing
    /// still-unused slots retain order; newly released targets follow source order.
    public mutating func replaceMappings(_ mappings: [C64SourceColorMapping]) throws {
        let validated = try C64ImageImportAnalyzer.validatedMappingDictionary(sourceColors: sourceColors, mappings: mappings)
        let replacement = sourceColors.map { validated[$0]! }
        let used = Set(replacement)
        let keptUnused = unused.filter { !used.contains($0) }
        let released = targets.filter { !used.contains($0) }
        targets = replacement; unused = keptUnused + released
    }

    public mutating func resetToInitialMappings() {
        targets = initialTargets; unused = initialUnused
    }

    private func sourceIndex(_ color: C64RGBColor) throws -> Int {
        guard let index = sourceColors.firstIndex(of: color) else { throw C64ImageImportError.missingSourceColor(color) }
        return index
    }
}
