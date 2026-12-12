#include "VICEInternal.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <limits>
#include <numbers>

namespace crtdisplaykit {

const char* name(VICIIModel model) {
    switch (model) {
    case VICIIModel::mos6569R1: return "6569R1";
    case VICIIModel::mos6569: return "6569";
    case VICIIModel::mos8565: return "8565";
    }
    return "8565";
}

std::optional<VICIIModel> viciiModel(const std::string& text) {
    std::string lowered = text;
    std::transform(lowered.begin(), lowered.end(), lowered.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    for (VICIIModel model : {VICIIModel::mos6569R1, VICIIModel::mos6569, VICIIModel::mos8565}) {
        std::string candidate = name(model);
        std::transform(candidate.begin(), candidate.end(), candidate.begin(),
                       [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        if (candidate == lowered) {
            return model;
        }
    }
    return std::nullopt;
}

namespace vice {

namespace {

/// Measured values in index order. Each literal converts with one correct rounding: luminances and amplitudes to
/// `double`, angles to `float`, as the Swift renderer parses its decimal text.
struct Measurement {
    double luminance;
    float evenAngle;
    double evenAmplitude;
    float oddAngle;
    double oddAmplitude;
    int sign;
};

constexpr std::array<Measurement, colorCount> measurements6569 = {{
    {0.000, 0.0f, 0.000, 0.0f, 0.000, 0},
    {1.000, 0.0f, 0.000, 0.0f, 0.000, 0},
    {0.306, 89.00f, 0.202, 102.00f, 0.232, 1},
    {0.639, 89.25f, 0.191, 101.75f, 0.228, -1},
    {0.363, -131.50f, 0.226, -120.50f, 0.211, -1},
    {0.500, 235.45f, 0.222, 247.95f, 0.205, 1},
    {0.237, -372.40f, 0.234, 3.60f, 0.200, 1},
    {0.763, -11.40f, 0.231, 2.60f, 0.191, -1},
    {0.363, -58.00f, 0.213, -45.50f, 0.221, -1},
    {0.237, 140.00f, 0.226, 153.00f, 0.202, 1},
    {0.500, 89.00f, 0.202, 102.00f, 0.232, 1},
    {0.306, 0.0f, 0.000, 0.0f, 0.000, 0},
    {0.461, 0.0f, 0.000, 0.0f, 0.000, 0},
    {0.763, -124.55f, 0.222, -112.05f, 0.205, 1},
    {0.461, -372.40f, 0.234, 3.60f, 0.200, 1},
    {0.639, 0.0f, 0.000, 0.0f, 0.000, 0},
}};

/// The 8565's luminances and signs equal the 6569's; its angles and amplitudes differ.
constexpr std::array<Measurement, colorCount> measurements8565 = {{
    {0.000, 0.0f, 0.000, 0.0f, 0.000, 0},
    {1.000, 0.0f, 0.000, 0.0f, 0.000, 0},
    {0.306, 93.50f, 0.212, 111.50f, 0.215, 1},
    {0.639, 93.00f, 0.215, 110.00f, 0.217, -1},
    {0.363, -137.00f, 0.214, -121.00f, 0.213, -1},
    {0.500, 231.70f, 0.216, 245.70f, 0.212, 1},
    {0.237, -384.40f, 0.215, -5.40f, 0.213, 1},
    {0.763, -10.40f, 0.215, -19.40f, 0.214, -1},
    {0.363, -60.00f, 0.211, -48.00f, 0.215, -1},
    {0.237, 146.50f, 0.212, 145.50f, 0.213, 1},
    {0.500, 93.50f, 0.212, 111.50f, 0.215, 1},
    {0.306, 0.0f, 0.000, 0.0f, 0.000, 0},
    {0.461, 0.0f, 0.000, 0.0f, 0.000, 0},
    {0.763, -128.30f, 0.216, -114.30f, 0.212, 1},
    {0.461, -384.40f, 0.215, -5.40f, 0.213, 1},
    {0.639, 0.0f, 0.000, 0.0f, 0.000, 0},
}};

/// The 6569R1's chroma equals the 6569's; it has five luminance levels: 0, 0.237, 0.500, 0.763, and 1.
constexpr std::array<double, colorCount> luminances6569R1 = {
    0.000, 1.000, 0.237, 0.763, 0.500, 0.500, 0.237, 0.763,
    0.500, 0.237, 0.500, 0.237, 0.500, 0.763, 0.500, 0.763,
};

std::array<Measurement, colorCount> measurements(VICIIModel model) {
    switch (model) {
    case VICIIModel::mos6569R1: {
        std::array<Measurement, colorCount> values = measurements6569;
        for (int i = 0; i < colorCount; ++i) {
            values[i].luminance = luminances6569R1[i];
        }
        return values;
    }
    case VICIIModel::mos6569: return measurements6569;
    case VICIIModel::mos8565: return measurements8565;
    }
    return measurements8565;
}

LineColor lineColor(const Measurement& m, bool odd) {
    float y = static_cast<float>(m.luminance * 256);
    float amplitude = static_cast<float>((odd ? m.oddAmplitude : m.evenAmplitude) * 256);
    float a = amplitude / 1.75f;
    float phase = odd ? 180.0f : 0.0f;
    float t = (odd ? m.oddAngle : m.evenAngle) + phase;
    double radiansPerDegree = std::numbers::pi / 180;
    float u = static_cast<float>(static_cast<double>(a) * std::cos(static_cast<double>(t) * radiansPerDegree));
    float v = static_cast<float>(static_cast<double>(a) * std::sin(static_cast<double>(t) * radiansPerDegree));
    float p = u / 0.493111f;
    float q = v / 0.877283f;
    switch (m.sign) {
    case 0:
        p = 0;
        q = 0;
        break;
    case -1:
        p = -p;
        q = -q;
        break;
    default:
        break;
    }
    return {y, p, q};
}

struct ModelLines {
    std::array<LineColor, colorCount> even;
    std::array<LineColor, colorCount> odd;
};

ModelLines makeLines(VICIIModel model) {
    ModelLines lines;
    std::array<Measurement, colorCount> values = measurements(model);
    for (int i = 0; i < colorCount; ++i) {
        lines.even[i] = lineColor(values[i], false);
        lines.odd[i] = lineColor(values[i], true);
    }
    return lines;
}

const ModelLines& lines(VICIIModel model) {
    static const ModelLines r1 = makeLines(VICIIModel::mos6569R1);
    static const ModelLines m6569 = makeLines(VICIIModel::mos6569);
    static const ModelLines m8565 = makeLines(VICIIModel::mos8565);
    switch (model) {
    case VICIIModel::mos6569R1: return r1;
    case VICIIModel::mos6569: return m6569;
    case VICIIModel::mos8565: return m8565;
    }
    return m8565;
}

} // namespace

const std::array<LineColor, colorCount>& evenLine(VICIIModel model) {
    return lines(model).even;
}

const std::array<LineColor, colorCount>& oddLine(VICIIModel model) {
    return lines(model).odd;
}

std::int32_t truncated(float x) {
    if (!std::isfinite(x)) {
        return std::isnan(x) ? 0 : (x > 0 ? std::numeric_limits<std::int32_t>::max()
                                          : std::numeric_limits<std::int32_t>::min());
    }
    float t = std::trunc(x);
    if (t >= 2147483648.0f) {
        return std::numeric_limits<std::int32_t>::max();
    }
    if (t < -2147483648.0f) {
        return std::numeric_limits<std::int32_t>::min();
    }
    return static_cast<std::int32_t>(t);
}

// MARK: Tone curve

ToneCurve::ToneCurve(const VICESettings& settings)
    : brightness(static_cast<float>(settings.brightness - 1000) * 0.128f),
      contrast(static_cast<float>(settings.contrast) / 1000),
      gamma(static_cast<float>(settings.gamma) / 1000),
      shade(static_cast<float>(settings.scanlineShade) / 1000),
      factor(std::pow(255.0, static_cast<double>(1 - gamma))) {}

float ToneCurve::g(float x) const {
    float x1 = (x + brightness) * contrast;
    if (x1 <= 0) {
        return 0;
    }
    float value = static_cast<float>(factor * std::pow(static_cast<double>(x1), static_cast<double>(gamma)));
    // Swift's max(0, value): value unless it is below 0 or not a number.
    return value >= 0 ? value : 0;
}

// MARK: Tables

namespace {

/// Wrapping 32-bit multiplication, as Swift's `&*`.
std::int32_t wrappingMultiply(std::int32_t a, std::int32_t b) {
    return static_cast<std::int32_t>(static_cast<std::uint32_t>(a) * static_cast<std::uint32_t>(b));
}

std::int32_t wrappingNegate(std::int32_t a) {
    return static_cast<std::int32_t>(0u - static_cast<std::uint32_t>(a));
}

} // namespace

Tables::Tables(const VICESettings& settings)
    : Tables(settings, evenLine(settings.model).data(), oddLine(settings.model).data(), colorCount) {}

Tables::Tables(const VICESettings& settings, const std::vector<LineColor>& fullColor)
    : Tables(settings, fullColor.data(), nullptr, fullColor.size()) {}

Tables::Tables(const VICESettings& s, const LineColor* even, const LineColor* odd, std::size_t count) {
    chromaScale = (static_cast<float>(s.saturation) * 0.256f) * 1.75f;
    tint = truncated((static_cast<float>(s.tint) * 0.025f) - 25);
    auto ws = static_cast<std::int32_t>(64 * s.blur / 1000);
    sideWeight = ws;
    centerWeight = 255 - 2 * ws;
    oddLineGain = truncated(((static_cast<float>(s.oddLineOffset) * 0.00075f) + 0.25f) * 32);

    float scaleS = chromaScale;
    auto tintF = static_cast<float>(tint);
    luma.resize(count);
    side.resize(count);
    center.resize(count);
    evenU.resize(count);
    evenV.resize(count);
    oddU.resize(count);
    oddV.resize(count);
    for (std::size_t i = 0; i < count; ++i) {
        luma[i] = truncated(even[i].y * 256);
        side[i] = wrappingMultiply(luma[i], ws);
        center[i] = wrappingMultiply(luma[i], 255 - 2 * ws);
        evenU[i] = truncated(even[i].p * scaleS);
        evenV[i] = truncated((even[i].q + tintF) * scaleS);
        if (odd != nullptr) {
            oddU[i] = wrappingNegate(truncated(odd[i].p * scaleS));
            oddV[i] = wrappingNegate(truncated((odd[i].q - tintF) * scaleS));
        } else {
            oddU[i] = evenU[i];
            oddV[i] = evenV[i];
        }
    }

    ToneCurve curve(s);
    picture.reserve(pictureUpper - pictureLower + 1);
    for (int k = pictureLower; k <= pictureUpper; ++k) {
        picture.push_back(static_cast<std::uint8_t>(std::min(255, truncated(curve.g(static_cast<float>(k))))));
    }
    float shade = curve.shade;
    between.reserve(betweenUpper - betweenLower + 1);
    for (int n = betweenLower; n <= betweenUpper; ++n) {
        auto x = static_cast<float>(static_cast<double>(n) / 2);
        between.push_back(static_cast<std::uint8_t>(std::min(255, truncated(curve.g(x) * shade))));
    }
}

std::uint8_t Tables::pictureValue(std::int32_t channel) const {
    int k = std::clamp(static_cast<int>(channel), pictureLower, pictureUpper);
    return picture[static_cast<std::size_t>(k - pictureLower)];
}

std::uint8_t Tables::betweenValue(std::int32_t n) const {
    int k = std::clamp(static_cast<int>(n), betweenLower, betweenUpper);
    return between[static_cast<std::size_t>(k - betweenLower)];
}

// MARK: Full color

const FullColorCoefficients& fullColorCoefficients() {
    static const FullColorCoefficients coefficients = [] {
        VICESettings factory;
        double contrast = static_cast<double>(factory.contrast) / 1000;
        double saturation = static_cast<double>(factory.saturation) / 1000;
        // BT.601 luma weights, the ones VICE's palette conversion implies: 1.402 = 2(1 - kr), 1.772 = 2(1 - kb).
        double kr = 0.299;
        double kg = 0.587;
        double kb = 0.114;
        double p = contrast * 1.772 * saturation;
        double q = contrast * 1.402 * saturation;
        return FullColorCoefficients{
            static_cast<float>(kr / contrast), static_cast<float>(kg / contrast), static_cast<float>(kb / contrast),
            static_cast<float>(-kr / p), static_cast<float>(-kg / p), static_cast<float>((1 - kb) / p),
            static_cast<float>((1 - kr) / q), static_cast<float>(-kg / q), static_cast<float>(-kb / q),
        };
    }();
    return coefficients;
}

LineColor fullColorLineColor(std::uint8_t r, std::uint8_t g, std::uint8_t b) {
    const FullColorCoefficients& k = fullColorCoefficients();
    auto red = static_cast<float>(r);
    auto green = static_cast<float>(g);
    auto blue = static_cast<float>(b);
    float y = (k.yR * red + k.yG * green) + k.yB * blue;
    float p = (k.pR * red + k.pG * green) + k.pB * blue;
    float q = (k.qR * red + k.qG * green) + k.qB * blue;
    return {y, p, q};
}

} // namespace vice

// MARK: Palette

namespace {

/// Rounds a YCbCr conversion to a byte, then applies the tone curve and rounds again, as VICE does.
std::uint8_t paletteChannel(float value, const vice::ToneCurve& curve) {
    std::int32_t linear = std::clamp(vice::truncated(value + 0.5f), 0, 255);
    return static_cast<std::uint8_t>(std::min(vice::truncated(curve.g(static_cast<float>(linear)) + 0.5f), 255));
}

} // namespace

std::array<C64RGBColor, 16> VICESettings::displayPalette() const {
    float saturationScale = static_cast<float>(saturation) / 1000;
    float tintOffset = static_cast<float>(tint) / (2000.0f / 50.0f) - 25;
    vice::ToneCurve curve(*this);
    std::array<C64RGBColor, 16> palette;
    const auto& colors = vice::evenLine(model);
    for (int i = 0; i < vice::colorCount; ++i) {
        const vice::LineColor& color = colors[i];
        float cb = color.p * saturationScale;
        float cr = (color.q + tintOffset) * saturationScale;
        float r = color.y + 1.402f * cr;
        float g = color.y - 0.344136f * cb - 0.714136f * cr;
        float b = color.y + 1.772f * cb;
        palette[i] = {paletteChannel(r, curve), paletteChannel(g, curve), paletteChannel(b, curve)};
    }
    return palette;
}

} // namespace crtdisplaykit
