/**
 * SU2-calibrated component drag engine (selectable alongside the default NASA/NACA + MIL-spec model).
 *
 * Wave drag for nosecones (5 shapes x 5 fineness ratios) and conical flares/transitions (5 half-angles)
 * is interpolated from 330 SU2 3D 10-deg axisymmetric wedge Euler calibration runs across Mach 0.60-5.00.
 * Skin friction uses Van Driest II (drag-model.js) with per-surface roughness and skin heating, and fin
 * LE/TE profile, swept wave drag (independent LE & TE sweep), blunt TE base drag, body base drag, pods,
 * tube fins, rail buttons, lugs, and protuberances consume the exact geometry object A from aero(D).
 */
import { kinVisc } from "./aerodynamics.js";
import { vanDriestRatio, VD_R } from "./drag-model.js";

/** Active physics engine: "nasa" (default NASA/NACA + MIL-spec) or "su2" (SU2-calibrated CFD component model). */
export let physicsEngine = "nasa";

/**
 * Switches the active aerodynamic drag engine.
 * @param {string} mode "nasa" or "su2"
 * @returns {string} normalized mode
 */
export function setPhysicsEngine(mode) {
  physicsEngine = mode === "su2" ? "su2" : "nasa";
  return physicsEngine;
}

const SU2_MACH = [0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.2, 1.5, 2.0, 3.0, 5.0];
const SU2_LDS = [2.0, 3.0, 4.0, 5.0, 6.0];
const SU2_FLARE_ANG = [5.0, 10.0, 15.0, 20.0, 27.0];

// 330 SU2 3D-wedge Euler calibration runs (Mach 0.60..5.00)
const SU2_NOSE = {
  tangent_ogive: [
    [0.01, 0.01194, 0.01871, 0.03919, 0.07766, 0.12431, 0.19347, 0.20662, 0.19575, 0.17918, 0.15781],
    [0.0076, 0.0073, 0.01064, 0.01557, 0.03643, 0.07093, 0.10808, 0.10446, 0.09883, 0.09158, 0.08218],
    [0.00596, 0.00614, 0.00775, 0.01044, 0.0194, 0.0417, 0.06479, 0.06271, 0.05962, 0.05537, 0.04967],
    [0.00348, 0.00344, 0.00424, 0.00568, 0.01172, 0.03072, 0.04215, 0.04111, 0.03949, 0.03704, 0.03356],
    [0.00242, 0.00226, 0.00279, 0.00352, 0.00761, 0.02368, 0.02962, 0.02906, 0.02807, 0.02654, 0.02434],
  ],
  von_karman: [
    [0.01033, 0.01095, 0.02292, 0.0445, 0.07818, 0.11897, 0.16859, 0.1678, 0.15621, 0.14414, 0.1285],
    [0.00751, 0.00824, 0.01059, 0.01771, 0.03511, 0.0616, 0.08942, 0.08563, 0.08017, 0.0734, 0.06483],
    [0.00554, 0.00589, 0.00701, 0.0099, 0.01929, 0.03613, 0.05385, 0.05113, 0.04866, 0.04509, 0.03979],
    [0.00338, 0.00322, 0.00412, 0.00543, 0.01133, 0.02536, 0.03463, 0.03372, 0.03219, 0.03008, 0.02734],
    [0.00301, 0.0027, 0.00313, 0.0038, 0.00781, 0.01926, 0.02487, 0.02427, 0.02333, 0.02196, 0.02007],
  ],
  conical: [
    [0.01886, 0.04882, 0.10522, 0.14285, 0.18464, 0.22757, 0.25954, 0.20243, 0.1708, 0.14449, 0.1238],
    [0.00658, 0.01481, 0.04562, 0.06983, 0.09856, 0.12745, 0.13188, 0.10605, 0.08956, 0.0747, 0.06208],
    [0.00312, 0.00671, 0.02283, 0.03963, 0.06059, 0.08098, 0.07869, 0.06533, 0.05563, 0.04628, 0.03828],
    [0.00209, 0.00353, 0.0126, 0.02462, 0.04123, 0.05791, 0.05464, 0.04585, 0.03918, 0.03267, 0.02671],
    [0.00092, 0.00153, 0.00688, 0.01563, 0.02947, 0.04308, 0.03967, 0.03353, 0.02885, 0.02414, 0.01973],
  ],
  parabolic: [
    [0.01009, 0.0117, 0.0176, 0.04056, 0.08112, 0.12964, 0.19822, 0.20499, 0.19316, 0.17781, 0.1581],
    [0.00739, 0.00715, 0.01074, 0.01598, 0.03534, 0.06822, 0.108, 0.10442, 0.09826, 0.09053, 0.08076],
    [0.00578, 0.00586, 0.00759, 0.01033, 0.01933, 0.0412, 0.06478, 0.06241, 0.05931, 0.05524, 0.0496],
    [0.00391, 0.00378, 0.00462, 0.00602, 0.01191, 0.03113, 0.04245, 0.04128, 0.03958, 0.03704, 0.03356],
    [0.00232, 0.00212, 0.00269, 0.0034, 0.00753, 0.02364, 0.02948, 0.0288, 0.02784, 0.02633, 0.02423],
  ],
  elliptical: [
    [0.01499, 0.01511, 0.02108, 0.0304, 0.06091, 0.10416, 0.18536, 0.22907, 0.24702, 0.2567, 0.25242],
    [0.01016, 0.01004, 0.01369, 0.01789, 0.03055, 0.06206, 0.11673, 0.14204, 0.15431, 0.15394, 0.14314],
    [0.00883, 0.00898, 0.01114, 0.01391, 0.0209, 0.04015, 0.08246, 0.09794, 0.10534, 0.10321, 0.09274],
    [0.00582, 0.00606, 0.00713, 0.00894, 0.01422, 0.03176, 0.06058, 0.07232, 0.07527, 0.07218, 0.06354],
    [0.00488, 0.00492, 0.0054, 0.00651, 0.01037, 0.02626, 0.04675, 0.0551, 0.05738, 0.05645, 0.05147],
  ],
};

// Referenced to annular projected area pi/4 * (D2^2 - D1^2)
const SU2_FLARE = [
  [0.00318, 0.00322, 0.01717, 0.03492, 0.06129, 0.09736, 0.0827, 0.07123, 0.05515, 0.03874, 0.02727],
  [0.00798, 0.02596, 0.08438, 0.12534, 0.1741, 0.22694, 0.26129, 0.2101, 0.15686, 0.10985, 0.07611],
  [0.0213, 0.08517, 0.172, 0.22409, 0.28021, 0.33658, 0.43494, 0.39026, 0.28831, 0.20439, 0.14033],
  [0.03882, 0.15368, 0.25803, 0.31427, 0.37211, 0.42825, 0.54746, 0.58463, 0.44498, 0.3177, 0.22999],
  [0.08846, 0.25363, 0.36713, 0.42438, 0.48041, 0.53307, 0.66218, 0.77881, 0.71531, 0.51814, 0.39331],
];

function interp1d(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 0; i < xs.length - 1; i++) {
    if (xs[i] <= x && x <= xs[i + 1]) {
      return ys[i] + ((x - xs[i]) / (xs[i + 1] - xs[i])) * (ys[i + 1] - ys[i]);
    }
  }
  return ys[ys.length - 1];
}

function lookupNoseTable(shapeKey, ld, M) {
  const rows = SU2_NOSE[shapeKey] || SU2_NOSE.tangent_ogive;
  const cdAtRow = (idx) => {
    const val = interp1d(M, SU2_MACH, rows[idx]);
    if (M <= 0.75) return 0;
    if (M < 0.85) return Math.max(0, (val * (M - 0.75)) / 0.1);
    return Math.max(0, val);
  };
  if (ld <= SU2_LDS[0]) {
    const c = cdAtRow(0);
    return ld < SU2_LDS[0] && ld > 0.3 ? c * Math.pow(SU2_LDS[0] / ld, 1.35) : c;
  }
  const last = SU2_LDS.length - 1;
  if (ld >= SU2_LDS[last]) {
    const c = cdAtRow(last);
    return ld > SU2_LDS[last] ? c * Math.pow(SU2_LDS[last] / ld, 1.5) : c;
  }
  for (let i = 0; i < last; i++) {
    if (SU2_LDS[i] <= ld && ld <= SU2_LDS[i + 1]) {
      const t = (ld - SU2_LDS[i]) / (SU2_LDS[i + 1] - SU2_LDS[i]);
      return cdAtRow(i) * (1 - t) + cdAtRow(i + 1) * t;
    }
  }
  return cdAtRow(last);
}

/**
 * Maps any PocketRocketFlightLab nose shape + parameter (ogive, haack, conical, parabolic, power, ellipsoid)
 * onto the 5 SU2-calibrated nosecone wave-drag families.
 */
function su2NoseCd(nose, M) {
  const ld = Math.max(0.35, nose.fin || 3);
  const sh = nose.shape || "ogive";
  const p = Number(nose.param ?? 1);
  if (sh === "conical") return lookupNoseTable("conical", ld, M);
  if (sh === "ellipsoid") return lookupNoseTable("elliptical", ld, M);
  if (sh === "haack") {
    const vk = lookupNoseTable("von_karman", ld, M);
    if (p <= 0.05) return vk;
    // LV-Haack (p=1/3) sits slightly above Von Karman toward tangent ogive
    const og = lookupNoseTable("tangent_ogive", ld, M);
    const w = Math.min(1, p / 0.5);
    return vk * (1 - 0.35 * w) + og * (0.35 * w);
  }
  if (sh === "parabolic") {
    const par = lookupNoseTable("parabolic", ld, M);
    const con = lookupNoseTable("conical", ld, M);
    const w = Math.max(0, Math.min(1, p));
    return con * (1 - w) + par * w;
  }
  if (sh === "power") {
    const con = lookupNoseTable("conical", ld, M);
    const vk = lookupNoseTable("von_karman", ld, M);
    const ell = lookupNoseTable("elliptical", ld, M);
    if (p >= 0.75) {
      const t = Math.min(1, (1 - p) / 0.25);
      return con * (1 - t) + vk * t;
    }
    const t = Math.max(0, Math.min(1, (0.75 - p) / 0.5));
    return vk * (1 - t) + ell * t;
  }
  // ogive (tangent ogive when p=1; secant ogive blends toward conical as p->0)
  const og = lookupNoseTable("tangent_ogive", ld, M);
  if (p >= 0.95) return og;
  const con = lookupNoseTable("conical", ld, M);
  const w = Math.max(0, Math.min(1, p));
  return con * (1 - w) + og * w;
}

function su2FlareCd(angleDeg, M) {
  if (angleDeg <= 0.1) return 0;
  const cdAtRow = (idx) => {
    const val = interp1d(M, SU2_MACH, SU2_FLARE[idx]);
    return M <= 0.7 ? Math.max(0, val * 0.25) : Math.max(0, val);
  };
  if (angleDeg < SU2_FLARE_ANG[0]) return cdAtRow(0) * Math.pow(angleDeg / SU2_FLARE_ANG[0], 1.4);
  const last = SU2_FLARE_ANG.length - 1;
  if (angleDeg > SU2_FLARE_ANG[last]) {
    const cd27 = cdAtRow(last);
    const sr =
      Math.pow(Math.sin((Math.min(85, angleDeg) * Math.PI) / 180), 2) /
      Math.pow(Math.sin((SU2_FLARE_ANG[last] * Math.PI) / 180), 2);
    return Math.min(1.35, cd27 * (0.4 + 0.6 * Math.min(3, sr)));
  }
  for (let i = 0; i < last; i++) {
    if (SU2_FLARE_ANG[i] <= angleDeg && angleDeg <= SU2_FLARE_ANG[i + 1]) {
      const t = (angleDeg - SU2_FLARE_ANG[i]) / (SU2_FLARE_ANG[i + 1] - SU2_FLARE_ANG[i]);
      return cdAtRow(i) * (1 - t) + cdAtRow(i + 1) * t;
    }
  }
  return cdAtRow(last);
}

function hoernerBodyBaseCd(M) {
  return interp1d(
    M,
    [0, 0.3, 0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.15, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0],
    [0.12, 0.125, 0.145, 0.175, 0.205, 0.228, 0.245, 0.25, 0.232, 0.21, 0.172, 0.128, 0.1, 0.082, 0.06, 0.048],
  );
}

function hoerner2DFinTeBaseCd(M) {
  return interp1d(
    M,
    [0, 0.3, 0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.15, 1.25, 1.5, 2.0, 3.0, 4.0, 5.0],
    [0.18, 0.19, 0.225, 0.3, 0.43, 0.55, 0.68, 0.72, 0.69, 0.65, 0.58, 0.46, 0.34, 0.27, 0.22],
  );
}

function su2PlateCf(Re, L, rs, M, blMode, vd) {
  const re = Math.max(Re, 1e4);
  let reEff = re;
  if (rs > 0 && L > 0) reEff = Math.min(reEff, 51 * Math.pow(rs / L, -1.039));
  let cfInc = 0.455 / Math.pow(Math.log10(reEff), 2.58);
  if (blMode === "mixed" && re < 5e5) {
    cfInc = Math.min(cfInc, 1.328 / Math.sqrt(re));
  }
  return cfInc * vanDriestRatio(M, re, vd);
}

function su2BlFactor(h, x, v, nu) {
  if (!(h > 0 && x > 0 && v > 0 && nu > 0)) return 0.75;
  const reX = Math.max((v * x) / nu, 1e4);
  const delta = (0.37 * x) / Math.pow(reX, 0.2);
  const r = h / Math.max(delta, 1e-6);
  return r >= 1 ? 1 - 0.125 / r : 0.875 * Math.pow(r, 2 / 7);
}

function finCosTe(f) {
  // Compute trailing-edge sweep angle from actual outline (handles freeform & trapezoidal fins)
  if (f.wave && f.wave.ol && f.wave.ol.length >= 3) {
    const ol = f.wave.ol;
    const span = Math.max(1e-6, f.s);
    const yMin = Math.min(...ol.map((p) => p[1]));
    const yMax = Math.max(...ol.map((p) => p[1]));
    if (yMax - yMin > 1e-6) {
      let xRoot = -Infinity;
      let xTip = -Infinity;
      const tol = 0.08 * (yMax - yMin);
      for (const p of ol) {
        if (p[1] <= yMin + tol && p[0] > xRoot) xRoot = p[0];
        if (p[1] >= yMax - tol && p[0] > xTip) xTip = p[0];
      }
      if (Number.isFinite(xRoot) && Number.isFinite(xTip)) {
        return Math.cos(Math.atan2(xTip - xRoot, span));
      }
    }
  }
  const teSweep = (f.sw || 0) + (f.b || 0) - (f.a || 0);
  return Math.cos(Math.atan2(teSweep, Math.max(1e-6, f.s)));
}

/**
 * SU2-calibrated zero-angle drag coefficient breakdown for any PocketRocketFlightLab design.
 * Consumes the exact geometry object A built by aero(D), including all body segments, nose shapes,
 * transitions, boattails, primary/extra/staged fin sets, freeform fin outlines, fin edge profiles,
 * pods, tube fins, rail buttons, launch lugs, bumps, surface roughness, and pad weather.
 *
 * @param {object} A aerodynamic model from aero()
 * @param {number} v airspeed, m/s
 * @param {object} atm atmosphere from atmosphere()
 * @param {number} [nozzleArea=0] nozzle exit area while motor burns, m²
 * @param {number} [skinT=0] skin temperature, K (0 = adiabatic wall)
 * @returns {{cd:number, friction:number, pressure:number, base:number}}
 */
export function cdPartsSU2(A, v, atm, nozzleArea = 0, skinT = 0) {
  v = Math.max(v, 0.01);
  const M = v / atm.a;
  const nu = kinVisc(atm);
  const S = A.Aref;
  const vd = skinT > 0 ? skinT / atm.T : 1 + VD_R * 0.2 * M * M;
  const subBlend = M <= 0.85 ? 1 : M >= 1.25 ? 0 : (1.25 - M) / 0.4;

  let friction = 0;
  let pressure = 0;
  let base = 0;
  let ovr = 0;

  const skip = (it) => A.segs[it.seg] && A.segs[it.seg].cdo > 0;

  // 1. Body skin friction (Van Driest II + Hoerner fineness form factor, per-segment roughness)
  const ldTot = Math.max(2, A.L / Math.max(2 * A.R, 1e-4));
  const kFormSub = 1 + 60 / Math.pow(ldTot, 3) + 0.0025 * ldTot;
  const kFormBody = 1 + (kFormSub - 1) * subBlend;
  for (const sg of A.segs) {
    if (sg.cdo > 0) {
      ovr += sg.cdo;
      continue;
    }
    friction += su2PlateCf((v * A.L) / nu, A.L, sg.rs, M, A.blMode, vd) * sg.wet;
  }
  friction = (friction * kFormBody) / S;

  // 2. Forebody: SU2-calibrated nosecone wave drag + SU2 conical flare transitions + steps
  const cdHemi = M < 0.7 ? 0.04 : M > 1.2 ? 0.92 : 0.04 + (0.88 * (M - 0.7)) / 0.5;
  for (const it of A.fore) {
    if (skip(it)) continue;
    if (it.step) {
      // Blunt forward-facing step
      const cdStep = interp1d(M, [0, 0.7, 0.9, 1.05, 1.5, 3.0, 5.0], [0.22, 0.28, 0.45, 0.78, 0.88, 0.82, 0.78]);
      pressure += (cdStep * it.area) / S;
      continue;
    }
    if (it.nose) {
      let cdn = su2NoseCd(it.nose, M);
      if (it.nose.tipF > 0) cdn = (1 - it.nose.tipF) * cdn + it.nose.tipF * cdHemi;
      pressure += (cdn * it.area) / S;
      continue;
    }
    // Conical expanding transition / flare
    const angDeg = ((it.sig || 0) * 180) / Math.PI;
    pressure += (su2FlareCd(angDeg, M) * it.area) / S;
  }

  // 3. Aft transitions, boattails & body base drag (Hoerner / NASA TN D-4013)
  const cbBody = hoernerBodyBaseCd(M);
  for (const it of A.aft) {
    if (!skip(it)) base += (it.k * cbBody * it.area) / S;
  }
  const lastOvr = A.segs.length > 0 && A.segs[A.segs.length - 1].cdo > 0;
  if (A.baseArea > 0 && !lastOvr) {
    base += (cbBody * Math.max(A.baseArea - Math.min(nozzleArea, A.baseArea), 0)) / S;
  }
  if (A.baseB && A.baseB.btDeg > 5 && M > 0.85 && !lastOvr) {
    const btArea = Math.max(0, Math.PI * A.baseB.rF * A.baseB.rF - A.baseArea);
    pressure += (0.22 * su2FlareCd(A.baseB.btDeg, M) * btArea) / S;
  }

  // 4. All Fin Sets (trapezoidal, elliptical, freeform finPts, primary + extra + booster/sustainer)
  const cdCylLe = interp1d(
    M,
    [0, 0.7, 0.85, 0.95, 1.05, 1.25, 1.6, 2.5, 5.0],
    [0.015, 0.025, 0.12, 0.42, 0.72, 0.82, 0.85, 0.82, 0.78],
  );
  const cdSqLe = interp1d(
    M,
    [0, 0.6, 0.8, 0.95, 1.05, 1.25, 2.0, 5.0],
    [0.85, 0.88, 0.95, 1.15, 1.3, 1.28, 1.22, 1.18],
  );
  const cbFin2D = hoerner2DFinTeBaseCd(M);

  for (const f of A.fins) {
    if (f.cdo > 0) {
      ovr += f.cdo;
      continue;
    }
    const tc = f.tc || 0;
    const kFinSub = 1 + 2 * tc + 60 * Math.pow(tc, 4);
    const kFin = 1 + (kFinSub - 1) * subBlend;
    const cfF = su2PlateCf((v * Math.max(f.mac, 1e-4)) / nu, Math.max(f.mac, 1e-4), f.rs, M, A.blMode, vd);
    friction += (f.n * cfF * kFin * 1.04 * 2 * f.area) / S;

    const cosLe = Math.max(0.05, Math.min(1, f.cosL || 1));
    const cos2Le = cosLe * cosLe;
    const cosTe = Math.max(0.05, Math.min(1, finCosTe(f)));
    const cos2Te = cosTe * cosTe;
    const sFront = (f.n * f.s * f.t) / S;

    const leBlunt = f.edge === "square" || f.edge === "rounded";
    const te = f.edgeTE || (leBlunt ? f.edge : "sharp");

    if (f.edge === "square") {
      pressure += cdSqLe * cos2Le * sFront;
    } else if (f.edge === "rounded") {
      pressure += cdCylLe * cos2Le * sFront;
    } else {
      // Sharp / beveled / doublewedge / airfoil with optional blunt LE radius (f.ler)
      const leRad = Math.min(0.5 * f.t, Math.max(0, f.ler || 0));
      const bluntFrac = f.t > 1e-6 ? Math.min(1, (2 * leRad) / f.t) : 0;
      if (leRad > 1e-6) {
        pressure += cdCylLe * cos2Le * ((f.n * f.s * 2 * leRad) / S);
      }
      const sharpFrac = Math.max(0, 1 - bluntFrac);
      let kLe = 0;
      let kTe = 0;
      if (f.edge === "doublewedge") {
        kLe = 2 * tc * tc * sharpFrac;
        kTe = te === "square" ? 0 : 2 * tc * tc;
      } else if (f.edge === "airfoil") {
        kLe = 2.6 * tc * tc * sharpFrac;
        kTe = te === "square" ? 0 : 2.0 * tc * tc;
      } else {
        // Beveled / hexagonal plate
        const bevLe = f.bevLE > 0 ? f.bevLE : 0.2 * f.mac;
        const bevTe = f.bevTE > 0 ? f.bevTE : bevLe;
        const lLeEff = Math.max(f.t, Math.min(0.5 * f.mac, bevLe));
        kLe = lLeEff > 1e-6 ? (f.t / lLeEff) * tc * sharpFrac : 0;
        if (te !== "square") {
          const lTeEff = Math.max(f.t, Math.min(0.5 * f.mac, bevTe));
          kTe = lTeEff > 1e-6 ? (f.t / lTeEff) * tc : 0;
        }
      }
      if (M > 0.85 && (kLe > 0 || kTe > 0)) {
        const betaSup = M > 1 ? Math.sqrt(Math.max(0.28, M * M - 1)) : 0.53;
        const mNormLe = M * cosLe;
        const mNormTe = M * cosTe;
        const relLe = mNormLe < 1 ? cos2Le : cos2Le + (cosLe - cos2Le) * Math.min(1, (mNormLe - 1) / 1.5);
        const relTe = mNormTe < 1 ? cos2Te : cos2Te + (cosTe - cos2Te) * Math.min(1, (mNormTe - 1) / 1.5);
        let cdW = (kLe * relLe + kTe * relTe) / betaSup;
        if (M <= 1.05) {
          const fr = Math.max(0, (M - 0.85) / 0.2);
          cdW *= fr * fr * (3 - 2 * fr);
        }
        pressure += (cdW * f.n * f.area) / S;
      }
    }

    // Trailing-edge base drag (with swept-TE relief)
    const teRelief = 0.25 + 0.75 * cosTe;
    if (te === "square") base += cbFin2D * teRelief * sFront;
    else if (te === "rounded") base += 0.5 * cbFin2D * teRelief * sFront;
  }

  // 5. Pods & side boosters
  for (const pd of A.pods || []) {
    const ldP = Math.max(2, pd.L / Math.max(2 * pd.R, 1e-4));
    const kP = 1 + (60 / Math.pow(ldP, 3) + 0.0025 * ldP) * subBlend;
    let fr = 0;
    for (const sg of pd.segs) fr += su2PlateCf((v * pd.L) / nu, pd.L, sg.rs, M, A.blMode, vd) * sg.wet;
    friction += (pd.k * fr * kP) / S;
    for (const it of pd.fore) {
      let cd = 0;
      if (it.step) cd = 0.75;
      else if (it.nose) cd = su2NoseCd(it.nose, M);
      else cd = su2FlareCd(((it.sig || 0) * 180) / Math.PI, M);
      pressure += (pd.k * cd * it.area) / S;
    }
    for (const it of pd.aft) base += (pd.k * it.k * cbBody * it.area) / S;
    base += (pd.k * cbBody * pd.baseArea) / S;
  }

  // 6. Tube / ring fins
  for (const t of A.tubeFins || []) {
    if (t.cdo > 0) {
      ovr += t.cdo;
      continue;
    }
    const cfT = su2PlateCf((v * t.c) / nu, t.c, t.rs, M, A.blMode, vd);
    friction += (t.n * cfT * 1.08 * t.wet) / S;
    let inner = 0;
    if (t.inner > 1e-10) {
      const Re = Math.max((v * 2 * t.ri) / nu, 1);
      const fd =
        Re < 2300 ? 64 / Re : 0.25 / Math.pow(Math.log10((t.rs || 0) / (3.7 * 2 * t.ri) + 5.74 / Math.pow(Re, 0.9)), 2);
      inner = ((fd * t.c) / (2 * t.ri)) * t.inner;
    }
    pressure += (t.n * (inner + cdCylLe * t.front + (cdCylLe + cbBody) * t.gap)) / S;
    base += (t.n * cbFin2D * t.front) / S;
  }

  // 7. Rail buttons, bumps & launch lugs
  const cdRb = interp1d(M, [0, 0.7, 0.9, 1.05, 1.5, 3.0, 5.0], [0.65, 0.68, 0.85, 1.1, 1.15, 1.05, 0.98]);
  for (const bt of A.buttons) {
    if (bt.cdo > 0) ovr += bt.cdo;
    else pressure += (cdRb * su2BlFactor(bt.h, bt.x, v, nu) * bt.front) / S;
  }
  const bumpBaseCd = { bluff: 0.85, round: 0.45, long: 0.55, streamlined: 0.12 };
  for (const b of A.bumps || []) {
    if (b.fly) continue;
    const b0 = bumpBaseCd[b.shape] ?? 0.65;
    const comp = interp1d(M, [0, 0.7, 0.9, 1.05, 1.5, 3.0, 5.0], [1, 1.04, 1.3, 1.65, 1.55, 1.35, 1.25]);
    pressure += (b0 * comp * su2BlFactor(b.h, b.x, v, nu) * b.front) / S;
  }
  for (const lg of A.lugs) {
    if (lg.cdo > 0) {
      ovr += lg.cdo;
      continue;
    }
    const n = lg.n || 1;
    const h = 2 * lg.ro;
    const F = su2BlFactor(h, lg.x ?? A.L / 2, v, nu);
    if (lg.rail) {
      pressure += (n * F * cdRb * 0.85 * (lg.w || h) * h) / S;
      continue;
    }
    const ann = Math.PI * (lg.ro * lg.ro - lg.ri * lg.ri);
    const ai = Math.PI * lg.ri * lg.ri;
    let inner = 0;
    if (ai > 1e-12) {
      const Re = Math.max((v * 2 * lg.ri) / nu, 1);
      const fd = Re < 2300 ? 64 / Re : 0.316 / Math.pow(Re, 0.25);
      inner = ((fd * lg.len) / (2 * lg.ri)) * ai;
    }
    pressure += (n * F * (cdSqLe * 0.75 * ann + inner)) / S;
    base += (n * F * cbBody * ann) / S;
  }

  pressure += (A.otherCd || 0) + ovr;
  const k = A.scale || 1;
  return {
    cd: (friction + pressure + base) * k,
    friction: friction * k,
    pressure: pressure * k,
    base: base * k,
  };
}
