#include "../Core/Parallel.hpp"
#include "VICEInternal.hpp"

#include <algorithm>
#include <cmath>

namespace crtdisplaykit {

namespace {

/// The device pixels whose centers lie in `[start, end)`.
std::pair<int, int> centers(float start, float end, int limit) {
    int first = std::min(limit, std::max(0, static_cast<int>(std::ceil(start - 0.5f))));
    int last = std::min(limit, std::max(first, static_cast<int>(std::ceil(end - 0.5f))));
    return {first, last};
}

float textureCoordinate(float center, float start, float end, int points, int texels) {
    float t = (center - start) / (end - start);
    return (0.5f + t * static_cast<float>(points - 1)) / static_cast<float>(points) * static_cast<float>(texels);
}

} // namespace

std::optional<VICEPresentationGeometry> VICEPresentationGeometry::make(int textureWidth, int textureHeight,
                                                                       VICEView view, VICEAspectMode aspectMode,
                                                                       CRTPixelAspect pixelAspect) {
    if (textureWidth <= 0 || textureHeight <= 0 || view.width <= 0 || view.height <= 0 || view.scale <= 0) {
        return std::nullopt;
    }
    VICEPresentationGeometry geometry;
    geometry.view = view;
    geometry.textureWidth = textureWidth;
    geometry.textureHeight = textureHeight;

    float viewAspect = static_cast<float>(view.width) / static_cast<float>(view.height);
    float aspect = static_cast<float>(textureWidth) / static_cast<float>(textureHeight) * pixelAspect.value();
    float sx = 1;
    float sy = 1;
    if (aspectMode == VICEAspectMode::trueAspect) {
        if (aspect < viewAspect) {
            sx = aspect / viewAspect;
        } else {
            sy = viewAspect / aspect;
        }
    }
    geometry.sx = sx;
    geometry.sy = sy;

    auto deviceWidth = static_cast<float>(view.deviceWidth());
    auto deviceHeight = static_cast<float>(view.deviceHeight());
    geometry.x0 = deviceWidth * (1 - sx) / 2;
    geometry.x1 = deviceWidth * (1 + sx) / 2;
    geometry.y0 = deviceHeight * (1 - sy) / 2;
    geometry.y1 = deviceHeight * (1 + sy) / 2;
    std::tie(geometry.firstColumn, geometry.endColumn) = centers(geometry.x0, geometry.x1, view.deviceWidth());
    std::tie(geometry.firstRow, geometry.endRow) = centers(geometry.y0, geometry.y1, view.deviceHeight());
    return geometry;
}

float VICEPresentationGeometry::textureX(int column) const {
    return textureCoordinate(static_cast<float>(column) + 0.5f, x0, x1, view.width, textureWidth);
}

float VICEPresentationGeometry::textureY(int row) const {
    return textureCoordinate(static_cast<float>(row) + 0.5f, y0, y1, view.height, textureHeight);
}

namespace vice {

float mitchellNetravali(float x) {
    const float b = 1.0f / 3.0f;
    const float c = 1.0f / 3.0f;
    float ax = std::fabs(x);
    if (ax < 1) {
        return ((12.0f - 9.0f * b - 6.0f * c) * ax * ax * ax + (-18.0f + 12.0f * b + 6.0f * c) * ax * ax
                + (6.0f - 2.0f * b)) / 6.0f;
    }
    if (ax < 2) {
        return ((-b - 6.0f * c) * ax * ax * ax + (6.0f * b + 30.0f * c) * ax * ax + (-12.0f * b - 48.0f * c) * ax
                + (8.0f * b + 24.0f * c)) / 6.0f;
    }
    return 0;
}

Taps::Taps(const std::vector<float>& coordinates, int texels) {
    index.reserve(coordinates.size() * count);
    weight.reserve(coordinates.size() * count);
    for (float p : coordinates) {
        float n = std::floor(p + 0.5f);
        float f = p + 0.5f - n;
        float w[4] = {mitchellNetravali(f + 1), mitchellNetravali(f), mitchellNetravali(1 - f),
                      mitchellNetravali(2 - f)};
        float sum = w[0] + w[1] + w[2] + w[3];
        for (int tap = 0; tap < 4; ++tap) {
            index.push_back(std::clamp(static_cast<int>(n) - 2 + tap, 0, texels - 1));
            weight.push_back(w[tap] / sum);
        }
    }
}

} // namespace vice

namespace VICEPresentation {

CRTImageSize windowSize(int textureWidth, int textureHeight, int scale, VICEAspectMode aspectMode,
                        CRTPixelAspect pixelAspect) {
    int width = textureWidth * scale / 2;
    int height = textureHeight * scale / 2;
    if (aspectMode == VICEAspectMode::off) {
        return {width, height};
    }
    return {static_cast<int>(std::ceil(static_cast<float>(width) * pixelAspect.value())), height};
}

namespace {

/// A unit value as a byte: clamped, then rounded half away from zero.
std::uint8_t byte(float value) {
    float clamped = std::min(1.0f, std::max(0.0f, value));
    return static_cast<std::uint8_t>(std::round(255 * clamped));
}

const std::array<float, 256>& unitValues() {
    static const std::array<float, 256> values = [] {
        std::array<float, 256> table;
        for (int i = 0; i < 256; ++i) {
            table[i] = static_cast<float>(i) / 255;
        }
        return table;
    }();
    return values;
}

} // namespace

/// Presents a rendered frame in a view, with transparent pixels around the image. Both axes' weights apply
/// separably, horizontal first, in `float` on `T / 255` without intermediate rounding.
CRTRenderedImage present(const CRTRenderedImage& frame, int scale, int deviceScale, VICEAspectMode aspectMode,
                         CRTPixelAspect pixelAspect) {
    if (scale <= 0 || deviceScale <= 0) {
        throw CRTRendererError(CRTRendererError::Kind::invalidScale, "scales must be positive");
    }
    CRTImageSize size = windowSize(frame.width, frame.height, scale, aspectMode, pixelAspect);
    VICEView view{size.width, size.height, deviceScale};
    std::optional<VICEPresentationGeometry> geometry =
        VICEPresentationGeometry::make(frame.width, frame.height, view, aspectMode, pixelAspect);
    if (!geometry) {
        throw CRTRendererError(CRTRendererError::Kind::invalidDimensions, "empty view");
    }
    int width = view.deviceWidth();
    int height = view.deviceHeight();
    CRTRenderedImage output{width, height,
                            std::vector<std::uint8_t>(static_cast<std::size_t>(width) * height * 4, 0)};
    int columnCount = geometry->endColumn - geometry->firstColumn;
    int rowCount = geometry->endRow - geometry->firstRow;
    if (columnCount <= 0 || rowCount <= 0) {
        return output;
    }

    std::vector<float> columnCoordinates;
    columnCoordinates.reserve(static_cast<std::size_t>(columnCount));
    for (int x = geometry->firstColumn; x < geometry->endColumn; ++x) {
        columnCoordinates.push_back(geometry->textureX(x));
    }
    std::vector<float> rowCoordinates;
    rowCoordinates.reserve(static_cast<std::size_t>(rowCount));
    for (int y = geometry->firstRow; y < geometry->endRow; ++y) {
        rowCoordinates.push_back(geometry->textureY(y));
    }
    vice::Taps columnTaps(columnCoordinates, frame.width);
    vice::Taps rowTaps(rowCoordinates, frame.height);
    const std::array<float, 256>& unit = unitValues();
    int imageWidth = columnCount;
    int sourceWidth = frame.width;
    constexpr int taps = vice::Taps::count;

    // Horizontal pass over every texture row into unit RGB values.
    std::vector<float> horizontal(static_cast<std::size_t>(frame.height) * imageWidth * 3);
    detail::parallelFor(frame.height, [&](int y) {
        std::size_t sourceRow = static_cast<std::size_t>(y) * sourceWidth * 4;
        std::size_t out = static_cast<std::size_t>(y) * imageWidth * 3;
        for (int j = 0; j < imageWidth; ++j) {
            float r = 0;
            float g = 0;
            float b = 0;
            for (int k = 0; k < taps; ++k) {
                float w = columnTaps.weight[static_cast<std::size_t>(j * taps + k)];
                std::size_t i = sourceRow + static_cast<std::size_t>(columnTaps.index[static_cast<std::size_t>(j * taps + k)]) * 4;
                r += w * unit[frame.rgba[i]];
                g += w * unit[frame.rgba[i + 1]];
                b += w * unit[frame.rgba[i + 2]];
            }
            horizontal[out] = r;
            horizontal[out + 1] = g;
            horizontal[out + 2] = b;
            out += 3;
        }
    });

    // Vertical pass into the image's device pixels.
    detail::parallelFor(rowCount, [&](int row) {
        std::size_t out = (static_cast<std::size_t>(geometry->firstRow + row) * width + geometry->firstColumn) * 4;
        for (int x = 0; x < imageWidth; ++x) {
            float r = 0;
            float g = 0;
            float b = 0;
            for (int k = 0; k < taps; ++k) {
                float w = rowTaps.weight[static_cast<std::size_t>(row * taps + k)];
                std::size_t i = (static_cast<std::size_t>(rowTaps.index[static_cast<std::size_t>(row * taps + k)])
                                     * imageWidth + x) * 3;
                r += w * horizontal[i];
                g += w * horizontal[i + 1];
                b += w * horizontal[i + 2];
            }
            output.rgba[out] = byte(r);
            output.rgba[out + 1] = byte(g);
            output.rgba[out + 2] = byte(b);
            output.rgba[out + 3] = 255;
            out += 4;
        }
    });
    return output;
}

} // namespace VICEPresentation

} // namespace crtdisplaykit
