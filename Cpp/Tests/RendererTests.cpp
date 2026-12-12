// Checks the C++ renderers against the vectors the Swift renderers pinned. Usage:
// crtdisplaykit-renderer-tests <Tests/CRTDisplayKitTests/Resources>
//
// VICE must match exactly: the color model, the tables, the bicubic taps, every frame and presentation of
// VICE/stage-vectors.json, VICE's conformance frames, VICE/renderer-vectors.json, and VICE/rgb-renderer-vectors.json.
// CRT-Geom Deluxe must stay within the tolerance of CRTGeomDeluxe/renderer-vectors.json. CRTDISPLAYKIT_DUMP_DIRECTORY
// receives the RGBA bytes of each output that does not match.
//
// Built with CRTDISPLAYKIT_TEST_VULKAN, as crtdisplaykit-vulkan-renderer-tests, it renders every frame and output
// through CRTVulkanRenderer instead, and also checks the background a recorded VICE render fills in.
// CRTDISPLAYKIT_VULKAN_DEVICE and CRTDISPLAYKIT_VULKAN_VALIDATION=1 then work as for the stage test.

#include "Support/TestSupport.hpp"
#include "VICE/VICEInternal.hpp"
#include "crtdisplaykit/CRTDisplayKit.hpp"
#ifdef CRTDISPLAYKIT_TEST_VULKAN
#include "crtdisplaykit/Vulkan.hpp"
#endif

#include <lodepng.h>

#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <fstream>
#include <map>
#include <memory>
#include <string>
#include <vector>

using namespace crtdisplaykit;
using testing::Json;

namespace {

int checks = 0;
int failures = 0;
const char* dumpDirectory = nullptr;

#ifdef CRTDISPLAYKIT_TEST_VULKAN
CRTVulkanRenderer* gpu = nullptr;
#endif

/// Renders through the renderer under test.
CRTRenderedImage render(const CRTRenderer& renderer, const CRTPicture& picture, CRTDisplayOutput output,
                        int deviceScale) {
#ifdef CRTDISPLAYKIT_TEST_VULKAN
    return gpu->render(picture, renderer, output, deviceScale);
#else
    return renderer.render(picture, output, deviceScale);
#endif
}

/// VICE's double-size frame of a picture, through the renderer under test: the square-pixel 2x output at one pixel
/// per point is the frame itself.
CRTRenderedImage renderFrame(const CRTPicture& picture, const VICESettings& settings) {
#ifdef CRTDISPLAYKIT_TEST_VULKAN
    return gpu->render(picture, CRTRenderer::vice(settings), CRTDisplayOutput::squarePixels(2), 1);
#else
    return VICERenderer().renderFrame(picture, settings);
#endif
}

bool check(bool passed, const std::string& label, const std::string& detail = "") {
    ++checks;
    std::printf("%s %s\n", passed ? "ok  " : "FAIL", label.c_str());
    if (!passed) {
        ++failures;
        if (!detail.empty()) {
            std::printf("    %s\n", detail.c_str());
        }
    }
    return passed;
}

void dump(const std::string& label, const CRTRenderedImage& image) {
    if (dumpDirectory == nullptr) {
        return;
    }
    std::string file = label;
    for (char& character : file) {
        if (!std::isalnum(static_cast<unsigned char>(character)) && character != '-') {
            character = '_';
        }
    }
    std::string path = std::string(dumpDirectory) + "/" + file + "-" + std::to_string(image.width) + "x"
        + std::to_string(image.height) + ".rgba";
    std::ofstream(path, std::ios::binary).write(reinterpret_cast<const char*>(image.rgba.data()),
                                                static_cast<std::streamsize>(image.rgba.size()));
    std::printf("    wrote %s\n", path.c_str());
}

/// Compares a rendered image with its size and SHA-256.
void checkImage(const std::string& label, const CRTRenderedImage& image, int width, int height,
                const std::string& sha256) {
    if (!check(image.width == width && image.height == height, label + " size",
               std::to_string(image.width) + "x" + std::to_string(image.height) + ", expected "
                   + std::to_string(width) + "x" + std::to_string(height))) {
        return;
    }
    std::string actual = testing::sha256(image.rgba);
    if (!check(actual == sha256, label, "expected " + sha256 + "\n    actual   " + actual)) {
        dump(label, image);
    }
}

std::vector<std::uint8_t> littleEndian(const std::vector<std::uint32_t>& words) {
    std::vector<std::uint8_t> bytes;
    bytes.reserve(words.size() * 4);
    for (std::uint32_t word : words) {
        for (int shift = 0; shift < 32; shift += 8) {
            bytes.push_back(static_cast<std::uint8_t>(word >> shift));
        }
    }
    return bytes;
}

std::vector<std::uint8_t> int32Bytes(const std::vector<std::int32_t>& values) {
    std::vector<std::uint32_t> words;
    for (std::int32_t value : values) {
        words.push_back(static_cast<std::uint32_t>(value));
    }
    return littleEndian(words);
}

std::vector<std::uint8_t> intBytes(const std::vector<int>& values) {
    return int32Bytes(std::vector<std::int32_t>(values.begin(), values.end()));
}

std::vector<std::uint8_t> floatBytes(const std::vector<float>& values) {
    std::vector<std::uint32_t> words;
    for (float value : values) {
        std::uint32_t word;
        std::memcpy(&word, &value, sizeof(word));
        words.push_back(word);
    }
    return littleEndian(words);
}

VICESettings viceSettings(const Json& json) {
    VICESettings settings;
    settings.brightness = static_cast<int>(json["brightness"].integer());
    settings.contrast = static_cast<int>(json["contrast"].integer());
    settings.saturation = static_cast<int>(json["saturation"].integer());
    settings.tint = static_cast<int>(json["tint"].integer());
    settings.gamma = static_cast<int>(json["gamma"].integer());
    settings.blur = static_cast<int>(json["blur"].integer());
    settings.scanlineShade = static_cast<int>(json["scanlineShade"].integer());
    settings.oddLinePhase = static_cast<int>(json["oddLinePhase"].integer());
    settings.oddLineOffset = static_cast<int>(json["oddLineOffset"].integer());
    settings.uOnlyDelayLine = json["uOnlyDelayLine"].boolean();
    if (json.has("model")) {
        std::optional<VICIIModel> model = viciiModel(json["model"].string());
        if (!model) {
            throw std::runtime_error("unknown VIC-II model " + json["model"].string());
        }
        settings.model = *model;
    }
    return settings;
}

CRTGeomDeluxeSettings deluxeSettings(const Json& json) {
    CRTGeomDeluxeSettings settings;
    settings.curvature = json["curvature"].boolean();
    settings.brightness = json["brightness"].real();
    settings.contrast = json["contrast"].real();
    settings.saturation = json["saturation"].real();
    settings.maskStrength = json["maskStrength"].real();
    settings.maskBrightBoost = json["maskBrightBoost"].real();
    settings.spotSize = json["spotSize"].real();
    settings.spotGrowth = json["spotGrowth"].real();
    settings.rasterBloom = json["rasterBloom"].real();
    settings.halation = json["halation"].real();
    settings.blurWidth = json["blurWidth"].real();
    settings.radius = json["radius"].real();
    settings.crtGamma = json["crtGamma"].real();
    return settings;
}

CRTDisplayOutput output(const std::string& name) {
    if (name == "presentation2x") return CRTDisplayOutput::presentation2x();
    if (name == "presentation3x") return CRTDisplayOutput::presentation3x();
    if (name == "square2x") return CRTDisplayOutput::squarePixels(2);
    if (name == "square3x") return CRTDisplayOutput::squarePixels(3);
    throw std::runtime_error("unknown output " + name);
}

CRTPixelAspect pixelAspect(float value) {
    std::optional<CRTPixelAspect> aspect = CRTPixelAspect::make(value);
    if (!aspect) {
        throw std::runtime_error("invalid pixel aspect " + std::to_string(value));
    }
    return *aspect;
}

int deviceScale(const Json& json) {
    return json.has("deviceScale") ? static_cast<int>(json["deviceScale"].integer()) : 1;
}

std::string hex(const C64RGBColor& color) {
    char text[7];
    std::snprintf(text, sizeof(text), "%02x%02x%02x", color.r, color.g, color.b);
    return text;
}

std::string hex(const std::array<C64RGBColor, 16>& palette) {
    std::string text;
    for (const C64RGBColor& color : palette) {
        text += hex(color) + " ";
    }
    return text;
}

/// A picture of the stage vectors' images table.
CRTPicture storedPicture(const Json& image) {
    int width = static_cast<int>(image["width"].integer());
    int height = static_cast<int>(image["height"].integer());
    std::vector<std::uint8_t> pixels = testing::base64Decode(image["pixels"].string());
    if (image["input"].string() == "indices") {
        return CRTPicture::c64(C64IndexedImage{width, height, std::move(pixels)});
    }
    return CRTPicture::rgb(CRTRGBImage(width, height, std::move(pixels)));
}

/// A PNG's own bytes, opaque, as the Swift vector tests read them.
CRTRGBImage pngImage(const std::string& path, CRTPixelAspect aspect = CRTPixelAspect::square()) {
    CRTRGBImage image = decodePNG(testing::readFile(path), aspect);
    std::vector<std::uint8_t> rgba = image.rgba();
    for (std::size_t offset = 3; offset < rgba.size(); offset += 4) {
        rgba[offset] = 255;
    }
    return CRTRGBImage(image.width(), image.height(), std::move(rgba), aspect);
}

/// A PNG in canonical colors as their indices.
C64IndexedImage canonicalImage(const std::string& path) {
    CRTRGBImage image = pngImage(path);
    std::optional<C64IndexedImage> indexed =
        C64IndexedImage::fromCanonicalColors(image.width(), image.height(), image.rgba());
    if (!indexed) {
        throw std::runtime_error(path + " is not in canonical colors");
    }
    return *indexed;
}

// MARK: VICE stage vectors

void checkColorModel(const Json& colorModel) {
    for (const std::string& key : colorModel.keys()) {
        std::optional<VICIIModel> model = viciiModel(key);
        if (!model) {
            throw std::runtime_error("unknown VIC-II model " + key);
        }
        for (bool odd : {false, true}) {
            const Json& stored = colorModel[key][odd ? "odd" : "even"];
            const auto& colors = odd ? vice::oddLine(*model) : vice::evenLine(*model);
            bool equal = stored.size() == colors.size();
            std::string detail;
            for (std::size_t i = 0; equal && i < colors.size(); ++i) {
                float expected[3] = {stored[i][0].number(), stored[i][1].number(), stored[i][2].number()};
                float actual[3] = {colors[i].y, colors[i].p, colors[i].q};
                for (int c = 0; c < 3; ++c) {
                    if (expected[c] != actual[c]) {
                        equal = false;
                        char text[160];
                        std::snprintf(text, sizeof(text), "index %zu component %d: expected %.9g, actual %.9g", i, c,
                                      static_cast<double>(expected[c]), static_cast<double>(actual[c]));
                        detail = text;
                    }
                }
            }
            check(equal, "color model " + key + (odd ? " odd" : " even"), detail);
        }
    }
}

void checkStageCase(const Json& vector, const Json& images) {
    const std::string& label = vector["label"].string();
    CRTPicture picture = storedPicture(images[vector["image"].string()]);
    if (const CRTRGBImage* rgb = picture.rgbImage()) {
        CRTRGBImage image = *rgb;
        image.pixelAspect = pixelAspect(vector["pixelAspect"].number());
        picture = CRTPicture::rgb(image);
    }
    check(picture.pixelAspect().value() == vector["pixelAspect"].number(), label + ": pixel aspect");
    VICESettings settings = viceSettings(vector["settings"]);

    vice::Tables tables(settings);
    std::vector<std::uint8_t> tableBytes;
    for (const auto* table : {&tables.side, &tables.center, &tables.evenU, &tables.evenV, &tables.oddU,
                              &tables.oddV}) {
        std::vector<std::uint8_t> bytes = int32Bytes(*table);
        tableBytes.insert(tableBytes.end(), bytes.begin(), bytes.end());
    }
    tableBytes.insert(tableBytes.end(), tables.picture.begin(), tables.picture.end());
    tableBytes.insert(tableBytes.end(), tables.between.begin(), tables.between.end());
    check(tableBytes == testing::base64Decode(vector["tables"].string()), label + ": tables");
    check(VICERenderer::firstRasterLine(picture.width(), picture.height()) == vector["firstRasterLine"].integer()
              && tables.oddLineGain == vector["oddLineGain"].integer()
              && settings.uOnlyDelayLine == vector["uOnlyDelayLine"].boolean(),
          label + ": raster line, odd-line gain, and delay line");

    const Json& color = vector["fullColor"];
    const vice::FullColorCoefficients& k = vice::fullColorCoefficients();
    check(k.yR == color["yR"].number() && k.yG == color["yG"].number() && k.yB == color["yB"].number()
              && k.pR == color["pR"].number() && k.pG == color["pG"].number() && k.pB == color["pB"].number()
              && k.qR == color["qR"].number() && k.qG == color["qG"].number() && k.qB == color["qB"].number()
              && tables.chromaScale == color["chromaScale"].number()
              && static_cast<float>(tables.tint) == color["tint"].number()
              && tables.sideWeight == color["sideWeight"].integer()
              && tables.centerWeight == color["centerWeight"].integer(),
          label + ": full-color parameters");

    CRTRenderedImage frame = renderFrame(picture, settings);
    checkImage(label + ": frame", frame, 2 * picture.width(), 2 * picture.height(), vector["frameSHA256"].string());

    for (const Json& presentation : vector["presentations"].items()) {
        std::string name = label + ": " + presentation["output"].string() + " @"
            + std::to_string(presentation["deviceScale"].integer());
        CRTDisplayOutput displayOutput = output(presentation["output"].string());
        int scale = static_cast<int>(presentation["deviceScale"].integer());
        VICERenderer::Presentation mode = VICERenderer::presentation(displayOutput, picture.pixelAspect(), scale);
        CRTImageSize window = VICERenderer::renderedSize(displayOutput, picture.width(), picture.height(),
                                                         picture.pixelAspect());
        VICEView view{window.width, window.height, scale};
        std::optional<VICEPresentationGeometry> geometry = VICEPresentationGeometry::make(
            frame.width, frame.height, view, mode.aspectMode, picture.pixelAspect());
        if (!check(mode.presents && geometry.has_value(), name + " geometry exists")) {
            continue;
        }
        check(geometry->firstColumn == presentation["firstColumn"].integer()
                  && geometry->endColumn - geometry->firstColumn == presentation["columnCount"].integer()
                  && geometry->firstRow == presentation["firstRow"].integer()
                  && geometry->endRow - geometry->firstRow == presentation["rowCount"].integer(),
              name + " geometry");
        std::vector<float> columns;
        for (int x = geometry->firstColumn; x < geometry->endColumn; ++x) {
            columns.push_back(geometry->textureX(x));
        }
        std::vector<float> rows;
        for (int y = geometry->firstRow; y < geometry->endRow; ++y) {
            rows.push_back(geometry->textureY(y));
        }
        vice::Taps columnTaps(columns, frame.width);
        vice::Taps rowTaps(rows, frame.height);
        check(intBytes(columnTaps.index) == testing::base64Decode(presentation["columnTaps"]["index"].string())
                  && floatBytes(columnTaps.weight)
                         == testing::base64Decode(presentation["columnTaps"]["weight"].string())
                  && intBytes(rowTaps.index) == testing::base64Decode(presentation["rowTaps"]["index"].string())
                  && floatBytes(rowTaps.weight) == testing::base64Decode(presentation["rowTaps"]["weight"].string()),
              name + " taps");
        CRTRenderedImage rendered = render(CRTRenderer::vice(settings), picture, displayOutput, scale);
        checkImage(name, rendered, static_cast<int>(presentation["width"].integer()),
                   static_cast<int>(presentation["height"].integer()), presentation["sha256"].string());
    }
}

/// VICE's random conformance frame: 384x272 from raster line 16, indices of a linear congruential sequence.
std::vector<std::uint8_t> randomFrame() {
    std::uint64_t state = 12345;
    std::vector<std::uint8_t> indices;
    indices.reserve(384 * 272);
    for (int i = 0; i < 384 * 272; ++i) {
        state = (state * 1103515245u + 12345u) % (1ull << 31);
        indices.push_back(static_cast<std::uint8_t>((state >> 16) % 16));
    }
    return indices;
}

void checkConformance(const Json& conformance, const Json& images) {
    std::vector<std::uint8_t> random = randomFrame();
    CRTPicture strikeforce = storedPicture(images["strikeforce"]);
    const C64IndexedImage& strikeforceImage = *strikeforce.c64Image();
    check(strikeforceImage.width == 384 && strikeforceImage.height == 272, "conformance: Strikeforce is 384x272");
    int index = 0;
    for (const Json& vector : conformance.items()) {
        VICESettings settings = viceSettings(vector["settings"]);
        bool isRandom = vector["frame"].string() == "random";
        CRTPicture picture = isRandom ? CRTPicture::c64(C64IndexedImage{384, 272, random}) : strikeforce;
        CRTRenderedImage frame = renderFrame(picture, settings);
        std::string label = "conformance " + std::to_string(++index) + ": " + vector["frame"].string() + " "
            + name(settings.model) + (settings.uOnlyDelayLine ? " u-only" : " full") + " brightness "
            + std::to_string(settings.brightness);
        checkImage(label, frame, 768, 544, vector["sha256"].string());
    }
}

// MARK: Renderer vectors

void checkVICERendererVectors(const Json& vectors, const Json& stageImages) {
    std::map<std::string, CRTPicture> pictures;
    for (const std::string& name : vectors["images"].keys()) {
        pictures.emplace(name, storedPicture(stageImages[name]));
    }
    int index = 0;
    for (const Json& vector : vectors["outputs"].items()) {
        VICESettings settings = viceSettings(vector["settings"]);
        int scale = deviceScale(vector);
        CRTRenderedImage rendered = render(CRTRenderer::vice(settings), pictures.at(vector["image"].string()),
                                           output(vector["output"].string()), scale);
        std::string label = "VICE output " + std::to_string(++index) + ": " + vector["image"].string() + " "
            + vector["output"].string() + " @" + std::to_string(scale) + " " + name(settings.model);
        checkImage(label, rendered, static_cast<int>(vector["width"].integer()),
                   static_cast<int>(vector["height"].integer()), vector["sha256"].string());
    }
    index = 0;
    for (const Json& palette : vectors["palettes"].items()) {
        VICESettings settings = viceSettings(palette["settings"]);
        std::array<C64RGBColor, 16> actual = CRTRenderer::vice(settings).displayPalette();
        std::string expected;
        for (const Json& color : palette["colors"].items()) {
            expected += color.string() + " ";
        }
        check(hex(actual) == expected, "VICE palette " + std::to_string(++index) + ": " + name(settings.model),
              "expected " + expected + "\n    actual   " + hex(actual));
    }
}

void checkVICERGBVectors(const Json& vectors, const std::string& resources) {
    int index = 0;
    for (const Json& vector : vectors["outputs"].items()) {
        CRTPixelAspect aspect = pixelAspect(vector["pixelAspect"].number());
        CRTPicture picture = CRTPicture::rgb(pngImage(resources + "/" + vectors["images"][vector["image"].string()]
                                                                                .string(), aspect));
        VICESettings settings = viceSettings(vector["settings"]);
        int scale = deviceScale(vector);
        CRTRenderedImage rendered = render(CRTRenderer::vice(settings), picture, output(vector["output"].string()), scale);
        char aspectText[32];
        std::snprintf(aspectText, sizeof(aspectText), "%.7g", static_cast<double>(aspect.value()));
        std::string label = "VICE RGB output " + std::to_string(++index) + ": " + vector["output"].string() + " @"
            + std::to_string(scale) + " aspect " + aspectText;
        checkImage(label, rendered, static_cast<int>(vector["width"].integer()),
                   static_cast<int>(vector["height"].integer()), vector["sha256"].string());
    }
}

/// Whether the nine sliders the shader reads are MAME's preset, whatever the curvature and the colors.
bool isShaderPreset(const CRTGeomDeluxeSettings& settings) {
    CRTGeomDeluxeSettings preset;
    for (CRTGeomDeluxeSettings::Setting setting : CRTGeomDeluxeSettings::allSettings) {
        using Setting = CRTGeomDeluxeSettings::Setting;
        if (setting == Setting::brightness || setting == Setting::contrast || setting == Setting::saturation) {
            continue;
        }
        if (settings[setting] != preset[setting]) {
            return false;
        }
    }
    return true;
}

void checkDeluxeVectors(const Json& vectors, const std::string& resources) {
    const Json& tolerance = vectors["tolerance"];
    int presetMaximum = static_cast<int>(tolerance["presetMaximum"].integer());
    double maximumShare = tolerance["shareOverOne"].real();
    double maximumMean = tolerance["mean"].real();
    int index = 0;
    int exact = 0;
    for (const Json& vector : vectors["outputs"].items()) {
        const std::string& imageName = vector["image"].string();
        std::string path = resources + "/" + vectors["images"][imageName].string();
        CRTPicture picture = vector.has("pixelAspect")
            ? CRTPicture::rgb(pngImage(path, pixelAspect(vector["pixelAspect"].number())))
            : CRTPicture::c64(canonicalImage(path));
        CRTGeomDeluxeSettings settings = deluxeSettings(vector["settings"]);
        int scale = deviceScale(vector);
        CRTRenderedImage rendered =
            render(CRTRenderer::crtGeomDeluxe(settings), picture, output(vector["output"].string()), scale);
        std::string label = "Deluxe output " + std::to_string(++index) + ": " + imageName + " "
            + vector["output"].string() + " @" + std::to_string(scale);
        int width = static_cast<int>(vector["width"].integer());
        int height = static_cast<int>(vector["height"].integer());
        if (!check(rendered.width == width && rendered.height == height, label + " size")) {
            continue;
        }

        std::vector<std::uint8_t> compressed = testing::base64Decode(vector["rgb"].string());
        unsigned char* inflated = nullptr;
        std::size_t inflatedSize = 0;
        unsigned error = lodepng_inflate(&inflated, &inflatedSize, compressed.data(), compressed.size(),
                                         &lodepng_default_decompress_settings);
        std::vector<std::uint8_t> expected(inflated, inflated + inflatedSize);
        std::free(inflated);
        if (!check(error == 0 && expected.size() == static_cast<std::size_t>(width) * height * 3,
                   label + " expected bytes")) {
            continue;
        }

        int maximum = 0;
        int overOne = 0;
        long long total = 0;
        bool opaque = true;
        std::size_t pixels = static_cast<std::size_t>(width) * height;
        for (std::size_t pixel = 0; pixel < pixels; ++pixel) {
            int largest = 0;
            for (std::size_t channel = 0; channel < 3; ++channel) {
                int difference = std::abs(int(rendered.rgba[pixel * 4 + channel]) - int(expected[pixel * 3 + channel]));
                largest = std::max(largest, difference);
                total += difference;
            }
            opaque = opaque && rendered.rgba[pixel * 4 + 3] == 255;
            maximum = std::max(maximum, largest);
            overOne += largest > 1 ? 1 : 0;
        }
        double share = static_cast<double>(overOne) / static_cast<double>(pixels);
        double mean = static_cast<double>(total) / static_cast<double>(pixels * 3);
        bool preset = isShaderPreset(settings);
        bool accepted = preset ? maximum <= presetMaximum : share <= maximumShare && mean <= maximumMean;
        bool same = testing::sha256(rendered.rgba) == vector["sha256"].string();
        exact += same ? 1 : 0;
        char detail[200];
        std::snprintf(detail, sizeof(detail), "%s, largest %d, %.5f%% of pixels over 1, mean %.4f%s",
                      preset ? "preset" : "moved", maximum, share * 100, mean, same ? ", exact" : "");
        check(accepted && opaque, label + " (" + detail + ")");
    }
    std::printf("     %d of %d CRT-Geom Deluxe outputs equal the Swift CPU renderer's bytes\n", exact, index);
}

#ifdef CRTDISPLAYKIT_TEST_VULKAN
/// A recorded VICE render fills the pixels outside its image with the background and leaves every other pixel as
/// `render` draws it.
void checkBackground(vulkan::Context& context, const CRTPicture& picture) {
    const std::uint32_t background = 0xff204060u;
    CRTRenderer renderer = CRTRenderer::vice();
    CRTDisplayOutput displayOutput = CRTDisplayOutput::presentation2x();
    CRTRenderedImage expected = renderer.render(picture, displayOutput, 2);
    int transparent = 0;
    for (std::size_t offset = 0; offset < expected.rgba.size(); offset += 4) {
        if (expected.rgba[offset + 3] == 0) {
            ++transparent;
            expected.rgba[offset] = 0x60;
            expected.rgba[offset + 1] = 0x40;
            expected.rgba[offset + 2] = 0x20;
            expected.rgba[offset + 3] = 0xff;
        }
    }
    check(transparent > 0, "background: the CPU output has transparent pixels to fill",
          std::to_string(transparent) + " transparent pixels");
    vulkan::Buffer destination = context.createBuffer(expected.rgba.size(), true);
    CRTImageSize size{};
    context.submitAndWait([&](VkCommandBuffer commandBuffer) {
        size = gpu->record(commandBuffer, picture, renderer, displayOutput, 2, destination, background);
        VkMemoryBarrier barrier{VK_STRUCTURE_TYPE_MEMORY_BARRIER};
        barrier.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT;
        barrier.dstAccessMask = VK_ACCESS_HOST_READ_BIT;
        vkCmdPipelineBarrier(commandBuffer, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, VK_PIPELINE_STAGE_HOST_BIT, 0, 1,
                             &barrier, 0, nullptr, 0, nullptr);
    });
    const auto* bytes = static_cast<const std::uint8_t*>(destination.mapped);
    CRTRenderedImage recorded{size.width, size.height, std::vector<std::uint8_t>(bytes, bytes + expected.rgba.size())};
    context.destroy(destination);
    checkImage("background: a recorded VICE render at device scale 2", recorded, expected.width, expected.height,
               testing::sha256(expected.rgba));
}
#endif

int run(const std::string& resources) {
    if (testing::sha256(std::vector<std::uint8_t>{'a', 'b', 'c'})
        != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad") {
        std::fprintf(stderr, "error: the SHA-256 implementation is wrong\n");
        return 1;
    }
    dumpDirectory = std::getenv("CRTDISPLAYKIT_DUMP_DIRECTORY");
#ifdef CRTDISPLAYKIT_TEST_VULKAN
    auto context = std::make_unique<vulkan::Context>(vulkan::Context::optionsFromEnvironment());
    std::printf("Device: %s%s\n", context->description().c_str(), context->validating() ? " (validation on)" : "");
    CRTVulkanRenderer renderer(*context);
    gpu = &renderer;
#endif
    auto load = [&](const std::string& path) {
        std::vector<std::uint8_t> text = testing::readFile(resources + "/" + path);
        return Json::parse(std::string_view(reinterpret_cast<const char*>(text.data()), text.size()));
    };

    check(VICESettings{}.displayPalette() == canonicalPalette(), "the default VICE palette is the canonical palette");
    check(CRTRenderer::crtGeomDeluxe().displayPalette() == canonicalPalette(),
          "the default CRT-Geom Deluxe palette is the canonical palette");

    Json stage = load("VICE/stage-vectors.json");
    const Json& images = stage["images"];
    checkColorModel(stage["colorModel"]);
    CRTPicture storedC64 = storedPicture(images["c64-40x25"]);
    check(storedC64.c64Image()->indices == canonicalImage(resources + "/CRTGeomDeluxe/c64-40x25.png").indices,
          "c64-40x25.png decodes to the stored indices");
    CRTPicture storedRGB = storedPicture(images["rgb-40x25"]);
    check(storedRGB.rgbImage()->rgba() == pngImage(resources + "/CRTGeomDeluxe/rgb-40x25.png").rgba(),
          "rgb-40x25.png decodes to the stored bytes");
    for (const Json& vector : stage["cases"].items()) {
        checkStageCase(vector, images);
    }
    checkConformance(stage["conformance"], images);
    checkVICERendererVectors(load("VICE/renderer-vectors.json"), images);
    checkVICERGBVectors(load("VICE/rgb-renderer-vectors.json"), resources);
    checkDeluxeVectors(load("CRTGeomDeluxe/renderer-vectors.json"), resources);
#ifdef CRTDISPLAYKIT_TEST_VULKAN
    checkBackground(*context, storedPicture(images["strikeforce"]));
    if (context->validationErrors() > 0) {
        check(false, "Vulkan validation", std::to_string(context->validationErrors()) + " errors");
    }
#endif

    std::printf("%d of %d checks pass\n", checks - failures, checks);
    return failures == 0 ? 0 : 1;
}

} // namespace

int main(int argc, char** argv) {
    if (argc != 2) {
        std::fprintf(stderr, "usage: %s <Tests/CRTDisplayKitTests/Resources>\n", argv[0]);
        return 64;
    }
    try {
        return run(argv[1]);
    } catch (const std::exception& error) {
        std::fprintf(stderr, "error: %s\n", error.what());
        return 1;
    }
}
