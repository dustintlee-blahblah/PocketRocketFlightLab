/**
 * Nose pressure drag from CFD: 35 noses at eleven Mach numbers, solved with SU2 8.6.0 on December 21, 2026.
 *
 * Each nose is a true axisymmetric slice with a long cylinder behind it, in air without friction (slip walls and a
 * viscosity too small to matter), wall cells 0.01 diameters, the far field 40 diameters away. The shapes are the app's
 * own (noseR in geometry.js), sharp or as blunt as the shape itself is. All runs converged. Checks: a cone within 0.5%
 * of exact theory (Taylor and Maccoll) from Mach 1.5 to 3 and 1.2% at Mach 5; an ogive at Mach 0.6, where the drag
 * should be zero, 0.0002; cells half the size move the drag by about 1% or less (0.001 at Mach 0.95), a far field at
 * 100 diameters by less than 0.001. Against the noses measured in NACA Report 1386 and RM E53I04 (30 points, Mach 1.24
 * to 4.8) they are 0.004 off on average, the app's earlier curves 0.006. The scripts are in tools/su2-nose-tables.
 */

/** The Mach numbers of the tables' columns. */
const MACH = [0.6, 0.8, 0.9, 0.95, 1, 1.05, 1.2, 1.5, 2, 3, 5];
/** The fineness ratios (length over diameter) of the tables' rows. */
const FINENESS = [2, 3, 4, 5, 6];
/** Pressure drag on the nose's base area, a row for each fineness ratio. */
const CD = {
  cone: [
    [0.00442, 0.06368, 0.126, 0.16991, 0.22767, 0.27928, 0.27239, 0.21454, 0.18068, 0.15341, 0.13439],
    [0.0007, 0.0209, 0.05721, 0.08779, 0.13698, 0.17204, 0.13811, 0.11279, 0.09525, 0.07948, 0.06706],
    [0.00026, 0.00766, 0.02977, 0.05114, 0.09168, 0.1102, 0.0855, 0.07093, 0.0602, 0.04999, 0.04131],
    [0.00014, 0.00286, 0.01704, 0.03247, 0.06593, 0.07459, 0.05877, 0.04927, 0.04204, 0.03492, 0.02856],
    [0.00007, 0.00105, 0.01035, 0.02184, 0.0493, 0.05356, 0.04317, 0.03648, 0.03128, 0.02604, 0.02119],
  ],
  ogive: [
    [0.00087, 0.00108, 0.00258, 0.02993, 0.08711, 0.14221, 0.20052, 0.20769, 0.19471, 0.17729, 0.16091],
    [0.00024, 0.00042, 0.00055, 0.00336, 0.0444, 0.08911, 0.10917, 0.1054, 0.09849, 0.08955, 0.07984],
    [0.00008, 0.00022, 0.00032, 0.00048, 0.02553, 0.05991, 0.06563, 0.06304, 0.05936, 0.05434, 0.04837],
    [0.00002, 0.00013, 0.00022, 0.00034, 0.01571, 0.04194, 0.04335, 0.04181, 0.03967, 0.03661, 0.03272],
    [0.00001, 0.00008, 0.00016, 0.00026, 0.01013, 0.03036, 0.03063, 0.0297, 0.02837, 0.02638, 0.02372],
  ],
  parabola: [
    [0.00082, 0.00103, 0.00342, 0.03227, 0.08968, 0.14499, 0.20172, 0.206, 0.19196, 0.17409, 0.15765],
    [0.00028, 0.00044, 0.00057, 0.00374, 0.0451, 0.08986, 0.10894, 0.10485, 0.09783, 0.08883, 0.07917],
    [0.00007, 0.00021, 0.00031, 0.00047, 0.02581, 0.06035, 0.06554, 0.06284, 0.05913, 0.05407, 0.04811],
    [0.00001, 0.00012, 0.00021, 0.00033, 0.01578, 0.04195, 0.04328, 0.04172, 0.03957, 0.0365, 0.03261],
    [0.00001, 0.00009, 0.00016, 0.00027, 0.01017, 0.03043, 0.03062, 0.02966, 0.02833, 0.02634, 0.02366],
  ],
  vk: [
    [0.00062, 0.00079, 0.01127, 0.03619, 0.08802, 0.13757, 0.17099, 0.16831, 0.15662, 0.14087, 0.12594],
    [0.00017, 0.00032, 0.00103, 0.00867, 0.04443, 0.081, 0.08959, 0.08586, 0.08011, 0.0725, 0.06419],
    [0.00003, 0.00017, 0.00027, 0.00224, 0.02566, 0.05192, 0.0539, 0.05163, 0.04853, 0.04436, 0.03924],
    [0.00001, 0.00008, 0.00016, 0.00068, 0.01592, 0.03539, 0.03573, 0.03432, 0.03252, 0.03003, 0.02664],
    [0.00001, 0.00005, 0.00013, 0.0003, 0.01044, 0.02542, 0.02534, 0.02444, 0.02331, 0.02167, 0.01939],
  ],
  ell: [
    [0.00209, 0.00223, 0.00234, 0.00986, 0.06179, 0.11634, 0.18637, 0.23183, 0.24935, 0.24919, 0.24208],
    [0.00109, 0.00126, 0.00137, 0.00155, 0.02931, 0.0746, 0.11824, 0.14293, 0.1519, 0.15046, 0.14426],
    [0.00072, 0.00089, 0.00099, 0.00113, 0.01615, 0.05374, 0.08241, 0.09795, 0.10313, 0.10186, 0.09678],
    [0.00045, 0.00063, 0.00073, 0.00084, 0.00951, 0.04088, 0.06103, 0.0715, 0.07506, 0.07399, 0.07008],
    [0.00032, 0.00048, 0.00057, 0.00068, 0.00592, 0.03237, 0.04723, 0.05474, 0.05736, 0.0566, 0.05338],
  ],
  x12: [
    [0.00103, 0.00995, 0.03515, 0.05937, 0.10398, 0.13773, 0.15099, 0.15405, 0.14934, 0.13845, 0.12507],
    [0.00046, 0.00171, 0.01214, 0.02496, 0.0559, 0.07762, 0.08399, 0.08536, 0.08293, 0.07686, 0.06869],
    [0.00025, 0.00052, 0.00509, 0.01266, 0.03462, 0.05014, 0.054, 0.05477, 0.05329, 0.04955, 0.04444],
    [0.00018, 0.00035, 0.00245, 0.00725, 0.0232, 0.0354, 0.03795, 0.03848, 0.03753, 0.03498, 0.03162],
    [0.00013, 0.00027, 0.00131, 0.00455, 0.01657, 0.02648, 0.02827, 0.02864, 0.02794, 0.02619, 0.0238],
  ],
  x34: [
    [0.00133, 0.03174, 0.07721, 0.11332, 0.16695, 0.21285, 0.19718, 0.1684, 0.14661, 0.12609, 0.10893],
    [0.00028, 0.00809, 0.03121, 0.05359, 0.09583, 0.12134, 0.10144, 0.08728, 0.0762, 0.0653, 0.05524],
    [0.00006, 0.00219, 0.01492, 0.02943, 0.06219, 0.07396, 0.0623, 0.05396, 0.04737, 0.04065, 0.03414],
    [0.00001, 0.00051, 0.00787, 0.01777, 0.04333, 0.05019, 0.04239, 0.03695, 0.03257, 0.02803, 0.02353],
    [0.00001, 0.00018, 0.00448, 0.01157, 0.03171, 0.03633, 0.03087, 0.02703, 0.02392, 0.02066, 0.01735],
  ],
};

/**
 * Slopes for a monotone cubic through a row (Fritsch and Carlson), so the curve doesn't overshoot between points.
 * @param {number[]} y
 * @returns {number[]}
 */
function slopes(y) {
  const n = MACH.length,
    h = [],
    d = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(MACH[i + 1] - MACH[i]);
    d.push((y[i + 1] - y[i]) / h[i]);
  }
  return y.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    if (d[i - 1] * d[i] <= 0) return 0;
    const a = 2 * h[i] + h[i - 1],
      b = h[i] + 2 * h[i - 1];
    return (a + b) / (a / d[i - 1] + b / d[i]);
  });
}
const SLOPE = Object.fromEntries(Object.entries(CD).map(([k, t]) => [k, t.map(slopes)]));

/**
 * A nose's pressure drag coefficient on its base area, from the tables: a monotone cubic in Mach number, straight on
 * logarithms of the drag and the fineness ratio. Held at the tables' first and last Mach numbers; past 2 and 6
 * diameters it goes on along the last two rows' line, for the caller to hand over on (noseCdCfd in aerodynamics.js).
 * @param {string} shape one of the tables: "cone", "ogive", "parabola", "vk", "ell", "x12" (half power), "x34"
 * @param {number} fin fineness ratio, length over base diameter
 * @param {number} M Mach number
 * @returns {number}
 */
export function noseTableCd(shape, fin, M) {
  const m = Math.min(Math.max(M, MACH[0]), MACH[MACH.length - 1]),
    f = Math.max(fin, 1);
  let i = 0,
    j = 0;
  while (i < MACH.length - 2 && m > MACH[i + 1]) i++;
  while (j < FINENESS.length - 2 && f > FINENESS[j + 1]) j++;
  const h = MACH[i + 1] - MACH[i],
    t = (m - MACH[i]) / h,
    t2 = t * t,
    t3 = t2 * t;
  const at = (k) => {
    const y = CD[shape][k],
      s = SLOPE[shape][k];
    return (
      y[i] * (2 * t3 - 3 * t2 + 1) +
      h * s[i] * (t3 - 2 * t2 + t) +
      y[i + 1] * (3 * t2 - 2 * t3) +
      h * s[i + 1] * (t3 - t2)
    );
  };
  const w = Math.log(f / FINENESS[j]) / Math.log(FINENESS[j + 1] / FINENESS[j]);
  return Math.exp((1 - w) * Math.log(at(j)) + w * Math.log(at(j + 1)));
}
