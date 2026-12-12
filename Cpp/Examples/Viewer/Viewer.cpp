// crtdisplaykit-viewer [picture.png]: shows a picture through VICE or CRT-Geom Deluxe, rendered on the GPU through
// Vulkan or on the CPU, and shown one output pixel per device pixel. A picture in canonical C64 colors is C64 art; any
// other picture is drawn in its own colors. Without a picture it shows color bars.
//
// G switches between the GPU and the CPU, R the renderer, 2 and 3 the presentation scale, S square pixels, and A the
// pixel aspect of a picture in its own colors. Drop a PNG on the window to open it. Esc closes the window.

#include "crtdisplaykit/CRTDisplayKit.hpp"
#include "crtdisplaykit/Vulkan.hpp"

#define GLFW_INCLUDE_NONE
#include <GLFW/glfw3.h>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <optional>
#include <string>
#include <vector>

using namespace crtdisplaykit;
namespace vk = crtdisplaykit::vulkan;

namespace {

/// The gray around the picture and in its transparent pixels.
constexpr std::uint8_t background = 32;
/// The same gray as RGBA bytes packed with red in the low byte, for the GPU renderer to fill VICE's slack with.
constexpr std::uint32_t packedBackground = 0xff000000u | (background << 16) | (background << 8) | background;

// MARK: Presenting

/// A swapchain that shows an RGBA buffer, the CPU's output in a host-visible buffer or the GPU's in a device-local
/// one, centered on the background. Each draw copies the buffer into an RGBA image and blits it into the
/// swapchain's image, which converts it to the swapchain's byte order.
class Presenter {
public:
    explicit Presenter(vk::Context& context) : context_(context) {
        VkDevice device = context.device();
        VkCommandPoolCreateInfo poolInfo{VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO};
        poolInfo.flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT;
        poolInfo.queueFamilyIndex = context.queueFamily();
        vk::check(vkCreateCommandPool(device, &poolInfo, nullptr, &pool_), "vkCreateCommandPool");
        VkCommandBufferAllocateInfo allocateInfo{VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO};
        allocateInfo.commandPool = pool_;
        allocateInfo.level = VK_COMMAND_BUFFER_LEVEL_PRIMARY;
        allocateInfo.commandBufferCount = 1;
        vk::check(vkAllocateCommandBuffers(device, &allocateInfo, &commands_), "vkAllocateCommandBuffers");
        VkSemaphoreCreateInfo semaphoreInfo{VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO};
        vk::check(vkCreateSemaphore(device, &semaphoreInfo, nullptr, &acquired_), "vkCreateSemaphore");
        VkFenceCreateInfo fenceInfo{VK_STRUCTURE_TYPE_FENCE_CREATE_INFO};
        fenceInfo.flags = VK_FENCE_CREATE_SIGNALED_BIT;
        vk::check(vkCreateFence(device, &fenceInfo, nullptr, &fence_), "vkCreateFence");
    }

    ~Presenter() {
        VkDevice device = context_.device();
        vkDeviceWaitIdle(device);
        destroySwapchain();
        context_.destroy(image_);
        context_.destroy(staging_);
        context_.destroy(rendered_);
        vkDestroyFence(device, fence_, nullptr);
        vkDestroySemaphore(device, acquired_, nullptr);
        vkDestroyCommandPool(device, pool_, nullptr);
    }

    Presenter(const Presenter&) = delete;
    Presenter& operator=(const Presenter&) = delete;

    /// Shows a CPU image; transparent pixels show the background.
    void showCPU(const CRTRenderedImage& image) {
        finishDrawing();
        VkDeviceSize size = image.rgba.size();
        if (staging_.buffer == VK_NULL_HANDLE || staging_.size < size) {
            context_.destroy(staging_);
            staging_ = context_.createBuffer(size, true, VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
        }
        auto* target = static_cast<std::uint8_t*>(staging_.mapped);
        for (std::size_t offset = 0; offset < image.rgba.size(); offset += 4) {
            bool transparent = image.rgba[offset + 3] == 0;
            target[offset] = transparent ? background : image.rgba[offset];
            target[offset + 1] = transparent ? background : image.rgba[offset + 1];
            target[offset + 2] = transparent ? background : image.rgba[offset + 2];
            target[offset + 3] = 255;
        }
        show(staging_, image.width, image.height, false);
    }

    /// Renders on the GPU into a device-local buffer and shows it, with VICE's slack in the background gray.
    CRTImageSize showGPU(CRTVulkanRenderer& gpu, const CRTPicture& picture, const CRTRenderer& renderer,
                         CRTDisplayOutput output, int deviceScale) {
        finishDrawing();
        CRTImageSize size = renderer.renderedSize(output, picture, deviceScale);
        VkDeviceSize bytes = VkDeviceSize(size.width) * size.height * 4;
        if (rendered_.buffer == VK_NULL_HANDLE || rendered_.size < bytes) {
            context_.destroy(rendered_);
            rendered_ = context_.createBuffer(
                bytes, false, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_SRC_BIT);
        }
        context_.submitAndWait([&](VkCommandBuffer commandBuffer) {
            gpu.record(commandBuffer, picture, renderer, output, deviceScale, rendered_, packedBackground);
        });
        show(rendered_, size.width, size.height, true);
        return size;
    }

    /// Presents the shown image in a framebuffer of the given size, rebuilding the swapchain when the size changed or
    /// the window system says it is out of date.
    void draw(int framebufferWidth, int framebufferHeight) {
        if (framebufferWidth <= 0 || framebufferHeight <= 0 || source_ == VK_NULL_HANDLE) {
            return;
        }
        VkDevice device = context_.device();
        if (swapchain_ == VK_NULL_HANDLE || framebufferWidth != requestedWidth_
            || framebufferHeight != requestedHeight_) {
            createSwapchain(framebufferWidth, framebufferHeight);
        }
        finishDrawing();
        prepareImage();

        std::uint32_t index = 0;
        VkResult result = vkAcquireNextImageKHR(device, swapchain_, UINT64_MAX, acquired_, VK_NULL_HANDLE, &index);
        if (result == VK_ERROR_OUT_OF_DATE_KHR) {
            createSwapchain(framebufferWidth, framebufferHeight);
            prepareImage();
            result = vkAcquireNextImageKHR(device, swapchain_, UINT64_MAX, acquired_, VK_NULL_HANDLE, &index);
        }
        if (result != VK_SUBOPTIMAL_KHR) {
            vk::check(result, "vkAcquireNextImageKHR");
        }
        vk::check(vkResetFences(device, 1, &fence_), "vkResetFences");
        record(images_[index]);

        VkPipelineStageFlags waitStage = VK_PIPELINE_STAGE_TRANSFER_BIT;
        VkSubmitInfo submitInfo{VK_STRUCTURE_TYPE_SUBMIT_INFO};
        submitInfo.waitSemaphoreCount = 1;
        submitInfo.pWaitSemaphores = &acquired_;
        submitInfo.pWaitDstStageMask = &waitStage;
        submitInfo.commandBufferCount = 1;
        submitInfo.pCommandBuffers = &commands_;
        submitInfo.signalSemaphoreCount = 1;
        submitInfo.pSignalSemaphores = &presentable_[index];
        vk::check(vkQueueSubmit(context_.queue(), 1, &submitInfo, fence_), "vkQueueSubmit");

        VkPresentInfoKHR presentInfo{VK_STRUCTURE_TYPE_PRESENT_INFO_KHR};
        presentInfo.waitSemaphoreCount = 1;
        presentInfo.pWaitSemaphores = &presentable_[index];
        presentInfo.swapchainCount = 1;
        presentInfo.pSwapchains = &swapchain_;
        presentInfo.pImageIndices = &index;
        result = vkQueuePresentKHR(context_.queue(), &presentInfo);
        if (result == VK_ERROR_OUT_OF_DATE_KHR || result == VK_SUBOPTIMAL_KHR) {
            requestedWidth_ = 0;
        } else {
            vk::check(result, "vkQueuePresentKHR");
        }
    }

private:
    /// Waits for the last draw, which reads the shown buffer and the image.
    void finishDrawing() {
        vk::check(vkWaitForFences(context_.device(), 1, &fence_, VK_TRUE, UINT64_MAX), "vkWaitForFences");
    }

    void show(const vk::Buffer& buffer, int width, int height, bool fromDevice) {
        source_ = buffer.buffer;
        sourceWidth_ = width;
        sourceHeight_ = height;
        sourceFromDevice_ = fromDevice;
    }

    /// The RGBA image the buffer is copied into: sRGB when the swapchain is, so that the blit converts nothing.
    void prepareImage() {
        bool srgb = format_ == VK_FORMAT_B8G8R8A8_SRGB || format_ == VK_FORMAT_R8G8B8A8_SRGB;
        VkFormat format = srgb ? VK_FORMAT_R8G8B8A8_SRGB : VK_FORMAT_R8G8B8A8_UNORM;
        auto width = static_cast<std::uint32_t>(sourceWidth_);
        auto height = static_cast<std::uint32_t>(sourceHeight_);
        if (image_.image != VK_NULL_HANDLE && image_.width == width && image_.height == height
            && image_.format == format) {
            return;
        }
        context_.destroy(image_);
        image_ = context_.createImage(width, height, format,
                                      VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT);
    }

    void createSwapchain(int width, int height) {
        VkDevice device = context_.device();
        VkPhysicalDevice physicalDevice = context_.physicalDevice();
        VkSurfaceKHR surface = context_.surface();
        vkDeviceWaitIdle(device);

        VkSurfaceCapabilitiesKHR capabilities;
        vk::check(vkGetPhysicalDeviceSurfaceCapabilitiesKHR(physicalDevice, surface, &capabilities),
                  "vkGetPhysicalDeviceSurfaceCapabilitiesKHR");
        if ((capabilities.supportedUsageFlags & VK_IMAGE_USAGE_TRANSFER_DST_BIT) == 0) {
            throw vk::VulkanError("The window's images cannot be copied to");
        }
        std::uint32_t formatCount = 0;
        vk::check(vkGetPhysicalDeviceSurfaceFormatsKHR(physicalDevice, surface, &formatCount, nullptr),
                  "vkGetPhysicalDeviceSurfaceFormatsKHR");
        std::vector<VkSurfaceFormatKHR> formats(formatCount);
        vk::check(vkGetPhysicalDeviceSurfaceFormatsKHR(physicalDevice, surface, &formatCount, formats.data()),
                  "vkGetPhysicalDeviceSurfaceFormatsKHR");
        // The bytes are already sRGB-encoded. A blit into a UNORM format moves them unchanged, and so does one from an
        // sRGB image into an sRGB format.
        const VkFormat preferred[] = {VK_FORMAT_B8G8R8A8_UNORM, VK_FORMAT_R8G8B8A8_UNORM, VK_FORMAT_B8G8R8A8_SRGB,
                                      VK_FORMAT_R8G8B8A8_SRGB};
        std::optional<VkSurfaceFormatKHR> chosen;
        for (VkFormat format : preferred) {
            VkFormatProperties properties;
            vkGetPhysicalDeviceFormatProperties(physicalDevice, format, &properties);
            if ((properties.optimalTilingFeatures & VK_FORMAT_FEATURE_BLIT_DST_BIT) == 0) {
                continue;
            }
            for (const VkSurfaceFormatKHR& candidate : formats) {
                if (!chosen && candidate.format == format
                    && candidate.colorSpace == VK_COLOR_SPACE_SRGB_NONLINEAR_KHR) {
                    chosen = candidate;
                }
            }
        }
        if (!chosen) {
            throw vk::VulkanError("The window offers no 8-bit sRGB format that can be blitted to");
        }
        format_ = chosen->format;

        VkExtent2D extent = capabilities.currentExtent;
        if (extent.width == UINT32_MAX) {
            extent.width = std::clamp(static_cast<std::uint32_t>(width), capabilities.minImageExtent.width,
                                      capabilities.maxImageExtent.width);
            extent.height = std::clamp(static_cast<std::uint32_t>(height), capabilities.minImageExtent.height,
                                       capabilities.maxImageExtent.height);
        }
        std::uint32_t imageCount = capabilities.minImageCount + 1;
        if (capabilities.maxImageCount > 0) {
            imageCount = std::min(imageCount, capabilities.maxImageCount);
        }
        VkCompositeAlphaFlagBitsKHR compositeAlpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR;
        if ((capabilities.supportedCompositeAlpha & compositeAlpha) == 0) {
            compositeAlpha = static_cast<VkCompositeAlphaFlagBitsKHR>(
                capabilities.supportedCompositeAlpha & (~capabilities.supportedCompositeAlpha + 1));
        }

        VkSwapchainKHR old = swapchain_;
        VkSwapchainCreateInfoKHR info{VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR};
        info.surface = surface;
        info.minImageCount = imageCount;
        info.imageFormat = chosen->format;
        info.imageColorSpace = chosen->colorSpace;
        info.imageExtent = extent;
        info.imageArrayLayers = 1;
        info.imageUsage = VK_IMAGE_USAGE_TRANSFER_DST_BIT;
        info.imageSharingMode = VK_SHARING_MODE_EXCLUSIVE;
        info.preTransform = capabilities.currentTransform;
        info.compositeAlpha = compositeAlpha;
        info.presentMode = VK_PRESENT_MODE_FIFO_KHR;
        info.clipped = VK_TRUE;
        info.oldSwapchain = old;
        VkSwapchainKHR swapchain = VK_NULL_HANDLE;
        vk::check(vkCreateSwapchainKHR(device, &info, nullptr, &swapchain), "vkCreateSwapchainKHR");
        destroySwapchain();
        swapchain_ = swapchain;
        extent_ = extent;
        requestedWidth_ = width;
        requestedHeight_ = height;

        std::uint32_t count = 0;
        vk::check(vkGetSwapchainImagesKHR(device, swapchain_, &count, nullptr), "vkGetSwapchainImagesKHR");
        images_.resize(count);
        vk::check(vkGetSwapchainImagesKHR(device, swapchain_, &count, images_.data()), "vkGetSwapchainImagesKHR");
        VkSemaphoreCreateInfo semaphoreInfo{VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO};
        presentable_.resize(count);
        for (VkSemaphore& semaphore : presentable_) {
            vk::check(vkCreateSemaphore(device, &semaphoreInfo, nullptr, &semaphore), "vkCreateSemaphore");
        }
    }

    void destroySwapchain() {
        VkDevice device = context_.device();
        for (VkSemaphore semaphore : presentable_) {
            vkDestroySemaphore(device, semaphore, nullptr);
        }
        presentable_.clear();
        images_.clear();
        if (swapchain_ != VK_NULL_HANDLE) {
            vkDestroySwapchainKHR(device, swapchain_, nullptr);
            swapchain_ = VK_NULL_HANDLE;
        }
    }

    static void transition(VkCommandBuffer commands, VkImage image, VkImageLayout from, VkImageLayout to,
                           VkAccessFlags sourceAccess, VkAccessFlags targetAccess, VkPipelineStageFlags sourceStage,
                           VkPipelineStageFlags targetStage) {
        VkImageMemoryBarrier barrier{VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER};
        barrier.srcAccessMask = sourceAccess;
        barrier.dstAccessMask = targetAccess;
        barrier.oldLayout = from;
        barrier.newLayout = to;
        barrier.srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
        barrier.dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED;
        barrier.image = image;
        barrier.subresourceRange = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1};
        vkCmdPipelineBarrier(commands, sourceStage, targetStage, 0, 0, nullptr, 0, nullptr, 1, &barrier);
    }

    void record(VkImage target) {
        vk::check(vkResetCommandBuffer(commands_, 0), "vkResetCommandBuffer");
        VkCommandBufferBeginInfo beginInfo{VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO};
        beginInfo.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT;
        vk::check(vkBeginCommandBuffer(commands_, &beginInfo), "vkBeginCommandBuffer");
        constexpr VkPipelineStageFlags transfer = VK_PIPELINE_STAGE_TRANSFER_BIT;

        // The GPU renderer's writes, made in an earlier submission, become visible to the copy.
        if (sourceFromDevice_) {
            VkMemoryBarrier rendered{VK_STRUCTURE_TYPE_MEMORY_BARRIER};
            rendered.srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT;
            rendered.dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT;
            vkCmdPipelineBarrier(commands_, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, transfer, 0, 1, &rendered, 0,
                                 nullptr, 0, nullptr);
        }
        transition(commands_, image_.image, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 0,
                   VK_ACCESS_TRANSFER_WRITE_BIT, transfer, transfer);
        VkBufferImageCopy copy{};
        copy.imageSubresource = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1};
        copy.imageExtent = {image_.width, image_.height, 1};
        vkCmdCopyBufferToImage(commands_, source_, image_.image, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &copy);
        transition(commands_, image_.image, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL,
                   VK_ACCESS_TRANSFER_WRITE_BIT, VK_ACCESS_TRANSFER_READ_BIT, transfer, transfer);

        transition(commands_, target, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 0,
                   VK_ACCESS_TRANSFER_WRITE_BIT, transfer, transfer);
        // An sRGB format's clear color is linear; the blit below converts nothing.
        bool srgb = format_ == VK_FORMAT_B8G8R8A8_SRGB || format_ == VK_FORMAT_R8G8B8A8_SRGB;
        float gray = background / 255.0f;
        if (srgb) {
            gray = gray <= 0.04045f ? gray / 12.92f : std::pow((gray + 0.055f) / 1.055f, 2.4f);
        }
        VkClearColorValue clear{};
        clear.float32[0] = gray;
        clear.float32[1] = gray;
        clear.float32[2] = gray;
        clear.float32[3] = 1;
        VkImageSubresourceRange range{VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1};
        vkCmdClearColorImage(commands_, target, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, &clear, 1, &range);

        // The image centered in the window, cut to it where it is larger.
        int width = std::min(sourceWidth_, static_cast<int>(extent_.width));
        int height = std::min(sourceHeight_, static_cast<int>(extent_.height));
        if (width > 0 && height > 0) {
            transition(commands_, target, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL,
                       VK_ACCESS_TRANSFER_WRITE_BIT, VK_ACCESS_TRANSFER_WRITE_BIT, transfer, transfer);
            int sourceX = (sourceWidth_ - width) / 2;
            int sourceY = (sourceHeight_ - height) / 2;
            int targetX = (static_cast<int>(extent_.width) - width) / 2;
            int targetY = (static_cast<int>(extent_.height) - height) / 2;
            VkImageBlit blit{};
            blit.srcSubresource = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1};
            blit.srcOffsets[0] = {sourceX, sourceY, 0};
            blit.srcOffsets[1] = {sourceX + width, sourceY + height, 1};
            blit.dstSubresource = {VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1};
            blit.dstOffsets[0] = {targetX, targetY, 0};
            blit.dstOffsets[1] = {targetX + width, targetY + height, 1};
            vkCmdBlitImage(commands_, image_.image, VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, target,
                           VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, 1, &blit, VK_FILTER_NEAREST);
        }

        transition(commands_, target, VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, VK_IMAGE_LAYOUT_PRESENT_SRC_KHR,
                   VK_ACCESS_TRANSFER_WRITE_BIT, 0, transfer, VK_PIPELINE_STAGE_BOTTOM_OF_PIPE_BIT);
        vk::check(vkEndCommandBuffer(commands_), "vkEndCommandBuffer");
    }

    vk::Context& context_;
    VkCommandPool pool_ = VK_NULL_HANDLE;
    VkCommandBuffer commands_ = VK_NULL_HANDLE;
    VkSemaphore acquired_ = VK_NULL_HANDLE;
    VkFence fence_ = VK_NULL_HANDLE;
    VkSwapchainKHR swapchain_ = VK_NULL_HANDLE;
    VkFormat format_ = VK_FORMAT_UNDEFINED;
    VkExtent2D extent_{};
    int requestedWidth_ = 0;
    int requestedHeight_ = 0;
    std::vector<VkImage> images_;
    /// One per swapchain image, since an image's presentation may still wait on its semaphore.
    std::vector<VkSemaphore> presentable_;
    /// The CPU's output, over the background, and the GPU's.
    vk::Buffer staging_;
    vk::Buffer rendered_;
    VkBuffer source_ = VK_NULL_HANDLE;
    int sourceWidth_ = 0;
    int sourceHeight_ = 0;
    bool sourceFromDevice_ = false;
    vk::Image image_;
};

// MARK: The viewer

struct Picture {
    std::string title;
    CRTPicture picture;
};

/// C64 color bars, 320x200, as the Swift example shows without a picture.
Picture colorBars() {
    C64IndexedImage bars{320, 200, std::vector<std::uint8_t>(320 * 200)};
    for (std::size_t i = 0; i < bars.indices.size(); ++i) {
        bars.indices[i] = static_cast<std::uint8_t>((i % 320) / 20);
    }
    return {"Color bars", CRTPicture::c64(std::move(bars))};
}

Picture loadPicture(const std::string& path) {
    std::ifstream file(path, std::ios::binary);
    if (!file) {
        throw std::runtime_error("cannot open " + path);
    }
    std::vector<std::uint8_t> bytes((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    std::string title = path.substr(path.find_last_of("/\\") == std::string::npos ? 0 : path.find_last_of("/\\") + 1);
    return {title, decodePNGPicture(bytes)};
}

class Viewer {
public:
    Viewer(GLFWwindow* window, Presenter& presenter, CRTVulkanRenderer& gpu, Picture picture)
        : window_(window), presenter_(presenter), gpu_(gpu), picture_(std::move(picture)) {
        deluxe_ = picture_.picture.c64Image() == nullptr;
        if (const CRTRGBImage* image = picture_.picture.rgbImage()) {
            aspect_ = image->pixelAspect;
        }
        glfwSetWindowUserPointer(window, this);
        glfwSetKeyCallback(window, [](GLFWwindow* w, int key, int, int action, int) {
            if (action == GLFW_PRESS) {
                static_cast<Viewer*>(glfwGetWindowUserPointer(w))->key(key);
            }
        });
        glfwSetDropCallback(window, [](GLFWwindow* w, int count, const char** paths) {
            if (count > 0) {
                static_cast<Viewer*>(glfwGetWindowUserPointer(w))->open(paths[0]);
            }
        });
        glfwSetWindowContentScaleCallback(window, [](GLFWwindow* w, float, float) {
            static_cast<Viewer*>(glfwGetWindowUserPointer(w))->render();
        });
        glfwSetWindowRefreshCallback(window, [](GLFWwindow* w) {
            static_cast<Viewer*>(glfwGetWindowUserPointer(w))->needsDraw_ = true;
        });
        glfwSetFramebufferSizeCallback(window, [](GLFWwindow* w, int, int) {
            static_cast<Viewer*>(glfwGetWindowUserPointer(w))->needsDraw_ = true;
        });
        render();
    }

    void run() {
        while (!glfwWindowShouldClose(window_)) {
            glfwWaitEvents();
            if (needsDraw_) {
                needsDraw_ = false;
                int width = 0;
                int height = 0;
                glfwGetFramebufferSize(window_, &width, &height);
                presenter_.draw(width, height);
            }
        }
    }

private:
    void key(int key) {
        switch (key) {
        case GLFW_KEY_ESCAPE: glfwSetWindowShouldClose(window_, GLFW_TRUE); return;
        case GLFW_KEY_G: onGPU_ = !onGPU_; break;
        case GLFW_KEY_R: deluxe_ = !deluxe_; break;
        case GLFW_KEY_2: scale_ = 2; break;
        case GLFW_KEY_3: scale_ = 3; break;
        case GLFW_KEY_S: squarePixels_ = !squarePixels_; break;
        case GLFW_KEY_A: {
            const CRTRGBImage* image = picture_.picture.rgbImage();
            if (image == nullptr) {
                return;
            }
            const auto& presets = CRTPixelAspect::presets();
            std::size_t next = 0;
            for (std::size_t i = 0; i < presets.size(); ++i) {
                if (presets[i].aspect == aspect_) {
                    next = (i + 1) % presets.size();
                }
            }
            aspect_ = presets[next].aspect;
            CRTRGBImage changed = *image;
            changed.pixelAspect = aspect_;
            picture_.picture = CRTPicture::rgb(std::move(changed));
            break;
        }
        default: return;
        }
        render();
    }

    void open(const char* path) {
        try {
            picture_ = loadPicture(path);
        } catch (const std::exception& error) {
            std::fprintf(stderr, "crtdisplaykit-viewer: %s: %s\n", path, error.what());
            return;
        }
        deluxe_ = picture_.picture.c64Image() == nullptr;
        if (const CRTRGBImage* image = picture_.picture.rgbImage()) {
            aspect_ = image->pixelAspect;
        }
        render();
    }

    /// The display's device pixels per point, rounded to a whole number.
    int deviceScale() const {
        float x = 1;
        float y = 1;
        glfwGetWindowContentScale(window_, &x, &y);
        return std::max(1, static_cast<int>(std::lround(std::max(x, y))));
    }

    /// Renders on the GPU or the CPU, sizes the window to the output, and shows it.
    void render() {
        CRTRenderer renderer = deluxe_ ? CRTRenderer::crtGeomDeluxe() : CRTRenderer::vice();
        CRTDisplayOutput output = squarePixels_ ? CRTDisplayOutput::squarePixels(scale_)
                                                : CRTDisplayOutput::presentation(scale_);
        int scale = deviceScale();
        auto start = std::chrono::steady_clock::now();
        CRTImageSize image;
        try {
            if (onGPU_) {
                image = presenter_.showGPU(gpu_, picture_.picture, renderer, output, scale);
            } else {
                CRTRenderedImage rendered = renderer.render(picture_.picture, output, scale);
                presenter_.showCPU(rendered);
                image = {rendered.width, rendered.height};
            }
        } catch (const std::exception& error) {
            std::fprintf(stderr, "crtdisplaykit-viewer: %s\n", error.what());
            return;
        }
        auto milliseconds =
            std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count();

        // Screen coordinates are device pixels on Windows and X11 and points on macOS and Wayland.
        int windowWidth = 0;
        int windowHeight = 0;
        int framebufferWidth = 0;
        int framebufferHeight = 0;
        glfwGetWindowSize(window_, &windowWidth, &windowHeight);
        glfwGetFramebufferSize(window_, &framebufferWidth, &framebufferHeight);
        int pixelsPerCoordinate = windowWidth > 0 && framebufferWidth > windowWidth
            ? static_cast<int>(std::lround(static_cast<double>(framebufferWidth) / windowWidth)) : 1;
        glfwSetWindowSize(window_, (image.width + pixelsPerCoordinate - 1) / pixelsPerCoordinate,
                          (image.height + pixelsPerCoordinate - 1) / pixelsPerCoordinate);

        char aspect[16];
        std::snprintf(aspect, sizeof(aspect), "%.4g", static_cast<double>(picture_.picture.pixelAspect().value()));
        std::string title = picture_.title + " - " + (deluxe_ ? "CRT-Geom Deluxe" : "VICE") + " "
            + (squarePixels_ ? "square " : "") + std::to_string(scale_) + "x, aspect " + aspect + ", "
            + std::to_string(image.width) + "x" + std::to_string(image.height) + " at " + std::to_string(scale)
            + " device px/pt, " + (onGPU_ ? "GPU " : "CPU ") + std::to_string(milliseconds) + " ms";
        glfwSetWindowTitle(window_, title.c_str());
        std::printf("%s\n", title.c_str());
        needsDraw_ = true;
    }

    GLFWwindow* window_;
    Presenter& presenter_;
    CRTVulkanRenderer& gpu_;
    Picture picture_;
    bool onGPU_ = true;
    bool deluxe_ = false;
    bool squarePixels_ = false;
    int scale_ = 2;
    CRTPixelAspect aspect_ = CRTPixelAspect::square();
    bool needsDraw_ = true;
};

int run(int argc, char** argv) {
    Picture picture = argc > 1 ? loadPicture(argv[1]) : colorBars();

    // GLFW finds Vulkan through the loader volk found, which on macOS can be MoltenVK itself.
    if (volkInitialize() != VK_SUCCESS) {
        throw vk::VulkanError("No Vulkan loader: the graphics driver provides none");
    }
    glfwInitVulkanLoader(vkGetInstanceProcAddr);
    glfwSetErrorCallback([](int, const char* message) { std::fprintf(stderr, "GLFW: %s\n", message); });
    if (!glfwInit()) {
        throw std::runtime_error("GLFW could not start");
    }
    struct Terminate {
        ~Terminate() { glfwTerminate(); }
    } terminate;
    if (!glfwVulkanSupported()) {
        throw vk::VulkanError("GLFW finds no Vulkan support for windows");
    }

    glfwWindowHint(GLFW_CLIENT_API, GLFW_NO_API);
    glfwWindowHint(GLFW_RESIZABLE, GLFW_FALSE);
    // Shown once the first output has sized it.
    glfwWindowHint(GLFW_VISIBLE, GLFW_FALSE);
    GLFWwindow* window = glfwCreateWindow(640, 400, picture.title.c_str(), nullptr, nullptr);
    if (window == nullptr) {
        throw std::runtime_error("GLFW could not open a window");
    }
    struct Destroy {
        GLFWwindow* window;
        ~Destroy() { glfwDestroyWindow(window); }
    } destroy{window};

    vk::Context::Options options = vk::Context::optionsFromEnvironment();
    std::uint32_t extensionCount = 0;
    const char** extensions = glfwGetRequiredInstanceExtensions(&extensionCount);
    for (std::uint32_t i = 0; i < extensionCount; ++i) {
        options.instanceExtensions.emplace_back(extensions[i]);
    }
    options.createSurface = [window](VkInstance instance) {
        VkSurfaceKHR surface = VK_NULL_HANDLE;
        vk::check(glfwCreateWindowSurface(instance, window, nullptr, &surface), "glfwCreateWindowSurface");
        return surface;
    };
    vk::Context context(options);
    std::printf("Device: %s%s\n", context.description().c_str(), context.validating() ? " (validation on)" : "");
    CRTVulkanRenderer gpu(context);
    Presenter presenter(context);
    Viewer viewer(window, presenter, gpu, std::move(picture));
    glfwShowWindow(window);
    viewer.run();
    return context.validationErrors() == 0 ? 0 : 1;
}

} // namespace

int main(int argc, char** argv) {
    try {
        return run(argc, argv);
    } catch (const std::exception& error) {
        std::fprintf(stderr, "crtdisplaykit-viewer: %s\n", error.what());
        return 1;
    }
}
