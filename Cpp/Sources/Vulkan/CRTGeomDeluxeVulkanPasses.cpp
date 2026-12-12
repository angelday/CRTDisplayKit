#include "CRTGeomDeluxeVulkanPasses.hpp"

#include "CRTGeomDeluxe/CRTGeomDeluxeInternal.hpp"
#include "ShaderCode.hpp"

#include <array>
#include <optional>
#include <vector>

namespace crtdisplaykit::vulkan {

namespace {

/// Every pass binds storage buffers at 0 to 5, whichever it reads.
constexpr std::array<std::uint32_t, 6> bindings{0, 1, 2, 3, 4, 5};
/// The largest of the passes' push constants, the final pass's.
constexpr std::uint32_t pushConstantSize = 76;

struct LowpassPushConstants {
    std::uint32_t width;
    std::uint32_t height;
    std::array<float, 8> taps;
};
static_assert(sizeof(LowpassPushConstants) == 40, "The low-pass shader's push constant layout");

struct AveragePushConstants {
    std::uint32_t inputWidth;
    std::uint32_t inputHeight;
    std::uint32_t outputWidth;
    std::uint32_t outputHeight;
    float scale;
};
static_assert(sizeof(AveragePushConstants) == 20, "The average shader's push constant layout");

struct PhosphorPushConstants {
    std::uint32_t width;
    std::uint32_t height;
};

struct GaussianPushConstants {
    std::uint32_t width;
    std::uint32_t height;
    std::uint32_t axis;
    std::array<float, 10> taps;
    float inverseGamma;
};
static_assert(sizeof(GaussianPushConstants) == 56, "The Gaussian shader's push constant layout");

struct FinalPushConstants {
    std::uint32_t imageWidth;
    std::uint32_t imageHeight;
    std::uint32_t outputWidth;
    std::uint32_t outputHeight;
    std::uint32_t curvature;
    float radius;
    float tubeGamma;
    float spotSize;
    float spotGrowth;
    float halation;
    float overscan;
    float rasterBloom;
    float stretch;
    float beamNorm;
    float blurScale;
    float darkGain;
    float boost;
    float brightGain;
    float encodingExponent;
};
static_assert(sizeof(FinalPushConstants) == pushConstantSize, "The final shader's push constant layout");

std::uint32_t packed(std::uint8_t r, std::uint8_t g, std::uint8_t b) {
    return std::uint32_t(r) | (std::uint32_t(g) << 8) | (std::uint32_t(b) << 16) | 0xff000000u;
}

/// The picture's pixels before the passes, as the CPU's input plane: indices through the canonical palette, or a
/// full-color picture's premultiplied bytes, each through the settings' color adjustment.
std::vector<std::uint32_t> inputPixels(const CRTPicture& picture, const deluxe::ColorAdjustment& adjustment) {
    std::size_t count = static_cast<std::size_t>(picture.width()) * picture.height();
    std::vector<std::uint32_t> pixels(count);
    if (const C64IndexedImage* image = picture.c64Image()) {
        std::array<std::uint32_t, 16> palette;
        for (std::size_t i = 0; i < palette.size(); ++i) {
            C64RGBColor color = adjustment(canonicalPalette()[i]);
            palette[i] = packed(color.r, color.g, color.b);
        }
        for (std::size_t i = 0; i < count; ++i) {
            pixels[i] = palette[image->indices[i]];
        }
        return pixels;
    }
    std::vector<std::uint8_t> rgba = picture.rgbImage()->rgba();
    adjustment.apply(rgba, 4);
    for (std::size_t i = 0; i < count; ++i) {
        pixels[i] = packed(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    }
    return pixels;
}

} // namespace

CRTGeomDeluxeVulkanPasses::CRTGeomDeluxeVulkanPasses(Context& context) : pipelines_(context) {
    setLayout_ = pipelines_.setLayout(bindings);
    layout_ = pipelines_.layout(setLayout_, pushConstantSize);
    lowpass_ = pipelines_.pipeline(shaders::crtGeomDeluxeLowpass, layout_);
    average_ = pipelines_.pipeline(shaders::crtGeomDeluxeAverage, layout_);
    phosphor_ = pipelines_.pipeline(shaders::crtGeomDeluxePhosphor, layout_);
    gaussian_ = pipelines_.pipeline(shaders::crtGeomDeluxeGaussian, layout_);
    final_ = pipelines_.pipeline(shaders::crtGeomDeluxeFinal, layout_);
}

void CRTGeomDeluxeVulkanPasses::record(VkCommandBuffer commandBuffer, Resources& resources, const CRTPicture& picture,
                                       const CRTGeomDeluxeSettings& settings, std::uint32_t width,
                                       std::uint32_t height, VkBuffer destination) {
    deluxe::Parameters parameters(settings);
    const auto imageWidth = static_cast<std::uint32_t>(picture.width());
    const auto imageHeight = static_cast<std::uint32_t>(picture.height());
    const VkDeviceSize planeBytes = VkDeviceSize(imageWidth) * imageHeight * 4;

    std::vector<std::uint32_t> pixels = inputPixels(picture, deluxe::ColorAdjustment(settings));
    VkBuffer input = resources.buffer(planeBytes, true, pixels.data(), pixels.size() * 4).buffer;
    VkBuffer units = resources.buffer(256 * sizeof(float), true, unitValues(), 256 * sizeof(float)).buffer;
    std::array<std::uint8_t, 512> phosphorBytes = deluxe::phosphorTables(parameters.tubeGamma);
    std::array<std::uint32_t, 512> phosphorWords;
    for (std::size_t i = 0; i < phosphorWords.size(); ++i) {
        phosphorWords[i] = phosphorBytes[i];
    }
    VkBuffer phosphorTables = resources.buffer(sizeof(phosphorWords), true, phosphorWords.data(),
                                               sizeof(phosphorWords)).buffer;
    std::array<float, 256> light = deluxe::lightTable(parameters.tubeGamma);
    VkBuffer lightTable = resources.buffer(sizeof(light), true, light.data(), sizeof(light)).buffer;

    // Every unused binding holds the unit values, so that each set is complete.
    auto dispatch = [&](VkPipeline pipeline, std::array<VkBuffer, 6> buffers, const void* constants,
                        std::uint32_t size, std::uint32_t columns, std::uint32_t rows) {
        for (VkBuffer& buffer : buffers) {
            buffer = buffer == VK_NULL_HANDLE ? units : buffer;
        }
        VkDescriptorSet set = resources.descriptorSet(setLayout_, bindings, buffers);
        vkCmdBindPipeline(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, pipeline);
        vkCmdBindDescriptorSets(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, layout_, 0, 1, &set, 0, nullptr);
        vkCmdPushConstants(commandBuffer, layout_, VK_SHADER_STAGE_COMPUTE_BIT, 0, size, constants);
        vkCmdDispatch(commandBuffer, groups(columns), groups(rows), 1);
        computeBarrier(commandBuffer);
    };

    VkBuffer signal = input;
    if (std::optional<std::array<float, 8>> taps = deluxe::Parameters::lowpassTaps(static_cast<int>(imageWidth))) {
        VkBuffer filtered = resources.buffer(planeBytes, false).buffer;
        LowpassPushConstants constants{imageWidth, imageHeight, *taps};
        dispatch(lowpass_, {input, filtered, VK_NULL_HANDLE, units}, &constants, sizeof(constants), imageWidth,
                 imageHeight);
        signal = filtered;
    }

    VkBuffer average = signal;
    std::uint32_t averageWidth = imageWidth;
    std::uint32_t averageHeight = imageHeight;
    for (const deluxe::Parameters::Reduction& reduction :
         deluxe::Parameters::reductions(static_cast<int>(imageWidth), static_cast<int>(imageHeight))) {
        auto reducedWidth = static_cast<std::uint32_t>(reduction.width);
        auto reducedHeight = static_cast<std::uint32_t>(reduction.height);
        VkBuffer reduced = resources.buffer(VkDeviceSize(reducedWidth) * reducedHeight * 4, false).buffer;
        AveragePushConstants constants{averageWidth, averageHeight, reducedWidth, reducedHeight, reduction.gain / 64};
        dispatch(average_, {average, reduced}, &constants, sizeof(constants), reducedWidth, reducedHeight);
        average = reduced;
        averageWidth = reducedWidth;
        averageHeight = reducedHeight;
    }

    VkBuffer phosphor = resources.buffer(planeBytes, false).buffer;
    PhosphorPushConstants phosphorConstants{imageWidth, imageHeight};
    dispatch(phosphor_, {signal, phosphor, phosphorTables}, &phosphorConstants, sizeof(phosphorConstants), imageWidth,
             imageHeight);

    std::array<std::array<float, 10>, 2> gaussianTaps = deluxe::Parameters::gaussianTaps(
        static_cast<int>(imageWidth), static_cast<int>(imageHeight), parameters.blurWidth);
    VkBuffer horizontal = resources.buffer(planeBytes, false).buffer;
    VkBuffer blur = resources.buffer(planeBytes, false).buffer;
    float inverseGamma = 1 / parameters.tubeGamma;
    GaussianPushConstants across{imageWidth, imageHeight, 0, gaussianTaps[0], inverseGamma};
    dispatch(gaussian_, {phosphor, horizontal, lightTable}, &across, sizeof(across), imageWidth, imageHeight);
    GaussianPushConstants down{imageWidth, imageHeight, 1, gaussianTaps[1], inverseGamma};
    dispatch(gaussian_, {horizontal, blur, lightTable}, &down, sizeof(down), imageWidth, imageHeight);

    // Each output column's and row's center, as the CPU divides them, through the whole 2x2 quads.
    std::uint32_t quadWidth = width + width % 2;
    std::uint32_t quadHeight = height + height % 2;
    std::vector<float> coordinates;
    coordinates.reserve(quadWidth + quadHeight);
    for (std::uint32_t x = 0; x < quadWidth; ++x) {
        coordinates.push_back((static_cast<float>(x) + 0.5f) / static_cast<float>(width));
    }
    for (std::uint32_t y = 0; y < quadHeight; ++y) {
        coordinates.push_back((static_cast<float>(y) + 0.5f) / static_cast<float>(height));
    }
    VkBuffer coordinateBuffer = resources.buffer(coordinates.size() * sizeof(float), true, coordinates.data(),
                                                 coordinates.size() * sizeof(float)).buffer;

    deluxe::FinalConstants finals = deluxe::finalConstants(parameters);
    const float brightFraction = 0.5f;
    float strength = parameters.maskStrength;
    float floor = 1 - strength * (1 - parameters.maskBrightBoost);
    float averageBrightness = floor + (1 - floor) * brightFraction;
    FinalPushConstants constants{imageWidth,
                                 imageHeight,
                                 width,
                                 height,
                                 settings.curvature ? 1u : 0u,
                                 parameters.radius,
                                 parameters.tubeGamma,
                                 parameters.spotSize,
                                 parameters.spotGrowth,
                                 parameters.halation,
                                 parameters.overscan,
                                 parameters.rasterBloom,
                                 finals.stretch,
                                 finals.beamNorm,
                                 parameters.blurWidth / 320,
                                 1 - strength,
                                 strength * parameters.maskBrightBoost,
                                 averageBrightness / brightFraction,
                                 1 / 2.4f};
    VkDescriptorSet set = resources.descriptorSet(
        setLayout_, bindings, std::array<VkBuffer, 6>{phosphor, destination, blur, units, average, coordinateBuffer});
    vkCmdBindPipeline(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, final_);
    vkCmdBindDescriptorSets(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, layout_, 0, 1, &set, 0, nullptr);
    vkCmdPushConstants(commandBuffer, layout_, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof(constants), &constants);
    vkCmdDispatch(commandBuffer, groups(width), groups(height), 1);
}

} // namespace crtdisplaykit::vulkan
