"""The fit's error terms, comparing a render with the capture of Examples/zelda-title.png.

The regions below belong to that capture: other pictures need their own crop and exclusions."""

import numpy as np
from scipy import ndimage

import model

# Capture rows and columns the fits compare (y0, y1, x0, x1): the picture between its black top rows and the
# console's hint bar.
CROP = (140, 880, 286, 1630)
# Where the title screen's sparkles moved between the source and the capture (x, y, width, height).
SPARKLES = ((540, 380, 90, 80), (1080, 380, 60, 60))
# Source columns left out at each side: the capture fades there and the renderer does not.
SIDE = 8
# The copyright line (y0, y1, x0, x1).
TEXT = (835, 885, 680, 1230)

LUMA = np.array([0.299, 0.587, 0.114])
NAMES = ("box", "edge", "fold", "white", "text", "wedge")


def box3(a):
    """3-pixel horizontal box: removes the grille."""
    return ndimage.uniform_filter1d(a, 3, axis=1)


class Metrics:
    def __init__(self, src, capture, geom, mask_phase):
        self.src, self.capture, self.geom = src, capture, geom
        y0, y1, x0, x1 = CROP
        self.ys, self.xs = np.arange(y0, y1), np.arange(x0, x1)
        h, w = len(self.ys), len(self.xs)
        X0, SX, Y0, SY = geom["x0"], geom["sx"], geom["y0"], geom["sy"]
        luma = src @ LUMA
        self.cap = capture.pixels[y0:y1, x0:x1]
        self.cap_box = box3(self.cap)

        self.mask = np.ones((h, w), bool)
        for x, y, bw, bh in SPARKLES:
            self.mask[y - y0:y - y0 + bh, x - x0:x - x0 + bw] = False
        self.mask[:, :int(np.ceil(X0 + SIDE * SX)) - x0] = False
        self.mask[:, int(X0 + (src.shape[1] - SIDE) * SX) - x0:] = False

        # Cross-color: sharp luma steps with flat sides, by carrier phase group and direction.
        offsets = np.arange(-12, 13)
        self.steps = []
        for j in range(1, src.shape[0] - 1):
            for i in range(SIDE, src.shape[1] - SIDE):
                d = luma[j, i] - luma[j, i - 1]
                if abs(d) < 150 or abs(luma[j, i + 1] - luma[j, i]) > 30 or abs(luma[j, i - 2] - luma[j, i - 1]) > 30:
                    continue
                xe = int(round(X0 + i * SX))
                rows = [y for y in range(int(Y0 + j * SY), int(Y0 + (j + 1) * SY) + 1)
                        if 0.15 <= ((y + 0.5 - Y0) / SY - j) <= 0.85]
                if rows[0] < y0 or rows[-1] >= y1:
                    continue
                self.steps.append(((i + j) % 3, int(np.sign(d)), np.array(rows) - y0, xe + offsets - x0))
        self.steps_target = self.cross_color_profiles(self.cap)

        # Output pixels by source cell: flat colors (5x5 the same) and white (248, 248, 248) strokes.
        si = src.astype(int)
        key = si[..., 0] * 65536 + si[..., 1] * 256 + si[..., 2]
        yy, xx = np.mgrid[0:h, 0:w]
        Y, X = yy + y0, xx + x0
        u, v = (X + 0.5 - X0) / SX, (Y + 0.5 - Y0) / SY
        iu, jv = np.clip(u.astype(int), 0, src.shape[1] - 1), np.clip(v.astype(int), 0, src.shape[0] - 1)
        fu, fv = u - np.floor(u), v - np.floor(v)
        inside = (u >= 0) & (u < src.shape[1]) & self.mask
        flat = np.zeros(src.shape[:2], bool)
        for j in range(2, src.shape[0] - 2):
            for i in range(SIDE, src.shape[1] - SIDE):
                flat[j, i] = (key[j - 2:j + 3, i - 2:i + 3] == key[j, i]).all() and src[j, i].sum() >= 30
        self.flat_groups = []
        for k in np.unique(key[flat]):
            cells = flat & (key == k)
            if cells.sum() < 15:
                continue
            sel = inside & cells[jv, iu] & (fu > 0.1) & (fu < 0.9) & (fv > 0.1) & (fv < 0.9)
            for phase in range(3):
                self.flat_groups.append(np.nonzero(sel & (X % 3 == phase)))
        white = (si == 248).all(2)
        self.white_groups = []
        for lo, hi in ((0, 0.2), (0.2, 0.35), (0.35, 0.5)):  # line center, middle, edge
            for phase in range(3):
                sel = (inside & white[jv, iu] & (fu > 0.2) & (fu < 0.8) & (np.abs(fv - 0.5) >= lo)
                       & (np.abs(fv - 0.5) < hi) & (X % 3 == phase))
                self.white_groups.append(np.nonzero(sel))
        self.flat_target = self.fold(self.cap, self.flat_groups)
        self.white_target = self.fold(self.cap, self.white_groups)
        # Output x mod 3 of each channel's stripe.
        self.on_phase = [int(mask_phase + c) % 3 for c in range(3)]

        # White strokes on black: luma across their left, right, top, and bottom edges.
        self.white_edges = []
        for kind in ("left", "right", "top", "bottom"):
            rows, cols = [], []
            for j in range(2, src.shape[0] - 2):
                for i in range(10, src.shape[1] - 10):
                    if kind == "left":
                        ok = white[j, i] and white[j, i + 1] and luma[j, i - 1] < 30 and luma[j, i - 2] < 30
                    elif kind == "right":
                        ok = white[j, i] and white[j, i - 1] and luma[j, i + 1] < 30 and luma[j, i + 2] < 30
                    elif kind == "top":
                        ok = white[j, i] and white[j + 1, i] and luma[j - 1, i] < 30
                    else:
                        ok = white[j, i] and white[j - 1, i] and luma[j + 1, i] < 30
                    if not ok:
                        continue
                    if kind in ("left", "right"):
                        xe = X0 + (i if kind == "left" else i + 1) * SX
                        ry = [y for y in range(int(Y0 + j * SY), int(Y0 + (j + 1) * SY) + 1)
                              if abs((y + 0.5 - Y0) / SY - j - 0.5) < 0.3]
                        cx = np.round(xe + np.arange(-9, 10)).astype(int)
                        r = np.repeat(np.array(ry)[:, None], len(cx), 1) - y0
                        c = np.repeat(cx[None, :], len(ry), 0) - x0
                    else:
                        ye = Y0 + (j if kind == "top" else j + 1) * SY
                        cx = [x for x in range(int(X0 + i * SX), int(X0 + (i + 1) * SX) + 1)
                              if abs((x + 0.5 - X0) / SX - i - 0.5) < 0.3]
                        ry = np.round(ye + np.arange(-7, 8)).astype(int)
                        r = np.repeat(ry[None, :], len(cx), 0) - y0
                        c = np.repeat(np.array(cx)[:, None], len(ry), 1) - x0
                    if r.min() < 0 or r.max() >= h or c.min() < 0 or c.max() >= w:
                        continue
                    rows.append(r)
                    cols.append(c)
            self.white_edges.append((rows, cols))
        self.white_edges_target = self.white_edge_profiles(self.cap)
        self.text = (slice(TEXT[0] - y0, TEXT[1] - y0), slice(TEXT[2] - x0, TEXT[3] - x0))

    def fold(self, a, groups):
        return np.array([a[g].mean(0) for g in groups])

    def cross_color_profiles(self, a):
        yiq = a @ model.RGB2YIQ.T
        out = []
        for group in range(3):
            for sign in (1, -1):
                out.append(np.mean([yiq[r][:, c].mean(0)[:, 1:] for g, s, r, c in self.steps
                                    if g == group and s == sign], 0))
        return np.array(out)

    def white_edge_profiles(self, a):
        L = a @ LUMA
        return np.concatenate([np.mean([L[r, c].mean(0) for r, c in zip(rows, cols)], 0)
                               for rows, cols in self.white_edges])

    def render(self, p):
        """The model's render of the compared region, re-encoded as the capture was and as rendered, 0 to 255."""
        y0, y1, x0, x1 = CROP
        frame = np.zeros((int(self.geom["height"]), int(self.geom["width"]), 3))
        frame[y0:y1, x0:x1] = model.render(self.src, p, self.geom, xs=self.xs, ys=self.ys) * 255
        return self.capture.reencode(frame)[y0:y1, x0:x1], frame[y0:y1, x0:x1]

    def errors(self, reencoded, raw):
        """RMS differences from the capture, 0 to 255: box, the 3-pixel boxed picture; edge, the cross-color
        profiles; fold, flat colors' levels by stripe (before re-encoding); white, white strokes' levels by stripe
        and line position; text, the copyright line per pixel; wedge, the white stroke edge profiles."""
        return dict(
            box=np.sqrt(np.mean(((box3(reencoded) - self.cap_box) ** 2)[self.mask])),
            edge=np.sqrt(np.mean((self.cross_color_profiles(reencoded) - self.steps_target) ** 2)),
            fold=np.sqrt(np.mean((self.fold(raw, self.flat_groups) - self.flat_target) ** 2)),
            white=np.sqrt(np.mean((self.fold(reencoded, self.white_groups) - self.white_target) ** 2)),
            text=np.sqrt(np.mean((reencoded[self.text] - self.cap[self.text]) ** 2)),
            wedge=np.sqrt(np.mean((self.white_edge_profiles(reencoded) - self.white_edges_target) ** 2)),
        )

    def white_summary(self, a):
        f = self.fold(a, self.white_groups).reshape(3, 3, 3)  # line position, x mod 3, channel
        ratio = np.mean([np.delete(f[b, :, c], self.on_phase[c]).mean() / f[b, self.on_phase[c], c]
                         for b in range(3) for c in range(3)])
        luma = (f @ LUMA).mean(1)
        return "white luma at line center/middle/edge %s, other channels over stripe %.3f" % (luma.round(1), ratio)
