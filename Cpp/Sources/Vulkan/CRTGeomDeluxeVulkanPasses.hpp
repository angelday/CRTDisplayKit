#pragma once

#include "VulkanResources.hpp"

namespace crtdisplaykit::vulkan {

/// MAME 0.289's CRT-Geom Deluxe preset as Vulkan compute passes, in the CPU renderer's order: the low-pass filter of
/// a wide picture, the reductions to its mean brightness, the phosphors, the two halation blurs, and the final pass.
/// The working images are planes of RGBA bytes, rounded to eight bits per channel as the CPU's are. The source-sized
/// passes take the CPU's tables, so only the blurs' closing powers and the final pass round on the GPU's terms.
class CRTGeomDeluxeVulkanPasses {
public:
    explicit CRTGeomDeluxeVulkanPasses(Context& context);
    CRTGeomDeluxeVulkanPasses(const CRTGeomDeluxeVulkanPasses&) = delete;
    CRTGeomDeluxeVulkanPasses& operator=(const CRTGeomDeluxeVulkanPasses&) = delete;

    /// Records the passes for `picture` at an output size, writing its RGBA bytes to `destination`. The uploads and
    /// working buffers come from `resources`.
    void record(VkCommandBuffer commandBuffer, Resources& resources, const CRTPicture& picture,
                const CRTGeomDeluxeSettings& settings, std::uint32_t width, std::uint32_t height,
                VkBuffer destination);

private:
    Pipelines pipelines_;
    VkDescriptorSetLayout setLayout_ = VK_NULL_HANDLE;
    VkPipelineLayout layout_ = VK_NULL_HANDLE;
    VkPipeline lowpass_ = VK_NULL_HANDLE;
    VkPipeline average_ = VK_NULL_HANDLE;
    VkPipeline phosphor_ = VK_NULL_HANDLE;
    VkPipeline gaussian_ = VK_NULL_HANDLE;
    VkPipeline final_ = VK_NULL_HANDLE;
};

} // namespace crtdisplaykit::vulkan
