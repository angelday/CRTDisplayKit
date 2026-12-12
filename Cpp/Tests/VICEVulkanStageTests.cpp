// Runs the VICE stage vectors through the Vulkan stages and compares every frame and presentation with the Swift
// renderer's SHA-256. Usage: crtdisplaykit-vice-vulkan-stage-tests <stage-vectors.json>
//
// CRTDISPLAYKIT_VULKAN_DEVICE picks a device by part of its name, CRTDISPLAYKIT_VULKAN_VALIDATION=1 turns on the
// validation layer when it is installed, and CRTDISPLAYKIT_DUMP_DIRECTORY receives the RGBA bytes of each output that
// does not match.

#include "Support/TestSupport.hpp"
#include "VICEVulkanStages.hpp"

#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <fstream>
#include <string>
#include <vector>

using namespace crtdisplaykit;
using testing::Json;

namespace {

std::vector<std::uint32_t> littleEndianWords(const std::vector<std::uint8_t>& bytes) {
    if (bytes.size() % 4 != 0) {
        throw std::runtime_error("A word array's length is not a multiple of 4");
    }
    std::vector<std::uint32_t> words(bytes.size() / 4);
    for (std::size_t i = 0; i < words.size(); ++i) {
        words[i] = std::uint32_t(bytes[4 * i]) | (std::uint32_t(bytes[4 * i + 1]) << 8)
            | (std::uint32_t(bytes[4 * i + 2]) << 16) | (std::uint32_t(bytes[4 * i + 3]) << 24);
    }
    return words;
}

std::vector<std::int32_t> int32s(const std::string& base64) {
    std::vector<std::int32_t> values;
    for (std::uint32_t word : littleEndianWords(testing::base64Decode(base64))) {
        values.push_back(static_cast<std::int32_t>(word));
    }
    return values;
}

std::vector<float> float32s(const std::string& base64) {
    std::vector<float> values;
    for (std::uint32_t word : littleEndianWords(testing::base64Decode(base64))) {
        float value;
        std::memcpy(&value, &word, sizeof(value));
        values.push_back(value);
    }
    return values;
}

/// A presentation's taps, decoded and kept alive for the input's spans.
struct Taps {
    std::vector<std::int32_t> columnIndices;
    std::vector<float> columnWeights;
    std::vector<std::int32_t> rowIndices;
    std::vector<float> rowWeights;
};

void dump(const char* directory, const std::string& label, const std::string& name,
          const std::vector<std::uint8_t>& bytes, std::uint32_t width, std::uint32_t height) {
    if (directory == nullptr) {
        return;
    }
    std::string file = label + " " + name;
    for (char& character : file) {
        if (!std::isalnum(static_cast<unsigned char>(character)) && character != '-') {
            character = '_';
        }
    }
    std::string path = std::string(directory) + "/" + file + "-" + std::to_string(width) + "x" + std::to_string(height)
        + ".rgba";
    std::ofstream(path, std::ios::binary).write(reinterpret_cast<const char*>(bytes.data()),
                                                static_cast<std::streamsize>(bytes.size()));
    std::printf("    wrote %s\n", path.c_str());
}

int run(const std::string& vectorsPath) {
    if (testing::sha256(std::vector<std::uint8_t>{'a', 'b', 'c'})
        != "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad") {
        std::fprintf(stderr, "error: the SHA-256 implementation is wrong\n");
        return 1;
    }
    std::vector<std::uint8_t> text = testing::readFile(vectorsPath);
    Json vectors = Json::parse(std::string_view(reinterpret_cast<const char*>(text.data()), text.size()));

    vulkan::Context context(vulkan::Context::optionsFromEnvironment());
    std::printf("Device: %s%s\n", context.description().c_str(), context.validating() ? " (validation on)" : "");
    vulkan::VICEVulkanStages stages(context);
    const char* dumpDirectory = std::getenv("CRTDISPLAYKIT_DUMP_DIRECTORY");

    int outputs = 0;
    int failures = 0;
    for (const Json& vector : vectors["cases"].items()) {
        const std::string& label = vector["label"].string();
        const Json& image = vectors["images"][vector["image"].string()];
        std::vector<std::uint8_t> pixels = testing::base64Decode(image["pixels"].string());
        std::vector<std::uint8_t> tables = testing::base64Decode(vector["tables"].string());
        const Json& color = vector["fullColor"];

        vulkan::VICEStageInput input;
        input.width = static_cast<std::uint32_t>(image["width"].integer());
        input.height = static_cast<std::uint32_t>(image["height"].integer());
        input.pixels = pixels;
        input.fullColor = image["input"].string() == "rgba";
        input.firstRasterLine = static_cast<std::int32_t>(vector["firstRasterLine"].integer());
        input.oddLineGain = static_cast<std::int32_t>(vector["oddLineGain"].integer());
        input.uOnlyDelayLine = vector["uOnlyDelayLine"].boolean();
        input.tables = tables;
        input.color = vulkan::VICEFullColorParameters{
            color["yR"].number(), color["yG"].number(), color["yB"].number(),
            color["pR"].number(), color["pG"].number(), color["pB"].number(),
            color["qR"].number(), color["qG"].number(), color["qB"].number(),
            color["chromaScale"].number(), color["tint"].number(),
            static_cast<std::int32_t>(color["sideWeight"].integer()),
            static_cast<std::int32_t>(color["centerWeight"].integer()),
        };

        const std::vector<Json>& presentationVectors = vector["presentations"].items();
        std::vector<Taps> taps(presentationVectors.size());
        std::vector<vulkan::VICEPresentationInput> presentations;
        for (std::size_t i = 0; i < presentationVectors.size(); ++i) {
            const Json& presentation = presentationVectors[i];
            taps[i] = Taps{int32s(presentation["columnTaps"]["index"].string()),
                           float32s(presentation["columnTaps"]["weight"].string()),
                           int32s(presentation["rowTaps"]["index"].string()),
                           float32s(presentation["rowTaps"]["weight"].string())};
            vulkan::VICEPresentationInput entry;
            entry.outputWidth = static_cast<std::uint32_t>(presentation["width"].integer());
            entry.outputHeight = static_cast<std::uint32_t>(presentation["height"].integer());
            entry.firstColumn = static_cast<std::uint32_t>(presentation["firstColumn"].integer());
            entry.columnCount = static_cast<std::uint32_t>(presentation["columnCount"].integer());
            entry.firstRow = static_cast<std::uint32_t>(presentation["firstRow"].integer());
            entry.rowCount = static_cast<std::uint32_t>(presentation["rowCount"].integer());
            entry.columnTapIndices = taps[i].columnIndices;
            entry.columnTapWeights = taps[i].columnWeights;
            entry.rowTapIndices = taps[i].rowIndices;
            entry.rowTapWeights = taps[i].rowWeights;
            presentations.push_back(entry);
        }

        vulkan::VICEStageOutput output = stages.run(input, presentations);

        auto compare = [&](const std::string& name, const std::vector<std::uint8_t>& bytes, std::uint32_t width,
                           std::uint32_t height, const std::string& expected) {
            ++outputs;
            std::string actual = testing::sha256(bytes);
            bool matches = actual == expected;
            std::printf("%s %s, %s %ux%u\n", matches ? "ok  " : "FAIL", label.c_str(), name.c_str(), width, height);
            if (!matches) {
                ++failures;
                std::printf("    expected %s\n    actual   %s\n", expected.c_str(), actual.c_str());
                dump(dumpDirectory, label, name, bytes, width, height);
            }
        };
        compare("frame", output.frame, 2 * input.width, 2 * input.height, vector["frameSHA256"].string());
        for (std::size_t i = 0; i < presentations.size(); ++i) {
            const Json& presentation = presentationVectors[i];
            std::string name = presentation["output"].string() + " @" + std::to_string(presentation["deviceScale"].integer());
            compare(name, output.presentations[i], presentations[i].outputWidth, presentations[i].outputHeight,
                    presentation["sha256"].string());
        }
    }

    std::printf("%d of %d outputs match the Swift renderer on %s\n", outputs - failures, outputs,
                context.description().c_str());
    if (context.validationErrors() > 0) {
        std::printf("FAIL %u validation errors\n", context.validationErrors());
        return 1;
    }
    return failures == 0 ? 0 : 1;
}

} // namespace

int main(int argc, char** argv) {
    if (argc != 2) {
        std::fprintf(stderr, "usage: %s <stage-vectors.json>\n", argv[0]);
        return 64;
    }
    try {
        return run(argv[1]);
    } catch (const std::exception& error) {
        std::fprintf(stderr, "error: %s\n", error.what());
        return 1;
    }
}
