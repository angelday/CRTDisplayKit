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

/// A decoded PNG as C64 art when it is: at most sixteen colors, no partial transparency, and C64 colors, which
/// `C64ImageImportPreparation::prepareC64Art` decides. C64 art takes the proposed mapping, with fully transparent
/// pixels drawn as index 0. Anything else is read in its own colors with `pixelAspect`.
CRTPicture decodePNGPicture(std::span<const std::uint8_t> data,
                            CRTPixelAspect pixelAspect = CRTPixelAspect::square(), const CRTImageLimits& limits = {});

} // namespace crtdisplaykit
