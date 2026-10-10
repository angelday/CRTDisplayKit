// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import Foundation
import C64DisplayKit

private enum ProbeError: Error { case failed(String) }
private func require(_ condition: Bool, _ message: String) throws {
    if !condition { throw ProbeError.failed(message) }
}

@main
struct PreparedImportProbe {
    static func main() async throws {
        let source = C64IndexedImage(width: 4, height: 1, indices: [2, 6, 1, 0])
        let mask = [false, true, false, false]
        let png = try C64IndexedPNGEncoder.encode(source, transparentPixels: mask)
        let prepared = try await Task.detached {
            try C64ImageImportPreparation.prepare(data: png)
        }.value
        try require(prepared.sourceImage.width == 4 && prepared.sourceImage.height == 1, "source geometry changed")
        try require(prepared.pngMetadata?.canonicalPaletteLayout == .sixteenColorsAndTransparency, "PNG facts lost")
        try require(prepared.transparentPixelMask == mask, "transparency lost")
        let indices = try prepared.mappingProposal.acceptedImage().indices
        try require(indices == [2, 0, 1, 0], "accepted canonical indices changed")
        let exported = try C64IndexedPNGEncoder.encode(prepared.mappingProposal.acceptedImage(), transparentPixels: prepared.transparentPixelMask)
        try require(C64PNGMetadata.read(from: exported).indexedPaletteAlpha?[16] == 0, "indexed export lost alpha")
        let raw = try C64DecodedRGBAImage(width: 2, height: 2,
            rgba: [124, 45, 52, 255, 115, 205, 199, 255, 248, 248, 248, 255, 5, 5, 5, 255])
        let proposal = try C64ImageImportPreparation.prepare(raw)
        try require(proposal.status == .needsMapping && proposal.canonicalImage == nil, "noncanonical classification failed")
        try require(proposal.mappingProposal.acceptedImage().indices == [2, 3, 1, 0], "perceptual mapping changed")
        let returned = await Task.detached { proposal.sourceImage }.value
        try require(returned == raw, "owned source pixels changed across tasks")
        print("Prepared import public consumer passed: decode, geometry, metadata, alpha, indices, indexed export, perceptual proposal, and task transfer.")
    }
}
