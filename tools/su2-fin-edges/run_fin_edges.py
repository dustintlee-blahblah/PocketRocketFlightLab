"""Rounded fin edges in SU2, with friction.   python run_fin_edges.py [all|report]

  all     a trial of solver settings (once, about a quarter of an hour), then the tests against measurements and the main runs; then the extra ones with whichever friction model passed
  report  rewrites results.csv, report.txt and send_to_claude.zip from what has finished

A finished run is skipped, so it can be stopped (Ctrl+C or closing the window) and started again. README.txt says what
is run, what is expected and what counts as passing, all written down before the first run.
"""

import concurrent.futures as cf
import csv
import glob
import json
import math
import os
import shutil
import subprocess
import sys
import threading
import time
import traceback
import zipfile

import numpy as np

from shapes import Case, add_up, make_mesh

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, "work")
RANKS = int(os.environ.get("RANKS", "2"))  # processes for each SU2 run
JOBS = int(os.environ.get("JOBS", "0")) or max(1, (os.cpu_count() or 4) // 2 // RANKS)  # runs at the same time
FAR = 500.0
VERSION = 2  # raised when the meshes or the method change: older results are then redone
GAMMA, RGAS = 1.4, 287.058
INCH = 0.0254
# Measured. A plate 80 mm thick in a 1.2 x 1 m tunnel, Reynolds number 27,000 to 108,000 on its thickness: where the air comes
# back to the side, in thicknesses. Square corners 4.66; corners rounded by 1/8 of the thickness 2.96; by 1/4, 49% less than
# square (Journal of Applied Fluid Mechanics, "blunt flat plate with a rounded leading edge ... plasma actuator").
BUBBLE = {"plate12": 2.96, "plate25": 0.51 * 4.66}
BUBBLE_OK = 0.35
# Holder and Chinneck, Aeronautical Quarterly 4 (1954): the nose of a round-fronted plate, Mach 1.42 to 1.79, 1.00 to 1.07.
NOSE_FAST = (0.95, 1.12)
# The same round edge in SU2 without friction (166 runs, December 22, 2026), and what the app uses now.
NO_FRICTION = {0.3: 0.0127, 0.45: 0.0121, 0.6: 0.0694, 0.7: 0.2270, 0.8: 0.3832, 0.9: 0.5219, 1.0: 0.6426, 1.1: 0.7476, 1.2: 0.8361, 1.5: 1.0066}
APP = {0.2: 0.11, 0.3: 0.11, 0.45: 0.1475, 0.6: 0.22, 0.7: 0.32, 0.8: 0.42, 0.9: 0.57, 1.0: 0.65, 1.1: 0.73, 1.2: 0.83, 1.5: 1.021, 1.7: 1.062}
# Solver settings tried first, on the round front; the one whose residual falls furthest is used for everything.
# gradient method, limiter, its coefficient, step after which the limiter is frozen, time step adapted or fixed
SETTINGS = {
    "gg": ("GREEN_GAUSS", "VENKATAKRISHNAN", 0.05, None, True),
    "gg_wang": ("GREEN_GAUSS", "VENKATAKRISHNAN_WANG", 0.05, None, True),
    "gg_frozen": ("GREEN_GAUSS", "VENKATAKRISHNAN", 0.05, 500, True),
    "gg_fixed": ("GREEN_GAUSS", "VENKATAKRISHNAN", 0.05, None, False),
    "gg_none": ("GREEN_GAUSS", "NONE", 0.05, None, True),
    "wls_wang": ("WEIGHTED_LEAST_SQUARES", "VENKATAKRISHNAN_WANG", 0.05, None, True),
}
TRIALS = [("sst", 0.6), ("sst", 1.2), ("lm", 0.6)]
QUIET = -4.5  # log10 of the density residual a setting must reach in 1,500 steps on all three
SETTLED = -4.0  # and what every later run must reach
SLOW, FAST = [0.6, 0.45, 0.3, 0.2], [0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.5, 1.7]

stop = threading.Event()
mesh_lock = threading.Lock()
say_lock = threading.Lock()


def say(*a):
    with say_lock:
        print(time.strftime("%H:%M:%S"), *a, flush=True)


def find_su2():
    if os.environ.get("SU2_EXE"):
        exe = json.loads(os.environ["SU2_EXE"]) if os.environ["SU2_EXE"].startswith("[") else [os.environ["SU2_EXE"]]
        return exe, None
    exe = next(
        (p for p in (r"C:\Program Files\SU2\bin\SU2_CFD.exe", r"C:\Program Files\SU2\SU2_CFD.exe") if os.path.exists(p)),
        shutil.which("SU2_CFD"),
    )
    if not exe:
        sys.exit("Could not find SU2_CFD.exe in C:\\Program Files\\SU2\\bin or C:\\Program Files\\SU2.")
    mpi = shutil.which("mpiexec")
    if not mpi and os.path.exists(r"C:\Program Files\Microsoft MPI\Bin\mpiexec.exe"):
        mpi = r"C:\Program Files\Microsoft MPI\Bin\mpiexec.exe"
    return [exe], mpi


def sea_level_re(M, t):
    """Reynolds number on the thickness t (m) in standard sea-level air."""
    T = 288.15
    mu = 1.716e-5 * (T / 273.15) ** 1.5 * (273.15 + 110.4) / (T + 110.4)
    return 101325 / (RGAS * T) * M * math.sqrt(GAMMA * RGAS * T) * t / mu


def config(ch, M, tag, start, iters, cfl, first=False):
    grad, lim, coeff, freeze, adapt = SETTINGS[ch.setting]
    if first or adapt:
        steps = f"CFL_NUMBER= {cfl[0]}\nCFL_ADAPT= YES\nCFL_ADAPT_PARAM= ( 0.5, 1.05, 0.5, {cfl[1]} )"
    else:
        steps = f"CFL_NUMBER= {min(cfl[1], 20.0)}\nCFL_ADAPT= NO"
    freeze = f"LIMITER_ITER= {freeze}\n" if freeze and not first else ""
    aft = "MARKER_EULER= ( aft )\n" if ch.case.rc is None else ""
    trans = "KIND_TRANS_MODEL= LM\nFREESTREAM_INTERMITTENCY= 1.0\n" if ch.model == "lm" else ""
    return f"""% {ch.name}, Mach {M}. With friction, flat 2-D, upper half. Lengths in fin thicknesses; t is called 1 m and the Reynolds number is set.
SOLVER= RANS
KIND_TURB_MODEL= SST
SST_OPTIONS= V2003m
{trans}MATH_PROBLEM= DIRECT
MACH_NUMBER= {M}
AOA= 0.0
SIDESLIP_ANGLE= 0.0
INIT_OPTION= REYNOLDS
FREESTREAM_TEMPERATURE= 288.15
REYNOLDS_NUMBER= {ch.re(M):.6e}
REYNOLDS_LENGTH= 1.0
VISCOSITY_MODEL= SUTHERLAND
FREESTREAM_TURBULENCEINTENSITY= 0.002
FREESTREAM_TURB2LAMVISCRATIO= 10.0
REF_DIMENSIONALIZATION= FREESTREAM_VEL_EQ_MACH
REF_ORIGIN_MOMENT_X= 0.0
REF_ORIGIN_MOMENT_Y= 0.0
REF_ORIGIN_MOMENT_Z= 0.0
REF_LENGTH= 1.0
REF_AREA= 0.5
MESH_FILENAME= mesh.su2
MESH_FORMAT= SU2
MARKER_HEATFLUX= ( body, 0.0 )
{aft}MARKER_SYM= ( sym )
MARKER_FAR= ( far )
MARKER_PLOTTING= ( body )
MARKER_MONITORING= ( body )
NUM_METHOD_GRAD= {grad}
CONV_NUM_METHOD_FLOW= ROE
ENTROPY_FIX_COEFF= 0.001
MUSCL_FLOW= {'NO' if first else 'YES'}
SLOPE_LIMITER_FLOW= {lim}
VENKAT_LIMITER_COEFF= {coeff}
{freeze}CONV_NUM_METHOD_TURB= SCALAR_UPWIND
MUSCL_TURB= NO
TIME_DISCRE_FLOW= EULER_IMPLICIT
TIME_DISCRE_TURB= EULER_IMPLICIT
CFL_REDUCTION_TURB= 1.0
{steps}
LINEAR_SOLVER= FGMRES
LINEAR_SOLVER_PREC= ILU
LINEAR_SOLVER_ERROR= 1E-3
LINEAR_SOLVER_ITER= 10
RESTART_SOL= {'YES' if start else 'NO'}
SOLUTION_FILENAME= {start[:-4] if start else 'none'}
RESTART_FILENAME= {tag}
CONV_FILENAME= history_{tag}
SURFACE_FILENAME= surface_{tag}
ITER= {iters}
CONV_FIELD= ( REL_RMS_DENSITY, DRAG )
CONV_RESIDUAL_MINVAL= -5.0
CONV_STARTITER= {iters if first else 1000}
CONV_CAUCHY_ELEMS= 500
CONV_CAUCHY_EPS= 1E-6
WRT_RESTART_COMPACT= NO
OUTPUT_WRT_FREQ= 1000000
OUTPUT_FILES= ( {'RESTART' if first else 'RESTART, SURFACE_CSV'} )
SCREEN_WRT_FREQ_INNER= 50
SCREEN_OUTPUT= ( INNER_ITER, RMS_DENSITY, RMS_TKE, DRAG, AVG_CFL )
HISTORY_OUTPUT= ( ITER, RMS_RES, AERO_COEFF )
"""


def read_history(fn):
    """log10 residual and Cd of each step."""
    with open(fn, newline="") as f:
        t = list(csv.reader(f))
    h = [x.strip().strip('"') for x in t[0]]
    a, b = h.index("rms[Rho]"), h.index("CD")
    v = np.array([(float(r[a]), float(r[b])) for r in t[1:] if len(r) == len(h)])
    return v if len(v) and np.isfinite(v).all() else np.zeros((0, 2))


def read_surface(fn):
    with open(fn, newline="") as f:
        t = list(csv.reader(f))
    h = [x.strip().strip('"') for x in t[0]]
    c = [h.index(k) for k in ("x", "y", "Pressure_Coefficient", "Skin_Friction_Coefficient_x", "Y_Plus")]
    return np.array([[float(r[i]) for i in c] for r in t[1:] if len(r) >= len(h)]).T


class Chain:
    """One mesh, one friction model, and its Mach numbers. ways: lists of Mach numbers; each list goes on from the first run."""

    setting = "gg"  # replaced by the winner of the trial

    def __init__(self, group, name, case, model, re, ways, fine=1.0):
        self.group, self.case, self.model, self.re, self.ways, self.fine = group, case, model, re, ways, fine
        self.base = name
        self.name = f"{name}_{model}" + ("" if fine == 1 else "_fine")
        self.dir = os.path.join(WORK, self.name)
        self.exe = self.mpi = None

    def path(self, fn):
        return os.path.join(self.dir, fn)

    def tag(self, M):
        return "M%dp%02d" % (int(M + 1e-9), round((M % 1) * 100))

    def su2(self, tag, text):
        """One SU2 run. True when it ended normally."""
        for old in (f"history_{tag}.csv", f"surface_{tag}.csv"):
            if os.path.exists(self.path(old)):
                os.remove(self.path(old))
        with open(self.path(tag + ".cfg"), "w") as f:
            f.write(text)
        cmd = [*self.exe, tag + ".cfg"]
        if self.mpi and RANKS > 1:
            cmd = [self.mpi, "-n", str(RANKS), *cmd]
        flags = getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
        with open(self.path(f"log_{tag}.txt"), "w") as log:
            p = subprocess.Popen(cmd, cwd=self.dir, stdout=log, stderr=subprocess.STDOUT, creationflags=flags)
            while p.poll() is None:
                if stop.is_set():
                    if os.name == "nt":  # the whole tree: mpiexec leaves its SU2 processes running otherwise
                        subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
                    else:
                        p.kill()
                    p.wait()
                    return False
                time.sleep(0.2)
        return p.returncode == 0 and os.path.exists(self.path(f"history_{tag}.csv"))

    def saved(self, M):
        fn = self.path(f"done_{self.tag(M)}.json")
        if os.path.exists(fn):
            with open(fn) as f:
                r = json.load(f)
            if r.get("version") == VERSION and not r.get("failed"):
                return r
        return None

    def save(self, M, r):
        r = {"chain": self.name, "base": self.base, "group": self.group, "model": self.model, "fine": self.fine, "mach": M,
             "re": round(self.re(M)), "version": VERSION, **r}  # fmt: skip
        fn = self.path(f"done_{self.tag(M)}.json")
        with open(fn + ".tmp", "w") as f:
            json.dump(r, f)
        os.replace(fn + ".tmp", fn)
        return r

    def solve(self, M, near):
        """One Mach number, from its neighbour's solution when there is one, else from uniform flow."""
        key = self.tag(M)
        old = self.saved(M)
        if old and os.path.exists(self.path(key + ".dat")):
            return old
        t0, best = time.time(), None
        plans = ([("warm", near + ".dat", (5.0, 25.0))] if near else []) + [
            ("standing start", None, (1.0, 25.0)),
            ("standing start, gently", None, (0.5, 5.0)),
        ]
        for how, src, cfl in plans:
            if src is None:
                pre = key + "_first"
                if not self.su2(pre, config(self, M, pre, None, 1500, cfl, first=True)):
                    if stop.is_set():
                        return None
                    continue
                src = pre + ".dat"
            cd, res, fronts, rec = [], [], [], None
            for _ in range(5):  # carried on from where it stopped until it has settled
                if not self.su2(key, config(self, M, key, src, 3000, cfl)):
                    if stop.is_set():
                        return None
                    rec = None
                    break
                h = read_history(self.path(f"history_{key}.csv"))
                if not len(h):
                    rec = None
                    break
                res += h[:, 0].tolist()
                cd += h[:, 1].tolist()
                x, y, cp, cfx, yp = read_surface(self.path(f"surface_{key}.csv"))
                front, back, leaves, returns, low = add_up(self.case, self.fine, FAR, x, y, cp, cfx)
                fronts.append(front if back is None else front + back)
                w = cd[-1000:]
                moved = max(w) - min(w)
                step = abs(fronts[-1] - fronts[-2]) if len(fronts) > 1 else 0.0
                level = float(np.mean(res[-200:]))
                ok = len(cd) >= 1000 and moved <= 0.003 and step <= 0.003 and level <= SETTLED
                rec = {"front": front, "back": back, "leaves": leaves, "returns": returns, "lowest_cp": low, "cd_all": cd[-1],
                       "yplus": float(yp.max()), "moved": moved, "residual": round(level, 2), "iterations": len(cd),
                       "how": how, "converged": bool(ok), "seconds": round(time.time() - t0)}  # fmt: skip
                if ok:
                    break
                src = key + ".dat"
            if rec and (best is None or (rec["converged"], -rec["moved"]) > (best["converged"], -best["moved"])):
                best = rec
                for a, b in ((f"{key}.dat", "keep.dat"), (f"surface_{key}.csv", "keep.csv")):
                    shutil.copyfile(self.path(a), self.path(b))
            if best and (best["converged"] or best["moved"] <= 0.02):
                break  # settled, or wavering about a level: the report marks it
        for f in glob.glob(self.path(key + "_first.dat")):
            os.remove(f)
        if best is None:
            say(f"  {self.name} Mach {M:g}: FAILED every way of starting it")
            return self.save(M, {"failed": True, "converged": False})
        for a, b in ((f"{key}.dat", "keep.dat"), (f"surface_{key}.csv", "keep.csv")):
            os.replace(self.path(b), self.path(a))
        r = self.save(M, best)
        say(f"  {self.name} Mach {M:g}: front {r['front']:.4f}" + ("" if r["back"] is None else f", back {r['back']:.4f}")
            + (f", air off the side from {r['leaves']:.2f} to {r['returns']:.2f} t" if r["returns"] else "")
            + f", {r['iterations']} steps, {r['seconds']} s" + ("" if r["converged"] else "  ** NOT SETTLED **"))  # fmt: skip
        return r

    def mesh(self):
        fn = self.path("mesh.json")
        with mesh_lock:
            old = None
            if os.path.exists(fn):
                with open(fn) as f:
                    old = json.load(f).get("version")
            if old != VERSION:
                shutil.rmtree(self.dir, ignore_errors=True)
                os.makedirs(self.dir, exist_ok=True)
                top = max(self.re(M) for w in self.ways for M in w)
                fact, _ = make_mesh(self.case, 12 / top, self.fine, FAR, self.path("mesh.su2"))
                with open(fn, "w") as f:
                    json.dump({"version": VERSION, **fact}, f)

    def run(self):
        try:
            self.mesh()
            begin = None
            for k, way in enumerate(self.ways):
                near = begin
                for M in way:
                    if stop.is_set():
                        return
                    r = self.solve(M, near)
                    if r and not r.get("failed"):
                        near = self.tag(M)
                        begin = begin or near
        except Exception as e:  # one section's trouble does not stop the others
            say(f"  {self.name}: ** STOPPED ** {type(e).__name__}: {e}")
            with say_lock, open(os.path.join(WORK, "errors.txt"), "a") as f:
                f.write(f"{self.name}\n{traceback.format_exc()}\n")


def trial(exe, mpi):
    """Tries the solver settings on the round front. Returns the best one's name, or None when none settles."""
    fn = os.path.join(WORK, "settings.json")
    if os.path.exists(fn):
        with open(fn) as f:
            old = json.load(f)
        if old.get("version") == VERSION and old.get("best"):
            return old["best"]
    say("Trying solver settings on the round front first (about a quarter of an hour).")
    chains = {}
    for m, M in TRIALS:
        c = chains[m, M] = Chain("settings", f"settings{M:g}".replace(".", "p"), ROUND, m, fin(1 / 8), [[1.7]])
        c.exe, c.mpi = exe, mpi
    score = {}

    def start(k):
        c, M = chains[k], k[1]
        c.mesh()
        return os.path.exists(c.path("first.dat")) or c.su2("first", config(c, M, "first", None, 1500, (1.0, 25.0), first=True))

    def one(k, s):
        if stop.is_set():
            return
        c, M = chains[k], k[1]
        d = Chain("settings", c.base, c.case, c.model, c.re, c.ways)
        d.exe, d.mpi, d.setting = exe, mpi, s
        level = front = None
        try:
            if d.su2(s, config(d, M, s, "first.dat", 1500, (1.0, 25.0))):
                h = read_history(d.path(f"history_{s}.csv"))
                if len(h) >= 200:
                    level = float(h[-100:, 0].mean())
                    x, y, cp, cfx, _ = read_surface(d.path(f"surface_{s}.csv"))
                    front = add_up(d.case, 1.0, FAR, x, y, cp, cfx)[0]
        except Exception as e:
            say(f"  {s}: {type(e).__name__}: {e}")
        if not stop.is_set():
            score[s, k] = (level, front)
            say(f"  {s:10} {k[0]:4} Mach {M:g}: " + (f"residual {level:.2f}, front {front:.4f}" if front is not None else "did not run"))

    pool = cf.ThreadPoolExecutor(JOBS)
    try:
        for part in ([(start, (k,)) for k in chains], [(one, (k, s)) for s in SETTINGS for k in chains]):
            left = [pool.submit(f, *a) for f, a in part]
            while not all(f.done() for f in left):
                time.sleep(0.3)
            for f in left:
                f.result()
    except KeyboardInterrupt:
        say("Stopping. Run it again to start the trial over.")
        stop.set()
        pool.shutdown(wait=True, cancel_futures=True)
        sys.exit(1)
    pool.shutdown()
    worst = {}
    for s in SETTINGS:
        v = [score.get((s, k), (None, None)) for k in chains]
        if all(a is not None and b is not None for a, b in v):
            worst[s] = max(a for a, _ in v)
    best = min(worst, key=worst.get) if worst else None
    good = best is not None and worst[best] <= QUIET
    with open(fn, "w") as f:
        json.dump({"version": VERSION, "best": best if good else None, "nearest": best,
                   "tried": [[s, *k, *score[s, k]] for s, k in score]}, f, indent=1)  # fmt: skip
    say(f"Best: {best}, residual {worst[best]:.2f} or lower." if best else "None of them ran.")
    return best if good else None


def fin(t_inch):
    return lambda M: sea_level_re(M, t_inch * INCH)


ROUND, BACKS = Case(0.5, 44), [("back20", 20), ("back44", 44)]


def first_chains():
    """The tests, the round edge on a 1/8 in fin with both friction models, and the backs from Mach 1.05 up."""
    out = [Chain("round", "round8", ROUND, m, fin(1 / 8), [SLOW, FAST]) for m in ("lm", "sst")]
    for m in ("lm", "sst"):
        out += [Chain("plate", n, Case(r, 44), m, lambda M: 54000.0, [[0.2]]) for n, r in (("plate25", 0.25), ("plate12", 0.125))]
    for n, L in BACKS:
        for s, rc in (("round", 0.5), ("square", 0.02)):
            out.append(Chain("back", f"{n}_{s}", Case(0.5, L, rc), "sst", fin(1 / 8), [[1.2, 1.5, 2.0], [1.1, 1.05]]))
    return out


def more_chains(models):
    """With the friction models that passed: thinner and thicker fins, an edge only partly rounded, and finer meshes."""
    out = []
    for m in models:
        out += [Chain("round", n, ROUND, m, fin(t), [[0.6, 0.45, 0.3], [0.8, 1.0, 1.2]]) for n, t in (("round16", 1 / 16), ("round4", 1 / 4))]
        out.append(Chain("partly", "partly8", Case(0.25, 44), m, fin(1 / 8), [[0.6, 0.45, 0.3], [0.8, 1.0, 1.2]]))
        out.append(Chain("proof", "round8", ROUND, m, fin(1 / 8), [[0.6, 0.3], [0.9, 1.1]], fine=1.4))
        out.append(Chain("proof", "plate25", Case(0.25, 44), m, lambda M: 54000.0, [[0.2]], fine=1.4))
    return out


def back_proof():
    return [Chain("proof", f"back44_{s}", Case(0.5, 44, rc), "sst", fin(1 / 8), [[1.2]], fine=1.4) for s, rc in (("round", 0.5), ("square", 0.02))]


def run_all(chains):
    exe, mpi = find_su2()
    for c in chains:
        c.exe, c.mpi = exe, mpi
    pool = cf.ThreadPoolExecutor(JOBS)
    left = [pool.submit(c.run) for c in chains]
    try:
        while left:
            left = [f for f in left if not f.done()]
            time.sleep(0.3)
    except KeyboardInterrupt:
        say("Stopping. Run it again to carry on from here.")
        stop.set()
        pool.shutdown(wait=True, cancel_futures=True)
        report()
        sys.exit(1)
    pool.shutdown()


def records():
    out = []
    for fn in glob.glob(os.path.join(WORK, "*", "done_*.json")):
        with open(fn) as f:
            r = json.load(f)
        if r.get("version") == VERSION:
            out.append(r)
    return sorted(out, key=lambda r: (r["group"], r["chain"], r["mach"]))


def find(rs, chain, M):
    return next((r for r in rs if r["chain"] == chain and abs(r["mach"] - M) < 1e-6 and not r.get("failed")), None)


NAMES = {"lm": "laminar until it breaks down (SST with Langtry-Menter transition)", "sst": "turbulent from the front (SST)"}


def verdict(rs, out):
    """Each friction model against the measurements. Returns the ones that passed below Mach 1, and above it."""
    slow, fast = [], []
    out.append("AGAINST MEASUREMENTS")
    for m in ("lm", "sst"):
        out.append(f"{NAMES[m]}:")
        good = True
        for n, want in BUBBLE.items():
            r = find(rs, f"{n}_{m}", 0.2)
            ok = bool(r) and r["converged"] and abs(r["returns"] / want - 1) <= BUBBLE_OK
            good &= ok
            out.append(f"  corners rounded by {'1/4' if n == 'plate25' else '1/8'} of the thickness, air back on the side at: measured {want:.2f} t, SU2 "
                       + (f"{r['returns']:.2f} t{'' if r['converged'] else ' (not settled)'}" if r else "no result") + ("" if ok else "   MISSED"))  # fmt: skip
        out.append(f"  below Mach 1 (within {BUBBLE_OK:.0%} on both): " + ("PASSED" if good else "NOT PASSED"))
        slow += [m] if good else []
        v = [find(rs, f"round8_{m}", M) for M in (1.5, 1.7)]
        good = all(r and r["converged"] and NOSE_FAST[0] <= r["front"] <= NOSE_FAST[1] for r in v)
        out.append("  half-round front, Mach 1.5 and 1.7: measured 1.00 to 1.07, SU2 " + " and ".join(f"{r['front']:.3f}" if r else "no result" for r in v)
                   + f" (allowed {NOSE_FAST[0]} to {NOSE_FAST[1]}): " + ("PASSED" if good else "NOT PASSED"))  # fmt: skip
        fast += [m] if good else []
    return slow, fast


def report():
    os.makedirs(WORK, exist_ok=True)
    rs, out = records(), []
    fn = os.path.join(WORK, "settings.json")
    if os.path.exists(fn):
        with open(fn) as f:
            s = json.load(f)
        out.append(f"SOLVER SETTINGS TRIED ({'using ' + s['best'] if s['best'] else 'none good enough'}): log residual, front's drag")
        for n in SETTINGS:
            v = [x for x in s["tried"] if x[0] == n]
            out.append(f"  {n:10}" + "".join(f"  {m} {M:g}: " + (f"{a:.2f}, {b:.3f}" if b is not None else "did not run") for _, m, M, a, b in v))
    slow, fast = verdict(rs, out)
    out += ["", f"{len(rs)} runs finished, {sum(bool(r['converged']) for r in rs)} settled."]
    out += [f"  {'failed' if r.get('failed') else 'not settled'}: {r['chain']} Mach {r['mach']:g}" + ("" if r.get("failed") else f" (drag moved {r['moved']:.4f} over the last 1000 steps, residual {r['residual']})")
            for r in rs if not r["converged"]]  # fmt: skip

    def table(title, rows, key, machs):
        out.extend(["", title, "%-30s" % "" + "".join("%8g" % M for M in machs)])
        for label, chain in rows:
            v = [chain.get(M) if isinstance(chain, dict) else find(rs, chain, M) for M in machs]
            if any(x is not None for x in v):
                out.append("%-30s" % label + "".join("%8s" % ("-" if x is None else f"{x:.3f}" if isinstance(x, float) else f"{x[key]:.3f}" + ("" if x["converged"] else "*")) for x in v))

    ms = sorted(SLOW + FAST)
    table("ROUND FRONT: pressure drag on the edge's frontal area, at the Mach number square to the edge (* not settled)",
          [("app now", APP), ("SU2 without friction", NO_FRICTION)]
          + [(f"{t} in, {k}", f"{n}_{m}") for m, k in (("lm", "laminar first"), ("sst", "turbulent")) for t, n in (("1/16", "round16"), ("1/8", "round8"), ("1/4", "round4"))]
          + [(f"1/8 in, corners r = t/4, {k}", f"partly8_{m}") for m, k in (("lm", "lam."), ("sst", "turb."))], "front", ms)  # fmt: skip
    table("WHERE THE AIR COMES BACK TO THE SIDE, thicknesses behind the front (0: it never left)",
          [(f"{t} in, {k}", f"{n}_{m}") for m, k in (("lm", "laminar first"), ("sst", "turbulent")) for t, n in (("1/16", "round16"), ("1/8", "round8"), ("1/4", "round4"))], "returns", ms)  # fmt: skip
    ms = [1.05, 1.1, 1.2, 1.5, 2.0]
    table("BACKS: pressure drag on the edge's frontal area (turbulent)", [(f"side {L} t, {s}", f"back{L}_{s}_sst") for L in (20, 44) for s in ("square", "round")], "back", ms)
    out.append("round over square (the app uses 0.70 at every speed):")
    for L in (20, 44):
        v = [(find(rs, f"back{L}_round_sst", M), find(rs, f"back{L}_square_sst", M)) for M in ms]
        out.append("%-30s" % f"  side {L} t" + "".join("%8s" % (f"{a['back'] / b['back']:.2f}" if a and b else "-") for a, b in v))
    out += ["", "DOES THE MESH MATTER? (as run, finer mesh)"]
    for r in rs:
        if r["fine"] != 1 and not r.get("failed"):
            q = find(rs, r["chain"].replace("_fine", ""), r["mach"])
            if q:
                k = "returns" if r["base"].startswith("plate") else "back" if r["back"] is not None else "front"
                out.append(f"  {q['chain']:20} Mach {r['mach']:<5g}{k:8}{q[k]:8.3f}{r[k]:8.3f}")
    t = sum(r.get("seconds", 0) for r in rs)
    y = max((r.get("yplus", 0) for r in rs), default=0)
    out += ["", f"Largest first-cell y+ {y:.2f} (should be under about 1).", f"SU2 time, all runs added up: {t / 3600:.1f} hours ({JOBS} at a time here)."]
    with open(os.path.join(HERE, "report.txt"), "w") as f:
        f.write("\n".join(out) + "\n")
    keys = ["chain", "group", "base", "model", "fine", "mach", "re", "front", "back", "leaves", "returns", "lowest_cp", "cd_all", "yplus",
            "moved", "residual", "iterations", "how", "converged", "failed", "seconds"]  # fmt: skip
    with open(os.path.join(HERE, "results.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, keys, restval="", extrasaction="ignore")
        w.writeheader()
        w.writerows(rs)
    with zipfile.ZipFile(os.path.join(HERE, "send_to_claude.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for fn in ("report.txt", "results.csv", "shapes.py", "run_fin_edges.py"):
            z.write(os.path.join(HERE, fn), fn)
        for fn in ("settings.json", "errors.txt"):
            if os.path.exists(os.path.join(WORK, fn)):
                z.write(os.path.join(WORK, fn), fn)
        for fn in glob.glob(os.path.join(WORK, "*", "*")):
            b = os.path.basename(fn)
            if b.startswith(("history_", "done_", "surface_")) or b.endswith((".cfg", "mesh.json")):
                z.write(fn, os.path.relpath(fn, HERE))
            elif b.startswith("log_"):  # the solver's own words: the start and the end
                with open(fn, errors="replace") as f:
                    s = f.read()
                z.writestr(os.path.relpath(fn, HERE), s if len(s) < 60000 else s[:30000] + "\n...\n" + s[-30000:])
    return slow, out


def main():
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    if what == "report":
        print("\n".join(report()[1]))
        return
    os.makedirs(WORK, exist_ok=True)
    count = lambda cs: sum(len(w) for c in cs for w in c.ways)
    best = trial(*find_su2())
    if best is None:
        report()
        print("\nNo setting settled well enough, so the long run was not started. Nothing is wrong with the computer:")
        print("tell Claude, who will read the trial's files.")
        return
    Chain.setting = best
    a = first_chains()
    say(f"{JOBS} runs at a time, {RANKS} processes each. It can be stopped and started again at any time.")
    say(f"First part: {count(a)} runs.")
    run_all(a)
    slow, out = report()
    print("\n" + "\n".join(out[: out.index("")]) + "\n", flush=True)
    b = more_chains(slow) + back_proof()
    say(f"Second part: {count(b)} runs" + ("." if slow else ". Neither friction model passed below Mach 1, so only the backs are checked."))
    run_all(b)
    print("\n" + "\n".join(report()[1]) + "\n")
    say("All done. Send send_to_claude.zip to Claude, or just say it is done.")


if __name__ == "__main__":
    main()
