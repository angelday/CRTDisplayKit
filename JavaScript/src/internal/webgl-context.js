// The page's one WebGL 2 context, which both renderers draw with, since browsers allow only a few live WebGL contexts.
// Each renderer keeps its own programs and textures on its own texture units, binds what each pass reads, and draws
// its output into the canvas's bottom-left corner, which the element's own 2D canvas then copies.

const VERTEX = `#version 300 es
// One triangle that covers the viewport.
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

export class WebGLUnavailable extends Error {}

function createContext(document) {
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
  let lost = false;
  // Counts restorations: a renderer whose resources belong to an earlier one creates them again.
  let generation = 0;
  let prepared = -1;
  canvas.addEventListener("webglcontextlost", (event) => {
    // Allows the browser to restore the context.
    event.preventDefault();
    lost = true;
    generation += 1;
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

  return {
    canvas,
    gl,
    get usable() {
      return !lost && !gl.isContextLost();
    },
    get generation() {
      return generation;
    },
    // The largest texture or viewport side the context takes.
    get limit() {
      return Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    },
    // Sets the state every pass assumes, once per context.
    prepare() {
      if (prepared === generation) {
        return;
      }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
      gl.disable(gl.BLEND);
      gl.disable(gl.DITHER);
      // The shaders draw one triangle from gl_VertexID alone.
      gl.bindVertexArray(gl.createVertexArray());
      prepared = generation;
    },
    // A program of the full-viewport triangle and a fragment shader, with its samplers bound to their units.
    program(fragment, units) {
      const result = gl.createProgram();
      gl.attachShader(result, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(result, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(result);
      if (!gl.getProgramParameter(result, gl.LINK_STATUS)) {
        throw new WebGLUnavailable(gl.getProgramInfoLog(result) ?? "program link failed");
      }
      const uniforms = new Proxy({}, { get: (cache, name) => (cache[name] ??= gl.getUniformLocation(result, name)) });
      gl.useProgram(result);
      for (const [sampler, unit] of Object.entries(units)) {
        gl.uniform1i(uniforms[sampler], unit);
      }
      return { program: result, uniforms };
    },
    texture,
    upload,
    // A render target texture and its framebuffer, resized on demand.
    target(unit, internalFormat, format, type) {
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
    },
    // Grows the canvas to hold an output of width x height. Returns false when the drawing buffer cannot.
    fit(width, height) {
      if (canvas.width < width || canvas.height < height) {
        canvas.width = Math.max(canvas.width, width);
        canvas.height = Math.max(canvas.height, height);
      }
      return gl.drawingBufferWidth >= canvas.width && gl.drawingBufferHeight >= canvas.height;
    },
    // Copies the output in the canvas's bottom-left corner into a 2D context at its origin.
    copy(context, width, height) {
      context.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
    },
    // The output's RGBA bytes, top row first.
    read(width, height) {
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

let shared;

// The page's context, or null without WebGL 2.
export function sharedWebGLContext() {
  if (shared === undefined) {
    shared = null;
    try {
      shared = typeof document === "undefined" ? null : createContext(document);
    } catch {
      shared = null;
    }
  }
  return shared;
}
