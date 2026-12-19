#pragma once

#include "Core.hpp"

#include <array>
#include <optional>
#include <string>

namespace crtdisplaykit {

/// A PAL VIC-II chip model, as x64sc offers them. Each has its own measured color table; nothing else differs.
enum class VICIIModel {
    /// The first PAL VIC-II revision, with five luminance levels: x64sc's 6569R1, or "old PAL".
    mos6569R1,
    /// The original PAL VIC-II in its later revisions, with nine luminance levels.
    mos6569,
    /// The later PAL VIC-II, and x64sc's default.
    mos8565,
};

/// The model's name: `6569R1`, `6569`, or `8565`.
const char* name(VICIIModel model);
/// The model with a name, in any case, or nothing.
std::optional<VICIIModel> viciiModel(const std::string& name);

/// VICE's CRT settings as integers on VICE's resource scales, and the VIC-II model whose colors they apply to. The
/// defaults are VICE's factory color settings with x64sc's default VIC-II model, the 8565.
struct VICESettings {
    int brightness = 1000;
    int contrast = 1250;
    int saturation = 1250;
    int tint = 1000;
    int gamma = 1000;
    int blur = 500;
    int scanlineShade = 750;
    /// Accepted, but it has no effect for this color model.
    int oddLinePhase = 1250;
    int oddLineOffset = 750;
    /// VICE's "U-only Delayline" (1084 style) instead of the full PAL delay line.
    bool uOnlyDelayLine = false;
    /// The VIC-II model, a machine setting in VICE.
    VICIIModel model = VICIIModel::mos8565;

    friend bool operator==(const VICESettings&, const VICESettings&) = default;

    /// VICE's palette for these settings with its CRT filter off: the sixteen colors VICE draws without the CRT
    /// emulation, in index order. The canonical palette is the default settings' palette.
    std::array<C64RGBColor, 16> displayPalette() const;
};

/// How VICE fits the frame to its view. The filter is always VICE's default, bicubic.
enum class VICEAspectMode {
    /// Stretches the frame over the whole view.
    off,
    /// Keeps the picture's pixel aspect, the PAL pixel aspect for C64 art; VICE's default.
    trueAspect,
};

/// A view in points with an integer number of device pixels per point.
struct VICEView {
    int width = 0;
    int height = 0;
    int scale = 1;

    int deviceWidth() const { return width * scale; }
    int deviceHeight() const { return height * scale; }
};

/// Where the frame lands in a view and which texel coordinates each device pixel samples.
struct VICEPresentationGeometry {
    VICEView view;
    int textureWidth = 0;
    int textureHeight = 0;
    /// The image's share of the view's width and height.
    float sx = 1;
    float sy = 1;
    /// The image rectangle in device pixels, not rounded.
    float x0 = 0;
    float x1 = 0;
    float y0 = 0;
    float y1 = 0;
    /// The device pixel columns and rows whose centers lie inside the image rectangle: `[firstColumn, endColumn)`
    /// and `[firstRow, endRow)`.
    int firstColumn = 0;
    int endColumn = 0;
    int firstRow = 0;
    int endRow = 0;

    /// The geometry of a `textureWidth x textureHeight` texture in a view, or nothing for an empty view. True mode
    /// keeps `pixelAspect`.
    static std::optional<VICEPresentationGeometry> make(int textureWidth, int textureHeight, VICEView view,
                                                        VICEAspectMode aspectMode,
                                                        CRTPixelAspect pixelAspect = CRTPixelAspect::c64PAL());

    /// The horizontal texel coordinate that device pixel column `x` samples; texel `i` spans `[i, i + 1)`.
    float textureX(int column) const;
    /// The vertical texel coordinate that device pixel row `y` samples; texel row 0 is the top of the frame.
    float textureY(int row) const;
};

/// VICE's GTK3 window presentation of the rendered double-size frame.
namespace VICEPresentation {
/// The drawing area, in points, of VICE's window showing a rendered frame at an output scale.
CRTImageSize windowSize(int textureWidth, int textureHeight, int scale, VICEAspectMode aspectMode,
                        CRTPixelAspect pixelAspect = CRTPixelAspect::c64PAL());

/// Presents a rendered frame as VICE's window shows it at an output scale on a display with `deviceScale` device
/// pixels per point. Pixels outside the image are transparent.
CRTRenderedImage present(const CRTRenderedImage& frame, int scale, int deviceScale, VICEAspectMode aspectMode,
                         CRTPixelAspect pixelAspect);
} // namespace VICEPresentation

/// Renders pictures with VICE 3.10's VIC-II PAL CRT emulation: x64sc with the CRT filter at double size, and the
/// window presentation of its GTK3 frontend.
///
/// A row's output depends on whether its raster line is odd, so the first row's raster line follows from the image
/// size: a 384x272 screenshot of VICE's normal-border screen starts on line 16, a 408x293 one of its full-border
/// screen on line 8, and any other image on line 51, the display window's first line.
class VICERenderer {
public:
    /// VICE's double-size CRT output, `2 * width` by `2 * height`.
    CRTRenderedImage renderFrame(const CRTPicture& picture, const VICESettings& settings = {}) const;

    /// The picture as VICE shows it at an output size, in a window of VICE's on a display with `deviceScale` device
    /// pixels per point.
    CRTRenderedImage render(const CRTPicture& picture, const VICESettings& settings = {},
                            CRTDisplayOutput output = CRTDisplayOutput::presentation2x(), int deviceScale = 1) const;

    /// The size, in pixels, that `render` produces for a picture of the given size and pixel aspect.
    static CRTImageSize renderedSize(CRTDisplayOutput output, int width, int height,
                                     CRTPixelAspect pixelAspect = CRTPixelAspect::c64PAL(), int deviceScale = 1);

    /// The raster line VICE shows the first row of an image of the given size on.
    static int firstRasterLine(int width, int height);

    /// The scale and aspect mode of an output at a device scale, and whether the frame is presented in VICE's window:
    /// the scale 2 output with the aspect off at one pixel per point is the double-size frame itself.
    struct Presentation {
        int scale;
        VICEAspectMode aspectMode;
        bool presents;
    };
    static Presentation presentation(CRTDisplayOutput output, CRTPixelAspect pixelAspect = CRTPixelAspect::c64PAL(),
                                     int deviceScale = 1);
};

} // namespace crtdisplaykit
