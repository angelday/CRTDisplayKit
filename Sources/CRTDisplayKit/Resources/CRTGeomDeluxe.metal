/*
 * Metal adaptation of MAME 0.289's CRT-Geom Deluxe shaders.
 * Copyright (C) 2010-2012 cgwg, Themaister and DOLLS (vertex shader)
 * Copyright (C) 2010-2016 cgwg, Themaister and DOLLS (fragment shader)
 *
 * This program is free software; you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the Free
 * Software Foundation; either version 2 of the License, or (at your option)
 * any later version.
 */

#include <metal_stdlib>
using namespace metal;

// The defaults in MAME's bgfx/chains/crt-geom-deluxe.json for the sliders the parameters do not carry, which
// include zero tilt and unit overscan.
constant float viewDistance = 2.0;
constant float2 tubeAspect(1.0, 0.75);
constant float spotGrowthPower = 3.0;
constant bool curvature [[function_constant(0)]];

// MAME's sliders that CRTGeomDeluxeSettings exposes, clamped to their ranges, and the flat picture's overscan.
struct CRTGeomDeluxeParameters {
    float radius;
    float tubeGamma;
    float spotSize;
    float spotGrowth;
    float maskStrength;
    float maskBrightBoost;
    float halation;
    float blurWidth;
    float rasterBloom;
    float overscan;
};

struct Vertex {
    float4 position [[position]];
    float2 uv;
    float stretch [[flat]];
};

static float2 projectTube(float2 uv, float radius) {
    float r = max(length(uv), 1e-5f);
    float2 surface = uv * (sin(r / radius) / r);
    float z = 1.0 - cos(r / radius);
    return viewDistance * surface / (viewDistance / radius + z);
}

vertex Vertex crt_geom_vertex(uint id [[vertex_id]], constant CRTGeomDeluxeParameters &parameters [[buffer(0)]]) {
    float2 uv = float2((id << 1) & 2, id & 2);
    float2 centerToEdge = 0.5 * tubeAspect;
    float2 projectedEdges = float2(projectTube(float2(centerToEdge.x, 0.0), parameters.radius).x,
                                   projectTube(float2(0.0, centerToEdge.y), parameters.radius).y);
    float2 spans = 2.0 * projectedEdges / tubeAspect;
    return { float4(uv * float2(2.0, -2.0) + float2(-1.0, 1.0), 0.0, 1.0), uv, max(spans.x, spans.y) };
}

static float2 curvedCoordinates(float2 uv, float stretch, float radius) {
    float2 xy = (uv - 0.5) * tubeAspect * stretch;
    float a = dot(xy, xy) + viewDistance * viewDistance;
    float b = -2.0 * (radius * viewDistance + viewDistance * viewDistance);
    float c = viewDistance * viewDistance + 2.0 * radius * viewDistance;
    float t = (-b - sqrt(b * b - 4.0 * a * c)) / (2.0 * a);
    float2 surface = (t * xy) / radius;
    float r = max(abs(radius * acos(sqrt(1.0 - dot(surface, surface)))), 1e-5f);
    return (surface * r / sin(r / radius)) / tubeAspect + 0.5;
}

static float roundedCorner(float2 uv) {
    constexpr float size = 0.01;
    constexpr float smoothness = 1000.0;
    float2 distance = min(uv, 1.0 - uv) * tubeAspect;
    return clamp((size - length(size - min(distance, size))) * smoothness, 0.0, 1.0);
}

static float3 sourcePixel(texture2d<float, access::read> image, int2 pixel, int2 size) {
    if (any(pixel < 0) || any(pixel >= size)) {
        return float3(0.0);
    }
    return image.read(uint2(pixel)).rgb;
}

static float3 scanline(texture2d<float, access::read> image, int2 pixel, int2 size, float4 taps, float tubeGamma) {
    float3 color = sourcePixel(image, pixel + int2(-1, 0), size) * taps.x
                 + sourcePixel(image, pixel, size) * taps.y
                 + sourcePixel(image, pixel + int2(1, 0), size) * taps.z
                 + sourcePixel(image, pixel + int2(2, 0), size) * taps.w;
    return pow(clamp(color, 0.0, 1.0), float3(tubeGamma));
}

static float3 beam(float distance, float3 color, float spotSize, float spotGrowth) {
    float3 width = spotSize + spotGrowth * pow(color, float3(spotGrowthPower));
    float maxWidth = spotSize + spotGrowth;
    float norm = maxWidth / (1.0 + exp(-1.0 / (maxWidth * maxWidth)));
    float3 offset = distance / width;
    return norm * exp(-offset * offset) / width;
}

static float4 lanczosWeights(float x) {
    float4 phase = float4(1.0 + x, x, 1.0 - x, 2.0 - x);
    phase = max(abs(phase * M_PI_F), 1e-5f);
    float4 taps = 2.0 * sin(phase) * sin(phase * 0.5) / (phase * phase);
    return taps / dot(taps, float4(1.0));
}

static float4 outputColor(float3 color, float screenX, float maskStrength, float maskBrightBoost) {
    // MAME's default CC0 aperture_1_2_bgr.png repeats magenta and green on the output pixel grid.
    float3 mask = (uint(screenX) & 1u) == 0 ? float3(1.0, 0.0, 1.0) : float3(0.0, 1.0, 0.0);
    constexpr float brightFraction = 0.5;
    float average = mix(1.0 - maskStrength * (1.0 - maskBrightBoost), 1.0, brightFraction);
    float3 dark = (1.0 - maskStrength) * color + (maskStrength * maskBrightBoost) * color * color;
    float3 bright = (average / brightFraction) * color - (1.0 / brightFraction - 1.0) * dark;
    float3 masked = mix(dark, bright, mask);
    float3 encoded = select(1.055 * pow(masked, float3(1.0 / 2.4)) - 0.055,
                            12.92 * masked, masked < 0.0031308);
    return float4(encoded, 1.0);
}

static float3 oversampledLine(float y, float step, float3 color, constant CRTGeomDeluxeParameters &parameters) {
    float size = parameters.spotSize;
    float growth = parameters.spotGrowth;
    return color * ((beam(y, color, size, growth) + beam(y + step, color, size, growth)) / 3.0
                    + beam(y - step, color, size, growth) / 3.0);
}

fragment float4 crt_geom_deluxe_fragment(Vertex in [[stage_in]],
                                         texture2d<float, access::read> image [[texture(0)]],
                                         texture2d<float> blur [[texture(1)]],
                                         texture2d<float, access::read> average [[texture(2)]],
                                         constant CRTGeomDeluxeParameters &parameters [[buffer(0)]]) {
    float2 uv = curvature ? curvedCoordinates(in.uv, in.stretch, parameters.radius)
                          : (in.uv - 0.5) / parameters.overscan + 0.5;
    float corner = roundedCorner(uv);
    float meanBrightness = dot(average.read(uint2(0)).rgb, float3(1.0)) / 3.0;
    float rasterBloom = 1.0 - parameters.rasterBloom * (meanBrightness - 0.5);
    uv = (uv - 0.5) * rasterBloom + 0.5;

    int2 size = int2(image.get_width(), image.get_height());
    float2 raster = uv * float2(size) - float2(0.5, 0.0);
    float2 fraction = fract(raster);
    int2 pixel = int2(floor(raster));
    float4 taps = lanczosWeights(fraction.x);
    float y = fraction.y - 0.5;
    float footprint = fwidth(raster.y) / 3.0;
    float tubeGamma = parameters.tubeGamma;
    float3 color = oversampledLine(y, footprint, scanline(image, pixel, size, taps, tubeGamma), parameters)
                 + oversampledLine(y + 1.0, footprint, scanline(image, pixel - int2(0, 1), size, taps, tubeGamma),
                                   parameters)
                 + oversampledLine(y - 1.0, footprint, scanline(image, pixel + int2(0, 1), size, taps, tubeGamma),
                                   parameters);

    constexpr sampler blurSampler(coord::normalized, address::clamp_to_edge, filter::linear);
    float3 glow = pow(blur.sample(blurSampler, uv).rgb, float3(tubeGamma));
    // MAME smooths the edge of the halation with an approximation to the error function.
    float2 distance = min(uv, 1.0 - uv) * tubeAspect / (parameters.blurWidth / 320.0);
    float2 gaussian = exp(-distance * distance);
    float2 edge = (step(0.0, distance) - 0.5) * sqrt(1.0 - gaussian) * (1.0 + 0.1749 * gaussian) + 0.5;
    color = mix(color, glow * (edge.x * edge.y), parameters.halation) * (corner * rasterBloom);
    return outputColor(color, in.position.x, parameters.maskStrength, parameters.maskBrightBoost);
}

kernel void crt_geom_deluxe_lowpass(texture2d<float, access::read> input [[texture(0)]],
                                   texture2d<float, access::write> output [[texture(1)]],
                                   constant float *taps [[buffer(0)]], uint2 pixel [[thread_position_in_grid]]) {
    int2 size = int2(input.get_width(), input.get_height());
    float3 color = input.read(pixel).rgb * taps[0];
    for (int i = 1; i <= 7; ++i) {
        color += sourcePixel(input, int2(pixel) - int2(i, 0), size) * taps[i];
        color += sourcePixel(input, int2(pixel) + int2(i, 0), size) * taps[i];
    }
    output.write(float4(color, 1.0), pixel);
}

kernel void crt_geom_deluxe_indexed(device const uchar *indices [[buffer(0)]],
                                    constant uchar4 *palette [[buffer(1)]],
                                    texture2d<float, access::write> output [[texture(0)]],
                                    uint2 pixel [[thread_position_in_grid]]) {
    uint address = pixel.y * output.get_width() + pixel.x;
    output.write(float4(palette[indices[address]]) / 255.0, pixel);
}

kernel void crt_geom_deluxe_average8(texture2d<float, access::read> input [[texture(0)]],
                                    texture2d<float, access::write> output [[texture(1)]],
                                    constant float &gain [[buffer(0)]], uint2 pixel [[thread_position_in_grid]]) {
    // The block's bytes are summed as integers and the mean is rounded half to even, so the CPU renderer, which
    // does the same, reaches the same picture mean for the raster bloom.
    uint2 start = pixel * 8;
    uint2 end = min(start + 8, uint2(input.get_width(), input.get_height()));
    uint3 sum = uint3(0);
    for (uint y = start.y; y < end.y; ++y) {
        for (uint x = start.x; x < end.x; ++x) {
            sum += uint3(rint(input.read(uint2(x, y)).rgb * 255.0));
        }
    }
    output.write(float4(min(rint(float3(sum) * (gain / 64.0)), 255.0) / 255.0, 1.0), pixel);
}

kernel void crt_geom_deluxe_phosphor(texture2d<float, access::read> input [[texture(0)]],
                                    texture2d<float, access::write> output [[texture(1)]],
                                    constant float &tubeGamma [[buffer(0)]],
                                    uint2 pixel [[thread_position_in_grid]]) {
    float3 color = input.read(pixel).rgb;
    // A held frame resets the phosphor age to one. The stored blue channel reserves two bits for age.
    float blue = float(uint(round(color.b * 255.0)) & 252u) / 255.0;
    float3 previous = float3(color.rg, blue);
    float3 light = pow(color, float3(tubeGamma)) + 0.04 * pow(previous, float3(tubeGamma));
    output.write(float4(pow(light, float3(1.0 / tubeGamma)), 1.0), pixel);
}

kernel void crt_geom_deluxe_gaussian(texture2d<float, access::read> input [[texture(0)]],
                                    texture2d<float, access::write> output [[texture(1)]],
                                    constant uint &axis [[buffer(0)]], constant float *taps [[buffer(1)]],
                                    constant float &tubeGamma [[buffer(2)]],
                                    uint2 pixel [[thread_position_in_grid]]) {
    int2 axisStep = axis == 0 ? int2(1, 0) : int2(0, 1);
    int2 lastPixel = int2(input.get_width(), input.get_height()) - 1;
    float3 sum = float3(0.0);
    for (int i = -8; i <= 8; ++i) {
        int2 location = clamp(int2(pixel) + i * axisStep, int2(0), lastPixel);
        sum += pow(input.read(uint2(location)).rgb, float3(tubeGamma)) * taps[abs(i)];
    }
    output.write(float4(pow(sum * taps[9], float3(1.0 / tubeGamma)), 1.0), pixel);
}
