#pragma once

#include "crtdisplaykit/Vulkan.hpp"

#include <cstdint>
#include <span>
#include <vector>

namespace crtdisplaykit::vulkan {

/// The compute shaders' workgroups are 8x8 invocations.
inline constexpr std::uint32_t groupSize = 8;

/// The workgroups that cover `count` invocations along one axis.
inline std::uint32_t groups(std::uint64_t count) {
    return static_cast<std::uint32_t>((count + groupSize - 1) / groupSize);
}

/// Makes the writes of one compute pass visible to the next pass's reads, or to the host.
void computeBarrier(VkCommandBuffer commandBuffer, bool toHost = false);

/// Descriptor set layouts, pipeline layouts, shader modules, and compute pipelines, destroyed together.
class Pipelines {
public:
    explicit Pipelines(Context& context) : context_(context) {}
    ~Pipelines();
    Pipelines(const Pipelines&) = delete;
    Pipelines& operator=(const Pipelines&) = delete;

    /// A layout of storage buffers at `bindings`, visible to compute shaders.
    VkDescriptorSetLayout setLayout(std::span<const std::uint32_t> bindings);
    /// A layout of one descriptor set and `pushConstantSize` bytes of push constants.
    VkPipelineLayout layout(VkDescriptorSetLayout setLayout, std::uint32_t pushConstantSize);
    /// A compute pipeline running `code`'s `main`.
    VkPipeline pipeline(std::span<const std::uint32_t> code, VkPipelineLayout layout);

private:
    Context& context_;
    std::vector<VkDescriptorSetLayout> setLayouts_;
    std::vector<VkPipelineLayout> layouts_;
    std::vector<VkShaderModule> modules_;
    std::vector<VkPipeline> pipelines_;
};

/// The buffers and descriptor sets that recorded renders use, released together once the device is done with them.
class Resources {
public:
    explicit Resources(Context& context) : context_(context) {}
    ~Resources() { clear(); }
    Resources(const Resources&) = delete;
    Resources& operator=(const Resources&) = delete;

    Context& context() const { return context_; }

    /// Releases every buffer and descriptor set; nothing the device still runs may use them.
    void clear();

    /// A new storage buffer. A host-visible one is zeroed, then holds a copy of `count` bytes from `bytes`.
    Buffer buffer(VkDeviceSize size, bool hostVisible, const void* bytes = nullptr, std::size_t count = 0);

    /// A descriptor set of `layout` with `buffers[i]` at `bindings[i]`.
    VkDescriptorSet descriptorSet(VkDescriptorSetLayout layout, std::span<const std::uint32_t> bindings,
                                  std::span<const VkBuffer> buffers);

private:
    Context& context_;
    std::vector<Buffer> buffers_;
    std::vector<VkDescriptorPool> pools_;
};

/// Each byte's unit value, `float(i) / 255`, as the CPU renderers compute it: a shader's division need not round
/// correctly.
const float* unitValues();

} // namespace crtdisplaykit::vulkan
