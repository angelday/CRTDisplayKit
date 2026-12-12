#include "crtdisplaykit/CRTRenderer.hpp"
#include "crtdisplaykit/Core.hpp"

#include <cmath>
#include <limits>
#include <string>
#include <type_traits>
#include <variant>

namespace crtdisplaykit {

namespace {

std::string sizeText(int width, int height) {
    return std::to_string(width) + "x" + std::to_string(height);
}

} // namespace

const std::array<C64RGBColor, 16>& canonicalPalette() {
    static const std::array<C64RGBColor, 16> palette = {{
        {0x00, 0x00, 0x00}, {0xff, 0xff, 0xff}, {0xaf, 0x3c, 0x58}, {0x7e, 0xf3, 0xd6},
        {0xaa, 0x40, 0xf5}, {0x62, 0xd5, 0x32}, {0x2c, 0x3d, 0xec}, {0xff, 0xff, 0x46},
        {0xb7, 0x63, 0x1e}, {0x77, 0x53, 0x00}, {0xee, 0x7b, 0x95}, {0x62, 0x62, 0x62},
        {0x94, 0x94, 0x94}, {0xb7, 0xff, 0x86}, {0x73, 0x85, 0xff}, {0xcd, 0xcd, 0xcd},
    }};
    return palette;
}

// MARK: Limits

std::size_t CRTImageLimits::byteCount(int width, int height) {
    if (width <= 0 || height <= 0) {
        throw CRTImageError(CRTImageError::Kind::invalidDimensions, "invalid dimensions " + sizeText(width, height));
    }
    auto pixels = static_cast<unsigned long long>(width) * static_cast<unsigned long long>(height);
    if (pixels > std::numeric_limits<std::size_t>::max() / 4) {
        throw CRTImageError(CRTImageError::Kind::dimensionOverflow, "dimensions overflow " + sizeText(width, height));
    }
    return static_cast<std::size_t>(pixels) * 4;
}

std::size_t CRTImageLimits::validate(int width, int height) const {
    if (maximumPixelCount <= 0 || maximumDimension <= 0) {
        throw CRTImageError(CRTImageError::Kind::invalidLimits, "invalid image limits");
    }
    std::size_t bytes = byteCount(width, height);
    if (width > maximumDimension || height > maximumDimension
        || bytes / 4 > static_cast<std::size_t>(maximumPixelCount)) {
        throw CRTImageError(CRTImageError::Kind::imageTooLarge, "image too large " + sizeText(width, height));
    }
    return bytes;
}

// MARK: Pixel aspect

std::optional<CRTPixelAspect> CRTPixelAspect::make(float value) {
    if (!std::isfinite(value) || value < 0.25f || value > 4) {
        return std::nullopt;
    }
    return CRTPixelAspect(value);
}

CRTPixelAspect CRTPixelAspect::square() { return CRTPixelAspect(1); }
CRTPixelAspect CRTPixelAspect::c64PAL() { return CRTPixelAspect(0.93650794f); }
CRTPixelAspect CRTPixelAspect::amigaPAL() { return CRTPixelAspect(static_cast<float>(7.375 / 7.09379)); }
CRTPixelAspect CRTPixelAspect::amigaNTSC() { return CRTPixelAspect(static_cast<float>(6.0 / 7.0)); }
CRTPixelAspect CRTPixelAspect::snes() { return CRTPixelAspect(static_cast<float>(8.0 / 7.0)); }
CRTPixelAspect CRTPixelAspect::megaDrive() { return CRTPixelAspect(static_cast<float>(32.0 / 35.0)); }
CRTPixelAspect CRTPixelAspect::neoGeo() { return CRTPixelAspect(static_cast<float>(45.0 / 44.0)); }
CRTPixelAspect CRTPixelAspect::vga() { return CRTPixelAspect(static_cast<float>(5.0 / 6.0)); }

const std::vector<CRTPixelAspectPreset>& CRTPixelAspect::presets() {
    static const std::vector<CRTPixelAspectPreset> presets = {
        {"square", square()}, {"c64", c64PAL()}, {"amiga-pal", amigaPAL()}, {"amiga-ntsc", amigaNTSC()},
        {"snes", snes()}, {"mega-drive", megaDrive()}, {"neo-geo", neoGeo()}, {"vga", vga()},
    };
    return presets;
}

// MARK: Images

void C64IndexedImage::validate() const {
    if (width <= 0 || height <= 0) {
        throw CRTRendererError(CRTRendererError::Kind::invalidDimensions,
                               "invalid dimensions " + sizeText(width, height));
    }
    std::size_t expected = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
    if (indices.size() != expected) {
        throw CRTRendererError(CRTRendererError::Kind::invalidIndexCount,
                               "expected " + std::to_string(expected) + " indices, got "
                                   + std::to_string(indices.size()));
    }
    for (std::uint8_t index : indices) {
        if (index > 15) {
            throw CRTRendererError(CRTRendererError::Kind::invalidColorIndex,
                                   "invalid color index " + std::to_string(index));
        }
    }
}

std::optional<C64IndexedImage> C64IndexedImage::fromCanonicalColors(int width, int height,
                                                                     const std::vector<std::uint8_t>& rgba) {
    if (rgba.size() != CRTImageLimits::byteCount(width, height)) {
        return std::nullopt;
    }
    const auto& palette = canonicalPalette();
    C64IndexedImage image{width, height, {}};
    image.indices.reserve(rgba.size() / 4);
    for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
        std::uint8_t alpha = rgba[offset + 3];
        if (alpha == 0) {
            image.indices.push_back(0);
            continue;
        }
        if (alpha != 255) {
            return std::nullopt;
        }
        C64RGBColor color{rgba[offset], rgba[offset + 1], rgba[offset + 2]};
        std::size_t index = 0;
        while (index < palette.size() && !(palette[index] == color)) {
            ++index;
        }
        if (index == palette.size()) {
            return std::nullopt;
        }
        image.indices.push_back(static_cast<std::uint8_t>(index));
    }
    return image;
}

CRTRenderedImage C64IndexedImage::pixels(const std::array<C64RGBColor, 16>& palette) const {
    validate();
    CRTRenderedImage image{width, height, std::vector<std::uint8_t>(indices.size() * 4)};
    for (std::size_t pixel = 0; pixel < indices.size(); ++pixel) {
        const C64RGBColor& color = palette[indices[pixel]];
        image.rgba[pixel * 4] = color.r;
        image.rgba[pixel * 4 + 1] = color.g;
        image.rgba[pixel * 4 + 2] = color.b;
        image.rgba[pixel * 4 + 3] = 255;
    }
    return image;
}

CRTRGBImage::CRTRGBImage(int width, int height, std::vector<std::uint8_t> rgba, CRTPixelAspect pixelAspect)
    : pixelAspect(pixelAspect), width_(width), height_(height), rgba_(std::move(rgba)) {
    std::size_t count = CRTImageLimits::byteCount(width, height);
    if (rgba_.size() != count) {
        throw CRTImageError(CRTImageError::Kind::invalidByteCount,
                            "expected " + std::to_string(count) + " bytes, got " + std::to_string(rgba_.size()));
    }
    for (std::size_t offset = 0; offset < count; offset += 4) {
        std::uint8_t alpha = rgba_[offset + 3];
        if (rgba_[offset] > alpha || rgba_[offset + 1] > alpha || rgba_[offset + 2] > alpha) {
            throw CRTImageError(CRTImageError::Kind::invalidPremultipliedPixel,
                                "color above alpha at byte " + std::to_string(offset));
        }
    }
}

// MARK: Pictures

int CRTPicture::width() const {
    return std::visit([](const auto& image) {
        if constexpr (std::is_same_v<std::decay_t<decltype(image)>, C64IndexedImage>) {
            return image.width;
        } else {
            return image.width();
        }
    }, value_);
}

int CRTPicture::height() const {
    return std::visit([](const auto& image) {
        if constexpr (std::is_same_v<std::decay_t<decltype(image)>, C64IndexedImage>) {
            return image.height;
        } else {
            return image.height();
        }
    }, value_);
}

CRTPixelAspect CRTPicture::pixelAspect() const {
    if (const CRTRGBImage* image = rgbImage()) {
        return image->pixelAspect;
    }
    return CRTPixelAspect::c64PAL();
}

void CRTPicture::validate() const {
    if (const C64IndexedImage* image = c64Image()) {
        image->validate();
    }
}

CRTRenderer CRTPicture::defaultRenderer() const {
    if (c64Image() != nullptr) {
        return CRTRenderer::vice();
    }
    return CRTRenderer::crtGeomDeluxe();
}

} // namespace crtdisplaykit
