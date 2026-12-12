#pragma once

#include "crtdisplaykit/Core.hpp"

#include <cstdint>
#include <span>
#include <vector>

namespace crtdisplaykit::png {

struct DecodedPNG {
    int width = 0;
    int height = 0;
    /// Premultiplied RGBA8 of the stored values.
    std::vector<std::uint8_t> rgba;
};

/// `decodePNG`'s pixels before they become a `CRTRGBImage`.
DecodedPNG decode(std::span<const std::uint8_t> data, const CRTImageLimits& limits);

} // namespace crtdisplaykit::png
