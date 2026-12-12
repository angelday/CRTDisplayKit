#pragma once

#include "crtdisplaykit/CRTGeomDeluxe.hpp"

#include <array>
#include <cstdint>
#include <optional>
#include <vector>

namespace crtdisplaykit::deluxe {

/// The shader's parameters: the settings' sliders, clamped, and the flat picture's overscan.
struct Parameters {
    float radius;
    float tubeGamma;
    float spotSize;
    float spotGrowth;
    float maskStrength;
    float maskBrightBoost;
    float halation;
    float blurWidth;
    float rasterBloom;
    float overscan;

    explicit Parameters(const CRTGeomDeluxeSettings& settings);

    /// The horizontal low-pass filter's center tap and its taps 1 to 7 pixels away on either side, or nothing for a
    /// picture narrower than 960 pixels.
    static std::optional<std::array<float, 8>> lowpassTaps(int width);
    /// The halation blur's nine taps along each axis, then their normalization.
    static std::array<std::array<float, 10>, 2> gaussianTaps(int width, int height, float blurWidth);

    struct Reduction {
        int width;
        int height;
        float gain;
    };
    /// The sizes of the 8x8 averaging passes that reduce the picture to one pixel, with each pass's gain.
    static std::vector<Reduction> reductions(int width, int height);
};

/// The picture's colors before CRT-Geom Deluxe's passes: MAME's screen brightness and contrast, then the color
/// saturation of MAME's HLSL color pass, with eight bits per channel after each.
class ColorAdjustment {
public:
    explicit ColorAdjustment(const CRTGeomDeluxeSettings& settings);

    /// Whether every color stays as it is.
    bool isIdentity() const { return !levels_ && !saturation_; }
    C64RGBColor operator()(C64RGBColor color) const;
    /// Adjusts the first three bytes of every `stride` bytes.
    void apply(std::vector<std::uint8_t>& bytes, int stride) const;

private:
    std::optional<std::array<std::uint8_t, 256>> levels_;
    std::optional<float> saturation_;
};

/// Each byte's unit value, as the shaders' textures read it.
const std::array<float, 256>& unitValues();
/// A unit value written to an eight-bit texture: clamped, rounded to the nearest byte, half to even, and 0 for not a
/// number.
std::uint8_t textureByte(float value);

/// The phosphor pass's output byte for each input byte: 256 for red and green, then 256 for blue, whose stored age
/// bits are cleared.
std::array<std::uint8_t, 512> phosphorTables(float gamma);
/// Each byte's unit value to the power of the CRT gamma, the light the halation blur sums.
std::array<float, 256> lightTable(float gamma);

/// The final pass's values that the settings fix for the whole picture.
struct FinalConstants {
    /// The vertex shader's scale that fits the curved tube to the output.
    float stretch;
    /// The beam's normalization.
    float beamNorm;
};
FinalConstants finalConstants(const Parameters& parameters);

/// Renders on the CPU at an output size, with the same single-precision arithmetic as the Swift CPU renderer.
CRTRenderedImage render(const CRTPicture& picture, const CRTGeomDeluxeSettings& settings, int width, int height);

} // namespace crtdisplaykit::deluxe
