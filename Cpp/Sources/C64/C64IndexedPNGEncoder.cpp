#include "C64ImportInternal.hpp"

#include <lodepng.h>

#include <algorithm>
#include <string>

namespace crtdisplaykit::C64IndexedPNGEncoder {

namespace {

void appendInteger(std::vector<std::uint8_t>& data, std::uint32_t value) {
    data.push_back(static_cast<std::uint8_t>(value >> 24));
    data.push_back(static_cast<std::uint8_t>(value >> 16));
    data.push_back(static_cast<std::uint8_t>(value >> 8));
    data.push_back(static_cast<std::uint8_t>(value));
}

std::uint32_t crc32(const std::uint8_t* bytes, std::size_t count) {
    static const std::array<std::uint32_t, 256> table = [] {
        std::array<std::uint32_t, 256> result{};
        for (std::uint32_t value = 0; value < 256; ++value) {
            std::uint32_t c = value;
            for (int bit = 0; bit < 8; ++bit) {
                c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
            }
            result[value] = c;
        }
        return result;
    }();
    std::uint32_t crc = 0xFFFFFFFF;
    for (std::size_t i = 0; i < count; ++i) {
        crc = table[(crc ^ bytes[i]) & 0xFF] ^ (crc >> 8);
    }
    return crc ^ 0xFFFFFFFF;
}

void appendChunk(std::vector<std::uint8_t>& png, const char* type, const std::vector<std::uint8_t>& payload) {
    appendInteger(png, static_cast<std::uint32_t>(payload.size()));
    std::size_t start = png.size();
    png.insert(png.end(), type, type + 4);
    png.insert(png.end(), payload.begin(), payload.end());
    appendInteger(png, crc32(png.data() + start, png.size() - start));
}

std::uint32_t adler32(const std::vector<std::uint8_t>& data) {
    std::uint32_t a = 1;
    std::uint32_t b = 0;
    for (std::uint8_t byte : data) {
        a = (a + byte) % 65521;
        b = (b + a) % 65521;
    }
    return b << 16 | a;
}

/// The scanlines as a zlib stream: deflated when that is smaller, otherwise stored, which cannot fail or expand.
std::vector<std::uint8_t> zlibData(const std::vector<std::uint8_t>& data) {
    std::vector<std::uint8_t> stored = {0x78, 0x01};
    std::size_t offset = 0;
    while (offset < data.size()) {
        std::size_t size = std::min<std::size_t>(65535, data.size() - offset);
        bool final = offset + size == data.size();
        stored.push_back(final ? 0x01 : 0x00);
        auto length = static_cast<std::uint16_t>(size);
        auto inverse = static_cast<std::uint16_t>(~length);
        stored.push_back(static_cast<std::uint8_t>(length & 0xFF));
        stored.push_back(static_cast<std::uint8_t>(length >> 8));
        stored.push_back(static_cast<std::uint8_t>(inverse & 0xFF));
        stored.push_back(static_cast<std::uint8_t>(inverse >> 8));
        stored.insert(stored.end(), data.begin() + static_cast<std::ptrdiff_t>(offset),
                      data.begin() + static_cast<std::ptrdiff_t>(offset + size));
        offset += size;
    }
    appendInteger(stored, adler32(data));

    std::vector<unsigned char> deflated;
    if (!data.empty() && lodepng::compress(deflated, data.data(), data.size()) == 0
        && deflated.size() < stored.size()) {
        return std::vector<std::uint8_t>(deflated.begin(), deflated.end());
    }
    return stored;
}

std::vector<std::uint8_t> header(const C64IndexedImage& image, std::uint8_t bitDepth) {
    std::vector<std::uint8_t> payload;
    appendInteger(payload, static_cast<std::uint32_t>(image.width));
    appendInteger(payload, static_cast<std::uint32_t>(image.height));
    payload.push_back(bitDepth);
    payload.push_back(3); // Indexed color
    payload.push_back(0); // Compression
    payload.push_back(0); // Filter
    payload.push_back(0); // No interlace
    return payload;
}

std::vector<std::uint8_t> paletteData(const std::array<C64RGBColor, 16>& palette) {
    std::vector<std::uint8_t> payload;
    for (const C64RGBColor& color : palette) {
        payload.push_back(color.r);
        payload.push_back(color.g);
        payload.push_back(color.b);
    }
    return payload;
}

const std::uint8_t signature[8] = {137, 80, 78, 71, 13, 10, 26, 10};

} // namespace

std::vector<std::uint8_t> encode(const C64IndexedImage& image, const std::array<C64RGBColor, 16>& palette) {
    image.validate();
    std::vector<std::uint8_t> scanlines;
    std::size_t rowBytes = (static_cast<std::size_t>(image.width) + 1) / 2;
    scanlines.reserve(static_cast<std::size_t>(image.height) * (1 + rowBytes));
    for (int row = 0; row < image.height; ++row) {
        scanlines.push_back(0); // No filter
        std::size_t start = static_cast<std::size_t>(row) * image.width;
        for (int column = 0; column < image.width; column += 2) {
            std::uint8_t high = image.indices[start + column] & 0x0F;
            std::uint8_t low = column + 1 < image.width ? image.indices[start + column + 1] & 0x0F : 0;
            scanlines.push_back(static_cast<std::uint8_t>(high << 4 | low));
        }
    }
    std::vector<std::uint8_t> png(std::begin(signature), std::end(signature));
    appendChunk(png, "IHDR", header(image, 4));
    appendChunk(png, "PLTE", paletteData(palette));
    appendChunk(png, "IDAT", zlibData(scanlines));
    appendChunk(png, "IEND", {});
    return png;
}

std::vector<std::uint8_t> encode(const C64IndexedImage& image, const std::vector<bool>& transparentPixels,
                                 const std::array<C64RGBColor, 16>& palette) {
    image.validate();
    if (transparentPixels.size() != image.indices.size()) {
        throw CRTRendererError(CRTRendererError::Kind::invalidIndexCount,
                               "expected " + std::to_string(image.indices.size()) + " mask entries, got "
                                   + std::to_string(transparentPixels.size()));
    }
    if (std::find(transparentPixels.begin(), transparentPixels.end(), true) == transparentPixels.end()) {
        return encode(image, palette);
    }
    // Seventeen palette entries need eight bits per pixel; entry 16 is the transparent one, which the C64 index
    // plane never holds.
    std::vector<std::uint8_t> scanlines;
    scanlines.reserve(static_cast<std::size_t>(image.height) * (1 + static_cast<std::size_t>(image.width)));
    for (int row = 0; row < image.height; ++row) {
        scanlines.push_back(0); // No filter
        std::size_t start = static_cast<std::size_t>(row) * image.width;
        for (int column = 0; column < image.width; ++column) {
            std::size_t offset = start + column;
            scanlines.push_back(transparentPixels[offset] ? 16 : image.indices[offset]);
        }
    }
    std::vector<std::uint8_t> entries = paletteData(palette);
    // The RGB is irrelevant: tRNS makes the entry fully transparent.
    entries.insert(entries.end(), {0, 0, 0});
    std::vector<std::uint8_t> transparency(16, 255);
    transparency.push_back(0);

    std::vector<std::uint8_t> png(std::begin(signature), std::end(signature));
    appendChunk(png, "IHDR", header(image, 8));
    appendChunk(png, "PLTE", entries);
    appendChunk(png, "tRNS", transparency);
    appendChunk(png, "IDAT", zlibData(scanlines));
    appendChunk(png, "IEND", {});
    return png;
}

} // namespace crtdisplaykit::C64IndexedPNGEncoder
