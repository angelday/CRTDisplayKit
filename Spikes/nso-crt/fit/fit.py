"""Fits renderer.js's parameters to the capture: Powell's method over the chosen parameters, minimizing a weighted
sum of the squared error terms in metrics.py. Starts from FITTED (or --start), writes the best parameters found so
far to --out as JSON, and prints the fitted values for FITTED."""

import argparse
import json
import time

import numpy as np
from scipy import optimize

import common
from metrics import NAMES, Metrics

DEFAULT_NAMES = ("inputGamma,gain,maskDim,fillStart,fillEnd,fillGain,fillSoftness,beamMin,beamMax,beamShape,"
                 "beamPower,blur,spill,spillKnee,whiteLevel,blurGrowth,blurShape")
DEFAULT_WEIGHTS = "box=1,edge=1,fold=1,white=2,text=0.5,wedge=1"


def valid(p):
    return (min(p["beamMin"], p["beamShape"], p["beamPower"], p["fillSoftness"], p["blur"]) > 0.05
            and p["beamMax"] >= p["beamMin"] and 0 <= p["maskDim"] <= 1 and p["fillEnd"] > p["fillStart"] + 0.05
            and p["spill"] >= 0 and 0.5 < p["whiteLevel"] <= 1 and p["blurGrowth"] >= 0 and p["blurShape"] >= 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--capture", required=True, help="the console's JPEG capture")
    parser.add_argument("--source", default=common.DEFAULT_SOURCE, help="the source picture (default: %(default)s)")
    parser.add_argument("--names", default=DEFAULT_NAMES, help="comma-separated parameters to fit")
    parser.add_argument("--weights", default=DEFAULT_WEIGHTS, help="weight of each error term (default: %(default)s)")
    parser.add_argument("--start", help="parameters JSON to start from instead of FITTED")
    parser.add_argument("--iters", type=int, default=6, help="Powell iterations (default: %(default)s)")
    parser.add_argument("--out", required=True, help="where to write the best parameters as JSON")
    args = parser.parse_args()

    names = args.names.split(",")
    weights = {k: float(v) for k, v in (item.split("=") for item in args.weights.split(","))}
    unknown = [k for k in weights if k not in NAMES]
    if unknown:
        raise SystemExit(f"unknown error terms {unknown}; choose from {NAMES}")
    start = common.fitted()
    if args.start:
        start.update(json.load(open(args.start)))
    unknown = [n for n in names if n not in start]
    if unknown:
        raise SystemExit(f"unknown parameters {unknown}")

    metrics = Metrics(common.load_source(args.source), common.Capture(args.capture), common.capture_geometry(),
                      start["maskPhase"])
    best = [np.inf]

    def evaluate(x):
        p = {**start, **dict(zip(names, map(float, x)))}
        if not valid(p):
            return None, p
        reencoded, raw = metrics.render(p)
        return (metrics.errors(reencoded, raw), metrics.white_summary(reencoded)), p

    def objective(x):
        result, p = evaluate(x)
        if result is None:
            return 1e9
        total = sum(w * result[0][k] ** 2 for k, w in weights.items())
        if total < best[0]:
            best[0] = total
            json.dump(p, open(args.out, "w"), indent=2)
        return total

    def report(label, x):
        result, _ = evaluate(x)
        errors, white = result
        print(label, " ".join("%s %.2f" % kv for kv in errors.items()), "|", white, flush=True)

    x0 = [start[n] for n in names]
    report("initial", x0)
    t = time.time()
    r = optimize.minimize(objective, x0, method="Powell", options={"maxiter": args.iters, "xtol": 1e-3, "ftol": 1e-6})
    report("final  ", r.x)
    print("(%.0f s)\nFor FITTED:" % (time.time() - t))
    fitted = json.load(open(args.out))
    for n in names:
        print("  %s: %.3f," % (n, fitted[n]))


if __name__ == "__main__":
    main()
