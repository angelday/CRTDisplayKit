// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

#include <metal_stdlib>
using namespace metal;

struct C64YUV {
    float y;
    float u;
    float v;
};

static float c64_clamp(float value, float lowerBound, float upperBound) {
    return min(max(value, lowerBound), upperBound);
}

static uchar c64_byte(float value) {
    if (!isfinite(value)) {
        return 0;
    }
    return uchar(c64_clamp(round(value), 0.0f, 255.0f));
}

static float c64_source_coordinate(float drawCoordinate, uint sourceExtent, uint drawExtent) {
    if (sourceExtent <= 1 || drawExtent <= 1) {
        return 0.0f;
    }

    float source = (drawCoordinate + 0.5f) * float(sourceExtent) / float(drawExtent) - 0.5f;
    return c64_clamp(source, 0.0f, float(sourceExtent - 1));
}

static float4 c64_rgba_float(uchar4 pixel) {
    return float4(float(pixel.x), float(pixel.y), float(pixel.z), float(pixel.w));
}

static float c64_gamma_pepto(float value) {
    value = c64_clamp(value, 0.0f, 255.0f);

    float factor = pow(255.0f, 1.0f - 2.8f);
    value = max(factor * pow(value, 2.8f), 0.0f);

    factor = pow(255.0f, 1.0f - 1.0f / 2.2f);
    return c64_clamp(factor * pow(value, 1.0f / 2.2f), 0.0f, 255.0f);
}

static uchar4 c64_render_rgb(C64YUV signal) {
    float y = float(c64_byte(signal.y));
    float r = c64_gamma_pepto(c64_clamp(y + 1.140f * signal.v, 0.0f, 255.0f));
    float g = c64_gamma_pepto(c64_clamp(y - 0.396f * signal.u - 0.581f * signal.v, 0.0f, 255.0f));
    float b = c64_gamma_pepto(c64_clamp(y + 2.029f * signal.u, 0.0f, 255.0f));
    return uchar4(c64_byte(r), c64_byte(g), c64_byte(b), 255);
}

static uchar c64_scanline_alpha(C64YUV signal) {
    return c64_byte(255.0f - signal.y + 64.0f);
}

static C64YUV c64_signal_for_index(device const uchar *indices,
                                   device const C64YUV *signalRows,
                                   uint pixelIndex,
                                   uint lineParity) {
    uchar colorIndex = indices[pixelIndex] & 0x0f;
    return signalRows[lineParity * 16 + uint(colorIndex)];
}

static C64YUV c64_pair_chroma_signal(device const uchar *indices,
                                     device const C64YUV *signalRows,
                                     uint rowStart,
                                     uint width,
                                     uint pairX,
                                     uint lineParity) {
    uint leftX = min(pairX * 2, width - 1);
    uint rightX = min(leftX + 1, width - 1);
    C64YUV left = c64_signal_for_index(indices, signalRows, rowStart + leftX, lineParity);
    C64YUV right = c64_signal_for_index(indices, signalRows, rowStart + rightX, lineParity);
    return C64YUV{0.0f, (left.u + right.u) * 0.5f, (left.v + right.v) * 0.5f};
}

static C64YUV c64_delayed_chroma_signal(device const uchar *indices,
                                        device const C64YUV *signalRows,
                                        uint rowStart,
                                        uint width,
                                        uint pairX,
                                        uint line,
                                        uint lineParity,
                                        uint delayLineEnabled,
                                        uint fullChromaDelay) {
    C64YUV signal = c64_pair_chroma_signal(indices, signalRows, rowStart, width, pairX, lineParity);
    if (delayLineEnabled == 0 || line == 0) {
        return signal;
    }

    uint previousLineParity = (line - 1) & 1;
    C64YUV previousSignal = c64_pair_chroma_signal(indices,
                                                   signalRows,
                                                   rowStart - width,
                                                   width,
                                                   pairX,
                                                   previousLineParity);
    signal.u = (signal.u + previousSignal.u) * 0.5f;
    if (fullChromaDelay != 0) {
        signal.v = (signal.v + previousSignal.v) * 0.5f;
    }
    return signal;
}

kernel void c64_index_to_palette_rgba(device const uchar *indices [[buffer(0)]],
                                      device const uchar4 *palette [[buffer(1)]],
                                      device uchar4 *output [[buffer(2)]],
                                      constant uint &pixelCount [[buffer(3)]],
                                      constant uint &width [[buffer(4)]],
                                      constant uint &delayLineEnabled [[buffer(5)]],
                                      device const C64YUV *signalRows [[buffer(6)]],
                                      constant uint &chromaSubsamplingEnabled [[buffer(7)]],
                                      constant uint &fullChromaDelay [[buffer(8)]],
                                      device uchar *scanlineMask [[buffer(9)]],
                                      uint id [[thread_position_in_grid]]) {
    if (id >= pixelCount || width == 0) {
        return;
    }

    uchar index = indices[id] & 0x0f;
    uint line = id / width;
    uint x = id - line * width;
    uint lineParity = line & 1;
    C64YUV baseSignal = signalRows[lineParity * 16 + uint(index)];
    scanlineMask[id] = c64_scanline_alpha(baseSignal);

    if (chromaSubsamplingEnabled != 0) {
        uint rowStart = line * width;
        uint chromaWidth = max(width / 2, 1u);
        float sourceX = c64_clamp(float(x) / 2.0f - 0.25f, 0.0f, float(chromaWidth - 1));
        uint lowerX = uint(floor(sourceX));
        uint upperX = min(lowerX + 1, chromaWidth - 1);
        float blend = sourceX - float(lowerX);

        C64YUV lowerSignal = c64_delayed_chroma_signal(indices,
                                                       signalRows,
                                                       rowStart,
                                                       width,
                                                       lowerX,
                                                       line,
                                                       lineParity,
                                                       delayLineEnabled,
                                                       fullChromaDelay);
        C64YUV upperSignal = c64_delayed_chroma_signal(indices,
                                                       signalRows,
                                                       rowStart,
                                                       width,
                                                       upperX,
                                                       line,
                                                       lineParity,
                                                       delayLineEnabled,
                                                       fullChromaDelay);
        C64YUV outputSignal = C64YUV{
            baseSignal.y,
            mix(lowerSignal.u, upperSignal.u, blend),
            mix(lowerSignal.v, upperSignal.v, blend),
        };
        output[id] = c64_render_rgb(outputSignal);
        return;
    }

    if (delayLineEnabled != 0 && line > 0) {
        uchar previousIndex = indices[id - width] & 0x0f;
        uint delayPaletteOffset = 32 + lineParity * 256 + uint(index) * 16 + uint(previousIndex);
        output[id] = palette[delayPaletteOffset];
        return;
    }

    output[id] = palette[lineParity * 16 + index];
}

kernel void c64_bilinear_scale_mask(device const uchar *source [[buffer(0)]],
                                    device uchar *output [[buffer(1)]],
                                    constant uint &outputPixelCount [[buffer(2)]],
                                    constant uint &sourceWidth [[buffer(3)]],
                                    constant uint &sourceHeight [[buffer(4)]],
                                    constant uint &outputWidth [[buffer(5)]],
                                    constant uint &drawWidth [[buffer(6)]],
                                    constant uint &drawHeight [[buffer(7)]],
                                    constant float &offsetY [[buffer(8)]],
                                    uint id [[thread_position_in_grid]]) {
    if (id >= outputPixelCount || outputWidth == 0 || sourceWidth == 0 || sourceHeight == 0) {
        return;
    }

    uint outputY = id / outputWidth;
    uint outputX = id - outputY * outputWidth;
    float drawY = float(outputY) - offsetY;

    if (drawY < 0.0f || drawY >= float(drawHeight)) {
        output[id] = 0;
        return;
    }

    float sourceY = c64_source_coordinate(drawY, sourceHeight, drawHeight);
    uint y0 = uint(floor(sourceY));
    uint y1 = min(y0 + 1, sourceHeight - 1);
    float yBlend = sourceY - float(y0);

    float sourceX = c64_source_coordinate(float(outputX), sourceWidth, drawWidth);
    uint x0 = uint(floor(sourceX));
    uint x1 = min(x0 + 1, sourceWidth - 1);
    float xBlend = sourceX - float(x0);

    float topLeft = float(source[y0 * sourceWidth + x0]);
    float topRight = float(source[y0 * sourceWidth + x1]);
    float bottomLeft = float(source[y1 * sourceWidth + x0]);
    float bottomRight = float(source[y1 * sourceWidth + x1]);
    float top = mix(topLeft, topRight, xBlend);
    float bottom = mix(bottomLeft, bottomRight, xBlend);
    float value = mix(top, bottom, yBlend);

    output[id] = c64_byte(value);
}

kernel void c64_apply_scanline_mask(device uchar4 *pixels [[buffer(0)]],
                                    device const uchar *mask [[buffer(1)]],
                                    constant uint &outputPixelCount [[buffer(2)]],
                                    constant uint &outputWidth [[buffer(3)]],
                                    constant uint &scanlineCadence [[buffer(4)]],
                                    uint id [[thread_position_in_grid]]) {
    if (id >= outputPixelCount || outputWidth == 0) {
        return;
    }

    uint y = id / outputWidth;
    uint cadence = max(scanlineCadence, 1u);
    if (y % cadence == 0) {
        return;
    }

    float scale = 1.0f - (1.0f / 3.0f) * float(mask[id]) / 255.0f;
    uchar4 pixel = pixels[id];
    pixels[id] = uchar4(c64_byte(float(pixel.x) * scale),
                        c64_byte(float(pixel.y) * scale),
                        c64_byte(float(pixel.z) * scale),
                        pixel.w);
}

kernel void c64_bilinear_scale_rgba(device const uchar4 *source [[buffer(0)]],
                                    device uchar4 *output [[buffer(1)]],
                                    constant uint &outputPixelCount [[buffer(2)]],
                                    constant uint &sourceWidth [[buffer(3)]],
                                    constant uint &sourceHeight [[buffer(4)]],
                                    constant uint &outputWidth [[buffer(5)]],
                                    constant uint &drawWidth [[buffer(6)]],
                                    constant uint &drawHeight [[buffer(7)]],
                                    constant float &offsetY [[buffer(8)]],
                                    uint id [[thread_position_in_grid]]) {
    if (id >= outputPixelCount || outputWidth == 0 || sourceWidth == 0 || sourceHeight == 0) {
        return;
    }

    uint outputY = id / outputWidth;
    uint outputX = id - outputY * outputWidth;
    float drawY = float(outputY) - offsetY;

    if (drawY < 0.0f || drawY >= float(drawHeight)) {
        output[id] = uchar4(255, 255, 255, 255);
        return;
    }

    float sourceY = c64_source_coordinate(drawY, sourceHeight, drawHeight);
    uint y0 = uint(floor(sourceY));
    uint y1 = min(y0 + 1, sourceHeight - 1);
    float yBlend = sourceY - float(y0);

    float sourceX = c64_source_coordinate(float(outputX), sourceWidth, drawWidth);
    uint x0 = uint(floor(sourceX));
    uint x1 = min(x0 + 1, sourceWidth - 1);
    float xBlend = sourceX - float(x0);

    float4 topLeft = c64_rgba_float(source[y0 * sourceWidth + x0]);
    float4 topRight = c64_rgba_float(source[y0 * sourceWidth + x1]);
    float4 bottomLeft = c64_rgba_float(source[y1 * sourceWidth + x0]);
    float4 bottomRight = c64_rgba_float(source[y1 * sourceWidth + x1]);
    float4 top = mix(topLeft, topRight, xBlend);
    float4 bottom = mix(bottomLeft, bottomRight, xBlend);
    float4 value = mix(top, bottom, yBlend);

    output[id] = uchar4(c64_byte(value.x),
                        c64_byte(value.y),
                        c64_byte(value.z),
                        c64_byte(value.w));
}
