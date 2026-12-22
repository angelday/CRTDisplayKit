#pragma once

#include "Core.hpp"

#include <cstdint>
#include <span>

namespace crtdisplaykit {

/// Decodes a PNG to premultiplied RGBA8, the image's stored values without color management: gamma, chromaticity,
/// sRGB, and ICC chunks are ignored, and 16-bit channels keep their high byte. The header is checked against
/// `limits` before the raster is decoded. Throws `CRTImageError`.
CRTRGBImage decodePNG(std::span<const std::uint8_t> data, CRTPixelAspect pixelAspect = CRTPixelAspect::square(),
                      const CRTImageLimits& limits = {});

/// A decoded PNG, read as `kind` says. C64 art takes the proposed mapping, with fully transparent pixels drawn as index
/// 0, and always has the C64's pixel aspect. Any other picture keeps its own colors and has `pixelAspect`.
CRTPicture decodePNGPicture(std::span<const std::uint8_t> data, CRTPicture::Kind kind,
                            CRTPixelAspect pixelAspect = CRTPixelAspect::square(), const CRTImageLimits& limits = {});

/// As above, as C64 art when it is: at most sixteen colors, no partial transparency, and C64 colors, which
/// `C64ImageImportPreparation::prepareC64Art` decides.
CRTPicture decodePNGPicture(std::span<const std::uint8_t> data,
                            CRTPixelAspect pixelAspect = CRTPixelAspect::square(), const CRTImageLimits& limits = {});

} // namespace crtdisplaykit
