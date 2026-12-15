"""NumPy mirror of ../renderer.js, for fitting: the same steps and parameter names, in double precision and with
exact functions where the renderer reads tables, so the two agree within one level (check.mjs)."""

import numpy as np

RGB2YIQ = np.array([[0.299, 0.587, 0.114], [0.596, -0.274, -0.322], [0.211, -0.523, 0.312]])
YIQ2RGB = np.linalg.inv(RGB2YIQ)
N = 4  # cross-color samples per source pixel

# Parameters the per-line pass depends on; the rest only change the per-pixel pass.
LINE_KEYS = ("blur", "blurGrowth", "blurShape", "crossColor", "carrierPeriod", "carrierLineStep", "carrierPhase",
             "crossColorDetail", "crossColorSmooth")


def gauss_kernel(sigma, n=N):
    if sigma <= 1e-3:
        return np.array([1.0])
    r = int(np.ceil(4 * sigma * n))
    t = np.arange(-r, r + 1) / n / sigma
    k = np.exp(-0.5 * t * t)
    return k / k.sum()


def conv_rows(a, k):
    """Same-length convolution of each row, with edge replication."""
    r = len(k) // 2
    pad = np.pad(a, ((0, 0), (r, len(k) - 1 - r)), mode="edge")
    out = np.zeros_like(a)
    for t, w in enumerate(k):
        out += w * pad[:, t:t + a.shape[1]]
    return out


def spread(src, p, u):
    """Horizontal blur of every line at output columns u (source pixels): each value spreads as
    exp(-0.5 |d / sigma|^blurShape) with sigma = blur * (1 + blurGrowth * value), taps beyond 4 sigma + 1 dropped,
    normalized per channel over the picture's own taps. Returns (lines, columns, 3), 0 to 1."""
    H, W, _ = src.shape
    g = src / 255
    sig = np.maximum(p["blur"] * (1 + p["blurGrowth"] * g), 1e-3)
    R = int(np.ceil(4 * max(p["blur"], 1e-3) * (1 + max(p["blurGrowth"], 0)) + 1)) + 1
    base = np.floor(u - 0.5).astype(int)
    num = np.zeros((H, len(u), 3))
    den = np.zeros_like(num)
    for di in range(-R, R + 1):
        i = base + di
        ok = (i >= 0) & (i < W)
        ii = np.clip(i, 0, W - 1)
        d = np.abs(u - (ii + 0.5))[None, :, None]
        s = sig[:, ii, :]
        w = np.exp(-0.5 * (d / s) ** p["blurShape"]) * (d <= 4 * s + 1) * ok[None, :, None]
        num += w * g[:, ii, :]
        den += w
    return np.where(den > 0, num / np.maximum(den, 1e-300), 0)


def cross_color(src, p, u):
    """False color at luma edges: luma detail demodulated by the carrier and smoothed, as I and Q at output
    columns u. Returns (lines, columns, 2)."""
    H, W, _ = src.shape
    s = np.arange(W * N)
    luma = (src[:, np.minimum(s // N, W - 1), :] @ RGB2YIQ[0]) / 255
    detail = luma - conv_rows(luma, gauss_kernel(p["crossColorDetail"]))
    phi = 2 * np.pi * (((s + 0.5) / N) / p["carrierPeriod"] + p["carrierLineStep"] * np.arange(H)[:, None]
                       + p["carrierPhase"])
    k = gauss_kernel(p["crossColorSmooth"])
    i_mod = conv_rows(2 * detail * np.cos(phi), k)
    q_mod = conv_rows(2 * detail * np.sin(phi), k)
    pos = np.clip(u * N - 0.5, 0, W * N - 1)
    i0 = np.floor(pos).astype(int)
    i1 = np.minimum(i0 + 1, W * N - 1)
    f = pos - i0
    iq = np.stack([i_mod[:, i0] * (1 - f) + i_mod[:, i1] * f, q_mod[:, i0] * (1 - f) + q_mod[:, i1] * f], -1)
    return iq * p["crossColor"]


_cache = {}


def render(src, p, geom, xs=None, ys=None):
    """Renders src (lines, pixels, 3; 0 to 255) with parameters p at geometry geom (width, height, x0, y0, sx, sy),
    for output columns xs and rows ys (default: the whole frame). Returns output values 0 to 1."""
    H, W, _ = src.shape
    xs = np.arange(int(geom["width"])) if xs is None else np.asarray(xs)
    ys = np.arange(int(geom["height"])) if ys is None else np.asarray(ys)
    u = (xs + 0.5 - geom["x0"]) / geom["sx"]
    v = (ys + 0.5 - geom["y0"]) / geom["sy"]

    key = (id(src), int(xs[0]), len(xs), geom["x0"], geom["sx"]) + tuple(p[k] for k in LINE_KEYS)
    if _cache.get("key") != key:
        g = spread(src, p, u)
        if p["crossColor"] != 0:
            iq = cross_color(src, p, u)
            g = g + iq[..., :1] * YIQ2RGB[:, 1] + iq[..., 1:] * YIQ2RGB[:, 2]
        _cache.update(key=key, g=g)
    lin = np.clip(_cache["g"] / p["whiteLevel"], 0, 1) ** p["inputGamma"]

    # Beams of the four nearest lines, and the vertically smoothed picture for the highlight fill; lines outside
    # the picture are black.
    j0 = np.floor(v - 0.5).astype(int)
    acc = np.zeros((len(ys), len(xs), 3))
    fill = np.zeros_like(acc)
    fill_weight = np.zeros((len(ys), 1, 1))
    for dj in (-1, 0, 1, 2):
        j = j0 + dj
        ok = ((j >= 0) & (j < H))[:, None, None]
        jj = np.clip(j, 0, H - 1)
        h = lin[jj]
        d = np.abs(v - (jj + 0.5))[:, None, None]
        sigma = np.maximum(p["beamMin"] + (p["beamMax"] - p["beamMin"]) * h ** p["beamShape"], 1e-3)
        acc += np.where(ok, h * np.exp(-0.5 * (d / sigma) ** p["beamPower"]), 0)
        w = np.exp(-0.5 * ((v - (j + 0.5)) / max(p["fillSoftness"], 1e-3)) ** 2)[:, None, None]
        fill += np.where(ok, h * w, 0)
        fill_weight += w

    # Aperture grille, with spill of the light above the knee onto the other stripes.
    period = max(1, int(np.floor(p["maskPeriod"] + 0.5)))
    phase = np.mod(xs - np.floor(p["maskPhase"] + 0.5), period)
    stripe = np.minimum(2, np.floor(phase * 3 / period)).astype(int)
    on = (np.arange(3)[None, :] == stripe[:, None])[None]
    light = acc * p["gain"]
    crt = np.where(on, light, light * p["maskDim"] + p["spill"] * np.maximum(light - p["spillKnee"], 0))

    # Highlight fill: blend toward the unmasked picture as its light rises from fillStart to fillEnd.
    F = fill / fill_weight * p["fillGain"]
    t = np.clip((F - p["fillStart"]) / max(p["fillEnd"] - p["fillStart"], 1e-3), 0, 1)
    t = t * t * (3 - 2 * t)
    out = np.clip(crt + (F - crt) * t, 0, 1) ** (1 / p["outputGamma"])
    out[:, ~((u >= 0) & (u < W))] = 0
    out[(v < -2) | (v > H + 2)] = 0
    return out
