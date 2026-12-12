#include "C64ImportInternal.hpp"

#include <algorithm>
#include <cmath>
#include <tuple>

namespace crtdisplaykit {

using namespace c64import;

namespace {

bool rgbOrder(C64RGBColor lhs, C64RGBColor rhs) {
    return std::tie(lhs.r, lhs.g, lhs.b) < std::tie(rhs.r, rhs.g, rhs.b);
}

std::vector<C64RGBColor> sortedUnique(std::vector<C64RGBColor> colors) {
    std::sort(colors.begin(), colors.end(), rgbOrder);
    colors.erase(std::unique(colors.begin(), colors.end()), colors.end());
    return colors;
}

} // namespace

namespace C64RelatedPhasePreparation {

std::optional<double> evenColumnPairingBias(const C64DecodedRGBAImage& image) {
    if (image.width() < 3) {
        return std::nullopt;
    }
    const std::vector<std::uint8_t>& rgba = image.rgba();
    long long evenMatches = 0;
    long long evenPairs = 0;
    long long oddMatches = 0;
    long long oddPairs = 0;
    for (int y = 0; y < image.height(); ++y) {
        for (int x = 0; x < image.width() - 1; ++x) {
            std::size_t left = (static_cast<std::size_t>(y) * image.width() + x) * 4;
            bool matches = std::equal(rgba.begin() + left, rgba.begin() + left + 4, rgba.begin() + left + 4);
            if (x % 2 == 0) {
                ++evenPairs;
                evenMatches += matches ? 1 : 0;
            } else {
                ++oddPairs;
                oddMatches += matches ? 1 : 0;
            }
        }
    }
    return static_cast<double>(evenMatches) / static_cast<double>(evenPairs)
        - static_cast<double>(oddMatches) / static_cast<double>(oddPairs);
}

std::optional<int> evenColumnPhaseIndex(const C64DecodedRGBAImage& first, const C64DecodedRGBAImage& second) {
    if (first.width() != second.width() || first.height() != second.height()
        || first.alphaMode() != second.alphaMode()) {
        return std::nullopt;
    }
    std::optional<double> firstBias = evenColumnPairingBias(first);
    std::optional<double> secondBias = evenColumnPairingBias(second);
    if (!firstBias || !secondBias) {
        return std::nullopt;
    }
    double difference = *firstBias - *secondBias;
    if (std::abs(difference) < 0.02) {
        return std::nullopt;
    }
    return difference > 0 ? 0 : 1;
}

C64DecodedRGBAImage reconstructIntent(const C64DecodedRGBAImage& evenColumns, const C64DecodedRGBAImage& oddColumns,
                                      const CRTImageLimits& limits) {
    if (evenColumns.width() != oddColumns.width() || evenColumns.height() != oddColumns.height()) {
        throw C64ImportError(C64ImportError::Kind::mismatchedDimensions, "the phases differ in size");
    }
    if (evenColumns.alphaMode() != oddColumns.alphaMode()) {
        throw C64ImportError(C64ImportError::Kind::incompatiblePixelFormat, "the phases differ in alpha mode");
    }
    limits.validate(evenColumns.width(), evenColumns.height());
    std::vector<std::uint8_t> pixels = evenColumns.rgba();
    const std::vector<std::uint8_t>& odd = oddColumns.rgba();
    for (int y = 0; y < evenColumns.height(); ++y) {
        for (int x = 1; x < evenColumns.width(); x += 2) {
            std::size_t offset = (static_cast<std::size_t>(y) * evenColumns.width() + x) * 4;
            std::copy(odd.begin() + offset, odd.begin() + offset + 4, pixels.begin() + offset);
        }
    }
    return C64DecodedRGBAImage(evenColumns.width(), evenColumns.height(), std::move(pixels), evenColumns.alphaMode());
}

C64PreparedRelatedPhases prepare(const C64PreparedImageImport& phaseA, const C64PreparedImageImport& phaseB,
                                 C64PhaseRole evenColumnPhase, const CRTImageLimits& limits) {
    const C64PreparedImageImport& even = evenColumnPhase == C64PhaseRole::phaseA ? phaseA : phaseB;
    const C64PreparedImageImport& odd = evenColumnPhase == C64PhaseRole::phaseA ? phaseB : phaseA;
    C64DecodedRGBAImage raster = reconstructIntent(even.sourceImage, odd.sourceImage, limits);
    std::vector<C64RGBColor> all = phaseA.sourceColors;
    all.insert(all.end(), phaseB.sourceColors.begin(), phaseB.sourceColors.end());
    all = sortedUnique(std::move(all));
    if (all.size() > static_cast<std::size_t>(C64ImageImportAnalyzer::maximumSourceColors)) {
        throw C64ImportError(C64ImportError::Kind::tooManyColors,
                             "the phases have " + std::to_string(all.size()) + " colors, more than sixteen",
                             static_cast<int>(all.size()));
    }
    C64PreparedImageImport intent = C64ImageImportPreparation::prepare(raster, std::nullopt, 256, limits);
    std::vector<C64RGBColor> phaseOnly;
    for (C64RGBColor color : all) {
        if (std::find(intent.sourceColors.begin(), intent.sourceColors.end(), color) == intent.sourceColors.end()) {
            phaseOnly.push_back(color);
        }
    }
    return C64PreparedRelatedPhases{phaseA, phaseB, std::move(intent), evenColumnPhase, std::move(phaseOnly),
                                    std::nullopt};
}

C64PreparedRelatedPhases prepareMatchingPalettes(const C64PreparedImageImport& phaseA,
                                                 const C64PreparedImageImport& phaseB, C64PhaseRole evenColumnPhase,
                                                 const CRTImageLimits& limits) {
    if (phaseA.sourceImage.width() != phaseB.sourceImage.width()
        || phaseA.sourceImage.height() != phaseB.sourceImage.height()) {
        throw C64ImportError(C64ImportError::Kind::mismatchedDimensions, "the phases differ in size");
    }
    if (phaseA.sourceImage.alphaMode() != phaseB.sourceImage.alphaMode()) {
        throw C64ImportError(C64ImportError::Kind::incompatiblePixelFormat, "the phases differ in alpha mode");
    }
    std::vector<C64RGBColor> colors = sortedUnique(phaseA.sourceColors);
    if (colors != sortedUnique(phaseB.sourceColors)) {
        throw C64ImportError(C64ImportError::Kind::mismatchedPalettes, "the phases' colors differ");
    }
    C64PreparedRelatedPhases pair = prepare(phaseA, phaseB, evenColumnPhase, limits);

    // One proposal for the full shared palette, including colors the intent drops.
    std::vector<std::uint8_t> rgba;
    for (C64RGBColor color : colors) {
        rgba.insert(rgba.end(), {color.r, color.g, color.b, 255});
    }
    C64DecodedRGBAImage swatch(static_cast<int>(colors.size()), 1, std::move(rgba), phaseA.sourceImage.alphaMode());
    // An indexed PNG's palette can recognize what raw RGB cannot.
    std::optional<C64PNGMetadata> metadata;
    if (phaseA.sourcePaletteRecognition.kind == C64SourcePaletteRecognition::Kind::known) {
        metadata = phaseA.pngMetadata;
    } else if (phaseB.sourcePaletteRecognition.kind == C64SourcePaletteRecognition::Kind::known) {
        metadata = phaseB.pngMetadata;
    }
    C64PreparedImageImport shared = C64ImageImportPreparation::prepare(swatch, metadata);
    const std::vector<C64SourceColorMapping>& sharedMappings = shared.mappingProposal.proposedMappings;
    auto target = [&](C64RGBColor color) {
        for (const C64SourceColorMapping& mapping : sharedMappings) {
            if (mapping.sourceColor == color) {
                return mapping.targetIndex;
            }
        }
        throw C64ImportError(C64ImportError::Kind::missingSourceColor, "no mapping for " + hex(color), 0, color);
    };
    std::vector<C64SourceColorMapping> mappings;
    for (C64RGBColor color : pair.intent.sourceColors) {
        mappings.push_back({color, target(color)});
    }

    // The intent keeps its pixels and metadata and takes its proposal from the shared palette.
    C64PreparedImageImport& intent = pair.intent;
    intent.mappingProposal = C64PaletteMappingProposal(intent.sourceImage, intent.sourceColors, mappings,
                                                       intent.mappingProposal.transparentPixelMask);
    intent.mappingProposal.indexedImage(mappings);
    intent.sourcePaletteRecognition = shared.sourcePaletteRecognition;
    pair.matchingPaletteMappings = sharedMappings;
    return pair;
}

} // namespace C64RelatedPhasePreparation

C64AcceptedRelatedPhases C64PreparedRelatedPhases::accept() const {
    return accept(intent.makeMappingState());
}

C64AcceptedRelatedPhases C64PreparedRelatedPhases::accept(const C64PaletteMappingState& state) const {
    C64AcceptedImageImport acceptedIntent = intent.accept(state);
    std::vector<std::uint8_t> unused = acceptedIntent.unusedCanonicalIndices();
    auto isUnused = [&](std::uint8_t index) { return std::find(unused.begin(), unused.end(), index) != unused.end(); };

    // The matching palette's own choices for the phase-only colors when they are all still free.
    std::vector<C64SourceColorMapping> extra;
    bool preferred = false;
    if (matchingPaletteMappings) {
        for (const C64SourceColorMapping& mapping : *matchingPaletteMappings) {
            if (std::find(phaseOnlyColors.begin(), phaseOnlyColors.end(), mapping.sourceColor)
                != phaseOnlyColors.end()) {
                extra.push_back(mapping);
            }
        }
        preferred = std::all_of(extra.begin(), extra.end(),
                                [&](const C64SourceColorMapping& mapping) { return isUnused(mapping.targetIndex); });
    }
    if (!preferred) {
        extra = C64ImageImportAnalyzer::proposedMappings(phaseOnlyColors, unused);
    }
    std::vector<C64SourceColorMapping> shared = acceptedIntent.acceptedMappings;
    shared.insert(shared.end(), extra.begin(), extra.end());

    auto acceptPhase = [&](const C64PreparedImageImport& phase) {
        std::vector<C64SourceColorMapping> mappings;
        for (C64RGBColor color : phase.sourceColors) {
            for (const C64SourceColorMapping& mapping : shared) {
                if (mapping.sourceColor == color) {
                    mappings.push_back(mapping);
                    break;
                }
            }
        }
        return phase.accept(mappings);
    };
    C64AcceptedImageImport acceptedA = acceptPhase(phaseA);
    C64AcceptedImageImport acceptedB = acceptPhase(phaseB);
    return C64AcceptedRelatedPhases{std::move(acceptedIntent), std::move(acceptedA), std::move(acceptedB),
                                    evenColumnPhase, std::move(shared), std::move(extra)};
}

} // namespace crtdisplaykit
