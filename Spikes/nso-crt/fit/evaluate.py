"""Measures a parameter set against the capture: the README's accuracy figures, for the render as it is and after
the capture's JPEG settings. With --export, also writes what check.mjs needs to compare renderer.js with the
NumPy model."""

import argparse
import json
from pathlib import Path

import numpy as np

import common
import model
from metrics import CROP, LUMA, Metrics, box3


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", required=True, help="the console's JPEG capture")
    parser.add_argument("--source", default=common.DEFAULT_SOURCE, help="the source picture (default: %(default)s)")
    parser.add_argument("--params", help="parameters JSON (default: renderer.js's FITTED)")
    parser.add_argument("--export", help="directory for check.mjs: source.rgba, numpy.rgb, and export.json")
    args = parser.parse_args()

    p = common.fitted()
    if args.params:
        p.update(json.load(open(args.params)))
    geom = common.capture_geometry()
    src = common.load_source(args.source)
    capture = common.Capture(args.capture)
    metrics = Metrics(src, capture, geom, p["maskPhase"])

    raw = np.round(np.clip(model.render(src, p, geom) * 255, 0, 255))
    reencoded = capture.reencode(raw)
    y0, y1, x0, x1 = CROP

    def crop(a):
        return a[y0:y1, x0:x1]

    def text_edge_color(a):
        region = a[835:885, 680:1230]
        lum = region @ LUMA / 255
        mid = (lum > 0.3) & (lum < 0.8)
        return (region.max(-1) - region.min(-1))[mid].mean()

    def white_stem(a):
        column = a[845:873, 1184:1189].mean((1, 2))
        return column.min() / column.max()

    print("over the compared region without the sparkles and the outer %s source columns, 0 to 255:" % 8)
    for name, a in (("capture", capture.pixels), ("render", raw), ("render through JPEG", reencoded)):
        c = crop(a)
        rmse = np.sqrt(np.mean(((c - metrics.cap) ** 2)[metrics.mask]))
        boxed = np.sqrt(np.mean(((box3(c) - metrics.cap_box) ** 2)[metrics.mask]))
        e = metrics.errors(c, c)
        print("%-20s rmse %.2f, boxed %.2f | text edge color %.1f, white stem trough/peak %.3f | cross-color "
              "profiles %.2f, white edges %.2f | %s" % (name, rmse, boxed, text_edge_color(a), white_stem(a),
                                                       e["edge"], e["wedge"], metrics.white_summary(c)))
    off = capture.reencode(np.round(np.clip(model.render(src, {**p, "crossColor": 0.0}, geom) * 255, 0, 255)))
    print("cross-color profiles with cross-color off, through JPEG: %.2f" % metrics.errors(crop(off), crop(off))["edge"])

    if args.export:
        out = Path(args.export)
        out.mkdir(parents=True, exist_ok=True)
        rgba = np.concatenate([src, np.full(src.shape[:2] + (1,), 255.0)], -1).astype(np.uint8)
        rgba.tofile(out / "source.rgba")
        raw.astype(np.uint8).tofile(out / "numpy.rgb")
        json.dump({"sourceWidth": src.shape[1], "sourceHeight": src.shape[0], "params": p}, open(out / "export.json", "w"))
        print(f"wrote {out}/source.rgba, numpy.rgb, export.json")


if __name__ == "__main__":
    main()
