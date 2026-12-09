// Renders pictures the way VICE shows them, as VICERenderer does: VICE's double-size CRT frame, presented in VICE's
// window at 2x or 3x, at one or more device pixels per point. A picture is C64 indices, or rgba bytes in its own
// colors, which VICE's filter takes as VICEFullColor describes; the pixel aspect is the PAL C64's or a picture's own.
import { outputGeometry } from "../geometry.js";
import { renderVICEFrame } from "./engine.js";
import { presentVICEFrame, PAL_PIXEL_ASPECT } from "./presentation.js";
import { viceResourceSettings } from "./settings.js";
import { renderVICEWebGLDisplay } from "./webgl.js";

// VICE's window size for a picture: 2x is the window VICE opens with at double size (600x400 for 320x200) and 3x the
// same frame enlarged (900x600). Without aspect correction, or with square pixels, they are 2x and 3x the source size.
export function viceOutputDimensions(output, { width, height }, aspectCorrection, pixelAspect = PAL_PIXEL_ASPECT) {
  const { width: windowWidth, height: windowHeight } = outputGeometry(output, { width, height }, aspectCorrection, pixelAspect);
  return { width: windowWidth, height: windowHeight };
}

// Renders a picture with VICE settings in dialog units and the shared chip revision, in VICE's window on a display
// with deviceScale device pixels per point.
export function renderVICE(image, { settings, chipRevision, output, aspectCorrection, deviceScale = 1, pixelAspect = PAL_PIXEL_ASPECT }) {
  const { scale, aspectMode } = outputGeometry(output, image, aspectCorrection, pixelAspect);
  const frame = renderVICEFrame(image, viceResourceSettings(settings, chipRevision));
  return presentVICEFrame(frame, scale, aspectMode, deviceScale, pixelAspect);
}

// Display mode's VICE frame drawn with WebGL, when the page has it: the window renderVICEDisplay gives, whose
// device.draw(context) draws its device pixels into a canvas of device.width x device.height and returns whether
// WebGL drew them, and whose rgba is rendered on the CPU when first read. Null without WebGL.
export function renderVICEAcceleratedDisplay(image, { settings, chipRevision, output, aspectCorrection, deviceScale, pixelAspect = PAL_PIXEL_ASPECT }) {
  const { scale, aspectMode } = outputGeometry(output, image, aspectCorrection, pixelAspect);
  return renderVICEWebGLDisplay(image, {
    settings: viceResourceSettings(settings, chipRevision),
    scale,
    aspectMode,
    deviceScale,
    pixelAspect,
  });
}

// Display mode's VICE frame: width, height and rgba are VICE's window at one pixel per point, which readback and
// export report, and device holds the same window at deviceScale device pixels per point for the canvas. Both come
// from one CRT frame; at a device scale above one, the one-pixel-per-point pixels are presented when first read.
export function renderVICEDisplay(image, { settings, chipRevision, output, aspectCorrection, deviceScale, pixelAspect = PAL_PIXEL_ASPECT }) {
  const geometry = outputGeometry(output, image, aspectCorrection, pixelAspect);
  const { scale, aspectMode } = geometry;
  const frame = renderVICEFrame(image, viceResourceSettings(settings, chipRevision));
  if (deviceScale === 1) {
    return presentVICEFrame(frame, scale, aspectMode, 1, pixelAspect);
  }
  const device = presentVICEFrame(frame, scale, aspectMode, deviceScale, pixelAspect);
  let points = null;
  return {
    width: geometry.width,
    height: geometry.height,
    device,
    get rgba() {
      points ??= presentVICEFrame(frame, scale, aspectMode, 1, pixelAspect);
      return points.rgba;
    },
  };
}
