"""Inputs shared by the fitting tools: the renderer's parameters and capture placement, the pictures, and the
capture's JPEG settings."""

import io
import re
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
RENDERER = HERE.parent / "renderer.js"
DEFAULT_SOURCE = HERE.parents[2] / "Examples" / "zelda-title.png"


def _number(expr):
    parts = [float(part) for part in expr.split("/")]
    value = parts[0]
    for part in parts[1:]:
        value /= part
    return value


def _renderer_object(name):
    text = RENDERER.read_text()
    match = re.search(r"export const %s = Object\.freeze\(\{(.*?)\}\);" % name, text, re.S)
    if not match:
        raise SystemExit(f"{name} not found in {RENDERER}")
    body = re.sub(r"//[^\n]*", "", match.group(1))
    return {key: _number(expr) for key, expr in re.findall(r"(\w+):\s*([-0-9.]+(?:\s*/\s*[0-9.]+)?)", body)}


def fitted():
    """renderer.js's FITTED parameters."""
    return _renderer_object("FITTED")


def capture_geometry():
    """renderer.js's CAPTURE_GEOMETRY: where the 256x224 picture sits in the 1920x1080 capture."""
    return _renderer_object("CAPTURE_GEOMETRY")


def load_source(path):
    """The source picture's RGB as floats, 0 to 255."""
    return np.asarray(Image.open(path).convert("RGB")).astype(float)


class Capture:
    """The reference capture, and a re-encoder that passes a render through the capture's JPEG quantization tables
    and chroma subsampling, so renders and capture are compared after the same losses."""

    def __init__(self, path):
        image = Image.open(path)
        if image.format != "JPEG":
            raise SystemExit(f"{path}: the tools expect the console's JPEG capture")
        self.pixels = np.asarray(image.convert("RGB")).astype(float)
        self.qtables = image.quantization
        (_, h, v, _), *_ = image.layer
        # Pillow writes 4:4:4, 4:2:2, and 4:2:0. 4:4:0 (half vertical chroma, as Switch captures have) is 4:2:2 on
        # the transposed picture with transposed tables.
        self.transpose = (h, v) == (1, 2)
        self.subsampling = {(1, 1): 0, (2, 1): 1, (2, 2): 2, (1, 2): 1}.get((h, v))
        if self.subsampling is None:
            raise SystemExit(f"{path}: unsupported chroma sampling {h}x{v}")

    def reencode(self, rgb):
        a = np.clip(rgb + 0.5, 0, 255).astype(np.uint8)
        tables = self.qtables
        if self.transpose:
            a = a.transpose(1, 0, 2)
            tables = {k: list(np.array(t).reshape(8, 8).T.ravel()) for k, t in tables.items()}
        buffer = io.BytesIO()
        Image.fromarray(np.ascontiguousarray(a)).save(buffer, "JPEG", qtables=tables, subsampling=self.subsampling)
        buffer.seek(0)
        out = np.asarray(Image.open(buffer).convert("RGB")).astype(float)
        return out.transpose(1, 0, 2) if self.transpose else out
