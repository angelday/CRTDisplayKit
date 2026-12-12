#include "VulkanResources.hpp"

#include <array>
#include <cstring>

namespace crtdisplaykit::vulkan {

void computeBarrier(VkCommandBuffer commandBuffer, bool toHost) {
    VkMemoryBarrier memoryBarrier{VK_STRUCTURE_TYPE_MEMORY_BARRIER};
    memoryBarrier.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT;
    memoryBarrier.dstAccessMask = toHost ? VK_ACCESS_HOST_READ_BIT : VK_ACCESS_SHADER_READ_BIT;
    vkCmdPipelineBarrier(commandBuffer, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,
                         toHost ? VK_PIPELINE_STAGE_HOST_BIT : VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, 0, 1,
                         &memoryBarrier, 0, nullptr, 0, nullptr);
}

Pipelines::~Pipelines() {
    VkDevice device = context_.device();
    for (VkPipeline pipeline : pipelines_) {
        vkDestroyPipeline(device, pipeline, nullptr);
    }
    for (VkShaderModule module : modules_) {
        vkDestroyShaderModule(device, module, nullptr);
    }
    for (VkPipelineLayout layout : layouts_) {
        vkDestroyPipelineLayout(device, layout, nullptr);
    }
    for (VkDescriptorSetLayout layout : setLayouts_) {
        vkDestroyDescriptorSetLayout(device, layout, nullptr);
    }
}

VkDescriptorSetLayout Pipelines::setLayout(std::span<const std::uint32_t> bindings) {
    std::vector<VkDescriptorSetLayoutBinding> entries;
    for (std::uint32_t binding : bindings) {
        VkDescriptorSetLayoutBinding entry{};
        entry.binding = binding;
        entry.descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
        entry.descriptorCount = 1;
        entry.stageFlags = VK_SHADER_STAGE_COMPUTE_BIT;
        entries.push_back(entry);
    }
    VkDescriptorSetLayoutCreateInfo info{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO};
    info.bindingCount = static_cast<std::uint32_t>(entries.size());
    info.pBindings = entries.data();
    VkDescriptorSetLayout layout = VK_NULL_HANDLE;
    check(vkCreateDescriptorSetLayout(context_.device(), &info, nullptr, &layout), "vkCreateDescriptorSetLayout");
    setLayouts_.push_back(layout);
    return layout;
}

VkPipelineLayout Pipelines::layout(VkDescriptorSetLayout setLayout, std::uint32_t pushConstantSize) {
    VkPushConstantRange range{VK_SHADER_STAGE_COMPUTE_BIT, 0, pushConstantSize};
    VkPipelineLayoutCreateInfo info{VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO};
    info.setLayoutCount = 1;
    info.pSetLayouts = &setLayout;
    info.pushConstantRangeCount = 1;
    info.pPushConstantRanges = &range;
    VkPipelineLayout layout = VK_NULL_HANDLE;
    check(vkCreatePipelineLayout(context_.device(), &info, nullptr, &layout), "vkCreatePipelineLayout");
    layouts_.push_back(layout);
    return layout;
}

VkPipeline Pipelines::pipeline(std::span<const std::uint32_t> code, VkPipelineLayout layout) {
    VkDevice device = context_.device();
    VkShaderModuleCreateInfo moduleInfo{VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO};
    moduleInfo.codeSize = code.size_bytes();
    moduleInfo.pCode = code.data();
    VkShaderModule module = VK_NULL_HANDLE;
    check(vkCreateShaderModule(device, &moduleInfo, nullptr, &module), "vkCreateShaderModule");
    modules_.push_back(module);

    VkComputePipelineCreateInfo info{VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO};
    info.stage.sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO;
    info.stage.stage = VK_SHADER_STAGE_COMPUTE_BIT;
    info.stage.module = module;
    info.stage.pName = "main";
    info.layout = layout;
    VkPipeline pipeline = VK_NULL_HANDLE;
    check(vkCreateComputePipelines(device, VK_NULL_HANDLE, 1, &info, nullptr, &pipeline), "vkCreateComputePipelines");
    pipelines_.push_back(pipeline);
    return pipeline;
}

void Resources::clear() {
    VkDevice device = context_.device();
    for (VkDescriptorPool pool : pools_) {
        vkDestroyDescriptorPool(device, pool, nullptr);
    }
    pools_.clear();
    for (Buffer& buffer : buffers_) {
        context_.destroy(buffer);
    }
    buffers_.clear();
}

Buffer Resources::buffer(VkDeviceSize size, bool hostVisible, const void* bytes, std::size_t count) {
    buffers_.push_back(context_.createBuffer(size, hostVisible));
    Buffer buffer = buffers_.back();
    if (hostVisible) {
        std::memset(buffer.mapped, 0, static_cast<std::size_t>(buffer.size));
        if (count > 0) {
            std::memcpy(buffer.mapped, bytes, count);
        }
    }
    return buffer;
}

VkDescriptorSet Resources::descriptorSet(VkDescriptorSetLayout layout, std::span<const std::uint32_t> bindings,
                                         std::span<const VkBuffer> buffers) {
    VkDevice device = context_.device();
    VkDescriptorPoolSize poolSize{VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, static_cast<std::uint32_t>(bindings.size())};
    VkDescriptorPoolCreateInfo poolInfo{VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO};
    poolInfo.maxSets = 1;
    poolInfo.poolSizeCount = 1;
    poolInfo.pPoolSizes = &poolSize;
    VkDescriptorPool pool = VK_NULL_HANDLE;
    check(vkCreateDescriptorPool(device, &poolInfo, nullptr, &pool), "vkCreateDescriptorPool");
    pools_.push_back(pool);

    VkDescriptorSetAllocateInfo allocateInfo{VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO};
    allocateInfo.descriptorPool = pool;
    allocateInfo.descriptorSetCount = 1;
    allocateInfo.pSetLayouts = &layout;
    VkDescriptorSet set = VK_NULL_HANDLE;
    check(vkAllocateDescriptorSets(device, &allocateInfo, &set), "vkAllocateDescriptorSets");

    std::vector<VkDescriptorBufferInfo> infos;
    std::vector<VkWriteDescriptorSet> writes;
    infos.reserve(bindings.size());
    for (std::size_t i = 0; i < bindings.size(); ++i) {
        infos.push_back(VkDescriptorBufferInfo{buffers[i], 0, VK_WHOLE_SIZE});
        VkWriteDescriptorSet write{VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET};
        write.dstSet = set;
        write.dstBinding = bindings[i];
        write.descriptorCount = 1;
        write.descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER;
        write.pBufferInfo = &infos.back();
        writes.push_back(write);
    }
    vkUpdateDescriptorSets(device, static_cast<std::uint32_t>(writes.size()), writes.data(), 0, nullptr);
    return set;
}

const float* unitValues() {
    static const std::array<float, 256> values = [] {
        std::array<float, 256> table;
        for (std::size_t i = 0; i < table.size(); ++i) {
            table[i] = static_cast<float>(i) / 255.0f;
        }
        return table;
    }();
    return values.data();
}

} // namespace crtdisplaykit::vulkan
