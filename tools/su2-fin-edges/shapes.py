"""Flat fin sections with friction: outlines, meshes, and what is added up from the surface pressures.

Lengths are in fin thicknesses (t = 1). x runs from the front of the edge, y = 0 is the middle. Only the upper half is
solved: every flow here is the same above and below. The outline, from the front: a flat face, a round of radius rn
(0.5 = a half-round edge, so no flat face), the flat side, and, when the section has a back, a corner of radius rc
(0.5 = a half-round back) and the flat back.

The mesh is rows of four-sided cells carried straight out from the surface. The outline has no hollows, so the lines
never cross. Points on the rounds lie exactly on the circles.
"""
import math

import numpy as np


class Case:
    """rn: radius of the front. flat: length of the friction side. rc: radius of the back's corners, None for a side that goes on
    without friction to the far field (nothing behind to disturb the front)."""

    def __init__(self, rn, flat, rc=None):
        self.rn, self.flat, self.rc = rn, flat, rc

    @property
    def end(self):  # where the friction side ends
        return self.rn + self.flat


def spread(L, d0, r, cap, d1=None):
    """Spacings over a length L: d0 at the start, growing by r up to cap, and down to d1 at the end when given."""
    n = 2
    while True:
        j = np.arange(n)
        a = np.minimum(d0 * r**j, cap)
        if d1 is not None:
            a = np.minimum(a, d1 * r ** (n - 1 - j))
        if a.sum() >= L:
            return a * (L / a.sum())
        n += 1


def outline(c, fine=1.0, far=500.0):
    """Points, outward directions, and the indices where the front's round ends, the friction ends and the back begins."""
    X, N = [(0.0, 0.0)], [(-1.0, 0.0)]
    r = 1.12 ** (1 / fine)
    da = 1.5 / fine  # degrees

    def add(x, y, nx, ny):
        X.append((x, y))
        N.append((nx, ny))

    if c.rn < 0.5:
        L = 0.5 - c.rn
        for y in np.cumsum(spread(L, 0.02 / fine, r, 0.02 / fine, math.radians(da) * c.rn)):
            add(0.0, y, -1.0, 0.0)
    n = max(8, int(round(90 / da)))
    for k in range(1, n + 1):
        a = math.pi / 2 * k / n
        add(c.rn * (1 - math.cos(a)), 0.5 - c.rn + c.rn * math.sin(a), -math.cos(a), math.sin(a))
    i_nose = len(X) - 1
    d0 = math.radians(da) * c.rn
    # the side: fine cells where the air may break away and come back, then longer ones
    near = min(6.0, c.flat / 2)
    s = np.concatenate([spread(near, d0, r, 0.03 / fine),
                        spread(c.flat - near, 0.03 / fine, r, 0.5 / fine, None if c.rc is None else 0.02 / fine)])  # fmt: skip
    for x in np.cumsum(s):
        add(c.rn + x, 0.5, 0.0, 1.0)
    i_side = len(X) - 1
    if c.rc is None:
        for x in np.cumsum(spread(far, 0.5 / fine, 1.15 ** (1 / fine), 1e9)):
            add(c.end + x, 0.5, 0.0, 1.0)
        return np.array(X), np.array(N), i_nose, i_side, None
    if c.rc >= 0.25:
        ang = np.linspace(0, 90, int(round(90 / (1.0 / fine))) + 1)[1:]
    else:  # a tight corner: the lines nearest the flow's own direction are the closest together, for the edge of the wake
        w = spread(90.0, 0.4 / fine, 1.09 ** (1 / fine), 5.0 / fine)
        ang = np.cumsum(w[::-1])
    for a in np.radians(ang):
        add(c.end + c.rc * math.sin(a), 0.5 - c.rc + c.rc * math.cos(a), math.sin(a), math.cos(a))
    N[-1] = (1.0, 0.0)
    if c.rc < 0.5:
        L = 0.5 - c.rc
        for y in np.cumsum(spread(L, 0.0025 / fine, r, 0.02 / fine)):
            add(c.end + c.rc, 0.5 - c.rc - y, 1.0, 0.0)
    X[-1] = (c.end + c.rc, 0.0)
    return np.array(X), np.array(N), i_nose, i_side, i_side


def layers(y1, fine, near, far):
    """Heights of the rows: y1 at the surface, growing to 0.04 t as far as near, then on out to far."""
    a, s, d, r = [0.0], 0.0, y1 / fine, 1.15 ** (1 / fine)
    while s < near:
        s += d
        a.append(s)
        d = min(d * r, 0.04 / fine)
    r = 1.1 ** (1 / fine)
    while s < far:
        d *= r
        s += d
        a.append(s)
    return np.array(a)


def make_mesh(c, y1, fine, far, fn):
    """Writes the SU2 mesh. Markers: body (friction), aft (none; only without a back), sym, far."""
    P, N, i_nose, i_side, i_back = outline(c, fine, far)
    H = layers(y1, fine, 1.5 if c.rc is None else 4.0, far)
    ni, nj = len(P), len(H)
    # numbered row by row, so the surface's points are 0, 1, 2 ... from the front
    XY = (P[None] + H[:, None, None] * N[None]).reshape(-1, 2)
    I = np.arange(ni * nj).reshape(nj, ni)
    XY[I[:, 0], 1] = 0.0
    if c.rc is not None:
        XY[I[:, -1], 1] = 0.0
    Q = np.stack([I[:-1, :-1], I[1:, :-1], I[1:, 1:], I[:-1, 1:]], -1).reshape(-1, 4)
    x, y = XY[Q][..., 0], XY[Q][..., 1]
    area = 0.5 * ((x[:, 2] - x[:, 0]) * (y[:, 3] - y[:, 1]) - (x[:, 3] - x[:, 1]) * (y[:, 2] - y[:, 0]))
    if area.mean() < 0:
        Q = Q[:, ::-1]
    corner = []
    x, y = XY[Q][..., 0], XY[Q][..., 1]
    for k in range(4):
        a, b, d = k, (k + 1) % 4, (k + 3) % 4
        corner.append((x[:, b] - x[:, a]) * (y[:, d] - y[:, a]) - (x[:, d] - x[:, a]) * (y[:, b] - y[:, a]))
    if np.min(corner) <= 0:
        raise ValueError("a cell is folded")
    pair = lambda v: np.stack([v[:-1], v[1:]], 1)
    M = {"body": pair(I[0, : (i_side if c.rc is None else ni - 1) + 1]), "far": pair(I[-1])}
    M["sym"] = pair(I[:, 0])
    if c.rc is None:
        M["aft"] = pair(I[0, i_side:])
        M["far"] = np.concatenate([M["far"], pair(I[:, -1])])
    else:
        M["sym"] = np.concatenate([M["sym"], pair(I[:, -1])])
    if fn:
        with open(fn, "w") as g:
            g.write(f"NDIME= 2\nNELEM= {len(Q)}\n")
            g.write("".join("9 %d %d %d %d %d\n" % (*q, i) for i, q in enumerate(Q.tolist())))
            g.write(f"NPOIN= {len(XY)}\n")
            g.write("".join("%.16g %.16g %d\n" % (*p, i) for i, p in enumerate(XY.tolist())))
            g.write(f"NMARK= {len(M)}\n")
            for k, v in M.items():
                g.write(f"MARKER_TAG= {k}\nMARKER_ELEMS= {len(v)}\n" + "".join("3 %d %d\n" % tuple(e) for e in v.tolist()))
    return {"cells": len(Q), "points": len(XY), "around": ni, "rows": nj}, (XY, Q, M)


def add_up(c, fine, far, x, y, cp, cf):
    """From the friction surface's points, in any order: the front's pressure drag and the back's (both on the edge's
    frontal area, t x span), and how far behind the front of the edge the air comes back to the side (0: it never left)."""
    P, _, i_nose, i_side, i_back = outline(c, fine, far)
    last = i_side if c.rc is None else len(P) - 1
    P = P[: last + 1]
    at = np.empty(len(P), int)
    q = np.stack([x, y], 1)
    for i, p in enumerate(P):
        d = np.hypot(*(q - p).T)
        at[i] = int(np.argmin(d))
        if d[at[i]] > 1e-5:
            raise ValueError("the surface file does not match the outline")
    cp, cf = cp[at], cf[at]
    part = lambda a, b: float(2 * np.sum((cp[a:b] + cp[a + 1 : b + 1]) / 2 * np.diff(P[a : b + 1, 1])))
    front = part(0, i_nose)
    back = None if c.rc is None else part(i_side, last)
    side = [i for i in range(i_nose - 10, i_side) if P[i, 0] < 15 and cf[i] < 0 <= cf[i + 1]]
    leaves = [i for i in range(1, i_side) if P[i, 0] < 15 and cf[i] >= 0 > cf[i + 1]]
    cross = lambda i: float(P[i, 0] + (P[i + 1, 0] - P[i, 0]) * cf[i] / (cf[i] - cf[i + 1])) if cf[i] != cf[i + 1] else float(P[i, 0])
    return front, back, cross(leaves[0]) if leaves else 0.0, cross(side[-1]) if side else 0.0, float(cp[: i_side].min())
