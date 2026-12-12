#include "C64ImportInternal.hpp"

#include <algorithm>

namespace crtdisplaykit {

namespace {

using Error = C64PNGMetadataError;

bool accepts(C64PNGColorType type, std::uint8_t bitDepth) {
    switch (type) {
    case C64PNGColorType::grayscale:
        return bitDepth == 1 || bitDepth == 2 || bitDepth == 4 || bitDepth == 8 || bitDepth == 16;
    case C64PNGColorType::indexed: return bitDepth == 1 || bitDepth == 2 || bitDepth == 4 || bitDepth == 8;
    case C64PNGColorType::rgb:
    case C64PNGColorType::grayscaleAlpha:
    case C64PNGColorType::rgba: return bitDepth == 8 || bitDepth == 16;
    }
    return false;
}

std::optional<C64PNGColorType> colorTypeOf(std::uint8_t value) {
    switch (value) {
    case 0: return C64PNGColorType::grayscale;
    case 2: return C64PNGColorType::rgb;
    case 3: return C64PNGColorType::indexed;
    case 4: return C64PNGColorType::grayscaleAlpha;
    case 6: return C64PNGColorType::rgba;
    default: return std::nullopt;
    }
}

/// The PNG polynomial over the small metadata chunks only, never the compressed image data.
std::uint32_t crc32(std::span<const std::uint8_t> bytes) {
    std::uint32_t crc = 0xFFFFFFFF;
    for (std::uint8_t byte : bytes) {
        crc ^= byte;
        for (int bit = 0; bit < 8; ++bit) {
            crc = (crc & 1) != 0 ? 0xEDB88320 ^ (crc >> 1) : crc >> 1;
        }
    }
    return crc ^ 0xFFFFFFFF;
}

} // namespace

std::optional<std::vector<std::uint8_t>> C64PNGMetadata::indexedPaletteAlpha() const {
    if (!isIndexed() || !palette) {
        return std::nullopt;
    }
    std::vector<std::uint8_t> alpha = transparencyBytes.value_or(std::vector<std::uint8_t>{});
    if (alpha.size() < palette->size()) {
        alpha.resize(palette->size(), 255);
    }
    return alpha;
}

bool C64PNGMetadata::hasPartialPaletteTransparency() const {
    std::optional<std::vector<std::uint8_t>> alpha = indexedPaletteAlpha();
    return alpha && std::any_of(alpha->begin(), alpha->end(), [](std::uint8_t value) {
        return value != 0 && value != 255;
    });
}

std::optional<C64PNGCanonicalPaletteLayout> C64PNGMetadata::canonicalPaletteLayout() const {
    const auto& canonical = canonicalPalette();
    if (!isIndexed() || !palette || (palette->size() != 16 && palette->size() != 17)
        || !std::equal(canonical.begin(), canonical.end(), palette->begin())) {
        return std::nullopt;
    }
    if (palette->size() == 16) {
        return C64PNGCanonicalPaletteLayout::sixteenColors;
    }
    if (!transparencyBytes || transparencyBytes->size() != palette->size()
        || !std::all_of(transparencyBytes->begin(), transparencyBytes->begin() + 16,
                        [](std::uint8_t alpha) { return alpha == 255; })
        || (*transparencyBytes)[16] != 0) {
        return std::nullopt;
    }
    return C64PNGCanonicalPaletteLayout::sixteenColorsAndTransparency;
}

C64PNGMetadata C64PNGMetadata::read(std::span<const std::uint8_t> bytes) {
    static constexpr std::uint8_t signature[8] = {137, 80, 78, 71, 13, 10, 26, 10};
    if (bytes.size() < 8 || !std::equal(std::begin(signature), std::end(signature), bytes.begin())) {
        throw Error(Error::Kind::invalidSignature);
    }
    auto integer = [&](std::size_t offset) {
        return static_cast<std::uint32_t>(bytes[offset]) << 24 | static_cast<std::uint32_t>(bytes[offset + 1]) << 16
            | static_cast<std::uint32_t>(bytes[offset + 2]) << 8 | bytes[offset + 3];
    };
    std::optional<C64PNGMetadata> header;
    std::optional<std::vector<C64RGBColor>> palette;
    std::optional<std::vector<std::uint8_t>> transparency;
    bool sawImageData = false;
    std::size_t offset = 8;
    while (offset < bytes.size()) {
        // Subtraction-based bounds precede every payload and end addition.
        if (bytes.size() - offset < 12) {
            throw Error(Error::Kind::truncatedChunk);
        }
        std::uint32_t length32 = integer(offset);
        if (length32 > 0x7FFFFFFF || static_cast<std::uint64_t>(length32) > bytes.size() - offset - 12) {
            throw Error(Error::Kind::truncatedChunk);
        }
        std::size_t length = length32;
        std::size_t start = offset + 8;
        std::size_t end = start + length;
        std::span<const std::uint8_t> typeBytes = bytes.subspan(offset + 4, 4);
        bool letters = std::all_of(typeBytes.begin(), typeBytes.end(), [](std::uint8_t byte) {
            return (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122);
        });
        if (!letters || (typeBytes[2] & 0x20) != 0) {
            throw Error(Error::Kind::invalidChunkType);
        }
        std::string type(typeBytes.begin(), typeBytes.end());
        if (!header && type != "IHDR") {
            throw Error(Error::Kind::invalidChunkOrder, type);
        }
        // Bound metadata payloads before checksumming or allocating.
        if (type == "IHDR" && length != 13) {
            throw Error(Error::Kind::invalidHeader);
        }
        if (type == "PLTE" && (length == 0 || length > 768 || length % 3 != 0)) {
            throw Error(Error::Kind::invalidPalette);
        }
        if (type == "tRNS" && (length == 0 || length > 256)) {
            throw Error(Error::Kind::invalidTransparency);
        }
        if (type == "IEND" && length != 0) {
            throw Error(Error::Kind::invalidChunkOrder, type);
        }
        if ((type == "IHDR" || type == "PLTE" || type == "tRNS" || type == "IEND")
            && crc32(bytes.subspan(offset + 4, length + 4)) != integer(end)) {
            throw Error(Error::Kind::invalidChunkChecksum, type);
        }
        if (type == "IHDR") {
            if (header || offset != 8) {
                throw Error(Error::Kind::invalidChunkOrder, type);
            }
            std::uint32_t width = integer(start);
            std::uint32_t height = integer(start + 4);
            std::optional<C64PNGColorType> kind = colorTypeOf(bytes[start + 9]);
            if (width == 0 || height == 0 || width > 0x7FFFFFFF || height > 0x7FFFFFFF || !kind
                || !accepts(*kind, bytes[start + 8]) || bytes[start + 10] != 0 || bytes[start + 11] != 0
                || bytes[start + 12] > 1) {
                throw Error(Error::Kind::invalidHeader);
            }
            header = C64PNGMetadata{static_cast<int>(width), static_cast<int>(height), bytes[start + 8], *kind,
                                    bytes[start + 12], std::nullopt, std::nullopt};
        } else if (type == "PLTE") {
            if (sawImageData || palette || transparency) {
                throw Error(Error::Kind::invalidChunkOrder, type);
            }
            if (header->colorType == C64PNGColorType::grayscale
                || header->colorType == C64PNGColorType::grayscaleAlpha
                || (header->colorType == C64PNGColorType::indexed && length / 3 > (std::size_t{1} << header->bitDepth))) {
                throw Error(Error::Kind::invalidPalette);
            }
            palette.emplace();
            for (std::size_t entry = start; entry < end; entry += 3) {
                palette->push_back({bytes[entry], bytes[entry + 1], bytes[entry + 2]});
            }
        } else if (type == "tRNS") {
            if (sawImageData || transparency) {
                throw Error(Error::Kind::invalidChunkOrder, type);
            }
            switch (header->colorType) {
            case C64PNGColorType::indexed:
                if (!palette || length > palette->size()) {
                    throw Error(Error::Kind::invalidTransparency);
                }
                break;
            case C64PNGColorType::grayscale:
                if (length != 2) {
                    throw Error(Error::Kind::invalidTransparency);
                }
                break;
            case C64PNGColorType::rgb:
                if (length != 6) {
                    throw Error(Error::Kind::invalidTransparency);
                }
                break;
            case C64PNGColorType::grayscaleAlpha:
            case C64PNGColorType::rgba: throw Error(Error::Kind::invalidTransparency);
            }
            transparency.emplace(bytes.begin() + start, bytes.begin() + end);
        } else if (type == "IDAT") {
            if (header->colorType == C64PNGColorType::indexed && !palette) {
                throw Error(Error::Kind::invalidPalette);
            }
            sawImageData = true;
        } else if (type == "IEND") {
            if (!sawImageData) {
                throw Error(Error::Kind::missingImageData);
            }
            header->palette = std::move(palette);
            header->transparencyBytes = std::move(transparency);
            return *header;
        } else if ((typeBytes[0] & 0x20) == 0) {
            throw Error(Error::Kind::unsupportedCriticalChunk, type);
        }
        offset = end + 4;
    }
    throw Error(Error::Kind::missingEnd);
}

} // namespace crtdisplaykit
