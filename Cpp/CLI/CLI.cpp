#include "CLI.hpp"

#include <crtdisplaykit/CRTDisplayKit.hpp>
#include <crtdisplaykit/VICEConfiguration.hpp>
#include <crtdisplaykit/Version.hpp>

#include <lodepng.h>

#include <algorithm>
#include <array>
#include <cctype>
#include <charconv>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <optional>
#include <string_view>
#include <system_error>
#include <utility>
#include <variant>

namespace crtdisplaykit::cli {

namespace {

namespace fs = std::filesystem;

// The Swift tool's usage, word for word.
constexpr std::string_view usage = R"USAGE(usage:
  crtdisplaykit input.png [output.png]
  crtdisplaykit --render 2x|3x [render options] input.png [output.png]
  crtdisplaykit --palette output.png [--config settings.json] [--vicii-model model]
  crtdisplaykit config
  crtdisplaykit --version
  crtdisplaykit --help

Without --render, crtdisplaykit writes a canonical indexed PNG of C64 art.
If output.png is omitted, the output is <input>-c64-indexed.png.

--render draws a picture through a CRT renderer: VICE for C64 art and
CRT-Geom Deluxe for anything else, unless --renderer chooses. 2x and 3x
keep the picture's pixel aspect; --square-pixels writes square pixels
instead. VICE reproduces VICE 3.10's PAL CRT emulation: for C64 art, 2x
is VICE's window at double size and 3x the same frame scaled up as VICE
shows it, with true aspect. Its settings use VICE's resource scales from
a VICE JSON configuration (crtdisplaykit config) and --vicii-model.
CRT-Geom Deluxe draws MAME 0.289's CRT-Geom Deluxe preset in the same
sizes. Images render as they are, without added borders, and C64 art
must be opaque.

--kind says what the picture is: c64 maps it to the C64's color indices,
whatever its colors, and rgb renders its own colors over black, with
square pixels or the pixels --pixel-aspect describes. Without it, a
picture is C64 art when it has at most 16 colors, no partial
transparency, and C64 colors, each within 22 (CIEDE2000) of the C64
color it maps to. Indexed export always maps the picture. VICE reads a
picture's own colors as colors of the canonical palette's space, so its
settings move them as they move the C64's colors; the VIC-II model does
not apply to them. If output.png is omitted, the output is
<input>-<renderer>-<scale>.png, with -curved before the scale when
curvature is on.

Indexed output uses the frozen VICE 3.10 8565 factory palette (125% color
and contrast), independent of display settings.
--palette writes VICE's colors without CRT effects as a PNG, 16x20 pixels
per color, for the same configuration and model as --render.

An output path ending in .pam writes a Netpbm PAM instead of a PNG, with
the same pixels uncompressed: RGBA for renders and palettes, and one
sample per pixel for indexed output, its canonical index, or 16 where
the pixel is transparent.

Options:
  --render 2x|3x
      Write a 2x or 3x CRT-filtered PNG.
  --renderer vice|crt-geom-deluxe
      Choose the renderer (default vice for C64 art, crt-geom-deluxe
      otherwise). --config and --vicii-model choose VICE, and
      --curvature, --no-curvature, and --crt-geom-deluxe-* choose
      CRT-Geom Deluxe.
  --kind c64|rgb
      Render the picture as C64 art or in its own colors, instead of
      deciding by its colors. C64 art has at most 16 colors.
  --pixel-aspect square|c64|amiga-pal|amiga-ntsc|snes|mega-drive|neo-geo|vga|<n>
      The pixel aspect (width over height) of a picture in its own
      colors, for 2x and 3x (default square). C64 art always uses the
      C64's PAL aspect.
  --full-color
      The same as --kind rgb.
  --curvature
      Draw CRT-Geom Deluxe's picture on a curved tube with rounded
      corners, as MAME's preset does.
  --no-curvature
      Draw CRT-Geom Deluxe's picture flat (default).
  --crt-geom-deluxe-brightness 0.1-2
  --crt-geom-deluxe-contrast 0.1-2
  --crt-geom-deluxe-saturation 0-4
      MAME's Screen Brightness, Screen Contrast, and Color Saturation
      for CRT-Geom Deluxe (default 1, which leaves the colors as they
      are).
  --palette output.png
      Write the 16-color display palette as a PNG.
  --config settings.json
      Use a VICE JSON configuration with --render or --palette.
  --vicii-model 6569r1|6569|8565
      Select the VIC-II model (default 8565), overriding the configuration.
  --square-pixels
      Render square pixels instead of the picture's pixel aspect.
  config
      Print the versioned default VICE configuration to standard output.
)USAGE";

/// A failure with its message and exit status, 64 for a usage error.
struct Failure {
    std::string message;
    int status;
};

struct HelpRequested {};

[[noreturn]] void usageError(std::string message) { throw Failure{std::move(message), 64}; }
[[noreturn]] void failure(std::string message) { throw Failure{std::move(message), 1}; }

std::string lowercased(std::string_view text) {
    std::string out(text);
    std::transform(out.begin(), out.end(), out.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return out;
}

bool startsWith(std::string_view text, std::string_view prefix) { return text.substr(0, prefix.size()) == prefix; }

// MARK: Paths, as UTF-8 on every system.

fs::path pathFromUTF8(const std::string& text) { return fs::path(std::u8string(text.begin(), text.end())); }

std::string utf8(const fs::path& path) {
    std::u8string text = path.u8string();
    return std::string(text.begin(), text.end());
}

/// An absolute path without `.` and `..` components, relative paths taken from the current directory.
fs::path resolvedPath(const std::string& path) { return fs::absolute(pathFromUTF8(path)).lexically_normal(); }

std::optional<std::vector<std::uint8_t>> readFile(const fs::path& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) return std::nullopt;
    std::vector<std::uint8_t> bytes((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
    if (in.bad()) return std::nullopt;
    return bytes;
}

/// Whether an output path names a PAM, which the tool writes instead of a PNG.
bool isPAM(const fs::path& path) { return lowercased(utf8(path.extension())) == ".pam"; }

/// Writes next to the destination, then renames, so that a reader never sees part of the file.
void writeFile(const std::vector<std::uint8_t>& bytes, const fs::path& path) {
    const std::string format = isPAM(path) ? "PAM" : "PNG";
    fs::path partial = path;
    partial += ".partial";
    {
        std::ofstream out(partial, std::ios::binary | std::ios::trunc);
        out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
        if (!out) {
            std::error_code ignored;
            fs::remove(partial, ignored);
            failure("could not write " + format + " at " + utf8(path));
        }
    }
    std::error_code error;
    fs::rename(partial, path, error);
    if (error) {
        std::error_code ignored;
        fs::remove(partial, ignored);
        failure("could not write " + format + " at " + utf8(path));
    }
}

/// The output path, `<input name>-<suffix>.png` in the current directory by default, after creating its directory.
fs::path resolvedOutputPath(const fs::path& input, const std::optional<std::string>& outputPath, const std::string& suffix) {
    fs::path path = outputPath ? resolvedPath(*outputPath)
                               : resolvedPath(utf8(input.stem()) + "-" + suffix + ".png");
    fs::create_directories(path.parent_path());
    return path;
}

// MARK: PNGs

/// Rendered RGBA as an 8-bit RGBA PNG tagged sRGB, as the Swift tool writes it.
std::vector<std::uint8_t> encodeRGBA(const CRTRenderedImage& image, const fs::path& path) {
    lodepng::State state;
    state.info_raw.colortype = LCT_RGBA;
    state.info_raw.bitdepth = 8;
    state.info_png.color.colortype = LCT_RGBA;
    state.info_png.color.bitdepth = 8;
    state.encoder.auto_convert = 0;
    state.info_png.srgb_defined = 1;
    state.info_png.srgb_intent = 0;
    std::vector<unsigned char> png;
    if (lodepng::encode(png, image.rgba, static_cast<unsigned>(image.width), static_cast<unsigned>(image.height), state)) {
        failure("could not write PNG at " + utf8(path));
    }
    return png;
}

/// A Netpbm PAM: a text header, then 8-bit samples, the top row first, uncompressed, so that a program can read the
/// pixels without a PNG decoder.
std::vector<std::uint8_t> encodePAM(int width, int height, int depth, std::string_view tupleType,
                                    const std::vector<std::uint8_t>& samples) {
    std::string header = "P7\nWIDTH " + std::to_string(width) + "\nHEIGHT " + std::to_string(height) + "\nDEPTH "
                       + std::to_string(depth) + "\nMAXVAL 255\nTUPLTYPE " + std::string(tupleType) + "\nENDHDR\n";
    std::vector<std::uint8_t> bytes(header.begin(), header.end());
    bytes.insert(bytes.end(), samples.begin(), samples.end());
    return bytes;
}

/// Rendered pixels as an RGBA PAM, or as a PNG.
std::vector<std::uint8_t> encodeRendered(const CRTRenderedImage& image, const fs::path& path) {
    return isPAM(path) ? encodePAM(image.width, image.height, 4, "RGB_ALPHA", image.rgba) : encodeRGBA(image, path);
}

CRTRGBImage decodeInput(const fs::path& path) {
    std::optional<std::vector<std::uint8_t>> data = readFile(path);
    if (!data) failure("could not decode PNG at " + utf8(path));
    try {
        return decodePNG(*data);
    } catch (const CRTImageError& error) {
        if (error.kind() == CRTImageError::Kind::unreadableImage) failure("could not decode PNG at " + utf8(path));
        throw;
    }
}

std::vector<bool> transparentPixelMask(const CRTRGBImage& image) {
    std::vector<bool> mask(static_cast<std::size_t>(image.width()) * static_cast<std::size_t>(image.height()));
    for (std::size_t i = 0; i < mask.size(); ++i) mask[i] = image.rgba()[i * 4 + 3] == 0;
    return mask;
}

std::pair<C64IndexedImage, std::string> indexedImage(const C64ImageImportAnalyzer::Analysis& analysis) {
    if (const C64IndexedImage* image = std::get_if<C64IndexedImage>(&analysis)) return {*image, "already canonical"};
    return {std::get<C64PaletteMappingProposal>(analysis).acceptedImage(), "mapped automatically"};
}

// MARK: Numbers, as Swift reads and prints them

/// A whole argument as a number, or nothing.
std::optional<double> parseDouble(const std::string& text) {
    if (text.empty() || std::isspace(static_cast<unsigned char>(text.front()))) return std::nullopt;
    char* end = nullptr;
    double value = std::strtod(text.c_str(), &end);
    if (end != text.c_str() + text.size()) return std::nullopt;
    return value;
}

std::optional<float> parseFloat(const std::string& text) {
    if (text.empty() || std::isspace(static_cast<unsigned char>(text.front()))) return std::nullopt;
    char* end = nullptr;
    float value = std::strtof(text.c_str(), &end);
    if (end != text.c_str() + text.size()) return std::nullopt;
    return value;
}

/// The shortest text that reads back as the value, with `.0` on a whole number, as Swift prints a `Float`.
std::string swiftDescription(float value) {
    char buffer[64];
    auto [end, error] = std::to_chars(buffer, buffer + sizeof buffer, value);
    std::string text(buffer, error == std::errc() ? end : buffer);
    if (text.find_first_of(".einf") == std::string::npos) text += ".0";
    return text;
}

/// A bound as the Swift tool prints it: whole numbers without a fraction.
std::string boundDescription(double value) {
    if (value == std::round(value)) return std::to_string(static_cast<long long>(value));
    char buffer[64];
    auto [end, error] = std::to_chars(buffer, buffer + sizeof buffer, value);
    return std::string(buffer, error == std::errc() ? end : buffer);
}

std::string format(const char* pattern, double value) {
    char buffer[64];
    std::snprintf(buffer, sizeof buffer, pattern, value);
    return buffer;
}

// MARK: Options

enum class PictureKind { c64, rgb };
enum class RendererChoice { vice, crtGeomDeluxe };

const char* rawValue(RendererChoice renderer) { return renderer == RendererChoice::vice ? "vice" : "crt-geom-deluxe"; }

/// CRT-Geom Deluxe's color sliders, under the names of <crt-monitor>'s attributes, in MAME's units.
struct ColorOption {
    const char* name;
    const char* label;
    CRTGeomDeluxeSettings::Setting setting;
};
constexpr std::array<ColorOption, 3> colorOptions = {{
    {"crt-geom-deluxe-brightness", "brightness", CRTGeomDeluxeSettings::Setting::brightness},
    {"crt-geom-deluxe-contrast", "contrast", CRTGeomDeluxeSettings::Setting::contrast},
    {"crt-geom-deluxe-saturation", "saturation", CRTGeomDeluxeSettings::Setting::saturation},
}};

/// The slider's value with as many decimals as its step has.
std::string displayString(CRTGeomDeluxeSettings::Setting setting, double value) {
    double step = CRTGeomDeluxeSettings::step(setting);
    return format(step == 0.001 ? "%.3f" : step == 0.1 ? "%.1f" : "%.2f", value);
}

int parseScale(const std::string& argument) {
    std::string value = lowercased(argument);
    if (value == "2" || value == "2x") return 2;
    if (value == "3" || value == "3x") return 3;
    usageError("invalid scale " + argument + "; expected 2 or 3");
}

std::string pixelAspectLabel(CRTPixelAspect aspect) {
    for (const CRTPixelAspectPreset& preset : CRTPixelAspect::presets()) {
        if (preset.aspect == aspect) return preset.name;
    }
    return swiftDescription(aspect.value());
}

VICESettings loadVICESettings(const fs::path& path) {
    std::optional<std::vector<std::uint8_t>> data = readFile(path);
    if (!data) failure("could not read configuration at " + utf8(path));
    try {
        return VICEConfiguration::settings(std::string_view(reinterpret_cast<const char*>(data->data()), data->size()));
    } catch (const VICEConfigurationError& error) {
        failure("invalid configuration at " + utf8(path) + ": " + error.what());
    }
}

struct RenderOptions {
    int scale = 2;
    bool squarePixels = false;
    /// What the picture is, from --kind or --full-color; nothing decides by its colors.
    std::optional<PictureKind> kind;
    /// Whether --full-color chose the kind, which the report names.
    bool usesFullColor = false;
    /// A picture in its own colors' pixel aspect; nothing is square.
    std::optional<CRTPixelAspect> pixelAspect;
    /// Chosen by --renderer or by a renderer's own options. Without either, the picture's default renderer draws it.
    std::optional<RendererChoice> renderer;
    VICESettings vice;
    std::optional<fs::path> configurationPath;
    CRTGeomDeluxeSettings deluxe;

    std::string defaultSuffix(RendererChoice choice) const {
        std::string curved = choice == RendererChoice::crtGeomDeluxe && deluxe.curvature ? "-curved" : "";
        return std::string(rawValue(choice)) + curved + "-" + std::to_string(scale) + "x";
    }
};

struct RenderCommand {
    fs::path input;
    std::optional<std::string> outputPath;
    /// Nothing for indexed PNG output.
    std::optional<RenderOptions> render;
};

RenderCommand parseRenderCommand(const std::vector<std::string>& arguments) {
    std::optional<int> renderScale;
    std::optional<RendererChoice> renderer;
    std::optional<fs::path> configurationPath;
    // Set by --curvature or --no-curvature; otherwise CRT-Geom Deluxe's default, flat.
    std::optional<bool> curvature;
    bool usesSquarePixels = false;
    std::optional<PictureKind> kind;
    bool usesFullColor = false;
    std::vector<std::pair<CRTGeomDeluxeSettings::Setting, double>> deluxeColors;
    std::optional<VICIIModel> model;
    std::optional<CRTPixelAspect> pixelAspect;
    std::vector<std::string> positional;

    for (std::size_t index = 0; index < arguments.size(); ++index) {
        const std::string& argument = arguments[index];
        // The value of an option written as `--name value` or `--name=value`.
        auto value = [&](const char* name) {
            std::string option = std::string("--") + name;
            if (argument == option) {
                if (++index >= arguments.size()) usageError(std::string("missing value for --") + name);
                return arguments[index];
            }
            return argument.substr(option.size() + 1);
        };
        auto matches = [&](const char* name) {
            std::string option = std::string("--") + name;
            return argument == option || startsWith(argument, option + "=");
        };

        if (argument == "--help" || argument == "-h") {
            throw HelpRequested{};
        } else if (matches("render")) {
            renderScale = parseScale(value("render"));
        } else if (matches("renderer")) {
            std::string choice = value("renderer");
            std::string name = lowercased(choice);
            if (name == "vice") {
                renderer = RendererChoice::vice;
            } else if (name == "crt-geom-deluxe") {
                renderer = RendererChoice::crtGeomDeluxe;
            } else {
                usageError("invalid renderer " + choice + "; expected vice or crt-geom-deluxe");
            }
        } else if (matches("kind")) {
            std::string choice = value("kind");
            std::string name = lowercased(choice);
            if (name == "c64") {
                kind = PictureKind::c64;
            } else if (name == "rgb") {
                kind = PictureKind::rgb;
            } else {
                usageError("invalid kind " + choice + "; expected c64 or rgb");
            }
        } else if (argument == "--curvature") {
            curvature = true;
        } else if (argument == "--no-curvature") {
            curvature = false;
        } else if (matches("config")) {
            bool attached = argument != "--config";
            std::string path = value("config");
            if (attached && path.empty()) usageError("missing value for --config");
            configurationPath = resolvedPath(path);
        } else if (argument == "--vicii-model") {
            if (++index >= arguments.size()) usageError("missing value for --vicii-model");
            model = viciiModel(arguments[index]);
            if (!model) usageError("invalid VIC-II model " + arguments[index] + "; expected 6569r1, 6569, or 8565");
        } else if (matches("pixel-aspect")) {
            std::string text = value("pixel-aspect");
            std::optional<CRTPixelAspect> aspect;
            for (const CRTPixelAspectPreset& preset : CRTPixelAspect::presets()) {
                if (lowercased(text) == preset.name) aspect = preset.aspect;
            }
            if (!aspect) {
                if (std::optional<float> number = parseFloat(text)) aspect = CRTPixelAspect::make(*number);
            }
            if (!aspect) {
                std::string names;
                for (const CRTPixelAspectPreset& preset : CRTPixelAspect::presets()) {
                    names += (names.empty() ? "" : ", ") + std::string(preset.name);
                }
                usageError("invalid pixel aspect " + text + "; expected " + names + ", or a number from 0.25 to 4");
            }
            pixelAspect = aspect;
        } else if (argument == "--square-pixels") {
            usesSquarePixels = true;
        } else if (argument == "--full-color") {
            usesFullColor = true;
        } else if (auto option = std::find_if(colorOptions.begin(), colorOptions.end(),
                                              [&](const ColorOption& option) { return matches(option.name); });
                   option != colorOptions.end()) {
            std::string text = value(option->name);
            std::array<double, 2> range = CRTGeomDeluxeSettings::range(option->setting);
            std::optional<double> number = parseDouble(text);
            if (!number || !(*number >= range[0] && *number <= range[1])) {
                usageError("invalid --" + std::string(option->name) + " " + text + "; expected a number from "
                           + boundDescription(range[0]) + " to " + boundDescription(range[1]));
            }
            deluxeColors.emplace_back(option->setting, *number);
        } else if (startsWith(argument, "-")) {
            usageError("unknown option " + argument);
        } else {
            positional.push_back(argument);
        }
    }

    if (positional.empty()) usageError("missing input path");
    if (positional.size() > 2) usageError("too many arguments");
    if (usesFullColor) {
        if (kind == PictureKind::c64) usageError("--full-color is --kind rgb and does not go with --kind c64");
        kind = PictureKind::rgb;
    }

    RenderCommand command;
    if (renderScale) {
        // A renderer's own options choose it, as --renderer does.
        bool usesVICEOptions = configurationPath || model;
        bool usesDeluxeOptions = curvature.has_value() || !deluxeColors.empty();
        if (usesVICEOptions && usesDeluxeOptions) {
            usageError("--curvature, --no-curvature, and --crt-geom-deluxe-* are CRT-Geom Deluxe options; --config "
                       "and --vicii-model are VICE options");
        }
        if (usesVICEOptions) {
            if (renderer == RendererChoice::crtGeomDeluxe) usageError("--config and --vicii-model require --renderer vice");
            renderer = RendererChoice::vice;
        }
        if (usesDeluxeOptions) {
            if (renderer == RendererChoice::vice) {
                usageError("--curvature, --no-curvature, and --crt-geom-deluxe-* require --renderer crt-geom-deluxe");
            }
            renderer = RendererChoice::crtGeomDeluxe;
        }
        RenderOptions options;
        options.scale = *renderScale;
        options.squarePixels = usesSquarePixels;
        options.kind = kind;
        options.usesFullColor = usesFullColor;
        options.pixelAspect = pixelAspect;
        options.renderer = renderer;
        options.deluxe.curvature = curvature.value_or(options.deluxe.curvature);
        for (const auto& [setting, number] : deluxeColors) options.deluxe[setting] = number;
        options.vice = configurationPath ? loadVICESettings(*configurationPath) : VICESettings{};
        if (model) options.vice.model = *model;
        options.configurationPath = configurationPath;
        command.render = options;
    } else {
        if (configurationPath) usageError("--config requires --render 2x or --render 3x");
        if (usesSquarePixels || kind || model || renderer || curvature || pixelAspect
            || !deluxeColors.empty()) {
            usageError("render options require --render 2x or --render 3x");
        }
    }
    command.input = resolvedPath(positional[0]);
    if (positional.size() > 1) command.outputPath = positional[1];
    return command;
}

// MARK: Commands

void runIndexed(const RenderCommand& command, std::string& out) {
    CRTRGBImage decoded = decodeInput(command.input);
    auto [image, kind] = indexedImage(C64ImageImportAnalyzer::analyze(decoded.rgba(), decoded.width(), decoded.height()));
    out += "input file: " + utf8(command.input) + "\n";
    out += "crtdisplaykit\n";
    out += "import: " + kind + "\n";
    out += "input: " + std::to_string(image.width) + "x" + std::to_string(image.height) + " indexed C64 pixels\n";
    std::vector<bool> transparent = transparentPixelMask(decoded);
    fs::path output = resolvedOutputPath(command.input, command.outputPath, "c64-indexed");
    bool anyTransparent = std::find(transparent.begin(), transparent.end(), true) != transparent.end();
    std::vector<std::uint8_t> bytes;
    if (isPAM(output)) {
        // The indices the PNG holds, 16 where it is transparent.
        std::vector<std::uint8_t> indices = image.indices;
        for (std::size_t i = 0; i < indices.size(); ++i) {
            if (transparent[i]) indices[i] = 16;
        }
        bytes = encodePAM(image.width, image.height, 1, "GRAYSCALE", indices);
        out += "output: canonical indexed PAM\n";
        out += std::string("transparency: ") + (anyTransparent ? "index 16" : "none") + "\n";
    } else {
        bytes = C64IndexedPNGEncoder::encode(image, transparent);
        out += "output: canonical indexed PNG\n";
        out += std::string("transparency: ") + (anyTransparent ? "palette entry 16" : "none") + "\n";
    }
    writeFile(bytes, output);
    out += "bytes: " + std::to_string(bytes.size()) + "\n";
    out += "wrote: " + utf8(output) + "\n";
}

/// Pictures render through the chosen renderer, or VICE for C64 art and CRT-Geom Deluxe for anything else. --kind says
/// which a picture is. Without it, a picture is not C64 art when C64 import refuses it, for more than sixteen colors or
/// partial transparency, or its colors are not C64 colors. It then renders its own colors over black with its pixel
/// aspect, square unless --pixel-aspect says otherwise.
void runRender(const RenderCommand& command, const RenderOptions& options, std::string& out) {
    CRTRGBImage decoded = decodeInput(command.input);
    std::optional<std::pair<C64IndexedImage, std::string>> c64;
    std::string fullColorReason;
    if (options.kind == PictureKind::rgb) {
        fullColorReason = options.usesFullColor ? "--full-color" : "--kind rgb";
    } else {
        try {
            C64ImageImportAnalyzer::Analysis analysis =
                C64ImageImportAnalyzer::analyze(decoded.rgba(), decoded.width(), decoded.height());
            const auto* proposal = std::get_if<C64PaletteMappingProposal>(&analysis);
            if (!options.kind && proposal && !proposal->hasC64Colors()) {
                fullColorReason = format("not C64 colors, one is %.1f from its nearest",
                                         proposal->largestProposedColorDistance());
            } else {
                c64 = indexedImage(analysis);
            }
        } catch (const C64ImportError& error) {
            if (options.kind) {
                throw;
            } else if (error.kind() == C64ImportError::Kind::tooManyColors) {
                fullColorReason = std::to_string(error.value()) + " colors";
            } else if (error.kind() == C64ImportError::Kind::partiallyTransparentPixel) {
                fullColorReason = "partial transparency";
            } else {
                throw;
            }
        }
    }
    out += "input file: " + utf8(command.input) + "\n";
    out += "crtdisplaykit\n";

    std::optional<CRTPicture> picture;
    if (c64) {
        std::vector<bool> transparent = transparentPixelMask(decoded);
        if (std::find(transparent.begin(), transparent.end(), true) != transparent.end()) {
            failure("cannot render an image with transparency; use default indexed PNG output");
        }
        if (options.pixelAspect) {
            failure("--pixel-aspect applies to pictures in their own colors; C64 art uses the C64's PAL aspect "
                    "unless --kind rgb is given");
        }
        out += "import: " + c64->second + "\n";
        out += "input: " + std::to_string(c64->first.width) + "x" + std::to_string(c64->first.height)
             + " indexed C64 pixels\n";
        picture = CRTPicture::c64(c64->first);
    } else {
        decoded.pixelAspect = options.pixelAspect.value_or(CRTPixelAspect::square());
        out += "import: full color (" + fullColorReason + "), drawn over black\n";
        out += "input: " + std::to_string(decoded.width()) + "x" + std::to_string(decoded.height())
             + " sRGB pixels, pixel aspect " + pixelAspectLabel(decoded.pixelAspect) + "\n";
        picture = CRTPicture::rgb(decoded);
    }

    RendererChoice renderer = options.renderer.value_or(
        picture->defaultRenderer().viceSettings() ? RendererChoice::vice : RendererChoice::crtGeomDeluxe);
    CRTDisplayOutput output = options.squarePixels ? CRTDisplayOutput::squarePixels(options.scale)
                            : options.scale == 2   ? CRTDisplayOutput::presentation2x()
                                                   : CRTDisplayOutput::presentation3x();
    CRTRenderedImage rendered;
    if (renderer == RendererChoice::vice) {
        rendered = CRTRenderer::vice(options.vice).render(*picture, output);
        // The VIC-II model chooses the sixteen measured colors, which a full-color picture does not use.
        out += c64 ? std::string("renderer: VICE, VIC-II ") + name(options.vice.model) + "\n" : "renderer: VICE\n";
        out += "settings: " + (options.configurationPath ? utf8(*options.configurationPath) : "default") + "\n";
    } else {
        rendered = CRTRenderer::crtGeomDeluxe(options.deluxe).render(*picture, output);
        out += "renderer: CRT-Geom Deluxe (MAME 0.289 preset)\n";
    }
    if (renderer == RendererChoice::crtGeomDeluxe) {
        if (options.deluxe.curvature) out += "curvature: on\n";
        bool adjusted = std::any_of(colorOptions.begin(), colorOptions.end(), [&](const ColorOption& option) {
            return options.deluxe[option.setting] != CRTGeomDeluxeSettings::defaultValue(option.setting);
        });
        if (adjusted) {
            std::string colors;
            for (const ColorOption& option : colorOptions) {
                colors += (colors.empty() ? "" : ", ") + std::string(option.label) + " "
                        + displayString(option.setting, options.deluxe[option.setting]);
            }
            out += "colors: " + colors + "\n";
        }
    }
    if (options.squarePixels) out += "pixels: square\n";
    fs::path outputPath = resolvedOutputPath(command.input, command.outputPath, options.defaultSuffix(renderer));
    writeFile(encodeRendered(rendered, outputPath), outputPath);
    out += "scale: " + std::to_string(options.scale) + "x\n";
    out += "output: " + std::to_string(rendered.width) + "x" + std::to_string(rendered.height) + " RGBA\n";
    out += "bytes: " + std::to_string(rendered.rgba.size()) + "\n";
    out += "wrote: " + utf8(outputPath) + "\n";
}

/// Writes VICE's display palette for a VICE configuration and `--vicii-model`, as `--render` takes them.
void runPalette(const std::vector<std::string>& arguments, std::string& out) {
    if (arguments.empty() || startsWith(arguments[0], "-")) usageError("--palette requires an output PNG");
    std::optional<fs::path> configurationPath;
    std::optional<VICIIModel> model;
    for (std::size_t index = 1; index < arguments.size(); ++index) {
        const std::string& argument = arguments[index];
        if (argument == "--config") {
            if (++index >= arguments.size()) usageError("missing value for --config");
            configurationPath = resolvedPath(arguments[index]);
        } else if (argument == "--vicii-model") {
            if (++index >= arguments.size()) usageError("missing value for --vicii-model");
            model = viciiModel(arguments[index]);
            if (!model) usageError("invalid VIC-II model " + arguments[index] + "; expected 6569r1, 6569, or 8565");
        } else if (startsWith(argument, "--config=")) {
            std::string path = argument.substr(std::string_view("--config=").size());
            if (path.empty()) usageError("missing value for --config");
            configurationPath = resolvedPath(path);
        } else {
            usageError("unknown option " + argument);
        }
    }
    VICESettings settings = configurationPath ? loadVICESettings(*configurationPath) : VICESettings{};
    if (model) settings.model = *model;
    fs::path output = resolvedPath(arguments[0]);
    fs::create_directories(output.parent_path());

    std::array<C64RGBColor, 16> palette = settings.displayPalette();
    constexpr int swatchWidth = 16;
    constexpr int swatchHeight = 20;
    CRTRenderedImage image;
    image.width = static_cast<int>(palette.size()) * swatchWidth;
    image.height = swatchHeight;
    image.rgba.resize(static_cast<std::size_t>(image.width) * image.height * 4);
    for (int y = 0; y < swatchHeight; ++y) {
        for (int x = 0; x < image.width; ++x) {
            const C64RGBColor& color = palette[static_cast<std::size_t>(x / swatchWidth)];
            std::size_t offset = (static_cast<std::size_t>(y) * image.width + x) * 4;
            image.rgba[offset] = color.r;
            image.rgba[offset + 1] = color.g;
            image.rgba[offset + 2] = color.b;
            image.rgba[offset + 3] = 255;
        }
    }
    writeFile(encodeRendered(image, output), output);
    out += "crtdisplaykit\n";
    out += "output: display palette " + std::to_string(image.width) + "x" + std::to_string(image.height) + " RGBA\n";
    out += "wrote: " + utf8(output) + "\n";
}

} // namespace

Result run(const std::vector<std::string>& arguments) {
    Result result;
    try {
        if (!arguments.empty() && arguments[0] == "config") {
            if (arguments.size() != 1) usageError("config does not accept arguments");
            result.output = VICEConfiguration::defaultJSON() + "\n";
        } else if (arguments.size() == 1 && arguments[0] == "--version") {
            result.output = std::string(CRTDisplayKitVersion::current) + "\n";
        } else if (!arguments.empty() && arguments[0] == "--palette") {
            runPalette(std::vector<std::string>(arguments.begin() + 1, arguments.end()), result.output);
        } else {
            RenderCommand command = parseRenderCommand(arguments);
            if (command.render) {
                runRender(command, *command.render, result.output);
            } else {
                runIndexed(command, result.output);
            }
        }
    } catch (const HelpRequested&) {
        result.output += usage;
    } catch (const Failure& failure) {
        result.errors += "error: " + failure.message + "\n\n" + std::string(usage);
        result.status = failure.status;
    } catch (const std::exception& error) {
        result.errors += "error: " + std::string(error.what()) + "\n\n" + std::string(usage);
        result.status = 1;
    }
    return result;
}

} // namespace crtdisplaykit::cli
