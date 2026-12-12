#include "VICEVulkanStages.hpp"

#include "ShaderCode.hpp"

#include <array>
#include <string>

namespace crtdisplaykit::vulkan {

namespace {

constexpr std::size_t tableBytes = 6 * 16 * 4 + 768 + 1536;

/// `VICECRTParameters` in the shaders, followed by `VICEFullColorParameters`.
struct CRTPushConstants {
    std::uint32_t width;
    std::uint32_t height;
    std::int32_t firstRasterLine;
    std::int32_t oddLineGain;
    std::uint32_t uOnlyDelayLine;
    VICEFullColorParameters color;
};
static_assert(sizeof(CRTPushConstants) == 72, "The shaders' push constant layout");

/// `VICEPresentationParameters` in the presentation shader.
struct PresentPushConstants {
    std::uint32_t frameWidth;
    std::uint32_t frameHeight;
    std::uint32_t outputWidth;
    std::uint32_t outputHeight;
    std::uint32_t firstColumn;
    std::uint32_t columnCount;
    std::uint32_t firstRow;
    std::uint32_t rowCount;
    std::uint32_t background;
};
static_assert(sizeof(PresentPushConstants) == 36, "The presentation shader's push constant layout");

constexpr std::array<std::uint32_t, 3> crtBindings{0, 1, 3};
constexpr std::array<std::uint32_t, 7> presentBindings{0, 1, 2, 3, 4, 5, 6};

void require(bool condition, const std::string& message) {
    if (!condition) {
        throw std::invalid_argument(message);
    }
}

} // namespace

VICEVulkanStages::VICEVulkanStages(Context& context) : context_(context), pipelines_(context) {
    crtSetLayout_ = pipelines_.setLayout(crtBindings);
    presentSetLayout_ = pipelines_.setLayout(presentBindings);
    crtLayout_ = pipelines_.layout(crtSetLayout_, sizeof(CRTPushConstants));
    presentLayout_ = pipelines_.layout(presentSetLayout_, sizeof(PresentPushConstants));
    channels_ = pipelines_.pipeline(shaders::viceCRTChannels, crtLayout_);
    channelsFullColor_ = pipelines_.pipeline(shaders::viceCRTChannelsFullColor, crtLayout_);
    frame_ = pipelines_.pipeline(shaders::viceCRTFrame, crtLayout_);
    present_ = pipelines_.pipeline(shaders::vicePresent, presentLayout_);
}

void VICEVulkanStages::record(VkCommandBuffer commandBuffer, Resources& resources, const VICEStageInput& input,
                              std::span<const VICEPresentationInput> presentations, VkBuffer frame,
                              std::span<const VkBuffer> outputs) {
    const std::uint64_t width = input.width;
    const std::uint64_t height = input.height;
    require(width > 0 && height > 0, "The picture is empty");
    require(input.pixels.size() == (input.fullColor ? 4 : 1) * width * height, "The pixels do not fill the picture");
    require(input.tables.size() == tableBytes, "The tables are not " + std::to_string(tableBytes) + " bytes");
    require(outputs.size() == presentations.size(), "Each presentation needs an output");
    const std::uint64_t frameWidth = 2 * width;
    const std::uint64_t frameHeight = 2 * height;
    for (const VICEPresentationInput& presentation : presentations) {
        require(presentation.columnTapIndices.size() == 4 * std::size_t(presentation.columnCount)
                    && presentation.columnTapWeights.size() == 4 * std::size_t(presentation.columnCount)
                    && presentation.rowTapIndices.size() == 4 * std::size_t(presentation.rowCount)
                    && presentation.rowTapWeights.size() == 4 * std::size_t(presentation.rowCount),
                "A presentation does not have four taps per column and row");
        require(std::uint64_t(presentation.firstColumn) + presentation.columnCount <= presentation.outputWidth
                    && std::uint64_t(presentation.firstRow) + presentation.rowCount <= presentation.outputHeight,
                "A presentation's image lies outside its output");
        for (std::int32_t index : presentation.columnTapIndices) {
            require(index >= 0 && std::uint64_t(index) < frameWidth, "A column tap lies outside the frame");
        }
        for (std::int32_t index : presentation.rowTapIndices) {
            require(index >= 0 && std::uint64_t(index) < frameHeight, "A row tap lies outside the frame");
        }
    }

    VkBuffer pixels = resources.buffer((input.pixels.size() + 3) / 4 * 4, true, input.pixels.data(),
                                       input.pixels.size()).buffer;
    VkBuffer tables = resources.buffer(tableBytes, true, input.tables.data(), tableBytes).buffer;
    VkBuffer channels = resources.buffer((height + 1) * frameWidth * 8, false).buffer;
    VkBuffer units = presentations.empty() ? VK_NULL_HANDLE
                                           : resources.buffer(256 * sizeof(float), true, unitValues(),
                                                              256 * sizeof(float)).buffer;

    VkBuffer channelBuffers[] = {pixels, channels, tables};
    VkBuffer frameBuffers[] = {channels, frame, tables};
    VkDescriptorSet channelSet = resources.descriptorSet(crtSetLayout_, crtBindings, channelBuffers);
    VkDescriptorSet frameSet = resources.descriptorSet(crtSetLayout_, crtBindings, frameBuffers);
    std::vector<VkDescriptorSet> presentSets;
    for (std::size_t i = 0; i < presentations.size(); ++i) {
        const VICEPresentationInput& presentation = presentations[i];
        auto upload = [&](const auto& values) {
            return resources.buffer(values.size_bytes(), true, values.data(), values.size_bytes()).buffer;
        };
        VkBuffer buffers[] = {frame,
                              outputs[i],
                              upload(presentation.columnTapIndices),
                              upload(presentation.columnTapWeights),
                              upload(presentation.rowTapIndices),
                              upload(presentation.rowTapWeights),
                              units};
        presentSets.push_back(resources.descriptorSet(presentSetLayout_, presentBindings, buffers));
    }

    CRTPushConstants crt{input.width, input.height, input.firstRasterLine, input.oddLineGain,
                         input.uOnlyDelayLine ? 1u : 0u, input.color};
    vkCmdBindPipeline(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, input.fullColor ? channelsFullColor_ : channels_);
    vkCmdBindDescriptorSets(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, crtLayout_, 0, 1, &channelSet, 0, nullptr);
    vkCmdPushConstants(commandBuffer, crtLayout_, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof(crt), &crt);
    vkCmdDispatch(commandBuffer, groups(frameWidth), groups(height + 1), 1);
    computeBarrier(commandBuffer);

    vkCmdBindPipeline(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, frame_);
    vkCmdBindDescriptorSets(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, crtLayout_, 0, 1, &frameSet, 0, nullptr);
    vkCmdPushConstants(commandBuffer, crtLayout_, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof(crt), &crt);
    vkCmdDispatch(commandBuffer, groups(frameWidth), groups(frameHeight), 1);

    if (!presentations.empty()) {
        computeBarrier(commandBuffer);
        vkCmdBindPipeline(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, present_);
        for (std::size_t i = 0; i < presentations.size(); ++i) {
            const VICEPresentationInput& presentation = presentations[i];
            PresentPushConstants parameters{static_cast<std::uint32_t>(frameWidth),
                                            static_cast<std::uint32_t>(frameHeight), presentation.outputWidth,
                                            presentation.outputHeight, presentation.firstColumn,
                                            presentation.columnCount, presentation.firstRow, presentation.rowCount,
                                            presentation.background};
            vkCmdBindDescriptorSets(commandBuffer, VK_PIPELINE_BIND_POINT_COMPUTE, presentLayout_, 0, 1,
                                    &presentSets[i], 0, nullptr);
            vkCmdPushConstants(commandBuffer, presentLayout_, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof(parameters),
                               &parameters);
            vkCmdDispatch(commandBuffer, groups(presentation.outputWidth), groups(presentation.outputHeight), 1);
        }
    }
}

VICEStageOutput VICEVulkanStages::run(const VICEStageInput& input,
                                      std::span<const VICEPresentationInput> presentations) {
    Resources resources(context_);
    const std::uint64_t frameBytes = std::uint64_t(input.width) * input.height * 16;
    Buffer frame = resources.buffer(frameBytes, true);
    std::vector<Buffer> outputs;
    std::vector<VkBuffer> outputHandles;
    for (const VICEPresentationInput& presentation : presentations) {
        outputs.push_back(resources.buffer(std::uint64_t(presentation.outputWidth) * presentation.outputHeight * 4,
                                           true));
        outputHandles.push_back(outputs.back().buffer);
    }
    context_.submitAndWait([&](VkCommandBuffer commandBuffer) {
        record(commandBuffer, resources, input, presentations, frame.buffer, outputHandles);
        computeBarrier(commandBuffer, true);
    });

    VICEStageOutput output;
    const auto* frameBytesPointer = static_cast<const std::uint8_t*>(frame.mapped);
    output.frame.assign(frameBytesPointer, frameBytesPointer + frameBytes);
    for (std::size_t i = 0; i < presentations.size(); ++i) {
        const auto* bytes = static_cast<const std::uint8_t*>(outputs[i].mapped);
        output.presentations.emplace_back(
            bytes, bytes + std::uint64_t(presentations[i].outputWidth) * presentations[i].outputHeight * 4);
    }
    return output;
}

} // namespace crtdisplaykit::vulkan
