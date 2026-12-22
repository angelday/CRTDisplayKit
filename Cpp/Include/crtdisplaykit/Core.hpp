#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <variant>
#include <vector>

namespace crtdisplaykit {

struct C64RGBColor {
    std::uint8_t r = 0;
    std::uint8_t g = 0;
    std::uint8_t b = 0;

    friend bool operator==(const C64RGBColor&, const C64RGBColor&) = default;
};

/// Frozen CRT-off colors of VICE 3.10's 8565 at its factory color settings, in index order.
const std::array<C64RGBColor, 16>& canonicalPalette();

struct CRTImageSize {
    int width = 0;
    int height = 0;

    friend bool operator==(const CRTImageSize&, const CRTImageSize&) = default;
};

/// Rendered pixels: tightly packed RGBA bytes, rows top first, sRGB-encoded.
///
/// Renderer output is opaque except where a renderer documents transparent pixels; transparent pixels are all zero,
/// so the bytes read the same as straight or premultiplied alpha.
struct CRTRenderedImage {
    int width = 0;
    int height = 0;
    std::vector<std::uint8_t> rgba;
};

/// The geometry of a rendered output. The renderer defines the exact sizes; see `CRTRenderer::renderedSize`.
struct CRTDisplayOutput {
    enum class Kind {
        /// The picture's pixel aspect at scale 2, VICE's window at double size for C64 art.
        presentation2x,
        /// The picture's pixel aspect at scale 3.
        presentation3x,
        /// The picture's pixel aspect at an integer scale.
        presentation,
        /// Square pixels at an integer scale.
        squarePixels,
    };

    Kind kind = Kind::presentation2x;
    /// The scale of `presentation` and `squarePixels`.
    int scale = 0;

    static CRTDisplayOutput presentation2x() { return {Kind::presentation2x, 0}; }
    static CRTDisplayOutput presentation3x() { return {Kind::presentation3x, 0}; }
    static CRTDisplayOutput presentation(int scale) { return {Kind::presentation, scale}; }
    static CRTDisplayOutput squarePixels(int scale) { return {Kind::squarePixels, scale}; }

    friend bool operator==(const CRTDisplayOutput&, const CRTDisplayOutput&) = default;
};

class CRTRendererError : public std::runtime_error {
public:
    enum class Kind {
        invalidDimensions,
        /// A count of indices, mask entries, or RGBA bytes that does not match the image's size.
        invalidIndexCount,
        invalidColorIndex,
        invalidScale,
        /// A palette without exactly sixteen colors.
        invalidPaletteCount,
        /// No GPU device, or its shaders, pipelines, or buffers could not be created.
        backendUnavailable,
        renderFailed,
    };

    CRTRendererError(Kind kind, const std::string& message) : std::runtime_error(message), kind_(kind) {}

    Kind kind() const { return kind_; }

private:
    Kind kind_;
};

/// Why a picture could not be read or taken as RGBA bytes.
class CRTImageError : public std::runtime_error {
public:
    enum class Kind {
        invalidDimensions,
        dimensionOverflow,
        invalidLimits,
        imageTooLarge,
        /// RGBA bytes that are not `width * height * 4` of them.
        invalidByteCount,
        /// A color channel above its pixel's alpha.
        invalidPremultipliedPixel,
        unreadableImage,
        imageConversionFailed,
    };

    CRTImageError(Kind kind, const std::string& message) : std::runtime_error(message), kind_(kind) {}

    Kind kind() const { return kind_; }

private:
    Kind kind_;
};

/// The largest picture a decoder accepts. Decoders check an image's header against the limits before decoding its
/// raster.
struct CRTImageLimits {
    int maximumPixelCount = 16'777'216;
    int maximumDimension = 16'384;

    /// The RGBA8 byte count of a picture of the given size within the limits.
    std::size_t validate(int width, int height) const;
    static std::size_t byteCount(int width, int height);
};

struct CRTPixelAspectPreset;

/// The shape of a picture's pixels as its system showed them on a 4:3 tube: a pixel's width divided by its height.
/// Presentation outputs apply it; square-pixel outputs ignore it.
///
/// C64 art always uses `c64PAL`, VICE's PAL aspect. A picture in its own colors is square unless it says otherwise.
/// The presets for other systems divide the square-pixel rate of a 240- or 288-line picture on a 4:3 tube,
/// 6 3/22 MHz for NTSC and 7.375 MHz for PAL, by the mode's pixel clock.
class CRTPixelAspect {
public:
    /// A pixel aspect from 1/4 to 4, or nothing for anything else.
    static std::optional<CRTPixelAspect> make(float value);
    /// As `make(float)`, rounded to `float`.
    static std::optional<CRTPixelAspect> make(double value) { return make(static_cast<float>(value)); }

    /// Width over height, as `float`, the precision of the presentation geometry.
    float value() const { return value_; }

    /// Square pixels.
    static CRTPixelAspect square();
    /// VICE's PAL pixel aspect, 0.93650794, which its true aspect mode applies to the C64's pixels.
    static CRTPixelAspect c64PAL();
    /// Amiga low resolution, 320 pixels wide, on PAL: 7.375 MHz over the 7.09379 MHz pixel clock.
    static CRTPixelAspect amigaPAL();
    /// Amiga low resolution, 320 pixels wide, on NTSC: 6/7.
    static CRTPixelAspect amigaNTSC();
    /// Super NES, 256 pixels wide, on NTSC: 8/7. The Mega Drive's 256-pixel mode has the same aspect.
    static CRTPixelAspect snes();
    /// Mega Drive, 320 pixels wide, on NTSC: 32/35.
    static CRTPixelAspect megaDrive();
    /// Neo Geo, 320 pixels wide, on its 60 Hz monitor: 45/44.
    static CRTPixelAspect neoGeo();
    /// VGA's 320x200 mode on a 4:3 monitor: 5/6.
    static CRTPixelAspect vga();

    /// The presets by the names the command-line tool takes.
    static const std::vector<CRTPixelAspectPreset>& presets();

    friend bool operator==(const CRTPixelAspect&, const CRTPixelAspect&) = default;

private:
    explicit CRTPixelAspect(float value) : value_(value) {}
    float value_ = 1;
};

struct CRTPixelAspectPreset {
    const char* name;
    CRTPixelAspect aspect;
};

/// A C64 picture as color indices, `0...15` in the canonical order, one byte per pixel, rows top first.
struct C64IndexedImage {
    int width = 0;
    int height = 0;
    std::vector<std::uint8_t> indices;

    void validate() const;

    friend bool operator==(const C64IndexedImage&, const C64IndexedImage&) = default;

    /// The image's indices when every pixel is a canonical color or fully transparent, which is index 0, or nothing.
    static std::optional<C64IndexedImage> fromCanonicalColors(int width, int height,
                                                              const std::vector<std::uint8_t>& rgba);

    /// The image drawn through a sixteen-color palette at its own size, one pixel per index. Every pixel is opaque.
    CRTRenderedImage pixels(const std::array<C64RGBColor, 16>& palette = canonicalPalette()) const;
};

/// A picture in its own colors, such as a screenshot of another system, a photo, or artwork with more than sixteen
/// colors. The bytes are sRGB-encoded RGBA8 with premultiplied alpha, top row first, so the color channels are the
/// picture over black. The renderers draw them that way and ignore alpha. Presentation outputs apply `pixelAspect`.
class CRTRGBImage {
public:
    /// Takes premultiplied RGBA8 bytes, `width * height * 4` of them. A color channel above its pixel's alpha throws
    /// `CRTImageError::Kind::invalidPremultipliedPixel`.
    CRTRGBImage(int width, int height, std::vector<std::uint8_t> rgba,
                CRTPixelAspect pixelAspect = CRTPixelAspect::square());

    int width() const { return width_; }
    int height() const { return height_; }
    const std::vector<std::uint8_t>& rgba() const { return rgba_; }

    /// The shape of the picture's pixels, which presentation outputs apply.
    CRTPixelAspect pixelAspect;

private:
    int width_;
    int height_;
    std::vector<std::uint8_t> rgba_;
};

class CRTRenderer;

/// What a renderer draws: C64 art as color indices, or any other picture in its own colors.
class CRTPicture {
public:
    /// How `decodePNGPicture` reads an image.
    enum class Kind {
        /// C64 art when it is, as `C64ImageImportPreparation::prepareC64Art` decides, and its own colors otherwise.
        automatic,
        /// C64 art, whatever its colors. One the import can't map throws its `C64ImportError`.
        c64,
        /// Its own colors, even C64 art's.
        rgb,
    };

    /// C64 art: VICE draws the indices as the VIC-II's colors, and presentation outputs apply `CRTPixelAspect::c64PAL`.
    static CRTPicture c64(C64IndexedImage image) { return CRTPicture(std::move(image)); }
    /// A picture in its own colors, with its own pixel aspect.
    static CRTPicture rgb(CRTRGBImage image) { return CRTPicture(std::move(image)); }

    const C64IndexedImage* c64Image() const { return std::get_if<C64IndexedImage>(&value_); }
    const CRTRGBImage* rgbImage() const { return std::get_if<CRTRGBImage>(&value_); }

    int width() const;
    int height() const;
    /// The shape of the picture's pixels, which presentation outputs apply: VICE's PAL aspect for C64 art.
    CRTPixelAspect pixelAspect() const;
    /// Validates C64 indices; an RGB image is valid by construction.
    void validate() const;
    /// VICE at its factory settings for C64 art, and CRT-Geom Deluxe's preset for any other picture.
    CRTRenderer defaultRenderer() const;

private:
    explicit CRTPicture(C64IndexedImage image) : value_(std::move(image)) {}
    explicit CRTPicture(CRTRGBImage image) : value_(std::move(image)) {}

    std::variant<C64IndexedImage, CRTRGBImage> value_;
};

} // namespace crtdisplaykit
