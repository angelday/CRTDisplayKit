#pragma once

#include "CRTGeomDeluxe.hpp"
#include "Core.hpp"
#include "VICE.hpp"

#include <array>
#include <variant>

namespace crtdisplaykit {

/// Which renderer draws a picture, with its settings. This is the front door to rendering: it answers the output
/// size, display palette, and rendered pixels. Either renderer draws either kind of picture.
class CRTRenderer {
public:
    /// VICE 3.10's VIC-II PAL CRT emulation and the window presentation of its GTK3 frontend.
    static CRTRenderer vice(const VICESettings& settings = {}) { return CRTRenderer(settings); }
    /// MAME 0.289's CRT-Geom Deluxe preset.
    static CRTRenderer crtGeomDeluxe(const CRTGeomDeluxeSettings& settings = {}) { return CRTRenderer(settings); }

    const VICESettings* viceSettings() const { return std::get_if<VICESettings>(&settings_); }
    const CRTGeomDeluxeSettings* crtGeomDeluxeSettings() const {
        return std::get_if<CRTGeomDeluxeSettings>(&settings_);
    }

    /// The size in pixels that `render` produces for a picture of the given size and pixel aspect. Both renderers use
    /// VICE's window geometry. `deviceScale` is the display's device pixels per point.
    CRTImageSize renderedSize(CRTDisplayOutput output, int width, int height, CRTPixelAspect pixelAspect,
                              int deviceScale = 1) const;
    /// As above for a picture, after validating it.
    CRTImageSize renderedSize(CRTDisplayOutput output, const CRTPicture& picture, int deviceScale = 1) const;

    /// The sixteen colors the renderer draws C64 indices in without its CRT effects, in index order.
    std::array<C64RGBColor, 16> displayPalette() const;

    /// Renders on the CPU. A picture in its own colors is drawn over black. VICE leaves the outermost device columns
    /// transparent where its window is wider than its picture at device scales above one; every other pixel is opaque.
    CRTRenderedImage render(const CRTPicture& picture, CRTDisplayOutput output = CRTDisplayOutput::presentation3x(),
                            int deviceScale = 1) const;

    friend bool operator==(const CRTRenderer&, const CRTRenderer&) = default;

private:
    explicit CRTRenderer(const VICESettings& settings) : settings_(settings) {}
    explicit CRTRenderer(const CRTGeomDeluxeSettings& settings) : settings_(settings) {}

    std::variant<VICESettings, CRTGeomDeluxeSettings> settings_;
};

} // namespace crtdisplaykit
