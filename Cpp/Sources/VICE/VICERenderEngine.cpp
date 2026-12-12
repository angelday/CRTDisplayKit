#include "VICEInternal.hpp"

#include <algorithm>
#include <unordered_map>

/// Renders frames with VICE's VIC-II PAL CRT model at VICE's double size: each source pixel becomes two output
/// columns, and each source line a picture row followed by a between-line row.
namespace crtdisplaykit::vice {

namespace {

std::int32_t add(std::int32_t a, std::int32_t b) {
    return static_cast<std::int32_t>(static_cast<std::uint32_t>(a) + static_cast<std::uint32_t>(b));
}

std::int32_t subtract(std::int32_t a, std::int32_t b) {
    return static_cast<std::int32_t>(static_cast<std::uint32_t>(a) - static_cast<std::uint32_t>(b));
}

std::int32_t multiply(std::int32_t a, std::int32_t b) {
    return static_cast<std::int32_t>(static_cast<std::uint32_t>(a) * static_cast<std::uint32_t>(b));
}

std::int32_t wrap16(std::int32_t value) {
    return static_cast<std::int16_t>(static_cast<std::uint16_t>(static_cast<std::uint32_t>(value) & 0xffffu));
}

/// The frame as VICE's draw buffer holds it: rows back to back, with two lines of entry 0 before and after, which
/// stand for the raster lines VICE clears and does not draw, and two more entries beyond those, which the filter
/// reaches on a frame one pixel wide. Each pixel is its table entry: a C64 index, clamped to the model's sixteen, or
/// one of a full-color picture's colors, of which entry 0 is black as index 0 is.
struct DrawBuffer {
    std::vector<int> pixels;
    int width;
    int height;
    int firstRasterLine;

    DrawBuffer(int width, int height, int firstRasterLine, const std::vector<int>& entries)
        : width(width), height(height), firstRasterLine(firstRasterLine) {
        std::size_t margin = 2 * static_cast<std::size_t>(width) + 2;
        pixels.assign(margin, 0);
        pixels.insert(pixels.end(), entries.begin(), entries.end());
        pixels.insert(pixels.end(), margin, 0);
    }

    /// Whether row `y` lies on an odd raster line.
    bool isOddRow(int y) const {
        return ((firstRasterLine + y) & 1) != 0;
    }

    /// The position of column 0 of frame row `y`, which may be -1 or `H`; columns beyond either end of a row continue
    /// into the adjacent row.
    std::size_t start(int y) const {
        return static_cast<std::size_t>((y + 2) * width + 2);
    }
};

/// The 4-pixel chroma sums `ΣU` and `ΣV` of one row for columns 0...W, using that row's parity tables.
struct ChromaSums {
    std::vector<std::int32_t> u;
    std::vector<std::int32_t> v;

    void compute(const DrawBuffer& buffer, int y, bool odd, const Tables& tables) {
        const std::vector<std::int32_t>& uTable = odd ? tables.oddU : tables.evenU;
        const std::vector<std::int32_t>& vTable = odd ? tables.oddV : tables.evenV;
        int width = buffer.width;
        std::size_t start = buffer.start(y);
        u.assign(static_cast<std::size_t>(width) + 1, 0);
        v.assign(static_cast<std::size_t>(width) + 1, 0);
        for (int x = 0; x <= width; ++x) {
            std::int32_t su = 0;
            std::int32_t sv = 0;
            for (std::size_t k = start + x - 2; k <= start + x + 1; ++k) {
                auto i = static_cast<std::size_t>(buffer.pixels[k]);
                su = add(su, uTable[i]);
                sv = add(sv, vTable[i]);
            }
            u[x] = su;
            v[x] = sv;
        }
    }
};

/// The channel values of one source row at every output column.
struct ChannelRow {
    std::vector<std::int32_t> r;
    std::vector<std::int32_t> g;
    std::vector<std::int32_t> b;
    std::vector<std::int32_t> luma;
    std::vector<std::int32_t> u;
    std::vector<std::int32_t> v;

    void compute(const DrawBuffer& buffer, int y, const ChromaSums& sums, const ChromaSums& previous, bool odd,
                 const Tables& tables, bool uOnlyDelayLine) {
        int width = buffer.width;
        std::size_t start = buffer.start(y);
        std::int32_t q = odd ? tables.oddLineGain : Tables::evenLineGain;

        // Signal samples (Λ, U, V) at columns 0...W.
        luma.assign(static_cast<std::size_t>(width) + 1, 0);
        u.assign(static_cast<std::size_t>(width) + 1, 0);
        v.assign(static_cast<std::size_t>(width) + 1, 0);
        const std::vector<int>& pixels = buffer.pixels;
        for (int x = 0; x <= width; ++x) {
            luma[x] = add(add(tables.side[static_cast<std::size_t>(pixels[start + x - 1])],
                              tables.center[static_cast<std::size_t>(pixels[start + x])]),
                          tables.side[static_cast<std::size_t>(pixels[start + x + 1])]);
            u[x] = multiply(add(sums.u[x], previous.u[x]), q);
            v[x] = uOnlyDelayLine ? multiply(add(sums.v[x], sums.v[x]), q) : multiply(add(sums.v[x], previous.v[x]), q);
        }

        // Two samples per column, the second the floor mean of this column and the next, as channel values.
        int outputWidth = 2 * width;
        r.assign(static_cast<std::size_t>(outputWidth), 0);
        g.assign(static_cast<std::size_t>(outputWidth), 0);
        b.assign(static_cast<std::size_t>(outputWidth), 0);
        for (int j = 0; j < outputWidth; ++j) {
            int x = j / 2;
            std::int32_t sampleLuma;
            std::int32_t sampleU;
            std::int32_t sampleV;
            if (j % 2 == 0) {
                sampleLuma = luma[x];
                sampleU = u[x];
                sampleV = v[x];
            } else {
                sampleLuma = add(luma[x], luma[x + 1]) >> 1;
                sampleU = add(u[x], u[x + 1]) >> 1;
                sampleV = add(v[x], v[x + 1]) >> 1;
            }
            r[j] = wrap16(add(sampleLuma, sampleV) >> 16);
            b[j] = wrap16(add(sampleLuma, sampleU) >> 16);
            g[j] = wrap16(subtract(sampleLuma, add(multiply(50, sampleU), multiply(130, sampleV)) >> 8) >> 16);
        }
    }
};

/// Writes the picture row and the between-line row of one source row.
void writeRows(int y, const ChannelRow& current, const ChannelRow& next, const Tables& tables, int outputWidth,
               std::vector<std::uint8_t>& rgba) {
    std::size_t offset = 2 * static_cast<std::size_t>(y) * static_cast<std::size_t>(outputWidth) * 4;
    for (int j = 0; j < outputWidth; ++j) {
        rgba[offset] = tables.pictureValue(current.r[j]);
        rgba[offset + 1] = tables.pictureValue(current.g[j]);
        rgba[offset + 2] = tables.pictureValue(current.b[j]);
        offset += 4;
    }
    for (int j = 0; j < outputWidth; ++j) {
        rgba[offset] = tables.betweenValue(add(current.r[j], next.r[j]));
        rgba[offset + 1] = tables.betweenValue(add(current.g[j], next.g[j]));
        rgba[offset + 2] = tables.betweenValue(add(current.b[j], next.b[j]));
        offset += 4;
    }
}

CRTRenderedImage render(const DrawBuffer& frame, const Tables& tables, bool uOnlyDelayLine) {
    int outputWidth = 2 * frame.width;
    int outputHeight = 2 * frame.height;
    CRTRenderedImage image{outputWidth, outputHeight,
                           std::vector<std::uint8_t>(static_cast<std::size_t>(outputWidth) * outputHeight * 4, 255)};

    // Row 0's previous-row sums come from the raster line above the frame, with that line's parity. On the first
    // raster line there is none, and they come from row 0 itself.
    int rowAbove = frame.firstRasterLine > 0 ? -1 : 0;
    ChromaSums previousSums;
    previousSums.compute(frame, rowAbove, frame.isOddRow(-1), tables);

    ChromaSums sums;
    ChannelRow current;
    ChannelRow next;
    for (int y = 0; y <= frame.height; ++y) {
        bool odd = frame.isOddRow(y);
        if (y < frame.height) {
            sums.compute(frame, y, odd, tables);
            next.compute(frame, y, sums, previousSums, odd, tables, uOnlyDelayLine);
            std::swap(previousSums, sums);
        } else {
            // The row after the last one repeats the last row with the tables and gain of raster line R0 + H, using
            // the last row's own sums as its previous-row sums.
            sums.compute(frame, y - 1, odd, tables);
            next.compute(frame, y - 1, sums, previousSums, odd, tables, uOnlyDelayLine);
        }
        if (y > 0) {
            writeRows(y - 1, current, next, tables, outputWidth, image.rgba);
        }
        std::swap(current, next);
    }
    return image;
}

} // namespace

CRTRenderedImage renderFrame(const std::uint8_t* indices, int width, int height, int firstRasterLine,
                             const VICESettings& settings) {
    std::vector<int> entries(static_cast<std::size_t>(width) * static_cast<std::size_t>(height));
    for (std::size_t i = 0; i < entries.size(); ++i) {
        entries[i] = std::min(static_cast<int>(indices[i]), colorCount - 1);
    }
    return render(DrawBuffer(width, height, firstRasterLine, entries), Tables(settings), settings.uOnlyDelayLine);
}

CRTRenderedImage renderFrame(const CRTRGBImage& picture, const VICESettings& settings) {
    // The picture's distinct colors are its table entries, with black first, which the cleared lines around the frame
    // read as they read index 0.
    const std::vector<std::uint8_t>& rgba = picture.rgba();
    std::vector<int> entries;
    entries.reserve(rgba.size() / 4);
    std::unordered_map<std::uint32_t, int> entryOfColor{{0u, 0}};
    std::vector<LineColor> colors{fullColorLineColor(0, 0, 0)};
    for (std::size_t offset = 0; offset < rgba.size(); offset += 4) {
        std::uint8_t r = rgba[offset];
        std::uint8_t g = rgba[offset + 1];
        std::uint8_t b = rgba[offset + 2];
        std::uint32_t key = r | (static_cast<std::uint32_t>(g) << 8) | (static_cast<std::uint32_t>(b) << 16);
        auto [entry, inserted] = entryOfColor.try_emplace(key, static_cast<int>(colors.size()));
        if (inserted) {
            colors.push_back(fullColorLineColor(r, g, b));
        }
        entries.push_back(entry->second);
    }
    DrawBuffer buffer(picture.width(), picture.height(),
                      VICERenderer::firstRasterLine(picture.width(), picture.height()), entries);
    return render(buffer, Tables(settings, colors), settings.uOnlyDelayLine);
}

} // namespace crtdisplaykit::vice
