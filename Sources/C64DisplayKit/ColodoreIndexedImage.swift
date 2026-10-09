// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import AppKit
import Foundation

public enum ColodorePresentationScalingMode: String, CaseIterable, Identifiable {
    case smooth
    case manualBilinear
    case sharp

    public var id: Self { self }

    public var label: String {
        switch self {
        case .smooth:
            return "CoreGraphics Smooth"
        case .manualBilinear:
            return "Canvas Bilinear"
        case .sharp:
            return "Sharp Scaling"
        }
    }

    public var filenameSlug: String {
        switch self {
        case .smooth:
            return "coregraphics-smooth"
        case .manualBilinear:
            return "canvas-bilinear"
        case .sharp:
            return "sharp"
        }
    }
}

public struct ColodoreRenderSize: Equatable {
    public let width: Int
    public let height: Int

    public static let signal = ColodoreRenderSize(width: 320, height: 200)
    public static let colodorePresentation = ColodoreRenderSize(width: 900, height: 598)
    public static let squarePresentation = ColodoreRenderSize(width: 960, height: 600)

    public init(width: Int, height: Int) {
        self.width = width
        self.height = height
    }

    public var filenameSuffix: String {
        "\(width)x\(height)"
    }
}

private struct ColodoreDrawGeometry {
    let outputSize: ColodoreRenderSize
    let drawWidth: Int
    let drawHeight: Int
    let offsetY: Double
    let scanlineCadence: Int

    nonisolated static func geometry(sourceWidth: Int, sourceHeight: Int, outputSize: ColodoreRenderSize) -> ColodoreDrawGeometry {
        let scale = presentationScale(sourceWidth: sourceWidth,
                                      sourceHeight: sourceHeight,
                                      outputSize: outputSize)
        if let scale {
            return ColodoreDrawGeometry(outputSize: outputSize,
                                        drawWidth: outputSize.width,
                                        drawHeight: sourceHeight * scale,
                                        offsetY: -Double(scale - 1) / 2.0,
                                        scanlineCadence: scanlineCadence(forPresentationScale: scale))
        }

        return ColodoreDrawGeometry(outputSize: outputSize,
                                    drawWidth: outputSize.width,
                                    drawHeight: outputSize.height,
                                    offsetY: 0,
                                    scanlineCadence: scanlineCadence(sourceWidth: sourceWidth,
                                                                     sourceHeight: sourceHeight,
                                                                     outputSize: outputSize))
    }

    private nonisolated static func presentationScale(sourceWidth: Int,
                                                      sourceHeight: Int,
                                                      outputSize: ColodoreRenderSize) -> Int? {
        guard sourceWidth > 0, sourceHeight > 1 else { return nil }
        for scale in 1...8 {
            let aspectWidth = Int((Double(sourceWidth * scale) * 15.0 / 16.0).rounded())
            let presentationHeight = (sourceHeight - 1) * scale + 1
            if outputSize.width == aspectWidth && outputSize.height == presentationHeight {
                return scale
            }
        }
        return nil
    }

    private nonisolated static func scanlineCadence(sourceWidth: Int,
                                                    sourceHeight: Int,
                                                    outputSize: ColodoreRenderSize) -> Int {
        if let scale = squarePixelScale(sourceWidth: sourceWidth,
                                        sourceHeight: sourceHeight,
                                        outputSize: outputSize) {
            return scanlineCadence(forPresentationScale: scale)
        }

        return 3
    }

    private nonisolated static func squarePixelScale(sourceWidth: Int,
                                                    sourceHeight: Int,
                                                    outputSize: ColodoreRenderSize) -> Int? {
        guard sourceWidth > 0, sourceHeight > 0 else { return nil }
        for scale in 1...8 {
            if outputSize.width == sourceWidth * scale && outputSize.height == sourceHeight * scale {
                return scale
            }
        }
        return nil
    }

    private nonisolated static func scanlineCadence(forPresentationScale scale: Int) -> Int {
        // Pepto's Colodore JS uses shift = 0 for "double" and 1 otherwise,
        // then clears rows with i += 2 + shift.
        scale == 2 ? 2 : 3
    }
}

public struct ColodoreIndexedImage {
    public let width: Int
    public let height: Int
    public let indices: [UInt8]
    public let sourcePixels: [UInt8]
    public let uniqueColors: [ColodoreRGB]
    public let unmatchedColors: [ColodoreRGB]

    public var allColorsMatched: Bool {
        unmatchedColors.isEmpty
    }

    public init?(resourceName: String, palette: [ColodoreRGB]) {
        guard let image = NSImage(named: resourceName),
              let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            return nil
        }

        self.init(cgImage: cgImage, palette: palette)
    }

    public init?(cgImage: CGImage, palette: [ColodoreRGB]) {
        let width = cgImage.width
        let height = cgImage.height
        guard width > 0, height > 0, !palette.isEmpty else { return nil }

        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        guard let context = CGContext(data: &pixels,
                                      width: width,
                                      height: height,
                                      bitsPerComponent: 8,
                                      bytesPerRow: width * 4,
                                      space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return nil
        }

        context.interpolationQuality = .none
        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))

        let paletteIndexByColor = Dictionary(uniqueKeysWithValues: palette.enumerated().map { index, color in
            (Self.colorKey(color), UInt8(index))
        })

        var indices = [UInt8]()
        indices.reserveCapacity(width * height)

        var uniqueColors = Set<UInt32>()
        var unmatchedColors = Set<UInt32>()

        for offset in stride(from: 0, to: pixels.count, by: 4) {
            let color = ColodoreRGB(r: pixels[offset],
                                    g: pixels[offset + 1],
                                    b: pixels[offset + 2])
            let key = Self.colorKey(color)
            uniqueColors.insert(key)

            if let paletteIndex = paletteIndexByColor[key] {
                indices.append(paletteIndex)
            } else {
                indices.append(0)
                unmatchedColors.insert(key)
            }
        }

        self.width = width
        self.height = height
        self.indices = indices
        self.sourcePixels = pixels
        self.uniqueColors = uniqueColors.sorted().map(Self.colorFromKey)
        self.unmatchedColors = unmatchedColors.sorted().map(Self.colorFromKey)
    }

    public init?(width: Int, height: Int, indices: [UInt8], palette: [ColodoreRGB]) {
        guard width > 0,
              height > 0,
              indices.count == width * height,
              !palette.isEmpty,
              indices.allSatisfy({ Int($0) < palette.count }) else {
            return nil
        }

        var pixels = [UInt8](repeating: 255, count: width * height * 4)
        for (pixelIndex, paletteIndex) in indices.enumerated() {
            let color = palette[Int(paletteIndex)]
            let offset = pixelIndex * 4
            pixels[offset] = color.r
            pixels[offset + 1] = color.g
            pixels[offset + 2] = color.b
        }

        let uniqueColorKeys = Set(indices.map { Self.colorKey(palette[Int($0)]) })

        self.width = width
        self.height = height
        self.indices = indices
        self.sourcePixels = pixels
        self.uniqueColors = uniqueColorKeys.sorted().map(Self.colorFromKey)
        self.unmatchedColors = []
    }

    public func renderedPixels(settings: ColodoreSettingsReference,
                               displayEffects: ColodoreDisplayEffectsReference = .default) -> [UInt8]? {
        guard let signals = renderSignals(settings: settings, displayEffects: displayEffects) else { return nil }
        return renderedPixels(from: signals, settings: settings)
    }

    private func renderSignals(settings: ColodoreSettingsReference,
                               displayEffects: ColodoreDisplayEffectsReference = .default) -> [ColodoreYUV]? {
        guard indices.count == width * height else { return nil }
        let signalPalette = ColodoreSignalRenderer.vicIISignalPalette(settings: settings)

        var signals = [ColodoreYUV](repeating: ColodoreYUV(y: 0, u: 0, v: 0), count: width * height)
        for (pixelIndex, paletteIndex) in indices.enumerated() {
            let y = pixelIndex / width
            var signal = signalPalette[Int(paletteIndex) % signalPalette.count]
            if displayEffects.hanoverBars {
                signal = ColodoreSignalRenderer.signal(signal, applyingHanoverBarsForLine: y)
            }
            signals[pixelIndex] = signal
        }

        if displayEffects.chromaSubsampling || displayEffects.delayLine {
            applyChromaBufferEffects(to: &signals, displayEffects: displayEffects)
        }

        return signals
    }

    private func renderedPixels(from signals: [ColodoreYUV],
                                settings: ColodoreSettingsReference) -> [UInt8] {
        var pixels = [UInt8](repeating: 255, count: width * height * 4)
        for (pixelIndex, signal) in signals.enumerated() {
            let bufferedSignal = ColodoreYUV(y: Double(ColodoreByteMath.byte(signal.y)),
                                             u: signal.u,
                                             v: signal.v)
            let color = ColodoreSignalRenderer.renderRGB(signal: bufferedSignal,
                                                         settings: settings)
            let offset = pixelIndex * 4
            pixels[offset] = color.r
            pixels[offset + 1] = color.g
            pixels[offset + 2] = color.b
        }

        return pixels
    }

    private func applyChromaBufferEffects(to signals: inout [ColodoreYUV],
                                          displayEffects: ColodoreDisplayEffectsReference) {
        let chromaWidth = displayEffects.chromaSubsampling ? max(1, width / 2) : width
        var chromaU = [Double](repeating: 0, count: chromaWidth * height)
        var chromaV = [Double](repeating: 0, count: chromaWidth * height)

        for y in 0..<height {
            for x in 0..<chromaWidth {
                let offset = y * chromaWidth + x

                if displayEffects.chromaSubsampling {
                    let sourceX = x * 2
                    let left = signals[y * width + sourceX]
                    let right = signals[y * width + min(sourceX + 1, width - 1)]
                    chromaU[offset] = (left.u + right.u) / 2.0
                    chromaV[offset] = (left.v + right.v) / 2.0
                } else {
                    let source = signals[y * width + x]
                    chromaU[offset] = source.u
                    chromaV[offset] = source.v
                }
            }
        }

        if displayEffects.delayLine {
            applyDelayLine(toU: &chromaU,
                           v: &chromaV,
                           width: chromaWidth,
                           delayType: displayEffects.delayType)
        }

        for y in 0..<height {
            for x in 0..<width {
                let outputOffset = y * width + x

                if displayEffects.chromaSubsampling {
                    let sourceX = max(0, min(Double(chromaWidth - 1), Double(x) / 2.0 - 0.25))
                    let lowerX = Int(floor(sourceX))
                    let upperX = min(lowerX + 1, chromaWidth - 1)
                    let blend = sourceX - Double(lowerX)
                    let lowerOffset = y * chromaWidth + lowerX
                    let upperOffset = y * chromaWidth + upperX

                    signals[outputOffset].u = lerp(chromaU[lowerOffset], chromaU[upperOffset], blend)
                    signals[outputOffset].v = lerp(chromaV[lowerOffset], chromaV[upperOffset], blend)
                } else {
                    let sourceOffset = y * chromaWidth + x
                    signals[outputOffset].u = chromaU[sourceOffset]
                    signals[outputOffset].v = chromaV[sourceOffset]
                }
            }
        }
    }

    private func applyDelayLine(toU chromaU: inout [Double],
                                v chromaV: inout [Double],
                                width chromaWidth: Int,
                                delayType: ColodoreDelayTypeReference) {
        let sourceU = chromaU
        let sourceV = chromaV

        for y in 1..<height {
            for x in 0..<chromaWidth {
                let offset = y * chromaWidth + x
                let previousOffset = (y - 1) * chromaWidth + x

                chromaU[offset] = (sourceU[offset] + sourceU[previousOffset]) / 2.0
                if delayType == .fullChroma {
                    chromaV[offset] = (sourceV[offset] + sourceV[previousOffset]) / 2.0
                }
            }
        }
    }

    private nonisolated func lerp(_ lower: Double, _ upper: Double, _ blend: Double) -> Double {
        lower + (upper - lower) * blend
    }

    public func sourceImage(outputSize: ColodoreRenderSize = .signal,
                            scalingMode: ColodorePresentationScalingMode = .smooth) -> NSImage? {
        Self.image(from: sourcePixels,
                   width: width,
                   height: height,
                   outputSize: outputSize,
                   scalingMode: scalingMode,
                   scanlineMask: nil)
    }

    public func renderImage(settings: ColodoreSettingsReference,
                            displayEffects: ColodoreDisplayEffectsReference = .default,
                            outputSize: ColodoreRenderSize = .signal,
                            scalingMode: ColodorePresentationScalingMode = .smooth,
                            appliesScanlines: Bool = false) -> NSImage? {
        guard let output = renderedOutputPixels(settings: settings,
                                                displayEffects: displayEffects,
                                                outputSize: outputSize,
                                                scalingMode: scalingMode,
                                                appliesScanlines: appliesScanlines) else {
            return nil
        }

        return Self.image(from: output.pixels,
                          width: output.width,
                          height: output.height)
    }

    public func renderedOutputPixels(settings: ColodoreSettingsReference,
                                     displayEffects: ColodoreDisplayEffectsReference = .default,
                                     outputSize: ColodoreRenderSize = .signal,
                                     scalingMode: ColodorePresentationScalingMode = .smooth,
                                     appliesScanlines: Bool = false) -> (pixels: [UInt8], width: Int, height: Int)? {
        guard let signals = renderSignals(settings: settings, displayEffects: displayEffects) else { return nil }
        let pixels = renderedPixels(from: signals, settings: settings)
        let scanlineMask = appliesScanlines ? scanlineMask(from: signals,
                                                           outputSize: outputSize,
                                                           scalingMode: scalingMode) : nil

        return Self.outputPixels(from: pixels,
                                 width: width,
                                 height: height,
                                 outputSize: outputSize,
                                 scalingMode: scalingMode,
                                 scanlineMask: scanlineMask)
    }

    private nonisolated static func image(from pixels: [UInt8],
                                          width: Int,
                                          height: Int,
                                          outputSize: ColodoreRenderSize,
                                          scalingMode: ColodorePresentationScalingMode,
                                          scanlineMask: [UInt8]?) -> NSImage? {
        let output = outputPixels(from: pixels,
                                  width: width,
                                  height: height,
                                  outputSize: outputSize,
                                  scalingMode: scalingMode,
                                  scanlineMask: scanlineMask)

        return image(from: output.pixels,
                     width: output.width,
                     height: output.height)
    }

    private nonisolated static func outputPixels(from pixels: [UInt8],
                                                 width: Int,
                                                 height: Int,
                                                 outputSize: ColodoreRenderSize,
                                                 scalingMode: ColodorePresentationScalingMode,
                                                 scanlineMask: [UInt8]?) -> (pixels: [UInt8], width: Int, height: Int) {
        let geometry = ColodoreDrawGeometry.geometry(sourceWidth: width, sourceHeight: height, outputSize: outputSize)
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels: [UInt8]
        switch scalingMode {
        case .smooth:
            outputPixels = smoothScaledPixels(pixels, width: width, height: height, geometry: geometry)
        case .manualBilinear:
            outputPixels = bilinearScaledPixels(pixels,
                                                width: width,
                                                height: height,
                                                geometry: geometry)
        case .sharp:
            outputPixels = sharpScaledPixels(pixels,
                                             width: width,
                                             height: height,
                                             geometry: geometry)
        }

        if let scanlineMask {
            applyScanlineMask(scanlineMask,
                              to: &outputPixels,
                              width: outputWidth,
                              height: outputHeight,
                              cadence: geometry.scanlineCadence)
        }

        return (outputPixels, outputWidth, outputHeight)
    }

    private nonisolated static func image(from pixels: [UInt8],
                                          width: Int,
                                          height: Int) -> NSImage? {
        guard let provider = CGDataProvider(data: Data(pixels) as CFData),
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

        return NSImage(cgImage: cgImage, size: NSSize(width: width, height: height))
    }

    private func scanlineMask(from signals: [ColodoreYUV],
                              outputSize: ColodoreRenderSize,
                              scalingMode: ColodorePresentationScalingMode) -> [UInt8] {
        let geometry = ColodoreDrawGeometry.geometry(sourceWidth: width, sourceHeight: height, outputSize: outputSize)
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        let sourceMaskPixels = scanlineMaskPixels(from: signals)
        let scaledMaskPixels: [UInt8]
        switch scalingMode {
        case .smooth:
            scaledMaskPixels = Self.smoothScaledMaskPixels(sourceMaskPixels,
                                                           width: width,
                                                           height: height,
                                                           geometry: geometry)
        case .manualBilinear:
            scaledMaskPixels = Self.bilinearScaledMaskPixels(sourceMaskPixels,
                                                             width: width,
                                                             height: height,
                                                             geometry: geometry)
        case .sharp:
            scaledMaskPixels = Self.sharpScaledMaskPixels(sourceMaskPixels,
                                                          width: width,
                                                          height: height,
                                                          geometry: geometry)
        }
        var mask = [UInt8](repeating: 0, count: outputWidth * outputHeight)

        for pixelIndex in 0..<(outputWidth * outputHeight) {
            mask[pixelIndex] = scaledMaskPixels[pixelIndex * 4 + 3]
        }

        return mask
    }

    private func scanlineMaskPixels(from signals: [ColodoreYUV]) -> [UInt8] {
        var pixels = [UInt8](repeating: 0, count: width * height * 4)

        for (pixelIndex, signal) in signals.enumerated() {
            let offset = pixelIndex * 4
            let alpha = ColodoreByteMath.byte(255.0 - signal.y + 64.0)
            pixels[offset + 3] = alpha
        }

        return pixels
    }

    private nonisolated static func sharpScaledPixels(_ pixels: [UInt8],
                                                      width: Int,
                                                      height: Int,
                                                      geometry: ColodoreDrawGeometry) -> [UInt8] {
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels = [UInt8](repeating: 255, count: outputWidth * outputHeight * 4)

        for outputY in 0..<outputHeight {
            let drawY = Double(outputY) - geometry.offsetY
            guard drawY >= 0, drawY < Double(geometry.drawHeight) else { continue }
            let sourceY = min(height - 1, max(0, Int(sourceCoordinate(drawCoordinate: drawY,
                                                                       sourceExtent: height,
                                                                       drawExtent: geometry.drawHeight))))

            for outputX in 0..<outputWidth {
                let sourceX = min(width - 1, max(0, Int(sourceCoordinate(drawCoordinate: outputX,
                                                                          sourceExtent: width,
                                                                          drawExtent: geometry.drawWidth))))
                let sourceOffset = (sourceY * width + sourceX) * 4
                let outputOffset = (outputY * outputWidth + outputX) * 4

                outputPixels[outputOffset] = pixels[sourceOffset]
                outputPixels[outputOffset + 1] = pixels[sourceOffset + 1]
                outputPixels[outputOffset + 2] = pixels[sourceOffset + 2]
                outputPixels[outputOffset + 3] = pixels[sourceOffset + 3]
            }
        }

        return outputPixels
    }

    private nonisolated static func bilinearScaledPixels(_ pixels: [UInt8],
                                                         width: Int,
                                                         height: Int,
                                                         geometry: ColodoreDrawGeometry) -> [UInt8] {
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels = [UInt8](repeating: 255, count: outputWidth * outputHeight * 4)

        for outputY in 0..<outputHeight {
            let drawY = Double(outputY) - geometry.offsetY
            guard drawY >= 0, drawY < Double(geometry.drawHeight) else { continue }
            let sourceY = sourceCoordinate(drawCoordinate: drawY,
                                           sourceExtent: height,
                                           drawExtent: geometry.drawHeight)
            let y0 = Int(floor(sourceY))
            let y1 = min(y0 + 1, height - 1)
            let yBlend = sourceY - Double(y0)

            for outputX in 0..<outputWidth {
                let sourceX = sourceCoordinate(drawCoordinate: outputX,
                                               sourceExtent: width,
                                               drawExtent: geometry.drawWidth)
                let x0 = Int(floor(sourceX))
                let x1 = min(x0 + 1, width - 1)
                let xBlend = sourceX - Double(x0)
                let outputOffset = (outputY * outputWidth + outputX) * 4

                for channel in 0..<4 {
                    let topLeft = Double(pixels[(y0 * width + x0) * 4 + channel])
                    let topRight = Double(pixels[(y0 * width + x1) * 4 + channel])
                    let bottomLeft = Double(pixels[(y1 * width + x0) * 4 + channel])
                    let bottomRight = Double(pixels[(y1 * width + x1) * 4 + channel])
                    let top = topLeft + (topRight - topLeft) * xBlend
                    let bottom = bottomLeft + (bottomRight - bottomLeft) * xBlend
                    let value = top + (bottom - top) * yBlend

                    outputPixels[outputOffset + channel] = ColodoreByteMath.byte(value)
                }
            }
        }

        return outputPixels
    }

    private nonisolated static func smoothScaledPixels(_ pixels: [UInt8],
                                                       width: Int,
                                                       height: Int,
                                                       geometry: ColodoreDrawGeometry) -> [UInt8] {
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels = [UInt8](repeating: 255, count: outputWidth * outputHeight * 4)

        guard let provider = CGDataProvider(data: Data(pixels) as CFData),
              let sourceImage = CGImage(width: width,
                                        height: height,
                                        bitsPerComponent: 8,
                                        bitsPerPixel: 32,
                                        bytesPerRow: width * 4,
                                        space: CGColorSpaceCreateDeviceRGB(),
                                        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                        provider: provider,
                                        decode: nil,
                                        shouldInterpolate: true,
                                        intent: .defaultIntent),
              let context = CGContext(data: &outputPixels,
                                      width: outputWidth,
                                      height: outputHeight,
                                      bitsPerComponent: 8,
                                      bytesPerRow: outputWidth * 4,
                                      space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return sharpScaledPixels(pixels, width: width, height: height, geometry: geometry)
        }

        context.interpolationQuality = .high
        context.draw(sourceImage,
                     in: CGRect(x: 0,
                                y: CGFloat(geometry.offsetY),
                                width: CGFloat(geometry.drawWidth),
                                height: CGFloat(geometry.drawHeight)))

        return outputPixels
    }

    private nonisolated static func smoothScaledMaskPixels(_ pixels: [UInt8],
                                                           width: Int,
                                                           height: Int,
                                                           geometry: ColodoreDrawGeometry) -> [UInt8] {
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels = [UInt8](repeating: 0, count: outputWidth * outputHeight * 4)

        guard let provider = CGDataProvider(data: Data(pixels) as CFData),
              let sourceImage = CGImage(width: width,
                                        height: height,
                                        bitsPerComponent: 8,
                                        bitsPerPixel: 32,
                                        bytesPerRow: width * 4,
                                        space: CGColorSpaceCreateDeviceRGB(),
                                        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                        provider: provider,
                                        decode: nil,
                                        shouldInterpolate: true,
                                        intent: .defaultIntent),
              let context = CGContext(data: &outputPixels,
                                      width: outputWidth,
                                      height: outputHeight,
                                      bitsPerComponent: 8,
                                      bytesPerRow: outputWidth * 4,
                                      space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return sharpScaledMaskPixels(pixels, width: width, height: height, geometry: geometry)
        }

        context.interpolationQuality = .high
        context.draw(sourceImage,
                     in: CGRect(x: 0,
                                y: CGFloat(geometry.offsetY),
                                width: CGFloat(geometry.drawWidth),
                                height: CGFloat(geometry.drawHeight)))

        return outputPixels
    }

    private nonisolated static func bilinearScaledMaskPixels(_ pixels: [UInt8],
                                                             width: Int,
                                                             height: Int,
                                                             geometry: ColodoreDrawGeometry) -> [UInt8] {
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels = [UInt8](repeating: 0, count: outputWidth * outputHeight * 4)

        for outputY in 0..<outputHeight {
            let drawY = Double(outputY) - geometry.offsetY
            guard drawY >= 0, drawY < Double(geometry.drawHeight) else { continue }
            let sourceY = sourceCoordinate(drawCoordinate: drawY,
                                           sourceExtent: height,
                                           drawExtent: geometry.drawHeight)
            let y0 = Int(floor(sourceY))
            let y1 = min(y0 + 1, height - 1)
            let yBlend = sourceY - Double(y0)

            for outputX in 0..<outputWidth {
                let sourceX = sourceCoordinate(drawCoordinate: outputX,
                                               sourceExtent: width,
                                               drawExtent: geometry.drawWidth)
                let x0 = Int(floor(sourceX))
                let x1 = min(x0 + 1, width - 1)
                let xBlend = sourceX - Double(x0)
                let outputOffset = (outputY * outputWidth + outputX) * 4

                let topLeft = Double(pixels[(y0 * width + x0) * 4 + 3])
                let topRight = Double(pixels[(y0 * width + x1) * 4 + 3])
                let bottomLeft = Double(pixels[(y1 * width + x0) * 4 + 3])
                let bottomRight = Double(pixels[(y1 * width + x1) * 4 + 3])
                let top = topLeft + (topRight - topLeft) * xBlend
                let bottom = bottomLeft + (bottomRight - bottomLeft) * xBlend
                let value = top + (bottom - top) * yBlend

                outputPixels[outputOffset + 3] = ColodoreByteMath.byte(value)
            }
        }

        return outputPixels
    }

    private nonisolated static func sharpScaledMaskPixels(_ pixels: [UInt8],
                                                          width: Int,
                                                          height: Int,
                                                          geometry: ColodoreDrawGeometry) -> [UInt8] {
        let outputWidth = geometry.outputSize.width
        let outputHeight = geometry.outputSize.height
        var outputPixels = [UInt8](repeating: 0, count: outputWidth * outputHeight * 4)

        for outputY in 0..<outputHeight {
            let drawY = Double(outputY) - geometry.offsetY
            guard drawY >= 0, drawY < Double(geometry.drawHeight) else { continue }
            let sourceY = min(height - 1, max(0, Int(sourceCoordinate(drawCoordinate: drawY,
                                                                       sourceExtent: height,
                                                                       drawExtent: geometry.drawHeight))))

            for outputX in 0..<outputWidth {
                let sourceX = min(width - 1, max(0, Int(sourceCoordinate(drawCoordinate: outputX,
                                                                          sourceExtent: width,
                                                                          drawExtent: geometry.drawWidth))))
                let sourceOffset = (sourceY * width + sourceX) * 4
                let outputOffset = (outputY * outputWidth + outputX) * 4

                outputPixels[outputOffset + 3] = pixels[sourceOffset + 3]
            }
        }

        return outputPixels
    }

    private nonisolated static func applyScanlineMask(_ mask: [UInt8],
                                                      to pixels: inout [UInt8],
                                                      width: Int,
                                                      height: Int,
                                                      cadence: Int) {
        let scanShade = 1.0 / 3.0
        guard mask.count == width * height else { return }
        let rowCadence = max(1, cadence)

        for y in 0..<height {
            guard y % rowCadence != 0 else { continue }

            for x in 0..<width {
                let offset = (y * width + x) * 4
                let maskAlpha = mask[y * width + x]
                let scale = 1.0 - scanShade * Double(maskAlpha) / 255.0

                pixels[offset] = ColodoreByteMath.byte(Double(pixels[offset]) * scale)
                pixels[offset + 1] = ColodoreByteMath.byte(Double(pixels[offset + 1]) * scale)
                pixels[offset + 2] = ColodoreByteMath.byte(Double(pixels[offset + 2]) * scale)
            }
        }
    }

    private nonisolated static func sourceCoordinate(drawCoordinate: Double, sourceExtent: Int, drawExtent: Int) -> Double {
        guard sourceExtent > 1, drawExtent > 1 else { return 0 }
        let source = (drawCoordinate + 0.5) * Double(sourceExtent) / Double(drawExtent) - 0.5
        return min(max(source, 0), Double(sourceExtent - 1))
    }

    private nonisolated static func sourceCoordinate(drawCoordinate: Int, sourceExtent: Int, drawExtent: Int) -> Double {
        sourceCoordinate(drawCoordinate: Double(drawCoordinate),
                         sourceExtent: sourceExtent,
                         drawExtent: drawExtent)
    }

    public func compareRenderedPixels(settings: ColodoreSettingsReference,
                                      displayEffects: ColodoreDisplayEffectsReference = .default) -> ColodoreRenderComparison? {
        guard let pixels = renderedPixels(settings: settings, displayEffects: displayEffects),
              pixels.count == sourcePixels.count else {
            return nil
        }

        var mismatchedPixels = 0
        for pixelIndex in 0..<(width * height) {
            let offset = pixelIndex * 4
            if pixels[offset] != sourcePixels[offset]
                || pixels[offset + 1] != sourcePixels[offset + 1]
                || pixels[offset + 2] != sourcePixels[offset + 2] {
                mismatchedPixels += 1
            }
        }

        return ColodoreRenderComparison(pixelCount: width * height,
                                        mismatchedPixels: mismatchedPixels)
    }

    private nonisolated static func colorKey(_ color: ColodoreRGB) -> UInt32 {
        (UInt32(color.r) << 16) | (UInt32(color.g) << 8) | UInt32(color.b)
    }

    private nonisolated static func colorFromKey(_ key: UInt32) -> ColodoreRGB {
        ColodoreRGB(r: UInt8((key >> 16) & 0xff),
                    g: UInt8((key >> 8) & 0xff),
                    b: UInt8(key & 0xff))
    }
}

public struct ColodoreRenderComparison {
    public let pixelCount: Int
    public let mismatchedPixels: Int

    public var allPixelsMatch: Bool {
        mismatchedPixels == 0
    }
}
