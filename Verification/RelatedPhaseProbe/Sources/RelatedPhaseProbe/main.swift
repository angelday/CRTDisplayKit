// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import Foundation
import C64DisplayKit

@main struct Probe {
    static func main() async throws {
        var checks = 0
        func check(_ value: Bool) { precondition(value); checks += 1 }
        let red: [UInt8] = [124, 45, 52, 255], white: [UInt8] = [248, 248, 248, 255]
        let a = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 3, height: 1, rgba: red + red + white))
        let b = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: 3, height: 1, rgba: red + red + red))
        let pair = try C64RelatedPhasePreparation.prepare(phaseA: a, phaseB: b)
        check(pair.intent.sourceImage.rgba == red + red + red)
        check(pair.phaseOnlyColors == [C64RGBColor(r: 248, g: 248, b: 248)])
        var state = try pair.intent.makeMappingState()
        try state.assign(state.sourceColors[0], to: 1)
        let accepted = try pair.accept(using: state)
        check(accepted.intent.indexedImage.indices == [1, 1, 1])
        check(accepted.phaseA.indexedImage.indices == [1, 1, 15])
        check(accepted.phaseB.indexedImage.indices == [1, 1, 1])
        let png = try accepted.phaseA.indexedPNGData()
        check(try C64PNGMetadata.read(from: png).declaresCanonicalC64Palette)
        let rendered = try C64DisplayCPUReferenceRenderer().render(accepted.phaseA.indexedImage, output: .signalRGB)
        check(rendered.width == 3 && rendered.height == 1 && rendered.rgba.count == 12)
        let swapped = try C64RelatedPhasePreparation.prepare(phaseA: b, phaseB: a, evenColumnPhase: .phaseA).accept(using: state)
        check(swapped.intent == accepted.intent && swapped.phaseB == accepted.phaseA)
        let moved = try await Task.detached { try pair.accept(using: state) }.value
        check(moved == accepted)
        print("Related phase public consumer passed \(checks) checks.")
    }
}
