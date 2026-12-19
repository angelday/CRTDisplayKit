#pragma once

#include "CRTRenderer.hpp"

#include <volk.h>

#include <cstdint>
#include <functional>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

/// Rendering on a Vulkan device: link `crtdisplaykit_vulkan`. Vulkan is loaded through volk, so builds need no Vulkan
/// SDK or import library; the loader comes with the graphics driver or the system.
namespace crtdisplaykit {

namespace vulkan {

/// A Vulkan call that failed, or no usable device.
class VulkanError : public std::runtime_error {
public:
    explicit VulkanError(const std::string& message) : std::runtime_error(message) {}
};

/// Throws `VulkanError` naming `operation` unless `result` is `VK_SUCCESS`.
void check(VkResult result, const char* operation);

/// A buffer and its own memory. Host-visible buffers stay mapped.
struct Buffer {
    VkBuffer buffer = VK_NULL_HANDLE;
    VkDeviceMemory memory = VK_NULL_HANDLE;
    VkDeviceSize size = 0;
    void* mapped = nullptr;
};

/// A two-dimensional image with optimal tiling in device memory, and its own memory.
struct Image {
    VkImage image = VK_NULL_HANDLE;
    VkDeviceMemory memory = VK_NULL_HANDLE;
    std::uint32_t width = 0;
    std::uint32_t height = 0;
    VkFormat format = VK_FORMAT_UNDEFINED;
};

/// A Vulkan instance and a device with a compute queue. With a surface, the queue also presents to it and the device
/// has `VK_KHR_swapchain`.
class Context {
public:
    struct Options {
        /// Picks the first device whose name contains this text; empty prefers a discrete GPU, then an integrated
        /// one, then any other.
        std::string deviceName;
        /// Enables `VK_LAYER_KHRONOS_validation` when it is installed and counts the errors it reports.
        bool validation = false;
        /// Instance extensions a window system needs, such as those `glfwGetRequiredInstanceExtensions` lists.
        std::vector<std::string> instanceExtensions;
        /// Creates a window surface once the instance exists. The context then picks a device whose compute queue
        /// presents to it, and destroys it.
        std::function<VkSurfaceKHR(VkInstance)> createSurface;
    };

    /// The options from the environment: `CRTDISPLAYKIT_VULKAN_DEVICE` and `CRTDISPLAYKIT_VULKAN_VALIDATION=1`.
    static Options optionsFromEnvironment();

    explicit Context(const Options& options);
    ~Context();
    Context(const Context&) = delete;
    Context& operator=(const Context&) = delete;

    VkInstance instance() const { return instance_; }
    VkPhysicalDevice physicalDevice() const { return physicalDevice_; }
    VkDevice device() const { return device_; }
    VkQueue queue() const { return queue_; }
    std::uint32_t queueFamily() const { return queueFamily_; }
    /// The surface from `Options::createSurface`, or null.
    VkSurfaceKHR surface() const { return surface_; }
    /// The device's name and driver, for reports.
    const std::string& description() const { return description_; }
    /// Whether validation is on, and the errors it has reported so far.
    bool validating() const { return messenger_ != VK_NULL_HANDLE; }
    std::uint32_t validationErrors() const { return validationErrors_; }

    /// A buffer of at least four bytes, a storage buffer unless `usage` says otherwise; host-visible buffers are
    /// coherent and mapped.
    Buffer createBuffer(VkDeviceSize size, bool hostVisible,
                        VkBufferUsageFlags usage = VK_BUFFER_USAGE_STORAGE_BUFFER_BIT);
    void destroy(Buffer& buffer);

    /// An image in device-local memory, in the undefined layout.
    Image createImage(std::uint32_t width, std::uint32_t height, VkFormat format, VkImageUsageFlags usage);
    void destroy(Image& image);

    /// Records a command buffer with `record`, submits it to the queue, and waits for it.
    void submitAndWait(const std::function<void(VkCommandBuffer)>& record);

private:
    void create(const Options& options);
    void release();
    std::uint32_t memoryType(std::uint32_t allowed, VkMemoryPropertyFlags required, VkMemoryPropertyFlags preferred) const;

    VkInstance instance_ = VK_NULL_HANDLE;
    VkDebugUtilsMessengerEXT messenger_ = VK_NULL_HANDLE;
    VkSurfaceKHR surface_ = VK_NULL_HANDLE;
    VkPhysicalDevice physicalDevice_ = VK_NULL_HANDLE;
    VkPhysicalDeviceMemoryProperties memory_{};
    VkDevice device_ = VK_NULL_HANDLE;
    VkQueue queue_ = VK_NULL_HANDLE;
    std::uint32_t queueFamily_ = 0;
    VkCommandPool commandPool_ = VK_NULL_HANDLE;
    std::string description_;
    std::uint32_t validationErrors_ = 0;
};

} // namespace vulkan

/// Renders pictures with either renderer on a Vulkan device, in compute shaders. VICE's output equals
/// `CRTRenderer::render`'s byte for byte; CRT-Geom Deluxe's stays within the CRT-Geom Deluxe tolerance of it, since
/// GPUs round sines, powers, exponentials, square roots, and divisions their own way.
///
/// Creating one creates the pipelines, so make one for the app and keep it. Use it from one thread at a time.
///
/// ```cpp
/// vulkan::Context context(vulkan::Context::optionsFromEnvironment());
/// CRTVulkanRenderer gpu(context);
/// CRTRenderedImage image = gpu.render(picture, picture.defaultRenderer(), CRTDisplayOutput::presentation3x());
/// ```
class CRTVulkanRenderer {
public:
    explicit CRTVulkanRenderer(vulkan::Context& context);
    ~CRTVulkanRenderer();
    CRTVulkanRenderer(const CRTVulkanRenderer&) = delete;
    CRTVulkanRenderer& operator=(const CRTVulkanRenderer&) = delete;

    /// Renders and waits, returning the output's RGBA bytes.
    CRTRenderedImage render(const CRTPicture& picture, const CRTRenderer& renderer,
                            CRTDisplayOutput output = CRTDisplayOutput::presentation2x(), int deviceScale = 1);

    /// Records a render into `commandBuffer`, which must belong to the context's queue family, and returns the output
    /// size. The output's RGBA bytes, row by row with no padding, go to `destination`, a storage buffer of at least
    /// `width * height * 4` bytes. VICE fills the pixels outside its image, which `render` leaves transparent, with
    /// `background`, RGBA bytes packed with red in the low byte, such as `0xff202020` for an opaque gray.
    ///
    /// The renderer keeps the picture's uploads and working buffers until the next `record` or `render`, so let the
    /// command buffer complete before recording again. Before reading `destination`, record a barrier from the compute
    /// shader stage's writes.
    CRTImageSize record(VkCommandBuffer commandBuffer, const CRTPicture& picture, const CRTRenderer& renderer,
                        CRTDisplayOutput output, int deviceScale, const vulkan::Buffer& destination,
                        std::uint32_t background = 0);

private:
    struct Implementation;
    std::unique_ptr<Implementation> implementation_;
};

} // namespace crtdisplaykit
