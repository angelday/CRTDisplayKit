import Foundation

extension CRTImageLimits {
    /// `validate(width:height:)` with C64 import's errors.
    func validateImport(width: Int, height: Int) throws -> Int {
        do {
            return try validate(width: width, height: height)
        } catch let error as CRTImageError {
            switch error {
            case .invalidLimits: throw C64ImagePreparationError.invalidLimits
            case .invalidDimensions(let width, let height):
                throw C64ImagePreparationError.invalidDimensions(width: width, height: height)
            case .dimensionOverflow(let width, let height):
                throw C64ImagePreparationError.dimensionOverflow(width: width, height: height)
            case .imageTooLarge(let width, let height, let pixels, let dimension):
                throw C64ImagePreparationError.imageTooLarge(width: width, height: height, maximumPixelCount: pixels,
                                                             maximumDimension: dimension)
            default: throw error
            }
        }
    }
}

public enum C64RGBAColorSpace: Equatable, Sendable {
    case sRGB
    /// The existing native conversion renders through DeviceRGB.
    case deviceRGB
}

public enum C64RGBAAlphaMode: Equatable, Sendable {
    case straight
    case premultiplied
}

public enum C64SourceColorCount: Equatable, Sendable {
    case exact(Int)
    case exceeds(Int)
}

public enum C64ImagePreparationError: Error, Equatable, Sendable {
    case invalidDimensions(width: Int, height: Int)
    case dimensionOverflow(width: Int, height: Int)
    case invalidRGBACount(expected: Int, actual: Int)
    case invalidLimits
    case imageTooLarge(width: Int, height: Int, maximumPixelCount: Int, maximumDimension: Int)
    case invalidDiagnosticColorLimit(Int)
    case unreadableImage
    case invalidImageExtent
    case malformedPNG(C64PNGMetadataError)
    case noVisiblePixels
    case partiallyTransparentPixel(alpha: UInt8)
    case tooManyColors(count: C64SourceColorCount, maximum: Int)
    case imageConversionFailed
    case invalidPremultipliedPixel(offset: Int)
}

/// Owned, tightly packed RGBA8 bytes in top-row-first, left-to-right order.
/// Color/alpha interpretation is explicit. Construction validates geometry and
/// byte count and premultiplied layout; preparation enforces import alpha rules.
public struct C64DecodedRGBAImage: Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let rgba: [UInt8]
    public let colorSpace: C64RGBAColorSpace
    public let alphaMode: C64RGBAAlphaMode
    public var rowBytes: Int { width * 4 }

    public init(width: Int, height: Int, rgba: [UInt8], colorSpace: C64RGBAColorSpace = .sRGB,
                alphaMode: C64RGBAAlphaMode = .straight) throws {
        let count = try Self.byteCount(width: width, height: height)
        guard rgba.count == count else { throw C64ImagePreparationError.invalidRGBACount(expected: count, actual: rgba.count) }
        if alphaMode == .premultiplied {
            for offset in stride(from: 0, to: rgba.count, by: 4) {
                guard (0..<3).allSatisfy({ rgba[offset + $0] <= rgba[offset + 3] }) else {
                    throw C64ImagePreparationError.invalidPremultipliedPixel(offset: offset)
                }
            }
        }
        self.width = width; self.height = height; self.rgba = rgba
        self.colorSpace = colorSpace; self.alphaMode = alphaMode
    }

    static func byteCount(width: Int, height: Int) throws -> Int {
        guard width > 0, height > 0 else { throw C64ImagePreparationError.invalidDimensions(width: width, height: height) }
        let (pixels, pixelOverflow) = width.multipliedReportingOverflow(by: height)
        let (count, byteOverflow) = pixels.multipliedReportingOverflow(by: 4)
        guard !pixelOverflow, !byteOverflow else { throw C64ImagePreparationError.dimensionOverflow(width: width, height: height) }
        return count
    }
}

public enum C64PreparedImageImportStatus: Equatable, Sendable {
    /// Every visible decoded RGB value is already canonical.
    case alreadyCanonical
    case needsMapping
}

/// Immutable preparation data for a consumer's review/accept workflow.
/// Both statuses carry source pixels, metadata, proposal, and transparency.
public struct C64PreparedImageImport: Equatable, Sendable {
    public let sourceImage: C64DecodedRGBAImage
    public let pngMetadata: C64PNGMetadata?
    public let sourceColors: [C64RGBColor]
    public let status: C64PreparedImageImportStatus
    public let mappingProposal: C64PaletteMappingProposal
    public let sourcePaletteRecognition: C64SourcePaletteRecognition
    private let canonicalIndices: [UInt8]?

    public var sourceColorCount: Int { sourceColors.count }
    /// Whether the picture's colors are C64 colors: canonical, a known palette's, or each within
    /// `C64ImageImportAnalyzer.c64ColorTolerance` of the C64 color the proposal maps it to
    /// (`C64PaletteMappingProposal.hasC64Colors`). Preparation proposes a mapping either way; a consumer can show a
    /// picture whose colors are not in its own colors instead.
    public var hasC64Colors: Bool { sourcePaletteRecognition.isRecognized || mappingProposal.hasC64Colors }
    public var transparentPixelMask: [Bool] { mappingProposal.transparentPixelMask }
    public var hasTransparency: Bool { mappingProposal.hasTransparency }
    public var canonicalImage: C64IndexedImage? {
        canonicalIndices.map { C64IndexedImage(width: sourceImage.width, height: sourceImage.height, indices: $0) }
    }

    fileprivate init(sourceImage: C64DecodedRGBAImage, pngMetadata: C64PNGMetadata?,
                     sourceColors: [C64RGBColor], status: C64PreparedImageImportStatus,
                     mappingProposal: C64PaletteMappingProposal, canonicalIndices: [UInt8]?,
                     sourcePaletteRecognition: C64SourcePaletteRecognition) {
        self.sourceImage = sourceImage; self.pngMetadata = pngMetadata; self.sourceColors = sourceColors
        self.status = status; self.mappingProposal = mappingProposal; self.canonicalIndices = canonicalIndices
        self.sourcePaletteRecognition = sourcePaletteRecognition
    }

    /// Retains pixels/metadata while deriving a proposal from a validated shared palette.
    func usingSharedProposal(_ mappings: [C64SourceColorMapping], recognition: C64SourcePaletteRecognition) throws -> C64PreparedImageImport {
        let proposal = C64PaletteMappingProposal(width: sourceImage.width, height: sourceImage.height,
            rgba: sourceImage.rgba, sourceColors: sourceColors, proposedMappings: mappings,
            transparentPixelMask: transparentPixelMask)
        let image = try proposal.indexedImage(applying: mappings)
        return C64PreparedImageImport(sourceImage: sourceImage, pngMetadata: pngMetadata,
            sourceColors: sourceColors, status: status, mappingProposal: proposal,
            canonicalIndices: status == .alreadyCanonical ? image.indices : nil,
            sourcePaletteRecognition: recognition)
    }

}

public enum C64ImageImportPreparation {
    /// Uses the established sRGB-based perceptual matcher on supplied byte
    /// values, preserving the native DeviceRGB conversion path when tagged so.
    /// A diagnostic budget is independent of the fixed sixteen-color capacity.
    public static func prepare(_ image: C64DecodedRGBAImage, metadata: C64PNGMetadata? = nil,
                               diagnosticColorLimit: Int = 256,
                               limits: CRTImageLimits = .default) throws -> C64PreparedImageImport {
        _ = try limits.validateImport(width: image.width, height: image.height)
        guard diagnosticColorLimit >= C64ImageImportAnalyzer.maximumSourceColors else {
            throw C64ImagePreparationError.invalidDiagnosticColorLimit(diagnosticColorLimit)
        }
        let scan: (colors: [C64RGBColor], exceededLimit: Bool)
        do { scan = try C64ImageImportAnalyzer.scanSourceColors(in: image.rgba, stoppingAfter: diagnosticColorLimit) }
        catch C64ImageImportError.noPixels { throw C64ImagePreparationError.noVisiblePixels }
        catch C64ImageImportError.partiallyTransparentPixel(let alpha) { throw C64ImagePreparationError.partiallyTransparentPixel(alpha: alpha) }
        if scan.exceededLimit {
            throw C64ImagePreparationError.tooManyColors(count: .exceeds(diagnosticColorLimit), maximum: C64ImageImportAnalyzer.maximumSourceColors)
        }
        guard scan.colors.count <= C64ImageImportAnalyzer.maximumSourceColors else {
            throw C64ImagePreparationError.tooManyColors(count: .exact(scan.colors.count), maximum: C64ImageImportAnalyzer.maximumSourceColors)
        }
        let ordered = C64SourcePaletteOrdering.orderedColors(scan.colors, metadata: metadata)
        let canonical = C64ImageImportAnalyzer.canonicalPalette
        let canonicalLookup = Dictionary(uniqueKeysWithValues: canonical.enumerated().map { ($0.element, UInt8($0.offset)) })
        let isCanonical = ordered.allSatisfy { canonicalLookup[$0] != nil }
        let known = isCanonical ? nil : (C64KnownPalettes.match(for: ordered, metadata: metadata)
            ?? C64KnownPalettes.match(for: ordered, targetIndices: Array(UInt8(0)...UInt8(15))))
        let recognition: C64SourcePaletteRecognition = isCanonical ? .canonical
            : known.map { .known($0.paletteIDs) } ?? .inferred
        let mappings = isCanonical
            ? ordered.map { C64SourceColorMapping(sourceColor: $0, targetIndex: canonicalLookup[$0]!) }
            : known?.mappings ?? C64ImageImportAnalyzer.proposedMappings(for: ordered)
        let mask = stride(from: 3, to: image.rgba.count, by: 4).map { image.rgba[$0] == 0 }
        let proposal = C64PaletteMappingProposal(width: image.width, height: image.height, rgba: image.rgba,
            sourceColors: ordered, proposedMappings: mappings, transparentPixelMask: mask)
        let indices = isCanonical ? try proposal.acceptedImage().indices : nil
        return C64PreparedImageImport(sourceImage: image, pngMetadata: metadata, sourceColors: ordered,
            status: isCanonical ? .alreadyCanonical : .needsMapping, mappingProposal: proposal, canonicalIndices: indices,
            sourcePaletteRecognition: recognition)
    }
}
