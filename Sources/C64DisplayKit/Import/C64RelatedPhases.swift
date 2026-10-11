// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation

public enum C64PhaseRole: Equatable, Sendable { case phaseA, phaseB }

public enum C64RelatedPhaseError: Error, Equatable {
    case mismatchedDimensions
    case incompatiblePixelFormat
    case mismatchedPalettes
    case tooManySourceColors(count: Int, maximum: Int)
}

/// Data operations for two column-offset rasters. No file naming or playback clock.
public enum C64RelatedPhasePreparation {
    /// Same adjacent-pair/0.02 decision as the established native alignment measurement.
    /// Returns nil for inconclusive or different-size inputs; consumers retain their order.
    public static func evenColumnPhaseIndex(_ first: C64DecodedRGBAImage, _ second: C64DecodedRGBAImage) -> Int? {
        guard first.width == second.width, first.height == second.height,
              first.colorSpace == second.colorSpace, first.alphaMode == second.alphaMode,
              let firstBias = evenColumnPairingBias(first), let secondBias = evenColumnPairingBias(second) else { return nil }
        let difference = firstBias - secondBias
        guard abs(difference) >= 0.02 else { return nil }
        return difference > 0 ? 0 : 1
    }

    /// Equality includes all four bytes, including alpha and RGB under clear pixels.
    public static func evenColumnPairingBias(_ image: C64DecodedRGBAImage) -> Double? {
        guard image.width >= 3 else { return nil }
        var evenMatches = 0, evenPairs = 0, oddMatches = 0, oddPairs = 0
        for y in 0..<image.height {
            for x in 0..<(image.width - 1) {
                let left = (y * image.width + x) * 4, right = left + 4
                let matches = (0..<4).allSatisfy { image.rgba[left + $0] == image.rgba[right + $0] }
                if x.isMultiple(of: 2) {
                    evenPairs += 1
                    if matches { evenMatches += 1 }
                } else {
                    oddPairs += 1
                    if matches { oddMatches += 1 }
                }
            }
        }
        return Double(evenMatches) / Double(evenPairs) - Double(oddMatches) / Double(oddPairs)
    }

    /// Copies complete RGBA pixels, preserving color/alpha interpretation and odd-width tails.
    /// Low-level reconstruction accepts partial alpha; import preparation still rejects it.
    public static func reconstructIntent(evenColumns: C64DecodedRGBAImage, oddColumns: C64DecodedRGBAImage,
                                         limits: C64ImagePreparationLimits = .default) throws -> C64DecodedRGBAImage {
        guard evenColumns.width == oddColumns.width, evenColumns.height == oddColumns.height else {
            throw C64RelatedPhaseError.mismatchedDimensions
        }
        guard evenColumns.colorSpace == oddColumns.colorSpace, evenColumns.alphaMode == oddColumns.alphaMode else {
            throw C64RelatedPhaseError.incompatiblePixelFormat
        }
        _ = try limits.validate(width: evenColumns.width, height: evenColumns.height)
        var pixels = evenColumns.rgba
        for y in 0..<evenColumns.height {
            for x in stride(from: 1, to: evenColumns.width, by: 2) {
                let offset = (y * evenColumns.width + x) * 4
                for channel in 0..<4 { pixels[offset + channel] = oddColumns.rgba[offset + channel] }
            }
        }
        return try C64DecodedRGBAImage(width: evenColumns.width, height: evenColumns.height, rgba: pixels,
            colorSpace: evenColumns.colorSpace, alphaMode: evenColumns.alphaMode)
    }

    /// The caller supplies phase roles/order. Conventionally phase B owns even columns.
    public static func prepare(phaseA: C64PreparedImageImport, phaseB: C64PreparedImageImport,
                               evenColumnPhase: C64PhaseRole = .phaseB,
                               limits: C64ImagePreparationLimits = .default) throws -> C64PreparedRelatedPhases {
        let even = evenColumnPhase == .phaseA ? phaseA : phaseB
        let odd = evenColumnPhase == .phaseA ? phaseB : phaseA
        let raster = try reconstructIntent(evenColumns: even.sourceImage, oddColumns: odd.sourceImage, limits: limits)
        let allColors = Set(phaseA.sourceColors + phaseB.sourceColors)
        guard allColors.count <= C64ImageImportAnalyzer.maximumSourceColors else {
            throw C64RelatedPhaseError.tooManySourceColors(count: allColors.count, maximum: C64ImageImportAnalyzer.maximumSourceColors)
        }
        let intent = try C64ImageImportPreparation.prepare(raster, limits: limits)
        let phaseOnly = allColors.subtracting(intent.sourceColors).sorted {
            if $0.r != $1.r { return $0.r < $1.r }
            if $0.g != $1.g { return $0.g < $1.g }
            return $0.b < $1.b
        }
        return C64PreparedRelatedPhases(phaseA: phaseA, phaseB: phaseB, intent: intent,
            evenColumnPhase: evenColumnPhase, phaseOnlyColors: phaseOnly, matchingPaletteMappings: nil)
    }

    /// Requires identical sets of visible decoded RGB colors. Counts, source order,
    /// and fully transparent pixels do not affect compatibility. The full shared
    /// palette supplies one proposal, including colors absent from reconstructed intent.
    public static func prepareMatchingPalettes(phaseA: C64PreparedImageImport, phaseB: C64PreparedImageImport,
                                               evenColumnPhase: C64PhaseRole = .phaseB,
                                               limits: C64ImagePreparationLimits = .default) throws -> C64PreparedRelatedPhases {
        guard phaseA.sourceImage.width == phaseB.sourceImage.width,
              phaseA.sourceImage.height == phaseB.sourceImage.height else {
            throw C64RelatedPhaseError.mismatchedDimensions
        }
        guard phaseA.sourceImage.colorSpace == phaseB.sourceImage.colorSpace,
              phaseA.sourceImage.alphaMode == phaseB.sourceImage.alphaMode else {
            throw C64RelatedPhaseError.incompatiblePixelFormat
        }
        guard Set(phaseA.sourceColors) == Set(phaseB.sourceColors) else {
            throw C64RelatedPhaseError.mismatchedPalettes
        }
        let pair = try prepare(phaseA: phaseA, phaseB: phaseB, evenColumnPhase: evenColumnPhase, limits: limits)
        let colors = phaseA.sourceColors.sorted {
            if $0.r != $1.r { return $0.r < $1.r }
            if $0.g != $1.g { return $0.g < $1.g }
            return $0.b < $1.b
        }
        let rgba = colors.flatMap { [$0.r, $0.g, $0.b, UInt8(255)] }
        let swatch = try C64DecodedRGBAImage(width: colors.count, height: 1, rgba: rgba,
            colorSpace: phaseA.sourceImage.colorSpace, alphaMode: phaseA.sourceImage.alphaMode)
        // Indexed decoder association may carry recognition that raw RGB lacks.
        let metadata = phaseA.sourcePaletteRecognition.kind == .known ? phaseA.pngMetadata
            : (phaseB.sourcePaletteRecognition.kind == .known ? phaseB.pngMetadata : nil)
        let shared = try C64ImageImportPreparation.prepare(swatch, metadata: metadata)
        let lookup = Dictionary(uniqueKeysWithValues: shared.mappingProposal.proposedMappings.map { ($0.sourceColor, $0.targetIndex) })
        let mappings = pair.intent.sourceColors.map { C64SourceColorMapping(sourceColor: $0, targetIndex: lookup[$0]!) }
        let intent = try pair.intent.usingSharedProposal(mappings, recognition: shared.sourcePaletteRecognition)
        return C64PreparedRelatedPhases(phaseA: phaseA, phaseB: phaseB, intent: intent,
            evenColumnPhase: evenColumnPhase, phaseOnlyColors: pair.phaseOnlyColors,
            matchingPaletteMappings: shared.mappingProposal.proposedMappings)
    }

}

public struct C64PreparedRelatedPhases: Equatable, Sendable {
    public let phaseA: C64PreparedImageImport
    public let phaseB: C64PreparedImageImport
    public let intent: C64PreparedImageImport
    public let evenColumnPhase: C64PhaseRole
    /// Stable RGB order, independent of phase proposals and input phase order.
    public let phaseOnlyColors: [C64RGBColor]
    let matchingPaletteMappings: [C64SourceColorMapping]?

    public func accept() throws -> C64AcceptedRelatedPhases { try accept(using: intent.makeMappingState()) }

    /// Intent choices are fixed. Phase-only colors are jointly matched into unused targets,
    /// never rematched separately and never allowed to collapse onto an intent target.
    public func accept(using state: C64PaletteMappingState) throws -> C64AcceptedRelatedPhases {
        let acceptedIntent = try intent.accept(using: state)
        let preferred = matchingPaletteMappings?.filter { phaseOnlyColors.contains($0.sourceColor) }
        let extraMappings: [C64SourceColorMapping]
        if let preferred, preferred.allSatisfy({ acceptedIntent.unusedCanonicalIndices.contains($0.targetIndex) }) {
            extraMappings = preferred
        } else {
            extraMappings = C64ImageImportAnalyzer.proposedMappings(for: phaseOnlyColors, targetIndices: acceptedIntent.unusedCanonicalIndices)
        }
        let shared = acceptedIntent.acceptedMappings + extraMappings
        let byColor = Dictionary(uniqueKeysWithValues: shared.map { ($0.sourceColor, $0.targetIndex) })
        func acceptPhase(_ phase: C64PreparedImageImport) throws -> C64AcceptedImageImport {
            let mappings = phase.sourceColors.map { C64SourceColorMapping(sourceColor: $0, targetIndex: byColor[$0]!) }
            return try phase.accept(mappings: mappings)
        }
        return C64AcceptedRelatedPhases(intent: acceptedIntent, phaseA: try acceptPhase(phaseA),
            phaseB: try acceptPhase(phaseB), evenColumnPhase: evenColumnPhase, sharedMappings: shared, phaseOnlyMappings: extraMappings)
    }
}

/// Snapshots for intent and both phases share one complete source-to-index mapping.
/// Consumers supply playback, composition, and presentation scheduling.
public struct C64AcceptedRelatedPhases: Equatable, Sendable {
    public let intent: C64AcceptedImageImport
    public let phaseA: C64AcceptedImageImport
    public let phaseB: C64AcceptedImageImport
    public let evenColumnPhase: C64PhaseRole
    public let sharedMappings: [C64SourceColorMapping]
    public let phaseOnlyMappings: [C64SourceColorMapping]
}
