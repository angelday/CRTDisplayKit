#include "C64ImportInternal.hpp"

#include "Core/PNGInternal.hpp"

#include <algorithm>

namespace crtdisplaykit {

using namespace c64import;

// MARK: Decoded pictures

C64DecodedRGBAImage::C64DecodedRGBAImage(int width, int height, std::vector<std::uint8_t> rgba,
                                         C64RGBAAlphaMode alphaMode)
    : width_(width), height_(height), alphaMode_(alphaMode) {
    if (width <= 0 || height <= 0) {
        throw C64ImportError(C64ImportError::Kind::invalidDimensions,
                             "invalid dimensions " + std::to_string(width) + "x" + std::to_string(height));
    }
    std::size_t count = CRTImageLimits::byteCount(width, height);
    if (rgba.size() != count) {
        throw C64ImportError(C64ImportError::Kind::invalidRGBACount,
                             "expected " + std::to_string(count) + " RGBA bytes, got " + std::to_string(rgba.size()));
    }
    if (alphaMode == C64RGBAAlphaMode::premultiplied) {
        for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
            std::uint8_t alpha = rgba[offset + 3];
            if (rgba[offset] > alpha || rgba[offset + 1] > alpha || rgba[offset + 2] > alpha) {
                throw C64ImportError(C64ImportError::Kind::invalidPremultipliedPixel,
                                     "color above alpha at byte " + std::to_string(offset),
                                     static_cast<int>(offset));
            }
        }
    }
    rgba_ = std::make_shared<const std::vector<std::uint8_t>>(std::move(rgba));
}

// MARK: Preparing

std::optional<C64IndexedImage> C64PreparedImageImport::canonicalImage() const {
    if (status != C64PreparedImageImportStatus::alreadyCanonical) {
        return std::nullopt;
    }
    return mappingProposal.acceptedImage();
}

C64PaletteMappingState C64PreparedImageImport::makeMappingState() const {
    return C64PaletteMappingState(sourceColors, mappingProposal.proposedMappings);
}

C64AcceptedImageImport C64PreparedImageImport::accept() const {
    return accept(mappingProposal.proposedMappings);
}

C64AcceptedImageImport C64PreparedImageImport::accept(const C64PaletteMappingState& state) const {
    return accept(state.mappings());
}

C64AcceptedImageImport C64PreparedImageImport::accept(const std::vector<C64SourceColorMapping>& mappings) const {
    C64IndexedImage image = mappingProposal.indexedImage(mappings);
    std::vector<C64SourceColorMapping> ordered;
    for (C64RGBColor color : sourceColors) {
        for (const C64SourceColorMapping& mapping : mappings) {
            if (mapping.sourceColor == color) {
                ordered.push_back(mapping);
                break;
            }
        }
    }
    bool proposed = ordered == mappingProposal.proposedMappings;
    return C64AcceptedImageImport{*this, std::move(ordered), std::move(image), proposed};
}

std::vector<std::uint8_t> C64AcceptedImageImport::usedCanonicalIndices() const {
    std::vector<std::uint8_t> used;
    for (const C64SourceColorMapping& mapping : acceptedMappings) {
        used.push_back(mapping.targetIndex);
    }
    std::sort(used.begin(), used.end());
    return used;
}

std::vector<std::uint8_t> C64AcceptedImageImport::unusedCanonicalIndices() const {
    std::vector<std::uint8_t> used = usedCanonicalIndices();
    std::vector<std::uint8_t> unused;
    for (std::uint8_t index = 0; index < 16; ++index) {
        if (std::find(used.begin(), used.end(), index) == used.end()) {
            unused.push_back(index);
        }
    }
    return unused;
}

C64DecodedRGBAImage C64AcceptedImageImport::canonicalPreview() const {
    const auto& palette = canonicalPalette();
    const std::vector<bool>& mask = transparentPixelMask();
    std::vector<std::uint8_t> rgba(indexedImage.indices.size() * 4, 0);
    for (std::size_t pixel = 0; pixel < indexedImage.indices.size(); ++pixel) {
        if (mask[pixel]) {
            continue;
        }
        const C64RGBColor& color = palette[indexedImage.indices[pixel]];
        rgba[pixel * 4] = color.r;
        rgba[pixel * 4 + 1] = color.g;
        rgba[pixel * 4 + 2] = color.b;
        rgba[pixel * 4 + 3] = 255;
    }
    return C64DecodedRGBAImage(indexedImage.width, indexedImage.height, std::move(rgba),
                               C64RGBAAlphaMode::premultiplied);
}

std::vector<std::uint8_t> C64AcceptedImageImport::indexedPNGData(const std::array<C64RGBColor, 16>& palette) const {
    return C64IndexedPNGEncoder::encode(indexedImage, transparentPixelMask(), palette);
}

namespace C64ImageImportPreparation {

C64PreparedImageImport prepare(const C64DecodedRGBAImage& image, const std::optional<C64PNGMetadata>& metadata,
                               int diagnosticColorLimit, const CRTImageLimits& limits) {
    limits.validate(image.width(), image.height());
    if (diagnosticColorLimit < C64ImageImportAnalyzer::maximumSourceColors) {
        throw C64ImportError(C64ImportError::Kind::invalidDiagnosticColorLimit,
                             "diagnostic color limit " + std::to_string(diagnosticColorLimit) + " below sixteen",
                             diagnosticColorLimit);
    }
    C64ImageImportAnalyzer::SourceColorScan scan =
        C64ImageImportAnalyzer::scanSourceColors(image.rgba(), diagnosticColorLimit);
    if (scan.exceededLimit) {
        throw C64ImportError(C64ImportError::Kind::tooManyColors,
                             "more than " + std::to_string(diagnosticColorLimit) + " colors", diagnosticColorLimit,
                             {}, true);
    }
    if (scan.colors.size() > static_cast<std::size_t>(C64ImageImportAnalyzer::maximumSourceColors)) {
        throw C64ImportError(C64ImportError::Kind::tooManyColors,
                             std::to_string(scan.colors.size()) + " colors, more than sixteen",
                             static_cast<int>(scan.colors.size()));
    }
    std::vector<C64RGBColor> ordered = C64SourcePaletteOrdering::orderedColors(scan.colors, metadata);
    const auto& canonical = canonicalPalette();
    auto canonicalIndex = [&](C64RGBColor color) -> std::optional<std::uint8_t> {
        auto found = std::find(canonical.begin(), canonical.end(), color);
        if (found == canonical.end()) {
            return std::nullopt;
        }
        return static_cast<std::uint8_t>(found - canonical.begin());
    };
    bool isCanonical = std::all_of(ordered.begin(), ordered.end(), [&](C64RGBColor color) {
        return canonicalIndex(color).has_value();
    });

    C64SourcePaletteRecognition recognition;
    std::vector<C64SourceColorMapping> mappings;
    if (isCanonical) {
        recognition.kind = C64SourcePaletteRecognition::Kind::canonical;
        for (C64RGBColor color : ordered) {
            mappings.push_back({color, *canonicalIndex(color)});
        }
    } else {
        std::vector<std::uint8_t> all(16);
        for (std::uint8_t i = 0; i < 16; ++i) {
            all[i] = i;
        }
        std::optional<KnownPaletteMatch> known = knownPaletteMatch(ordered, metadata);
        if (!known) {
            known = knownPaletteMatch(ordered, all);
        }
        if (known) {
            recognition.kind = C64SourcePaletteRecognition::Kind::known;
            recognition.paletteIDs = known->paletteIDs;
            mappings = std::move(known->mappings);
        } else {
            mappings = C64ImageImportAnalyzer::proposedMappings(ordered);
        }
    }
    C64PaletteMappingProposal proposal(image, ordered, std::move(mappings));
    C64PreparedImageImport prepared{image,
                                    metadata,
                                    std::move(ordered),
                                    isCanonical ? C64PreparedImageImportStatus::alreadyCanonical
                                                : C64PreparedImageImportStatus::needsMapping,
                                    std::move(proposal),
                                    std::move(recognition)};
    return prepared;
}

C64PreparedImageImport prepare(std::span<const std::uint8_t> data, int diagnosticColorLimit,
                               const CRTImageLimits& limits) {
    if (diagnosticColorLimit < C64ImageImportAnalyzer::maximumSourceColors) {
        throw C64ImportError(C64ImportError::Kind::invalidDiagnosticColorLimit,
                             "diagnostic color limit " + std::to_string(diagnosticColorLimit) + " below sixteen",
                             diagnosticColorLimit);
    }
    limits.validate(1, 1);
    static constexpr std::uint8_t signature[8] = {137, 80, 78, 71, 13, 10, 26, 10};
    std::optional<C64PNGMetadata> metadata;
    if (data.size() >= 8 && std::equal(std::begin(signature), std::end(signature), data.begin())) {
        try {
            metadata = C64PNGMetadata::read(data);
        } catch (const C64PNGMetadataError& error) {
            throw C64ImportError(error);
        }
        limits.validate(metadata->width, metadata->height);
    }
    png::DecodedPNG decoded;
    try {
        decoded = png::decode(data, limits);
    } catch (const CRTImageError& error) {
        if (error.kind() != CRTImageError::Kind::unreadableImage) {
            throw;
        }
        throw C64ImportError(C64ImportError::Kind::unreadableImage, error.what());
    }
    C64DecodedRGBAImage image(decoded.width, decoded.height, std::move(decoded.rgba), C64RGBAAlphaMode::premultiplied);
    return prepare(image, metadata, diagnosticColorLimit, limits);
}

std::optional<C64PreparedImageImport> prepareC64Art(std::span<const std::uint8_t> data, const CRTImageLimits& limits) {
    try {
        C64PreparedImageImport prepared = prepare(data, 256, limits);
        if (!prepared.hasC64Colors()) {
            return std::nullopt;
        }
        return prepared;
    } catch (const C64ImportError& error) {
        if (error.kind() == C64ImportError::Kind::tooManyColors
            || error.kind() == C64ImportError::Kind::partiallyTransparentPixel) {
            return std::nullopt;
        }
        throw;
    }
}

} // namespace C64ImageImportPreparation

// MARK: Editing

C64PaletteMappingState::C64PaletteMappingState(std::vector<C64RGBColor> sourceColors,
                                               const std::vector<C64SourceColorMapping>& mappings) {
    if (sourceColors.empty()) {
        throw C64ImportError(C64ImportError::Kind::noVisiblePixels, "no source colors");
    }
    if (sourceColors.size() > static_cast<std::size_t>(C64ImageImportAnalyzer::maximumSourceColors)) {
        throw C64ImportError(C64ImportError::Kind::tooManyColors,
                             std::to_string(sourceColors.size()) + " colors, more than sixteen",
                             static_cast<int>(sourceColors.size()));
    }
    std::unordered_set<std::uint32_t> seen;
    for (C64RGBColor color : sourceColors) {
        if (!seen.insert(key(color)).second) {
            throw C64ImportError(C64ImportError::Kind::duplicateSourceColor, "source color " + hex(color) + " repeated",
                                 0, color);
        }
    }
    std::unordered_map<std::uint32_t, std::uint8_t> validated = validatedMappingDictionary(sourceColors, mappings);
    for (C64RGBColor color : sourceColors) {
        targets_.push_back(validated.at(key(color)));
    }
    for (std::uint8_t index = 0; index < 16; ++index) {
        if (std::find(targets_.begin(), targets_.end(), index) == targets_.end()) {
            unused_.push_back(index);
        }
    }
    sourceColors_ = std::move(sourceColors);
    initialTargets_ = targets_;
    initialUnused_ = unused_;
}

std::vector<C64SourceColorMapping> C64PaletteMappingState::mappings() const {
    std::vector<C64SourceColorMapping> result;
    for (std::size_t i = 0; i < sourceColors_.size(); ++i) {
        result.push_back({sourceColors_[i], targets_[i]});
    }
    return result;
}

std::vector<std::uint8_t> C64PaletteMappingState::usedTargetIndices() const {
    std::vector<std::uint8_t> used = targets_;
    std::sort(used.begin(), used.end());
    return used;
}

std::vector<std::uint8_t> C64PaletteMappingState::targetPaletteIndices() const {
    std::vector<std::uint8_t> indices = targets_;
    indices.insert(indices.end(), unused_.begin(), unused_.end());
    return indices;
}

std::vector<C64RGBColor> C64PaletteMappingState::targetPalette() const {
    std::vector<C64RGBColor> palette;
    for (std::uint8_t index : targetPaletteIndices()) {
        palette.push_back(canonicalPalette()[index]);
    }
    return palette;
}

std::optional<std::uint8_t> C64PaletteMappingState::targetIndex(C64RGBColor sourceColor) const {
    auto found = std::find(sourceColors_.begin(), sourceColors_.end(), sourceColor);
    if (found == sourceColors_.end()) {
        return std::nullopt;
    }
    return targets_[found - sourceColors_.begin()];
}

std::optional<C64RGBColor> C64PaletteMappingState::sourceColor(std::uint8_t targetIndex) const {
    auto found = std::find(targets_.begin(), targets_.end(), targetIndex);
    if (found == targets_.end()) {
        return std::nullopt;
    }
    return sourceColors_[found - targets_.begin()];
}

void C64PaletteMappingState::assign(C64RGBColor sourceColor, std::uint8_t targetIndex) {
    if (targetIndex >= 16) {
        throw C64ImportError(C64ImportError::Kind::invalidTargetIndex,
                             "invalid target index " + std::to_string(targetIndex), targetIndex);
    }
    std::size_t source = sourceIndex(sourceColor);
    if (targets_[source] == targetIndex) {
        return;
    }
    auto occupied = std::find(targets_.begin(), targets_.end(), targetIndex);
    if (occupied != targets_.end()) {
        std::swap(targets_[source], *occupied);
    } else {
        // Every index is either assigned or unused.
        auto slot = std::find(unused_.begin(), unused_.end(), targetIndex);
        std::uint8_t released = targets_[source];
        targets_[source] = targetIndex;
        *slot = released;
    }
}

void C64PaletteMappingState::swap(C64RGBColor first, C64RGBColor second) {
    std::size_t a = sourceIndex(first);
    std::size_t b = sourceIndex(second);
    std::swap(targets_[a], targets_[b]);
}

void C64PaletteMappingState::replaceMappings(const std::vector<C64SourceColorMapping>& mappings) {
    std::unordered_map<std::uint32_t, std::uint8_t> validated = validatedMappingDictionary(sourceColors_, mappings);
    std::vector<std::uint8_t> replacement;
    for (C64RGBColor color : sourceColors_) {
        replacement.push_back(validated.at(key(color)));
    }
    auto used = [&](std::uint8_t index) {
        return std::find(replacement.begin(), replacement.end(), index) != replacement.end();
    };
    std::vector<std::uint8_t> unused;
    for (std::uint8_t index : unused_) {
        if (!used(index)) {
            unused.push_back(index);
        }
    }
    for (std::uint8_t index : targets_) {
        if (!used(index)) {
            unused.push_back(index);
        }
    }
    targets_ = std::move(replacement);
    unused_ = std::move(unused);
}

void C64PaletteMappingState::resetToInitialMappings() {
    targets_ = initialTargets_;
    unused_ = initialUnused_;
}

std::size_t C64PaletteMappingState::sourceIndex(C64RGBColor color) const {
    auto found = std::find(sourceColors_.begin(), sourceColors_.end(), color);
    if (found == sourceColors_.end()) {
        throw C64ImportError(C64ImportError::Kind::missingSourceColor, "no source color " + hex(color), 0, color);
    }
    return static_cast<std::size_t>(found - sourceColors_.begin());
}

} // namespace crtdisplaykit
