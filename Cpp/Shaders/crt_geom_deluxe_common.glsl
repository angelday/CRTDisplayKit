// Vulkan adaptation of MAME 0.289's CRT-Geom Deluxe shaders, GPL-2.0-or-later, https://github.com/mamedev/mame
// Copyright (C) 2010-2012 cgwg, Themaister and DOLLS (vertex shader)
// Copyright (C) 2010-2016 cgwg, Themaister and DOLLS (fragment shader)

// What the CRT-Geom Deluxe passes share. Each working image is a plane of
// RGBA bytes, one pixel per word with red in the low byte, as the CPU
// renderer's eight-bit images hold them; the alpha byte is 255 and never read.

uint deluxe_channel(uint pixel, uint channel) {
    return (pixel >> (channel * 8u)) & 0xffu;
}

// A unit value written to an eight-bit image: clamped, rounded to the nearest
// byte, half to even, and 0 for not a number, as the CPU's textureByte.
uint deluxe_byte(float value) {
    if (!(value > 0.0)) {
        return 0u;
    }
    if (!(value < 1.0)) {
        return 255u;
    }
    precise float scaled = value * 255.0;
    return uint(roundEven(scaled));
}

uint deluxe_pixel(uint r, uint g, uint b) {
    return r | (g << 8) | (b << 16) | 0xff000000u;
}

// A power of a value that is not positive is 0, as the CPU's powf gives for a
// positive exponent; a shader's pow is undefined there.
float deluxe_power(float value, float exponent) {
    return value <= 0.0 ? 0.0 : pow(value, exponent);
}
