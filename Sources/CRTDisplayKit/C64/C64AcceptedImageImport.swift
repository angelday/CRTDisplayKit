import Foundation

/// A complete, immutable accepted import. Preview, indexed export, and display
/// all use this validated index plane and the same binary transparency mask.
public struct C64AcceptedImageImport: Equatable, Sendable {
    /// Original validated preparation, retained for on-demand review without decoding.
    public let preparedImport: C64PreparedImageImport
    public let sourceImage: C64DecodedRGBAImage
    public let pngMetadata: C64PNGMetadata?
    public let sourceColors: [C64RGBColor]
    public let acceptedMappings: [C64SourceColorMapping]
    public let transparentPixelMask: [Bool]
    public let sourcePaletteRecognition: C64SourcePaletteRecognition
    /// False when accepted targets differ from the initial validated proposal.
    public let usesProposedMapping: Bool
    private let indices: [UInt8]

    public var indexedImage: C64IndexedImage {
        C64IndexedImage(width: sourceImage.width, height: sourceImage.height, indices: indices)
    }
    public var hasTransparency: Bool { transparentPixelMask.contains(true) }
    /// Only visible used colors; masked black placeholders do not add index 0.
    public var usedCanonicalIndices: [UInt8] { acceptedMappings.map(\.targetIndex).sorted() }
    public var unusedCanonicalIndices: [UInt8] {
        let used = Set(usedCanonicalIndices)
        return C64ImageImportAnalyzer.canonicalPalette.indices.map(UInt8.init).filter { !used.contains($0) }
    }

    /// Exact unfiltered canonical RGB with binary alpha. Transparent RGB bytes
    /// are cleared for the established premultiplied native preview layout.
    public func canonicalPreview() throws -> C64DecodedRGBAImage {
        let palette = C64ImageImportAnalyzer.canonicalPalette
        var rgba = [UInt8](repeating: 0, count: sourceImage.rgba.count)
        for pixel in indices.indices where !transparentPixelMask[pixel] {
            let color = palette[Int(indices[pixel])], offset = pixel * 4
            rgba[offset] = color.r; rgba[offset + 1] = color.g; rgba[offset + 2] = color.b; rgba[offset + 3] = 255
        }
        return try C64DecodedRGBAImage(width: sourceImage.width, height: sourceImage.height, rgba: rgba,
            colorSpace: .deviceRGB, alphaMode: .premultiplied)
    }

    /// The accepted indices as an indexed PNG with binary transparency. The palette defaults to the canonical colors;
    /// see `C64IndexedPNGEncoder`.
    public func indexedPNGData(palette: [C64RGBColor] = C64ImageImportAnalyzer.canonicalPalette) throws -> Data {
        try C64IndexedPNGEncoder.encode(indexedImage, transparentPixels: transparentPixelMask, palette: palette)
    }

    fileprivate init(prepared: C64PreparedImageImport, mappings: [C64SourceColorMapping], image: C64IndexedImage) {
        self.preparedImport = prepared
        self.sourceImage = prepared.sourceImage; self.pngMetadata = prepared.pngMetadata
        self.sourceColors = prepared.sourceColors; self.acceptedMappings = mappings
        self.transparentPixelMask = prepared.transparentPixelMask; self.indices = image.indices
        self.sourcePaletteRecognition = prepared.sourcePaletteRecognition
        self.usesProposedMapping = mappings == prepared.mappingProposal.proposedMappings
    }
}

public extension C64PreparedImageImport {
    func makeMappingState() throws -> C64PaletteMappingState {
        try C64PaletteMappingState(prepared: self)
    }
    func accept() throws -> C64AcceptedImageImport {
        try accept(mappings: mappingProposal.proposedMappings)
    }
    func accept(using state: C64PaletteMappingState) throws -> C64AcceptedImageImport {
        try accept(mappings: state.mappings)
    }
    /// Applies explicit mappings exactly; a missing or invalid assignment
    /// throws instead of selecting a nearest color or a default target.
    func accept(mappings: [C64SourceColorMapping]) throws -> C64AcceptedImageImport {
        let image = try mappingProposal.indexedImage(applying: mappings)
        let byColor = Dictionary(uniqueKeysWithValues: mappings.map { ($0.sourceColor, $0.targetIndex) })
        let ordered = sourceColors.map { C64SourceColorMapping(sourceColor: $0, targetIndex: byColor[$0]!) }
        return C64AcceptedImageImport(prepared: self, mappings: ordered, image: image)
    }
}
