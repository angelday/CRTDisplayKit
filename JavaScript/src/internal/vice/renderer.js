// Renders indexed images the way VICE shows them, as C64VICERenderer does:
// VICE's double-size CRT frame, presented in VICE's window at 2x or 3x.
import { renderVICEFrame } from "./engine.js";
import { presentVICEFrame, windowSize } from "./presentation.js";
import { viceResourceSettings } from "./settings.js";

// VICE renders its CRT only at double size, so it has no output at the source's own size.
function scaleOf(output) {
  if (output === "2x") return 2;
  if (output === "3x") return 3;
  if (output === "signal-rgb") {
    throw new RangeError("the VICE renderer has no signal-rgb output");
  }
  throw new RangeError(`unsupported Canvas output: ${output}`);
}

// VICE's window size for an image: 2x is the window VICE opens with at double size (600x400 for 320x200) and 3x
// the same frame enlarged (900x600). Without aspect correction they are 2x and 3x the source size.
export function viceOutputDimensions(output, { width, height }, aspectCorrection) {
  return windowSize(2 * width, 2 * height, scaleOf(output), aspectCorrection ? "true" : "off");
}

// Renders an indexed image with VICE settings in dialog units and the shared chip revision.
export function renderVICE(image, { settings, chipRevision, output, aspectCorrection }) {
  const scale = scaleOf(output);
  const frame = renderVICEFrame(image, viceResourceSettings(settings, chipRevision));
  return presentVICEFrame(frame, scale, aspectCorrection ? "true" : "off");
}
