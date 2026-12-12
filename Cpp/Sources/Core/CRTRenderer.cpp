#include "crtdisplaykit/CRTRenderer.hpp"

#include "../CRTGeomDeluxe/CRTGeomDeluxeInternal.hpp"

namespace crtdisplaykit {

CRTImageSize CRTRenderer::renderedSize(CRTDisplayOutput output, int width, int height, CRTPixelAspect pixelAspect,
                                       int deviceScale) const {
    return VICERenderer::renderedSize(output, width, height, pixelAspect, deviceScale);
}

CRTImageSize CRTRenderer::renderedSize(CRTDisplayOutput output, const CRTPicture& picture, int deviceScale) const {
    picture.validate();
    return renderedSize(output, picture.width(), picture.height(), picture.pixelAspect(), deviceScale);
}

std::array<C64RGBColor, 16> CRTRenderer::displayPalette() const {
    if (const VICESettings* settings = viceSettings()) {
        return settings->displayPalette();
    }
    deluxe::ColorAdjustment adjustment(*crtGeomDeluxeSettings());
    std::array<C64RGBColor, 16> palette;
    for (std::size_t i = 0; i < palette.size(); ++i) {
        palette[i] = adjustment(canonicalPalette()[i]);
    }
    return palette;
}

CRTRenderedImage CRTRenderer::render(const CRTPicture& picture, CRTDisplayOutput output, int deviceScale) const {
    if (const VICESettings* settings = viceSettings()) {
        return VICERenderer().render(picture, *settings, output, deviceScale);
    }
    CRTImageSize size = renderedSize(output, picture, deviceScale);
    return deluxe::render(picture, *crtGeomDeluxeSettings(), size.width, size.height);
}

} // namespace crtdisplaykit
