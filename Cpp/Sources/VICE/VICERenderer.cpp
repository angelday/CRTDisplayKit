#include "VICEInternal.hpp"

#include <string>

namespace crtdisplaykit {

namespace {

/// VICE's normal-border screen, its default, and its full-border screen, the most it shows at once.
constexpr int normalScreenWidth = 384;
constexpr int normalScreenHeight = 272;
constexpr int fullScreenWidth = 408;
constexpr int fullScreenHeight = 293;
/// The raster line of the display window's first line.
constexpr int displayWindowFirstRasterLine = 51;

} // namespace

int VICERenderer::firstRasterLine(int width, int height) {
    if (width == normalScreenWidth && height == normalScreenHeight) {
        return 16;
    }
    if (width == fullScreenWidth && height == fullScreenHeight) {
        return 8;
    }
    return displayWindowFirstRasterLine;
}

VICERenderer::Presentation VICERenderer::presentation(CRTDisplayOutput output, CRTPixelAspect pixelAspect,
                                                      int deviceScale) {
    VICEAspectMode trueAspect = pixelAspect == CRTPixelAspect::square() ? VICEAspectMode::off
                                                                        : VICEAspectMode::trueAspect;
    int scale = 0;
    VICEAspectMode aspectMode = trueAspect;
    switch (output.kind) {
    case CRTDisplayOutput::Kind::presentation2x: scale = 2; break;
    case CRTDisplayOutput::Kind::presentation3x: scale = 3; break;
    case CRTDisplayOutput::Kind::presentation: scale = output.scale; break;
    case CRTDisplayOutput::Kind::squarePixels:
        scale = output.scale;
        aspectMode = VICEAspectMode::off;
        break;
    }
    if (scale <= 0) {
        throw CRTRendererError(CRTRendererError::Kind::invalidScale, "invalid scale " + std::to_string(scale));
    }
    if (deviceScale <= 0) {
        throw CRTRendererError(CRTRendererError::Kind::invalidScale,
                               "invalid device scale " + std::to_string(deviceScale));
    }
    bool frameItself = scale == 2 && aspectMode == VICEAspectMode::off && deviceScale == 1;
    return {scale, aspectMode, !frameItself};
}

CRTImageSize VICERenderer::renderedSize(CRTDisplayOutput output, int width, int height, CRTPixelAspect pixelAspect,
                                        int deviceScale) {
    if (width <= 0 || height <= 0) {
        throw CRTRendererError(CRTRendererError::Kind::invalidDimensions,
                               "invalid dimensions " + std::to_string(width) + "x" + std::to_string(height));
    }
    Presentation mode = presentation(output, pixelAspect, deviceScale);
    CRTImageSize size = VICEPresentation::windowSize(2 * width, 2 * height, mode.scale, mode.aspectMode, pixelAspect);
    return {size.width * deviceScale, size.height * deviceScale};
}

CRTRenderedImage VICERenderer::renderFrame(const CRTPicture& picture, const VICESettings& settings) const {
    if (const C64IndexedImage* image = picture.c64Image()) {
        image->validate();
        return vice::renderFrame(image->indices.data(), image->width, image->height,
                                 firstRasterLine(image->width, image->height), settings);
    }
    return vice::renderFrame(*picture.rgbImage(), settings);
}

CRTRenderedImage VICERenderer::render(const CRTPicture& picture, const VICESettings& settings,
                                      CRTDisplayOutput output, int deviceScale) const {
    Presentation mode = presentation(output, picture.pixelAspect(), deviceScale);
    CRTRenderedImage frame = renderFrame(picture, settings);
    if (!mode.presents) {
        return frame;
    }
    return VICEPresentation::present(frame, mode.scale, deviceScale, mode.aspectMode, picture.pixelAspect());
}

} // namespace crtdisplaykit
