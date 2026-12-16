#pragma once

#include "Core.hpp"

#include <array>

namespace crtdisplaykit {

/// CRT-Geom Deluxe's settings: its curvature switch, nine of the preset's MAME sliders, and three of MAME's color
/// sliders, in MAME's units. MAME 0.289's Deluxe preset supplies every value not listed here, and the defaults are the
/// preset with its colors unchanged, drawn flat. The renderer clamps each slider to its range, as MAME's slider menu
/// does.
struct CRTGeomDeluxeSettings {
    /// Draws the picture on a curved tube with rounded corners, as the preset does. Off, the default, draws it flat.
    bool curvature = false;
    /// MAME's "Screen Brightness": an offset added to every channel before the shader, with 1 adding nothing.
    double brightness = 1;
    /// MAME's "Screen Contrast": a gain on every channel before the shader, with 1 leaving it as it is.
    double contrast = 1;
    /// MAME's "Color Saturation", from its HLSL color pass: 0 is grey, 1 leaves the colors as they are.
    double saturation = 1;
    /// MAME's "Shadow mask strength": how much light the aperture mask blocks.
    double maskStrength = 0.4;
    /// MAME's "Shadow mask brightness boost": how much of the blocked light bright colors get back.
    double maskBrightBoost = 0.4;
    /// MAME's "Spot size minimum": the scanline beam's width at black, in scanlines.
    double spotSize = 0.3;
    /// MAME's "Spot size dilation": how much wider the beam grows at full brightness.
    double spotGrowth = 0.1;
    /// MAME's "Raster bloom amplitude": how much the picture grows and brightens with its average brightness.
    double rasterBloom = 0.01;
    /// MAME's "Halation amplitude": the share of each pixel taken by the blurred glow of the phosphors.
    double halation = 0.1;
    /// MAME's "Halation blur width": the glow's width, in 1/320ths of the picture's width.
    double blurWidth = 2.0;
    /// MAME's "Radius of curvature": the tube's radius, relative to its width; smaller is more curved.
    double radius = 3.5;
    /// MAME's "Gamma of simulated CRT": the tube's response, which shapes the beam, the glow, and the mask.
    double crtGamma = 2.4;

    friend bool operator==(const CRTGeomDeluxeSettings&, const CRTGeomDeluxeSettings&) = default;

    /// The sliders, with MAME's names, ranges, and steps: the color sliders, then the preset's sliders in the order of
    /// MAME's slider menu.
    enum class Setting {
        brightness, contrast, saturation,
        maskStrength, maskBrightBoost, spotSize, spotGrowth, rasterBloom, halation, blurWidth, radius, crtGamma,
    };
    static constexpr std::array<Setting, 12> allSettings = {
        Setting::brightness, Setting::contrast, Setting::saturation, Setting::maskStrength, Setting::maskBrightBoost,
        Setting::spotSize, Setting::spotGrowth, Setting::rasterBloom, Setting::halation, Setting::blurWidth,
        Setting::radius, Setting::crtGamma,
    };

    double& operator[](Setting setting);
    double operator[](Setting setting) const;

    /// MAME's name for the slider.
    static const char* title(Setting setting);
    /// The slider's range, lower and upper bound.
    static std::array<double, 2> range(Setting setting);
    /// The slider's step in MAME.
    static double step(Setting setting);
    /// The preset's value, or the value that leaves the colors as they are.
    static double defaultValue(Setting setting);
    /// `value` inside the range, or the preset's value for one that is not a number.
    static double clamp(Setting setting, double value);

    /// The settings with each slider inside its range.
    CRTGeomDeluxeSettings clamped() const;
};

} // namespace crtdisplaykit
