#include "CRTGeomDeluxeVulkanPasses.hpp"
#include "VICE/VICEInternal.hpp"
#include "VICEVulkanStages.hpp"

#include <algorithm>
#include <optional>
#include <string>

namespace crtdisplaykit {

namespace {

/// The tables' bytes as the VICE shaders read them: side, center, evenU, evenV, oddU and oddV as 16 little-endian
/// int32 each, then the picture and between-line curves.
std::vector<std::uint8_t> tableBytes(const vice::Tables& tables) {
    std::vector<std::uint8_t> bytes;
    bytes.reserve(6 * 16 * 4 + tables.picture.size() + tables.between.size());
    for (const std::vector<std::int32_t>* table : {&tables.side, &tables.center, &tables.evenU, &tables.evenV,
                                                   &tables.oddU, &tables.oddV}) {
        for (std::int32_t value : *table) {
            auto word = static_cast<std::uint32_t>(value);
            for (int shift = 0; shift < 32; shift += 8) {
                bytes.push_back(static_cast<std::uint8_t>(word >> shift));
            }
        }
    }
    bytes.insert(bytes.end(), tables.picture.begin(), tables.picture.end());
    bytes.insert(bytes.end(), tables.between.begin(), tables.between.end());
    return bytes;
}

} // namespace

struct CRTVulkanRenderer::Implementation {
    explicit Implementation(vulkan::Context& context)
        : context(context), vice(context), deluxe(context), resources(context) {
        VkPhysicalDeviceProperties properties;
        vkGetPhysicalDeviceProperties(context.physicalDevice(), &properties);
        maximumBufferBytes = properties.limits.maxStorageBufferRange;
        maximumGroups = std::min(properties.limits.maxComputeWorkGroupCount[0],
                                 properties.limits.maxComputeWorkGroupCount[1]);
    }

    /// Throws unless the device's storage buffers and dispatches reach an image of this size.
    void checkSize(std::uint64_t width, std::uint64_t height, std::uint64_t bytesPerPixel) const {
        if (width * height * bytesPerPixel > maximumBufferBytes || vulkan::groups(width) > maximumGroups
            || vulkan::groups(height) > maximumGroups) {
            throw CRTRendererError(CRTRendererError::Kind::invalidDimensions,
                                   "a " + std::to_string(width) + "x" + std::to_string(height)
                                       + " image is beyond the Vulkan device's limits");
        }
    }

    CRTImageSize recordVICE(VkCommandBuffer commandBuffer, const CRTPicture& picture, const VICESettings& settings,
                            CRTDisplayOutput output, int deviceScale, VkBuffer destination,
                            std::uint32_t background) {
        VICERenderer::Presentation mode = VICERenderer::presentation(output, picture.pixelAspect(), deviceScale);
        const int width = picture.width();
        const int height = picture.height();
        const int frameWidth = 2 * width;
        const int frameHeight = 2 * height;
        checkSize(std::uint64_t(frameWidth), std::uint64_t(height) + 1, 8);
        checkSize(std::uint64_t(frameWidth), std::uint64_t(frameHeight), 4);

        vice::Tables tables(settings);
        std::vector<std::uint8_t> bytes = tableBytes(tables);
        const vice::FullColorCoefficients& k = vice::fullColorCoefficients();
        vulkan::VICEStageInput input;
        input.width = static_cast<std::uint32_t>(width);
        input.height = static_cast<std::uint32_t>(height);
        if (const C64IndexedImage* image = picture.c64Image()) {
            input.pixels = image->indices;
        } else {
            input.pixels = picture.rgbImage()->rgba();
            input.fullColor = true;
        }
        input.firstRasterLine = VICERenderer::firstRasterLine(width, height);
        input.oddLineGain = tables.oddLineGain;
        input.uOnlyDelayLine = settings.uOnlyDelayLine;
        input.tables = bytes;
        input.color = vulkan::VICEFullColorParameters{k.yR, k.yG, k.yB, k.pR, k.pG, k.pB, k.qR, k.qG, k.qB,
                                                      tables.chromaScale, static_cast<float>(tables.tint),
                                                      tables.sideWeight, tables.centerWeight};

        if (!mode.presents) {
            vice.record(commandBuffer, resources, input, {}, destination, {});
            return {frameWidth, frameHeight};
        }

        CRTImageSize window = VICEPresentation::windowSize(frameWidth, frameHeight, mode.scale, mode.aspectMode,
                                                           picture.pixelAspect());
        VICEView view{window.width, window.height, deviceScale};
        std::optional<VICEPresentationGeometry> geometry = VICEPresentationGeometry::make(
            frameWidth, frameHeight, view, mode.aspectMode, picture.pixelAspect());
        if (!geometry) {
            throw CRTRendererError(CRTRendererError::Kind::invalidDimensions, "empty view");
        }
        const int outputWidth = view.deviceWidth();
        const int outputHeight = view.deviceHeight();
        checkSize(std::uint64_t(outputWidth), std::uint64_t(outputHeight), 4);
        const int columnCount = std::max(0, geometry->endColumn - geometry->firstColumn);
        const int rowCount = std::max(0, geometry->endRow - geometry->firstRow);
        std::vector<float> columns;
        for (int x = geometry->firstColumn; x < geometry->firstColumn + columnCount; ++x) {
            columns.push_back(geometry->textureX(x));
        }
        std::vector<float> rows;
        for (int y = geometry->firstRow; y < geometry->firstRow + rowCount; ++y) {
            rows.push_back(geometry->textureY(y));
        }
        vice::Taps columnTaps(columns, frameWidth);
        vice::Taps rowTaps(rows, frameHeight);
        std::vector<std::int32_t> columnIndices(columnTaps.index.begin(), columnTaps.index.end());
        std::vector<std::int32_t> rowIndices(rowTaps.index.begin(), rowTaps.index.end());

        vulkan::VICEPresentationInput presentation;
        presentation.outputWidth = static_cast<std::uint32_t>(outputWidth);
        presentation.outputHeight = static_cast<std::uint32_t>(outputHeight);
        presentation.firstColumn = static_cast<std::uint32_t>(columnCount > 0 ? geometry->firstColumn : 0);
        presentation.columnCount = static_cast<std::uint32_t>(columnCount);
        presentation.firstRow = static_cast<std::uint32_t>(rowCount > 0 ? geometry->firstRow : 0);
        presentation.rowCount = static_cast<std::uint32_t>(rowCount);
        presentation.columnTapIndices = columnIndices;
        presentation.columnTapWeights = columnTaps.weight;
        presentation.rowTapIndices = rowIndices;
        presentation.rowTapWeights = rowTaps.weight;
        presentation.background = background;

        VkBuffer frame = resources.buffer(VkDeviceSize(frameWidth) * frameHeight * 4, false).buffer;
        vice.record(commandBuffer, resources, input, std::span(&presentation, 1), frame, std::span(&destination, 1));
        return {outputWidth, outputHeight};
    }

    vulkan::Context& context;
    vulkan::VICEVulkanStages vice;
    vulkan::CRTGeomDeluxeVulkanPasses deluxe;
    vulkan::Resources resources;
    std::uint64_t maximumBufferBytes = 0;
    std::uint32_t maximumGroups = 0;
};

CRTVulkanRenderer::CRTVulkanRenderer(vulkan::Context& context)
    : implementation_(std::make_unique<Implementation>(context)) {}

CRTVulkanRenderer::~CRTVulkanRenderer() = default;

CRTImageSize CRTVulkanRenderer::record(VkCommandBuffer commandBuffer, const CRTPicture& picture,
                                       const CRTRenderer& renderer, CRTDisplayOutput output, int deviceScale,
                                       const vulkan::Buffer& destination, std::uint32_t background) {
    CRTImageSize size = renderer.renderedSize(output, picture, deviceScale);
    if (destination.size < VkDeviceSize(size.width) * size.height * 4) {
        throw CRTRendererError(CRTRendererError::Kind::invalidDimensions,
                               "the destination holds fewer than " + std::to_string(size.width) + "x"
                                   + std::to_string(size.height) + " pixels");
    }
    Implementation& gpu = *implementation_;
    gpu.resources.clear();
    if (const VICESettings* settings = renderer.viceSettings()) {
        return gpu.recordVICE(commandBuffer, picture, *settings, output, deviceScale, destination.buffer, background);
    }
    gpu.checkSize(std::uint64_t(picture.width()), std::uint64_t(picture.height()), 4);
    gpu.checkSize(std::uint64_t(size.width), std::uint64_t(size.height), 4);
    gpu.deluxe.record(commandBuffer, gpu.resources, picture, *renderer.crtGeomDeluxeSettings(),
                      static_cast<std::uint32_t>(size.width), static_cast<std::uint32_t>(size.height),
                      destination.buffer);
    return size;
}

CRTRenderedImage CRTVulkanRenderer::render(const CRTPicture& picture, const CRTRenderer& renderer,
                                           CRTDisplayOutput output, int deviceScale) {
    CRTImageSize size = renderer.renderedSize(output, picture, deviceScale);
    vulkan::Context& context = implementation_->context;
    vulkan::Buffer destination = context.createBuffer(VkDeviceSize(size.width) * size.height * 4, true);
    CRTRenderedImage image{size.width, size.height, {}};
    try {
        context.submitAndWait([&](VkCommandBuffer commandBuffer) {
            record(commandBuffer, picture, renderer, output, deviceScale, destination);
            vulkan::computeBarrier(commandBuffer, true);
        });
        const auto* bytes = static_cast<const std::uint8_t*>(destination.mapped);
        image.rgba.assign(bytes, bytes + std::size_t(size.width) * size.height * 4);
    } catch (...) {
        implementation_->resources.clear();
        context.destroy(destination);
        throw;
    }
    implementation_->resources.clear();
    context.destroy(destination);
    return image;
}

} // namespace crtdisplaykit
