// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Frozen supplied phase/PNG helpers for Story 6 comparisons; test-only.

import Foundation
import CoreImage
import AppKit
import ImageIO
import UniformTypeIdentifiers

// MARK: - Laced Phase Reconstruction

/// Rebuilds the artistic intent a laced pair stands for, by interleaving the
/// two phase images column by column.
///
/// A laced artwork is drawn at half the horizontal resolution twice, with the
/// two halves offset from each other by one pixel, and the display alternates
/// them faster than the eye separates them. Each phase therefore carries the
/// colors for alternating pixel columns - one holds pairs starting on even
/// columns, the other pairs starting on odd ones - and taking one column from
/// each in turn recovers the full-resolution picture the viewer perceives.
/// The bundled laced samples confirm the shape: interleaving their phases
/// reproduces their authored intent images exactly.
///
/// Which phase owns the even columns depends on how the pair was produced and
/// cannot be recovered from the images, so the caller supplies it.
func legacyLacedIntentImage(evenColumns: CIImage, oddColumns: CIImage) -> CGImage? {
    let extent = evenColumns.extent.integral
    guard extent == oddColumns.extent.integral,
          extent.width > 0,
          extent.height > 0 else {
        return nil
    }

    let width = Int(extent.width)
    let height = Int(extent.height)
    let context = CIContext()

    var interleaved = [UInt8](repeating: 0, count: width * height * 4)
    var oddPixels = [UInt8](repeating: 0, count: width * height * 4)
    context.render(evenColumns,
                   toBitmap: &interleaved,
                   rowBytes: width * 4,
                   bounds: extent,
                   format: .RGBA8,
                   colorSpace: CGColorSpaceCreateDeviceRGB())
    context.render(oddColumns,
                   toBitmap: &oddPixels,
                   rowBytes: width * 4,
                   bounds: extent,
                   format: .RGBA8,
                   colorSpace: CGColorSpaceCreateDeviceRGB())

    // The even-column phase is already in place, so only the odd columns are
    // overwritten. Both buffers are premultiplied and stay that way, since
    // whole pixels are copied rather than color channels alone.
    for y in 0..<height {
        let rowOffset = y * width * 4
        for x in stride(from: 1, to: width, by: 2) {
            let offset = rowOffset + x * 4
            interleaved[offset] = oddPixels[offset]
            interleaved[offset + 1] = oddPixels[offset + 1]
            interleaved[offset + 2] = oddPixels[offset + 2]
            interleaved[offset + 3] = oddPixels[offset + 3]
        }
    }

    guard let provider = CGDataProvider(data: Data(interleaved) as CFData),
          let cgImage = CGImage(width: width,
                                height: height,
                                bitsPerComponent: 8,
                                bitsPerPixel: 32,
                                bytesPerRow: width * 4,
                                space: CGColorSpaceCreateDeviceRGB(),
                                bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                provider: provider,
                                decode: nil,
                                shouldInterpolate: false,
                                intent: .defaultIntent) else {
        return nil
    }

    return cgImage
}

/// Which of two phase images supplies the even pixel columns of the artwork they
/// combine into, read off the images themselves.
///
/// A laced phase is drawn at half the horizontal resolution, so its pixels come
/// in equal pairs, and the two phases are offset from each other by one pixel:
/// one pairs up from even columns, the other from odd ones. Where each phase's
/// pairs actually fall is what decides which supplies which, and it is visible in
/// the pixels - so it does not have to be assumed from the order the files
/// arrived in, which only says what the artist named them.
///
/// Returns `nil` when the two do not disagree clearly enough to call, which is
/// what artwork drawn at full horizontal resolution looks like.
func legacyEvenColumnPhaseIndex(_ first: CIImage, _ second: CIImage) -> Int? {
    guard let firstBias = legacyEvenColumnPairingBias(first),
          let secondBias = legacyEvenColumnPairingBias(second) else {
        return nil
    }

    let difference = firstBias - secondBias
    guard abs(difference) >= 0.02 else { return nil }
    return difference > 0 ? 0 : 1
}

/// How much more an image's horizontally adjacent pixels match up in pairs
/// starting on even columns than in pairs starting on odd ones, from `-1` for
/// entirely odd-aligned to `1` for entirely even-aligned.
private func legacyEvenColumnPairingBias(_ image: CIImage) -> Double? {
    let extent = image.extent.integral
    guard extent.width >= 2, extent.height >= 1 else { return nil }

    let width = Int(extent.width)
    let height = Int(extent.height)
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    CIContext().render(image,
                       toBitmap: &pixels,
                       rowBytes: width * 4,
                       bounds: extent,
                       format: .RGBA8,
                       colorSpace: CGColorSpaceCreateDeviceRGB())

    var evenMatches = 0, evenPairs = 0
    var oddMatches = 0, oddPairs = 0
    for y in 0..<height {
        let rowOffset = y * width * 4
        for x in 0..<(width - 1) {
            let left = rowOffset + x * 4
            let right = left + 4
            let isPair = pixels[left] == pixels[right]
                && pixels[left + 1] == pixels[right + 1]
                && pixels[left + 2] == pixels[right + 2]
                && pixels[left + 3] == pixels[right + 3]

            if x.isMultiple(of: 2) {
                evenPairs += 1
                if isPair { evenMatches += 1 }
            } else {
                oddPairs += 1
                if isPair { oddMatches += 1 }
            }
        }
    }

    guard evenPairs > 0, oddPairs > 0 else { return nil }
    return Double(evenMatches) / Double(evenPairs) - Double(oddMatches) / Double(oddPairs)
}

/// PNG bytes for an image assembled in memory, so a reconstruction can enter the
/// same import path a dropped file takes. Written straight from the `CGImage`,
/// which keeps the pixels from being resampled or color-converted on the way.
func legacyPNGData(from cgImage: CGImage) -> Data? {
    let data = NSMutableData()
    guard let destination = CGImageDestinationCreateWithData(data,
                                                             UTType.png.identifier as CFString,
                                                             1,
                                                             nil) else {
        return nil
    }

    CGImageDestinationAddImage(destination, cgImage, nil)
    guard CGImageDestinationFinalize(destination) else { return nil }
    return data as Data
}

