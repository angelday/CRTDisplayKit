"""Finds where the source picture sits in the capture: the origin and pixel size that best correlate the capture's
smoothed luma, sampled at source pixel centers, with the source's luma. A grid search, refined by Nelder-Mead, then
refits on the top, bottom, left, and right halves to look for curvature.

The model fit refined the result slightly (CAPTURE_GEOMETRY in renderer.js)."""

import argparse

import numpy as np
from PIL import Image
from scipy import ndimage, optimize

import common


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", required=True, help="the console's capture")
    parser.add_argument("--source", default=common.DEFAULT_SOURCE, help="the source picture (default: %(default)s)")
    parser.add_argument("--rows", default="31,192", help="source rows to compare, first and end (default: %(default)s)")
    args = parser.parse_args()

    luma = np.array([0.299, 0.587, 0.114])
    capture = np.asarray(Image.open(args.capture).convert("RGB")).astype(float) / 255 @ luma
    src = common.load_source(args.source) / 255 @ luma
    H, W = src.shape
    r0, r1 = map(int, args.rows.split(","))
    smooth = ndimage.gaussian_filter(capture, (2.5, 2.0))  # hides the grille and scanlines

    def sample(x0, sx, y0, sy):
        X, Y = np.meshgrid(x0 + (np.arange(W) + 0.5) * sx, y0 + (np.arange(H) + 0.5) * sy)
        return ndimage.map_coordinates(smooth, [Y, X], order=1)

    def cost(q, rows=slice(r0, r1), cols=slice(0, W)):
        return -np.corrcoef(sample(*q)[rows, cols].ravel(), src[rows, cols].ravel())[0, 1]

    # Coarse grid around a picture filling the capture's height.
    ch, cw = capture.shape
    sy0 = ch / H
    best = None
    for sx in np.arange(0.95, 1.06, 0.005) * sy0 * 8 / 7:
        for sy in np.arange(0.93, 0.99, 0.005) * sy0:
            for x0 in np.arange((cw - W * sx) / 2 - 6, (cw - W * sx) / 2 + 6, 1.0):
                for y0 in np.arange(-4, 4, 1.0):
                    c = cost((x0, sx, y0, sy))
                    if best is None or c < best[0]:
                        best = (c, (x0, sx, y0, sy))

    def refine(f, q):
        # An explicit first simplex: Nelder-Mead's default step for a coordinate at 0 is too small to move it.
        simplex = np.array([q] + [np.add(q, step) for step in np.diag([0.5, 0.005, 0.5, 0.005])])
        return optimize.minimize(f, q, method="Nelder-Mead",
                                 options={"xatol": 1e-4, "fatol": 1e-8, "maxiter": 4000, "initial_simplex": simplex})

    r = refine(cost, best[1])
    x0, sx, y0, sy = r.x
    print("x0 %.3f, y0 %.3f, sx %.4f, sy %.4f (correlation %.4f)" % (x0, y0, sx, sy, -r.fun))
    print("picture %.1f x %.1f, %.1f%% of the frame height, pixel aspect %.4f (8:7 is %.4f)"
          % (W * sx, H * sy, 100 * H * sy / ch, sx / sy, 8 / 7))
    for name, rows, cols in (("top", slice(r0, (r0 + r1) // 2), slice(0, W)),
                             ("bottom", slice((r0 + r1) // 2, r1), slice(0, W)),
                             ("left", slice(r0, r1), slice(0, W // 2)), ("right", slice(r0, r1), slice(W // 2, W))):
        rr = refine(lambda q: cost(q, rows, cols), r.x)
        print("%-6s x0 %.3f, sx %.4f, y0 %.3f, sy %.4f" % (name, *rr.x))


if __name__ == "__main__":
    main()
