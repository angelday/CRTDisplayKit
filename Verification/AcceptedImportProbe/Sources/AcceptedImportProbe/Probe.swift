// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import Foundation
import C64DisplayKit

private enum ProbeError: Error { case failed(String) }
private func require(_ condition: Bool, _ message: String) throws {
    if !condition { throw ProbeError.failed(message) }
}
@main
struct AcceptedImportProbe {
    static func main() async throws {
        let image = C64IndexedImage(width: 4, height: 1, indices: [2, 6, 1, 2])
        let data = try C64IndexedPNGEncoder.encode(image, transparentPixels: [false, true, false, false])
        let prepared = try C64ImageImportPreparation.prepare(data: data)
        var state = try prepared.makeMappingState()
        guard let red = state.sourceColor(assignedTo: 2) else { throw ProbeError.failed("red assignment missing") }
        try state.assign(red, to: 6)
        try require(Set(state.targetPaletteIndices).count == 16, "palette row lost its partition")
        let accepted = try prepared.accept(using: state)
        try require(accepted.indexedImage.indices == [6, 0, 1, 6], "reviewed indices changed")
        try require(accepted.usedCanonicalIndices == [1, 6], "masked placeholder counted as a used color")
        let preview = try accepted.canonicalPreview()
        try require(preview.rgba == [46, 44, 155, 255, 0, 0, 0, 0, 255, 255, 255, 255, 46, 44, 155, 255], "canonical preview differs")
        let png = try accepted.indexedPNGData()
        try require(C64PNGMetadata.read(from: png).canonicalPaletteLayout == .sixteenColorsAndTransparency, "export layout differs")
        let roundTrip = try C64ImageImportPreparation.prepare(data: png).accept()
        try require(roundTrip.indexedImage.indices == accepted.indexedImage.indices && roundTrip.transparentPixelMask == accepted.transparentPixelMask, "indexed round-trip differs")
        let before = state
        do { try state.assign(red, to: 16); throw ProbeError.failed("invalid assignment accepted") }
        catch C64ImageImportError.invalidTargetIndex(16) {}
        try require(state == before, "invalid edit changed state")
        let frame = try C64DisplayCPUReferenceRenderer().render(accepted.indexedImage, output: .signalRGB)
        try require(frame.width == 4 && frame.height == 1 && frame.rgba.count == 16, "accepted display input failed")
        let transferred = await Task.detached { accepted }.value
        try require(transferred == accepted, "accepted value changed across tasks")
        state.resetToInitialMappings()
        try require(prepared.accept(using: state).indexedImage.indices == [2, 0, 1, 2], "reset failed")
        print("Accepted import public consumer passed: mapping partition, reviewed indices, visible usage, preview, PNG layout/round-trip, atomic errors, display input, task transfer, and reset.")
    }
}
