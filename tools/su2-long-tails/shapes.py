"""Shapes and meshes of whole bodies: a nose, perhaps a tube, and a long tail.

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


# Whole bodies: nose shape and length, tube, tail shape ('cone' or 'par'), its length and base diameter. In body diameters.
BODIES = {
    # NACA RM L55H02 figure 1 / RM E50D10: nose 90 in of 12 in, tail 56.45 in to 7.272 in
    "rm10": ("parabolic", 90 / 12, 0.0, "par", 56.45 / 12, 7.272 / 12),
    # NACA RM E51C06 model 1: nose 45 in of 6 in, tube 16.25 in, tail 12 in to 3.6354 in
    "e51c06": ("parabolic", 45 / 6, 16.25 / 6, "par", 12 / 6, 3.6354 / 6),
    # NACA RM L51L03: nose 53.44 in of 7.5 in, tail 13.36 in to 3.28 in
    "l51l03": ("parabolic", 53.44 / 7.5, 0.0, "par", 13.36 / 7.5, 3.28 / 7.5),
    # NACA RM L53I01: nose 10.695 in of 1.5 in, tails 1.78 and 5 diameters long, to 0.438 and 0.7
    "l53i01_cone500_044": ("parabolic", 7.13, 0.0, "cone", 5.0, 0.438),
    "l53i01_cone500_070": ("parabolic", 7.13, 0.0, "cone", 5.0, 0.7),
    "l53i01_cone178_044": ("parabolic", 7.13, 0.0, "cone", 1.78, 0.438),
    "l53i01_cone178_070": ("parabolic", 7.13, 0.0, "cone", 1.78, 0.7),
    "l53i01_par500_044": ("parabolic", 7.13, 0.0, "par", 5.0, 0.438),
    # a short model rocket: ogive nose 4 diameters, tube 2, tail cone 1.5 to 0.7
    "short_ogive": ("ogive", 4.0, 2.0, "cone", 1.5, 0.7),
    # two of the tails alone, behind an endless tube: the difference is what the nose does
    "alone_rm10": (None, 0.0, 0.0, "par", 56.45 / 12, 7.272 / 12),
    "alone_cone500_044": (None, 0.0, 0.0, "cone", 5.0, 0.438),
    "alone_cone178_044": (None, 0.0, 0.0, "cone", 1.78, 0.438),
}


class Case:
    """One of BODIES. A tail alone starts at x = 0 behind an endless tube."""

    def __init__(self, kind, a=None, b=None):
        self.kind, self.a, self.b, self.name = kind, a, b, a
        self.shape, self.ln, self.tube, self.ts, self.lt, self.h = BODIES[a]
        self.nose = self.shape is not None
        self.xt = self.ln + self.tube  # where the tail starts
        self.x1 = self.xt + self.lt
        self.rend = self.h / 2
        # the corners, each a mesh point: the tip, the nose's end, the tail's start and end
        self.knots = sorted({0.0, self.ln, self.xt, self.x1})
        parts = []
        for x0, x1 in zip(self.knots[:-1], self.knots[1:]):
            u = np.linspace(0, 1, 40001)
            parts.append(x0 + (x1 - x0) * (u**4 if self.nose and x0 == 0 else u))
        self.cx = np.concatenate([parts[0]] + [p[1:] for p in parts[1:]])
        self.cy = self.exact(self.cx)
        self.s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(self.cx), np.diff(self.cy)))])
        self.sk = [float(np.interp(k, self.cx, self.s)) for k in self.knots]

    def exact(self, x):
        """The radius at x, from the shapes' own equations."""
        x = np.asarray(x, float)
        r = np.full(x.shape, R)
        if self.nose:
            r = np.where(x < self.ln, nose_r(self.shape, x / self.ln, self.ln), r)
        v = np.clip((x - self.xt) / self.lt, 0, 1)
        return np.where(x > self.xt, R - (R - self.rend) * (v * v if self.ts == "par" else v), r)

    def wall_r(self, x):
        if x <= 0:
            return 0.0 if self.nose else R
        if x >= self.x1:
            return self.rend
        return float(np.interp(x, self.cx, self.cy))


class Sizes:
    """Cell size: h on the shape, finer at its tip and corners, growing with distance to 3 D far away."""

    def __init__(self, case, h):
        self.c, self.h, self.g = case, h, 6 * h  # the growth is refined with the cells
        self.pts = [(case.x1, case.rend, h / 4), (case.xt, R, h / 4)]
        if case.nose:
            rt = tip_radius(case.shape, case.ln)
            tip = min(h / 5, rt / 12 * (h / 0.01)) if rt > 0 else h / 5
            self.pts += [(0.0, 0.0, tip), (case.ln, R, h / 2)]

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

    The body and the cylinders ahead of and behind it are one wall: where two walls meet, SU2 takes the point as the crossing of
    two symmetry planes and stops the flow there, which put a false pressure on the shoulder (3% on a cone's drag).
    The cylinders add no drag of their own (their pressure pushes only sideways)."""
    import gmsh

    sz = Sizes(case, h)
    L = case.x1
    # each part between two corners is divided on its own, so every corner is a mesh point
    sg = [0.0]
    for a, b in zip(case.sk[:-1], case.sk[1:]):
        sg.extend(a + march(b - a, lambda s: sz(np.interp(a + s, case.s, case.cx), np.interp(a + s, case.s, case.cy)))[1:])
    sg = np.array(sg)
    # x from arc length, then the radius from the shape itself: each point is on the exact curve
    X = np.interp(sg, case.s, case.cx)
    X[0], X[-1] = 0.0, L
    Y = case.exact(X)
    Y[0], Y[-1] = (0.0 if case.nose else R), case.rend
    aft = L + march(far, lambda s: sz(L + s, case.rend))
    fwd = -march(far, lambda s: sz(-s, 0.0 if case.nose else R))

    gmsh.initialize(interruptible=False)
    try:
        gmsh.option.setNumber("General.Terminal", 0)
        gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
        gmsh.option.setNumber("Mesh.MeshSizeFromPoints", 0)
        gmsh.option.setNumber("Mesh.Algorithm", 6)
        g = gmsh.model.geo
        P = lambda x, y: g.addPoint(float(x), float(y), 0)
        front = [P(x, 0.0 if case.nose else R) for x in fwd[::-1][:-1]]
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
        if case.nose:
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



if __name__ == "__main__":
    for n in BODIES:
        c = Case("body", n)
        print("%-20s length %.3f, tail from %.3f, radii %s" % (n, c.x1, c.xt, [round(float(c.exact(np.array([k]))[0]), 4) for k in c.knots]))
