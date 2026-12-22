#include "crtdisplaykit/PNG.hpp"

#include "Core/PNGInternal.hpp"
#include "crtdisplaykit/C64Import.hpp"

#include <lodepng.h>

#include <string>

namespace crtdisplaykit {

png::DecodedPNG png::decode(std::span<const std::uint8_t> data, const CRTImageLimits& limits) {
    lodepng::State state;
    unsigned width = 0;
    unsigned height = 0;
    if (unsigned error = lodepng_inspect(&width, &height, &state, data.data(), data.size())) {
        throw CRTImageError(CRTImageError::Kind::unreadableImage, lodepng_error_text(error));
    }
    if (width > static_cast<unsigned>(limits.maximumDimension) || height > static_cast<unsigned>(limits.maximumDimension)) {
        throw CRTImageError(CRTImageError::Kind::imageTooLarge,
                            "image too large " + std::to_string(width) + "x" + std::to_string(height));
    }
    limits.validate(static_cast<int>(width), static_cast<int>(height));

    // Stored values: no gamma, chromaticity, sRGB, or ICC conversion, which lodepng does not apply.
    state.info_raw.colortype = LCT_RGBA;
    state.info_raw.bitdepth = 8;
    std::vector<unsigned char> rgba;
    if (unsigned error = lodepng::decode(rgba, width, height, state, data.data(), data.size())) {
        throw CRTImageError(CRTImageError::Kind::unreadableImage, lodepng_error_text(error));
    }

    // Premultiplied, rounded to the nearest byte.
    for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
        unsigned alpha = rgba[offset + 3];
        if (alpha == 255) {
            continue;
        }
        for (std::size_t channel = 0; channel < 3; ++channel) {
            rgba[offset + channel] = static_cast<unsigned char>((rgba[offset + channel] * alpha + 127) / 255);
        }
    }
    return {static_cast<int>(width), static_cast<int>(height), std::move(rgba)};
}

CRTRGBImage decodePNG(std::span<const std::uint8_t> data, CRTPixelAspect pixelAspect, const CRTImageLimits& limits) {
    png::DecodedPNG decoded = png::decode(data, limits);
    return CRTRGBImage(decoded.width, decoded.height, std::move(decoded.rgba), pixelAspect);
}

CRTPicture decodePNGPicture(std::span<const std::uint8_t> data, CRTPicture::Kind kind, CRTPixelAspect pixelAspect,
                            const CRTImageLimits& limits) {
    std::optional<C64PreparedImageImport> prepared;
    if (kind == CRTPicture::Kind::automatic) {
        prepared = C64ImageImportPreparation::prepareC64Art(data, limits);
    } else if (kind == CRTPicture::Kind::c64) {
        prepared = C64ImageImportPreparation::prepare(data, 256, limits);
    }
    if (prepared) {
        return CRTPicture::c64(prepared->accept().indexedImage);
    }
    return CRTPicture::rgb(decodePNG(data, pixelAspect, limits));
}

CRTPicture decodePNGPicture(std::span<const std::uint8_t> data, CRTPixelAspect pixelAspect,
                            const CRTImageLimits& limits) {
    return decodePNGPicture(data, CRTPicture::Kind::automatic, pixelAspect, limits);
}

} // namespace crtdisplaykit
