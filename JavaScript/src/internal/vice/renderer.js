// Renders indexed images the way VICE shows them, as C64VICERenderer does:
// VICE's double-size CRT frame, presented in VICE's window at 2x or 3x, at
// one or more device pixels per point.
import { validateOutput } from "../contract.js";
import { renderVICEFrame } from "./engine.js";
import { presentVICEFrame, windowSize } from "./presentation.js";
import { viceResourceSettings } from "./settings.js";
import { renderVICEWebGLDisplay } from "./webgl.js";

// VICE renders its CRT only at double size, so it has no output at the source's own size.
function scaleOf(output) {
  return validateOutput(output) === "2x" ? 2 : 3;
}

// VICE's window size for an image: 2x is the window VICE opens with at double size (600x400 for 320x200) and 3x
// the same frame enlarged (900x600). Without aspect correction they are 2x and 3x the source size.
export function viceOutputDimensions(output, { width, height }, aspectCorrection) {
  return windowSize(2 * width, 2 * height, scaleOf(output), aspectCorrection ? "true" : "off");
}

// Renders an indexed image with VICE settings in dialog units and the shared chip revision, in VICE's window on a
// display with deviceScale device pixels per point.
export function renderVICE(image, { settings, chipRevision, output, aspectCorrection, deviceScale = 1 }) {
  const scale = scaleOf(output);
  const frame = renderVICEFrame(image, viceResourceSettings(settings, chipRevision));
  return presentVICEFrame(frame, scale, aspectCorrection ? "true" : "off", deviceScale);
}

// Display mode's VICE frame drawn with WebGL, when the page has it: the window renderVICEDisplay gives, whose
// device.draw(context) draws its device pixels into a canvas of device.width x device.height and returns whether
// WebGL drew them, and whose rgba is rendered on the CPU when first read. Null without WebGL.
export function renderVICEAcceleratedDisplay(image, { settings, chipRevision, output, aspectCorrection, deviceScale }) {
  return renderVICEWebGLDisplay(image, {
    settings: viceResourceSettings(settings, chipRevision),
    scale: scaleOf(output),
    aspectMode: aspectCorrection ? "true" : "off",
    deviceScale,
  });
}

// Display mode's VICE frame: width, height and rgba are VICE's window at one pixel per point, which readback and
// export report, and device holds the same window at deviceScale device pixels per point for the canvas. Both come
// from one CRT frame; at a device scale above one, the one-pixel-per-point pixels are presented when first read.
export function renderVICEDisplay(image, { settings, chipRevision, output, aspectCorrection, deviceScale }) {
  const scale = scaleOf(output);
  const aspectMode = aspectCorrection ? "true" : "off";
  const frame = renderVICEFrame(image, viceResourceSettings(settings, chipRevision));
  if (deviceScale === 1) {
    return presentVICEFrame(frame, scale, aspectMode);
  }
  const device = presentVICEFrame(frame, scale, aspectMode, deviceScale);
  const { width, height } = windowSize(frame.width, frame.height, scale, aspectMode);
  let points = null;
  return {
    width,
    height,
    device,
    get rgba() {
      points ??= presentVICEFrame(frame, scale, aspectMode);
      return points.rgba;
    },
  };
}
