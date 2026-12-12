#include "C64ImportInternal.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <limits>
#include <stdexcept>

namespace crtdisplaykit {

// MARK: Errors

namespace {

const char* metadataErrorName(C64PNGMetadataError::Kind kind) {
    switch (kind) {
    case C64PNGMetadataError::Kind::invalidSignature: return "invalid PNG signature";
    case C64PNGMetadataError::Kind::truncatedChunk: return "truncated PNG chunk";
    case C64PNGMetadataError::Kind::invalidChunkType: return "invalid PNG chunk type";
    case C64PNGMetadataError::Kind::invalidChunkOrder: return "PNG chunk out of order";
    case C64PNGMetadataError::Kind::invalidChunkChecksum: return "PNG chunk checksum mismatch";
    case C64PNGMetadataError::Kind::invalidHeader: return "invalid PNG header";
    case C64PNGMetadataError::Kind::invalidPalette: return "invalid PNG palette";
    case C64PNGMetadataError::Kind::invalidTransparency: return "invalid PNG transparency";
    case C64PNGMetadataError::Kind::missingImageData: return "PNG without image data";
    case C64PNGMetadataError::Kind::missingEnd: return "PNG without IEND";
    case C64PNGMetadataError::Kind::unsupportedCriticalChunk: return "unsupported critical PNG chunk";
    }
    return "malformed PNG";
}

} // namespace

C64PNGMetadataError::C64PNGMetadataError(Kind kind, std::string chunk)
    : std::runtime_error(chunk.empty() ? std::string(metadataErrorName(kind))
                                       : std::string(metadataErrorName(kind)) + " " + chunk),
      kind_(kind), chunk_(std::move(chunk)) {}

C64ImportError::C64ImportError(Kind kind, const std::string& message, int value, C64RGBColor color,
                               bool exceedsLimit)
    : std::runtime_error(message), kind_(kind), value_(value), color_(color), exceedsLimit_(exceedsLimit) {}

C64ImportError::C64ImportError(const C64PNGMetadataError& error)
    : std::runtime_error(std::string("malformed PNG: ") + error.what()), kind_(Kind::malformedPNG), value_(0),
      color_{}, exceedsLimit_(false), pngError_(error) {}

namespace c64import {

std::string hex(C64RGBColor color) {
    char text[8];
    std::snprintf(text, sizeof(text), "%02x%02x%02x", color.r, color.g, color.b);
    return text;
}

// MARK: Known palettes

std::optional<KnownPaletteMatch> knownPaletteMatch(const std::vector<C64RGBColor>& colors,
                                                   const std::vector<std::uint8_t>& targetIndices) {
    if (colors.empty()) {
        return std::nullopt;
    }
    std::vector<std::string> ids;
    std::optional<std::vector<std::uint8_t>> agreed;
    for (const KnownPalette& palette : knownPalettes()) {
        auto index = [&](C64RGBColor color) -> std::optional<std::uint8_t> {
            for (const KnownPaletteEntry& entry : palette.mappings) {
                if (entry.color == color) {
                    return entry.index;
                }
            }
            return std::nullopt;
        };
        auto ambiguous = [&](C64RGBColor color) {
            return std::find(palette.ambiguousColors.begin(), palette.ambiguousColors.end(), color)
                != palette.ambiguousColors.end();
        };
        if (!std::all_of(colors.begin(), colors.end(),
                         [&](C64RGBColor color) { return index(color) || ambiguous(color); })) {
            continue;
        }
        if (std::any_of(colors.begin(), colors.end(), ambiguous)) {
            return std::nullopt;
        }
        std::vector<std::uint8_t> targets;
        for (C64RGBColor color : colors) {
            targets.push_back(*index(color));
        }
        std::vector<std::uint8_t> sorted = targets;
        std::sort(sorted.begin(), sorted.end());
        if (std::adjacent_find(sorted.begin(), sorted.end()) != sorted.end()) {
            return std::nullopt;
        }
        if (agreed && *agreed != targets) {
            return std::nullopt;
        }
        agreed = targets;
        ids.emplace_back(palette.id);
        ids.insert(ids.end(), palette.aliases.begin(), palette.aliases.end());
    }
    if (!agreed || !std::all_of(agreed->begin(), agreed->end(), [&](std::uint8_t target) {
            return std::find(targetIndices.begin(), targetIndices.end(), target) != targetIndices.end();
        })) {
        return std::nullopt;
    }
    KnownPaletteMatch match;
    for (std::size_t i = 0; i < colors.size(); ++i) {
        match.mappings.push_back({colors[i], (*agreed)[i]});
    }
    std::sort(ids.begin(), ids.end());
    match.paletteIDs = std::move(ids);
    return match;
}

std::optional<std::vector<C64RGBColor>> associateDeclaredColors(const std::vector<C64RGBColor>& colors,
                                                                const std::vector<C64RGBColor>& palette) {
    std::vector<C64RGBColor> unique;
    for (C64RGBColor entry : palette) {
        if (std::find(unique.begin(), unique.end(), entry) == unique.end()) {
            unique.push_back(entry);
        }
    }
    std::vector<C64RGBColor> selected;
    for (C64RGBColor color : colors) {
        std::optional<C64RGBColor> nearest;
        int minimum = std::numeric_limits<int>::max();
        bool tied = false;
        for (C64RGBColor entry : unique) {
            int red = color.r - entry.r;
            int green = color.g - entry.g;
            int blue = color.b - entry.b;
            int distance = red * red + green * green + blue * blue;
            if (distance < minimum) {
                nearest = entry;
                minimum = distance;
                tied = false;
            } else if (distance == minimum) {
                tied = true;
            }
        }
        if (!nearest || minimum > 48 || tied
            || std::find(selected.begin(), selected.end(), *nearest) != selected.end()) {
            return std::nullopt;
        }
        selected.push_back(*nearest);
    }
    return selected;
}

std::optional<KnownPaletteMatch> knownPaletteMatch(const std::vector<C64RGBColor>& colors,
                                                   const std::optional<C64PNGMetadata>& metadata) {
    if (!metadata || !metadata->isIndexed() || !metadata->palette) {
        return std::nullopt;
    }
    std::optional<std::vector<C64RGBColor>> declared = associateDeclaredColors(colors, *metadata->palette);
    if (!declared) {
        return std::nullopt;
    }
    std::vector<std::uint8_t> all(16);
    for (std::uint8_t i = 0; i < 16; ++i) {
        all[i] = i;
    }
    std::optional<KnownPaletteMatch> known = knownPaletteMatch(*declared, all);
    if (!known) {
        return std::nullopt;
    }
    for (std::size_t i = 0; i < colors.size(); ++i) {
        known->mappings[i].sourceColor = colors[i];
    }
    return known;
}

// MARK: Mapping

std::unordered_map<std::uint32_t, std::uint8_t> validatedMappingDictionary(
    const std::vector<C64RGBColor>& sourceColors, const std::vector<C64SourceColorMapping>& mappings) {
    std::unordered_set<std::uint32_t> expected;
    for (C64RGBColor color : sourceColors) {
        expected.insert(key(color));
    }
    std::unordered_map<std::uint32_t, std::uint8_t> targets;
    bool used[256] = {};
    for (const C64SourceColorMapping& mapping : mappings) {
        if (!expected.contains(key(mapping.sourceColor))) {
            throw C64ImportError(C64ImportError::Kind::missingSourceColor,
                                 "no source color " + hex(mapping.sourceColor), 0, mapping.sourceColor);
        }
        if (mapping.targetIndex >= 16) {
            throw C64ImportError(C64ImportError::Kind::invalidTargetIndex,
                                 "invalid target index " + std::to_string(mapping.targetIndex), mapping.targetIndex);
        }
        if (targets.contains(key(mapping.sourceColor))) {
            throw C64ImportError(C64ImportError::Kind::duplicateSourceColor,
                                 "source color " + hex(mapping.sourceColor) + " mapped twice", 0,
                                 mapping.sourceColor);
        }
        if (used[mapping.targetIndex]) {
            throw C64ImportError(C64ImportError::Kind::duplicateTargetIndex,
                                 "target index " + std::to_string(mapping.targetIndex) + " used twice",
                                 mapping.targetIndex);
        }
        targets[key(mapping.sourceColor)] = mapping.targetIndex;
        used[mapping.targetIndex] = true;
    }
    for (C64RGBColor color : sourceColors) {
        if (!targets.contains(key(color))) {
            throw C64ImportError(C64ImportError::Kind::missingSourceColor, "no mapping for " + hex(color), 0, color);
        }
    }
    return targets;
}

std::vector<int> hungarianAssignment(const std::vector<std::vector<double>>& costs) {
    std::size_t n = costs.size();
    if (n == 0) {
        return {};
    }
    std::size_t m = costs[0].size();
    if (m < n) {
        throw std::invalid_argument("an assignment needs at least as many columns as rows");
    }
    constexpr double greatest = std::numeric_limits<double>::max();
    std::vector<double> u(n + 1, 0);
    std::vector<double> v(m + 1, 0);
    std::vector<std::size_t> p(m + 1, 0);
    std::vector<std::size_t> way(m + 1, 0);
    for (std::size_t i = 1; i <= n; ++i) {
        p[0] = i;
        std::size_t j0 = 0;
        std::vector<double> minv(m + 1, greatest);
        std::vector<bool> used(m + 1, false);
        do {
            used[j0] = true;
            std::size_t i0 = p[j0];
            double delta = greatest;
            std::size_t j1 = 0;
            for (std::size_t j = 1; j <= m; ++j) {
                if (used[j]) {
                    continue;
                }
                double cost = costs[i0 - 1][j - 1] - u[i0] - v[j];
                if (cost < minv[j]) {
                    minv[j] = cost;
                    way[j] = j0;
                }
                if (minv[j] < delta) {
                    delta = minv[j];
                    j1 = j;
                }
            }
            for (std::size_t j = 0; j <= m; ++j) {
                if (used[j]) {
                    u[p[j]] += delta;
                    v[j] -= delta;
                } else {
                    minv[j] -= delta;
                }
            }
            j0 = j1;
        } while (p[j0] != 0);
        do {
            std::size_t j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
        } while (j0 != 0);
    }
    std::vector<int> result(n, 0);
    for (std::size_t j = 1; j <= m; ++j) {
        if (p[j] > 0 && p[j] <= n) {
            result[p[j] - 1] = static_cast<int>(j - 1);
        }
    }
    return result;
}

} // namespace c64import

using namespace c64import;

// MARK: Perceptual distance

namespace {

struct Lab {
    double L;
    double a;
    double b;
};

// Each step rounds as the Swift and JavaScript ports' do: no fused multiply-adds, and the same order of operations.
double srgbToLinear(double c) {
    double normalized = c / 255.0;
    if (normalized <= 0.04045) {
        return normalized / 12.92;
    }
    return std::pow((normalized + 0.055) / 1.055, 2.4);
}

Lab rgbToLab(C64RGBColor color) {
    double r = srgbToLinear(color.r);
    double g = srgbToLinear(color.g);
    double b = srgbToLinear(color.b);
    double x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375;
    double y = r * 0.2126729 + g * 0.7151522 + b * 0.0721750;
    double z = r * 0.0193339 + g * 0.1191920 + b * 0.9503041;
    auto f = [](double value) {
        if (value > 0.008856) {
            return std::pow(value, 1.0 / 3.0);
        }
        return 7.787 * value + 16.0 / 116.0;
    };
    double fx = f(x / 0.95047);
    double fy = f(y / 1.00000);
    double fz = f(z / 1.08883);
    return {116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)};
}

constexpr double pi = 3.141592653589793;

double ciede2000(const Lab& lab1, const Lab& lab2) {
    double c1 = std::sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
    double c2 = std::sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
    double cBar = (c1 + c2) / 2.0;
    double g = 0.5 * (1 - std::sqrt(std::pow(cBar, 7.0) / (std::pow(cBar, 7.0) + std::pow(25.0, 7.0))));

    double a1Prime = lab1.a * (1 + g);
    double a2Prime = lab2.a * (1 + g);
    double c1Prime = std::sqrt(a1Prime * a1Prime + lab1.b * lab1.b);
    double c2Prime = std::sqrt(a2Prime * a2Prime + lab2.b * lab2.b);

    auto hPrime = [](double aPrime, double b) {
        if (aPrime == 0 && b == 0) {
            return 0.0;
        }
        double h = std::atan2(b, aPrime) * 180.0 / pi;
        if (h < 0) {
            h += 360;
        }
        return h;
    };

    double h1Prime = hPrime(a1Prime, lab1.b);
    double h2Prime = hPrime(a2Prime, lab2.b);
    double deltaLPrime = lab2.L - lab1.L;
    double deltaCPrime = c2Prime - c1Prime;

    double deltaHComponent;
    if (c1Prime * c2Prime == 0) {
        deltaHComponent = 0;
    } else if (std::abs(h2Prime - h1Prime) <= 180) {
        deltaHComponent = h2Prime - h1Prime;
    } else if (h2Prime - h1Prime > 180) {
        deltaHComponent = h2Prime - h1Prime - 360;
    } else {
        deltaHComponent = h2Prime - h1Prime + 360;
    }
    double deltaHPrime = 2 * std::sqrt(c1Prime * c2Prime) * std::sin(deltaHComponent * pi / 360.0);

    double lBar = (lab1.L + lab2.L) / 2.0;
    double cBarPrime = (c1Prime + c2Prime) / 2.0;

    double hBarPrime;
    if (c1Prime * c2Prime == 0) {
        hBarPrime = h1Prime + h2Prime;
    } else if (std::abs(h1Prime - h2Prime) <= 180) {
        hBarPrime = (h1Prime + h2Prime) / 2.0;
    } else if (h1Prime + h2Prime < 360) {
        hBarPrime = (h1Prime + h2Prime + 360) / 2.0;
    } else {
        hBarPrime = (h1Prime + h2Prime - 360) / 2.0;
    }

    double t = 1 - 0.17 * std::cos((hBarPrime - 30) * pi / 180.0) + 0.24 * std::cos(2 * hBarPrime * pi / 180.0)
        + 0.32 * std::cos((3 * hBarPrime + 6) * pi / 180.0) - 0.20 * std::cos((4 * hBarPrime - 63) * pi / 180.0);

    double deltaTheta = 30 * std::exp(-std::pow((hBarPrime - 275) / 25.0, 2.0));
    double rC = 2 * std::sqrt(std::pow(cBarPrime, 7.0) / (std::pow(cBarPrime, 7.0) + std::pow(25.0, 7.0)));
    double lBarMinus50Squared = (lBar - 50) * (lBar - 50);
    double sL = 1 + (0.015 * lBarMinus50Squared) / std::sqrt(20 + lBarMinus50Squared);
    double sC = 1 + 0.045 * cBarPrime;
    double sH = 1 + 0.015 * cBarPrime * t;
    double rT = -std::sin(2 * deltaTheta * pi / 180.0) * rC;

    double dL = deltaLPrime / (1.0 * sL);
    double dC = deltaCPrime / (1.0 * sC);
    double dH = deltaHPrime / (1.0 * sH);

    return std::sqrt(dL * dL + dC * dC + dH * dH + rT * dC * dH);
}

/// The palettes an unrecognized source is matched against, in Lab, by C64 index: Pepto's, which earlier imports were
/// matched against alone, and the canonical VICE palette. Sources that drift from one family sit nearer that
/// family's reference than the other's.
const std::array<std::array<Lab, 16>, 2>& perceptualReferenceLabs() {
    static const std::array<std::array<Lab, 16>, 2> references = [] {
        std::array<std::array<Lab, 16>, 2> result{};
        for (std::size_t i = 0; i < 16; ++i) {
            result[0][i] = rgbToLab(C64ImageImportAnalyzer::peptoPalette()[i]);
            result[1][i] = rgbToLab(canonicalPalette()[i]);
        }
        return result;
    }();
    return references;
}

std::optional<std::uint8_t> canonicalIndex(C64RGBColor color) {
    const auto& palette = canonicalPalette();
    for (std::size_t i = 0; i < palette.size(); ++i) {
        if (palette[i] == color) {
            return static_cast<std::uint8_t>(i);
        }
    }
    return std::nullopt;
}

void validate(int width, int height, std::span<const std::uint8_t> rgba) {
    if (width <= 0 || height <= 0) {
        throw C64ImportError(C64ImportError::Kind::invalidDimensions,
                             "invalid dimensions " + std::to_string(width) + "x" + std::to_string(height));
    }
    auto expected = static_cast<unsigned long long>(width) * static_cast<unsigned long long>(height) * 4;
    if (rgba.size() != expected) {
        throw C64ImportError(C64ImportError::Kind::invalidRGBACount,
                             "expected " + std::to_string(expected) + " RGBA bytes, got " + std::to_string(rgba.size()));
    }
}

} // namespace

// MARK: Proposals

C64PaletteMappingProposal::C64PaletteMappingProposal(C64DecodedRGBAImage image, std::vector<C64RGBColor> sourceColors,
                                                     std::vector<C64SourceColorMapping> proposedMappings,
                                                     std::optional<std::vector<bool>> transparentPixelMask)
    : image(std::move(image)), sourceColors(std::move(sourceColors)), proposedMappings(std::move(proposedMappings)) {
    if (transparentPixelMask) {
        this->transparentPixelMask = std::move(*transparentPixelMask);
    } else {
        const std::vector<std::uint8_t>& rgba = this->image.rgba();
        this->transparentPixelMask.reserve(rgba.size() / 4);
        for (std::size_t offset = 3; offset < rgba.size(); offset += 4) {
            this->transparentPixelMask.push_back(rgba[offset] == 0);
        }
    }
}

bool C64PaletteMappingProposal::hasTransparency() const {
    return std::find(transparentPixelMask.begin(), transparentPixelMask.end(), true) != transparentPixelMask.end();
}

std::vector<C64RGBColor> C64PaletteMappingProposal::proposedTargetPalette() const {
    const auto& palette = canonicalPalette();
    std::vector<C64RGBColor> result;
    for (C64RGBColor color : sourceColors) {
        for (const C64SourceColorMapping& mapping : proposedMappings) {
            if (mapping.sourceColor == color) {
                if (mapping.targetIndex < 16) {
                    result.push_back(palette[mapping.targetIndex]);
                }
                break;
            }
        }
    }
    for (std::size_t i = 0; i < 16; ++i) {
        bool used = std::any_of(proposedMappings.begin(), proposedMappings.end(),
                                [&](const C64SourceColorMapping& mapping) { return mapping.targetIndex == i; });
        if (!used) {
            result.push_back(palette[i]);
        }
    }
    return result;
}

double C64PaletteMappingProposal::largestProposedColorDistance() const {
    return C64ImageImportAnalyzer::largestColorDistance(proposedMappings);
}

bool C64PaletteMappingProposal::hasC64Colors() const {
    return largestProposedColorDistance() <= C64ImageImportAnalyzer::c64ColorTolerance;
}

C64IndexedImage C64PaletteMappingProposal::acceptedImage() const {
    return indexedImage(proposedMappings);
}

C64IndexedImage C64PaletteMappingProposal::indexedImage(const std::vector<C64SourceColorMapping>& mappings) const {
    const std::vector<std::uint8_t>& rgba = image.rgba();
    validate(image.width(), image.height(), rgba);
    std::unordered_map<std::uint32_t, std::uint8_t> targets = validatedMappingDictionary(sourceColors, mappings);
    C64IndexedImage result{image.width(), image.height(), {}};
    result.indices.reserve(rgba.size() / 4);
    for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
        if (rgba[offset + 3] == 0) {
            result.indices.push_back(0);
            continue;
        }
        C64RGBColor color{rgba[offset], rgba[offset + 1], rgba[offset + 2]};
        auto target = targets.find(key(color));
        if (target == targets.end()) {
            throw C64ImportError(C64ImportError::Kind::missingSourceColor, "no mapping for " + hex(color), 0, color);
        }
        result.indices.push_back(target->second);
    }
    return result;
}

// MARK: The analyzer

namespace C64ImageImportAnalyzer {

const std::array<const char*, 16>& canonicalColorNames() {
    static const std::array<const char*, 16> names = {
        "black", "white", "red", "cyan", "purple", "green", "blue", "yellow",
        "orange", "brown", "light red", "dark gray", "gray", "light green", "light blue", "light gray",
    };
    return names;
}

const std::array<C64RGBColor, 16>& peptoPalette() {
    static const std::array<C64RGBColor, 16> palette = [] {
        for (const KnownPalette& known : knownPalettes()) {
            if (std::string(known.id) == "pepto-default") {
                std::array<C64RGBColor, 16> result{};
                for (const KnownPaletteEntry& entry : known.mappings) {
                    result[entry.index] = entry.color;
                }
                return result;
            }
        }
        throw std::logic_error("the known palette catalog has no pepto-default entry");
    }();
    return palette;
}

SourceColorScan scanSourceColors(std::span<const std::uint8_t> rgba, int limit) {
    if (rgba.size() % 4 != 0) {
        throw C64ImportError(C64ImportError::Kind::invalidRGBACount,
                             "RGBA bytes not a multiple of four: " + std::to_string(rgba.size()));
    }
    std::unordered_set<std::uint32_t> seen;
    SourceColorScan scan;
    for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
        std::uint8_t alpha = rgba[offset + 3];
        if (alpha == 0) {
            continue;
        }
        if (alpha != 255) {
            throw C64ImportError(C64ImportError::Kind::partiallyTransparentPixel,
                                 "partially transparent pixel, alpha " + std::to_string(alpha), alpha);
        }
        C64RGBColor color{rgba[offset], rgba[offset + 1], rgba[offset + 2]};
        if (seen.insert(key(color)).second) {
            scan.colors.push_back(color);
            if (static_cast<long long>(scan.colors.size()) > limit) {
                scan.exceededLimit = true;
                return scan;
            }
        }
    }
    if (scan.colors.empty()) {
        throw C64ImportError(C64ImportError::Kind::noVisiblePixels, "no visible pixels");
    }
    return scan;
}

std::vector<C64RGBColor> sourceColors(std::span<const std::uint8_t> rgba) {
    return scanSourceColors(rgba, std::numeric_limits<int>::max()).colors;
}

std::vector<C64SourceColorMapping> proposedMappings(const std::vector<C64RGBColor>& sourceColors) {
    std::vector<std::uint8_t> all(16);
    for (std::uint8_t i = 0; i < 16; ++i) {
        all[i] = i;
    }
    return proposedMappings(sourceColors, all);
}

std::vector<C64SourceColorMapping> proposedMappings(const std::vector<C64RGBColor>& sourceColors,
                                                    const std::vector<std::uint8_t>& targetIndices) {
    if (sourceColors.empty()) {
        return {};
    }
    if (std::optional<KnownPaletteMatch> known = knownPaletteMatch(sourceColors, targetIndices)) {
        return known->mappings;
    }
    std::vector<Lab> sourceLabs;
    for (C64RGBColor color : sourceColors) {
        sourceLabs.push_back(rgbToLab(color));
    }
    // Each reference proposes an assignment, and the one whose colors sit closer overall wins; a tie keeps Pepto's.
    std::optional<double> bestCost;
    std::vector<int> best;
    for (const auto& reference : perceptualReferenceLabs()) {
        std::vector<std::vector<double>> costs;
        for (const Lab& sourceLab : sourceLabs) {
            std::vector<double> row;
            for (std::uint8_t target : targetIndices) {
                row.push_back(ciede2000(sourceLab, reference[target]));
            }
            costs.push_back(std::move(row));
        }
        std::vector<int> assignment = hungarianAssignment(costs);
        // Summed in source order, as the Swift and JavaScript ports do, so that ties agree.
        double cost = 0;
        for (std::size_t row = 0; row < costs.size(); ++row) {
            cost += costs[row][assignment[row]];
        }
        if (!bestCost || cost < *bestCost) {
            bestCost = cost;
            best = std::move(assignment);
        }
    }
    std::vector<C64SourceColorMapping> mappings;
    for (std::size_t i = 0; i < sourceColors.size(); ++i) {
        mappings.push_back({sourceColors[i], targetIndices[best[i]]});
    }
    return mappings;
}

double largestColorDistance(const std::vector<C64SourceColorMapping>& mappings) {
    double largest = 0;
    bool any = false;
    for (const C64SourceColorMapping& mapping : mappings) {
        double distance = std::numeric_limits<double>::infinity();
        if (mapping.targetIndex < 16) {
            Lab lab = rgbToLab(mapping.sourceColor);
            for (const auto& reference : perceptualReferenceLabs()) {
                distance = std::min(distance, ciede2000(lab, reference[mapping.targetIndex]));
            }
        }
        largest = any ? std::max(largest, distance) : distance;
        any = true;
    }
    return largest;
}

Analysis analyze(std::span<const std::uint8_t> rgba, int width, int height) {
    validate(width, height, rgba);
    std::vector<C64RGBColor> colors = sourceColors(rgba);

    // Already canonical: every visible color is a canonical one.
    C64IndexedImage canonical{width, height, {}};
    canonical.indices.reserve(rgba.size() / 4);
    bool isCanonical = true;
    for (std::size_t offset = 0; offset < rgba.size() && isCanonical; offset += 4) {
        if (rgba[offset + 3] == 0) {
            canonical.indices.push_back(0);
        } else if (std::optional<std::uint8_t> index = canonicalIndex({rgba[offset], rgba[offset + 1], rgba[offset + 2]})) {
            canonical.indices.push_back(*index);
        } else {
            isCanonical = false;
        }
    }
    if (isCanonical) {
        return canonical;
    }

    if (colors.size() > static_cast<std::size_t>(maximumSourceColors)) {
        throw C64ImportError(C64ImportError::Kind::tooManyColors,
                             std::to_string(colors.size()) + " colors, more than sixteen",
                             static_cast<int>(colors.size()));
    }
    std::vector<C64SourceColorMapping> mappings = proposedMappings(colors);
    return C64PaletteMappingProposal(C64DecodedRGBAImage(width, height, std::vector<std::uint8_t>(rgba.begin(), rgba.end())),
                                     std::move(colors), std::move(mappings));
}

} // namespace C64ImageImportAnalyzer

// MARK: Palette order

namespace C64SourcePaletteOrdering {

std::vector<C64RGBColor> orderedColors(const std::vector<C64RGBColor>& sourceColors,
                                       const std::optional<C64PNGMetadata>& metadata) {
    if (!metadata || !metadata->isIndexed() || !metadata->palette) {
        return sourceColors;
    }
    auto squaredDistance = [](C64RGBColor lhs, C64RGBColor rhs) {
        int red = lhs.r - rhs.r;
        int green = lhs.g - rhs.g;
        int blue = lhs.b - rhs.b;
        return red * red + green * green + blue * blue;
    };
    std::vector<C64RGBColor> unplaced = sourceColors;
    std::vector<C64RGBColor> ordered;
    for (C64RGBColor entry : *metadata->palette) {
        if (unplaced.empty()) {
            continue;
        }
        // The first of equally near colors, as Swift's `min(by:)` picks.
        auto nearest = std::min_element(unplaced.begin(), unplaced.end(), [&](C64RGBColor lhs, C64RGBColor rhs) {
            return squaredDistance(lhs, entry) < squaredDistance(rhs, entry);
        });
        if (squaredDistance(*nearest, entry) > 3 * 4 * 4) {
            continue;
        }
        ordered.push_back(*nearest);
        unplaced.erase(nearest);
    }
    ordered.insert(ordered.end(), unplaced.begin(), unplaced.end());
    return ordered;
}

} // namespace C64SourcePaletteOrdering

} // namespace crtdisplaykit
