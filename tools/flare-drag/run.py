"""Runs flare.c over angles, radius ratios and Mach numbers, and fits the share of a flat ramp's extra pressure that a flare
keeps (flareExcess in src/js/physics/aerodynamics.js). Needs gcc, numpy and scipy:

    python3 run.py          fit the stored results.txt and print the check against NASA TM X-653
    python3 run.py --solve  solve again first (about 4 minutes on two cores)
"""
import json, math, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.optimize import least_squares

HERE = os.path.dirname(os.path.abspath(__file__))
EXE = os.path.join(HERE, "flare.exe")
TXT = os.path.join(HERE, "results.txt")


def solve(ratio, deg, M, cells=150, stretch=5, tube=20, limit=25):
    """Pressure drag of a flare on its added area; None where the marching stops (no attached shock) or takes too long."""
    try:
        o = subprocess.run([EXE, str(ratio / 2), str(deg), str(M), str(cells), str(stretch), "0", "0", "1", "1e-2", str(tube)],
                           capture_output=True, text=True, timeout=limit).stdout.split()
    except subprocess.TimeoutExpired:
        return None
    return float(o[1]) if o and o[0] == "CD" else None


def ramp(M, deg):
    t = math.radians(deg)
    for b in np.arange(math.asin(1 / M), math.pi / 2, 2e-5):
        s = (M * math.sin(b)) ** 2 - 1
        if math.atan(2 / math.tan(b) * s / (M * M * (1.4 + math.cos(2 * b)) + 2)) >= t:
            return 4 / (2.4 * M * M) * s
    return None


cone = lambda M, d: (0.083 + 0.096 / M**2) * (d / 10) ** 1.69  # Bonney, as the app has it

if "--solve" in sys.argv:
    subprocess.run(["gcc", "-O3", "-ffast-math", "-o", EXE, os.path.join(HERE, "flare.c"), "-lm"], check=True)
    J = [(k, d, M) for k in (0.15, 0.3, 0.5, 0.7, 0.85, 0.95) for d in (2.5, 5, 10, 15, 20, 25) for M in (1.5, 1.75, 2, 2.5, 3, 4, 6)]
    with ThreadPoolExecutor(2) as p, open(TXT, "w") as f:
        for j, v in zip(J, p.map(lambda j: solve(*j), J)):
            f.write(json.dumps([*j, v]) + "\n")

P = []
for line in open(TXT):
    k, d, M, v = json.loads(line)
    # thin flares above Mach 4 are not resolved by 150 cells
    if v is None or not 0 < v < 3 or (M >= 6 and k > 0.8) or (M >= 4 and k > 0.9):
        continue
    w = ramp(M, d)
    if w is not None:
        P.append((k, d, M, v, w))
k, d, M, v, w = np.array(P).T
x = (1 / k - 1) / (np.sqrt(M**2 - 1) * np.tan(np.radians(d)))
c = cone(M, d)
err = lambda p, m: ((c + np.maximum(w - c, 0) / (1 + p[0] * x ** p[1] / k ** p[2]) - v) / v)[m]
part = np.random.default_rng(1).random(len(k)) < 0.6
a = least_squares(err, [0.5, 0.5, 1.5], args=(part,)).x
print(f"{len(k)} solutions; fitted to 60%: mean error {abs(err(a, part)).mean():.3f}, on the rest {abs(err(a, ~part)).mean():.3f}")
allp = np.ones(len(k), bool)
print("fitted to all:", least_squares(err, [0.5, 0.5, 1.5], args=(allp,)).x.round(3))
print(f"the app's 0.44, 0.46, 2: {abs(err([0.44, 0.46, 2], allp)).mean():.3f}; a lone cone: {abs((c - v) / v).mean():.3f}")
