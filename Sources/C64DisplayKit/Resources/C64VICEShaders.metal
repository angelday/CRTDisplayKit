#include <metal_stdlib>
using namespace metal;

// VICE's PAL CRT filter and window presentation on the GPU. The CRT passes
// reproduce VICERenderEngine's integer arithmetic exactly; the presentation
// pass applies C64VICEPresentation's bicubic taps in the same order.

// Each product rounds before it is added, as on the CPU. A fused multiply-add
// rounds once and moves presented pixels by 1.
#pragma METAL fp contract(off)

struct VICECRTParameters {
    uint width;
    uint height;
    int firstRasterLine;
    int oddLineGain;
    uint uOnlyDelayLine;
};

// VICETables for one settings change, in this layout.
struct VICECRTTables {
    int side[16];
    int center[16];
    int evenU[16];
    int evenV[16];
    int oddU[16];
    int oddV[16];
    // Picture rows over channel values -256...511.
    uchar picture[768];
    // Between-line rows over the sum of two channel values, -512...1023.
    uchar between[1536];
};

struct VICEPresentationParameters {
    uint frameWidth;
    uint frameHeight;
    uint outputWidth;
    uint outputHeight;
    // The device pixel columns and rows inside the image rectangle.
    uint firstColumn;
    uint columnCount;
    uint firstRow;
    uint rowCount;
    // The RGBA bytes outside the image, packed with red in the low byte; 0 is transparent.
    uint background;
};

// 32-bit wrapping arithmetic, as VICE's: unsigned overflow is defined, and
// the bits are those of the two's complement result.
static inline int vice_add(int a, int b) {
    return as_type<int>(as_type<uint>(a) + as_type<uint>(b));
}

static inline int vice_sub(int a, int b) {
    return as_type<int>(as_type<uint>(a) - as_type<uint>(b));
}

static inline int vice_mul(int a, int b) {
    return as_type<int>(as_type<uint>(a) * as_type<uint>(b));
}

// Arithmetic shift right, rounding toward negative infinity.
static inline int vice_shift(int value, uint bits) {
    return value >= 0 ? (value >> bits) : ~((~value) >> bits);
}

// The low 16 bits, sign extended.
static inline int vice_wrap16(int value) {
    return int(as_type<short>(ushort(as_type<uint>(value) & 0xffffu)));
}

static inline bool vice_is_odd_row(constant VICECRTParameters &parameters, int row) {
    return ((parameters.firstRasterLine + row) & 1) != 0;
}

// VICE's draw buffer: rows back to back, so a column beyond either end of a
// row is the adjacent row's, and index 0 on the lines around the frame.
static inline uint vice_pixel(device const uchar *indices,
                              constant VICECRTParameters &parameters,
                              int row,
                              int column) {
    int position = row * int(parameters.width) + column;
    if (position < 0 || position >= int(parameters.width * parameters.height)) {
        return 0;
    }
    return min(uint(indices[position]), 15u);
}

// The 4-pixel chroma sums of a row at column x, with that row's parity tables.
static inline int2 vice_chroma_sums(device const uchar *indices,
                                    constant VICECRTParameters &parameters,
                                    constant VICECRTTables &tables,
                                    int row,
                                    bool odd,
                                    int x) {
    int u = 0;
    int v = 0;
    for (int k = -2; k <= 1; k++) {
        uint index = vice_pixel(indices, parameters, row, x + k);
        u = vice_add(u, odd ? tables.oddU[index] : tables.evenU[index]);
        v = vice_add(v, odd ? tables.oddV[index] : tables.evenV[index]);
    }
    return int2(u, v);
}

// Luma, U and V of channel row y at column x, for y in 0...height: the row
// after the last repeats the last row with the next raster line's tables and
// gain, using the last row's sums as its previous-row sums.
static inline int3 vice_signal(device const uchar *indices,
                               constant VICECRTParameters &parameters,
                               constant VICECRTTables &tables,
                               int y,
                               int x) {
    int height = int(parameters.height);
    int pixelRow = y < height ? y : height - 1;
    bool odd = vice_is_odd_row(parameters, y);
    int gain = odd ? parameters.oddLineGain : 32;

    int2 sums = vice_chroma_sums(indices, parameters, tables, pixelRow, odd, x);
    // Row 0's previous-row sums come from the raster line above the frame,
    // with that line's parity; on the first raster line, from row 0 itself.
    int previousRow = y > 0 ? y - 1 : (parameters.firstRasterLine > 0 ? -1 : 0);
    int2 previous = vice_chroma_sums(indices, parameters, tables, previousRow,
                                     vice_is_odd_row(parameters, y - 1), x);

    int luma = vice_add(vice_add(tables.side[vice_pixel(indices, parameters, pixelRow, x - 1)],
                                 tables.center[vice_pixel(indices, parameters, pixelRow, x)]),
                        tables.side[vice_pixel(indices, parameters, pixelRow, x + 1)]);
    int u = vice_mul(vice_add(sums.x, previous.x), gain);
    int v = parameters.uOnlyDelayLine != 0
        ? vice_mul(vice_add(sums.y, sums.y), gain)
        : vice_mul(vice_add(sums.y, previous.y), gain);
    return int3(luma, u, v);
}

// One thread per output column and channel row: the channel values of row y
// at column j, the second of each pair the floor mean of two columns. Each
// value is wrapped to 16 bits, so it is stored as one.
kernel void vice_crt_channels(device const uchar *indices [[buffer(0)]],
                              device short4 *channels [[buffer(1)]],
                              constant VICECRTParameters &parameters [[buffer(2)]],
                              constant VICECRTTables &tables [[buffer(3)]],
                              uint2 position [[thread_position_in_grid]]) {
    uint outputWidth = 2 * parameters.width;
    if (position.x >= outputWidth || position.y > parameters.height) {
        return;
    }

    int x = int(position.x / 2);
    int y = int(position.y);
    int3 sample = vice_signal(indices, parameters, tables, y, x);
    if ((position.x & 1) != 0) {
        int3 next = vice_signal(indices, parameters, tables, y, x + 1);
        sample = int3(vice_shift(vice_add(sample.x, next.x), 1),
                      vice_shift(vice_add(sample.y, next.y), 1),
                      vice_shift(vice_add(sample.z, next.z), 1));
    }

    int luma = sample.x;
    int u = sample.y;
    int v = sample.z;
    int r = vice_wrap16(vice_shift(vice_add(luma, v), 16));
    int b = vice_wrap16(vice_shift(vice_add(luma, u), 16));
    int g = vice_wrap16(vice_shift(vice_sub(luma, vice_shift(vice_add(vice_mul(50, u), vice_mul(130, v)), 8)), 16));
    channels[position.y * outputWidth + position.x] = short4(short(r), short(g), short(b), 0);
}

static inline uchar vice_picture(constant VICECRTTables &tables, int channel) {
    return tables.picture[clamp(channel, -256, 511) + 256];
}

static inline uchar vice_between(constant VICECRTTables &tables, int sum) {
    return tables.between[clamp(sum, -512, 1023) + 512];
}

// One thread per pixel of the double-size frame: a picture row from its own
// channel row, a between-line row from that row and the next.
kernel void vice_crt_frame(device const short4 *channels [[buffer(0)]],
                           device uchar4 *frame [[buffer(1)]],
                           constant VICECRTParameters &parameters [[buffer(2)]],
                           constant VICECRTTables &tables [[buffer(3)]],
                           uint2 position [[thread_position_in_grid]]) {
    uint outputWidth = 2 * parameters.width;
    if (position.x >= outputWidth || position.y >= 2 * parameters.height) {
        return;
    }

    uint row = position.y / 2;
    int4 current = int4(channels[row * outputWidth + position.x]);
    uchar4 pixel;
    if ((position.y & 1) == 0) {
        pixel = uchar4(vice_picture(tables, current.x),
                       vice_picture(tables, current.y),
                       vice_picture(tables, current.z),
                       255);
    } else {
        int4 next = int4(channels[(row + 1) * outputWidth + position.x]);
        pixel = uchar4(vice_between(tables, vice_add(current.x, next.x)),
                       vice_between(tables, vice_add(current.y, next.y)),
                       vice_between(tables, vice_add(current.z, next.z)),
                       255);
    }
    frame[position.y * outputWidth + position.x] = pixel;
}

static inline uchar vice_unit_byte(float value) {
    return uchar(round(255.0f * min(1.0f, max(0.0f, value))));
}

// One thread per output pixel: the bicubic filter inside the image rectangle,
// the background outside it. Each of the four frame rows is first filtered
// horizontally, on unit values and without rounding, then the four results
// vertically: the CPU's two passes, in their order, for this one pixel.
kernel void vice_present(device const uchar4 *frame [[buffer(0)]],
                         device uchar4 *output [[buffer(1)]],
                         device const int *columnTapIndices [[buffer(2)]],
                         device const float *columnTapWeights [[buffer(3)]],
                         device const int *rowTapIndices [[buffer(4)]],
                         device const float *rowTapWeights [[buffer(5)]],
                         constant VICEPresentationParameters &parameters [[buffer(6)]],
                         constant float *unitValues [[buffer(7)]],
                         uint2 position [[thread_position_in_grid]]) {
    if (position.x >= parameters.outputWidth || position.y >= parameters.outputHeight) {
        return;
    }

    uint target = position.y * parameters.outputWidth + position.x;
    if (position.x < parameters.firstColumn || position.x >= parameters.firstColumn + parameters.columnCount
        || position.y < parameters.firstRow || position.y >= parameters.firstRow + parameters.rowCount) {
        output[target] = as_type<uchar4>(parameters.background);
        return;
    }

    uint column = position.x - parameters.firstColumn;
    uint row = position.y - parameters.firstRow;
    float r = 0.0f;
    float g = 0.0f;
    float b = 0.0f;
    for (uint k = 0; k < 4; k++) {
        uint rowTap = row * 4 + k;
        uint frameRow = uint(rowTapIndices[rowTap]) * parameters.frameWidth;
        float hr = 0.0f;
        float hg = 0.0f;
        float hb = 0.0f;
        for (uint m = 0; m < 4; m++) {
            uint columnTap = column * 4 + m;
            float w = columnTapWeights[columnTap];
            uchar4 texel = frame[frameRow + uint(columnTapIndices[columnTap])];
            hr += w * unitValues[texel.x];
            hg += w * unitValues[texel.y];
            hb += w * unitValues[texel.z];
        }
        float w = rowTapWeights[rowTap];
        r += w * hr;
        g += w * hg;
        b += w * hb;
    }
    output[target] = uchar4(vice_unit_byte(r), vice_unit_byte(g), vice_unit_byte(b), 255);
}
