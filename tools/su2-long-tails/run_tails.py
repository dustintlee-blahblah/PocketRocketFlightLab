"""Runs whole bodies with long tails in SU2 on this computer, without friction.   python run_tails.py [all|report]

  all     the bodies, then two of them again on finer meshes and one with the far field further off
  report  rewrites results.csv, report.txt and send_to_claude.zip from what has finished

Warm starts: each shape starts once from still-uniform flow, first order, at Mach 2. Every other Mach number starts
from the finished solution of its neighbour (2 to 2.4; 2 to 1.8 to 1.6 ... to 0.8). A finished run is skipped, so
it can be stopped (Ctrl+C or closing the window) and started again.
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
import zipfile

import numpy as np

from shapes import BODIES, Case, make_mesh

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, "work")
RANKS = int(os.environ.get("RANKS", "2"))  # processes for each SU2 run
JOBS = int(os.environ.get("JOBS", "0")) or max(1, (os.cpu_count() or 4) // 2 // RANKS)  # runs at the same time
START = 2.0
UP, DOWN = [2.4], [1.8, 1.6, 1.4, 1.2, 1.1, 1.05, 1.0, 0.95, 0.9, 0.8]
H, FAR = 0.01, 40.0  # wall cell and far field, in body diameters
MESH_VERSION = 1  # raised when the meshes change: older meshes and their results are then redone
NEED_DROP, WANT_DROP = 3.0, 3.5  # orders the density residual must fall / is run to
NEED_DRIFT = 2e-4  # most the drag may move over the last 300 steps (Cd on the body's cross-section)
AREA = math.pi / 4
stop = threading.Event()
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


def config(case, M, tag, first, start, iters, cfl, target):
    """target: None for a relative drop of WANT_DROP, or the absolute level a continued run has to reach."""
    sym = "MARKER_SYM= ( axis )\n" if case.nose else ""
    conv = (
        "CONV_FIELD= ( REL_RMS_DENSITY, DRAG )\nCONV_RESIDUAL_MINVAL= %.3f" % -WANT_DROP
        if target is None
        else "CONV_FIELD= ( RMS_DENSITY, DRAG )\nCONV_RESIDUAL_MINVAL= %.3f" % target
    )
    return f"""% {case.name}, Mach {M}{', first order' if first else ''}. No friction, axisymmetric. Lengths in body diameters.
% SU2 8.6.0's Euler solver crashes on axisymmetric flow (SU2 issue 3002: the source term reads velocity gradients that
% only the viscous solver sets). So: the viscous solver, slip walls, and a viscosity too small to matter (Re over 1e14).
SOLVER= NAVIER_STOKES
KIND_TURB_MODEL= NONE
INIT_OPTION= TD_CONDITIONS
VISCOSITY_MODEL= CONSTANT_VISCOSITY
MU_CONSTANT= 1.0E-12
REYNOLDS_NUMBER= 1.0E14
REYNOLDS_LENGTH= 1.0
MATH_PROBLEM= DIRECT
AXISYMMETRIC= YES
MACH_NUMBER= {M}
AOA= 0.0
SIDESLIP_ANGLE= 0.0
FREESTREAM_PRESSURE= 101325.0
FREESTREAM_TEMPERATURE= 288.15
REF_DIMENSIONALIZATION= FREESTREAM_VEL_EQ_MACH
REF_ORIGIN_MOMENT_X= 0.0
REF_ORIGIN_MOMENT_Y= 0.0
REF_ORIGIN_MOMENT_Z= 0.0
REF_LENGTH= 1.0
REF_AREA= {AREA:.10f}
MESH_FILENAME= mesh.su2
MESH_FORMAT= SU2
MARKER_EULER= ( wall )
{sym}MARKER_FAR= ( far )
MARKER_PLOTTING= ( wall )
MARKER_MONITORING= ( wall )
NUM_METHOD_GRAD= GREEN_GAUSS
CONV_NUM_METHOD_FLOW= ROE
ENTROPY_FIX_COEFF= 0.05
MUSCL_FLOW= {'NO' if first else 'YES'}
SLOPE_LIMITER_FLOW= VENKATAKRISHNAN
VENKAT_LIMITER_COEFF= 0.05
TIME_DISCRE_FLOW= EULER_IMPLICIT
CFL_NUMBER= {cfl[0]}
CFL_ADAPT= YES
CFL_ADAPT_PARAM= ( 0.5, 1.1, 0.5, {cfl[1]} )
LINEAR_SOLVER= FGMRES
LINEAR_SOLVER_PREC= ILU
LINEAR_SOLVER_ERROR= 1E-4
LINEAR_SOLVER_ITER= 15
RESTART_SOL= {'YES' if start else 'NO'}
SOLUTION_FILENAME= {start or 'none.dat'}
RESTART_FILENAME= {tag}.dat
ITER= {iters}
{conv}
CONV_STARTITER= {iters if first else 300}
CONV_CAUCHY_ELEMS= 300
CONV_CAUCHY_EPS= 1E-6
CONV_FILENAME= history_{tag}
SURFACE_FILENAME= surface_{tag}
OUTPUT_FILES= ({'RESTART' if first else 'RESTART, SURFACE_CSV'})
OUTPUT_WRT_FREQ= 100000
SCREEN_OUTPUT= ( INNER_ITER, RMS_DENSITY, DRAG, AVG_CFL )
HISTORY_OUTPUT= ( ITER, RMS_RES, AERO_COEFF )
"""


def history(fn):
    """Steps, log10 residual and Cd of each step of an SU2 history file."""
    with open(fn, newline="") as f:
        rows = list(csv.reader(f))
    h = [x.strip().strip('"') for x in rows[0]]
    r, d = h.index("rms[Rho]"), h.index("CD")
    v = [(float(x[r]), float(x[d])) for x in rows[1:] if len(x) == len(h)]
    v = np.array(v)
    return v[:, 0], v[:, 1]


def cd_from_surface(fn, M, xt):
    """The pressure drag added up again from the surface pressures (on the body's cross-section): all of it, as a check on
    SU2's own figure, and the part from x = xt back, the tail's: the integral of Cp over the change of frontal area."""
    with open(fn, newline="") as f:
        rows = list(csv.reader(f))
    h = [x.strip().strip('"') for x in rows[0]]
    c = [h.index(k) for k in ("x", "y", "Density", "Momentum_x", "Momentum_y", "Energy")]
    v = np.array([[float(r[i]) for i in c] for r in rows[1:] if len(r) >= len(h)])
    x, y, rho, mx, my, e = v[np.argsort(v[:, 0], kind="stable")].T
    p = 0.4 * (e - (mx**2 + my**2) / (2 * rho))  # in units of 1.4 times the free-stream pressure
    cp = (p - 1 / 1.4) / (M * M / 2)
    d = (cp[1:] + cp[:-1]) / 2 * np.diff(math.pi * y**2) / AREA
    return float(d.sum()), float(d[x[:-1] >= xt - 1e-7].sum())


class Chain:
    """One mesh and its Mach numbers, run in order, each from its neighbour's solution."""

    def __init__(self, group, case, h=H, far=FAR, up=UP, down=DOWN, cold=()):
        self.group, self.case, self.h, self.far = group, case, h, far
        self.up, self.down, self.cold = up, down, cold
        self.name = case.name + ("" if group == "body" else f"_{group}")
        self.dir = os.path.join(WORK, self.name)
        self.exe, self.mpi = None, None

    def tag(self, M):
        return "M%dp%02d" % (int(M + 1e-9), round((M % 1) * 100))

    def path(self, fn):
        return os.path.join(self.dir, fn)

    def su2(self, tag, text):
        """One SU2 run. True when it ended normally with a history to read."""
        with open(self.path(tag + ".cfg"), "w") as f:
            f.write(text)
        for old in glob.glob(self.path(f"history_{tag}*")):
            os.remove(old)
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

    def solve(self, M, start, cold=False):
        """One Mach number. start: the neighbour's Mach number, or None for a standing start. Returns its record."""
        base = self.tag(M) + ("_cold" if cold else "")
        done = self.path(f"done_{base}.json")
        if os.path.exists(done):
            with open(done) as f:
                old = json.load(f)
            if not old.get("failed") and old.get("mesh") == MESH_VERSION:  # one that failed is tried again
                return old
        t0 = time.time()
        top = 20.0 if M > 2.5 else 50.0
        fro = self.tag(start) + ".dat" if start else None
        # tries: from the neighbour; from the neighbour through a first-order stage; from a standing start, gently
        plans = ([("warm", fro, None, (2.0, top))] if fro else []) + [
            ("first order, then second", fro, 500, (1.0, top / 2)),
            ("standing start", None, 1000, (0.5, top / 5)),
        ]
        rec, best = None, None
        for how, src, settle, cfl in plans:
            if stop.is_set():
                return None
            if settle:
                pre = base + "_first"
                if not self.su2(pre, config(self.case, M, pre, True, src, settle, cfl, None)):
                    continue
                src = pre + ".dat"
            peak, steps, ok = -99.0, 0, False
            target, cd = None, []
            for _ in range(4):  # continued from where it stopped until it has converged
                if not self.su2(base, config(self.case, M, base, False, src, 3000, cfl, target)):
                    ok = False
                    break
                res, c = history(self.path(f"history_{base}.csv"))
                peak, steps = max(peak, float(res.max())), steps + len(res)
                cd.extend(c.tolist())
                drop, tail = peak - float(res[-1]), cd[-300:]
                drift = max(tail) - min(tail)
                ok = drop >= NEED_DROP and drift <= NEED_DRIFT and len(cd) >= 300
                whole, tail = cd_from_surface(self.path(f"surface_{base}.csv"), M, self.case.xt)
                rec = {
                    "chain": self.name, "group": self.group, "kind": self.case.kind, "a": self.case.a,
                    "b": self.case.b, "h": self.h, "far": self.far, "mach": M, "cold": cold,
                    "mesh": MESH_VERSION, "cd": c[-1].item(), "cd_surface": whole, "cd_tail": tail,
                    "drop": round(drop, 2), "drift300": drift, "steps": steps, "how": how,
                    "from": start if src and how != "standing start" else None,
                    "converged": bool(ok), "seconds": round(time.time() - t0),
                }  # fmt: skip
                if ok:
                    break
                src, target = base + ".dat", peak - WANT_DROP
            if rec and (best is None or (rec["converged"], rec["drop"]) > (best["converged"], best["drop"])):
                best = rec
                for a, b in ((f"{base}.dat", "keep.dat"), (f"surface_{base}.csv", "keep.csv")):
                    if os.path.exists(self.path(a)):
                        shutil.copyfile(self.path(a), self.path(b))
            if ok or (rec and rec["drift300"] <= NEED_DRIFT and rec["drop"] >= 2):
                break  # settled; when the residual stuck between 2 and 3 orders the report says so
            rec = None
        if stop.is_set() and not (best and best["converged"]):
            return None
        if best is None:
            say(f"  {self.name} Mach {M}: FAILED every way of starting it")
            best = {"chain": self.name, "group": self.group, "mach": M, "cold": cold, "failed": True, "how": "failed"}
        else:
            for a, b in ((f"{base}.dat", "keep.dat"), (f"surface_{base}.csv", "keep.csv")):
                if os.path.exists(self.path(b)):
                    os.replace(self.path(b), self.path(a))
            say(
                f"  {self.name} Mach {M:g}: Cd {best['cd']:.5f} (tail {best['cd_tail']:.5f}), residual down {best['drop']} orders, "
                f"{best['steps']} steps, {best['seconds']} s, {best['how']}"
                + ("" if best["converged"] else "  ** NOT CONVERGED **")
            )
        for x in glob.glob(self.path(f"{base}_first.dat")):
            os.remove(x)
        with open(done + ".tmp", "w") as f:
            json.dump(best, f)
        os.replace(done + ".tmp", done)
        return best

    def run(self):
        try:
            os.makedirs(self.dir, exist_ok=True)
            old = None
            if os.path.exists(self.path("mesh.json")):
                with open(self.path("mesh.json")) as f:
                    old = json.load(f).get("version")
            if old != MESH_VERSION:
                n = make_mesh_safely(self.case, self.h, self.far, self.path("mesh.su2"))
                with open(self.path("mesh.json"), "w") as f:
                    json.dump({"version": MESH_VERSION, "cells": n[0], "points": n[1]}, f)
            good = lambda r: r is not None and not r.get("failed")
            first = self.solve(START, None)
            if first is not None and not good(first):
                say(f"  {self.name}: the first run would not start, so its other Mach numbers were not tried")
                return
            for way in (self.up, self.down):
                last = START
                for M in way:
                    if stop.is_set():
                        return
                    r = self.solve(M, last)
                    if good(r):
                        last = M
            for M in self.cold if good(first) else ():
                if not stop.is_set():
                    self.solve(M, None, cold=True)
        except Exception as e:  # one shape's trouble does not stop the others
            say(f"  {self.name}: {type(e).__name__}: {e}")


mesh_lock = threading.Lock()


def make_mesh_safely(*a):
    """gmsh holds one model at a time, and only works from the main thread: each mesh is made in its own process."""
    with mesh_lock:
        code = (
            "import sys,json; from shapes import *; a=json.loads(sys.argv[1]); "
            "print(json.dumps(make_mesh(Case(*a[0]), *a[1:])))"
        )
        c = a[0]
        arg = json.dumps([[c.kind, c.a, c.b], *a[1:]])
        r = subprocess.run([sys.executable, "-c", code, arg], cwd=HERE, capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError("mesh: " + r.stderr[-400:])
        return json.loads(r.stdout.strip().splitlines()[-1])


def table_chains():
    return [Chain("body", Case("body", n)) for n in BODIES]


def proof_chains():
    """Two bodies on a mesh twice as fine, and one with the far field further off."""
    some = dict(up=[], down=[1.4, 1.2, 1.05])
    return [Chain("h5", Case("body", n), h=0.005, **some) for n in ("rm10", "l53i01_cone500_044")] + [
        Chain("far100", Case("body", "rm10"), far=100.0, **some)
    ]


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
            out.append(json.load(f))
    return out


def find(rs, chain, M, cold=False):
    r = next((r for r in rs if r["chain"] == chain and abs(r["mach"] - M) < 1e-6 and r["cold"] == cold), None)
    return None if r is None or r.get("failed") else r


def table(rs, title, key, out):
    machs = sorted([START, *UP, *DOWN])
    out += ["", title, "%-22s" % "" + "".join("%9g" % M for M in machs)]
    for n in BODIES:
        row = "%-22s" % n
        for M in machs:
            r = find(rs, n, M)
            v = None if not r else r["cd_surface"] - r["cd_tail"] if key == "nose" else r[key]
            row += "%9s" % ("-" if v is None else "%.5f%s" % (v, "" if r["converged"] else "*"))
        out.append(row)


def report():
    os.makedirs(WORK, exist_ok=True)
    rs = sorted(records(), key=lambda r: (r["group"], r["chain"], r["mach"], r["cold"]))
    ok = sum(bool(r.get("converged")) for r in rs)
    out = [f"{len(rs)} runs finished, {ok} converged (residual down {NEED_DROP:g} orders and the drag settled)."]
    bad = [r for r in rs if not r.get("converged")]
    for r in bad:
        out.append(f"  not converged: {r['chain']} Mach {r['mach']:g} " + ("failed" if r.get("failed") else f"down {r['drop']} orders, drag moved {r['drift300']:.1e} in the last 300 steps"))  # fmt: skip
    table(rs, "TAIL: its pressure drag on the body's cross-section (* not converged)", "cd_tail", out)
    table(rs, "NOSE: its pressure drag", "nose", out)
    table(rs, "WHOLE BODY, SU2's own figure", "cd", out)
    out += ["", "PROOF: the tail's drag, wall cells 0.01 and 0.005 D, and the far field at 100 D instead of 40"]
    for n in ("rm10", "l53i01_cone500_044"):
        for M in (1.05, 1.2, 1.4, 2.0):
            v = [find(rs, n + s, M) for s in ("", "_h5", "_far100")]
            out.append(f"  {n:20} Mach {M:<5g}" + "".join("%10s" % ("-" if not r else "%.5f" % r["cd_tail"]) for r in v))
    with open(os.path.join(HERE, "report.txt"), "w") as f:
        f.write("\n".join(out) + "\n")
    keys = ["chain", "group", "kind", "a", "b", "h", "far", "mach", "cold", "cd", "cd_surface", "cd_tail", "drop", "drift300",
            "steps", "how", "from", "converged", "failed", "seconds"]  # fmt: skip
    with open(os.path.join(HERE, "results.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, keys, restval="", extrasaction="ignore")
        w.writeheader()
        w.writerows(rs)
    with zipfile.ZipFile(os.path.join(HERE, "send_to_claude.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for fn in ("report.txt", "results.csv", "shapes.py", "run_tails.py"):
            z.write(os.path.join(HERE, fn), fn)
        for fn in glob.glob(os.path.join(WORK, "*", "*")):
            b = os.path.basename(fn)
            keep = b.startswith(("surface_", "history_", "done_")) or b.endswith((".cfg", "mesh.json"))
            # the solver's own words, for the runs that went wrong
            keep |= b.startswith("log_") and any(r["chain"] == os.path.basename(os.path.dirname(fn)) for r in bad)
            if keep:
                z.write(fn, os.path.relpath(fn, HERE))
    return out


def main():
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    if what == "report":
        print("\n".join(report()))
        return
    n = sum(1 + len(c.up) + len(c.down) for c in table_chains() + proof_chains())
    say(f"{n} runs, {JOBS} at a time, {RANKS} processes each. It can be stopped and started again at any time.")
    run_all(table_chains())
    report()
    run_all(proof_chains())
    print("\n".join(report()))
    say("All done. Results: report.txt and results.csv.")


if __name__ == "__main__":
    main()
