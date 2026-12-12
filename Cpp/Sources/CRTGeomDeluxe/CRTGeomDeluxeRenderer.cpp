#include "../Core/Parallel.hpp"
#include "CRTGeomDeluxeInternal.hpp"

#include <algorithm>
#include <cmath>
#include <cstdlib>

/// MAME 0.289's CRT-Geom Deluxe preset on the CPU: a port of the Swift CPU renderer, whose passes follow
/// `CRTGeomDeluxe.metal` in the same order, with the same single-precision arithmetic, and with eight bits per channel
/// between passes, as the GPU's textures keep. Every expression keeps the Swift renderer's order of operations, and
/// nothing is fused, so the results differ only where the platforms' `powf`, `expf`, `sinf`, `cosf`, and `acosf` do.
namespace crtdisplaykit::deluxe {

namespace {

/// Swift's `Float.pi`, which is rounded toward zero rather than to the nearest `float`.
constexpr float swiftFloatPi = 0x1.921fb4p+1f;

/// Swift's `Float.maximum` and `Float.minimum`: a number wins over not a number.
float maximum(float x, float y) {
    return (x > y || std::isnan(y)) ? x : y;
}

float minimum(float x, float y) {
    return (x <= y || std::isnan(y)) ? x : y;
}

/// Swift's generic `max` and `min`.
float swiftMax(float x, float y) {
    return y >= x ? y : x;
}

float swiftMin(float x, float y) {
    return y < x ? y : x;
}

float powf32(float x, float y) {
    return std::pow(x, y);
}

struct Float2 {
    float x;
    float y;

    float sum() const { return x + y; }
};

Float2 operator-(Float2 a, Float2 b) { return {a.x - b.x, a.y - b.y}; }
Float2 operator*(Float2 a, Float2 b) { return {a.x * b.x, a.y * b.y}; }
Float2 operator/(Float2 a, Float2 b) { return {a.x / b.x, a.y / b.y}; }
Float2 operator+(Float2 a, float s) { return {a.x + s, a.y + s}; }
Float2 operator-(Float2 a, float s) { return {a.x - s, a.y - s}; }
Float2 operator*(Float2 a, float s) { return {a.x * s, a.y * s}; }
Float2 operator/(Float2 a, float s) { return {a.x / s, a.y / s}; }
Float2 operator*(float s, Float2 a) { return {s * a.x, s * a.y}; }
Float2 operator-(float s, Float2 a) { return {s - a.x, s - a.y}; }

/// Swift's `pointwiseMin`: `b` where it is below `a`.
Float2 pointwiseMin(Float2 a, Float2 b) {
    return {b.x < a.x ? b.x : a.x, b.y < a.y ? b.y : a.y};
}

struct Float3 {
    float x;
    float y;
    float z;
};

Float3 operator+(Float3 a, Float3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
Float3 operator-(Float3 a, Float3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
Float3 operator*(Float3 a, Float3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
Float3 operator/(Float3 a, Float3 b) { return {a.x / b.x, a.y / b.y, a.z / b.z}; }
Float3 operator*(Float3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
Float3 operator/(Float3 a, float s) { return {a.x / s, a.y / s, a.z / s}; }
Float3 operator*(float s, Float3 a) { return {s * a.x, s * a.y, s * a.z}; }
Float3 operator/(float s, Float3 a) { return {s / a.x, s / a.y, s / a.z}; }
Float3 operator+(float s, Float3 a) { return {s + a.x, s + a.y, s + a.z}; }
Float3 operator-(Float3 a) { return {-a.x, -a.y, -a.z}; }
Float3& operator+=(Float3& a, Float3 b) {
    a = a + b;
    return a;
}

Float3 pow3(Float3 value, float exponent) {
    return {powf32(value.x, exponent), powf32(value.y, exponent), powf32(value.z, exponent)};
}

Float3 exp3(Float3 value) {
    return {std::exp(value.x), std::exp(value.y), std::exp(value.z)};
}

float clamp1(float value) {
    return minimum(maximum(value, 0), 1);
}

Float3 clamp3(Float3 value) {
    return {clamp1(value.x), clamp1(value.y), clamp1(value.z)};
}

struct Float4 {
    float x;
    float y;
    float z;
    float w;

    float sum() const { return x + y + z + w; }
};

Float4 operator/(Float4 a, float s) { return {a.x / s, a.y / s, a.z / s, a.w / s}; }

constexpr float viewDistance = 2;
constexpr Float2 tubeAspect{1, 0.75f};

Float2 projectTube(Float2 uv, float radius) {
    float r = maximum(std::sqrt((uv * uv).sum()), 1e-5f);
    Float2 surface = uv * (std::sin(r / radius) / r);
    float z = 1 - std::cos(r / radius);
    return viewDistance * surface / (viewDistance / radius + z);
}

// MARK: Planes

/// A working image as one of the shaders' eight-bit textures holds it, without the alpha the passes ignore.
struct Plane {
    int width = 0;
    int height = 0;
    /// RGB bytes, row by row.
    std::vector<std::uint8_t> rgb;

    /// A plane whose rows `rows` writes concurrently, each into its own part of the bytes.
    template <class Rows>
    Plane map(int outputWidth, int outputHeight, const Rows& rows) const {
        Plane output{outputWidth, outputHeight,
                     std::vector<std::uint8_t>(static_cast<std::size_t>(outputWidth) * outputHeight * 3)};
        const std::uint8_t* source = rgb.data();
        std::uint8_t* target = output.rgb.data();
        detail::parallelFor(outputHeight, [&](int y) { rows(source, y, target); });
        return output;
    }

    /// `crt_geom_deluxe_lowpass`: the horizontal low-pass filter, with black beyond the picture's sides.
    Plane lowpass(const std::array<float, 8>& taps) const {
        const std::array<float, 256>& unit = unitValues();
        int w = width;
        return map(width, height, [&](const std::uint8_t* source, int y, std::uint8_t* target) {
            std::size_t row = static_cast<std::size_t>(y) * w;
            for (int x = 0; x < w; ++x) {
                for (int channel = 0; channel < 3; ++channel) {
                    auto value = [&](int column) {
                        return column < 0 || column >= w ? 0.0f
                                                         : unit[source[(row + column) * 3 + channel]];
                    };
                    float color = value(x) * taps[0];
                    for (int offset = 1; offset <= 7; ++offset) {
                        color += value(x - offset) * taps[offset];
                        color += value(x + offset) * taps[offset];
                    }
                    target[(row + x) * 3 + channel] = textureByte(color);
                }
            }
        });
    }

    /// `crt_geom_deluxe_average8` down to one pixel: the picture's mean brightness. Each pass sums the bytes of 8x8
    /// blocks exactly and rounds their scaled sum half to even, as the kernel does.
    float meanBrightness() const {
        Plane level = *this;
        for (const Parameters::Reduction& reduction : Parameters::reductions(width, height)) {
            const Plane& input = level;
            float scale = reduction.gain / 64;
            Plane next = input.map(reduction.width, reduction.height,
                                   [&](const std::uint8_t* source, int y, std::uint8_t* target) {
                for (int x = 0; x < reduction.width; ++x) {
                    for (int channel = 0; channel < 3; ++channel) {
                        long long sum = 0;
                        for (int sourceY = y * 8; sourceY < std::min(y * 8 + 8, input.height); ++sourceY) {
                            for (int sourceX = x * 8; sourceX < std::min(x * 8 + 8, input.width); ++sourceX) {
                                sum += source[(static_cast<std::size_t>(sourceY) * input.width + sourceX) * 3
                                              + channel];
                            }
                        }
                        float mean = std::nearbyint(static_cast<float>(sum) * scale);
                        target[(static_cast<std::size_t>(y) * reduction.width + x) * 3 + channel] =
                            static_cast<std::uint8_t>(minimum(mean, 255));
                    }
                }
            });
            level = std::move(next);
        }
        const std::array<float, 256>& unit = unitValues();
        return (unit[level.rgb[0]] + unit[level.rgb[1]] + unit[level.rgb[2]]) / 3;
    }

    /// `crt_geom_deluxe_phosphor`: a held frame's light with its phosphors' afterglow. Each output byte depends only
    /// on its input byte, so the pass is two tables, one for the blue channel, whose stored age bits are cleared.
    Plane phosphor(float gamma) const {
        std::array<std::uint8_t, 512> tables = phosphorTables(gamma);
        Plane output = *this;
        for (std::size_t offset = 0; offset < output.rgb.size(); offset += 3) {
            output.rgb[offset] = tables[output.rgb[offset]];
            output.rgb[offset + 1] = tables[output.rgb[offset + 1]];
            output.rgb[offset + 2] = tables[256 + output.rgb[offset + 2]];
        }
        return output;
    }

    /// `crt_geom_deluxe_gaussian` along one axis: the halation blur in linear light, repeating the edge pixels.
    Plane gaussian(bool vertical, const std::array<float, 10>& taps, float gamma) const {
        std::array<float, 256> light = lightTable(gamma);
        int w = width;
        int h = height;
        return map(width, height, [&](const std::uint8_t* source, int y, std::uint8_t* target) {
            for (int x = 0; x < w; ++x) {
                for (int channel = 0; channel < 3; ++channel) {
                    float sum = 0;
                    for (int offset = -8; offset <= 8; ++offset) {
                        int sourceX = vertical ? x : std::clamp(x + offset, 0, w - 1);
                        int sourceY = vertical ? std::clamp(y + offset, 0, h - 1) : y;
                        sum += light[source[(static_cast<std::size_t>(sourceY) * w + sourceX) * 3 + channel]]
                            * taps[static_cast<std::size_t>(std::abs(offset))];
                    }
                    target[(static_cast<std::size_t>(y) * w + x) * 3 + channel] =
                        textureByte(powf32(sum * taps[9], 1 / gamma));
                }
            }
        });
    }
};

/// Indices through the canonical palette, or a full-color picture's premultiplied bytes, through `adjustment`.
Plane inputPlane(const CRTPicture& picture, const ColorAdjustment& adjustment) {
    Plane plane{picture.width(), picture.height(), {}};
    std::size_t pixels = static_cast<std::size_t>(plane.width) * plane.height;
    plane.rgb.resize(pixels * 3);
    if (const C64IndexedImage* image = picture.c64Image()) {
        std::array<C64RGBColor, 16> palette;
        for (std::size_t i = 0; i < palette.size(); ++i) {
            palette[i] = adjustment(canonicalPalette()[i]);
        }
        for (std::size_t offset = 0; offset < pixels; ++offset) {
            const C64RGBColor& color = palette[image->indices[offset]];
            plane.rgb[offset * 3] = color.r;
            plane.rgb[offset * 3 + 1] = color.g;
            plane.rgb[offset * 3 + 2] = color.b;
        }
    } else {
        const std::vector<std::uint8_t>& rgba = picture.rgbImage()->rgba();
        for (std::size_t offset = 0; offset < pixels; ++offset) {
            plane.rgb[offset * 3] = rgba[offset * 4];
            plane.rgb[offset * 3 + 1] = rgba[offset * 4 + 1];
            plane.rgb[offset * 3 + 2] = rgba[offset * 4 + 2];
        }
        adjustment.apply(plane.rgb, 3);
    }
    return plane;
}

// MARK: The final pass

/// `crt_geom_vertex` and `crt_geom_deluxe_fragment`: the beam, glow, mask, and tube of every output pixel.
class FinalPass {
public:
    FinalPass(const Parameters& parameters, bool curvature, float meanBrightness, const Plane& image,
              const Plane& blur)
        : parameters_(parameters), curvature_(curvature), image_(image), blur_(blur) {
        rasterBloom_ = 1 - parameters.rasterBloom * (meanBrightness - 0.5f);
        FinalConstants constants = finalConstants(parameters);
        stretch_ = constants.stretch;
        beamNorm_ = constants.beamNorm;
    }

    /// Renders the output. A fragment's `fwidth` differences its neighbors in a 2x2 quad, so the rows are shaded in
    /// pairs, from the tube coordinates of both rows, including the column past the right edge that an odd width
    /// leaves in the last quads.
    CRTRenderedImage render(int width, int height) const {
        CRTRenderedImage output{width, height,
                                std::vector<std::uint8_t>(static_cast<std::size_t>(width) * height * 4, 255)};
        int quadWidth = width + width % 2;
        auto rasterHeight = static_cast<float>(image_.height);
        detail::parallelFor((height + 1) / 2, [&](int quad) {
            int top = quad * 2;
            std::vector<Float2> tube(static_cast<std::size_t>(quadWidth) * 2);
            std::vector<float> rasterY(static_cast<std::size_t>(quadWidth) * 2);
            for (int row = 0; row < 2; ++row) {
                for (int x = 0; x < quadWidth; ++x) {
                    Float2 coordinates = tubeCoordinates(x, top + row, width, height);
                    tube[static_cast<std::size_t>(row * quadWidth + x)] = coordinates;
                    rasterY[static_cast<std::size_t>(row * quadWidth + x)] =
                        ((coordinates.y - 0.5f) * rasterBloom_ + 0.5f) * rasterHeight;
                }
            }
            for (int row = 0; row < 2 && top + row < height; ++row) {
                for (int x = 0; x < width; ++x) {
                    std::size_t here = static_cast<std::size_t>(row * quadWidth + x);
                    std::size_t left = static_cast<std::size_t>(row * quadWidth + (x & ~1));
                    float across = rasterY[left + 1] - rasterY[left];
                    float down = rasterY[static_cast<std::size_t>(quadWidth + x)] - rasterY[static_cast<std::size_t>(x)];
                    std::size_t offset = (static_cast<std::size_t>(top + row) * width + x) * 4;
                    if (!std::isfinite(tube[here].x) || !std::isfinite(tube[here].y)) {
                        output.rgba[offset] = 0;
                        output.rgba[offset + 1] = 0;
                        output.rgba[offset + 2] = 0;
                        continue;
                    }
                    float footprint = (std::fabs(across) + std::fabs(down)) / 3;
                    Float3 color = outputColor(shade(tube[here], footprint), x);
                    output.rgba[offset] = textureByte(color.x);
                    output.rgba[offset + 1] = textureByte(color.y);
                    output.rgba[offset + 2] = textureByte(color.z);
                }
            }
        });
        return output;
    }

private:
    static constexpr float spotGrowthPower = 3;

    const Parameters& parameters_;
    bool curvature_;
    const Plane& image_;
    const Plane& blur_;
    /// The raster bloom's scale, from the mean brightness of the picture.
    float rasterBloom_;
    /// The vertex shader's scale that fits the curved tube to the output.
    float stretch_;
    /// The beam's normalization, which the spot size and growth fix for the whole picture.
    float beamNorm_;

    Float2 curvedCoordinates(Float2 uv) const {
        float radius = parameters_.radius;
        float distance = viewDistance;
        Float2 xy = (uv - 0.5f) * tubeAspect * stretch_;
        float a = (xy * xy).sum() + distance * distance;
        float b = -2 * (radius * distance + distance * distance);
        float c = distance * distance + 2 * radius * distance;
        float t = (-b - std::sqrt(b * b - 4 * a * c)) / (2 * a);
        Float2 surface = (t * xy) / radius;
        float r = maximum(std::fabs(radius * std::acos(std::sqrt(1 - (surface * surface).sum()))), 1e-5f);
        return (surface * r / std::sin(r / radius)) / tubeAspect + 0.5f;
    }

    /// The tube's picture coordinates at an output pixel's center, before raster bloom.
    Float2 tubeCoordinates(int x, int y, int width, int height) const {
        Float2 uv{(static_cast<float>(x) + 0.5f) / static_cast<float>(width),
                  (static_cast<float>(y) + 0.5f) / static_cast<float>(height)};
        return curvature_ ? curvedCoordinates(uv) : (uv - 0.5f) / parameters_.overscan + 0.5f;
    }

    static float roundedCorner(Float2 uv) {
        const float size = 0.01f;
        const float smoothness = 1000;
        Float2 distance = pointwiseMin(uv, 1 - uv) * tubeAspect;
        Float2 inset = Float2{size, size} - pointwiseMin(distance, Float2{size, size});
        return clamp1((size - std::sqrt((inset * inset).sum())) * smoothness);
    }

    static Float4 lanczosWeights(float x) {
        auto tap = [](float phase) {
            float p = maximum(std::fabs(phase * swiftFloatPi), 1e-5f);
            return 2 * std::sin(p) * std::sin(p * 0.5f) / (p * p);
        };
        Float4 taps{tap(1 + x), tap(x), tap(1 - x), tap(2 - x)};
        return taps / taps.sum();
    }

    Float3 pixel(const Plane& plane, int x, int y) const {
        std::size_t offset = (static_cast<std::size_t>(y) * plane.width + x) * 3;
        const std::array<float, 256>& unit = unitValues();
        return {unit[plane.rgb[offset]], unit[plane.rgb[offset + 1]], unit[plane.rgb[offset + 2]]};
    }

    /// The four-tap scanline at a pixel in linear light, with black beyond the picture.
    Float3 scanline(int x, int y, Float4 taps) const {
        auto at = [&](int column) -> Float3 {
            if (column < 0 || y < 0 || column >= image_.width || y >= image_.height) {
                return {0, 0, 0};
            }
            return pixel(image_, column, y);
        };
        Float3 color = at(x - 1) * taps.x + at(x) * taps.y + at(x + 1) * taps.z + at(x + 2) * taps.w;
        return pow3(clamp3(color), parameters_.tubeGamma);
    }

    /// Three beam samples of one scanline across the output pixel's footprint.
    Float3 oversampledLine(float y, float step, Float3 color) const {
        Float3 width = parameters_.spotSize + parameters_.spotGrowth * pow3(color, spotGrowthPower);
        auto beam = [&](float distance) {
            Float3 offset = distance / width;
            return beamNorm_ * exp3(-offset * offset) / width;
        };
        return color * ((beam(y) + beam(y + step)) / 3 + beam(y - step) / 3);
    }

    /// A texel coordinate clamped to the texture, for coordinates of any size.
    static int index(float coordinate, int count) {
        return coordinate <= 0 ? 0 : coordinate >= static_cast<float>(count - 1) ? count - 1
                                                                                 : static_cast<int>(coordinate);
    }

    /// A raster coordinate's integer part, kept in range for coordinates far outside the picture.
    static int integer(float value) {
        return static_cast<int>(minimum(maximum(value, -1'000'000), 1'000'000));
    }

    /// The blurred glow, sampled bilinearly with the edge pixels repeated.
    Float3 glow(Float2 uv) const {
        Float2 texel = uv * Float2{static_cast<float>(blur_.width), static_cast<float>(blur_.height)} - 0.5f;
        Float2 base{std::floor(texel.x), std::floor(texel.y)};
        Float2 fraction = texel - base;
        int x0 = index(base.x, blur_.width);
        int x1 = index(base.x + 1, blur_.width);
        int y0 = index(base.y, blur_.height);
        int y1 = index(base.y + 1, blur_.height);
        Float3 top = pixel(blur_, x0, y0) + (pixel(blur_, x1, y0) - pixel(blur_, x0, y0)) * fraction.x;
        Float3 bottom = pixel(blur_, x0, y1) + (pixel(blur_, x1, y1) - pixel(blur_, x0, y1)) * fraction.x;
        return pow3(top + (bottom - top) * fraction.y, parameters_.tubeGamma);
    }

    Float3 outputColor(Float3 color, int x) const {
        Float3 mask = (x & 1) == 0 ? Float3{1, 0, 1} : Float3{0, 1, 0};
        const float brightFraction = 0.5f;
        float strength = parameters_.maskStrength;
        float floor = 1 - strength * (1 - parameters_.maskBrightBoost);
        float average = floor + (1 - floor) * brightFraction;
        Float3 dark = (1 - strength) * color + (strength * parameters_.maskBrightBoost) * color * color;
        Float3 bright = (average / brightFraction) * color - (1 / brightFraction - 1) * dark;
        Float3 masked = dark + (bright - dark) * mask;
        auto encoded = [](float value) {
            return value < 0.0031308f ? 12.92f * value : 1.055f * powf32(value, 1 / 2.4f) - 0.055f;
        };
        return {encoded(masked.x), encoded(masked.y), encoded(masked.z)};
    }

    /// The pixel's color before the mask, from its picture coordinates and the footprint of its scanline coordinate.
    Float3 shade(Float2 tube, float footprint) const {
        float corner = roundedCorner(tube);
        Float2 uv = (tube - 0.5f) * rasterBloom_ + 0.5f;
        Float2 raster = uv * Float2{static_cast<float>(image_.width), static_cast<float>(image_.height)}
            - Float2{0.5f, 0};
        Float2 floored{std::floor(raster.x), std::floor(raster.y)};
        Float2 fraction{minimum(raster.x - floored.x, 0x1.fffffep-1f), minimum(raster.y - floored.y, 0x1.fffffep-1f)};
        int x = integer(floored.x);
        int y = integer(floored.y);
        Float4 taps = lanczosWeights(fraction.x);
        float line = fraction.y - 0.5f;
        Float3 color = oversampledLine(line, footprint, scanline(x, y, taps))
            + oversampledLine(line + 1, footprint, scanline(x, y - 1, taps))
            + oversampledLine(line - 1, footprint, scanline(x, y + 1, taps));

        Float3 glowColor = glow(uv);
        Float2 distance = pointwiseMin(uv, 1 - uv) * tubeAspect / (parameters_.blurWidth / 320);
        // MAME smooths the edge of the halation with an approximation to the error function.
        auto edge = [](float d) {
            float gaussian = std::exp(-d * d);
            return (d < 0 ? -0.5f : 0.5f) * std::sqrt(1 - gaussian) * (1 + 0.1749f * gaussian) + 0.5f;
        };
        color += (glowColor * (edge(distance.x) * edge(distance.y)) - color) * parameters_.halation;
        return color * (corner * rasterBloom_);
    }
};

} // namespace

// MARK: Parameters

Parameters::Parameters(const CRTGeomDeluxeSettings& settings) {
    CRTGeomDeluxeSettings s = settings.clamped();
    radius = static_cast<float>(s.radius);
    tubeGamma = static_cast<float>(s.crtGamma);
    spotSize = static_cast<float>(s.spotSize);
    spotGrowth = static_cast<float>(s.spotGrowth);
    maskStrength = static_cast<float>(s.maskStrength);
    maskBrightBoost = static_cast<float>(s.maskBrightBoost);
    halation = static_cast<float>(s.halation);
    blurWidth = static_cast<float>(s.blurWidth);
    rasterBloom = static_cast<float>(s.rasterBloom);
    overscan = 1;
}

std::optional<std::array<float, 8>> Parameters::lowpassTaps(int width) {
    if (width < 960) {
        return std::nullopt;
    }
    float halfCutoff = 500 / static_cast<float>(width);
    float halfTransition = 40 / static_cast<float>(width);
    float start = halfCutoff - 0.5f * halfTransition;
    float end = halfCutoff + 0.5f * halfTransition;
    float overNyquist = swiftMax(0, end - 0.5f);
    std::array<float, 8> taps;
    taps[0] = end + start - overNyquist * overNyquist / (end - start);
    for (int offset = 1; offset <= 7; ++offset) {
        float angle = 2 * swiftFloatPi * static_cast<float>(offset);
        taps[static_cast<std::size_t>(offset)] =
            2 * (std::cos(angle * start) - std::cos(angle * swiftMin(end, 0.5f))) / (angle * angle * (end - start));
    }
    return taps;
}

std::array<std::array<float, 10>, 2> Parameters::gaussianTaps(int width, int height, float blurWidth) {
    std::array<std::array<float, 10>, 2> result;
    float extents[2] = {static_cast<float>(width), static_cast<float>(height) / 0.75f};
    for (int axis = 0; axis < 2; ++axis) {
        float radius = blurWidth * extents[axis] / 320;
        std::array<float, 10>& taps = result[static_cast<std::size_t>(axis)];
        for (int i = 0; i <= 8; ++i) {
            taps[static_cast<std::size_t>(i)] = std::exp(-static_cast<float>(i * i) / radius / radius);
        }
        float sum = 0;
        for (int i = 1; i <= 8; ++i) {
            sum += taps[static_cast<std::size_t>(i)];
        }
        taps[9] = 1 / (1 + 2 * sum);
    }
    return result;
}

std::vector<Parameters::Reduction> Parameters::reductions(int width, int height) {
    std::vector<Reduction> result;
    int reducedWidth = width;
    int reducedHeight = height;
    float normalization = 1 / static_cast<float>(width * height);
    do {
        reducedWidth = (reducedWidth + 7) / 8;
        reducedHeight = (reducedHeight + 7) / 8;
        normalization *= 64;
        bool last = reducedWidth == 1 && reducedHeight == 1;
        result.push_back({reducedWidth, reducedHeight, last ? normalization : 1});
    } while (reducedWidth > 1 || reducedHeight > 1);
    return result;
}

std::array<std::uint8_t, 512> phosphorTables(float gamma) {
    const std::array<float, 256>& unit = unitValues();
    auto light = [&](float color, float previous) {
        return textureByte(powf32(powf32(color, gamma) + 0.04f * powf32(previous, gamma), 1 / gamma));
    };
    std::array<std::uint8_t, 512> tables;
    for (std::size_t i = 0; i < 256; ++i) {
        tables[i] = light(unit[i], unit[i]);
        tables[256 + i] = light(unit[i], unit[i & 252]);
    }
    return tables;
}

std::array<float, 256> lightTable(float gamma) {
    const std::array<float, 256>& unit = unitValues();
    std::array<float, 256> light;
    for (std::size_t i = 0; i < 256; ++i) {
        light[i] = powf32(unit[i], gamma);
    }
    return light;
}

FinalConstants finalConstants(const Parameters& parameters) {
    Float2 centerToEdge = 0.5f * tubeAspect;
    Float2 projectedEdges{projectTube({centerToEdge.x, 0}, parameters.radius).x,
                          projectTube({0, centerToEdge.y}, parameters.radius).y};
    Float2 spans = 2 * projectedEdges / tubeAspect;
    float maxWidth = parameters.spotSize + parameters.spotGrowth;
    return {swiftMax(spans.x, spans.y), maxWidth / (1 + std::exp(-1 / (maxWidth * maxWidth)))};
}

// MARK: Colors

const std::array<float, 256>& unitValues() {
    static const std::array<float, 256> values = [] {
        std::array<float, 256> table;
        for (int i = 0; i < 256; ++i) {
            table[static_cast<std::size_t>(i)] = static_cast<float>(i) / 255;
        }
        return table;
    }();
    return values;
}

std::uint8_t textureByte(float value) {
    if (!(value > 0)) {
        return 0;
    }
    if (!(value < 1)) {
        return 255;
    }
    return static_cast<std::uint8_t>(std::nearbyint(value * 255));
}

ColorAdjustment::ColorAdjustment(const CRTGeomDeluxeSettings& settings) {
    CRTGeomDeluxeSettings s = settings.clamped();
    // MAME's sliders hold thousandths, which `float(newval) * 0.001F` turns into the screen's settings.
    float brightness = static_cast<float>(static_cast<std::int32_t>(std::round(s.brightness * 1000))) * 0.001f;
    float contrast = static_cast<float>(static_cast<std::int32_t>(std::round(s.contrast * 1000))) * 0.001f;
    if (brightness != 1 || contrast != 1) {
        std::array<std::uint8_t, 256> levels;
        for (int value = 0; value < 256; ++value) {
            // At MAME's default gamma of 1, whose power changes nothing.
            float unit = static_cast<float>(value) * (1.0f / 255.0f);
            float adjusted = swiftMin(swiftMax(unit * contrast + brightness - 1, 0), 1);
            // Truncated, as `u8(result * 255.0f)` does.
            levels[static_cast<std::size_t>(value)] = static_cast<std::uint8_t>(adjusted * 255);
        }
        levels_ = levels;
    }
    auto saturation = static_cast<float>(s.saturation);
    if (saturation != 1) {
        saturation_ = saturation;
    }
}

namespace {

void adjust(const std::optional<std::array<std::uint8_t, 256>>& levels, const std::optional<float>& saturation,
            std::uint8_t& r, std::uint8_t& g, std::uint8_t& b) {
    if (levels) {
        r = (*levels)[r];
        g = (*levels)[g];
        b = (*levels)[b];
    }
    if (!saturation) {
        return;
    }
    const std::array<float, 256>& unit = unitValues();
    float red = unit[r];
    float green = unit[g];
    float blue = unit[b];
    float grey = red * 0.299f + green * 0.587f + blue * 0.114f;
    r = textureByte(grey + (red - grey) * *saturation);
    g = textureByte(grey + (green - grey) * *saturation);
    b = textureByte(grey + (blue - grey) * *saturation);
}

} // namespace

C64RGBColor ColorAdjustment::operator()(C64RGBColor color) const {
    adjust(levels_, saturation_, color.r, color.g, color.b);
    return color;
}

void ColorAdjustment::apply(std::vector<std::uint8_t>& bytes, int stride) const {
    if (isIdentity()) {
        return;
    }
    std::size_t count = bytes.size() / static_cast<std::size_t>(stride);
    for (std::size_t pixel = 0; pixel < count; ++pixel) {
        std::size_t offset = pixel * static_cast<std::size_t>(stride);
        adjust(levels_, saturation_, bytes[offset], bytes[offset + 1], bytes[offset + 2]);
    }
}

// MARK: Rendering

CRTRenderedImage render(const CRTPicture& picture, const CRTGeomDeluxeSettings& settings, int width, int height) {
    Parameters parameters(settings);
    float gamma = parameters.tubeGamma;
    Plane input = inputPlane(picture, ColorAdjustment(settings));
    std::optional<std::array<float, 8>> lowpass = Parameters::lowpassTaps(input.width);
    Plane signal = lowpass ? input.lowpass(*lowpass) : std::move(input);
    std::array<std::array<float, 10>, 2> taps =
        Parameters::gaussianTaps(signal.width, signal.height, parameters.blurWidth);
    Plane phosphor = signal.phosphor(gamma);
    Plane blur = phosphor.gaussian(false, taps[0], gamma).gaussian(true, taps[1], gamma);
    FinalPass pass(parameters, settings.curvature, signal.meanBrightness(), phosphor, blur);
    return pass.render(width, height);
}

} // namespace crtdisplaykit::deluxe
