import Foundation

public struct C64RGBColor: Equatable, Hashable, Sendable {
    public let r: UInt8
    public let g: UInt8
    public let b: UInt8

    public init(r: UInt8, g: UInt8, b: UInt8) {
        self.r = r
        self.g = g
        self.b = b
    }
}

public struct C64SourceColorMapping: Equatable, Sendable {
    public let sourceColor: C64RGBColor
    public let targetIndex: UInt8

    public init(sourceColor: C64RGBColor, targetIndex: UInt8) {
        self.sourceColor = sourceColor
        self.targetIndex = targetIndex
    }
}

public enum C64ImageImportAnalysis: Equatable {
    case alreadyCanonical(C64IndexedImage)
    case needsMapping(C64PaletteMappingProposal)
}

public struct C64PaletteMappingProposal: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]
    public let sourceColors: [C64RGBColor]
    public let proposedMappings: [C64SourceColorMapping]
    /// `true` marks a fully transparent source pixel. It is deliberately kept
    /// outside the canonical C64 index plane.
    public let transparentPixelMask: [Bool]

    public var hasTransparency: Bool {
        transparentPixelMask.contains(true)
    }

    public init(width: Int,
                height: Int,
                rgba: [UInt8],
                sourceColors: [C64RGBColor],
                proposedMappings: [C64SourceColorMapping],
                transparentPixelMask: [Bool]? = nil) {
        self.width = width
        self.height = height
        self.rgba = rgba
        self.sourceColors = sourceColors
        self.proposedMappings = proposedMappings
        self.transparentPixelMask = transparentPixelMask ?? stride(from: 3, to: rgba.count, by: 4).map { rgba[$0] == 0 }
    }

    public var proposedTargetPalette: [C64RGBColor] {
        let targetIndexBySourceColor = Dictionary(uniqueKeysWithValues: proposedMappings.map { mapping in
            (mapping.sourceColor, mapping.targetIndex)
        })
        let assignedPalette = sourceColors.compactMap { sourceColor -> C64RGBColor? in
            guard let targetIndex = targetIndexBySourceColor[sourceColor],
                  C64ImageImportAnalyzer.canonicalPalette.indices.contains(Int(targetIndex)) else {
                return nil
            }
            return C64ImageImportAnalyzer.canonicalPalette[Int(targetIndex)]
        }
        let usedIndices = Set(proposedMappings.map(\.targetIndex))
        let unusedPalette = C64ImageImportAnalyzer.canonicalPalette.enumerated().compactMap { index, color in
            usedIndices.contains(UInt8(index)) ? nil : color
        }
        return assignedPalette + unusedPalette
    }

    /// The farthest the proposal moves a source color: the CIEDE2000 distance from a source color to its proposed
    /// index's color, in the nearer of the two palettes the proposal matches against, Pepto's and the canonical one.
    public var largestProposedColorDistance: Double {
        C64ImageImportAnalyzer.largestColorDistance(of: proposedMappings)
    }

    /// Whether the source colors are C64 colors: each within `C64ImageImportAnalyzer.c64ColorTolerance` of the color
    /// the proposal maps it to. A picture whose colors are not is better shown in its own colors, as a
    /// `C64FullColorImage`, than remapped; the proposal is made either way.
    public var hasC64Colors: Bool {
        largestProposedColorDistance <= C64ImageImportAnalyzer.c64ColorTolerance
    }

    public func acceptedImage() throws -> C64IndexedImage {
        try indexedImage(applying: proposedMappings)
    }

    public func indexedImage(applying mappings: [C64SourceColorMapping]) throws -> C64IndexedImage {
        try C64ImageImportAnalyzer.indexedImage(width: width,
                                                height: height,
                                                rgba: rgba,
                                                sourceColors: sourceColors,
                                                mappings: mappings)
    }
}

public enum C64ImageImportError: Error, Equatable {
    case invalidDimensions(width: Int, height: Int)
    case invalidRGBACount(expected: Int, actual: Int)
    case noPixels
    case tooManyColors(count: Int, maximum: Int)
    case partiallyTransparentPixel(alpha: UInt8)
    case missingSourceColor(C64RGBColor)
    case duplicateSourceColor(C64RGBColor)
    case duplicateTargetIndex(UInt8)
    case invalidTargetIndex(UInt8)
}

public enum C64ImageImportAnalyzer {
    public static let maximumSourceColors = 16

    /// The CIEDE2000 distance within which every proposed color must sit for a picture's colors to count as C64
    /// colors (`C64PaletteMappingProposal.hasC64Colors`). Every palette in the known-palette catalog stays within
    /// 19.4 of the colors its indices map to, and black and white or four evenly spaced grays within 4, while
    /// sixteen-color palettes of other machines, such as EGA, PICO-8, and the ZX Spectrum, move some color by
    /// more than 31.
    public static let c64ColorTolerance = 22.0

    /// Canonical index-order names. Consumers own capitalization and label formatting.
    public static let canonicalColorNames: [String] = [
        "black", "white", "red", "cyan", "purple", "green", "blue", "yellow",
        "orange", "brown", "light red", "dark gray", "gray", "light green", "light blue", "light gray"
    ]

    /// Frozen CRT-off colors of VICE 3.10's 8565 at its factory color settings.
    public static let canonicalPalette: [C64RGBColor] = [
        C64RGBColor(r: 0x00, g: 0x00, b: 0x00),
        C64RGBColor(r: 0xff, g: 0xff, b: 0xff),
        C64RGBColor(r: 0xaf, g: 0x3c, b: 0x58),
        C64RGBColor(r: 0x7e, g: 0xf3, b: 0xd6),
        C64RGBColor(r: 0xaa, g: 0x40, b: 0xf5),
        C64RGBColor(r: 0x62, g: 0xd5, b: 0x32),
        C64RGBColor(r: 0x2c, g: 0x3d, b: 0xec),
        C64RGBColor(r: 0xff, g: 0xff, b: 0x46),
        C64RGBColor(r: 0xb7, g: 0x63, b: 0x1e),
        C64RGBColor(r: 0x77, g: 0x53, b: 0x00),
        C64RGBColor(r: 0xee, g: 0x7b, b: 0x95),
        C64RGBColor(r: 0x62, g: 0x62, b: 0x62),
        C64RGBColor(r: 0x94, g: 0x94, b: 0x94),
        C64RGBColor(r: 0xb7, g: 0xff, b: 0x86),
        C64RGBColor(r: 0x73, g: 0x85, b: 0xff),
        C64RGBColor(r: 0xcd, g: 0xcd, b: 0xcd),
    ]

    public static func analyze(rgba: [UInt8],
                               width: Int,
                               height: Int) throws -> C64ImageImportAnalysis {
        try validate(width: width, height: height, rgba: rgba)

        let sourceColors = try sourceColors(in: rgba)
        if let canonicalImage = canonicalIndexedImage(width: width, height: height, rgba: rgba) {
            return .alreadyCanonical(canonicalImage)
        }

        guard sourceColors.count <= maximumSourceColors else {
            throw C64ImageImportError.tooManyColors(count: sourceColors.count,
                                                   maximum: maximumSourceColors)
        }

        let proposal = C64PaletteMappingProposal(width: width,
                                                 height: height,
                                                 rgba: rgba,
                                                 sourceColors: sourceColors,
                                                 proposedMappings: proposedMappings(for: sourceColors))
        return .needsMapping(proposal)
    }

    /// The image's colors, in the order the pixels first present them.
    ///
    /// This sees pixels and nothing else, so there is no palette order here to
    /// recover - a truecolor image does not carry one, and by the time an
    /// indexed one has been decoded to RGBA its own order is gone. What can be
    /// reported is the order they were met in, and that is what this reports.
    ///
    /// It used to arrange them by luminance instead, which was an arrangement
    /// rather than a reading and was labelled as such. The trouble with putting
    /// a tidy ramp on a set of colors is that it does not look invented: a
    /// caller displaying this row shows a gradient the file never had, and the
    /// reader takes it for a property of the file. Encounter order cannot be
    /// mistaken for meaning, which for a truecolor image is the accurate thing
    /// to convey. A caller that does hold the source file can still put a
    /// stated palette order over the top, and one that wants a ramp can sort
    /// what it is given.
    ///
    /// The image is unaffected either way. `indexedImage` resolves every pixel
    /// through a color-keyed dictionary, so only the listing moves:
    /// `proposedTargetPalette` stays aligned index-for-index with whatever
    /// order arrives.
    public static func sourceColors(in rgba: [UInt8]) throws -> [C64RGBColor] {
        try collectSourceColors(in: rgba, stoppingAfter: .max).colors
    }

    /// The colors, or the news that there are far more than the caller cares to
    /// count.
    ///
    /// A photograph holds hundreds of thousands of distinct colors, and reaching
    /// that number means hashing every pixel of a file that was refused the
    /// moment it passed sixteen. Past a cap the exact figure is not worth the
    /// pass it costs, and is not worth reading either: "655,356" and "far too
    /// many" are the same fact, and only one of them is legible.
    ///
    /// The cap should still sit well above the limit being enforced, so that an
    /// image which nearly fits gets a real number - going from 19 colors to 16
    /// is a job someone can do, and knowing it is 19 is what makes it one.
    ///
    /// - Note: an image that exceeds the cap is not scanned to the end, so a
    ///   partially transparent pixel past that point goes unseen. Both
    ///   conditions refuse the import, and this is the one the reader met first.
    public static func scanSourceColors(in rgba: [UInt8],
                                        stoppingAfter limit: Int) throws -> (colors: [C64RGBColor], exceededLimit: Bool) {
        try collectSourceColors(in: rgba, stoppingAfter: limit)
    }

    private static func collectSourceColors(in rgba: [UInt8],
                                            stoppingAfter limit: Int) throws -> (colors: [C64RGBColor], exceededLimit: Bool) {
        guard rgba.count % 4 == 0 else {
            throw C64ImageImportError.invalidRGBACount(expected: (rgba.count / 4) * 4,
                                                       actual: rgba.count)
        }

        var seenColors = Set<C64RGBColor>()
        var orderedColors = [C64RGBColor]()
        for offset in stride(from: 0, to: rgba.count, by: 4) {
            let alpha = rgba[offset + 3]
            if alpha == 0 {
                continue
            }
            guard alpha == 255 else {
                throw C64ImageImportError.partiallyTransparentPixel(alpha: alpha)
            }
            let color = C64RGBColor(r: rgba[offset],
                                    g: rgba[offset + 1],
                                    b: rgba[offset + 2])
            if seenColors.insert(color).inserted {
                orderedColors.append(color)
                if orderedColors.count > limit {
                    return (orderedColors, true)
                }
            }
        }

        guard !orderedColors.isEmpty else {
            throw C64ImageImportError.noPixels
        }

        return (orderedColors, false)
    }

    public static func proposedMappings(for sourceColors: [C64RGBColor]) -> [C64SourceColorMapping] {
        proposedMappings(for: sourceColors, targetIndices: canonicalPalette.indices.map(UInt8.init))
    }

    /// Internal constrained matching for phase-only colors after intent targets are reserved.
    static func proposedMappings(for sourceColors: [C64RGBColor], targetIndices: [UInt8]) -> [C64SourceColorMapping] {
        guard !sourceColors.isEmpty else { return [] }
        if let known = C64KnownPalettes.mappings(for: sourceColors, targetIndices: targetIndices) {
            return known
        }
        let sourceLabs = sourceColors.map { rgbToLab($0) }
        // Each reference proposes an assignment, and the one whose colors sit
        // closer overall wins; a tie keeps Pepto's, the earlier sole reference.
        var best: (cost: Double, assignment: [Int])?
        for reference in perceptualReferenceLabs {
            let costMatrix = sourceLabs.map { sourceLab in
                targetIndices.map { ciede2000(lab1: sourceLab, lab2: reference[Int($0)]) }
            }
            let assignment = hungarianAlgorithm(costMatrix: costMatrix)
            // Summed in source order, as the JavaScript port does, so ties agree.
            var cost = 0.0
            for (row, column) in zip(costMatrix, assignment) {
                cost += row[column]
            }
            if best.map({ cost < $0.cost }) ?? true {
                best = (cost, assignment)
            }
        }
        return zip(sourceColors, best?.assignment ?? []).map { sourceColor, targetIndex in
            C64SourceColorMapping(sourceColor: sourceColor, targetIndex: targetIndices[targetIndex])
        }
    }

    /// The largest CIEDE2000 distance from a source color to its target index's color, in the nearer of the two
    /// perceptual references. An index outside the palette is infinitely far.
    static func largestColorDistance(of mappings: [C64SourceColorMapping]) -> Double {
        mappings.map { mapping in
            let index = Int(mapping.targetIndex)
            guard canonicalPalette.indices.contains(index) else { return .infinity }
            let lab = rgbToLab(mapping.sourceColor)
            return perceptualReferenceLabs.map { ciede2000(lab1: lab, lab2: $0[index]) }.min() ?? .infinity
        }.max() ?? 0
    }

    /// The palettes an unrecognized source is matched against, in Lab, indexed
    /// by C64 color index: Pepto's, which earlier imports were matched against
    /// alone, and the canonical VICE palette. Sources that drift from one family
    /// (another monitor setting, another chip) sit nearer that family's
    /// reference than the other's, and matching against the wrong family is
    /// what misplaces colors: Pepto's alone sends VICE's purple to light blue,
    /// and VICE's alone moves Pepto's grays down a step.
    private static let perceptualReferenceLabs: [[(L: Double, a: Double, b: Double)]] = [
        peptoPalette.map { rgbToLab($0) },
        canonicalPalette.map { rgbToLab($0) },
    ]

    /// Pepto's palette, the former canonical palette, in index order: the
    /// catalog's `pepto-default` entry.
    static let peptoPalette: [C64RGBColor] = {
        guard let pepto = C64KnownPaletteData.palettes.first(where: { $0.id == "pepto-default" }) else {
            preconditionFailure("The known palette catalog has no pepto-default entry")
        }
        return pepto.mappings.sorted { $0.value < $1.value }.map(\.key)
    }()

    fileprivate static func indexedImage(width: Int,
                                         height: Int,
                                         rgba: [UInt8],
                                         sourceColors: [C64RGBColor],
                                         mappings: [C64SourceColorMapping]) throws -> C64IndexedImage {
        try validate(width: width, height: height, rgba: rgba)
        let targetIndexBySourceColor = try validatedMappingDictionary(sourceColors: sourceColors,
                                                                      mappings: mappings)
        var indices = [UInt8]()
        indices.reserveCapacity(width * height)

        for offset in stride(from: 0, to: rgba.count, by: 4) {
            if rgba[offset + 3] == 0 {
                indices.append(0)
                continue
            }
            let color = C64RGBColor(r: rgba[offset],
                                    g: rgba[offset + 1],
                                    b: rgba[offset + 2])
            guard let targetIndex = targetIndexBySourceColor[color] else {
                throw C64ImageImportError.missingSourceColor(color)
            }
            indices.append(targetIndex)
        }

        return C64IndexedImage(width: width,
                               height: height,
                               indices: indices)
    }

    private static func validate(width: Int, height: Int, rgba: [UInt8]) throws {
        guard width > 0, height > 0 else {
            throw C64ImageImportError.invalidDimensions(width: width, height: height)
        }

        let expectedCount = width * height * 4
        guard rgba.count == expectedCount else {
            throw C64ImageImportError.invalidRGBACount(expected: expectedCount,
                                                       actual: rgba.count)
        }
    }

    private static func canonicalIndexedImage(width: Int,
                                              height: Int,
                                              rgba: [UInt8]) -> C64IndexedImage? {
        let canonicalIndexByColor = Dictionary(uniqueKeysWithValues: canonicalPalette.enumerated().map { index, color in
            (color, UInt8(index))
        })
        var indices = [UInt8]()
        indices.reserveCapacity(width * height)

        for offset in stride(from: 0, to: rgba.count, by: 4) {
            guard rgba[offset + 3] == 0 || rgba[offset + 3] == 255 else {
                return nil
            }
            if rgba[offset + 3] == 0 {
                indices.append(0)
                continue
            }
            let color = C64RGBColor(r: rgba[offset],
                                    g: rgba[offset + 1],
                                    b: rgba[offset + 2])
            guard let index = canonicalIndexByColor[color] else {
                return nil
            }
            indices.append(index)
        }

        return C64IndexedImage(width: width,
                               height: height,
                               indices: indices)
    }

    static func validatedMappingDictionary(sourceColors: [C64RGBColor],
                                                   mappings: [C64SourceColorMapping]) throws -> [C64RGBColor: UInt8] {
        let expectedSourceColors = Set(sourceColors)
        var targetIndexBySourceColor = [C64RGBColor: UInt8]()
        var usedTargetIndices = Set<UInt8>()

        for mapping in mappings {
            guard expectedSourceColors.contains(mapping.sourceColor) else {
                throw C64ImageImportError.missingSourceColor(mapping.sourceColor)
            }
            guard mapping.targetIndex < UInt8(canonicalPalette.count) else {
                throw C64ImageImportError.invalidTargetIndex(mapping.targetIndex)
            }
            guard targetIndexBySourceColor[mapping.sourceColor] == nil else {
                throw C64ImageImportError.duplicateSourceColor(mapping.sourceColor)
            }
            guard !usedTargetIndices.contains(mapping.targetIndex) else {
                throw C64ImageImportError.duplicateTargetIndex(mapping.targetIndex)
            }

            targetIndexBySourceColor[mapping.sourceColor] = mapping.targetIndex
            usedTargetIndices.insert(mapping.targetIndex)
        }

        for sourceColor in sourceColors {
            guard targetIndexBySourceColor[sourceColor] != nil else {
                throw C64ImageImportError.missingSourceColor(sourceColor)
            }
        }

        return targetIndexBySourceColor
    }
}

private func rgbToLab(_ color: C64RGBColor) -> (L: Double, a: Double, b: Double) {
    let xyz = rgbToXYZ(color)
    return xyzToLab(x: xyz.x, y: xyz.y, z: xyz.z)
}

private func srgbToLinear(_ c: Double) -> Double {
    let normalized = c / 255.0
    if normalized <= 0.04045 {
        return normalized / 12.92
    }
    return pow((normalized + 0.055) / 1.055, 2.4)
}

private func rgbToXYZ(_ color: C64RGBColor) -> (x: Double, y: Double, z: Double) {
    let r = srgbToLinear(Double(color.r))
    let g = srgbToLinear(Double(color.g))
    let b = srgbToLinear(Double(color.b))

    return (
        x: r * 0.4124564 + g * 0.3575761 + b * 0.1804375,
        y: r * 0.2126729 + g * 0.7151522 + b * 0.0721750,
        z: r * 0.0193339 + g * 0.1191920 + b * 0.9503041
    )
}

private func xyzToLab(x: Double, y: Double, z: Double) -> (L: Double, a: Double, b: Double) {
    let xReference = 0.95047
    let yReference = 1.00000
    let zReference = 1.08883

    func f(_ value: Double) -> Double {
        if value > 0.008856 {
            return pow(value, 1.0 / 3.0)
        }
        return 7.787 * value + 16.0 / 116.0
    }

    let fx = f(x / xReference)
    let fy = f(y / yReference)
    let fz = f(z / zReference)

    return (
        L: 116.0 * fy - 16.0,
        a: 500.0 * (fx - fy),
        b: 200.0 * (fy - fz)
    )
}

private func ciede2000(lab1: (L: Double, a: Double, b: Double),
                       lab2: (L: Double, a: Double, b: Double)) -> Double {
    let kL = 1.0
    let kC = 1.0
    let kH = 1.0

    let c1 = sqrt(lab1.a * lab1.a + lab1.b * lab1.b)
    let c2 = sqrt(lab2.a * lab2.a + lab2.b * lab2.b)
    let cBar = (c1 + c2) / 2.0
    let g = 0.5 * (1 - sqrt(pow(cBar, 7) / (pow(cBar, 7) + pow(25.0, 7))))

    let a1Prime = lab1.a * (1 + g)
    let a2Prime = lab2.a * (1 + g)
    let c1Prime = sqrt(a1Prime * a1Prime + lab1.b * lab1.b)
    let c2Prime = sqrt(a2Prime * a2Prime + lab2.b * lab2.b)

    func hPrime(_ aPrime: Double, _ b: Double) -> Double {
        if aPrime == 0 && b == 0 { return 0 }
        var h = atan2(b, aPrime) * 180.0 / .pi
        if h < 0 { h += 360 }
        return h
    }

    let h1Prime = hPrime(a1Prime, lab1.b)
    let h2Prime = hPrime(a2Prime, lab2.b)
    let deltaLPrime = lab2.L - lab1.L
    let deltaCPrime = c2Prime - c1Prime

    let deltaHComponent: Double
    if c1Prime * c2Prime == 0 {
        deltaHComponent = 0
    } else if abs(h2Prime - h1Prime) <= 180 {
        deltaHComponent = h2Prime - h1Prime
    } else if h2Prime - h1Prime > 180 {
        deltaHComponent = h2Prime - h1Prime - 360
    } else {
        deltaHComponent = h2Prime - h1Prime + 360
    }
    let deltaHPrime = 2 * sqrt(c1Prime * c2Prime) * sin(deltaHComponent * .pi / 360.0)

    let lBar = (lab1.L + lab2.L) / 2.0
    let cBarPrime = (c1Prime + c2Prime) / 2.0

    let hBarPrime: Double
    if c1Prime * c2Prime == 0 {
        hBarPrime = h1Prime + h2Prime
    } else if abs(h1Prime - h2Prime) <= 180 {
        hBarPrime = (h1Prime + h2Prime) / 2.0
    } else if h1Prime + h2Prime < 360 {
        hBarPrime = (h1Prime + h2Prime + 360) / 2.0
    } else {
        hBarPrime = (h1Prime + h2Prime - 360) / 2.0
    }

    let t = 1 - 0.17 * cos((hBarPrime - 30) * .pi / 180.0)
        + 0.24 * cos(2 * hBarPrime * .pi / 180.0)
        + 0.32 * cos((3 * hBarPrime + 6) * .pi / 180.0)
        - 0.20 * cos((4 * hBarPrime - 63) * .pi / 180.0)

    let deltaTheta = 30 * exp(-pow((hBarPrime - 275) / 25.0, 2))
    let rC = 2 * sqrt(pow(cBarPrime, 7) / (pow(cBarPrime, 7) + pow(25.0, 7)))
    let lBarMinus50Squared = (lBar - 50) * (lBar - 50)
    let sL = 1 + (0.015 * lBarMinus50Squared) / sqrt(20 + lBarMinus50Squared)
    let sC = 1 + 0.045 * cBarPrime
    let sH = 1 + 0.015 * cBarPrime * t
    let rT = -sin(2 * deltaTheta * .pi / 180.0) * rC

    let dL = deltaLPrime / (kL * sL)
    let dC = deltaCPrime / (kC * sC)
    let dH = deltaHPrime / (kH * sH)

    return sqrt(dL * dL + dC * dC + dH * dH + rT * dC * dH)
}

private func hungarianAlgorithm(costMatrix: [[Double]]) -> [Int] {
    let n = costMatrix.count
    guard n > 0 else { return [] }
    let m = costMatrix[0].count
    guard m >= n else { return Array(0..<n) }

    var u = [Double](repeating: 0, count: n + 1)
    var v = [Double](repeating: 0, count: m + 1)
    var p = [Int](repeating: 0, count: m + 1)
    var way = [Int](repeating: 0, count: m + 1)

    for i in 1...n {
        p[0] = i
        var j0 = 0
        var minv = [Double](repeating: Double.greatestFiniteMagnitude, count: m + 1)
        var used = [Bool](repeating: false, count: m + 1)

        repeat {
            used[j0] = true
            let i0 = p[j0]
            var delta = Double.greatestFiniteMagnitude
            var j1 = 0

            for j in 1...m where !used[j] {
                let cost = costMatrix[i0 - 1][j - 1] - u[i0] - v[j]
                if cost < minv[j] {
                    minv[j] = cost
                    way[j] = j0
                }
                if minv[j] < delta {
                    delta = minv[j]
                    j1 = j
                }
            }

            for j in 0...m {
                if used[j] {
                    u[p[j]] += delta
                    v[j] -= delta
                } else {
                    minv[j] -= delta
                }
            }

            j0 = j1
        } while p[j0] != 0

        repeat {
            let j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
        } while j0 != 0
    }

    var result = [Int](repeating: 0, count: n)
    for j in 1...m where p[j] > 0 && p[j] <= n {
        result[p[j] - 1] = j - 1
    }

    return result
}
