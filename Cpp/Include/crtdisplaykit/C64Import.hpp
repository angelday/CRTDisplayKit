#pragma once

#include "Core.hpp"

#include <array>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <stdexcept>
#include <string>
#include <variant>
#include <vector>

/// C64 import: reads a picture's colors, recognizes known C64 palettes, proposes the C64 index of each color, lets a
/// caller edit the proposal, and accepts it as a C64 index plane with a transparency mask and an indexed PNG. The
/// results equal the Swift package's for the same RGBA bytes and PNG metadata.
namespace crtdisplaykit {

// MARK: Errors

/// Why a PNG's metadata could not be read.
class C64PNGMetadataError : public std::runtime_error {
public:
    enum class Kind {
        invalidSignature,
        truncatedChunk,
        invalidChunkType,
        invalidChunkOrder,
        invalidChunkChecksum,
        invalidHeader,
        invalidPalette,
        invalidTransparency,
        missingImageData,
        missingEnd,
        unsupportedCriticalChunk,
    };

    explicit C64PNGMetadataError(Kind kind, std::string chunk = {});

    Kind kind() const { return kind_; }
    /// The chunk type of `invalidChunkOrder`, `invalidChunkChecksum`, and `unsupportedCriticalChunk`.
    const std::string& chunk() const { return chunk_; }

private:
    Kind kind_;
    std::string chunk_;
};

/// Why a picture could not be prepared, a mapping edited, or an import accepted. Limits the picture exceeds throw
/// `CRTImageError` instead.
class C64ImportError : public std::runtime_error {
public:
    enum class Kind {
        invalidDimensions,
        /// RGBA bytes that are not `width * height * 4` of them.
        invalidRGBACount,
        /// A diagnostic color limit below sixteen.
        invalidDiagnosticColorLimit,
        unreadableImage,
        /// PNG metadata that could not be read: see `pngError`.
        malformedPNG,
        noVisiblePixels,
        /// A pixel neither opaque nor fully transparent: `value` is its alpha.
        partiallyTransparentPixel,
        /// More than sixteen colors: `value` is the count, or with `exceedsLimit`, the diagnostic limit it passed.
        tooManyColors,
        /// `color` is the color.
        missingSourceColor,
        duplicateSourceColor,
        /// `value` is the index.
        duplicateTargetIndex,
        invalidTargetIndex,
        /// Premultiplied RGBA with a color channel above its alpha.
        invalidPremultipliedPixel,
        /// Related phases of different sizes.
        mismatchedDimensions,
        /// Related phases with different alpha modes.
        incompatiblePixelFormat,
        /// Phases whose visible colors differ, for matching palettes.
        mismatchedPalettes,
    };

    C64ImportError(Kind kind, const std::string& message, int value = 0, C64RGBColor color = {},
                   bool exceedsLimit = false);
    explicit C64ImportError(const C64PNGMetadataError& error);

    Kind kind() const { return kind_; }
    int value() const { return value_; }
    C64RGBColor color() const { return color_; }
    bool exceedsLimit() const { return exceedsLimit_; }
    /// The metadata error of `malformedPNG`.
    const std::optional<C64PNGMetadataError>& pngError() const { return pngError_; }

private:
    Kind kind_;
    int value_;
    C64RGBColor color_;
    bool exceedsLimit_;
    std::optional<C64PNGMetadataError> pngError_;
};

// MARK: Pictures

struct C64SourceColorMapping {
    C64RGBColor sourceColor;
    std::uint8_t targetIndex = 0;

    friend bool operator==(const C64SourceColorMapping&, const C64SourceColorMapping&) = default;
};

enum class C64RGBAAlphaMode {
    straight,
    premultiplied,
};

/// Tightly packed RGBA8 bytes, rows top first, as a decoder delivered them. Construction checks the size and, for
/// premultiplied alpha, that no color channel exceeds its alpha; preparation enforces import's alpha rules. Copies share
/// the bytes.
class C64DecodedRGBAImage {
public:
    C64DecodedRGBAImage(int width, int height, std::vector<std::uint8_t> rgba,
                        C64RGBAAlphaMode alphaMode = C64RGBAAlphaMode::straight);

    int width() const { return width_; }
    int height() const { return height_; }
    const std::vector<std::uint8_t>& rgba() const { return *rgba_; }
    C64RGBAAlphaMode alphaMode() const { return alphaMode_; }

    friend bool operator==(const C64DecodedRGBAImage& lhs, const C64DecodedRGBAImage& rhs) {
        return lhs.width_ == rhs.width_ && lhs.height_ == rhs.height_ && lhs.alphaMode_ == rhs.alphaMode_
            && (lhs.rgba_ == rhs.rgba_ || *lhs.rgba_ == *rhs.rgba_);
    }

private:
    int width_;
    int height_;
    std::shared_ptr<const std::vector<std::uint8_t>> rgba_;
    C64RGBAAlphaMode alphaMode_;
};

// MARK: PNG metadata

enum class C64PNGColorType : std::uint8_t {
    grayscale = 0,
    rgb = 2,
    indexed = 3,
    grayscaleAlpha = 4,
    rgba = 6,
};

enum class C64PNGCanonicalPaletteLayout {
    /// Sixteen canonical entries; their alpha still needs checking.
    sixteenColors,
    /// Sixteen opaque canonical entries and a transparent entry 16.
    sixteenColorsAndTransparency,
};

/// What a PNG declares, independent of its decoded pixels. Reading checks the chunk structure and the checksums of
/// IHDR, PLTE, tRNS, and IEND; it does not decompress the image data.
struct C64PNGMetadata {
    /// IHDR's size.
    int width = 0;
    int height = 0;
    std::uint8_t bitDepth = 0;
    C64PNGColorType colorType = C64PNGColorType::rgba;
    /// PNG's interlace method, 0 or 1, unrelated to alternating C64 display phases.
    std::uint8_t interlaceMethod = 0;
    /// Every declared entry in file order, used or not.
    std::optional<std::vector<C64RGBColor>> palette;
    /// tRNS's bytes; RGB and grayscale transparency keys are not palette alpha.
    std::optional<std::vector<std::uint8_t>> transparencyBytes;

    bool isIndexed() const { return colorType == C64PNGColorType::indexed; }
    /// Each palette entry's alpha, opaque where tRNS stops; nothing for a picture that is not indexed.
    std::optional<std::vector<std::uint8_t>> indexedPaletteAlpha() const;
    bool hasPartialPaletteTransparency() const;
    /// Whether the palette is the canonical one. A declaration does not prove the pixels or their alpha valid.
    std::optional<C64PNGCanonicalPaletteLayout> canonicalPaletteLayout() const;
    bool declaresCanonicalC64Palette() const { return canonicalPaletteLayout().has_value(); }

    /// Reads a PNG's metadata. Throws `C64PNGMetadataError`.
    static C64PNGMetadata read(std::span<const std::uint8_t> data);

    friend bool operator==(const C64PNGMetadata&, const C64PNGMetadata&) = default;
};

// MARK: Proposals

/// How the initial assignments were found. Recognition names registered palettes; it says nothing of a picture's
/// origin.
struct C64SourcePaletteRecognition {
    enum class Kind {
        canonical,
        known,
        inferred,
    };

    Kind kind = Kind::inferred;
    /// The IDs and aliases of every known palette that covers the colors and agrees on their indices, sorted.
    std::vector<std::string> paletteIDs;

    bool isRecognized() const { return kind != Kind::inferred; }

    friend bool operator==(const C64SourcePaletteRecognition&, const C64SourcePaletteRecognition&) = default;
};

/// A picture's colors and the C64 index proposed for each.
struct C64PaletteMappingProposal {
    /// The picture, with `transparentPixelMask` marking its fully transparent pixels, which take no index of their own.
    C64PaletteMappingProposal(C64DecodedRGBAImage image, std::vector<C64RGBColor> sourceColors,
                              std::vector<C64SourceColorMapping> proposedMappings,
                              std::optional<std::vector<bool>> transparentPixelMask = std::nullopt);

    C64DecodedRGBAImage image;
    std::vector<C64RGBColor> sourceColors;
    std::vector<C64SourceColorMapping> proposedMappings;
    /// `true` marks a fully transparent source pixel, kept outside the index plane.
    std::vector<bool> transparentPixelMask;

    int width() const { return image.width(); }
    int height() const { return image.height(); }
    bool hasTransparency() const;
    /// The canonical colors of the proposed indices in source-color order, then the unused ones in index order.
    std::vector<C64RGBColor> proposedTargetPalette() const;
    /// The farthest the proposal moves a source color: the CIEDE2000 distance from a source color to its index's color
    /// in the nearer of the two palettes proposals match against, Pepto's and the canonical one.
    double largestProposedColorDistance() const;
    /// Whether each source color is within `C64ImageImportAnalyzer::c64ColorTolerance` of the color the proposal maps
    /// it to. A picture whose colors are not is better shown in its own colors than remapped.
    bool hasC64Colors() const;

    C64IndexedImage acceptedImage() const;
    /// Applies `mappings` exactly; a missing, repeated, or invalid assignment throws `C64ImportError`.
    C64IndexedImage indexedImage(const std::vector<C64SourceColorMapping>& mappings) const;

    friend bool operator==(const C64PaletteMappingProposal&, const C64PaletteMappingProposal&) = default;
};

namespace C64ImageImportAnalyzer {

inline constexpr int maximumSourceColors = 16;

/// The CIEDE2000 distance within which every proposed color must sit for a picture's colors to count as C64 colors.
/// Every palette in the known-palette catalog stays within 19.4 of the colors its indices map to, and black and white
/// or four evenly spaced grays within 4, while sixteen-color palettes of other machines, such as EGA, PICO-8, and the
/// ZX Spectrum, move some color by more than 31.
inline constexpr double c64ColorTolerance = 22.0;

/// The canonical colors' names in index order. Callers own capitalization and label formatting.
const std::array<const char*, 16>& canonicalColorNames();

/// Pepto's palette in index order, the known-palette catalog's `pepto-default` entry.
const std::array<C64RGBColor, 16>& peptoPalette();

/// A picture whose every visible color is canonical, as its indices, or its colors with a proposal.
using Analysis = std::variant<C64IndexedImage, C64PaletteMappingProposal>;

/// Analyzes straight-alpha RGBA of at most sixteen colors. Throws `C64ImportError`.
Analysis analyze(std::span<const std::uint8_t> rgba, int width, int height);

struct SourceColorScan {
    std::vector<C64RGBColor> colors;
    /// Whether the scan stopped after passing its limit, short of the picture's end.
    bool exceededLimit = false;
};

/// The visible colors in the order the pixels first present them. Throws `C64ImportError` for a pixel neither opaque
/// nor fully transparent, met before the scan stops, or for no visible pixel.
std::vector<C64RGBColor> sourceColors(std::span<const std::uint8_t> rgba);
/// As `sourceColors`, stopping once there are more than `limit` colors.
SourceColorScan scanSourceColors(std::span<const std::uint8_t> rgba, int limit);

/// Distinct indices for the colors: a known palette's when every color belongs to one, otherwise the assignment with
/// the least summed CIEDE2000 distance to Pepto's or the canonical palette, Pepto's on a tie.
std::vector<C64SourceColorMapping> proposedMappings(const std::vector<C64RGBColor>& sourceColors);
/// As `proposedMappings`, among `targetIndices`, which must be at least as many as the colors.
std::vector<C64SourceColorMapping> proposedMappings(const std::vector<C64RGBColor>& sourceColors,
                                                    const std::vector<std::uint8_t>& targetIndices);

/// The largest CIEDE2000 distance from a source color to its index's color in the nearer of the two references; an
/// index outside the palette is infinitely far.
double largestColorDistance(const std::vector<C64SourceColorMapping>& mappings);

} // namespace C64ImageImportAnalyzer

namespace C64SourcePaletteOrdering {

/// The colors in an indexed PNG's palette order: each palette entry takes the nearest unplaced color within squared RGB
/// distance 48, the earlier color on a tie, and colors no entry takes follow in their order. Without an indexed
/// palette the order is kept.
std::vector<C64RGBColor> orderedColors(const std::vector<C64RGBColor>& sourceColors,
                                       const std::optional<C64PNGMetadata>& metadata);

} // namespace C64SourcePaletteOrdering

// MARK: Preparing and accepting

enum class C64PreparedImageImportStatus {
    /// Every visible color is canonical.
    alreadyCanonical,
    needsMapping,
};

class C64PaletteMappingState;
struct C64AcceptedImageImport;

/// A picture ready for review: its pixels, metadata, colors, and proposal.
struct C64PreparedImageImport {
    C64DecodedRGBAImage sourceImage;
    std::optional<C64PNGMetadata> pngMetadata;
    std::vector<C64RGBColor> sourceColors;
    C64PreparedImageImportStatus status = C64PreparedImageImportStatus::needsMapping;
    C64PaletteMappingProposal mappingProposal;
    C64SourcePaletteRecognition sourcePaletteRecognition;

    int sourceColorCount() const { return static_cast<int>(sourceColors.size()); }
    /// Whether the colors are C64 colors: canonical, a known palette's, or each within the tolerance of the color the
    /// proposal maps it to.
    bool hasC64Colors() const { return sourcePaletteRecognition.isRecognized() || mappingProposal.hasC64Colors(); }
    const std::vector<bool>& transparentPixelMask() const { return mappingProposal.transparentPixelMask; }
    bool hasTransparency() const { return mappingProposal.hasTransparency(); }
    /// The indices of a picture already in canonical colors.
    std::optional<C64IndexedImage> canonicalImage() const;

    C64PaletteMappingState makeMappingState() const;
    C64AcceptedImageImport accept() const;
    C64AcceptedImageImport accept(const C64PaletteMappingState& state) const;
    /// Applies `mappings` exactly; a missing or invalid assignment throws `C64ImportError` rather than choosing one.
    C64AcceptedImageImport accept(const std::vector<C64SourceColorMapping>& mappings) const;

    friend bool operator==(const C64PreparedImageImport&, const C64PreparedImageImport&) = default;
};

/// An accepted import: the index plane and transparency mask that previews, indexed export, and display share.
struct C64AcceptedImageImport {
    C64PreparedImageImport preparedImport;
    /// The accepted mappings in source-color order.
    std::vector<C64SourceColorMapping> acceptedMappings;
    C64IndexedImage indexedImage;
    /// False when the accepted indices differ from the proposal.
    bool usesProposedMapping = true;

    const C64DecodedRGBAImage& sourceImage() const { return preparedImport.sourceImage; }
    const std::vector<C64RGBColor>& sourceColors() const { return preparedImport.sourceColors; }
    const std::vector<bool>& transparentPixelMask() const { return preparedImport.transparentPixelMask(); }
    bool hasTransparency() const { return preparedImport.hasTransparency(); }
    /// The visible colors' indices, sorted; transparent pixels' index 0 does not count.
    std::vector<std::uint8_t> usedCanonicalIndices() const;
    std::vector<std::uint8_t> unusedCanonicalIndices() const;
    /// The canonical colors with binary alpha, premultiplied, so transparent pixels are all zero.
    C64DecodedRGBAImage canonicalPreview() const;
    /// The indices as an indexed PNG with binary transparency; see `C64IndexedPNGEncoder`.
    std::vector<std::uint8_t> indexedPNGData(const std::array<C64RGBColor, 16>& palette = canonicalPalette()) const;

    friend bool operator==(const C64AcceptedImageImport&, const C64AcceptedImageImport&) = default;
};

/// Editable assignments of source colors to indices. The source order is fixed; the unused indices keep the order
/// that swapping shows them in.
class C64PaletteMappingState {
public:
    /// Throws `C64ImportError` for no colors, more than sixteen, a repeated color, or invalid mappings.
    C64PaletteMappingState(std::vector<C64RGBColor> sourceColors, const std::vector<C64SourceColorMapping>& mappings);

    const std::vector<C64RGBColor>& sourceColors() const { return sourceColors_; }
    std::vector<C64SourceColorMapping> mappings() const;
    std::vector<std::uint8_t> usedTargetIndices() const;
    /// The unused indices in their presentation order.
    const std::vector<std::uint8_t>& unusedTargetIndices() const { return unused_; }
    /// The assigned indices in source order, then the unused ones.
    std::vector<std::uint8_t> targetPaletteIndices() const;
    std::vector<C64RGBColor> targetPalette() const;

    std::optional<std::uint8_t> targetIndex(C64RGBColor sourceColor) const;
    std::optional<C64RGBColor> sourceColor(std::uint8_t targetIndex) const;

    /// Moves a color to an index: an assigned index swaps the two colors' indices, and an unused one takes the
    /// color's place among the unused indices.
    void assign(C64RGBColor sourceColor, std::uint8_t targetIndex);
    void swap(C64RGBColor first, C64RGBColor second);
    /// Validates the whole replacement before changing anything. Indices still unused keep their order, and indices
    /// it releases follow in source order.
    void replaceMappings(const std::vector<C64SourceColorMapping>& mappings);
    void resetToInitialMappings();

    friend bool operator==(const C64PaletteMappingState&, const C64PaletteMappingState&) = default;

private:
    std::size_t sourceIndex(C64RGBColor color) const;

    std::vector<C64RGBColor> sourceColors_;
    std::vector<std::uint8_t> targets_;
    std::vector<std::uint8_t> unused_;
    std::vector<std::uint8_t> initialTargets_;
    std::vector<std::uint8_t> initialUnused_;
};

namespace C64ImageImportPreparation {

/// Prepares decoded pixels, with a PNG's metadata when there is one, which orders the colors by its palette and can
/// recognize a known palette through it. Counting colors stops after `diagnosticColorLimit`, at least sixteen. Throws
/// `C64ImportError`, or `CRTImageError` past `limits`.
C64PreparedImageImport prepare(const C64DecodedRGBAImage& image, const std::optional<C64PNGMetadata>& metadata = {},
                               int diagnosticColorLimit = 256, const CRTImageLimits& limits = {});

/// Reads a PNG's metadata, decodes its stored values without color management, and prepares it.
C64PreparedImageImport prepare(std::span<const std::uint8_t> data, int diagnosticColorLimit = 256,
                               const CRTImageLimits& limits = {});

/// Prepares a PNG as C64 art, or returns nothing for a picture that is not: one with more than sixteen colors or
/// partial transparency, or one whose colors are not C64 colors. Other failures throw.
std::optional<C64PreparedImageImport> prepareC64Art(std::span<const std::uint8_t> data,
                                                    const CRTImageLimits& limits = {});

} // namespace C64ImageImportPreparation

namespace C64IndexedPNGEncoder {

/// An indexed PNG whose palette entries are the C64 indices, four bits per pixel. The palette defaults to the
/// canonical colors, which import recognizes.
std::vector<std::uint8_t> encode(const C64IndexedImage& image,
                                 const std::array<C64RGBColor, 16>& palette = canonicalPalette());

/// As `encode`, with a seventeenth, transparent palette entry for the pixels `transparentPixels` marks, at eight bits
/// per pixel, when any is.
std::vector<std::uint8_t> encode(const C64IndexedImage& image, const std::vector<bool>& transparentPixels,
                                 const std::array<C64RGBColor, 16>& palette = canonicalPalette());

} // namespace C64IndexedPNGEncoder

// MARK: Related phases

enum class C64PhaseRole {
    phaseA,
    phaseB,
};

struct C64AcceptedRelatedPhases;

/// Two phases of one picture, which alternate columns, and the intent they reconstruct.
struct C64PreparedRelatedPhases {
    C64PreparedImageImport phaseA;
    C64PreparedImageImport phaseB;
    C64PreparedImageImport intent;
    C64PhaseRole evenColumnPhase = C64PhaseRole::phaseB;
    /// The colors only the phases show, in RGB order.
    std::vector<C64RGBColor> phaseOnlyColors;
    /// The full shared proposal of matching palettes.
    std::optional<std::vector<C64SourceColorMapping>> matchingPaletteMappings;

    C64AcceptedRelatedPhases accept() const;
    /// Accepts the intent through `state` and places the phase-only colors on unused indices, never on the intent's.
    C64AcceptedRelatedPhases accept(const C64PaletteMappingState& state) const;
};

/// The intent and both phases accepted with one mapping of every source color.
struct C64AcceptedRelatedPhases {
    C64AcceptedImageImport intent;
    C64AcceptedImageImport phaseA;
    C64AcceptedImageImport phaseB;
    C64PhaseRole evenColumnPhase = C64PhaseRole::phaseB;
    std::vector<C64SourceColorMapping> sharedMappings;
    std::vector<C64SourceColorMapping> phaseOnlyMappings;
};

namespace C64RelatedPhasePreparation {

/// Which phase holds the even columns, 0 for the first: the one whose even-column pairs match more often, by at least
/// 0.02, or nothing when that is unclear or the sizes differ.
std::optional<int> evenColumnPhaseIndex(const C64DecodedRGBAImage& first, const C64DecodedRGBAImage& second);
/// The share of even-column pairs of equal pixels, all four bytes, less the share of odd-column ones; nothing below
/// three columns.
std::optional<double> evenColumnPairingBias(const C64DecodedRGBAImage& image);
/// The intent: even columns from one phase, odd columns from the other. Throws `C64ImportError`.
C64DecodedRGBAImage reconstructIntent(const C64DecodedRGBAImage& evenColumns, const C64DecodedRGBAImage& oddColumns,
                                      const CRTImageLimits& limits = {});

/// Prepares two phases and their intent. Throws `C64ImportError` when they cannot share sixteen indices.
C64PreparedRelatedPhases prepare(const C64PreparedImageImport& phaseA, const C64PreparedImageImport& phaseB,
                                 C64PhaseRole evenColumnPhase = C64PhaseRole::phaseB,
                                 const CRTImageLimits& limits = {});
/// As `prepare` for phases with the same visible colors, which share one proposal of the full palette.
C64PreparedRelatedPhases prepareMatchingPalettes(const C64PreparedImageImport& phaseA,
                                                 const C64PreparedImageImport& phaseB,
                                                 C64PhaseRole evenColumnPhase = C64PhaseRole::phaseB,
                                                 const CRTImageLimits& limits = {});

} // namespace C64RelatedPhasePreparation

} // namespace crtdisplaykit
