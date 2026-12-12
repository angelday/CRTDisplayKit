#include "crtdisplaykit/CRTGeomDeluxe.hpp"

#include <cmath>

namespace crtdisplaykit {

double& CRTGeomDeluxeSettings::operator[](Setting setting) {
    switch (setting) {
    case Setting::brightness: return brightness;
    case Setting::contrast: return contrast;
    case Setting::saturation: return saturation;
    case Setting::maskStrength: return maskStrength;
    case Setting::maskBrightBoost: return maskBrightBoost;
    case Setting::spotSize: return spotSize;
    case Setting::spotGrowth: return spotGrowth;
    case Setting::rasterBloom: return rasterBloom;
    case Setting::halation: return halation;
    case Setting::blurWidth: return blurWidth;
    case Setting::radius: return radius;
    case Setting::crtGamma: return crtGamma;
    }
    return crtGamma;
}

double CRTGeomDeluxeSettings::operator[](Setting setting) const {
    return const_cast<CRTGeomDeluxeSettings&>(*this)[setting];
}

const char* CRTGeomDeluxeSettings::title(Setting setting) {
    switch (setting) {
    case Setting::brightness: return "Screen Brightness";
    case Setting::contrast: return "Screen Contrast";
    case Setting::saturation: return "Color Saturation";
    case Setting::maskStrength: return "Shadow mask strength";
    case Setting::maskBrightBoost: return "Shadow mask brightness boost";
    case Setting::spotSize: return "Spot size minimum";
    case Setting::spotGrowth: return "Spot size dilation";
    case Setting::rasterBloom: return "Raster bloom amplitude";
    case Setting::halation: return "Halation amplitude";
    case Setting::blurWidth: return "Halation blur width";
    case Setting::radius: return "Radius of curvature";
    case Setting::crtGamma: return "Gamma of simulated CRT";
    }
    return "";
}

std::array<double, 2> CRTGeomDeluxeSettings::range(Setting setting) {
    switch (setting) {
    case Setting::brightness:
    case Setting::contrast: return {0.1, 2};
    case Setting::saturation: return {0, 4};
    case Setting::maskStrength:
    case Setting::maskBrightBoost: return {0, 1};
    case Setting::spotSize: return {0.1, 0.5};
    case Setting::spotGrowth: return {0, 0.4};
    case Setting::rasterBloom: return {0, 0.1};
    case Setting::halation: return {0, 0.3};
    case Setting::blurWidth: return {0.1, 8};
    case Setting::radius: return {0.5, 10};
    case Setting::crtGamma: return {0.7, 4};
    }
    return {0, 1};
}

double CRTGeomDeluxeSettings::step(Setting setting) {
    switch (setting) {
    case Setting::contrast:
    case Setting::maskStrength:
    case Setting::maskBrightBoost:
    case Setting::crtGamma: return 0.05;
    case Setting::brightness:
    case Setting::saturation:
    case Setting::spotSize:
    case Setting::spotGrowth:
    case Setting::halation: return 0.01;
    case Setting::rasterBloom: return 0.001;
    case Setting::blurWidth:
    case Setting::radius: return 0.1;
    }
    return 0.01;
}

double CRTGeomDeluxeSettings::defaultValue(Setting setting) {
    return CRTGeomDeluxeSettings{}[setting];
}

double CRTGeomDeluxeSettings::clamp(Setting setting, double value) {
    if (std::isnan(value)) {
        return defaultValue(setting);
    }
    std::array<double, 2> bounds = range(setting);
    // Swift's min(max(value, lower), upper).
    double raised = bounds[0] >= value ? bounds[0] : value;
    return bounds[1] < raised ? bounds[1] : raised;
}

CRTGeomDeluxeSettings CRTGeomDeluxeSettings::clamped() const {
    CRTGeomDeluxeSettings value = *this;
    for (Setting setting : allSettings) {
        value[setting] = clamp(setting, value[setting]);
    }
    return value;
}

} // namespace crtdisplaykit
