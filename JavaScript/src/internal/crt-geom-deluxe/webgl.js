// WebGL 2 adaptation of MAME 0.289's CRT-Geom Deluxe shaders, GPL-2.0-or-later, https://github.com/mamedev/mame
// Copyright (C) 2010-2012 cgwg, Themaister and DOLLS (vertex shader)
// Copyright (C) 2010-2016 cgwg, Themaister and DOLLS (fragment shader)

// CRT-Geom Deluxe's final pass in WebGL 2: the beam, glow, mask, and tube of every device pixel, from the source-sized
// passes the CPU renderer computes. It follows the CPU's float32 steps: the 2x2 quad's footprint from its neighbors'
// tube coordinates rather than fwidth, the glow's bilinear filter written out, and the tube's edge, where the CPU's
// coordinates are not numbers, tested explicitly. GPUs round sines, powers and exponentials their own way, so a draw
// passes when it stays within CRTGeomDeluxeTolerance of the CPU's.
//
// The CPU renderer stays the reference. It draws whenever WebGL 2 is missing, lost, fails its check, or cannot hold a
// frame, and it produces readback and export, so their bytes never depend on a graphics driver.
import { sharedWebGLContext, WebGLUnavailable } from "../webgl-context.js";
import { FLOAT_PI, UNIT } from "./parameters.js";
import { crtGeomDeluxePlanes, finalPassConstants, renderCRTGeomDeluxeFrame } from "./renderer.js";
import { normalizeCRTGeomDeluxeSettings } from "./settings.js";
import { crtGeomDeluxeDifference, withinCRTGeomDeluxeTolerance } from "./tolerance.js";

const f = Math.fround;

const FINAL = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp sampler2D;

uniform usampler2D image;
uniform usampler2D blur;
uniform sampler2D unitValues;
uniform ivec2 imageSize;
uniform ivec2 outputSize;
uniform int curvature;
uniform float radius;
uniform float tubeGamma;
uniform float spotSize;
uniform float spotGrowth;
uniform float halation;
uniform float overscan;
uniform float rasterBloom;
uniform float stretch;
uniform float beamNorm;
uniform float blurScale;
uniform float darkGain;
uniform float boost;
uniform float brightGain;
// Always 0, but unknown to the compiler; see product().
uniform uint zero;
out vec4 color;

const float PI = ${FLOAT_PI};
const vec2 TUBE_ASPECT = vec2(1.0, 0.75);

// A product rounded before it is used, as on the CPU, rather than fused into an addition.
float product(float a, float b) {
  return uintBitsToFloat(floatBitsToUint(a * b) ^ zero);
}

vec3 product3(vec3 a, float b) {
  return vec3(product(a.x, b), product(a.y, b), product(a.z, b));
}

float unit(uint value) {
  return texelFetch(unitValues, ivec2(int(value), 0), 0).r;
}

vec3 texel(usampler2D source, ivec2 position) {
  uvec3 value = texelFetch(source, position, 0).rgb;
  return vec3(unit(value.r), unit(value.g), unit(value.b));
}

float power(float value, float exponent) {
  return value <= 0.0 ? 0.0 : pow(value, exponent);
}

vec3 power3(vec3 value, float exponent) {
  return vec3(power(value.x, exponent), power(value.y, exponent), power(value.z, exponent));
}

// The tube's picture coordinates at an output pixel's center, before raster bloom. False where the CPU's are not
// numbers: beyond the curved tube's edge.
bool tubeCoordinates(ivec2 pixel, out vec2 result) {
  vec2 uv = (vec2(pixel) + 0.5) / vec2(outputSize);
  if (curvature == 0) {
    result = (uv - 0.5) / overscan + 0.5;
    return true;
  }
  vec2 xy = (uv - 0.5) * TUBE_ASPECT * stretch;
  float a = (product(xy.x, xy.x) + product(xy.y, xy.y)) + 4.0;
  float b = -2.0 * (radius * 2.0 + 4.0);
  float c = 4.0 + (2.0 * radius) * 2.0;
  float discriminant = product(b, b) - product(4.0 * a, c);
  if (!(discriminant >= 0.0)) {
    return false;
  }
  float t = (-b - sqrt(discriminant)) / (2.0 * a);
  vec2 surface = (t * xy) / radius;
  float inner = 1.0 - (product(surface.x, surface.x) + product(surface.y, surface.y));
  // The CPU takes the larger of a number and not a number as the number.
  float r = inner < 0.0 ? 1e-5 : max(abs(radius * acos(sqrt(inner))), 1e-5);
  result = ((surface * r) / sin(r / radius)) / TUBE_ASPECT + 0.5;
  return true;
}

float rasterRow(vec2 tube) {
  return product(product(tube.y - 0.5, rasterBloom) + 0.5, float(imageSize.y));
}

float roundedCorner(vec2 uv) {
  vec2 distance = min(uv, 1.0 - uv) * TUBE_ASPECT;
  vec2 inset = 0.01 - min(distance, vec2(0.01));
  return clamp((0.01 - sqrt(product(inset.x, inset.x) + product(inset.y, inset.y))) * 1000.0, 0.0, 1.0);
}

float lanczosTap(float phase) {
  float p = max(abs(phase * PI), 1e-5);
  return (2.0 * sin(p) * sin(p * 0.5)) / product(p, p);
}

// The four-tap scanline in linear light, with black beyond the picture.
vec3 scanline(int x, int y, vec4 taps) {
  vec3 sum = vec3(0.0);
  for (int tap = 0; tap < 4; tap++) {
    int column = x - 1 + tap;
    vec3 value = column >= 0 && y >= 0 && column < imageSize.x && y < imageSize.y
      ? texel(image, ivec2(column, y)) : vec3(0.0);
    sum = tap == 0 ? product3(value, taps[0]) : sum + product3(value, taps[tap]);
  }
  return power3(clamp(sum, 0.0, 1.0), tubeGamma);
}

float beam(float distance, float width) {
  float offset = distance / width;
  return product(beamNorm, exp(-product(offset, offset))) / width;
}

// Three beam samples of one scanline across the output pixel's footprint.
float oversampled(float line, float step, float value) {
  float width = spotSize + product(spotGrowth, product(product(value, value), value));
  return product(value, (beam(line, width) + beam(line + step, width)) / 3.0 + beam(line - step, width) / 3.0);
}

vec3 oversampled3(float line, float step, vec3 value) {
  return vec3(oversampled(line, step, value.x), oversampled(line, step, value.y), oversampled(line, step, value.z));
}

float edge(float distance) {
  float g = exp(-product(distance, distance));
  return product((distance < 0.0 ? -0.5 : 0.5) * sqrt(1.0 - g), 1.0 + product(0.1749, g)) + 0.5;
}

float encoded(float value) {
  return value < 0.0031308 ? product(12.92, value) : product(1.055, power(value, 1.0 / 2.4)) - 0.055;
}

float toByte(float value) {
  if (!(value > 0.0)) {
    return 0.0;
  }
  if (!(value < 1.0)) {
    return 255.0;
  }
  return roundEven(product(value, 255.0));
}

void main() {
  // The canvas's first row is the framebuffer's last.
  ivec2 pixel = ivec2(int(gl_FragCoord.x), outputSize.y - 1 - int(gl_FragCoord.y));
  // The pixel's 2x2 quad, whose differences stand for fwidth: its row's pair of columns, and its column's pair of rows.
  ivec2 quad = pixel & ~1;
  vec2 left;
  vec2 right;
  vec2 top;
  vec2 bottom;
  bool valid = tubeCoordinates(ivec2(quad.x, pixel.y), left) && tubeCoordinates(ivec2(quad.x + 1, pixel.y), right)
    && tubeCoordinates(ivec2(pixel.x, quad.y), top) && tubeCoordinates(ivec2(pixel.x, quad.y + 1), bottom);
  if (!valid) {
    color = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 tube = (pixel.x & 1) == 0 ? left : right;
  float footprint = (abs(rasterRow(right) - rasterRow(left)) + abs(rasterRow(bottom) - rasterRow(top))) / 3.0;

  float corner = roundedCorner(tube);
  vec2 uv = (tube - 0.5) * rasterBloom + 0.5;
  vec2 raster = vec2(product(uv.x, float(imageSize.x)) - 0.5, product(uv.y, float(imageSize.y)));
  vec2 floored = floor(raster);
  vec2 fraction = min(raster - floored, vec2(0.99999994));
  ivec2 source = ivec2(clamp(floored, -1e6, 1e6));
  vec4 taps = vec4(lanczosTap(1.0 + fraction.x), lanczosTap(fraction.x), lanczosTap(1.0 - fraction.x),
    lanczosTap(2.0 - fraction.x));
  taps = taps / (((taps.x + taps.y) + taps.z) + taps.w);
  float line = fraction.y - 0.5;
  vec3 value = (oversampled3(line, footprint, scanline(source.x, source.y, taps))
    + oversampled3(line + 1.0, footprint, scanline(source.x, source.y - 1, taps)))
    + oversampled3(line - 1.0, footprint, scanline(source.x, source.y + 1, taps));

  // The blurred glow, sampled bilinearly with the edge pixels repeated.
  vec2 texelPosition = vec2(product(uv.x, float(imageSize.x)), product(uv.y, float(imageSize.y))) - 0.5;
  vec2 base = floor(texelPosition);
  vec2 weight = texelPosition - base;
  ivec2 last = imageSize - 1;
  ivec2 first = ivec2(clamp(base, vec2(0.0), vec2(last)));
  ivec2 second = ivec2(clamp(base + 1.0, vec2(0.0), vec2(last)));
  vec3 p00 = texel(blur, first);
  vec3 p10 = texel(blur, ivec2(second.x, first.y));
  vec3 p01 = texel(blur, ivec2(first.x, second.y));
  vec3 p11 = texel(blur, second);
  vec3 glowTop = p00 + product3(p10 - p00, weight.x);
  vec3 glowBottom = p01 + product3(p11 - p01, weight.x);
  vec3 glow = power3(glowTop + product3(glowBottom - glowTop, weight.y), tubeGamma);

  vec2 distance = (min(uv, 1.0 - uv) * TUBE_ASPECT) / blurScale;
  float edges = product(edge(distance.x), edge(distance.y));
  value = value + product3(product3(glow, edges) - value, halation);
  value = product3(value, product(corner, rasterBloom));

  // The aperture mask, then sRGB encoding.
  vec3 mask = (pixel.x & 1) == 0 ? vec3(1.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  vec3 bytes;
  for (int channel = 0; channel < 3; channel++) {
    float c = value[channel];
    float dark = product(darkGain, c) + product(product(boost, c), c);
    float bright = product(brightGain, c) - dark;
    bytes[channel] = toByte(encoded(dark + product(bright - dark, mask[channel])));
  }
  color = vec4(bytes / 255.0, 1.0);
}`;

const UNITS = Object.freeze({ image: 11, blur: 12, unitValues: 13 });

function createRenderer(context) {
  const { gl } = context;
  let resources = null;
  let failed = false;

  function createResources() {
    context.prepare();
    const final = context.program(FINAL, UNITS);
    gl.uniform1ui(final.uniforms.zero, 0);
    const unitValues = context.texture(UNITS.unitValues);
    context.upload(UNITS.unitValues, unitValues, gl.R32F, 256, 1, gl.RED, gl.FLOAT, UNIT);
    return {
      generation: context.generation,
      limit: context.limit,
      final,
      unitValues,
      image: context.texture(UNITS.image),
      blur: context.texture(UNITS.blur),
      planes: null,
    };
  }

  function bindPlanes(state, planes) {
    if (state.planes?.image === planes.image && state.planes?.blur === planes.blur) {
      return;
    }
    const { width, height } = planes.image;
    context.upload(UNITS.image, state.image, gl.RGB8UI, width, height, gl.RGB_INTEGER, gl.UNSIGNED_BYTE, planes.image.rgb);
    context.upload(UNITS.blur, state.blur, gl.RGB8UI, width, height, gl.RGB_INTEGER, gl.UNSIGNED_BYTE, planes.blur.rgb);
    state.planes = { image: planes.image, blur: planes.blur };
  }

  // Draws the final pass at width x height and leaves it in the canvas's bottom-left corner.
  function render(planes, curvature, width, height) {
    if (resources?.generation !== context.generation) {
      resources = createResources();
    }
    const state = resources;
    const { image } = planes;
    if ([image.width, image.height, width, height].some((size) => size > state.limit) || !context.fit(width, height)) {
      return false;
    }
    // Other users of the shared context bind their own textures.
    for (const [unit, handle] of [[UNITS.image, state.image], [UNITS.blur, state.blur], [UNITS.unitValues, state.unitValues]]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, handle);
    }
    bindPlanes(state, planes);
    const { parameters } = planes;
    const { rasterBloom, stretch, beamNorm } = finalPassConstants(parameters, planes.meanBrightness);
    const { maskStrength, maskBrightBoost } = parameters;
    const maskFloor = f(1 - f(maskStrength * f(1 - maskBrightBoost)));
    const maskAverage = f(maskFloor + f(f(1 - maskFloor) * 0.5));
    const uniforms = state.final.uniforms;
    gl.useProgram(state.final.program);
    gl.uniform2i(uniforms.imageSize, image.width, image.height);
    gl.uniform2i(uniforms.outputSize, width, height);
    gl.uniform1i(uniforms.curvature, curvature ? 1 : 0);
    for (const name of ["radius", "tubeGamma", "spotSize", "spotGrowth", "halation", "overscan"]) {
      gl.uniform1f(uniforms[name], parameters[name]);
    }
    gl.uniform1f(uniforms.rasterBloom, rasterBloom);
    gl.uniform1f(uniforms.stretch, stretch);
    gl.uniform1f(uniforms.beamNorm, beamNorm);
    gl.uniform1f(uniforms.blurScale, f(parameters.blurWidth / 320));
    gl.uniform1f(uniforms.darkGain, f(1 - maskStrength));
    gl.uniform1f(uniforms.boost, f(maskStrength * maskBrightBoost));
    gl.uniform1f(uniforms.brightGain, f(maskAverage / 0.5));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return !gl.isContextLost();
  }

  function attempt(operation) {
    if (failed || !context.usable) {
      return null;
    }
    try {
      return operation();
    } catch (error) {
      if (error instanceof WebGLUnavailable) {
        resources = null;
        failed = true;
        return null;
      }
      throw error;
    }
  }

  return {
    get usable() {
      return !failed && context.usable;
    },
    // Draws the final pass into a 2D context at its origin. Returns false, having drawn nothing, when WebGL cannot.
    draw(target, planes, curvature, width, height) {
      return (
        attempt(() => {
          if (!render(planes, curvature, width, height)) {
            return false;
          }
          context.copy(target, width, height);
          return true;
        }) ?? false
      );
    },
    // The final pass's RGBA bytes, top row first, for the check below.
    read(planes, curvature, width, height) {
      return attempt(() => (render(planes, curvature, width, height) ? context.read(width, height) : null));
    },
  };
}

// A small picture in its own colors, and the settings and output sizes the check draws it with: the preset, curved
// and flat, and every slider moved on a curved tube, at sizes that leave odd columns and rows in the last quads.
function checkCases() {
  const width = 40;
  const height = 25;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const x = i % width;
    const y = Math.floor(i / width);
    rgba.set([(x * 6) & 255, (y * 10) & 255, ((x + y) * 13) & 255, 255], i * 4);
  }
  const picture = { width, height, rgba };
  const moved = {
    curvature: true,
    maskStrength: 0.6,
    maskBrightBoost: 0.25,
    spotSize: 0.38,
    spotGrowth: 0.2,
    rasterBloom: 0.04,
    halation: 0.2,
    blurWidth: 3.5,
    radius: 2.2,
    crtGamma: 2.8,
    brightness: 0.9,
    contrast: 1.15,
    saturation: 0.7,
  };
  return [
    [picture, { curvature: true }, 75, 51],
    [picture, { curvature: false, saturation: 1.6 }, 80, 50],
    [picture, moved, 113, 75],
  ].map(([image, overrides, w, h]) => ({ picture: image, settings: normalizeCRTGeomDeluxeSettings(overrides), width: w, height: h }));
}

function checkResults(renderer) {
  return checkCases().map(({ picture, settings, width, height }) => {
    const planes = crtGeomDeluxePlanes(picture, settings);
    const expected = renderCRTGeomDeluxeFrame(planes, settings.curvature, width, height).rgba;
    const actual = renderer.read(planes, settings.curvature, width, height);
    const difference = actual ? crtGeomDeluxeDifference(expected, actual) : null;
    return {
      width,
      height,
      curvature: settings.curvature,
      difference,
      passes: difference !== null && withinCRTGeomDeluxeTolerance(difference, settings),
    };
  });
}

let pageRenderer;
let checked;

// The page's one renderer on the shared context, or null without WebGL 2.
function renderer() {
  if (pageRenderer === undefined) {
    const context = sharedWebGLContext();
    pageRenderer = context ? createRenderer(context) : null;
  }
  return pageRenderer;
}

// Why the page draws CRT-Geom Deluxe on the CPU or the GPU, for the package's browser checks: the check's results, or
// the error that kept WebGL from drawing.
export function inspectCRTGeomDeluxeWebGL() {
  try {
    const page = renderer();
    return page ? { results: checkResults(page) } : { error: "WebGL 2 is unavailable" };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

// The page's renderer, or null when WebGL 2 is unavailable or does not stay within the tolerance of the CPU renderer.
export function crtGeomDeluxeWebGL() {
  if (checked === undefined) {
    checked = false;
    try {
      const page = renderer();
      checked = Boolean(page && checkResults(page).every((result) => result.passes));
    } catch {
      checked = false;
    }
  }
  return checked && pageRenderer?.usable ? pageRenderer : null;
}

// A CRT-Geom Deluxe Display frame that WebGL draws: its size in CSS pixels, a device-pixel draw into a 2D canvas, and
// its one-pixel-per-point bytes, which the CPU renders when first read. A draw that WebGL cannot make falls back to the
// CPU's device pixels. Null when WebGL is unavailable.
export function renderCRTGeomDeluxeWebGLDisplay(picture, { settings, width, height, deviceScale }) {
  const renderer = crtGeomDeluxeWebGL();
  if (!renderer) {
    return null;
  }
  const planes = crtGeomDeluxePlanes(picture, settings);
  const device = { width: width * deviceScale, height: height * deviceScale };
  let pointPixels = null;
  let devicePixels = null;
  return {
    width,
    height,
    get rgba() {
      pointPixels ??= renderCRTGeomDeluxeFrame(planes, settings.curvature, width, height);
      return pointPixels.rgba;
    },
    device: {
      ...device,
      // Draws into a context whose canvas has the device size. Returns whether WebGL drew it.
      draw(context) {
        if (renderer.draw(context, planes, settings.curvature, device.width, device.height)) {
          return true;
        }
        devicePixels ??= renderCRTGeomDeluxeFrame(planes, settings.curvature, device.width, device.height);
        const pixels = context.createImageData(device.width, device.height);
        pixels.data.set(devicePixels.rgba);
        context.putImageData(pixels, 0, 0);
        return false;
      },
    },
  };
}
