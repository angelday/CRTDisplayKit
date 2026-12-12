#pragma once

#include "crtdisplaykit/VICE.hpp"

#include <array>
#include <cstdint>
#include <vector>

/// The VICE renderer's stages, ports of the Swift renderer's internal types, which the tests check one by one.
namespace crtdisplaykit::vice {

/// One color's luminance and chroma in 0...255 units for one line kind.
struct LineColor {
    /// Luminance `Y`.
    float y = 0;
    /// Blue difference `P`.
    float p = 0;
    /// Red difference `Q`.
    float q = 0;
};

inline constexpr int colorCount = 16;

/// Even-line colors (phase 0) in index order.
const std::array<LineColor, colorCount>& evenLine(VICIIModel model);
/// Odd-line colors (phase 180) in index order.
const std::array<LineColor, colorCount>& oddLine(VICIIModel model);

/// Rounds toward zero; non-finite or out-of-range values, unreachable within the settings ranges, saturate.
std::int32_t truncated(float x);

/// The tone curve `G` shared by picture and between-line rows.
struct ToneCurve {
    float brightness;
    float contrast;
    float gamma;
    float shade;
    double factor;

    explicit ToneCurve(const VICESettings& settings);
    float g(float x) const;
};

/// Values derived from one settings change.
struct Tables {
    /// Chroma scale `S`.
    float chromaScale = 0;
    /// Whole-unit tint `T`.
    std::int32_t tint = 0;
    /// Side and center luma weights `ws` and `wc`.
    std::int32_t sideWeight = 0;
    std::int32_t centerWeight = 0;
    /// Odd-line chroma gain `K`; even lines use 32.
    std::int32_t oddLineGain = 0;
    static constexpr std::int32_t evenLineGain = 32;

    /// Per-entry tables: the model's sixteen indices, or a full-color picture's colors.
    std::vector<std::int32_t> luma;
    std::vector<std::int32_t> side;
    std::vector<std::int32_t> center;
    std::vector<std::int32_t> evenU;
    std::vector<std::int32_t> evenV;
    std::vector<std::int32_t> oddU;
    std::vector<std::int32_t> oddV;

    /// Tone curve for picture rows over channel values -256...511.
    std::vector<std::uint8_t> picture;
    static constexpr int pictureLower = -256;
    static constexpr int pictureUpper = 511;
    /// Shaded curve for between-line rows over the sum of two channel values, -512...1023, evaluated at half that sum.
    std::vector<std::uint8_t> between;
    static constexpr int betweenLower = -512;
    static constexpr int betweenUpper = 1023;

    /// The settings' model's sixteen indices.
    explicit Tables(const VICESettings& settings);
    /// Entries that are a full-color picture's colors: an entry has the same color on both line kinds, so its
    /// odd-line chroma equals its even-line chroma; the odd-line gain still applies.
    Tables(const VICESettings& settings, const std::vector<LineColor>& fullColor);

    std::uint8_t pictureValue(std::int32_t channel) const;
    std::uint8_t betweenValue(std::int32_t n) const;

private:
    Tables(const VICESettings& settings, const LineColor* even, const LineColor* odd, std::size_t count);
};

/// How a full-color pixel enters VICE's PAL filter: luminance `Y` and color differences `P` and `Q` as weighted sums of
/// its red, green and blue bytes, inverting the canonical palette's conversion.
struct FullColorCoefficients {
    float yR, yG, yB;
    float pR, pG, pB;
    float qR, qG, qB;
};
const FullColorCoefficients& fullColorCoefficients();
LineColor fullColorLineColor(std::uint8_t r, std::uint8_t g, std::uint8_t b);

/// The double-size frame of indices on raster lines from `firstRasterLine`; indices above 15 read as 15.
CRTRenderedImage renderFrame(const std::uint8_t* indices, int width, int height, int firstRasterLine,
                             const VICESettings& settings);
/// The double-size frame of a full-color picture's premultiplied RGBA bytes, drawn over black.
CRTRenderedImage renderFrame(const CRTRGBImage& picture, const VICESettings& settings);

/// The four texels and normalized bicubic weights each output position samples along one axis.
struct Taps {
    static constexpr int count = 4;
    std::vector<int> index;
    std::vector<float> weight;

    Taps(const std::vector<float>& coordinates, int texels);
};

float mitchellNetravali(float x);

} // namespace crtdisplaykit::vice
