// VICE's PAL CRT filter and window presentation in WebGL 2: the three passes of
// the Metal renderer (C64VICEShaders.metal) as fragment shaders. The channel
// rows and the double-size frame reproduce the CPU's integer arithmetic; the
// presentation filters each device pixel with the CPU's bicubic taps, in the
// CPU's order. One context serves every <c64-display> in the page, since
// browsers allow only a few live WebGL contexts, and each frame is copied into
// the element's own 2D canvas, so the component's canvas stays a 2D canvas.
//
// The CPU renderer stays the reference. It draws whenever WebGL 2 is missing,
// lost, fails its check, or cannot hold a frame, and it produces readback and
// export, so their bytes never depend on a graphics driver.
import { makeTables, firstRasterLine, renderVICEFrame } from "./engine.js";
import { isUnfiltered, presentationTaps, presentVICEFrame, UNIT, windowSize } from "./presentation.js";

const VERTEX = `#version 300 es
// One triangle that covers the viewport.
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// 32-bit wrapping arithmetic through unsigned integers, whose overflow is
// defined, and arithmetic right shifts written out, as in the Metal kernels.
const INTEGER_HELPERS = `
int add(int a, int b) { return int(uint(a) + uint(b)); }
int subtract(int a, int b) { return int(uint(a) - uint(b)); }
int multiply(int a, int b) { return int(uint(a) * uint(b)); }
int shiftRight(int value, int bits) { return value >= 0 ? value >> bits : ~((~value) >> bits); }
int wrap16(int value) {
  int low = int(uint(value) & 0xffffu);
  return low >= 0x8000 ? low - 0x10000 : low;
}`;

// One fragment per output column and channel row, 2W x (H + 1): the channel
// values of row y at column j, the second of each pair the floor mean of two
// columns, each wrapped to 16 bits.
const CHANNELS = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D indices;
uniform int width;
uniform int height;
uniform int firstRasterLine;
uniform int oddLineGain;
uniform int uOnlyDelayLine;
uniform int side[16];
uniform int center[16];
uniform int evenU[16];
uniform int evenV[16];
uniform int oddU[16];
uniform int oddV[16];
out ivec4 channels;
${INTEGER_HELPERS}

bool isOddRow(int row) {
  return ((firstRasterLine + row) & 1) != 0;
}

// VICE's draw buffer: rows back to back, so a column beyond either end of a
// row is the adjacent row's, and index 0 on the lines around the frame.
int pixel(int row, int column) {
  int position = row * width + column;
  if (position < 0 || position >= width * height) {
    return 0;
  }
  uint index = texelFetch(indices, ivec2(position % width, position / width), 0).r;
  return int(min(index, 15u));
}

ivec2 chromaSums(int row, bool odd, int x) {
  int u = 0;
  int v = 0;
  for (int k = -2; k <= 1; k++) {
    int index = pixel(row, x + k);
    u = add(u, odd ? oddU[index] : evenU[index]);
    v = add(v, odd ? oddV[index] : evenV[index]);
  }
  return ivec2(u, v);
}

// Luma, U, and V of channel row y at column x. The row after the last repeats
// the last row with the next raster line's tables and gain.
ivec3 signalAt(int y, int x) {
  int pixelRow = y < height ? y : height - 1;
  bool odd = isOddRow(y);
  int gain = odd ? oddLineGain : 32;
  ivec2 sums = chromaSums(pixelRow, odd, x);
  int previousRow = y > 0 ? y - 1 : (firstRasterLine > 0 ? -1 : 0);
  ivec2 previous = chromaSums(previousRow, isOddRow(y - 1), x);
  int luma = add(add(side[pixel(pixelRow, x - 1)], center[pixel(pixelRow, x)]), side[pixel(pixelRow, x + 1)]);
  int u = multiply(add(sums.x, previous.x), gain);
  int v = uOnlyDelayLine != 0 ? multiply(add(sums.y, sums.y), gain) : multiply(add(sums.y, previous.y), gain);
  return ivec3(luma, u, v);
}

void main() {
  ivec2 position = ivec2(gl_FragCoord.xy);
  int x = position.x / 2;
  ivec3 value = signalAt(position.y, x);
  if ((position.x & 1) != 0) {
    ivec3 next = signalAt(position.y, x + 1);
    value = ivec3(shiftRight(add(value.x, next.x), 1), shiftRight(add(value.y, next.y), 1),
      shiftRight(add(value.z, next.z), 1));
  }
  int r = wrap16(shiftRight(add(value.x, value.z), 16));
  int b = wrap16(shiftRight(add(value.x, value.y), 16));
  int g = wrap16(shiftRight(subtract(value.x, shiftRight(add(multiply(50, value.y), multiply(130, value.z)), 8)), 16));
  channels = ivec4(r, g, b, 0);
}`;

// One fragment per pixel of the double-size frame, 2W x 2H: a picture row
// from its own channel row, a between-line row from that row and the next.
const FRAME = `#version 300 es
precision highp float;
precision highp int;
precision highp isampler2D;
precision highp usampler2D;

uniform isampler2D channels;
uniform usampler2D pictureCurve;
uniform usampler2D betweenCurve;
out uvec4 frame;
${INTEGER_HELPERS}

uint picture(int channel) {
  return texelFetch(pictureCurve, ivec2(clamp(channel, -256, 511) + 256, 0), 0).r;
}

uint between(int sum) {
  return texelFetch(betweenCurve, ivec2(clamp(sum, -512, 1023) + 512, 0), 0).r;
}

void main() {
  ivec2 position = ivec2(gl_FragCoord.xy);
  int row = position.y / 2;
  ivec4 current = texelFetch(channels, ivec2(position.x, row), 0);
  if ((position.y & 1) == 0) {
    frame = uvec4(picture(current.r), picture(current.g), picture(current.b), 255u);
  } else {
    ivec4 next = texelFetch(channels, ivec2(position.x, row + 1), 0);
    frame = uvec4(between(add(current.r, next.r)), between(add(current.g, next.g)),
      between(add(current.b, next.b)), 255u);
  }
}`;

// One fragment per device pixel of the output: the bicubic filter inside the
// image rectangle, transparent outside it. Each of the four frame rows is
// filtered horizontally on unit values without rounding, then the four results
// vertically: the CPU's two passes, in their order, for this one pixel.
const PRESENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp isampler2D;
precision highp usampler2D;

uniform usampler2D frame;
uniform isampler2D columnIndices;
uniform sampler2D columnWeights;
uniform isampler2D rowIndices;
uniform sampler2D rowWeights;
uniform sampler2D unitValues;
uniform int outputHeight;
uniform ivec2 firstPixel;
uniform ivec2 pixelCount;
uniform int unfiltered;
// Always 0, but unknown to the compiler; see product().
uniform uint zero;
out vec4 color;

float unit(uint value) {
  return texelFetch(unitValues, ivec2(int(value), 0), 0).r;
}

// Each product rounds before it is added, as on the CPU; a fused multiply-add
// rounds once and moves presented pixels by 1. GLSL ES cannot turn fusing off,
// and the drivers' fast math reassociates arithmetic barriers such as a
// multiplication by a uniform one, so the product's bits pass through an
// integer exclusive or with a uniform zero: only a rounded float32 has bits.
float product(float weight, float value) {
  return uintBitsToFloat(floatBitsToUint(weight * value) ^ zero);
}

// Rounds half away from zero, as the CPU's Math.round does for these values.
// The scaled value is a product too: fused into the subtraction below, it
// would round half a step the CPU has already rounded up. scaled - whole is
// exact for any scaled in 0...255.
float unitByte(float value) {
  float scaled = product(255.0, clamp(value, 0.0, 1.0));
  float whole = floor(scaled);
  return scaled - whole >= 0.5 ? whole + 1.0 : whole;
}

void main() {
  // The canvas's first row is the framebuffer's last.
  ivec2 position = ivec2(int(gl_FragCoord.x), outputHeight - 1 - int(gl_FragCoord.y));
  if (unfiltered != 0) {
    color = vec4(texelFetch(frame, position, 0)) / 255.0;
    return;
  }
  ivec2 local = position - firstPixel;
  if (any(lessThan(local, ivec2(0))) || any(greaterThanEqual(local, pixelCount))) {
    color = vec4(0.0);
    return;
  }
  ivec4 columns = texelFetch(columnIndices, ivec2(local.x, 0), 0);
  vec4 columnWeight = texelFetch(columnWeights, ivec2(local.x, 0), 0);
  ivec4 rows = texelFetch(rowIndices, ivec2(local.y, 0), 0);
  vec4 rowWeight = texelFetch(rowWeights, ivec2(local.y, 0), 0);
  float r = 0.0;
  float g = 0.0;
  float b = 0.0;
  for (int k = 0; k < 4; k++) {
    float hr = 0.0;
    float hg = 0.0;
    float hb = 0.0;
    for (int m = 0; m < 4; m++) {
      uvec4 texel = texelFetch(frame, ivec2(columns[m], rows[k]), 0);
      float w = columnWeight[m];
      hr = hr + product(w, unit(texel.r));
      hg = hg + product(w, unit(texel.g));
      hb = hb + product(w, unit(texel.b));
    }
    float w = rowWeight[k];
    r = r + product(w, hr);
    g = g + product(w, hg);
    b = b + product(w, hb);
  }
  color = vec4(unitByte(r), unitByte(g), unitByte(b), 255.0) / 255.0;
}`;

// Texture units, one per sampler, so each texture stays bound where its pass reads it.
const UNITS = Object.freeze({
  indices: 0,
  channels: 1,
  pictureCurve: 2,
  betweenCurve: 3,
  frame: 4,
  columnIndices: 5,
  columnWeights: 6,
  rowIndices: 7,
  rowWeights: 8,
  unitValues: 9,
});

// Index textures kept for recently drawn images, so a laced pair's phases and a few pictures on one page alternate
// without uploading their indices again.
const CACHED_IMAGES = 8;

class WebGLUnavailable extends Error {}

function createRenderer(document) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "default",
  });
  if (!gl) {
    return null;
  }
  let resources = null;
  let lost = false;
  canvas.addEventListener("webglcontextlost", (event) => {
    // Allows the browser to restore the context; resources are created again on the next draw.
    event.preventDefault();
    lost = true;
    resources = null;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
  });

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new WebGLUnavailable(gl.getShaderInfoLog(shader) ?? "shader compilation failed");
    }
    return shader;
  }

  function program(fragment, samplers) {
    const result = gl.createProgram();
    gl.attachShader(result, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(result, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
      throw new WebGLUnavailable(gl.getProgramInfoLog(result) ?? "program link failed");
    }
    const uniforms = new Proxy(
      {},
      { get: (cache, name) => (cache[name] ??= gl.getUniformLocation(result, name)) },
    );
    gl.useProgram(result);
    for (const sampler of samplers) {
      gl.uniform1i(uniforms[sampler], UNITS[sampler]);
    }
    return { program: result, uniforms };
  }

  function texture(unit) {
    const result = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, result);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return result;
  }

  function upload(unit, handle, internalFormat, width, height, format, type, data) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, data);
  }

  // A render target texture and its framebuffer, resized on demand.
  function target(unit, internalFormat, format, type) {
    const handle = texture(unit);
    const framebuffer = gl.createFramebuffer();
    let size = "";
    return {
      handle,
      framebuffer,
      resize(width, height) {
        if (size === `${width}x${height}`) {
          return;
        }
        upload(unit, handle, internalFormat, width, height, format, type, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, handle, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new WebGLUnavailable("incomplete framebuffer");
        }
        size = `${width}x${height}`;
      },
    };
  }

  function createResources() {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.disable(gl.BLEND);
    gl.disable(gl.DITHER);
    const vertexArray = gl.createVertexArray();
    gl.bindVertexArray(vertexArray);
    const channels = program(CHANNELS, ["indices"]);
    const frame = program(FRAME, ["channels", "pictureCurve", "betweenCurve"]);
    const present = program(PRESENT, [
      "frame",
      "columnIndices",
      "columnWeights",
      "rowIndices",
      "rowWeights",
      "unitValues",
    ]);
    gl.uniform1ui(present.uniforms.zero, 0);
    const curves = { picture: texture(UNITS.pictureCurve), between: texture(UNITS.betweenCurve) };
    const taps = {
      columnIndices: texture(UNITS.columnIndices),
      columnWeights: texture(UNITS.columnWeights),
      rowIndices: texture(UNITS.rowIndices),
      rowWeights: texture(UNITS.rowWeights),
    };
    upload(UNITS.unitValues, texture(UNITS.unitValues), gl.R32F, 256, 1, gl.RED, gl.FLOAT, UNIT);
    return {
      limit: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)),
      channels,
      frame,
      present,
      curves,
      taps,
      channelRows: target(UNITS.channels, gl.RGBA16I, gl.RGBA_INTEGER, gl.SHORT),
      frameTexture: target(UNITS.frame, gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE),
      images: new Map(),
      boundImage: null,
      tablesKey: null,
      tapsKey: null,
    };
  }

  function bindImage(state, image) {
    let handle = state.images.get(image);
    if (handle) {
      // Most recently used last.
      state.images.delete(image);
    } else {
      handle = texture(UNITS.indices);
      upload(UNITS.indices, handle, gl.R8UI, image.width, image.height, gl.RED_INTEGER, gl.UNSIGNED_BYTE, image.indices);
      if (state.images.size >= CACHED_IMAGES) {
        const [oldest, oldestHandle] = state.images.entries().next().value;
        state.images.delete(oldest);
        gl.deleteTexture(oldestHandle);
      }
      state.boundImage = null;
    }
    state.images.set(image, handle);
    if (state.boundImage !== image) {
      gl.activeTexture(gl.TEXTURE0 + UNITS.indices);
      gl.bindTexture(gl.TEXTURE_2D, handle);
      state.boundImage = image;
    }
  }

  function setTables(state, settings) {
    const key = JSON.stringify(settings);
    if (state.tablesKey === key) {
      return;
    }
    const tables = makeTables(settings);
    const { uniforms } = state.channels;
    gl.useProgram(state.channels.program);
    for (const name of ["side", "center", "evenU", "evenV", "oddU", "oddV"]) {
      gl.uniform1iv(uniforms[name], tables[name]);
    }
    gl.uniform1i(uniforms.oddLineGain, tables.oddLineGain);
    gl.uniform1i(uniforms.uOnlyDelayLine, settings.uOnlyDelayLine ? 1 : 0);
    upload(UNITS.pictureCurve, state.curves.picture, gl.R8UI, 768, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, tables.picture);
    upload(UNITS.betweenCurve, state.curves.between, gl.R8UI, 1536, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, tables.between);
    state.tablesKey = key;
  }

  function setTaps(state, presentation, key) {
    if (state.tapsKey === key) {
      return;
    }
    const { columns, rows, columnTaps, rowTaps } = presentation;
    if (columnTaps) {
      const { taps } = state;
      upload(UNITS.columnIndices, taps.columnIndices, gl.RGBA32I, columns.count, 1, gl.RGBA_INTEGER, gl.INT, columnTaps.index);
      upload(UNITS.columnWeights, taps.columnWeights, gl.RGBA32F, columns.count, 1, gl.RGBA, gl.FLOAT, columnTaps.weight);
      upload(UNITS.rowIndices, taps.rowIndices, gl.RGBA32I, rows.count, 1, gl.RGBA_INTEGER, gl.INT, rowTaps.index);
      upload(UNITS.rowWeights, taps.rowWeights, gl.RGBA32F, rows.count, 1, gl.RGBA, gl.FLOAT, rowTaps.weight);
    }
    state.tapsKey = key;
  }

  function pass(state, step, framebuffer, width, height) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(state[step].program);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Runs the three passes and leaves the output in the canvas's bottom-left corner.
  function render(image, settings, presentation, scale, aspectMode, deviceScale) {
    resources ??= createResources();
    const state = resources;
    const { width, height } = image;
    const frameWidth = 2 * width;
    const sizes = [width, height, frameWidth, 2 * height, presentation.width, presentation.height];
    if (sizes.some((size) => size > state.limit) || Math.max(presentation.columns.count, presentation.rows.count) > state.limit) {
      return false;
    }
    if (canvas.width < presentation.width || canvas.height < presentation.height) {
      canvas.width = Math.max(canvas.width, presentation.width);
      canvas.height = Math.max(canvas.height, presentation.height);
    }
    if (gl.drawingBufferWidth < canvas.width || gl.drawingBufferHeight < canvas.height) {
      return false;
    }

    bindImage(state, image);
    setTables(state, settings);
    setTaps(state, presentation, JSON.stringify([width, height, scale, aspectMode, deviceScale]));

    state.channelRows.resize(frameWidth, height + 1);
    gl.useProgram(state.channels.program);
    const { uniforms } = state.channels;
    gl.uniform1i(uniforms.width, width);
    gl.uniform1i(uniforms.height, height);
    gl.uniform1i(uniforms.firstRasterLine, firstRasterLine(width, height));
    pass(state, "channels", state.channelRows.framebuffer, frameWidth, height + 1);

    state.frameTexture.resize(frameWidth, 2 * height);
    pass(state, "frame", state.frameTexture.framebuffer, frameWidth, 2 * height);

    gl.useProgram(state.present.program);
    const present = state.present.uniforms;
    gl.uniform1i(present.outputHeight, presentation.height);
    gl.uniform1i(present.unfiltered, isUnfiltered(scale, aspectMode, deviceScale) ? 1 : 0);
    gl.uniform2i(present.firstPixel, presentation.columns.first, presentation.rows.first);
    gl.uniform2i(
      present.pixelCount,
      presentation.columnTaps ? presentation.columns.count : 0,
      presentation.rowTaps ? presentation.rows.count : 0,
    );
    pass(state, "present", null, presentation.width, presentation.height);
    return !gl.isContextLost();
  }

  return {
    canvas,
    gl,
    get usable() {
      return !lost && !gl.isContextLost();
    },
    // Draws the presented frame into a 2D context at its origin. Returns false, having drawn nothing, when WebGL
    // cannot draw it, so the caller draws it on the CPU.
    draw(context, image, settings, presentation, scale, aspectMode, deviceScale) {
      if (lost || gl.isContextLost()) {
        return false;
      }
      try {
        if (!render(image, settings, presentation, scale, aspectMode, deviceScale)) {
          return false;
        }
        const { width, height } = presentation;
        context.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
        return true;
      } catch (error) {
        if (error instanceof WebGLUnavailable) {
          resources = null;
          lost = true;
          return false;
        }
        throw error;
      }
    },
    // The presented frame's RGBA bytes, top row first, for the check below.
    read(image, settings, presentation, scale, aspectMode, deviceScale) {
      if (!render(image, settings, presentation, scale, aspectMode, deviceScale)) {
        return null;
      }
      const { width, height } = presentation;
      const bottomUp = new Uint8Array(width * height * 4);
      // The output's first framebuffer row, bottom-left origin, is its last canvas row.
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bottomUp);
      const rgba = new Uint8ClampedArray(bottomUp.length);
      const row = width * 4;
      for (let y = 0; y < height; y++) {
        rgba.set(bottomUp.subarray((height - 1 - y) * row, (height - y) * row), y * row);
      }
      return rgba;
    },
  };
}

// A small image that uses every color index on both line parities, beside its neighbors in both directions.
function checkImage() {
  const width = 24;
  const height = 13;
  const indices = new Uint8Array(width * height);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = (i * 7 + Math.floor(i / width) * 5) & 15;
  }
  return { width, height, indices };
}

// Draws the check image with settings away from the defaults and compares the output with the CPU's, byte for byte,
// at one and two device pixels per point. A driver that differs anywhere leaves the CPU to draw.
function passesCheck(renderer) {
  return checkResults(renderer).every((result) => result.differences === 0);
}

function checkResults(renderer) {
  const image = checkImage();
  const settings = {
    brightness: 1100,
    contrast: 1300,
    saturation: 1400,
    tint: 1080,
    gamma: 1100,
    blur: 600,
    scanlineShade: 700,
    oddLineOffset: 900,
    oddLinePhase: 1250,
    uOnlyDelayLine: false,
    model: "6569R1",
  };
  const frame = renderVICEFrame(image, settings);
  const results = [];
  for (const [scale, aspectMode, deviceScale] of [
    [3, "true", 1],
    [2, "true", 2],
    [2, "off", 1],
  ]) {
    const expected = presentVICEFrame(frame, scale, aspectMode, deviceScale);
    const presentation = presentationTaps(frame, scale, aspectMode, deviceScale);
    const actual = renderer.read(image, settings, presentation, scale, aspectMode, deviceScale);
    let differences = actual?.length === expected.rgba.length ? 0 : Infinity;
    let largest = 0;
    let first = null;
    for (let i = 0; actual && differences !== Infinity && i < actual.length; i++) {
      const difference = Math.abs(actual[i] - expected.rgba[i]);
      if (difference) {
        differences += 1;
        largest = Math.max(largest, difference);
        first ??= { index: i, actual: actual[i], expected: expected.rgba[i] };
      }
    }
    results.push({ scale, aspectMode, deviceScale, differences, largest, first });
  }
  return results;
}

// Why the page draws VICE on the CPU or the GPU, for the package's browser checks: the check's results per output,
// or the error that kept WebGL from drawing.
export function inspectVICEWebGL() {
  try {
    const renderer = typeof document === "undefined" ? null : createRenderer(document);
    return renderer ? { results: checkResults(renderer) } : { error: "WebGL 2 is unavailable" };
  } catch (error) {
    return { error: String(error?.message ?? error) };
  }
}

let shared;

// The page's WebGL renderer, or null when WebGL 2 is unavailable or does not match the CPU renderer.
export function viceWebGL() {
  if (shared === undefined) {
    shared = null;
    try {
      const renderer = typeof document === "undefined" ? null : createRenderer(document);
      if (renderer && passesCheck(renderer)) {
        shared = renderer;
      }
    } catch {
      shared = null;
    }
  }
  return shared?.usable ? shared : null;
}

// A VICE Display frame that WebGL draws: its size in CSS pixels, a device-pixel draw into a 2D canvas, and its
// one-pixel-per-point bytes, rendered on the CPU when first read. A draw that WebGL cannot make falls back to the
// CPU's device pixels. Null when WebGL is unavailable.
export function renderVICEWebGLDisplay(image, { settings, scale, aspectMode, deviceScale }) {
  const renderer = viceWebGL();
  if (!renderer) {
    return null;
  }
  const texture = { width: 2 * image.width, height: 2 * image.height };
  const presentation = presentationTaps(texture, scale, aspectMode, deviceScale);
  const points = windowSize(texture.width, texture.height, scale, aspectMode);
  let frame = null;
  let pointPixels = null;
  let devicePixels = null;
  const crtFrame = () => (frame ??= renderVICEFrame(image, settings));
  return {
    width: points.width,
    height: points.height,
    get rgba() {
      pointPixels ??= presentVICEFrame(crtFrame(), scale, aspectMode);
      return pointPixels.rgba;
    },
    device: {
      width: presentation.width,
      height: presentation.height,
      // Draws into a context whose canvas has the device size. Returns whether WebGL drew it.
      draw(context) {
        if (renderer.draw(context, image, settings, presentation, scale, aspectMode, deviceScale)) {
          return true;
        }
        devicePixels ??= presentVICEFrame(crtFrame(), scale, aspectMode, deviceScale);
        const pixels = context.createImageData(presentation.width, presentation.height);
        pixels.data.set(devicePixels.rgba);
        context.putImageData(pixels, 0, 0);
        return false;
      },
    },
  };
}
