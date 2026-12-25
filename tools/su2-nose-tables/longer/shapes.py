"""Shapes, meshes and exact cone theory for the second set of nose tables.

All lengths are in body diameters (D = 1). The flow is solved as a true axisymmetric slice (SU2: AXISYMMETRIC= YES):
x runs along the axis, y is the radius, and the axis itself is a symmetry line, so tips are exactly on the axis.
Every wall point lies on the exact curve.
"""
import math
import numpy as np

R = 0.5
NOSES = ["conical", "ogive", "vonkarman", "parabolic", "ellipsoid", "power050", "power075"]
PARTWAY = ["parabolicK091", "parabolicK0775", "haackC033"]  # between the shapes above and ones not run before


def nose_r(shape, u, ld):
    """Radius at u = x/L of a nose ld diameters long: the same equations as the app's noseR (physics/geometry.js)."""
    u = np.clip(np.asarray(u, float), 0, 1)
    if shape == "conical":
        return R * u
    if shape == "ogive":  # tangent ogive
        rho = (R * R + ld * ld) / (2 * R)
        return np.sqrt(np.maximum(rho**2 - (ld * (1 - u)) ** 2, 0)) + R - rho
    if shape == "vonkarman":  # Haack, C = 0
        th = np.arccos(1 - 2 * u)
        return R * np.sqrt(np.maximum((th - np.sin(2 * th) / 2) / math.pi, 0))
    if shape == "parabolic":  # K = 1: tangent to the body
        return R * (2 * u - u * u)
    if shape in ("parabolicK091", "parabolicK0775"):  # K below 1: meets the body at an angle
        K = {"parabolicK091": 0.91, "parabolicK0775": 0.775}[shape]
        return R * (2 * u - K * u * u) / (2 - K)
    if shape == "haackC033":  # Haack, C = 1/3 (LV-Haack)
        th = np.arccos(1 - 2 * u)
        return R * np.sqrt(np.maximum((th - np.sin(2 * th) / 2 + np.sin(th) ** 3 / 3) / math.pi, 0))
    if shape == "ellipsoid":
        return R * np.sqrt(np.maximum(2 * u - u * u, 0))
    if shape == "power050":
        return R * np.sqrt(u)
    if shape == "power075":
        return R * u**0.75
    raise ValueError(shape)


def tip_radius(shape, ld):
    """Radius of curvature at a blunt tip (0 for a sharp one)."""
    return {"ellipsoid": R * R / ld, "power050": R * R / (2 * ld)}.get(shape, 0.0)


class Case:
    """A nose ('nose', shape, L/D) or a narrowing cone ('boattail', half-angle in degrees, end diameter)."""

    def __init__(self, kind, a, b):
        self.kind, self.a, self.b = kind, a, b
        if kind == "nose":
            self.name = f"nose_{a}_LD{b:g}"
            self.x1 = float(b)
            self.rend = R
            u = np.linspace(0, 1, 40001) ** 4  # crowded at the tip, where blunt shapes turn fastest
            self.cx, self.cy = u * b, nose_r(a, u, b)
        else:
            self.name = f"bt_{a:g}deg_d{round(b * 100):03d}"
            self.rend = b / 2
            self.x1 = (R - self.rend) / math.tan(math.radians(a))
            self.cx = np.linspace(0, self.x1, 4001)
            self.cy = R + (self.rend - R) * self.cx / self.x1
        self.s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(self.cx), np.diff(self.cy)))])

    def wall_r(self, x):
        if x <= 0:
            return 0.0 if self.kind == "nose" else R
        if x >= self.x1:
            return self.rend
        return float(np.interp(x, self.cx, self.cy))


class Sizes:
    """Cell size: h on the shape, finer at its tip and corners, growing with distance to 3 D far away."""

    def __init__(self, case, h):
        self.c, self.h, self.g = case, h, 6 * h  # the growth is refined with the cells
        if case.kind == "nose":
            rt = tip_radius(case.a, case.b)
            tip = min(h / 5, rt / 12 * (h / 0.01)) if rt > 0 else h / 5
            self.pts = [(0.0, 0.0, tip), (case.x1, R, h / 2)]
        else:
            self.pts = [(0.0, R, h / 4), (case.x1, case.rend, h / 4)]

    def __call__(self, x, y):
        c = self.c
        dx = -x if x < 0 else (x - c.x1 if x > c.x1 else 0.0)
        dy = max(0.0, y - c.wall_r(x))
        s = self.h + self.g * math.hypot(dx, dy)
        for px, py, hp in self.pts:
            s = min(s, hp + 2 * self.g * math.hypot(x - px, y - py) + 0.02 * math.hypot(x - px, y - py))
        return min(s, 3.0)


def march(length, size_at):
    """Points along a line of a given length with the local size, ending exactly on both ends."""
    s, out = 0.0, [0.0]
    while s < length:
        ds = size_at(s)
        ds = size_at(min(s + ds / 2, length))
        s += ds
        out.append(s)
    a = np.array(out)
    return a * (length / a[-1])


def make_mesh(case, h, far, fn):
    """Writes the SU2 mesh. Markers: wall, axis, far. Returns (cells, points).

    The nose or boattail and its cylinders are one wall: where two walls meet, SU2 takes the point as the crossing of
    two symmetry planes and stops the flow there, which put a false pressure on the shoulder (3% on a cone's drag).
    The cylinders add no drag of their own (their pressure pushes only sideways)."""
    import gmsh

    sz = Sizes(case, h)
    L = case.x1
    sg = march(case.s[-1], lambda s: sz(np.interp(s, case.s, case.cx), np.interp(s, case.s, case.cy)))
    # x from arc length, then the radius from the shape itself: each point is on the exact curve
    X = np.interp(sg, case.s, case.cx)
    if case.kind == "nose":
        Y = nose_r(case.a, X / L, case.b)
        Y[0], Y[-1] = 0.0, R
    else:
        Y = R + (case.rend - R) * X / L
        Y[0], Y[-1] = R, case.rend
    X[0], X[-1] = 0.0, L
    aft = L + march(far, lambda s: sz(L + s, case.rend))
    fwd = -march(far, lambda s: sz(-s, 0.0 if case.kind == "nose" else R))

    gmsh.initialize(interruptible=False)
    try:
        gmsh.option.setNumber("General.Terminal", 0)
        gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
        gmsh.option.setNumber("Mesh.MeshSizeFromPoints", 0)
        gmsh.option.setNumber("Mesh.Algorithm", 6)
        g = gmsh.model.geo
        P = lambda x, y: g.addPoint(float(x), float(y), 0)
        front = [P(x, 0.0 if case.kind == "nose" else R) for x in fwd[::-1][:-1]]
        shape = [P(x, y) for x, y in zip(X, Y)]
        back = [P(x, case.rend) for x in aft[1:]]
        tr, tl = P(aft[-1], far), P(fwd[-1], far)
        lines = lambda p: [g.addLine(a, b) for a, b in zip(p[:-1], p[1:])]
        lf, ls, lb = lines(front + shape[:1]), lines(shape), lines(shape[-1:] + back)
        lo = [g.addLine(back[-1], tr), g.addLine(tr, tl), g.addLine(tl, front[0])]
        surf = g.addPlaneSurface([g.addCurveLoop(lf + ls + lb + lo)])
        for l in lf + ls + lb:
            g.mesh.setTransfiniteCurve(l, 2)
        g.synchronize()
        grp = lambda d, t, n: gmsh.model.setPhysicalName(d, gmsh.model.addPhysicalGroup(d, t), n)
        if case.kind == "nose":
            grp(1, lf, "axis")
            grp(1, ls + lb, "wall")
        else:
            grp(1, lf + ls + lb, "wall")
        grp(1, lo, "far")
        grp(2, [surf], "fluid")
        gmsh.model.mesh.setSizeCallback(lambda dim, tag, x, y, z, lc: sz(x, y))
        gmsh.model.mesh.generate(2)
        gmsh.model.mesh.optimize("Laplace2D")
        gmsh.option.setNumber("Mesh.SaveAll", 0)
        gmsh.write(fn)
        cells = len(gmsh.model.mesh.getElementsByType(2)[0])
        pts = len(gmsh.model.mesh.getNodes()[0])
    finally:
        gmsh.finalize()
    return cells, pts


def cone_cp(M, half_deg, g=1.4):
    """Surface pressure coefficient of a cone in supersonic flow: exact theory (Taylor and Maccoll)."""
    tc = math.radians(half_deg)

    def shoot(b):
        """From a shock at angle b in to where the flow turns along a surface: that angle, the speed there, the
        total pressure ratio."""
        Mn = M * math.sin(b)
        d = math.atan(2 / math.tan(b) * (Mn**2 - 1) / (M * M * (g + math.cos(2 * b)) + 2))
        Mn2 = math.sqrt((1 + (g - 1) / 2 * Mn**2) / (g * Mn**2 - (g - 1) / 2))
        M2 = Mn2 / math.sin(b - d)
        V = 1 / math.sqrt(2 / ((g - 1) * M2 * M2) + 1)
        p02 = ((g + 1) * Mn**2 / ((g - 1) * Mn**2 + 2)) ** (g / (g - 1)) * (
            (g + 1) / (2 * g * Mn**2 - (g - 1))
        ) ** (1 / (g - 1))

        def f(t, y):
            vr, vt = y
            a = (g - 1) / 2 * (1 - vr * vr - vt * vt)
            return np.array([vt, (vt * vt * vr - a * (2 * vr + vt / math.tan(t))) / (a - vt * vt)])

        y, t, dt = np.array([V * math.cos(b - d), -V * math.sin(b - d)]), b, -b / 4000
        while t + dt > 1e-6:
            k1 = f(t, y)
            k2 = f(t + dt / 2, y + dt / 2 * k1)
            k3 = f(t + dt / 2, y + dt / 2 * k2)
            k4 = f(t + dt, y + dt * k3)
            n = y + dt / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
            if n[1] >= 0:
                q = y[1] / (y[1] - n[1])
                return t + q * dt, float(y[0] + q * (n[0] - y[0])), p02
            y, t = n, t + dt
        return 0.0, float(y[0]), p02

    lo, hi = math.asin(1 / M) + 1e-6, math.radians(65)
    for _ in range(50):
        mid = (lo + hi) / 2
        if shoot(mid)[0] < tc:
            lo = mid
        else:
            hi = mid
    _, V, p02 = shoot((lo + hi) / 2)
    Ms2 = 2 / (g - 1) * V * V / (1 - V * V)
    pr = p02 * ((1 + (g - 1) / 2 * M * M) / (1 + (g - 1) / 2 * Ms2)) ** (g / (g - 1))
    return (pr - 1) / (g / 2 * M * M)


if __name__ == "__main__":  # a self-check of the geometry and the cone theory
    for M in (1.5, 2.0, 3.0, 5.0):
        print("cone of 9.46 deg, Mach", M, "Cp", round(cone_cp(M, math.degrees(math.atan(1 / 6))), 5))
