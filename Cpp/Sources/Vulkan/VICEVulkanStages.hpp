#pragma once

#include "VulkanResources.hpp"

#include <cstdint>
#include <span>
#include <vector>

namespace crtdisplaykit::vulkan {

/// How a full-color pixel enters VICE's filter: `VICEFullColor`'s coefficients and the settings' chroma scale, tint
/// and luma weights.
struct VICEFullColorParameters {
    float yR = 0, yG = 0, yB = 0;
    float pR = 0, pG = 0, pB = 0;
    float qR = 0, qG = 0, qB = 0;
    float chromaScale = 0;
    float tint = 0;
    std::int32_t sideWeight = 0;
    std::int32_t centerWeight = 0;
};

/// A picture and one settings change, as VICE's CRT stages read them.
struct VICEStageInput {
    std::uint32_t width = 0;
    std::uint32_t height = 0;
    /// C64 indices, one byte per pixel, or with `fullColor` premultiplied RGBA, four bytes per pixel.
    std::span<const std::uint8_t> pixels;
    bool fullColor = false;
    std::int32_t firstRasterLine = 0;
    std::int32_t oddLineGain = 0;
    bool uOnlyDelayLine = false;
    /// The tables' 2688 bytes: side, center, evenU, evenV, oddU and oddV as 16 little-endian int32 each, then the
    /// picture and between-line curves.
    std::span<const std::uint8_t> tables;
    VICEFullColorParameters color;
};

/// One presentation of the double-size frame in VICE's window: the output size, the device pixels inside the image,
/// and four bicubic taps per image column and row.
struct VICEPresentationInput {
    std::uint32_t outputWidth = 0;
    std::uint32_t outputHeight = 0;
    std::uint32_t firstColumn = 0;
    std::uint32_t columnCount = 0;
    std::uint32_t firstRow = 0;
    std::uint32_t rowCount = 0;
    std::span<const std::int32_t> columnTapIndices;
    std::span<const float> columnTapWeights;
    std::span<const std::int32_t> rowTapIndices;
    std::span<const float> rowTapWeights;
    /// The RGBA bytes outside the image, packed with red in the low byte; 0 is transparent.
    std::uint32_t background = 0;
};

/// The double-size frame and each presentation, as RGBA bytes.
struct VICEStageOutput {
    std::vector<std::uint8_t> frame;
    std::vector<std::vector<std::uint8_t>> presentations;
};

/// VICE's CRT filter and window presentation as Vulkan compute stages, the GLSL ports of the Metal kernels: the
/// channel stage, the frame stage, and the presentation stage. Given the tables and taps the CPU renderer computes,
/// every output equals `VICERenderer`'s byte for byte.
class VICEVulkanStages {
public:
    explicit VICEVulkanStages(Context& context);
    VICEVulkanStages(const VICEVulkanStages&) = delete;
    VICEVulkanStages& operator=(const VICEVulkanStages&) = delete;

    /// Records the frame into `frame`, a storage buffer of `4 * width * height * 4` bytes, then each presentation into
    /// the matching buffer of `outputs`. The uploads and working buffers come from `resources`.
    void record(VkCommandBuffer commandBuffer, Resources& resources, const VICEStageInput& input,
                std::span<const VICEPresentationInput> presentations, VkBuffer frame,
                std::span<const VkBuffer> outputs);

    /// Renders the frame and presents it once per presentation, in one submission, and reads them back.
    VICEStageOutput run(const VICEStageInput& input, std::span<const VICEPresentationInput> presentations);

private:
    Context& context_;
    Pipelines pipelines_;
    VkDescriptorSetLayout crtSetLayout_ = VK_NULL_HANDLE;
    VkDescriptorSetLayout presentSetLayout_ = VK_NULL_HANDLE;
    VkPipelineLayout crtLayout_ = VK_NULL_HANDLE;
    VkPipelineLayout presentLayout_ = VK_NULL_HANDLE;
    VkPipeline channels_ = VK_NULL_HANDLE;
    VkPipeline channelsFullColor_ = VK_NULL_HANDLE;
    VkPipeline frame_ = VK_NULL_HANDLE;
    VkPipeline present_ = VK_NULL_HANDLE;
};

} // namespace crtdisplaykit::vulkan
