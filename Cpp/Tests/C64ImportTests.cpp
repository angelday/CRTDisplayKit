// Checks the C++ C64 import against the vectors the Swift import pinned. Usage:
// crtdisplaykit-c64-import-tests <repository>
//
// Every value of Tests/CRTDisplayKitTests/Resources/C64Import/import-vectors.json must match exactly, except CIEDE2000
// distances, which must agree within 1e-9 relative, since each platform rounds its own sines, cosines, powers, and
// exponentials. A PNG whose stored values differ from what the Swift package's native decoder delivers, which applies
// color management and orientation, is prepared from the Swift pixels instead when the vectors carry them; a
// difference that no color-management chunk, orientation, or partial alpha explains fails.

#include "C64/C64ImportInternal.hpp"
#include "Support/TestSupport.hpp"
#include "crtdisplaykit/C64Import.hpp"
#include "crtdisplaykit/PNG.hpp"

#include <lodepng.h>

#include <cmath>
#include <cstdio>
#include <exception>
#include <functional>
#include <map>
#include <string>
#include <vector>

using namespace crtdisplaykit;
using testing::Json;

namespace {

int checks = 0;
int failures = 0;
double largestDistanceError = 0;

using Differences = std::vector<std::string>;

bool check(const Differences& differences, const std::string& label) {
    ++checks;
    if (differences.empty()) {
        return true;
    }
    ++failures;
    std::printf("FAIL %s\n", label.c_str());
    for (std::size_t i = 0; i < differences.size() && i < 6; ++i) {
        std::printf("    %s\n", differences[i].c_str());
    }
    return false;
}

// MARK: Values

std::string hex(C64RGBColor color) {
    return c64import::hex(color);
}

C64RGBColor rgb(const std::string& text) {
    auto value = static_cast<std::uint32_t>(std::stoul(text, nullptr, 16));
    return {static_cast<std::uint8_t>(value >> 16), static_cast<std::uint8_t>(value >> 8),
            static_cast<std::uint8_t>(value)};
}

std::string hexBytes(std::span<const std::uint8_t> bytes) {
    std::string text;
    char digits[3];
    for (std::uint8_t byte : bytes) {
        std::snprintf(digits, sizeof(digits), "%02x", byte);
        text += digits;
    }
    return text;
}

/// Pixels written as distinct RGBA values and runs.
std::vector<std::uint8_t> pixels(const Json& value) {
    std::vector<std::uint8_t> rgba;
    for (const Json& run : value["runs"].items()) {
        const Json& color = value["colors"][static_cast<std::size_t>(run[0].integer())];
        for (std::int64_t i = 0; i < run[1].integer(); ++i) {
            for (const Json& channel : color.items()) {
                rgba.push_back(static_cast<std::uint8_t>(channel.integer()));
            }
        }
    }
    return rgba;
}

std::vector<C64RGBColor> colors(const Json& value) {
    std::vector<C64RGBColor> result;
    for (const Json& item : value.items()) {
        result.push_back(rgb(item.string()));
    }
    return result;
}

std::vector<C64SourceColorMapping> mappings(const Json& value) {
    std::vector<C64SourceColorMapping> result;
    for (const Json& item : value.items()) {
        result.push_back({rgb(item["color"].string()), static_cast<std::uint8_t>(item["index"].integer())});
    }
    return result;
}

std::string pngCode(const C64PNGMetadataError& error) {
    using Kind = C64PNGMetadataError::Kind;
    switch (error.kind()) {
    case Kind::invalidSignature: return "invalidSignature";
    case Kind::truncatedChunk: return "truncatedChunk";
    case Kind::invalidChunkType: return "invalidChunkType";
    case Kind::invalidChunkOrder: return "invalidChunkOrder " + error.chunk();
    case Kind::invalidChunkChecksum: return "invalidChunkChecksum " + error.chunk();
    case Kind::invalidHeader: return "invalidHeader";
    case Kind::invalidPalette: return "invalidPalette";
    case Kind::invalidTransparency: return "invalidTransparency";
    case Kind::missingImageData: return "missingImageData";
    case Kind::missingEnd: return "missingEnd";
    case Kind::unsupportedCriticalChunk: return "unsupportedCriticalChunk " + error.chunk();
    }
    return "unexpected";
}

/// The vectors' name for an error.
std::string code(const std::exception& error) {
    if (const auto* importError = dynamic_cast<const C64ImportError*>(&error)) {
        using Kind = C64ImportError::Kind;
        int value = importError->value();
        switch (importError->kind()) {
        case Kind::invalidDimensions: return "invalidDimensions";
        case Kind::invalidRGBACount: return "invalidRGBACount";
        case Kind::invalidDiagnosticColorLimit: return "invalidDiagnosticColorLimit";
        case Kind::unreadableImage: return "unreadableImage";
        case Kind::malformedPNG: return "malformedPNG " + pngCode(*importError->pngError());
        case Kind::noVisiblePixels: return "noVisiblePixels";
        case Kind::partiallyTransparentPixel: return "partiallyTransparentPixel " + std::to_string(value);
        case Kind::tooManyColors:
            return "tooManyColors " + std::string(importError->exceedsLimit() ? ">" : "") + std::to_string(value);
        case Kind::missingSourceColor: return "missingSourceColor " + hex(importError->color());
        case Kind::duplicateSourceColor: return "duplicateSourceColor " + hex(importError->color());
        case Kind::duplicateTargetIndex: return "duplicateTargetIndex " + std::to_string(value);
        case Kind::invalidTargetIndex: return "invalidTargetIndex " + std::to_string(value);
        case Kind::invalidPremultipliedPixel: return "invalidPremultipliedPixel";
        case Kind::mismatchedDimensions: return "mismatchedDimensions";
        case Kind::incompatiblePixelFormat: return "incompatiblePixelFormat";
        case Kind::mismatchedPalettes: return "mismatchedPalettes";
        }
    }
    if (const auto* metadataError = dynamic_cast<const C64PNGMetadataError*>(&error)) {
        return pngCode(*metadataError);
    }
    if (const auto* imageError = dynamic_cast<const CRTImageError*>(&error)) {
        using Kind = CRTImageError::Kind;
        switch (imageError->kind()) {
        case Kind::invalidDimensions: return "invalidDimensions";
        case Kind::dimensionOverflow: return "dimensionOverflow";
        case Kind::invalidLimits: return "invalidLimits";
        case Kind::imageTooLarge: return "imageTooLarge";
        case Kind::unreadableImage: return "unreadableImage";
        default: break;
        }
    }
    return std::string("unexpected ") + error.what();
}

// MARK: Comparing

template <typename T>
void same(Differences& differences, const std::string& name, const T& actual, const T& expected) {
    if (!(actual == expected)) {
        differences.push_back(name + " differs");
    }
}

void sameText(Differences& differences, const std::string& name, const std::string& actual, const Json& expected) {
    if (actual != expected.string()) {
        differences.push_back(name + " is " + actual + ", expected " + expected.string());
    }
}

void sameColors(Differences& differences, const std::string& name, const std::vector<C64RGBColor>& actual,
                const Json& expected) {
    std::vector<std::string> text;
    for (C64RGBColor color : actual) {
        text.push_back(hex(color));
    }
    std::vector<std::string> wanted;
    for (const Json& item : expected.items()) {
        wanted.push_back(item.string());
    }
    if (text != wanted) {
        std::string joined;
        for (const std::string& item : text) {
            joined += (joined.empty() ? "" : " ") + item;
        }
        differences.push_back(name + " are " + joined);
    }
}

template <typename Integer>
void sameIntegers(Differences& differences, const std::string& name, const std::vector<Integer>& actual,
                  const Json& expected) {
    std::vector<std::int64_t> wanted;
    for (const Json& item : expected.items()) {
        wanted.push_back(item.integer());
    }
    std::vector<std::int64_t> values(actual.begin(), actual.end());
    if (values != wanted) {
        std::string joined;
        for (std::int64_t value : values) {
            joined += (joined.empty() ? "" : " ") + std::to_string(value);
        }
        differences.push_back(name + " are " + joined);
    }
}

void sameDistance(Differences& differences, const std::string& name, double actual, const Json& expected) {
    double wanted = expected.real();
    double error = std::abs(actual - wanted) / std::max(1.0, std::abs(wanted));
    largestDistanceError = std::max(largestDistanceError, error);
    if (!(error <= 1e-9)) {
        char text[96];
        std::snprintf(text, sizeof(text), " is %.17g, expected %.17g", actual, wanted);
        differences.push_back(name + text);
    }
}

/// Runs `body`, or compares the error it throws with the expected one.
bool attempt(Differences& differences, const std::string& name, const Json& expected,
             const std::function<void()>& body) {
    try {
        body();
    } catch (const std::exception& error) {
        if (!expected.has("error")) {
            differences.push_back(name + " threw " + code(error));
        } else if (code(error) != expected["error"].string()) {
            differences.push_back(name + " threw " + code(error) + ", expected " + expected["error"].string());
        }
        return false;
    }
    if (expected.has("error")) {
        differences.push_back(name + " did not throw " + expected["error"].string());
        return false;
    }
    return true;
}

std::vector<std::uint8_t> inflate(const std::vector<std::uint8_t>& zlib) {
    std::vector<unsigned char> result;
    if (lodepng::decompress(result, zlib.data(), zlib.size()) != 0) {
        return {};
    }
    return result;
}

void compareIndexedPNG(Differences& differences, const std::vector<std::uint8_t>& png, const Json& expected) {
    std::map<std::string, std::vector<std::uint8_t>> chunks;
    std::vector<std::uint8_t> imageData;
    std::size_t offset = 8;
    while (offset + 12 <= png.size()) {
        std::size_t length = static_cast<std::size_t>(png[offset]) << 24 | static_cast<std::size_t>(png[offset + 1]) << 16
            | static_cast<std::size_t>(png[offset + 2]) << 8 | png[offset + 3];
        std::string type(png.begin() + static_cast<std::ptrdiff_t>(offset + 4),
                         png.begin() + static_cast<std::ptrdiff_t>(offset + 8));
        std::vector<std::uint8_t> payload(png.begin() + static_cast<std::ptrdiff_t>(offset + 8),
                                          png.begin() + static_cast<std::ptrdiff_t>(offset + 8 + length));
        if (type == "IDAT") {
            imageData.insert(imageData.end(), payload.begin(), payload.end());
        } else {
            chunks[type] = payload;
        }
        offset += 12 + length;
    }
    sameText(differences, "the PNG's IHDR", hexBytes(chunks["IHDR"]), expected["header"]);
    sameText(differences, "the PNG's PLTE", hexBytes(chunks["PLTE"]), expected["palette"]);
    if (expected.has("transparency") != chunks.contains("tRNS")) {
        differences.push_back("the PNG's tRNS presence differs");
    } else if (expected.has("transparency")) {
        sameText(differences, "the PNG's tRNS", hexBytes(chunks["tRNS"]), expected["transparency"]);
    }
    sameText(differences, "the PNG's scanlines", testing::sha256(inflate(imageData)), expected["scanlinesSHA256"]);
    // The file must also be one a decoder reads.
    std::vector<unsigned char> decoded;
    unsigned width = 0;
    unsigned height = 0;
    if (lodepng::decode(decoded, width, height, png) != 0) {
        differences.push_back("the PNG does not decode");
    }
}

void compareAccepted(Differences& differences, const std::string& name, const Json& expected,
                     const std::function<C64AcceptedImageImport()>& make) {
    std::optional<C64AcceptedImageImport> accepted;
    if (!attempt(differences, name, expected, [&] { accepted = make(); })) {
        return;
    }
    sameText(differences, name + "'s indices", testing::sha256(accepted->indexedImage.indices),
             expected["indicesSHA256"]);
    auto transparent = std::count(accepted->transparentPixelMask().begin(), accepted->transparentPixelMask().end(),
                                  true);
    same(differences, name + "'s transparent pixel count", static_cast<std::int64_t>(transparent),
         expected["transparentPixels"].integer());
    sameIntegers(differences, name + "'s used indices", accepted->usedCanonicalIndices(), expected["usedIndices"]);
    sameIntegers(differences, name + "'s unused indices", accepted->unusedCanonicalIndices(),
                 expected["unusedIndices"]);
    sameText(differences, name + "'s preview", testing::sha256(accepted->canonicalPreview().rgba()),
             expected["previewSHA256"]);
    compareIndexedPNG(differences, accepted->indexedPNGData(), expected["png"]);
}

/// Compares a prepared import. With `palette`, an indexed PNG's, the expected colors are the native decoder's, which
/// drift from the palette, so the colors must be the entries they associate with, and distances are not compared.
void comparePrepared(Differences& differences, const std::string& name, const Json& expected,
                     const std::function<C64PreparedImageImport()>& make,
                     const std::vector<C64RGBColor>* palette = nullptr) {
    std::optional<C64PreparedImageImport> prepared;
    if (!attempt(differences, name, expected, [&] { prepared = make(); })) {
        return;
    }
    std::string status =
        prepared->status == C64PreparedImageImportStatus::alreadyCanonical ? "alreadyCanonical" : "needsMapping";
    sameText(differences, name + "'s status", status, expected["status"]);
    if (palette == nullptr) {
        sameColors(differences, name + "'s source colors", prepared->sourceColors, expected["sourceColors"]);
    } else {
        std::optional<std::vector<C64RGBColor>> entries =
            c64import::associateDeclaredColors(colors(expected["sourceColors"]), *palette);
        if (!entries || *entries != prepared->sourceColors) {
            differences.push_back(name + "'s source colors are not the palette entries of the native decoder's");
        }
    }
    std::vector<int> targets;
    for (const C64SourceColorMapping& mapping : prepared->mappingProposal.proposedMappings) {
        targets.push_back(mapping.targetIndex);
    }
    sameIntegers(differences, name + "'s targets", targets, expected["targets"]);
    std::vector<std::string> recognition = {
        prepared->sourcePaletteRecognition.kind == C64SourcePaletteRecognition::Kind::canonical ? "canonical"
        : prepared->sourcePaletteRecognition.kind == C64SourcePaletteRecognition::Kind::known ? "known"
                                                                                               : "inferred"};
    recognition.insert(recognition.end(), prepared->sourcePaletteRecognition.paletteIDs.begin(),
                       prepared->sourcePaletteRecognition.paletteIDs.end());
    std::vector<std::string> wanted;
    for (const Json& item : expected["recognition"].items()) {
        wanted.push_back(item.string());
    }
    same(differences, name + "'s recognition", recognition, wanted);
    same(differences, name + "'s C64 colors", prepared->hasC64Colors(), expected["hasC64Colors"].boolean());
    if (palette == nullptr) {
        sameDistance(differences, name + "'s largest distance",
                     prepared->mappingProposal.largestProposedColorDistance(), expected["largestDistance"]);
    }
    sameColors(differences, name + "'s target palette", prepared->mappingProposal.proposedTargetPalette(),
               expected["targetPalette"]);
    compareAccepted(differences, name + "'s acceptance", expected["accepted"], [&] { return prepared->accept(); });
}

// MARK: Cases

void checkRawCases(const Json& cases) {
    for (const Json& entry : cases.items()) {
        int width = static_cast<int>(entry["width"].integer());
        int height = static_cast<int>(entry["height"].integer());
        std::vector<std::uint8_t> rgba = pixels(entry["rgba"]);
        Differences differences;
        comparePrepared(differences, "the import", entry["prepared"], [&] {
            return C64ImageImportPreparation::prepare(C64DecodedRGBAImage(width, height, rgba));
        });

        const Json& analyzed = entry["analyzed"];
        std::optional<C64ImageImportAnalyzer::Analysis> analysis;
        if (attempt(differences, "the analysis", analyzed,
                    [&] { analysis = C64ImageImportAnalyzer::analyze(rgba, width, height); })) {
            if (const auto* image = std::get_if<C64IndexedImage>(&*analysis)) {
                if (!analyzed.has("canonicalIndicesSHA256")) {
                    differences.push_back("the analysis found canonical colors");
                } else {
                    sameText(differences, "the analysis's indices", testing::sha256(image->indices),
                             analyzed["canonicalIndicesSHA256"]);
                }
            } else if (!analyzed.has("sourceColors")) {
                differences.push_back("the analysis proposed a mapping");
            } else {
                const auto& proposal = std::get<C64PaletteMappingProposal>(*analysis);
                sameColors(differences, "the analysis's colors", proposal.sourceColors, analyzed["sourceColors"]);
                std::vector<int> targets;
                for (const C64SourceColorMapping& mapping : proposal.proposedMappings) {
                    targets.push_back(mapping.targetIndex);
                }
                sameIntegers(differences, "the analysis's targets", targets, analyzed["targets"]);
                same(differences, "the analysis's C64 colors", proposal.hasC64Colors(),
                     analyzed["hasC64Colors"].boolean());
                sameDistance(differences, "the analysis's largest distance", proposal.largestProposedColorDistance(),
                             analyzed["largestDistance"]);
                sameColors(differences, "the analysis's target palette", proposal.proposedTargetPalette(),
                           analyzed["targetPalette"]);
                try {
                    C64IndexedImage accepted = proposal.acceptedImage();
                    sameText(differences, "the analysis's accepted indices", testing::sha256(accepted.indices),
                             analyzed["acceptedIndicesSHA256"]);
                } catch (const std::exception& error) {
                    differences.push_back("the analysis's acceptance threw " + code(error));
                }
            }
        }
        check(differences, "raw " + entry["id"].string());
    }
}

/// Chunks whose meaning a decoder of stored values ignores and the native decoder applies.
std::vector<std::string> colorManagementChunks(const std::vector<std::uint8_t>& data) {
    std::vector<std::string> found;
    std::size_t offset = 8;
    while (offset + 12 <= data.size()) {
        std::size_t length = static_cast<std::size_t>(data[offset]) << 24 | static_cast<std::size_t>(data[offset + 1]) << 16
            | static_cast<std::size_t>(data[offset + 2]) << 8 | data[offset + 3];
        std::string type(data.begin() + static_cast<std::ptrdiff_t>(offset + 4),
                         data.begin() + static_cast<std::ptrdiff_t>(offset + 8));
        if (type == "gAMA" || type == "cHRM" || type == "sRGB" || type == "iCCP" || type == "eXIf") {
            found.push_back(type);
        }
        if (length > data.size()) {
            break;
        }
        offset += 12 + length;
    }
    return found;
}

void checkPNGCases(const Json& cases, const std::string& repository) {
    int notes = 0;
    for (const Json& entry : cases.items()) {
        const std::string& path = entry["path"].string();
        std::vector<std::uint8_t> data = testing::readFile(repository + "/" + path);
        Differences differences;

        const Json& expectedMetadata = entry["metadata"];
        std::optional<C64PNGMetadata> metadata;
        if (attempt(differences, "the metadata", expectedMetadata, [&] { metadata = C64PNGMetadata::read(data); })) {
            same<std::int64_t>(differences, "the width", metadata->width, expectedMetadata["width"].integer());
            same<std::int64_t>(differences, "the height", metadata->height, expectedMetadata["height"].integer());
            same<std::int64_t>(differences, "the bit depth", metadata->bitDepth, expectedMetadata["bitDepth"].integer());
            same<std::int64_t>(differences, "the color type", static_cast<std::int64_t>(metadata->colorType),
                               expectedMetadata["colorType"].integer());
            same<std::int64_t>(differences, "the interlace method", metadata->interlaceMethod,
                               expectedMetadata["interlaceMethod"].integer());
            if (metadata->palette.has_value() != expectedMetadata.has("palette")) {
                differences.push_back("the palette's presence differs");
            } else if (metadata->palette) {
                sameColors(differences, "the palette's colors", *metadata->palette, expectedMetadata["palette"]);
            }
            if (metadata->transparencyBytes.has_value() != expectedMetadata.has("transparency")) {
                differences.push_back("the transparency's presence differs");
            } else if (metadata->transparencyBytes) {
                sameText(differences, "the transparency", hexBytes(*metadata->transparencyBytes),
                         expectedMetadata["transparency"]);
            }
            std::optional<C64PNGCanonicalPaletteLayout> layout = metadata->canonicalPaletteLayout();
            std::string layoutName = !layout ? "none"
                : *layout == C64PNGCanonicalPaletteLayout::sixteenColors ? "sixteenColors"
                                                                         : "sixteenColorsAndTransparency";
            same(differences, "the canonical layout", layoutName,
                 expectedMetadata.has("canonicalLayout") ? expectedMetadata["canonicalLayout"].string()
                                                         : std::string("none"));
            same(differences, "the partial palette transparency", metadata->hasPartialPaletteTransparency(),
                 expectedMetadata["hasPartialPaletteTransparency"].boolean());
        }

        // The stored values against the native decoder's.
        std::string decoded;
        try {
            CRTRGBImage image = decodePNG(data);
            decoded = std::to_string(image.width()) + "x" + std::to_string(image.height()) + " "
                + testing::sha256(image.rgba());
        } catch (const std::exception& error) {
            decoded = code(error);
        }
        std::string native = entry.has("decodeError")
            ? entry["decodeError"].string()
            : std::to_string(entry["decodedWidth"].integer()) + "x" + std::to_string(entry["decodedHeight"].integer())
                + " " + entry["decodedSHA256"].string();

        bool indexed = metadata && metadata->isIndexed() && metadata->palette;
        std::vector<std::string> chunks = colorManagementChunks(data);
        if (decoded == native || (indexed && chunks.empty())) {
            // The native decoder moves an indexed PNG's palette colors a little; this decoder reads them exactly.
            comparePrepared(
                differences, decoded == native ? "the import" : "the import at the palette", entry["prepared"],
                [&] { return C64ImageImportPreparation::prepare(data); },
                decoded == native ? nullptr : &*metadata->palette);
            std::string art;
            try {
                art = C64ImageImportPreparation::prepareC64Art(data) ? "c64" : "rgb";
            } catch (const std::exception& error) {
                art = code(error);
            }
            sameText(differences, "C64 art", art, entry["c64Art"]);
            std::string picture;
            try {
                picture = decodePNGPicture(data).c64Image() != nullptr ? "c64" : "rgb";
            } catch (const std::exception& error) {
                picture = code(error);
            }
            sameText(differences, "the picture", picture, entry["c64Art"]);
        }
        if (decoded != native) {
            bool partialAlpha = false;
            if (entry.has("decodedRGBA")) {
                std::vector<std::uint8_t> rgba = pixels(entry["decodedRGBA"]);
                for (std::size_t offset = 3; offset < rgba.size(); offset += 4) {
                    partialAlpha = partialAlpha || (rgba[offset] != 0 && rgba[offset] != 255);
                }
                int width = static_cast<int>(entry["decodedWidth"].integer());
                int height = static_cast<int>(entry["decodedHeight"].integer());
                comparePrepared(differences, "the import of the native pixels", entry["prepared"], [&] {
                    std::optional<C64PNGMetadata> stated = C64PNGMetadata::read(data);
                    return C64ImageImportPreparation::prepare(
                        C64DecodedRGBAImage(width, height, rgba, C64RGBAAlphaMode::premultiplied), stated);
                });
            }
            if (chunks.empty() && !partialAlpha && !indexed) {
                differences.push_back("decodes to " + decoded + ", the native decoder to " + native
                                      + ", with no chunk or alpha that explains it");
            } else {
                std::string reasons;
                for (const std::string& chunk : chunks) {
                    reasons += (reasons.empty() ? "" : ", ") + chunk;
                }
                if (partialAlpha) {
                    reasons += std::string(reasons.empty() ? "" : ", ") + "partial alpha";
                }
                if (indexed) {
                    reasons += std::string(reasons.empty() ? "" : ", ") + "indexed";
                }
                std::printf("note %s: the stored values differ from the native decoder's (%s)%s\n", path.c_str(),
                            reasons.c_str(), entry.has("decodedRGBA") ? "; imported from its pixels" : "");
                ++notes;
            }
        }
        check(differences, "png " + path);
    }
    std::printf("     %d of %zu PNGs decode differently from the native decoder\n", notes, cases.size());
}

/// The confirmed source colors of the real pictures in PaletteMappings/cases.json map every pixel.
void checkConfirmedMappings(const std::string& repository) {
    std::string directory = repository + "/Tests/CRTDisplayKitTests/Resources/PaletteMappings";
    std::vector<std::uint8_t> text = testing::readFile(directory + "/cases.json");
    Json cases = Json::parse(std::string_view(reinterpret_cast<const char*>(text.data()), text.size()));
    for (const std::string& name : cases.keys()) {
        const Json& entry = cases[name];
        std::vector<std::uint8_t> data = testing::readFile(directory + "/" + entry["source"].string());
        Differences differences;
        try {
            C64PreparedImageImport prepared = C64ImageImportPreparation::prepare(data);
            if (entry.has("paletteID")) {
                same(differences, "the recognition", prepared.sourcePaletteRecognition,
                     C64SourcePaletteRecognition{C64SourcePaletteRecognition::Kind::known,
                                                 {entry["paletteID"].string()}});
            }
            std::map<std::uint32_t, std::uint8_t> expected;
            for (const Json& pair : entry["mappings"].items()) {
                expected[c64import::key(rgb(pair[0].string()))] = static_cast<std::uint8_t>(pair[1].integer());
            }
            std::map<std::uint32_t, std::uint8_t> actual;
            for (const C64SourceColorMapping& mapping : prepared.mappingProposal.proposedMappings) {
                actual[c64import::key(mapping.sourceColor)] = mapping.targetIndex;
            }
            same(differences, "the mappings", actual, expected);
            C64AcceptedImageImport accepted = prepared.accept();
            const std::vector<std::uint8_t>& rgba = prepared.sourceImage.rgba();
            std::vector<std::uint8_t> indices;
            for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
                auto found = expected.find(c64import::key({rgba[offset], rgba[offset + 1], rgba[offset + 2]}));
                indices.push_back(found == expected.end() ? 255 : found->second);
            }
            same(differences, "the indices", accepted.indexedImage.indices, indices);
            same(differences, "the export's canonical palette",
                 C64PNGMetadata::read(accepted.indexedPNGData()).declaresCanonicalC64Palette(), true);
        } catch (const std::exception& error) {
            differences.push_back(std::string("threw ") + code(error));
        }
        check(differences, "confirmed " + name);
    }
}

/// `decodePNGPicture` reads a picture as the kind named, whatever its colors, and never falls back to the other.
void checkPictureKinds() {
    auto encode = [](const std::vector<std::uint8_t>& rgba) {
        std::vector<unsigned char> png;
        lodepng::encode(png, rgba, static_cast<unsigned>(rgba.size() / 4), 1);
        return png;
    };
    auto kind = [](const CRTPicture& picture) { return std::string(picture.c64Image() ? "c64" : "rgb"); };
    Differences differences;
    try {
        // Four reds, more than the C64 has, and a clear pixel.
        std::vector<std::uint8_t> reds =
            encode({0xFF, 0, 0, 255, 0xE0, 0, 0, 255, 0xC0, 0, 0, 255, 0xA0, 0, 0, 255, 0, 0, 0, 0});
        same(differences, "the reds' kind", kind(decodePNGPicture(reds)), std::string("rgb"));
        CRTPicture mapped = decodePNGPicture(reds, CRTPicture::Kind::c64, CRTPixelAspect::snes());
        same(differences, "the reds' kind when named C64 art", kind(mapped), std::string("c64"));
        if (const C64IndexedImage* image = mapped.c64Image()) {
            same(differences, "the mapped indices", image->indices,
                 C64ImageImportPreparation::prepare(reds).accept().indexedImage.indices);
        }
        same(differences, "C64 art's pixel aspect", mapped.pixelAspect() == CRTPixelAspect::c64PAL(), true);

        std::vector<std::uint8_t> pixels = {0, 0, 0, 255, 255, 255, 255, 255};
        std::vector<std::uint8_t> blackAndWhite = encode(pixels);
        same(differences, "black and white's kind", kind(decodePNGPicture(blackAndWhite)), std::string("c64"));
        CRTPicture kept = decodePNGPicture(blackAndWhite, CRTPicture::Kind::rgb, CRTPixelAspect::snes());
        same(differences, "black and white's kind when named RGB", kind(kept), std::string("rgb"));
        if (const CRTRGBImage* image = kept.rgbImage()) {
            same(differences, "the kept pixels", image->rgba(), pixels);
        }
        same(differences, "an RGB picture's pixel aspect", kept.pixelAspect() == CRTPixelAspect::snes(), true);
    } catch (const std::exception& error) {
        differences.push_back(std::string("threw ") + code(error));
    }

    std::vector<std::uint8_t> seventeen;
    for (int i = 0; i < 17; ++i) {
        seventeen.insert(seventeen.end(), {static_cast<std::uint8_t>(i * 15), 0, 0, 255});
    }
    auto refusal = [&](const std::vector<std::uint8_t>& rgba) -> std::optional<C64ImportError::Kind> {
        try {
            decodePNGPicture(encode(rgba), CRTPicture::Kind::c64);
        } catch (const C64ImportError& error) {
            return error.kind();
        }
        return std::nullopt;
    };
    if (refusal(seventeen) != C64ImportError::Kind::tooManyColors) {
        differences.push_back("seventeen colors named C64 art were not refused");
    }
    if (refusal({255, 255, 255, 128}) != C64ImportError::Kind::partiallyTransparentPixel) {
        differences.push_back("partial transparency named C64 art was not refused");
    }
    check(differences, "picture kinds");
}

void checkColorCases(const Json& cases) {
    for (const Json& entry : cases.items()) {
        std::vector<C64RGBColor> sourceColors = colors(entry["colors"]);
        Differences differences;
        if (entry.has("targetIndices")) {
            std::vector<std::uint8_t> targetIndices;
            for (const Json& item : entry["targetIndices"].items()) {
                targetIndices.push_back(static_cast<std::uint8_t>(item.integer()));
            }
            std::vector<int> targets;
            for (const C64SourceColorMapping& mapping :
                 C64ImageImportAnalyzer::proposedMappings(sourceColors, targetIndices)) {
                targets.push_back(mapping.targetIndex);
            }
            sameIntegers(differences, "the targets", targets, entry["targets"]);
        } else {
            std::optional<C64PNGMetadata> metadata;
            if (entry.has("palette")) {
                metadata = C64PNGMetadata{static_cast<int>(sourceColors.size()), 1, 8, C64PNGColorType::indexed, 0,
                                          colors(entry["palette"]), std::nullopt};
            }
            std::vector<std::uint8_t> rgba;
            for (C64RGBColor color : sourceColors) {
                rgba.insert(rgba.end(), {color.r, color.g, color.b, 255});
            }
            comparePrepared(differences, "the import", entry["prepared"], [&] {
                return C64ImageImportPreparation::prepare(
                    C64DecodedRGBAImage(static_cast<int>(sourceColors.size()), 1, rgba), metadata);
            });
        }
        check(differences, "colors " + entry["id"].string());
    }
}

void apply(const Json& operation, C64PaletteMappingState& state) {
    if (operation.has("assign")) {
        state.assign(rgb(operation["assign"]["color"].string()),
                     static_cast<std::uint8_t>(operation["assign"]["index"].integer()));
    } else if (operation.has("swap")) {
        state.swap(rgb(operation["swap"][0].string()), rgb(operation["swap"][1].string()));
    } else if (operation.has("replace")) {
        state.replaceMappings(mappings(operation["replace"]));
    } else {
        state.resetToInitialMappings();
    }
}

void checkStateCases(const Json& cases) {
    for (const Json& entry : cases.items()) {
        std::vector<C64RGBColor> sourceColors = colors(entry["colors"]);
        Differences differences;
        std::optional<C64PaletteMappingState> state;
        if (attempt(differences, "the state", entry,
                    [&] { state.emplace(sourceColors, mappings(entry["mappings"])); })) {
            std::size_t number = 0;
            for (const Json& step : entry["steps"].items()) {
                std::string name = "step " + std::to_string(++number);
                attempt(differences, name, step, [&] { apply(step["operation"], *state); });
                std::vector<int> targets;
                for (const C64SourceColorMapping& mapping : state->mappings()) {
                    targets.push_back(mapping.targetIndex);
                }
                sameIntegers(differences, name + "'s targets", targets, step["targets"]);
                sameIntegers(differences, name + "'s unused indices", state->unusedTargetIndices(), step["unused"]);
            }
            std::vector<std::uint8_t> rgba;
            for (C64RGBColor color : sourceColors) {
                rgba.insert(rgba.end(), {color.r, color.g, color.b, 255});
            }
            std::optional<C64AcceptedImageImport> accepted;
            compareAccepted(differences, "the acceptance", entry["accepted"], [&] {
                C64PreparedImageImport prepared = C64ImageImportPreparation::prepare(
                    C64DecodedRGBAImage(static_cast<int>(sourceColors.size()), 1, rgba));
                accepted = prepared.accept(*state);
                return *accepted;
            });
            if (accepted) {
                same(differences, "the use of the proposal", accepted->usesProposedMapping,
                     entry["usesProposedMapping"].boolean());
            }
        }
        check(differences, "state " + entry["id"].string());
    }
}

void comparePair(Differences& differences, const std::string& name, const Json& expected, const Json& operations,
                 const std::function<C64PreparedRelatedPhases()>& make) {
    std::optional<C64PreparedRelatedPhases> pair;
    if (!attempt(differences, name, expected, [&] { pair = make(); })) {
        return;
    }
    comparePrepared(differences, name + "'s intent", expected["intent"], [&] { return pair->intent; });
    sameColors(differences, name + "'s phase-only colors", pair->phaseOnlyColors, expected["phaseOnlyColors"]);
    C64PaletteMappingState state = pair->intent.makeMappingState();
    for (const Json& operation : operations.items()) {
        apply(operation, state);
    }
    std::optional<C64AcceptedRelatedPhases> accepted;
    try {
        accepted = pair->accept(state);
    } catch (const std::exception& error) {
        if (!expected.has("acceptError")) {
            differences.push_back(name + "'s acceptance threw " + code(error));
        } else {
            sameText(differences, name + "'s acceptance error", code(error), expected["acceptError"]);
        }
        return;
    }
    if (expected.has("acceptError")) {
        differences.push_back(name + "'s acceptance did not throw");
        return;
    }
    auto sameMappings = [&](const std::string& what, const std::vector<C64SourceColorMapping>& actual,
                            const Json& wanted) {
        same(differences, name + "'s " + what, actual, mappings(wanted));
    };
    sameMappings("shared mappings", accepted->sharedMappings, expected["shared"]);
    sameMappings("phase-only mappings", accepted->phaseOnlyMappings, expected["phaseOnly"]);
    sameText(differences, name + "'s intent indices", testing::sha256(accepted->intent.indexedImage.indices),
             expected["intentIndicesSHA256"]);
    sameText(differences, name + "'s phase A indices", testing::sha256(accepted->phaseA.indexedImage.indices),
             expected["phaseAIndicesSHA256"]);
    sameText(differences, name + "'s phase B indices", testing::sha256(accepted->phaseB.indexedImage.indices),
             expected["phaseBIndicesSHA256"]);
}

void checkPhaseCases(const Json& cases) {
    for (const Json& entry : cases.items()) {
        int width = static_cast<int>(entry["width"].integer());
        int height = static_cast<int>(entry["height"].integer());
        int secondWidth = entry.has("secondWidth") ? static_cast<int>(entry["secondWidth"].integer()) : width;
        C64PhaseRole role = entry["evenColumnPhase"].string() == "phaseA" ? C64PhaseRole::phaseA : C64PhaseRole::phaseB;
        Differences differences;
        attempt(differences, "the phases", entry, [&] {
            C64DecodedRGBAImage first(width, height, pixels(entry["first"]));
            C64DecodedRGBAImage second(secondWidth, height, pixels(entry["second"]));
            auto sameBias = [&](const std::string& name, std::optional<double> bias, const char* key) {
                if (bias.has_value() != entry.has(key)) {
                    differences.push_back(name + "'s presence differs");
                } else if (bias && *bias != entry[key].real()) {
                    differences.push_back(name + " differs");
                }
            };
            sameBias("the first bias", C64RelatedPhasePreparation::evenColumnPairingBias(first), "firstBias");
            sameBias("the second bias", C64RelatedPhasePreparation::evenColumnPairingBias(second), "secondBias");
            std::optional<int> index = C64RelatedPhasePreparation::evenColumnPhaseIndex(first, second);
            same<std::int64_t>(differences, "the even column phase", index.value_or(-1),
                               entry.has("evenColumnPhaseIndex") ? entry["evenColumnPhaseIndex"].integer() : -1);
            try {
                C64DecodedRGBAImage intent = C64RelatedPhasePreparation::reconstructIntent(first, second);
                if (!entry.has("reconstructedSHA256")) {
                    differences.push_back("the reconstruction did not throw");
                } else {
                    sameText(differences, "the reconstruction", testing::sha256(intent.rgba()),
                             entry["reconstructedSHA256"]);
                }
            } catch (const std::exception& error) {
                if (!entry.has("reconstructedError")) {
                    differences.push_back("the reconstruction threw " + code(error));
                } else {
                    sameText(differences, "the reconstruction error", code(error), entry["reconstructedError"]);
                }
            }
            C64PreparedImageImport phaseA = C64ImageImportPreparation::prepare(first);
            C64PreparedImageImport phaseB = C64ImageImportPreparation::prepare(second);
            comparePair(differences, "the pair", entry["pair"], entry["operations"],
                        [&] { return C64RelatedPhasePreparation::prepare(phaseA, phaseB, role); });
            comparePair(differences, "the matching pair", entry["matching"], entry["operations"],
                        [&] { return C64RelatedPhasePreparation::prepareMatchingPalettes(phaseA, phaseB, role); });
        });
        check(differences, "phases " + entry["id"].string());
    }
}

void checkAssignmentTies() {
    Differences differences;
    same(differences, "an equal two by two assignment", c64import::hungarianAssignment({{1, 1}, {1, 1}}),
         std::vector<int>{0, 1});
    same(differences, "an equal rectangular assignment", c64import::hungarianAssignment({{0, 0, 0}, {0, 0, 0}}),
         std::vector<int>{0, 1});
    check(differences, "equal costs keep the native assignment");
}

int run(const std::string& repository) {
    std::vector<std::uint8_t> text =
        testing::readFile(repository + "/Tests/CRTDisplayKitTests/Resources/C64Import/import-vectors.json");
    Json vectors = Json::parse(std::string_view(reinterpret_cast<const char*>(text.data()), text.size()));

    struct Section {
        const char* name;
        std::function<void()> body;
    };
    const Section sections[] = {
        {"raw RGBA", [&] { checkRawCases(vectors["rawCases"]); }},
        {"PNG files", [&] { checkPNGCases(vectors["pngCases"], repository); }},
        {"confirmed mapping", [&] { checkConfirmedMappings(repository); }},
        {"picture kind", [&] { checkPictureKinds(); }},
        {"color sets", [&] { checkColorCases(vectors["colorCases"]); }},
        {"mapping edits", [&] { checkStateCases(vectors["stateCases"]); }},
        {"related phases", [&] { checkPhaseCases(vectors["phaseCases"]); }},
        {"assignment ties", [&] { checkAssignmentTies(); }},
    };
    for (const Section& section : sections) {
        int checksBefore = checks;
        int failuresBefore = failures;
        section.body();
        int count = checks - checksBefore;
        std::printf("%s %d of %d %s cases match\n", failures == failuresBefore ? "ok  " : "FAIL",
                    count - (failures - failuresBefore), count, section.name);
    }
    std::printf("     largest CIEDE2000 distance difference: %.3g relative\n", largestDistanceError);
    std::printf("%d of %d checks pass\n", checks - failures, checks);
    return failures == 0 ? 0 : 1;
}

} // namespace

int main(int argc, char** argv) {
    if (argc != 2) {
        std::fprintf(stderr, "usage: %s <repository>\n", argv[0]);
        return 64;
    }
    try {
        return run(argv[1]);
    } catch (const std::exception& error) {
        std::fprintf(stderr, "error: %s\n", error.what());
        return 1;
    }
}
