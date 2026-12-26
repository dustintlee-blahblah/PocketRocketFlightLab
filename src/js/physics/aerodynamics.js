/**
 * Aerodynamics: drag (component build-up) and stability (Barrowman normal force and center of pressure), with
 * Mach number effects, fin lift and roll terms.
 *
 * aero(D) turns a design into the geometry the rest of the code uses (body sections, fin sets, protuberances,
 * reference area); cdParts() gives the zero-angle drag at a speed; cnaParts()/cnaPartsM() the normal-force slope and
 * center of pressure; rollParts() the fin-cant roll forcing and roll damping; stability() the static margin.
 * Sources for each term are given where it is computed.
 */
import { FIN_SWEEP_N, finSweepRatio, finWaveK } from "../core/units-and-fin-edges.js";
import { finWave3D, heatCoef, vanDriestRatio, VD_R, wallThermal } from "./drag-model.js";
import { bodyPressures } from "./flow-picture.js";
import { noseR, noseSpec, noseTip } from "./geometry.js";
import { noseTableCd } from "./nose-tables.js";
/* ---------- aerodynamics: component drag buildup from the published aerospace literature (zero angle of attack) ----------
   Skin friction: Prandtl–Schlichting turbulent flat-plate law, boundary layer turbulent from the tip (Schlichting, Boundary-Layer Theory),
     fully rough plate law (White, Viscous Fluid Flow) blended in by roughness Reynolds number between Nikuradse's smooth (k+≈5)
     and fully rough (k+≈70) limits, compressibility factor (1+0.144M²)^-0.65 (adiabatic-wall approximation).
   Form factors: Hoerner, Fluid-Dynamic Drag (1965) — bodies 1+1.5(d/l)^1.5+7(d/l)^3, fin sections 1+2(t/c)+60(t/c)^4.
   Forebody pressure drag below the critical Mach number: Hoerner's shoulder-angle rule, 0.8·sin²(shoulder angle).
   Transonic and supersonic nose drag: free-flight and wind-tunnel measurements in NASA TR R-100 (Stoney, 1961), figs. 11–12.
   Supersonic drag of body flares and shoulders: Bonney's cone correlation, as presented by Fleeman (Tactical Missile Design, AIAA).
   Base drag (coasting and powered): the body's base pressure from NASA TR R-100 (Stoney, 1961, fig. 3) up to Mach 2
     and NACA TN 3819 (Love, 1957) above; from TN 3819 above Mach 1, fins near the base and blunt fin trailing edges.
   Boattail separation: attached up to a 15° half-angle, fully separated past 25° (boattailSeparated: TR R-100,
     NASA TN D-4013). A boattail on a pod keeps Hoerner's 8° to 20° (ch. 3).
   Fin edges: stagnation pressure on blunt leading edges (isentropic below Mach 1, Rayleigh pitot above), sweep by the
     independence principle; rounded edges from measured cylinder front halves (NACA TN 2960, NASA CR-149372) and
     modified Newtonian theory above Mach 1.5; Ackeret thin-airfoil wave drag for sharp sections. Blunt trailing
     edges (square and rounded) below Mach 1: Hoerner's two-dimensional base drag, 0.135/∛C_f (ch. 3), more on
     thick ones (TE_THICK).
   Rail buttons: measured short cylinders on a wall, easing to a long cylinder's drag by Mach 1.2 (buttonCd); lugs:
     Hoerner protuberance drag; both scaled by the 1/7-power turbulent
     boundary-layer profile.
   Other protuberances (cameras, switch boxes, shrouds): Hoerner's coefficients for three-dimensional protuberances
     (ch. 5, figure 13; a sloped-front box from his steps on a wall, figure 10), scaled the same way.
   Tumbling: Allen–Perkins crossflow drag averaged over all pitch angles.
   Air viscosity: Sutherland's law. */
/**
 * Ratio of specific heats for air.
 */
const GAM = 1.4;
/**
 * Pressure coefficient at a stagnation point: isentropic below Mach 1, behind a normal shock (Rayleigh pitot
 * formula) above it.
 * @param {number} M Mach number
 * @returns {number}
 */
function stagCp(M) {
  // pressure coefficient at a stagnation point
  if (M < 0.05) return 1 + (M * M) / 4;
  if (M < 1) return (2 / (GAM * M * M)) * (Math.pow(1 + ((GAM - 1) / 2) * M * M, GAM / (GAM - 1)) - 1);
  const M2 = M * M,
    p02 =
      (Math.pow(((GAM + 1) ** 2 * M2) / (4 * GAM * M2 - 2 * (GAM - 1)), GAM / (GAM - 1)) * (1 - GAM + 2 * GAM * M2)) /
      (GAM + 1);
  return (2 / (GAM * M2)) * (p02 - 1);
}
/* Pressure drag of a rounded (half-round) fin leading edge, on its frontal area (thickness × span), against the Mach
   number normal to the edge: the pressure on the front half of a circular cylinder in crossflow (0 to 90° from the
   stagnation line), which is all a half-round nose on a flat-sided fin presents (behind it the sides are parallel to
   the flow). Read off the measured pressure distributions and integrated: Gowen and Perkins, NACA TN 2960 (1953),
   figure 5, Mach 0.3 to 0.7 and 1.49 to 2.9; Macha, NASA CR-149372 (1976), figures 8a and 8b, Mach 0.6 to 1.2 (the
   two agree within 0.04 where they overlap). Above Mach 1.49 modified Newtonian theory, (2/3)·Cp,stag, which is
   within 3% of TN 2960 there. Checks: Graham (ARC R&M 3465) measured 0.70 on round edges at sonic speed (0.65 here);
   Holder and Chinneck (Aeronautical Quarterly 4, 1954) measured 1.0 to 1.07 on a semicircular-nosed plate at Mach 1.42
   to 1.79, its nose pressures matching a circular cylinder's. Below Mach 0.3 the cylinder's laminar-separation value
   is held; a round nose whose flow stays attached costs less (TN 2960 figure 5a), so this is the conservative end. */
const ROUND_LE_M = [0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2],
  ROUND_LE_CD = [0.11, 0.16, 0.22, 0.32, 0.42, 0.57, 0.65, 0.73, 0.83];
/**
 * Pressure drag of a rounded fin leading edge on its frontal area.
 * @param {number} Mn Mach number normal to the edge
 * @returns {number}
 */
function roundEdgeCd(Mn) {
  if (Mn >= 1.49) return (2 / 3) * stagCp(Mn);
  if (Mn > 1.2) return 0.83 + ((Mn - 1.2) / 0.29) * ((2 / 3) * stagCp(1.49) - 0.83);
  if (Mn <= 0.3) return 0.11;
  for (let i = 1; i < ROUND_LE_M.length; i++)
    if (Mn <= ROUND_LE_M[i])
      return (
        ROUND_LE_CD[i - 1] +
        ((ROUND_LE_CD[i] - ROUND_LE_CD[i - 1]) * (Mn - ROUND_LE_M[i - 1])) / (ROUND_LE_M[i] - ROUND_LE_M[i - 1])
      );
  return 0.83;
}
/**
 * Pressure drag of a rounded (hemispherical) nose tip, on its own frontal area. Below about Mach 0.8 a rounded tip
 * costs nothing (the flow stays attached round it; Hoerner, Fluid-Dynamic Drag); from there it rises through
 * the transonic range to modified Newtonian theory, Cp,max/2 for a hemisphere (Lees), reached by Mach 1.3. A blunted
 * nose's drag is then the sharp nose's over the rest of its frontal area plus this over the tip's, as DATCOM builds a
 * spherically blunted cone.
 * @param {number} M Mach number
 * @returns {number}
 */
function tipCapCd(M) {
  return M <= 0.8 ? 0 : (stagCp(M) / 2) * smooth01((M - 0.8) / 0.5);
}
/* A fin's pressure drag through Mach 1: McDevitt, NACA Report 1253 (1955), figure 8, the summary of 22 rectangular
   wings (NACA 63A sections 2 to 10% thick, aspect ratios 0.5 to 6) correlated by the transonic similarity rules. The
   minimum pressure drag coefficient over (t/c)^(5/3), on the wing's area, against (M² − 1)/(t/c)^(2/3) (FIN_TR_X),
   one row for each value of aspect ratio × (t/c)^(1/3) (FIN_TR_A). A stubby fin's drag rises later and stops far
   lower than a long one's. */
const FIN_TR_X = [-1.8, -1.6, -1.4, -1.2, -1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1],
  FIN_TR_A = [0, 0.25, 0.5, 1, 1.5, 2, 2.5, 3],
  FIN_TR = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0.04, 0.07, 0.105, 0.145, 0.19, 0.255, 0.335, 0.42, 0.53, 0.69, 0.82, 0.94, 1.0, 1.05],
    [0, 0.07, 0.14, 0.2, 0.255, 0.335, 0.46, 0.62, 0.855, 1.1, 1.32, 1.48, 1.56, 1.63, 1.7],
    [0, 0.2, 0.37, 0.53, 0.655, 0.8, 1.05, 1.53, 1.95, 2.23, 2.39, 2.48, 2.53, 2.58, 2.63],
    [0, 0.33, 0.59, 0.8, 0.99, 1.33, 1.77, 2.35, 2.73, 2.84, 2.88, 2.92, 2.95, 2.98, 2.99],
    [0, 0.42, 0.7, 1.02, 1.49, 2.03, 2.57, 3.03, 3.05, 3.07, 3.06, 3.05, 3.1, 3.08, 3.07],
    [0, 0.45, 0.78, 1.18, 1.9, 2.56, 3.02, 3.21, 3.21, 3.22, 3.19, 3.15, 3.1, 3.08, 3.07],
    [0, 0.46, 0.78, 1.25, 2.01, 2.64, 3.07, 3.31, 3.29, 3.29, 3.24, 3.16, 3.1, 3.08, 3.07],
  ];
/**
 * A curve read at x: straight lines between its points, its end values outside them.
 * @param {number[]} xs rising
 * @param {number[]} ys
 * @param {number} x
 * @returns {number}
 */
function curveAt(xs, ys, x) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo]);
}
/**
 * The imported drag profile an airframe flies with, ready for cdParts(): null when it has none or it is switched
 * off. A staged rocket has one for each airframe it flies as (staging.js puts the stack's in its design).
 * @param {object} D design (cdCurve: {m, off, on, refD, use})
 * @param {number} aref this rocket's reference area, m²
 * @returns {{m:number[], off:number[], on:number[]|null, k:number}|null} k: the profile's reference area over aref
 */
function dragCurveFor(D, aref) {
  const c = D.cdCurve;
  if (!c || c.use === false || !Array.isArray(c.m) || c.m.length < 2 || !Array.isArray(c.off)) return null;
  return {
    m: c.m,
    off: c.off,
    on: Array.isArray(c.on) && c.on.length === c.m.length ? c.on : null,
    k: c.refD > 0 && aref > 0 ? (Math.PI * c.refD * c.refD) / 4 / aref : 1,
    // adjusted for altitude (see cdParts): only a profile whose own Reynolds numbers say it was worked out for a
    // rocket this long in sea-level standard air
    alt: c.alt === true && profileAtSeaLevel(c, D.length),
  };
}
/** Sea-level standard air, where RASAero II works out its Aero Plots: what cdParts() reads of an atmosphere. */
const SEA_LEVEL = { T: 288.15, a: 340.294, rho: 1.225 };
/** Reynolds number per metre at Mach 1 in that air (speed of sound × density ÷ viscosity). */
const RE_M_SEA = (340.294 * 1.225) / 1.7894e-5;
/**
 * The rocket length an imported profile's Reynolds numbers stand for, taking them as worked out in sea-level standard
 * air on the rocket's whole length (as RASAero II's are).
 * @param {object} c profile (re: its Reynolds number at Mach 1)
 * @returns {number} m, 0 when the profile has no Reynolds numbers
 */
export function profileLength(c) {
  return c && c.re > 0 ? c.re / RE_M_SEA : 0;
}
/**
 * Whether a profile's Reynolds numbers are a rocket of this length's in sea-level standard air, within 2%.
 * @param {object} c profile
 * @param {number} L the rocket's length, m
 * @returns {boolean}
 */
export function profileAtSeaLevel(c, L) {
  const l = profileLength(c);
  return l > 0 && L > 0 && Math.abs(l / L - 1) < 0.02;
}
/**
 * The imported center of pressure and normal-force slope an airframe flies with, ready for cnaPartsM(): null when its
 * profile has none or they are not switched on.
 * @param {object} D design (cdCurve: {m, cp, cna, stab, refD})
 * @param {number} aref this rocket's reference area, m²
 * @returns {{m:number[], cp:number[], cna:number[], k:number}|null}
 */
function stabCurveFor(D, aref) {
  const c = D.cdCurve,
    n = c && Array.isArray(c.m) ? c.m.length : 0;
  if (!c || c.stab !== true || n < 2 || !Array.isArray(c.cp) || !Array.isArray(c.cna)) return null;
  if (c.cp.length !== n || c.cna.length !== n) return null;
  return { m: c.m, cp: c.cp, cna: c.cna, k: c.refD > 0 && aref > 0 ? (Math.PI * c.refD * c.refD) / 4 / aref : 1 };
}
/**
 * The chart above: pressure drag over (t/c)^(5/3) at a similarity Mach parameter and slenderness.
 * @param {number} xi (M² − 1)/(t/c)^(2/3); held at the chart's last value past 1
 * @param {number} as aspect ratio × (t/c)^(1/3); held at 3 past it
 * @returns {number}
 */
function finTransonic(xi, as) {
  if (xi <= FIN_TR_X[0]) return 0;
  const x = Math.min(xi, 1),
    a = Math.min(Math.max(as, 0), 3);
  let i = 1,
    j = 1;
  while (i < FIN_TR_X.length - 1 && FIN_TR_X[i] < x) i++;
  while (j < FIN_TR_A.length - 1 && FIN_TR_A[j] < a) j++;
  const u = (x - FIN_TR_X[i - 1]) / (FIN_TR_X[i] - FIN_TR_X[i - 1]),
    w = (a - FIN_TR_A[j - 1]) / (FIN_TR_A[j] - FIN_TR_A[j - 1]);
  return mix(mix(FIN_TR[j - 1][i - 1], FIN_TR[j - 1][i], u), mix(FIN_TR[j][i - 1], FIN_TR[j][i], u), w);
}
/**
 * Base drag coefficient on the base area at Mach M (Fleeman's correlation). Kept for protuberances in crossflow
 * (rail buttons); the rocket's own base uses the TR R-100 and TN 3819 curves below.
 * @param {number} M Mach number
 * @returns {number}
 */
const fleemanBase = (M) => (M < 1 ? 0.12 + 0.13 * M * M : 0.25 / M);
/* ---------- base pressure: NACA TN 3819 (Love, 1957); the body below Mach 2 from TR R-100 (R100_BODY, further down) ----------
   Body base (no fins, no boattail): the "basic curve of present analysis" of fig. 18, digitized, as −Cp,base.
   Blunt fin trailing edges (two-dimensional bases): fig. 5, the estimate from Pr + 0.06 that matches the experimental
   compilations. Below Mach 1 the report has no data, so Fleeman's subsonic 0.12 + 0.13M² is kept, blended into the
   TN 3819 curves between Mach 0.95 and 1.2.
   Boattails: the report's method, the effective two-dimensional expansion angle at the base δe (taken here from the
   fig. 18 curve by Prandtl–Meyer) reduced by K·β, K = 0.85 + 0.15·h/D, conditions ahead of the base taken as free
   stream (the report's Mo ≈ M∞ form).
   Fins near the base: the free-flight finned-model increment of fig. 35 (t/c = 0.10, unswept, 4 fins, trailing edges at
   the base, exposed span 1.25 body diameters), scaled to other fins by thickness (fig. 33: increment ∝ (t/c)^0.8), sweep
   (cos²Λ on t/c, which with the span ratio reproduces the RM-10 increments of fig. 34 within 0.004), fin count (N/4)
   and span, and faded as the trailing edges move ahead of the base (fig. 32: the region of influence reaches about
   one chord at Mach 1.5 and two at Mach 2, growing with Mach number). Past Mach 3 the increment shrinks in proportion
   to the body-alone base suction (the report: fin effects lessen as Mach number rises).
   Ported from the Wind Tunnel tool (v2.1), where these were checked against RM A53D02 (mean error 17.0% → 14.4%). */
const TN3819_BODY = [
  [1.0, 0.186],
  [1.2, 0.185],
  [1.4, 0.179],
  [1.6, 0.171],
  [1.8, 0.16],
  [2.0, 0.1485],
  [2.2, 0.1375],
  [2.4, 0.125],
  [2.6, 0.115],
  [2.8, 0.106],
  [3.0, 0.098],
  [3.2, 0.091],
  [3.4, 0.0827],
  [3.6, 0.076],
  [3.8, 0.07],
  [4.0, 0.0657],
  [4.4, 0.0577],
  [4.8, 0.05],
  [5.0, 0.0463],
  [5.4, 0.041],
  [5.8, 0.037],
  [6.0, 0.035],
  [7.0, 0.027],
  [8.0, 0.022],
];
// a square two-dimensional base; below about Mach 1.15 the curve is the report's own estimate, not a measurement
const TN3819_2D = [
  [1.0, 0.5],
  [1.2, 0.45],
  [1.4, 0.364],
  [1.6, 0.318],
  [1.8, 0.274],
  [2.0, 0.226],
  [2.2, 0.2],
  [2.4, 0.172],
  [2.6, 0.148],
  [2.8, 0.13],
  [3.0, 0.116],
  [3.4, 0.088],
  [4.0, 0.065],
];
/* What four fins with airfoil sections add (t/c = 0.10, unswept, trailing edges at the base): to Mach 2, fig. 35's
   free-flight curve with fins (0.284, 0.275, 0.267, 0.2655, 0.2365, 0.190 at Mach 1.1, 1.2, 1.4, 1.6, 1.8, 2.0; about 0.295
   at Mach 1 by eye, NACA TN 2360) less R100_BODY, the curve they are added to. Until build 355 it was less TN 3819's own
   estimate of the body alone, which is lower, so the two together had up to 0.02 more suction than the flight. Above
   Mach 2 the two body curves are one. The flight curve ends near Mach 2.6; the Mach 3 value is an extension. */
const TN3819_FIN = [
  [1.0, 0.092],
  [1.1, 0.081],
  [1.2, 0.078],
  [1.3, 0.08],
  [1.4, 0.082],
  [1.5, 0.086],
  [1.6, 0.092],
  [1.7, 0.094],
  [1.8, 0.075],
  [2.0, 0.041],
  [2.2, 0.033],
  [2.4, 0.027],
  [2.6, 0.017],
  [3.0, 0.018],
];
/* The body's base pressure, as −Cp,base: NASA TR R-100 (Stoney, 1961), fig. 3, the
   three-dimensional curve for a cylindrical afterbody with a turbulent boundary layer, from free-flight
   measurements, Mach 0.5 to 2. The Missile DATCOM final report (section 3.1.1.8) takes cylinder base drag from this
   report. The figure draws a band (the scatter of the flight data); these are its middle, digitized: nearly level
   at 0.136 below Mach 0.9, a sharp rise through Mach 1 to a peak of 0.214 at Mach 1.05, then falling to meet
   TN 3819's curve at Mach 2, which carries on above. The band is about ±0.013 wide below Mach 1 and ±0.025 at the
   peak, and the report warns the curve is least sure at subsonic speeds. Below Mach 0.5, where the figure stops,
   its Mach 0.5 value is held. */
const R100_BODY = [
  [0.5, 0.136],
  [0.8, 0.135],
  [0.9, 0.137],
  [0.95, 0.147],
  [0.975, 0.165],
  [1.0, 0.2025],
  [1.05, 0.214],
  [1.1, 0.203],
  [1.15, 0.199],
  [1.2, 0.197],
  [1.25, 0.192],
  [1.5, 0.18],
  [1.75, 0.165],
  [2.0, 0.1495],
  ...TN3819_BODY.filter((p) => p[0] > 2.1),
];
/**
 * Weight of the TN 3819 (supersonic) base pressures against Fleeman's subsonic correlation: 0 below Mach 0.95, 1 above 1.2.
 * @param {number} M
 * @returns {number}
 */
const tn3819W = (M) => smooth01((M - 0.95) / 0.25);
/**
 * −Cp at the base of a body without fins or boattail, on the base area: TR R-100's flight-measured curve
 * (R100_BODY), limited to 95% of vacuum.
 * @param {number} M Mach number
 * @returns {number}
 */
function baseCpBody(M) {
  return Math.min(tblAt(R100_BODY, M), 0.95 / (0.7 * Math.max(M, 1) ** 2));
}
/**
 * Weight of TN 3819's two-dimensional base pressure at a fin's square or rounded trailing edge: 0 below Mach 0.95, 1 from
 * Mach 1, where that curve starts. Square edges measured in flight are there by Mach 1: NACA RM L50E19a (figure 6) has
 * −0.6 at Mach 0.95, −0.82 at 0.98, −0.78 at 1.0 and −0.48 at 1.2, and the four wings of NACA TN 3550, their edges
 * compared with the sharp one's, about −0.4 to −0.5 at Mach 1 to 1.1. Until build 355 it came in as slowly as the body's
 * (1 at Mach 1.2), which left 0.28 at Mach 1.
 * @param {number} M
 * @returns {number}
 */
const edge2DW = (M) => smooth01((M - 0.95) / 0.05);
/**
 * −Cp at a blunt two-dimensional base (a square or rounded fin trailing edge), on its frontal area.
 * @param {number} M Mach number
 * @param {function(number): number} [weight] how much of TN 3819's curve counts at M: edge2DW for a trailing edge
 * @returns {number}
 */
function baseCp2D(M, weight = tn3819W) {
  const sub = 0.12 + 0.13 * Math.min(M, 1) * Math.min(M, 1),
    w = weight(M);
  if (w <= 0) return sub;
  const m = Math.max(M, 1),
    vac = 1 / (0.7 * m * m),
    // past the two-dimensional data (Mach 4): TN 3819's body curve, limited to 95% of vacuum, or 0.73 of vacuum if less
    sup = m <= 4 ? tblAt(TN3819_2D, m) : Math.min(0.73 * vac, Math.min(tblAt(TN3819_BODY, m), 0.95 / (0.7 * m ** 2)));
  return sub * (1 - w) + Math.min(sup, 0.95 * vac) * w;
}
/**
 * −Cp over the rocket's own base: the body curve (TR R-100), corrected for a boattail ending at the base, plus the
 * fins' added suction above Mach 1 (TN 3819), limited to 95% of vacuum.
 * @param {{attT:number, hD:number, btN:number, rF:number, fins:{g:number, xc:number}[]}} B base geometry from aero(): the attached share of
 *   a boattail ending at the base, base over the diameter the boattail starts from, and each fin set's base-influence terms
 *   (tn3819FinTerm)
 * @param {number} M Mach number
 * @returns {number}
 */
function baseCpRocket(B, M) {
  const w = tn3819W(M),
    sub = baseCpBody(M);
  /* The boattail rule: the body curve's pressure times base radius / maximum radius, at every speed. TR R-100's
     equation 1 for a conical afterbody takes the cylinder's base drag times (base radius / maximum radius)³: on the
     base's own area, the body curve's pressure times that ratio. "A purely empirical approximation for the effect of
     base diameter ratio on the base pressure", from flight data on bodies with afterbodies: on the RM-10 (base 0.6 of
     the maximum) it gives 0.12 at Mach 1.2, where TN 3320 measured about 0.11 in flight. Below Mach 1 that is also
     the form of Hoerner's base drag rule, (base diameter / diameter)³; TR R-100 warns it can still be too high there
     (boattailed bases can read above free-stream pressure). Only the attached share of a steep tail cone counts. */
  /* A curved tail turns the flow in more steeply at the base than a cone between the same ends, and its base pressure is
     higher: NACA RM L51F29 (Katz and Stoney, 1951) flew five parabolic tails that all close to 0.437 of the diameter, and
     the base pressure coefficient at Mach 1.2 went from −0.096 to 0 as the slope at the base went from 3.3° to 8.8°. The
     diameter ratio is raised to the slope at the base over the tail's mean slope (btN: 1 for a cone, 2 for a parabola). No
     constant is fitted, but the form was chosen with that report in view. The base drag of its bodies is 0.001 to 0.011
     off (0.002 to 0.017 without), RM E51C06's 0.004 (0.010), the RM-10's 0.011 (0.008: too little above Mach 1.8). */
  const btK = B && B.attT > 0 ? 1 - B.attT * (1 - Math.min(Math.max(B.hD, 0), 1) ** B.btN) : 1;
  if (w <= 0 || !B) return w <= 0 ? sub * btK : baseCpBody(M);
  const m = Math.max(M, 1),
    q = 0.7 * m * m;
  let cp = tblAt(R100_BODY, m);
  cp *= btK;
  let fin = 0;
  const ref = m <= 3 ? tblAt(TN3819_FIN, m) : (tblAt(TN3819_FIN, 3) * tblAt(TN3819_BODY, m)) / tblAt(TN3819_BODY, 3),
    reach = Math.min(Math.max(1 + 2 * (m - 1.5), 1), 3);
  for (const f of B.fins) {
    const fx = f.xc <= 0 ? 1 : Math.max(0, 1 - f.xc / reach) ** 2;
    fin += ref * f.g * fx;
  }
  const sup = Math.min(cp + fin, 0.95 / q);
  return sub * btK * (1 - w) + sup * w;
}
/**
 * The base-pressure terms of one fin set for baseCpRocket (TN 3819, figs. 32–35).
 * @param {object} f fin set (from aero()): n, s (span), t (thickness), mac, cosL, a (root chord), xLead
 * @param {number} L rocket length, m
 * @param {number} dBody body diameter at the fins, m
 * @returns {{g:number, xc:number}} size factor, and how far the trailing edges sit ahead of the base in root chords
 */
function tn3819FinTerm(f, L, dBody) {
  /* Only fins whose sections close toward the trailing edge. TN 3819's data (and NACA TN 2360's, Spahr and Dickey,
     1951) are for circular-arc fins, and TN 2360 traces the added suction to the airfoil's own pressure field (the
     expansion over its rear) reaching the base: twice as much for a 10% section as for a 5% one. A flat-sided fin
     with a square or rounded trailing edge has no such field, and NACA RM L52E06 (Hart, 1952) measured that four flat
     45° fins with square trailing edges at the base LOWER the base drag of the body they sit on (0.038 less below Mach
     1, 0.026 at 1.05, 0.019 at 1.1; the authors: low-momentum air from the fin–body junctions drawn in behind the
     base). Until build 350 such fins took the term too, 0.014 too much drag at Mach 1.3 on that rocket. */
  const flatTE = f.edgeTE || (f.edge === "square" || f.edge === "rounded" ? f.edge : "") || "";
  if (flatTE === "square" || flatTE === "rounded") return { g: 0, xc: (L - (f.xLead + f.a)) / Math.max(f.a, 1e-6) };
  const tc = f.mac > 0 ? f.t / f.mac : 0,
    gt = Math.pow(Math.max((tc * f.cosL * f.cosL) / 0.1, 0), 0.8),
    gs = Math.min(f.s / (1.25 * Math.max(dBody, 1e-6)), 1.5);
  return { g: gt * (f.n / 4) * gs, xc: (L - (f.xLead + f.a)) / Math.max(f.a, 1e-6) };
}
/**
 * Smoothstep: 0 below 0, 1 above 1, an S-curve between. Used to blend models across a range.
 */
export const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/**
 * The share of the flow that has left a boattail on the rocket's own body: none up to a 15° half-angle, all of it
 * past 25°, blended between. TR R-100 checked its afterbody equation against flight data for slopes up to 15°, and
 * the Arcas model's 15° boattail (NASA TN D-4013) keeps its base at or above free-stream pressure below Mach 0.95,
 * which a separated tail cone could not. The drag model and the Wind Tunnel's flow picture both use this one rule.
 * @param {number} deg the boattail's half-angle, degrees
 * @returns {number} 0 (attached) to 1 (separated)
 */
export const boattailSeparated = (deg) => smooth01((deg - 15) / 10);
/* ---------- a boattail's pressure drag ----------
   Above Mach 1.05: linearized supersonic flow over the boattail's own outline behind a cylinder, by von Kármán and
   Moore's stepwise method (sources on the axis, each starting where its Mach cone meets the surface at one station,
   its strength set so the flow follows the surface at the next). Each station's pressure is then taken as the
   two-dimensional turn that linear theory would need for it, and that turn is expanded exactly (Prandtl–Meyer) in
   place of linear theory's 2δ/β, which is too much suction for a large turn. No constant is fitted. It agrees with
   Jack's second-order theory (NACA TN 2972, the theory TR R-100's equation 1 was written to approximate: 0.018,
   0.057 and 0.094 for 3°, 7° and 11° boattails at Mach 1.5 and an area ratio of 0.6; this gives 0.018, 0.056 and
   0.096) and with 76 measurements from seven reports (mean error 0.009 on the body's cross-section, equation 1's
   0.018, all of it too little): NASA TM X-1960's 3° to 15° cones at Mach 1.22 and 1.32 (0.005), NACA RM
   L56K22's 3° to 8° cones (0.010), RM L54C16 (0.009), MIL-HDBK-762 figure 5-144 at Mach 2.5 and 3.5 (0.003), and
   two curved boattails: RM E51C06's at Mach 1.79 and 1.99 (0.062 and
   0.057; measured 0.064 and 0.057; equation 1 0.038 and 0.034) and RM L51L03's from Mach 1.2 to 1.6 (within 0.011).
   A short boattail keeps nearly the two-dimensional suction of its corner, which equation 1's factor for the base's
   size missed; a long one recovers towards the free stream. One report disagrees: RM A57I09's 6° boattail two
   diameters long has 0.099 at Mach 1.2 and 0.133 at Mach 1.05, this gives 0.069.
   Below Mach 1: the Mach 1.05 value times g(M) = 0.15 + 0.85·((M − 0.75)/0.25)³ (0.15 below Mach 0.75). Fitted to
   RM A57I09's measured pressure drag from Mach 0.6 to 0.975 and NASA TN D-4821's 3°, 5° and 10° boattails with
   their bases from Mach 0.4 to 0.9; each report left out of the fit in turn is predicted within 0.008 (TN D-4821)
   and 0.022 (RM A57I09, whose peak at Mach 1.025 is not reached). Not explained: TN D-4821's 10° boattails at Mach
   0.9 (0.03 to 0.04 more than this), and RM L56K22's bases behind its boattails near Mach 1 (lower than the base
   rule by 0.03 to 0.06 of drag; that rig's sting ran through a nozzle).
   Only the attached share of a tail cone steeper than 15° counts (boattailSeparated). */
const BT_M = [
    1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10,
  ],
  BT_SUB = 0.15,
  BT_RISE_M = 0.75,
  BT_N = 80;
/** Prandtl–Meyer angle (rad) at Mach M ≥ 1. */
const pmAngle = (M) => {
  const b = Math.sqrt(Math.max(M * M - 1, 0));
  return Math.sqrt(6) * Math.atan(b / Math.sqrt(6)) - Math.atan(b);
};
/** Mach number for a Prandtl–Meyer angle (rad). */
function pmMach(nu) {
  let lo = 1,
    hi = 60;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (pmAngle(mid) < nu) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
/**
 * Pressure drag of a boattail at Mach M, on the cross-section it starts from: behind an endless cylinder, or with the
 * whole body from the nose tip worked through first.
 * @param {(x:number)=>number} rOf radius at distance x from the boattail's start, m
 * @param {number} len its length, m
 * @param {number} M Mach number (above 1)
 * @param {number} [ahead] length of body ahead to work through, m (rOf then takes negative x too); 0 for an endless tube
 * @returns {number}
 */
function boattailWave(rOf, len, M, ahead = 0) {
  const be = Math.sqrt(M * M - 1),
    nu0 = pmAngle(M),
    q = 0.7 * M * M,
    p0 = Math.pow(1 + 0.2 * M * M, 3.5),
    xi = [],
    k = [],
    r1 = Math.max(rOf(0), 1e-9),
    nA = ahead > 0 ? Math.min(Math.ceil((ahead / r1) * 10), 200) : 0;
  let drag = 0,
    cpPrev = 0,
    rPrev = Math.max(rOf(-ahead), 1e-9 * r1);
  for (let j = 1; j <= nA + BT_N; j++) {
    const x0 = j <= nA ? -ahead + (ahead * (j - 1)) / nA : (len * (j - 1 - nA)) / BT_N,
      x = j <= nA ? -ahead + (ahead * j) / nA : (len * (j - nA)) / BT_N,
      r = Math.max(rOf(x), 1e-9 * r1);
    xi.push(x0 - be * rPrev);
    let v = 0;
    for (let i = 0; i < k.length; i++) {
      const z = (x - xi[i]) / (be * r);
      if (z > 1) v += be * k[i] * Math.sqrt(z * z - 1);
    }
    const zn = (x - xi[j - 1]) / (be * r);
    k.push(zn > 1 ? ((r - rPrev) / (x - x0) - v) / (be * Math.sqrt(zn * zn - 1)) : 0);
    let u = 0,
      w = 0;
    for (let i = 0; i < k.length; i++) {
      const z = (x - xi[i]) / (be * r);
      if (z > 1) {
        u -= k[i] * Math.acosh(z);
        w += be * k[i] * Math.sqrt(z * z - 1);
      }
    }
    // linear theory's pressure as a two-dimensional turn, expanded (or compressed) exactly from the free stream
    const lin = -2 * u - w * w,
      nu = nu0 - (lin * be) / 2;
    let cp = lin;
    if (nu > 0) {
      const M2 = pmMach(Math.min(nu, 2.2));
      cp = (p0 * Math.pow(1 + 0.2 * M2 * M2, -3.5) - 1) / q;
    }
    // near the axis of an afterbody that closes to a point linear theory's recompression has no limit; the rise is
    // held to the free stream's own pressure (it matters only on such afterbodies above Mach 3, where nothing is measured)
    cp = Math.min(cp, 1 / q);
    if (j > nA) drag -= (j === nA + 1 ? cp : (cp + cpPrev) / 2) * (rPrev * rPrev - r * r);
    cpPrev = cp;
    rPrev = r;
  }
  return Math.max(drag / (r1 * r1), 0);
}
/**
 * A boattail's pressure drag at each Mach number of BT_M, for aero() (the outline is fixed, so it is worked once).
 * Close behind a nose the air is still below free-stream pressure, and that pulls on the tail too: `alone` is the tail
 * behind an endless tube, `all` the tail with its nose and tube ahead of it. Only for a nose and tubes of the tail's own
 * diameter; faded out from 6 to 8 diameters of tube, where the two agree.
 * `corner` is how much of a corner the tail starts with: its slope there over its mean slope, 1 for a cone and 0 for a
 * curved tail that leaves the tube smoothly.
 * @param {object} sg the body's last segment (a shrinking transition)
 * @param {object[]} segs all of the body's segments, nose first
 * @returns {{alone:number[], all:number[], corner:number}}
 */
function boattailTable(sg, segs) {
  const alone = BT_M.map((M) => boattailWave((x) => segR(sg, x), sg.len, M)),
    ahead = segs.slice(0, segs.indexOf(sg)),
    nose = ahead[0],
    tube = ahead.slice(1).reduce((a, s) => a + s.len, 0),
    plain =
      nose &&
      nose.kind === "nose" &&
      Math.abs(nose.r2 - sg.r1) < 0.01 * sg.r1 &&
      ahead.slice(1).every((s) => s.kind === "tube" && Math.abs(s.r1 - sg.r1) < 0.01 * sg.r1);
  const near = 1 - smooth01((tube / (2 * sg.r1) - 6) / 2); // of no account 6 to 8 diameters behind the nose
  const corner = Math.min(Math.max((sg.r1 - segR(sg, 0.02 * sg.len)) / (0.02 * (sg.r1 - sg.r2)), 0), 1);
  if (!plain || near <= 0) return { alone, all: alone, corner };
  const L = nose.len + tube,
    rOf = (x) => (x >= 0 ? segR(sg, x) : x >= -tube ? sg.r1 : segR(nose, x + L));
  return {
    alone,
    corner,
    all: BT_M.map((M, i) => alone[i] + near * Math.max(boattailWave(rOf, sg.len, M, L) - alone[i], 0)),
  };
}
/**
 * A boattail's pressure drag coefficient on the cross-section it starts from, at any Mach number.
 * Below Mach 1.05 it is a share of the Mach 1.05 value. A cone's corner chokes the air early, so its share climbs from
 * Mach 0.75; without a corner the drag stays low to Mach 0.9 and then climbs to Mach 1.05 (the shares measured on RM
 * A57I09's S-shaped tail; RM L51L03's parabolic one, not used to set it, is met within 0.01 but for 0.02 at Mach 0.95).
 * @param {number[]} tab `alone` or `all` from boattailTable
 * @param {number} M Mach number
 * @param {number} [corner] from boattailTable
 * @returns {number}
 */
function boattailCd(tab, M, corner = 1) {
  const top = BT_M.length - 1;
  if (M >= BT_M[top]) return tab[top] * (BT_M[top] / M) ** 2; // past the table: with the vacuum limit, 1/M²
  let c = tab[0];
  if (M > BT_M[0]) {
    let i = 1;
    while (i < top && BT_M[i] < M) i++;
    c = tab[i - 1] + ((tab[i] - tab[i - 1]) * (M - BT_M[i - 1])) / (BT_M[i] - BT_M[i - 1]);
  }
  if (M >= BT_M[0]) return c;
  const cone = M >= 1 ? 1 : Math.pow(Math.min(Math.max((M - BT_RISE_M) / (1 - BT_RISE_M), 0), 1), 3),
    smooth = smooth01((M - 0.9) / 0.15);
  return c * (BT_SUB + (1 - BT_SUB) * (corner * cone + (1 - corner) * smooth));
}
/**
 * A boattail's pressure drag coefficient with the nose's low pressure acting on it (see boattailTable). The part the nose
 * adds is held at its Mach 1.2 value down to Mach 1, where linear theory's own reach grows without limit, and is gone at
 * Mach 0.95: SU2 runs of whole bodies have it by Mach 1 to 1.05 and none below 0.95.
 * @param {{alone:number[], all:number[], corner:number}} t from boattailTable
 * @param {number} M Mach number
 * @returns {number}
 */
const boattailBoth = (t, M) =>
  boattailCd(t.alone, M, t.corner) +
  Math.max(boattailCd(t.all, Math.max(M, 1.2)) - boattailCd(t.alone, Math.max(M, 1.2)), 0) *
    smooth01((M - 0.95) / 0.05);
/**
 * Transonic blend weight: 0 below Mach 0.8, rising smoothly to 1 at Mach 1.
 */
const transonic = (M) => smooth01((M - 0.8) / 0.2); // 0 below Mach 0.8, 1 at Mach 1
/**
 * Supersonic wave drag of a cone (Bonney's correlation, as given by Fleeman).
 * @param {number} M Mach number
 * @param {number} sig cone half-angle, rad
 * @returns {number} drag coefficient on the cone's base area
 */
function bonneyCd(M, sig) {
  // cone wave drag, sig = half-angle in radians
  const d = (sig * 180) / Math.PI;
  return (0.083 + 0.096 / (M * M)) * Math.pow(d / 10, 1.69);
}
/* ---------- a flare behind a tube ----------
   A widening section behind a tube is not a cone standing alone: the air first turns as it would along a flat ramp,
   whose pressure is two to four times a cone's, and only relaxes towards the cone's along a flare that is long beside
   the tube. Its drag here is the cone's plus a share W of what a ramp of its angle has over the cone:
     W = 1 / (1 + 0.44·x^0.46/k²),  x = flare length/(β·tube radius),  k = tube radius/flare's end radius,
   1 for a thin flare (k near 1) and 0 for one that starts from a point. The ramp is exact oblique-shock theory. W was
   fitted to 193 solutions of the exact flow (a marching solver that has cones within 0.1% of Taylor and Maccoll's
   theory; angles 2.5° to 25°, k 0.15 to 0.95, Mach 1.5 to 6): 4% mean error, 5% on points left out of the fit, against
   25% for the cone alone. The same solver, given the shape of NASA TM X-653's sharp-nosed model, has its 20° flare
   within 5% of the measured 0.39, 0.33 and 0.26 at Mach 1.97, 2.94 and 4.05.
   Those solutions stop where the shock leaves the corner. From 0.1 above that Mach number, or from Mach 1.5, the
   excess is taken down in a straight line to none at Mach 1. That is a choice, not theory: TM X-653's 10° flare has
   about a third of it left at Mach 1.2.
   Left out: a nose close ahead lowers the flare's pressure (by a seventh behind 2 diameters of tube).
   (tools/flare-drag has the solver, its results and the fit.) */
/**
 * Pressure coefficient on a flat ramp behind an attached oblique shock.
 * @param {number} M Mach number
 * @param {number} sig ramp angle, rad
 * @returns {number|null} null where the shock is detached
 */
function rampCp(M, sig) {
  const turn = (b) =>
    Math.atan(((2 / Math.tan(b)) * ((M * Math.sin(b)) ** 2 - 1)) / (M * M * (1.4 + Math.cos(2 * b)) + 2));
  // the largest turn, then the weak shock below it
  let a = Math.asin(1 / M),
    c = Math.PI / 2;
  const lo0 = a;
  for (let i = 0; i < 40; i++) {
    const m1 = a + (c - a) / 3,
      m2 = c - (c - a) / 3;
    if (turn(m1) < turn(m2)) a = m1;
    else c = m2;
  }
  let hi = (a + c) / 2,
    lo = lo0;
  if (turn(hi) < sig) return null;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (turn(m) < sig) lo = m;
    else hi = m;
  }
  return (4 / (2.4 * M * M)) * ((M * Math.sin(hi)) ** 2 - 1);
}
/**
 * What a flare behind a tube has over a lone cone of its angle (see the note above), for aero().
 * @param {number} sig mean angle, rad
 * @param {number} k the tube's radius over the flare's end radius
 * @returns {{m0:number, ex:number[]}|null} the excess at each of FLARE_M, from m0 up; null for a shock that never attaches
 */
const FLARE_M = [1.5, 1.6, 1.75, 2, 2.25, 2.5, 3, 3.5, 4, 5, 6];
function flareExcess(sig, k) {
  let m = 1.001,
    hi = 6;
  if (rampCp(hi, sig) == null) return null;
  while (hi - m > 1e-3) {
    const mid = (m + hi) / 2;
    if (rampCp(mid, sig) == null) m = mid;
    else hi = mid;
  }
  const m0 = Math.min(Math.max(hi + 0.1, FLARE_M[0]), 6),
    at = (M) => {
      const x = (1 / k - 1) / (Math.sqrt(M * M - 1) * Math.tan(sig));
      return Math.max(rampCp(M, sig) - bonneyCd(M, sig), 0) / (1 + (0.44 * Math.pow(x, 0.46)) / (k * k));
    };
  return { m0, ex: FLARE_M.map((M) => at(Math.max(M, m0))) };
}
/**
 * The excess at one Mach number.
 * @param {{m0:number, ex:number[]}} fl from flareExcess
 * @param {number} M Mach number
 * @returns {number}
 */
function flareExcessAt(fl, M) {
  if (M <= 1) return 0;
  const m = Math.min(Math.max(M, fl.m0), 6);
  let i = 1;
  while (i < FLARE_M.length - 1 && FLARE_M[i] < m) i++;
  const e = mix(fl.ex[i - 1], fl.ex[i], (m - FLARE_M[i - 1]) / (FLARE_M[i] - FLARE_M[i - 1]));
  return M < fl.m0 ? (e * (M - 1)) / (fl.m0 - 1) : e;
}
/* Nose pressure drag measured in free flight and wind tunnels, digitized from NASA TR R-100 (Stoney, 1961), fig. 12(a)
   for fineness-ratio-3 noses (CD based on base area) and fig. 12(b) for blunt noses and Mach numbers above 2.
   Other fineness ratios are scaled with fig. 11 (nose drag at Mach 1.4 against nose fineness): the report treats the
   effects of shape and fineness separately. Points are [Mach, CD]. A tangent ogive of fineness 3 is within 1–2% of the
   full parabola's profile, so ogives use that curve, blended toward the cone as the ogive becomes a secant ogive. */
const NOSE_TR100 = {
  cone: [
    [0.8, 0.02],
    [0.9, 0.028],
    [0.95, 0.045],
    [1.0, 0.1],
    [1.04, 0.142],
    [1.08, 0.16],
    [1.15, 0.15],
    [1.24, 0.134],
    [1.44, 0.118],
    [1.7, 0.108],
    [2.0, 0.101],
  ],
  x34: [
    [0.85, 0],
    [0.9, 0.01],
    [0.95, 0.04],
    [1.0, 0.1],
    [1.05, 0.12],
    [1.2, 0.108],
    [1.44, 0.097],
    [1.8, 0.088],
    [2.0, 0.085],
    [2.8, 0.08],
    [3.6, 0.075],
  ],
  x12: [
    [0.9, 0],
    [0.93, 0.005],
    [0.985, 0.04],
    [1.02, 0.06],
    [1.08, 0.057],
    [1.2, 0.082],
    [1.25, 0.093],
    [1.6, 0.093],
    [2.0, 0.091],
  ],
  x14: [
    [0.9, 0],
    [1.0, 0.04],
    [1.1, 0.1],
    [1.2, 0.14],
    [1.4, 0.17],
    [1.6, 0.19],
    [2.0, 0.215],
    [2.4, 0.233],
    [2.8, 0.245],
    [3.2, 0.25],
    [3.6, 0.25],
  ],
  par: [
    [0.85, 0],
    [0.95, 0.024],
    [1.0, 0.067],
    [1.04, 0.091],
    [1.1, 0.112],
    [1.2, 0.12],
    [1.4, 0.111],
    [1.8, 0.106],
    [2.0, 0.106],
  ],
  par34: [
    [0.85, 0],
    [0.9, 0.01],
    [0.95, 0.046],
    [1.0, 0.098],
    [1.06, 0.126],
    [1.2, 0.11],
    [1.4, 0.089],
    [2.0, 0.087],
  ],
  par12: [
    [0.85, 0],
    [0.9, 0.012],
    [0.95, 0.05],
    [1.0, 0.095],
    [1.05, 0.11],
    [1.1, 0.112],
    [1.2, 0.11],
    [1.4, 0.092],
    [2.0, 0.088],
  ],
  vk: [
    [0.9, 0],
    [0.96, 0.002],
    [1.0, 0.021],
    [1.05, 0.063],
    [1.09, 0.072],
    [1.25, 0.075],
    [1.44, 0.087],
    [1.64, 0.088],
    [2.0, 0.077],
    [2.8, 0.073],
    [3.6, 0.07],
  ],
  lvh: [
    [0.9, 0],
    [0.96, 0.002],
    [1.0, 0.021],
    [1.05, 0.063],
    [1.08, 0.079],
    [1.25, 0.099],
    [1.44, 0.11],
    [2.0, 0.109],
    [2.8, 0.104],
    [3.6, 0.099],
  ],
  ell: [
    [0.9, 0],
    [1.0, 0.03],
    [1.1, 0.08],
    [1.2, 0.12],
    [1.3, 0.138],
    [1.6, 0.152],
    [2.0, 0.156],
    [2.8, 0.16],
    [3.6, 0.16],
  ],
};
/**
 * NASA TR R-100 fig. 11: nose pressure drag at Mach 1.4 against nose fineness (length/diameter), as
 * [fineness, CD]; finenessScale() normalizes it to fineness 3.
 */
const NOSE_FINENESS = [
  [1, 0.5],
  [1.5, 0.36],
  [2, 0.215],
  [2.5, 0.15],
  [3, 0.108],
  [4, 0.068],
  [5, 0.047],
  [6, 0.036],
  [7, 0.029],
  [8, 0.024],
  [9, 0.021],
];
/**
 * Linear interpolation in a sorted [x, y] table, flat beyond its ends.
 * @param {number[][]} pts table rows [x, y]
 * @param {number} x
 * @returns {number}
 */
function tblAt(pts, x) {
  // linear interpolation, flat beyond the ends; past the last Mach point sharp shapes follow the x^3/4 trend
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1],
        [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  return pts[pts.length - 1][1];
}
/**
 * Nose pressure drag at a fineness ratio, relative to fineness 3 (NASA TR R-100 fig. 11, log–log
 * interpolation; beyond fineness 9 it falls as fineness^-1.5).
 * @param {number} f nose length / diameter
 * @returns {number} multiplier on a fineness-3 drag value
 */
function finenessScale(f) {
  const P = NOSE_FINENESS;
  f = Math.max(f, 1);
  if (f >= 9) return (P[P.length - 1][1] * Math.pow(f / 9, -1.5)) / 0.108;
  for (let i = 1; i < P.length; i++)
    if (f <= P[i][0]) {
      const [x0, y0] = P[i - 1],
        [x1, y1] = P[i];
      return (
        Math.exp(
          Math.log(y0) + ((Math.log(y1) - Math.log(y0)) * (Math.log(f) - Math.log(x0))) / (Math.log(x1) - Math.log(x0)),
        ) / 0.108
      );
    }
  return 1;
}
/**
 * A fineness-3 nose's pressure drag from the NOSE_TR100 curves, extended past the last measured Mach number
 * (cones by Bonney's correlation, other shapes by the trend of a similar measured shape).
 * @param {string} name curve name in NOSE_TR100
 * @param {number} M Mach number
 * @returns {number} CD on the base area
 */
function curveCd(name, M) {
  // fineness-3 curve, extended past its last Mach point
  const pts = NOSE_TR100[name],
    last = pts[pts.length - 1][0];
  if (M <= last) return tblAt(pts, M);
  const end = pts[pts.length - 1][1];
  if (name === "cone") return (end * bonneyCd(M, Math.atan(1 / 6))) / bonneyCd(last, Math.atan(1 / 6));
  if (name === "vk" || name === "lvh" || name === "ell" || name === "x14" || name === "x34")
    return name === "ell" || name === "x14" ? end : (end * tblAt(NOSE_TR100.vk, M)) / tblAt(NOSE_TR100.vk, last);
  return (end * tblAt(NOSE_TR100.x34, M)) / tblAt(NOSE_TR100.x34, last);
}
/**
 * Linear blend of a and b: a at w = 0, b at w = 1.
 */
const mix = (a, b, w) => a * (1 - w) + b * w;
/**
 * Pressure drag of a fineness-3 nose of any shape the app supports, interpolated between the measured shapes.
 * @param {string} shape nose shape (see noseR)
 * @param {number} param shape parameter
 * @param {number} M Mach number (the equivalent Mach number of the nose's fineness below Mach 1, mEq in cdParts)
 * @param {number} [scale=1] finenessScale of the nose's fineness ratio
 * @param {number} [Mflat=M] the flight Mach number, for the flat face of a power-series nose below ¼ power
 * @returns {number} CD on the base area, at the nose's own fineness when scale is given
 */
function noseCdTR100(shape, param, M, scale = 1, Mflat = M) {
  /* A power-series nose below ¼ power is on its way to a flat face (power 0 is a cylinder with a flat front), whose
     drag, 0.8 of stagnation pressure, does not depend on how long the "nose" is: only the ¼-power share is scaled
     for fineness. Until build 354 the flat face was scaled too (3.7 times stagnation pressure at fineness 1). */
  if (shape === "power" && Math.min(Math.max(param, 0), 1) < 0.25)
    return mix(0.8 * stagCp(Mflat), curveCd("x14", M) * scale, Math.max(param, 0) / 0.25);
  return noseCdFine3(shape, param, M) * scale;
}
/**
 * The fineness-3 value behind noseCdTR100.
 * @param {string} shape nose shape (see noseR)
 * @param {number} param shape parameter
 * @param {number} M Mach number
 * @returns {number} CD on the base area
 */
function noseCdFine3(shape, param, M) {
  // fineness-3 value for any nose shape the app supports
  switch (shape) {
    case "conical":
      return curveCd("cone", M);
    case "ogive":
      return mix(curveCd("cone", M), curveCd("par", M), Math.min(Math.max(param, 0), 1));
    case "parabolic": {
      const k = Math.min(Math.max(param, 0), 1);
      return k <= 0.5
        ? mix(curveCd("cone", M), curveCd("par12", M), k / 0.5)
        : k <= 0.75
          ? mix(curveCd("par12", M), curveCd("par34", M), (k - 0.5) / 0.25)
          : mix(curveCd("par34", M), curveCd("par", M), (k - 0.75) / 0.25);
    }
    case "power": {
      const p = Math.min(Math.max(param, 0), 1);
      if (p < 0.25) return mix(0.8 * stagCp(M), curveCd("x14", M), p / 0.25); // flat face: 0.8·Cp,stag (fig. 11); see noseCdTR100
      return p <= 0.5
        ? mix(curveCd("x14", M), curveCd("x12", M), (p - 0.25) / 0.25)
        : p <= 0.75
          ? mix(curveCd("x12", M), curveCd("x34", M), (p - 0.5) / 0.25)
          : mix(curveCd("x34", M), curveCd("cone", M), (p - 0.75) / 0.25);
    }
    case "haack":
      return mix(curveCd("vk", M), curveCd("lvh", M), Math.min(Math.max(param, 0) * 3, 1));
    case "ellipsoid":
      return curveCd("ell", M);
  }
  return curveCd("par", M);
}
/* ---------- nose wave drag above Mach 2 ----------
   The pressure along the nose by the second-order shock-expansion method (Syvertson and Dennis, NACA Report 1328),
   started from the exact Taylor–Maccoll cone solution at the tip (NACA Report 1135; flow-picture.js, which the Wind
   Tunnel's picture already uses), summed over the nose's frontal area. For a cone this is the exact cone pressure.
   The Missile DATCOM final report (section 3.1.1.4) chose this method for supersonic body wave drag, and found it
   reads about 20% high below Mach 2 and fails near Mach 1.4, where the flow behind the nose shock goes subsonic; so
   the measured curves (TR R-100) are kept to Mach 2 and this takes over by Mach 2.5. Report 1328
   checks the method for Mach number over nose fineness ratio from about 0.4 to 2; past that it tends to the
   tangent-cone pressures, which is where Newtonian theory also goes.
   A nose's drag coefficient on its own base area depends only on its shape and fineness, so it is worked out once
   per shape on a Mach grid (the cone solutions take a moment) and interpolated. */
const NOSE_SE_M0 = 2,
  NOSE_SE_DM = 0.25,
  NOSE_SE_N = 33; // Mach 2 to 10
const noseSeCache = new Map();
/**
 * A sharp nose's pressure drag coefficient on its base area at Mach 2, 2.25 ... 10, by second-order shock-expansion.
 * @param {string} shape nose shape (noseR)
 * @param {number} param its shape parameter
 * @param {number} fin fineness ratio, length over base diameter
 * @returns {(number|null)[]} null where the shock stands off the tip or the method gives no answer
 */
function noseSeTable(shape, param, fin) {
  const key = `${shape}|${(+param || 0).toFixed(4)}|${fin.toFixed(3)}`;
  if (noseSeCache.has(key)) return noseSeCache.get(key);
  const N = 80,
    L = 2 * fin, // base radius 1
    P = [];
  for (let i = 0; i <= N; i++) {
    const x = (L * i) / N;
    P.push({ x, r: noseR(shape, param, x, 1, L) });
  }
  const rAt = (x) => noseR(shape, param, x, 1, L),
    tab = [];
  for (let j = 0; j < NOSE_SE_N; j++) {
    let cd = null;
    try {
      const bp = bodyPressures(P, NOSE_SE_M0 + j * NOSE_SE_DM);
      if (!bp.detached && bp.cps.length) {
        cd = 0;
        for (const c of bp.cps) cd += c.cp * (rAt(c.x1) ** 2 - rAt(c.x0) ** 2);
        if (!isFinite(cd) || cd <= 0) cd = null;
      }
    } catch (e) {
      cd = null;
    }
    tab.push(cd);
  }
  if (noseSeCache.size > 60) noseSeCache.clear();
  noseSeCache.set(key, tab);
  return tab;
}
/**
 * A sharp nose's pressure drag coefficient on its base area above Mach 2, by second-order shock-expansion.
 * @param {{shape:string, param:number, fin:number}} nose
 * @param {number} M Mach number
 * @returns {number|null} null when the method has no answer there (the caller keeps the measured curves' value)
 */
function noseCdSE(nose, M) {
  const tab = noseSeTable(nose.shape, nose.param, nose.fin),
    x = Math.min(Math.max((M - NOSE_SE_M0) / NOSE_SE_DM, 0), NOSE_SE_N - 1.000001),
    i = Math.floor(x),
    a = tab[i],
    b = tab[i + 1];
  return a == null || b == null ? null : a + (b - a) * (x - i);
}
/**
 * Which CFD nose tables (nose-tables.js) make up a nose shape, as [table, weight]. Weights that add up to less than 1
 * leave the rest to the measured curves: a Haack nose from C = 1/3 to 2/3, a parabolic one from K = 0.775 to 0.5, a
 * power-series one between ½ and ¼, each on its way to a shape that wasn't run.
 * @param {string} shape nose shape (see noseR)
 * @param {number} param shape parameter
 * @returns {(string|number)[][]}
 */
function noseTables(shape, param) {
  const q = Math.min(Math.max(+param || 0, 0), 1);
  switch (shape) {
    case "conical":
      return [["cone", 1]];
    case "ogive":
      return [
        ["ogive", q],
        ["cone", 1 - q],
      ];
    case "parabolic":
      return q >= 0.91
        ? [
            ["parabola", (q - 0.91) / 0.09],
            ["par91", (1 - q) / 0.09],
          ]
        : q >= 0.775
          ? [
              ["par91", (q - 0.775) / 0.135],
              ["par78", (0.91 - q) / 0.135],
            ]
          : [["par78", Math.max((q - 0.5) / 0.275, 0)]];
    case "haack":
      return q <= 1 / 3
        ? [
            ["vk", 1 - 3 * q],
            ["lvh", 3 * q],
          ]
        : [["lvh", Math.max(2 - 3 * q, 0)]];
    case "ellipsoid":
      return [["ell", 1]];
    case "power":
      return q >= 0.75
        ? [
            ["x34", (1 - q) / 0.25],
            ["cone", (q - 0.75) / 0.25],
          ]
        : q >= 0.5
          ? [
              ["x12", (0.75 - q) / 0.25],
              ["x34", (q - 0.5) / 0.25],
            ]
          : [["x12", Math.max((q - 0.25) / 0.25, 0)]];
  }
  return [];
}
/**
 * A nose's pressure drag with the CFD tables in place of the measured curves and shock-expansion where the tables
 * reach: noses 2 to 10 diameters long (parabolic ones to 15) up to Mach 3. It hands back over to them by 1.5 and 13
 * diameters (20) and by Mach 4.
 * @param {{shape:string, param:number, fin:number}} nose
 * @param {number} M Mach number
 * @param {number} cd its drag coefficient without the tables, on its base area
 * @returns {number}
 */
function noseCdCfd(nose, M, cd) {
  const [last, fade] = nose.shape === "parabolic" ? [15, 5] : [10, 3];
  const reach =
    smooth01((nose.fin - 1.5) / 0.5) * (1 - smooth01((nose.fin - last) / fade)) * (M > 3 ? 1 - smooth01(M - 3) : 1);
  if (!(reach > 0)) return cd;
  let out = cd;
  for (const [k, w] of noseTables(nose.shape, nose.param))
    if (w > 0) out += w * reach * (noseTableCd(k, nose.fin, M) - cd);
  return out;
}
/**
 * Flat-plate skin-friction coefficient, with surface roughness and compressibility.
 * @param {number} Re Reynolds number on the surface's own length
 * @param {number} Lc that length, m
 * @param {number} k roughness height, m
 * @param {number} M Mach number
 * @param {string} mode "natural" for natural laminar-to-turbulent transition; otherwise turbulent from the start
 * @param {number} wall the wall's temperature over the air's, Tw/Te, for Van Driest II compressibility
 *   (drag-model.js)
 * @returns {number} Cf on the wetted area
 */
function plateCf(Re, Lc, k, M, mode, wall) {
  // flat-plate skin friction: turbulent (or natural transition), with roughness and compressibility
  // The boundary layer is taken as turbulent from the nose tip: on a real rocket the tip, joints, lugs and paint trip it early.
  // Roughness is measured against the component's own streamwise length (body length, or a fin's mean chord), as in
  // Raymer, Aircraft Design: each surface's boundary layer starts at its own leading edge.
  Re = Math.max(Re, 1e3);
  let smoothCf = 0.455 / Math.pow(Math.log10(Re), 2.58);
  // natural transition (very smooth surfaces): laminar Blasius flow ahead of Re ≈ 5×10⁵, then the Prandtl–Schlichting
  // mixed laminar–turbulent law, Cf = 0.455/(log Re)^2.58 − 1700/Re (Schlichting)
  if (mode === "natural")
    smoothCf = Re < 5e5 ? 1.328 / Math.sqrt(Re) : Math.max(smoothCf - 1700 / Re, 1.328 / Math.sqrt(Re));
  const roughCf = k > 0 && Lc > k ? Math.pow(1.89 + 1.62 * Math.log10(Lc / k), -2.5) : 0;
  // Nikuradse regimes: roughness has no effect below k+ ≈ 5 (hydraulically smooth) and full effect above k+ ≈ 70 (fully rough)
  const kPlus = k * (Re / Lc) * Math.sqrt(smoothCf / 2);
  const w = kPlus > 0 ? smooth01(Math.log(kPlus / 5) / Math.log(70 / 5)) : 0;
  return (smoothCf + w * Math.max(roughCf - smoothCf, 0)) * vanDriestRatio(M, Re, wall);
}
/**
 * Drag coefficient of a long cylinder in crossflow, on its frontal area.
 * @param {number} M Mach number
 * @returns {number}
 */
function cylinderCd(M) {
  // Hoerner's subsonic 1.2 scaled by stagnation pressure;
  // supersonic by modified Newtonian (2/3·Cp,max) plus base pressure, blended over Mach 1.0–1.3
  const sub = (m) => 1.2 * stagCp(Math.min(m, 1)),
    sup = (m) => (2 / 3) * stagCp(m) + fleemanBase(m);
  if (M <= 1) return sub(M);
  const t = smooth01((M - 1) / 0.3);
  return (1 - t) * sub(1) + t * sup(M);
}
/* Rail buttons. Air also spills over the free end of a stub about as tall as it is wide, which below the speed of sound
   takes off more than a third of a long cylinder's drag. Five wind tunnels measured 0.70 to 0.79 on such cylinders
   taller than the wall's boundary layer at low speed (tabulated by Pattenden, University of Southampton thesis), and a 42 mm rocket flown
   from a tower and then with two 1010 buttons, twice each, gives 0.74 ± 0.22 on the boundary layer's mean dynamic
   pressure at Mach 0.27–0.38 (Karbon, NAR R&D report, 2026). The relief fades through Mach 1: the pressures Robertson
   (Wyle Laboratories WR 69-3, 1969) measured round a wall cylinder as tall as wide make 0.65, 1.01, 1.23, 1.21 and 1.18 at
   Mach 0.8, 1, 1.2, 1.4 and 1.6, where the long cylinder's formula in its boundary layer gives 1.21, 1.45, 1.17, 1.11 and
   1.13. So 0.75 in place of 1.2 to Mach 0.8, eased back to the long cylinder's by Mach 1.2. */
const STUB_RELIEF = 0.75 / 1.2;
/**
 * Drag coefficient of a rail button, on its frontal area, before the boundary-layer factor (blFactor).
 * @param {number} M Mach number
 * @returns {number}
 */
function buttonCd(M) {
  return mix(STUB_RELIEF, 1, smooth01((M - 0.8) / 0.4)) * cylinderCd(M);
}
/* ---------- a step up in diameter ----------
   The face of a step facing the flow, behind a narrower section. The flow leaves the wall ahead of the step and
   rides over a pocket of slow air onto its corner, so the face feels far less than stagnation pressure, and less
   still when the step is short beside the boundary layer.
   Above Mach 1.6: Patel and Czarnecki, NASA TN D-8040 (1975), figure 15: the drag coefficient of the face, on the
   step's area and the free-stream dynamic pressure, against the step's height over the boundary layer's thickness,
   their extended theory through the band of measurements at Mach 1.61 and 2.20. Divided by its tall-step value the
   curve is the same at both Mach numbers within 4% (STEP_F, their mean), and the tall-step value falls with Mach
   as in the report's figure 2 (STEP_CD, to Mach 6). The report advises against using it below a height of 0.05 of
   the boundary layer, where the measurements spread with Reynolds number; the curve's own value is used there.
   Below Mach 0.9: Hoerner, Fluid-Dynamic Drag, chapter V, figure 10: 0.40 for a square step facing the flow, on the
   mean dynamic pressure the boundary layer leaves it (blFactor). Blended between the two from Mach 0.9 to 1.61.
   The boundary layer's thickness is the 1/7-power flat-plate layer's, 0.37·x/Re_x^0.2, as for protuberances. */
const STEP_HD = [0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10],
  STEP_F = [0.151, 0.23, 0.281, 0.345, 0.44, 0.529, 0.621, 0.744, 0.838, 0.934, 0.987, 1],
  STEP_M = [1.61, 2, 2.2, 3, 4, 5, 6],
  STEP_CD = [0.585, 0.47, 0.437, 0.34, 0.27, 0.23, 0.2];
/**
 * How much of a tall step's drag is left on one this high beside the boundary layer (TN D-8040, STEP_F).
 * @param {number} h the step's height, m
 * @param {number} x its distance from the nose tip, m
 * @param {number} v airspeed, m/s
 * @param {number} nu kinematic viscosity, m²/s
 * @returns {number} 0.15 to 1
 */
function stepRelief(h, x, v, nu) {
  x = Math.max(x, 0.01);
  const del = 0.37 * x * Math.pow(Math.max((v * x) / nu, 1e3), -0.2),
    lr = Math.log(Math.min(Math.max(h / del, STEP_HD[0]), 10));
  let i = 1;
  while (i < STEP_HD.length - 1 && Math.log(STEP_HD[i]) < lr) i++;
  return mix(
    STEP_F[i - 1],
    STEP_F[i],
    (lr - Math.log(STEP_HD[i - 1])) / (Math.log(STEP_HD[i]) - Math.log(STEP_HD[i - 1])),
  );
}
/**
 * Drag coefficient of a step's face, on its own area and the free-stream dynamic pressure.
 * @param {number} M Mach number
 * @param {number} h the step's height, m
 * @param {number} x its distance from the nose tip, m
 * @param {number} v airspeed, m/s
 * @param {number} nu kinematic viscosity, m²/s
 * @returns {number}
 */
function stepCd(M, h, x, v, nu) {
  const sub = 0.4 * blFactor(h, x, v, nu);
  if (M <= 0.9) return sub;
  const f = stepRelief(h, x, v, nu);
  const m = Math.min(Math.max(M, STEP_M[0]), 6);
  let j = 1;
  while (j < STEP_M.length - 1 && STEP_M[j] < m) j++;
  const sup = f * mix(STEP_CD[j - 1], STEP_CD[j], (m - STEP_M[j - 1]) / (STEP_M[j] - STEP_M[j - 1]));
  return mix(sub, sup, smooth01((M - 0.9) / 0.71));
}
/**
 * How much of the free-stream dynamic pressure a protuberance feels inside the body's boundary layer: the mean
 * (u/U)² over its height in a 1/7-power turbulent profile.
 * @param {number} h protuberance height, m
 * @param {number} x its distance from the nose tip (where the boundary layer starts), m
 * @param {number} v airspeed, m/s
 * @param {number} nu kinematic viscosity, m²/s
 * @returns {number} 0–1
 */
function blFactor(h, x, v, nu) {
  // mean (u/U)² over a protuberance of height h inside a 1/7-power turbulent boundary layer
  x = Math.max(x, 0.01);
  const del = 0.37 * x * Math.pow(Math.max((v * x) / nu, 1e3), -0.2);
  return h <= del ? (7 / 9) * Math.pow(h / del, 2 / 7) : 1 - ((2 / 9) * del) / h;
}
/**
 * Drag coefficients of protuberances on a wall, on their frontal area and the mean dynamic pressure the boundary layer
 * leaves them: Hoerner, Fluid-Dynamic Drag, chapter V, figure 13 ("independent" coefficients of three-dimensional
 * protuberances). bluff: a box or plate about as long as it is tall (a, 1.20; the text gives 1.0 to 1.3 for square
 * plates). long: a box more than twice as long as tall (b, 0.74). round: an upright cylinder or bolt (e and f, 0.80 and
 * 0.76). faired: a streamlined blister (g, 0.07).
 * ramp: a long box with its front face sloped and its back square. Hoerner has no such box measured; it is built from
 * his long blunt box (b, 0.74) and his steps on a wall (ch. V, figure 10: a square step facing the flow 0.40, the same
 * step beveled at 60°, about 30° to the surface, 0.11, and a square step facing away from the flow 0.22). The box's
 * drag is taken as split between its front and back as the two square steps split it, and the sloped front keeps
 * 0.11/0.40 of its share: 0.74 × (0.11 + 0.22) / (0.40 + 0.22) = 0.39.
 */
const BUMP_CD = { bluff: 1.2, long: 0.74, round: 0.78, faired: 0.07, ramp: 0.39, flyaway: 1.2 }; // a fly-away rail guide: a blunt block, there only on the rail
/**
 * Drag coefficient of a protuberance, on its frontal area, before the boundary-layer factor (blFactor: Hoerner's
 * effective dynamic pressure, 0.75·(h/δ)^(1/3), is the same thing within a few percent). Below Mach 1 Hoerner's value.
 * Above Mach 1 a blunt shape follows the rail button's rise (cylinderCd, by stagnation pressure and modified Newtonian:
 * about 1.3 at Mach 1.5 for the blunt box), which Hoerner's free-flight values at Mach 1 to 2 bracket (ch. XX, p.
 * 20-14: 0.75 for a forward-facing step plus 0.45 for a rear-facing one, 0.8 for blunt rings, 2.0 for round rivet
 * heads, which he calls high). A faired one takes the larger of that and the Newtonian pressure on a front face that
 * climbs to its height over its tapered end, 2·sin²θ: half its length, or the length of each end where that is given
 * (a long fairing with short pointed ends). NASA TM X-1771's antenna fairings on a Cajun rocket check the second: ends
 * 0.82 in long on fairings 0.51 in high and 15.6 long add 0.12 to the axial-force coefficient at Mach 2.3 and 0.06 to
 * 0.07 above Mach 4, where this gives 0.083 (and would give 0.011 over half the length). A sloped-front box stays a share of
 * the long blunt box at every speed: 0.39/0.74 below Mach 1, and above it the share Hoerner's free-flight steps give, a
 * rear-facing step (0.45) plus modified Newtonian pressure on a 30° front (Cp,max·sin²30°) against a forward-facing
 * step (0.75) plus the same rear one (0.70 of the long box at Mach 1.5), blended over Mach 1 to 1.3.
 * @param {{shape:string, h:number, len:number, end?:number}} b protuberance (end: a faired one's tapered end, 0 = half)
 * @param {number} M Mach number
 * @returns {number}
 */
function bumpCd(b, M) {
  const c = (BUMP_CD[b.shape] * cylinderCd(M)) / 1.2;
  if (b.shape === "ramp") {
    const sub = BUMP_CD.ramp / BUMP_CD.long,
      sup = (0.45 + stagCp(M) * 0.25) / (0.75 + 0.45),
      t = M > 1 ? smooth01((M - 1) / 0.3) : 0;
    return ((BUMP_CD.long * cylinderCd(M)) / 1.2) * ((1 - t) * sub + t * sup);
  }
  if (b.shape !== "faired" || M <= 1) return c;
  const s = Math.sin(Math.atan2(b.h, Math.max(b.end > 0 ? Math.min(b.end, b.len / 2) : b.len / 2, 1e-6)));
  return Math.max(c, smooth01((M - 1) / 0.3) * 2 * s * s);
}
/**
 * A fly-away rail guide's weight and drag while the rocket is on the rail (it lets go as the rocket leaves, so the
 * flight carries neither): the guides' total weight, and their drag area at this airspeed (the blunt box's
 * coefficient on width × height, in the boundary layer where they sit).
 * @param {object} A from aero()
 * @param {number} v airspeed (m/s)
 * @param {object} atm from atmosphere()
 * @returns {{mass:number, cdA:number}} kg, m²
 */
export function flyaway(A, v, atm) {
  let mass = 0,
    cdA = 0;
  for (const b of A.bumps || [])
    if (b.fly) {
      mass += b.mass || 0;
      cdA += bumpCd(b, v / atm.a) * blFactor(b.h, b.x, v, kinVisc(atm)) * b.front;
    }
  return { mass, cdA };
}
/**
 * The sideways pull of protuberances that sit on one side of the body. Each is taken as a uniform block: its weight
 * and its drag act at the middle of its height, at body radius + h/2 from the centerline, at its angle around the body.
 * Returns the two sums the flight needs, as components along the body's two cross axes (angle 0 and 90°):
 * mr, weight × distance (kg·m; divided by the rocket's mass it is how far the CG sits off the centerline), and
 * dr, drag area × distance (m³; times the dynamic pressure it is the drag's turning moment about the centerline).
 * Items placed evenly around the body cancel. Fly-away rail guides are left out: they are gone in flight.
 * @param {object} A from aero()
 * @param {number} v airspeed (m/s)
 * @param {object} atm from atmosphere()
 * @returns {{mr:number[], dr:number[]}|null} null when there is nothing off the centerline
 */
export function bumpSide(A, v, atm) {
  let any = false;
  const mr = [0, 0],
    dr = [0, 0];
  for (const b of A.bumps || []) {
    if (b.fly) continue;
    any = true;
    const r = radiusAt(A, b.x) + b.h / 2,
      c = Math.cos(b.ang || 0),
      s = Math.sin(b.ang || 0),
      cdA = bumpCd(b, v / atm.a) * blFactor(b.h, b.x, v, kinVisc(atm)) * b.front;
    mr[0] += b.mass * r * c;
    mr[1] += b.mass * r * s;
    dr[0] += cdA * r * c;
    dr[1] += cdA * r * s;
  }
  return any ? { mr, dr } : null;
}
/**
 * Standard rail buttons, by rail size: outer and inner diameter, height, flange and base thickness (m).
 */
const RAIL_PRESETS = {
  // outer dia, inner dia, total height, flange, base (m)
  1010: { od: 0.0097, id: 0.008, h: 0.0097, fl: 0.002, bs: 0.002, label: "1010 buttons ×2" },
  1515: { od: 0.0157, id: 0.0081, h: 0.0127, fl: 0.0025, bs: 0.0025, label: "1515 buttons ×2" },
};
/**
 * Radius of a body section at a distance from its front: constant for a tube, the nose profile for a nose or
 * an expanding transition, the reversed profile for a shrinking transition (boattail).
 * @param {object} sg body section {kind, x, len, r1, r2, shape, param}
 * @param {number} x distance from the section's front, m
 * @returns {number} radius, m
 */
export function segR(sg, x) {
  // radius of a body section at distance x from its front
  if (sg.kind === "tube" || Math.abs(sg.r2 - sg.r1) < 1e-9) return sg.r1;
  if (sg.r1 < sg.r2) return sg.r1 + noseR(sg.shape, sg.param, x, sg.r2 - sg.r1, sg.len);
  return sg.r2 + noseR(sg.shape, sg.param, sg.len - x, sg.r1 - sg.r2, sg.len);
}
/**
 * The body as a list of sections (nose, tubes, transitions) from the nose tip back. A design from a file or the
 * builder has them in D.segments; a quick-form design is built from its nose, body and tail cone fields.
 * @param {object} D design
 * @returns {object[]} sections {kind, x, len, r1, r2, shape, param}
 */
export function bodySegments(D) {
  if (D.segments && D.segments.length) return D.segments;
  const R = D.diameter / 2,
    L = D.length,
    Ln = Math.min(D.noseLen, L),
    ns = noseSpec(D);
  const tl = Math.max(0, Math.min(D.tailLen || 0, L - Ln)),
    Rt = tl > 0 ? Math.max(0, (D.tailDia || D.diameter) / 2) : R;
  const segs = [{ kind: "nose", x: 0, len: Ln, r1: 0, r2: R, shape: ns.shape, param: ns.param }];
  if (L - Ln - tl > 0) segs.push({ kind: "tube", x: Ln, len: L - Ln - tl, r1: R, r2: R });
  if (tl > 0) segs.push({ kind: "trans", x: L - tl, len: tl, r1: R, r2: Rt, shape: "conical", param: 0 });
  return segs;
}
/**
 * Body radius at a distance from the nose tip, from a list of sections.
 * @param {object[]} segs
 * @param {number} x m
 * @param {number} R radius beyond the sections
 * @returns {number}
 */
function radiusAtSegs(segs, x, R) {
  for (const sg of segs) {
    if (x >= sg.x - 1e-9 && x <= sg.x + sg.len + 1e-9) return segR(sg, Math.min(Math.max(x - sg.x, 0), sg.len));
  }
  return R;
}
/**
 * Body radius at a distance from the nose tip.
 * @param {object} A aerodynamic model from aero()
 * @param {number} x m from the nose tip
 * @returns {number} m
 */
export function radiusAt(A, x) {
  return radiusAtSegs(A.segs, x, A.R);
}
/**
 * All fin sets of a design in one form {n, a (root), b (tip), s (span), sw (sweep), t, xLead, edge, ...}:
 * D.finSets when the design has them, otherwise the main set from the quick-form fields plus any extra sets.
 * @param {object} D design
 * @returns {object[]}
 */
export function finSetsOf(D) {
  if (D.finSets) return D.finSets;
  return [
    {
      n: D.finCount,
      mat: D.finMat,
      rho: D.finRho,
      a: D.finRoot,
      b: D.finTip,
      s: D.finSpan,
      sw: D.finSweep,
      t: D.finThick,
      xLead: D.length - D.finAft - D.finRoot,
      edge: D.finEdge,
      edgeTE: D.finEdgeTE || "",
      bevLE: D.finBevLE || 0,
      ler: D.finLER || 0,
      bevTE: D.finBevTE || 0,
      rs: D.finFinish ?? D.finish,
      cdo: D.finCdOverride || 0,
      pts: D.finPts || null,
      cant: D.finCant || 0,
      par: D.finPar || 0,
      ...(D.finPod != null ? { pod: D.finPod, rb: D.finRb, sb: D.finSb } : {}),
    },
    ...xfinSets(D.extraFins, D.finFinish ?? D.finish),
  ];
}
/* extra fin sets: {n,root,tip,span,sweep,t,pos (root leading edge from the front of the stage),edge} */
/**
 * Extra fin sets in the common fin-set form used by finSetsOf().
 * @param {object[]} list extra fin sets
 * @param {string} rs surface finish
 * @returns {object[]}
 */
export function xfinSets(list, rs) {
  return (list || []).map((f) => ({
    n: f.n,
    mat: f.mat,
    rho: f.rho,
    a: f.root,
    b: f.tip,
    s: f.span,
    sw: f.sweep,
    t: f.t,
    xLead: f.pos,
    edge: f.edge,
    edgeTE: f.edgeTE || "",
    bevLE: f.bevLE || 0,
    bevTE: f.bevTE || 0,
    ler: f.ler || 0,
    rs,
    cdo: f.cdo || 0,
    pts: f.pts || null,
    cant: f.cant || 0,
    par: f.par || 0,
    ...(f.pod != null ? { pod: f.pod, rb: f.rb, sb: f.sb } : {}),
  }));
}
/**
 * A fin's outline as [x along the root, y out from the body] points, for drawing: the shape from the design file when
 * there is one, otherwise the trapezoid.
 * @param {object} f fin set
 * @returns {number[][]}
 */
export function finOutline(f) {
  return f.pts && f.pts.length > 2
    ? f.pts
    : [
        [0, 0],
        [f.sw, f.s],
        [f.sw + f.b, f.s],
        [f.a, 0],
      ];
}
/**
 * A fin's geometric properties from its outline, by thin spanwise strips: exact for any shape (a trapezoid gives
 * Barrowman's closed forms). Sweep angles are strip averages of the local mid-chord and leading-edge slopes (Barrowman
 * 1967, applied strip by strip to any outline).
 * @param {object} f fin set
 * @returns {{area:number, span:number, mac:number, xcp:number, cnX:number, edgeH:number, yMac:number, I1:number,
 *   I2:number}|null} area (m²), span, mean aerodynamic chord, the quarter-MAC point from the root leading edge (Barrowman's
 *   fin CP), the term X of Barrowman's lift formula, the leading-edge height weighted by cos² of its sweep, the MAC's
 *   spanwise station, and the first and second moments of area about the root; null for a degenerate outline
 */
export function finGeom(f) {
  const ol = finOutline(f),
    span = Math.max(...ol.map((p) => p[1])),
    N = 240;
  const cut = (y) => {
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < ol.length; i++) {
      const [xa, ya] = ol[i],
        [xb, yb] = ol[(i + 1) % ol.length];
      if ((ya - y) * (yb - y) <= 0 && ya !== yb) {
        const xx = xa + ((y - ya) / (yb - ya)) * (xb - xa);
        lo = Math.min(lo, xx);
        hi = Math.max(hi, xx);
      }
    }
    return hi >= lo ? [lo, hi] : null;
  };
  let A = 0,
    C2 = 0,
    QC = 0,
    cg = 0,
    cl = 0,
    ns = 0,
    prev = null,
    C2y = 0,
    I1 = 0,
    I2 = 0;
  const dy = span / N;
  for (let k = 0; k <= N; k++) {
    const y = Math.min(Math.max(k * dy, 1e-9 * span), span * (1 - 1e-9)),
      c = cut(y);
    if (c && prev) {
      const dm = (c[0] + c[1]) / 2 - (prev[0] + prev[1]) / 2,
        dl = c[0] - prev[0];
      cg += dy / Math.hypot(dm, dy);
      cl += dy / Math.hypot(dl, dy);
      ns++;
    }
    if (c && k < N) {
      const ym = (k + 0.5) * dy,
        cm = cut(ym);
      if (cm) {
        const ch = cm[1] - cm[0];
        A += ch * dy;
        C2 += ch * ch * dy;
        QC += ch * (cm[0] + ch / 4) * dy;
        C2y += ch * ch * ym * dy;
        I1 += ch * ym * dy;
        I2 += ch * ym * ym * dy;
      }
    }
    prev = c;
  }
  if (!(A > 0) || !ns) return null;
  const cosG = cg / ns,
    cosLead = cl / ns;
  // for roll: spanwise place of the mean aerodynamic chord, and the first and second moments of the fin area about its root
  return {
    area: A,
    span,
    mac: C2 / A,
    xcp: QC / A,
    cnX: (span * span) / (A * Math.max(cosG, 1e-6)),
    edgeH: span * cosLead * cosLead,
    yMac: C2 > 0 ? C2y / C2 : span / 3,
    I1,
    I2,
  };
}

/**
 * aero() results by design, so repeated calls for the same design are free.
 */
const aeroCache = new Map();
/**
 * The aerodynamic model of a design: everything the drag and stability code needs, worked out once.
 * @param {object} D design
 * @returns {object} segs (body sections with areas and volumes), R (max radius), Aref (reference area), L (length),
 *   fins (fin sets with their geometry), buttons, lugs, fore/aft (forebody and afterbody drag items), baseArea,
 *   sideArea and xPlan (planform area and its centroid), tumbleCdA, ffBody (body form factor), and the drag settings
 *   (override, scale, otherCd, blMode)
 */
export function aero(D) {
  const key = JSON.stringify([
    D.cdCurve
      ? [
          D.cdCurve.use !== false,
          D.cdCurve.refD,
          D.cdCurve.m,
          D.cdCurve.off,
          D.cdCurve.on,
          D.cdCurve.alt === true,
          D.cdCurve.re,
          D.cdCurve.stab === true && [D.cdCurve.cp, D.cdCurve.cna],
        ]
      : 0,
    D.blMode,
    D.finCant,
    D.dragScale,
    D.finCdOverride,
    D.finFinish,
    D.length,
    D.diameter,
    D.noseLen,
    D.noseShape,
    D.tailLen,
    D.tailDia,
    D.segments,
    D.finSets,
    D.extraFins,
    D.finPts,
    D.finCount,
    D.finRoot,
    D.finTip,
    D.finSpan,
    D.finSweep,
    D.finThick,
    D.finAft,
    D.finEdge,
    D.finEdgeTE,
    D.finBevLE,
    D.finLER,
    D.finBevTE,
    D.finish,
    D.railPreset,
    D.buttons,
    D.lugs,
    D.bumps,
    D.otherCd,
    D.cdOverride,
    D.pods,
    D.tubeFins,
    D.noseTip,
    D.wall,
  ]);
  if (aeroCache.has(key)) return aeroCache.get(key);
  const segs = bodySegments(D).map((s) => ({ ...s }));
  // a rounded nose tip, no bigger than the nose's base
  if (D.noseTip > 0 && segs[0] && segs[0].kind === "nose" && segs[0].r1 < 1e-9)
    segs[0].tip = Math.min(D.noseTip, segs[0].r2);
  const R = Math.max(...segs.map((s) => Math.max(s.r1, s.r2)), 1e-4),
    Aref = Math.PI * R * R;
  const L = Math.max(D.length, ...segs.map((s) => s.x + s.len));
  const fore = [],
    aft = []; // pressure-drag items: expanding sections and steps (fore), contracting sections and steps (aft)
  segs.forEach((sg, i) => {
    const N = sg.kind === "tube" ? 1 : 200;
    let wet = 0,
      vol = 0,
      prev = segR(sg, 0),
      kN = 0;
    for (let j = 1; j <= N; j++) {
      const x0 = ((j - 1) / N) * sg.len,
        x1 = (j / N) * sg.len,
        r = segR(sg, x1),
        ds = Math.hypot(x1 - x0, r - prev);
      wet += Math.PI * (prev + r) * ds;
      vol += (Math.PI * (x1 - x0) * (prev * prev + prev * r + r * r)) / 3;
      if (r > prev && ds > 0) kN += ((r - prev) / ds) ** 2 * Math.PI * (r * r - prev * prev); // sin²θ weighted by frontal area (Newtonian)
      prev = r;
    }
    sg.wet = wet;
    sg.vol = vol;
    sg.rs = sg.rs ?? D.finish;
    // step from the previous section (or a flat front face)
    const rPrev = i > 0 ? segs[i - 1].r2 : 0;
    // a step's height, how far back it is, and the narrower section's radius over the wider one's
    const stepAt = (rIn, rOut) => ({ h: rOut - rIn, x: sg.x, rIn: rIn / rOut });
    if (sg.r1 > rPrev + 1e-6)
      fore.push({ seg: i, step: true, area: Math.PI * (sg.r1 * sg.r1 - rPrev * rPrev), ...stepAt(rPrev, sg.r1) });
    else if (sg.r1 < rPrev - 1e-6) aft.push({ seg: i, k: 1, area: Math.PI * (rPrev * rPrev - sg.r1 * sg.r1) });
    if (sg.kind === "tube" || Math.abs(sg.r2 - sg.r1) < 1e-6) return;
    const area = Math.PI * Math.abs(sg.r2 * sg.r2 - sg.r1 * sg.r1),
      dr = Math.abs(sg.r2 - sg.r1);
    if (sg.len < 0.001) {
      (sg.r2 > sg.r1 ? fore : aft).push(
        sg.r2 > sg.r1 ? { seg: i, step: true, area, ...stepAt(sg.r1, sg.r2) } : { seg: i, k: 1, area },
      );
      return;
    }
    if (sg.r2 > sg.r1) {
      const e = sg.len * 1e-3,
        slope = (segR(sg, sg.len) - segR(sg, sg.len - e)) / e; // shoulder angle where it meets the next section
      const blunt = sg.r1 < 1e-6 && (sg.shape === "ellipsoid" || (sg.shape === "power" && sg.param < 0.5));
      fore.push({
        seg: i,
        step: false,
        area,
        // a flare behind a narrower section costs no more than a flat step of its height would
        ...(sg.r1 > 1e-6 ? stepAt(sg.r1, sg.r2) : {}),
        // what it has over a lone cone, above Mach 1: only where air that runs along a tube meets it (not on a nose
        // built up of several sections, where the wall ahead already widens)
        flare:
          i > 0 && segs[i - 1].kind === "tube" && Math.abs(sg.r1 - rPrev) < 1e-6
            ? flareExcess(Math.atan(dr / sg.len), sg.r1 / sg.r2)
            : null,
        sub: 0.8 * Math.sin(Math.atan(slope)) ** 2,
        sig: Math.atan(dr / sg.len),
        blunt,
        kN: area > 0 ? kN / area : 0,
        nose:
          i === 0 && sg.r1 < 1e-6
            ? {
                shape: sg.shape,
                param: sg.param,
                scale: finenessScale(sg.len / (2 * sg.r2)),
                fin: sg.len / (2 * sg.r2),
                // a rounded tip: the share of the nose's frontal area it makes blunter than the shape already is
                tipF: (() => {
                  const tp = sg.tip > 0 ? noseTip(sg.shape, sg.param, sg.r2, sg.len, sg.tip) : null;
                  return tp ? Math.min(1, (tp.rt * tp.rt - tp.rNat * tp.rNat) / (sg.r2 * sg.r2)) : 0;
                })(),
              }
            : null,
      });
    } else {
      const deg = (Math.atan(dr / sg.len) * 180) / Math.PI;
      // the flow stays on boattails up to 15° and has left by 25° (see baseB.attT): k is the separated share
      aft.push({ seg: i, k: boattailSeparated(deg), area });
    }
  });
  const last = segs[segs.length - 1],
    baseArea = Math.PI * last.r2 * last.r2;
  /* fin-fin interference: more than four fins around the body at one station shield each other, so each set's lift is
     scaled by the count of all fins on the same body overlapping it along its length (Barrowman's 3- and 4-fin results don't cover more).
     MIL-HDBK-762 (Design of Aerodynamically Stabilized Free Rockets, 1990, p. 5-24) gives six fins 1.37 and eight fins
     1.62 times the normal force of four, against the 1.5 and 2 that adding fins alone would give: 0.913 and 0.81 of
     each fin's share. Five and seven fins are interpolated between (0.948, 0.854); past eight, 0.75 is held (no data).
     OpenRocket uses the same factors (Niskanen's thesis, 2009, equation 3.54, from the same handbook page). */
  const finInterK = (n) => (n <= 4 ? 1 : n === 5 ? 0.948 : n === 6 ? 0.913 : n === 7 ? 0.854 : n === 8 ? 0.81 : 0.75);
  const fins = finSetsOf(D)
    .filter((f) => f && f.n > 0 && f.a > 0 && f.s > 0)
    .map((f) => {
      const G = finGeom(f) || {
        area: ((f.a + f.b) / 2) * f.s,
        span: f.s,
        mac: f.a,
        xcp: f.a / 4,
        cnX: (2 * f.s) / (f.a + f.b),
        edgeH: f.s * Math.cos(Math.atan2(f.sw, f.s)) ** 2,
        yMac: (f.s * (f.a + 2 * f.b)) / (3 * (f.a + f.b || 1)),
        I1: (f.s * f.s * (f.a + 2 * f.b)) / 6,
        I2: (f.s ** 3 * (f.a + 3 * f.b)) / 12,
      };
      const area = G.area,
        mac = G.mac,
        tc = mac > 0 ? f.t / mac : 0,
        cosL = Math.sqrt(Math.max(G.edgeH, 0) / G.span);
      // the fin's shape for its wave drag (finWave3D): its outline and its section. A beveled plate's bevels are the
      // lengths set, or a fifth of the chord each where none is, and never more than half of it.
      const ol = finOutline(f),
        e1 = Math.min(0.5, f.bevLE > 0 && mac > 0 ? f.bevLE / mac : 0.2),
        e3 = Math.min(0.5, f.bevTE > 0 && mac > 0 ? f.bevTE / mac : 0.2),
        sec =
          f.edge === "beveled"
            ? { kind: "hex", t: f.t, le: e1 * mac, te: e3 * mac }
            : { kind: f.edge === "doublewedge" ? "dw" : "bi", tc },
        wave =
          mac > 0 && tc > 0
            ? {
                ol,
                sec,
                k2d: f.edge === "beveled" ? 1 / e1 + 1 / e3 : finWaveK(f.edge),
                key: JSON.stringify([
                  ol.map((q) => [+q[0].toFixed(5), +q[1].toFixed(5)]),
                  sec.kind,
                  +tc.toFixed(5),
                  +(sec.le || 0).toFixed(5),
                  +(sec.te || 0).toFixed(5),
                  +f.t.toFixed(6),
                ]),
              }
            : null;
      return {
        ...f,
        wave,
        s: G.span,
        area,
        mac,
        lam: Math.acos(Math.min(1, cosL)),
        cosL,
        xcp: G.xcp,
        cnX: G.cnX,
        ff: 1 + 2 * tc + 60 * tc ** 4,
        tc,
        rs: f.rs ?? D.finish,
        yMac: G.yMac,
        I1: G.I1,
        I2: G.I2,
        cant: f.cant || 0,
      };
    });
  for (const f of fins) {
    const a0 = f.xLead,
      a1 = f.xLead + f.a;
    // fins on the same body only (pods carry their own)
    const n = fins
      .filter((g) => (g.par || 0) === (f.par || 0) && g.xLead < a1 - 0.005 && g.xLead + g.a > a0 + 0.005)
      .reduce((t, g) => t + g.n, 0);
    f.kff = finInterK(Math.max(n, f.n));
  }
  let buttons = [];
  if (D.railPreset === "custom")
    buttons = (D.buttons || []).map((b) => ({
      ...b,
      front: b.od * Math.max(b.h - (b.ih || 0), 0) + b.id * (b.ih || 0),
    }));
  else if (RAIL_PRESETS[D.railPreset]) {
    const P = RAIL_PRESETS[D.railPreset],
      w = Math.max(P.h - P.fl - P.bs, 0);
    buttons = [0.55 * L, 0.92 * L].map((x) => ({ x, h: P.h, front: P.od * (P.fl + P.bs) + P.id * w }));
  }
  const lugs = D.railPreset === "custom" ? D.lugs || [] : [];
  // protuberances on the outside of the body: frontal area, height, and where the boundary layer reaches them
  const bumps = (D.bumps || [])
    .filter((b) => (b.w > 0 || b.shape === "flyaway") && b.h > 0)
    .map((b) => ({
      x: b.x,
      h: b.h,
      len: b.len || 0,
      // a streamlined shape's tapered ends, if they are shorter than half of it (0: half each)
      end: b.end > 0 ? b.end : 0,
      // a fly-away rail guide is a cage around the body: its front is the ring between the body and its outside
      front:
        b.shape === "flyaway"
          ? Math.PI * ((radiusAtSegs(segs, b.x, R) + b.h) ** 2 - radiusAtSegs(segs, b.x, R) ** 2)
          : b.w * b.h,
      shape: BUMP_CD[b.shape] != null ? b.shape : "bluff",
      mass: b.mass || 0,
      ang: ((b.ang || 0) * Math.PI) / 180,
      ...(b.shape === "flyaway" ? { fly: true } : {}),
    }));
  const nose = segs[0];
  // tumbling end over end: Allen–Perkins crossflow drag ∝ sin³α, mean over α = 4/(3π); roll-averaged fin projection 2/π per fin
  let sideArea = 0,
    sideMom = 0;
  for (const sg of segs) {
    const N = 40;
    for (let i = 0; i < N; i++) {
      const xm = ((i + 0.5) / N) * sg.len,
        da = (2 * segR(sg, xm) * sg.len) / N;
      sideArea += da;
      sideMom += da * (sg.x + xm);
    }
  }
  const xPlan = sideArea > 0 ? sideMom / sideArea : L / 2;
  const tumbleCdA =
    (4 / (3 * Math.PI)) *
    (1.2 * sideArea + 1.17 * (2 / Math.PI) * fins.reduce((a, f) => a + f.n * f.area, 0) + 0.8 * Aref);
  const fineness = L / (2 * R),
    ffBody = 1 + 1.5 / Math.pow(fineness, 1.5) + 7 / Math.pow(fineness, 3);
  const pods = (D.pods || []).map((pd) => podAero(pd, D.finish)).filter(Boolean);
  for (const pd of pods) {
    sideArea += pd.k * pd.sideArea;
    sideMom += pd.k * pd.sideArea * pd.xPlan;
  }
  const xPlanAll = sideArea > 0 ? sideMom / sideArea : xPlan;
  const tumbleAll = tumbleCdA + (4 / (3 * Math.PI)) * 1.2 * pods.reduce((a, pd) => a + pd.k * pd.sideArea, 0);
  const tubeFins = (D.tubeFins || []).map((tf) => tubeFinAero(tf, Aref, D.finish)).filter(Boolean);
  const val = {
    blMode: D.blMode || "turb",
    segs,
    R,
    Aref,
    tumbleCdA: tumbleAll,
    L,
    sideArea,
    xPlan: xPlanAll,
    pods,
    tubeFins,
    Ln: nose && nose.kind === "nose" ? nose.len : 0,
    fins,
    Rs: D.finish,
    buttons,
    lugs,
    bumps,
    otherCd: D.otherCd || 0,
    override: D.cdOverride || 0,
    // an imported drag profile to fly with (files/drag-profile.js), its Cd put on this reference area
    curve: dragCurveFor(D, Math.PI * R * R),
    // an imported center of pressure and normal-force slope to fly with
    stab: stabCurveFor(D, Math.PI * R * R),
    // this app's own model of the same rocket, for what an imported profile leaves to it
    own: () => aero({ ...D, cdCurve: null, cdOverride: 0 }),
    scale: D.dragScale > 0 ? D.dragScale : 1,
    fore,
    aft,
    baseArea,
    // the base's shape for its pressure: a boattail ending at the base, and the fins near it (TN 3819)
    baseB: (() => {
      const ls = segs[segs.length - 1],
        bt = ls && ls.kind === "trans" && ls.r2 < ls.r1 && ls.len > 0 ? Math.atan((ls.r1 - ls.r2) / ls.len) : 0;
      return {
        // for the boattail's drag (TR R-100, equation 1): the base over the radius the boattail starts from, that
        // radius (rF), the boattail's slope in degrees (its half-angle), and the share of the flow that stays
        // attached to it. The report's afterbodies start at the body's largest section; a boattail on a narrower
        // rear section is measured from that section. Until build 354 it was measured from the largest radius
        // anywhere on the rocket, which gave a small boattail behind a step down several times its wave drag and
        // too much relief of the base pressure.
        hD: ls ? (bt > 0 ? ls.r2 / ls.r1 : ls.r2 / R) : 1,
        rF: bt > 0 ? ls.r1 : R,
        btDeg: bt * (180 / Math.PI),
        // the slope at the base over the tail's mean slope, 1 (a cone) to 2 (a parabola): baseCpRocket's exponent
        btN: bt > 0 ? Math.min(Math.max((segR(ls, 0.98 * ls.len) - ls.r2) / (0.02 * (ls.r1 - ls.r2)), 1), 2) : 1,
        /* The attached share: full up to 15°, none past 25°. TR R-100 checked its afterbody
           equation against flight data for slopes up to 15°, and the Arcas model's 15° boattail (NASA TN D-4013)
           keeps its base at or above free-stream pressure below Mach 0.95, which a separated tail cone could not. */
        attT: bt > 0 ? 1 - boattailSeparated(bt * (180 / Math.PI)) : 0,
        // the boattail's pressure drag against Mach number (boattailTable), on the cross-section it starts from
        wave: bt > 0 && boattailSeparated(bt * (180 / Math.PI)) < 1 ? boattailTable(ls, segs) : null,
        fins: fins
          .filter((f) => f.pod == null)
          .map((f) => tn3819FinTerm(f, L, 2 * radiusAtSegs(segs, f.xLead + f.a, R))),
      };
    })(),
    ffBody,
    skin: skinWall(D.wall),
    tailLen: segs.length > 1 && segs[segs.length - 1].kind === "trans" ? segs[segs.length - 1].len : 0,
    Rt: segs.length ? segs[segs.length - 1].r2 : R,
  };
  if (aeroCache.size > 40) aeroCache.clear();
  aeroCache.set(key, val);
  return val;
}
/**
 * A pod's or side booster's body (OpenRocket pod sets and parallel stages, RockSim external pods), for its lift and
 * drag: its sections worked out as the rocket's own are (wetted area, volume, the steps and slopes that cause pressure
 * drag), its base, and its side outline. Each copy of the pod adds the same again (k), as OpenRocket counts them.
 * @param {object} pd pod from the design: {count, segs, sb}
 * @param {number} finish surface roughness, m
 * @returns {object|null}
 */
function podAero(pd, finish) {
  const segs = (pd.segs || []).filter((sg) => sg.len > 0).map((sg) => ({ ...sg }));
  if (!segs.length) return null;
  segs.sort((a, b) => a.x - b.x);
  const fore = [],
    aft = [];
  let sideArea = 0,
    sideMom = 0;
  segs.forEach((sg, i) => {
    const N = sg.kind === "tube" ? 1 : 100;
    let wet = 0,
      vol = 0,
      prev = segR(sg, 0),
      kN = 0;
    for (let j = 1; j <= N; j++) {
      const x0 = ((j - 1) / N) * sg.len,
        x1 = (j / N) * sg.len,
        r = segR(sg, x1),
        ds = Math.hypot(x1 - x0, r - prev);
      wet += Math.PI * (prev + r) * ds;
      vol += (Math.PI * (x1 - x0) * (prev * prev + prev * r + r * r)) / 3;
      if (r > prev && ds > 0) kN += ((r - prev) / ds) ** 2 * Math.PI * (r * r - prev * prev);
      sideArea += (prev + r) * (x1 - x0);
      sideMom += (prev + r) * (x1 - x0) * (sg.x + (x0 + x1) / 2);
      prev = r;
    }
    sg.wet = wet;
    sg.vol = vol;
    sg.rs = sg.rs ?? finish;
    const rPrev = i > 0 ? segs[i - 1].r2 : 0;
    if (sg.r1 > rPrev + 1e-6) fore.push({ seg: i, step: true, area: Math.PI * (sg.r1 * sg.r1 - rPrev * rPrev) });
    else if (sg.r1 < rPrev - 1e-6) aft.push({ seg: i, k: 1, area: Math.PI * (rPrev * rPrev - sg.r1 * sg.r1) });
    if (sg.kind === "tube" || Math.abs(sg.r2 - sg.r1) < 1e-6) return;
    const area = Math.PI * Math.abs(sg.r2 * sg.r2 - sg.r1 * sg.r1),
      dr = Math.abs(sg.r2 - sg.r1);
    if (sg.r2 > sg.r1) {
      const e = sg.len * 1e-3,
        slope = (segR(sg, sg.len) - segR(sg, sg.len - e)) / e;
      fore.push({
        seg: i,
        step: false,
        area,
        sub: 0.8 * Math.sin(Math.atan(slope)) ** 2,
        sig: Math.atan(dr / sg.len),
        blunt: sg.r1 < 1e-6 && (sg.shape === "ellipsoid" || (sg.shape === "power" && sg.param < 0.5)),
        kN: area > 0 ? kN / area : 0,
        nose:
          i === 0 && sg.r1 < 1e-6
            ? {
                shape: sg.shape,
                param: sg.param,
                scale: finenessScale(sg.len / (2 * sg.r2)),
                fin: sg.len / (2 * sg.r2),
              }
            : null,
      });
    } else aft.push({ seg: i, k: smooth01(((Math.atan(dr / sg.len) * 180) / Math.PI - 8) / 12), area });
  });
  const x0 = segs[0].x,
    L = segs[segs.length - 1].x + segs[segs.length - 1].len - x0,
    R = Math.max(...segs.map((sg) => Math.max(sg.r1, sg.r2)), 1e-4),
    f = L / (2 * R);
  return {
    k: pd.count || 1,
    sb: pd.sb ?? null,
    segs,
    fore,
    aft,
    baseArea: Math.PI * segs[segs.length - 1].r2 ** 2,
    L,
    R,
    ffBody: 1 + 1.5 / Math.pow(f, 1.5) + 7 / Math.pow(f, 3),
    sideArea,
    xPlan: sideArea > 0 ? sideMom / sideArea : x0 + L / 2,
  };
}
/**
 * A set of tube fins (short open tubes around the body, each touching it): each tube's lift from Ribner's ring-airfoil
 * result ("The ring airfoil in nonaxial flow", J. Aeronautical Sciences 14(9), 1947, equation 5), CNα = 2π²·r·c·A′/(1 + A′)
 * with A′ = (2/π)·(2r/c), acting at a quarter of the chord at low speed; its outside surface less the strip the body
 * hides, for skin friction; and its front face, the flow through it, and the wedge-shaped gap where it meets the body,
 * for pressure drag. (The same breakdown OpenRocket uses, so designs fly alike in both.)
 * The gap, by plane geometry: with the body's radius R and the tube's r touching, the line from the body's center
 * tangent to the tube meets it a distance d = √((R + r)² − r²) out, at an angle θ₁ = acos(r/(R + r)) from the line of
 * centers at the tube's center and θ₂ = π/2 − θ₁ at the body's. The two right triangles either side of the line of
 * centers make a kite of area d·r; less the tube's sector (r²·θ₁, both halves) and the body's (R²·θ₂), what remains is
 * the gap on both sides of one tube. The tube's outside is wetted over 2(π − θ₁) of its circumference, and the body
 * loses 2θ₂·R of its own under it.
 * @param {object} tf tube fin set from the design: {n, len, ro, ri, x, rb}
 * @param {number} Aref reference area, m²
 * @param {number} finish surface roughness, m
 * @returns {object|null}
 */
function tubeFinAero(tf, Aref, finish) {
  const { n, len: c, ro, ri, rb } = tf;
  if (!(n > 0 && c > 0 && ro > 0.001)) return null;
  const ar = (2 * ri) / c,
    arp = (2 * ar) / Math.PI,
    cna1 = (2 * (arp / (1 + arp)) * Math.PI * Math.PI * ri * c) / Aref;
  // where a tube touches the body: the gap between them, and the strip of each it hides
  const d = Math.sqrt(Math.max((rb + ro) ** 2 - ro * ro, 0)),
    th1 = Math.acos(ro / (ro + rb || 1)),
    th2 = Math.PI / 2 - th1;
  const gap = Math.max(d * ro - ro * ro * th1 - rb * rb * th2, 0),
    wet = Math.max(c * 2 * (Math.PI - th1) * ro - c * 2 * th2 * rb, 0);
  return {
    n,
    x: tf.x,
    c,
    ro,
    ri,
    rb,
    ar,
    cna1,
    wet,
    gap,
    front: Math.PI * (ro * ro - ri * ri),
    inner: Math.PI * ri * ri,
    rs: tf.rs ?? finish,
    cdo: tf.cdo || 0,
    pod: tf.pod ?? null,
    sb: tf.sb ?? null,
  };
}
/**
 * A tube fin's center of pressure as a share of its chord: a quarter of the chord up to Mach 0.9, moving to the
 * supersonic location x/c = (AR·β − 0.67)/(2·AR·β − 1) by Mach 1.5, as for flat fins.
 * @param {object} t tube fin set from aero()
 * @param {number} M Mach number
 * @returns {number}
 */
function tubeFinCp(t, M) {
  if (M <= FIN_SUB_M) return 0.25;
  const arb = t.ar * Math.sqrt(Math.max(Math.max(M, FIN_SUP_M) ** 2 - 1, 0)),
    sup = arb > 1 ? Math.min(Math.max((arb - 0.67) / (2 * arb - 1), 0.25), 0.5) : 0.25;
  return 0.25 + (sup - 0.25) * smooth01((M - FIN_SUB_M) / (FIN_SUP_M - FIN_SUB_M));
}
/**
 * The normal-force slope of every pod's nose and transitions, and of every tube fin set, with where each acts.
 * @param {object} A aerodynamic model
 * @param {number} M Mach number
 * @returns {{cn:number, x:number, fin?:boolean}[]}
 */
function extraCnParts(A, M) {
  const parts = [];
  for (const pd of A.pods || [])
    for (const sg of pd.segs) {
      const A1 = Math.PI * sg.r1 * sg.r1,
        A2 = Math.PI * sg.r2 * sg.r2;
      if (Math.abs(A2 - A1) < 1e-12) continue;
      const xp = sg.x + (sg.len * A2 - sg.vol) / (A2 - A1);
      parts.push({ cn: (pd.k * 2 * (A2 - A1)) / A.Aref, x: isFinite(xp) ? xp : sg.x + sg.len / 2 });
    }
  for (const t of A.tubeFins || []) parts.push({ cn: t.n * t.cna1, x: t.x + tubeFinCp(t, M) * t.c, fin: true });
  return parts;
}
/**
 * The airframe's wall for the skin's heating in flight: thickness, heat capacity per volume and
 * thermal diffusivity. A design without a wall on file (entered by its outline, or saved before walls were kept)
 * counts as 2 mm of a paper or plastic tube.
 * @param {{t:number, rho:number}} [wall] the body's wall from the design file: thickness m, density kg/m³
 * @returns {{t:number, rhoC:number, alpha:number}}
 */
function skinWall(wall) {
  const t = wall && wall.t > 0 ? wall.t : 0.002,
    rho = wall && wall.rho > 0 ? wall.rho : 1300,
    th = wallThermal(rho);
  return { t, rhoC: rho * th.c, alpha: th.alpha };
}
/**
 * How fast the air heats the skin (drag-model.js): the heat transfer coefficient from the body's
 * own friction at the skin's temperature, and the adiabatic wall temperature the skin is heading for.
 * @param {object} A aerodynamic model from aero()
 * @param {number} v airspeed, m/s
 * @param {object} atm the air, from atmosphere()
 * @param {number} skinT the skin's temperature, K
 * @returns {{h:number, Taw:number}} W/m²·K, K
 */
export function skinHeating(A, v, atm, skinT) {
  v = Math.max(v, 0.01);
  const M = v / atm.a,
    cf = plateCf((v * A.L) / kinVisc(atm), A.L, A.segs[0] ? A.segs[0].rs : 0, M, A.blMode, skinT / atm.T);
  return { h: heatCoef(cf, atm.rho, v), Taw: atm.T * (1 + VD_R * 0.2 * M * M) };
}
/**
 * Kinematic viscosity of the air (Sutherland's law for the dynamic viscosity).
 * @param {{T:number, rho:number}} atm the air, from atmosphere()
 * @returns {number} m²/s
 */
function kinVisc(atm) {
  const mu = (1.458e-6 * Math.pow(atm.T, 1.5)) / (atm.T + 110.4);
  return mu / atm.rho;
}
/* Base drag of a blunt fin trailing edge. A fin's flat trailing edge is a two-dimensional base: its wake sheds vortices
   in a regular (periodic) street, which pulls the base pressure far lower than behind the rocket's round,
   three-dimensional base. Hoerner (Fluid-Dynamic Drag, ch. 3) correlates both against the friction drag of what lies
   ahead of the base, referred to the base area: 3-D C_Db = 0.029/√C_f, 2-D C_Db = 0.135/∛C_f. For a fin, the friction
   ahead of its trailing edge on that edge's area is C_f·2·chord/thickness (both faces). Below Mach 1 the edge takes the
   larger of the 2-D value and the two-dimensional base coefficient; across Mach 0.95–1 that is blended into NACA
   TN 3819's measured two-dimensional base pressure (fig. 5), which governs above. (Until build 354 Hoerner's value
   was scaled down across that range and the larger of the two taken, which let the drag dip by up to a fifth
   between Mach 0.95 and 1.05 before rising again.)
   Hoerner's rule was fitted to thin edges buried in thick boundary layers, and thicker edges measure more. Measured
   suction over the rule's, by the edge's thickness over the chord: about 1 at 1.4% (0.6 with a rough skin, 1.4 smooth) and 1.25 to
   1.7 at 4% (NACA TN 2074); 1.5 at 2.7% and 1.8 at 4% (TN 3550, each blunt wing less the sharp one); 1.5 at 6% (RM L50E19a,
   likewise); 1.9 at 10% (ARC R&M 3427). TE_THICK follows them. */
/* Checked against NACA TN 2074 (Smith & Schaefer, 1950): NACA 0012 sections cut off square at the rear, trailing
   edges 0.68, 1.40 and 4.01% of chord, Reynolds number 6 million. With the 0012's own drag as the friction ahead, the
   formula gives the measured base drag of the 0.68% edge, and reads 29% and 20% low for the 1.40% and 4.01% edges;
   the body correlation it replaces (0.12) read 60% low on the thickest. */
const FIN_TE_2D = true;
/* [edge thickness over the mean chord, factor on Hoerner's two-dimensional base drag], held flat past both ends */
const TE_THICK = [
  [0.015, 1],
  [0.04, 1.6],
  [0.06, 1.7],
  [0.1, 1.9],
];
/**
 * Factor on Hoerner's base drag for the thickness of a blunt trailing edge.
 * @param {number} tc edge thickness over the chord
 * @returns {number}
 */
function teThickFactor(tc) {
  let [x0, y0] = TE_THICK[0];
  for (const [x, y] of TE_THICK) {
    if (tc <= x) return x > x0 ? mix(y0, y, Math.max((tc - x0) / (x - x0), 0)) : y;
    [x0, y0] = [x, y];
  }
  return y0;
}
/* rounded trailing edges: the flow still breaks away from a rounded edge, but a little later and into a slightly
   narrower wake. NASA TN D-6637 (Prust & Helon, 1972) measured round and square trailing edges of the same thickness
   (11% of the throat width) on turbine stator blades: the round edge added 0.9 points of loss over a sharp edge, the
   square about 1.4 below 0.7 of critical velocity and 1.15 at 0.8, so a round edge keeps about 0.64–0.78 of a square
   edge's loss. 0.7 is the middle of that range (the earlier 0.5 had no published source). From Mach 1 a round edge has a
   square one's drag: ARC R&M 3427 (Nash and others, figure 45) measured a half-round against a square back, 10% of the
   chord thick, and their base pressures meet at Mach 1.0 and 1.1; SU2 (2-D, turbulent, a half-round against a square
   back, December 2026) puts the round's drag at 1.03 to 1.06 of the square's from Mach 1.05 to 1.5. The two are blended
   over the Mach numbers where the base pressure itself changes over (edge2DW). Below that 0.7 is unsure: figure 45's
   thick edge has about half the square one's suction at Mach 0.4 and half as much again at 0.9. */
const FIN_ROUND_TE = 0.7;
/**
 * Drag of a rounded fin trailing edge over a square one's of the same thickness: 0.7 up to Mach 0.95, 1 from Mach 1.
 * @param {number} M Mach number
 * @returns {number}
 */
const finRoundTe = (M) => mix(FIN_ROUND_TE, 1, edge2DW(M));
/**
 * Base drag coefficient of a blunt fin trailing edge, on the edge's area (span × thickness).
 * @param {number} M Mach number
 * @param {number} cb the body's base drag coefficient at M
 * @param {number} cf the fin's friction coefficient on its wetted area (with form factor)
 * @param {object} f fin set (mac: mean aerodynamic chord, t: thickness)
 * @returns {number}
 */
function finTeCp(M, cb, cf, f) {
  const w = edge2DW(M);
  if (!FIN_TE_2D || w >= 1 || !(cf > 0) || !(f.t > 0)) return cb;
  const cfx = (cf * 2 * f.mac) / f.t;
  return mix(Math.max(cb, (teThickFactor(f.t / f.mac) * 0.135) / Math.cbrt(cfx)), cb, w);
}
/**
 * A round of radius r on the leading edge of a sharp section (a beveled fin or a double wedge), tangent to the section's
 * faces, which meet at a half-angle δ: δ = atan((t/2)/(bevel length)) for a beveled fin (a fifth of the chord when the
 * bevel isn't given), atan(t/c) for a double wedge. Modified Newtonian theory (Lees) puts Cp,max·cos²θ on the round, θ
 * from the stagnation line: out to where the round meets the faces (θ = 90° − δ) that is k·Cp,max on its height 2r,
 * k = cos δ − cos³δ/3, where the sharp wedge it replaces had Cp,max·sin²δ on that height, cos δ of it. What the round
 * adds is the difference, (2/3)·cos³δ·Cp,max on 2r: never negative, nothing for r = 0, and for a very thin wedge the
 * rounded edge's own (2/3)·Cp,max. Both sides are taken by the same theory: the section's wave drag, by thin-airfoil
 * theory and held to the square edge's at the front (finK), is left as it is. Sweep by the independence principle:
 * cos²Λ on the frontal area span × 2r, with the Mach number normal to the edge. Like the rounded edge it adds nothing
 * below the drag rise (Hoerner, Fluid-Dynamic Drag, ch. III). The same construction as a spherically blunted nose
 * (tipCapCd).
 * Checked: (2/3)·Cp,max is within 1% of Barrowman's cylinder formula (OpenRocket's) from Mach 1.1 to 6.9 and about 3%
 * under what Gowen and Perkins measured on the front of a cylinder at Mach 2.9 (NACA TN 2960: 1.34 in all, about a
 * tenth of it on the back). On NASA TM X-27's 45° wing, whose leading-edge radius was raised from about 0.17% to 0.36%
 * of the chord over the outer 40% of the span, this gives 0.0006 at Mach 2 to 2.2, where the report measured less than
 * 0.001 to 0.0015.
 * @param {object} f fin set (t, mac, edge, bevLE, ler: the radius, m)
 * @returns {{r:number, add:number}} the radius (no more than half the thickness) and the drag it adds over Cp,max on 2r
 */
function finLeRound(f) {
  const r = Math.min(f.ler, f.t / 2),
    run = f.edge === "doublewedge" ? f.mac / 2 : f.bevLE > 0 ? f.bevLE : 0.2 * f.mac,
    cd = Math.cos(Math.atan2(f.t / 2, Math.max(run, 1e-9)));
  return { r, add: (2 / 3) * cd * cd * cd };
}
/* Wave drag of a beveled fin from its bevel lengths. Ackeret's thin-airfoil theory for a flat plate whose leading and
   trailing edges are beveled over fractions e1 and e3 of the chord gives Cd = (t/c)²/β · (1/e1 + 1/e3) (a double wedge,
   e1 = e3 = 0.5, gives the familiar 4; the default 20% bevels give 10). A short bevel is a steep wedge, where linear
   theory overstates the drag, so each bevel is held to at most what a flat edge of the same thickness costs: the
   leading bevel no more than a square leading edge (0.8 of stagnation pressure on its face), the trailing bevel no
   more than a blunt two-dimensional base. Without bevel lengths the section keeps the 20% bevels.
   The same theory splits any section's wave drag between its two ends: the drag is the chordwise sum of the surface
   slope squared, so the part of the chord that tapers in at the front and the part that tapers out at the back each
   add their own share, and a flat part between them adds nothing. A fin whose trailing edge is set apart from its
   section (a sharp leading edge with a square back, or a rounded front tapered at the back) therefore keeps the
   share of the end that is sharp: half of a double wedge's 4 or an airfoil's 16/3 (sections alike fore and aft), or
   the one bevel's 1/e. The other end takes its blunt-edge drag instead. */
/**
 * Supersonic wave-drag constant K of a fin set's section, in Cd = K·(t/c)²/β.
 * @param {object} f fin set (edge, tc, mac, and for beveled fins bevLE and bevTE in m)
 * @param {number} Mn Mach number normal to the leading edge
 * @param {number} beta √(Mn² − 1), at least 0.4
 * @param {number} cb2 two-dimensional base pressure coefficient at this Mach number
 * @param {boolean} [front=true] the leading edge is sharp
 * @param {boolean} [rear=true] the trailing edge is sharp
 * @returns {number}
 */
function finK(f, Mn, beta, cb2, front = true, rear = true) {
  const both = front && rear;
  if (both && (f.edge !== "beveled" || !(f.bevLE > 0 || f.bevTE > 0) || !(f.mac > 0) || !(f.tc > 0)))
    return finWaveK(f.edge);
  // one sharp end of an airfoil or a double wedge: half the section's
  if (!both && front && f.edge !== "beveled") return finWaveK(f.edge) / 2;
  if (!(f.mac > 0) || !(f.tc > 0)) return both ? finWaveK(f.edge) : 5;
  const e1 = Math.min(0.5, Math.max(f.bevLE > 0 ? f.bevLE / f.mac : 0.2, f.tc / (0.8 * stagCp(Mn) * beta))),
    e3 = Math.min(0.5, Math.max(f.bevTE > 0 ? f.bevTE / f.mac : 0.2, f.tc / (Math.max(cb2, 0.05) * beta)));
  return both ? 1 / e1 + 1 / e3 : front ? 1 / e1 : 1 / e3;
}
/**
 * Zero-angle drag coefficient of the rocket at a speed, split into friction, pressure and base drag.
 * @param {object} A aerodynamic model from aero()
 * @param {number} v airspeed, m/s
 * @param {object} atm the air, from atmosphere()
 * @param {number} [nozzleArea=0] nozzle exit area while a motor burns, m² (its exhaust fills that much of the base)
 * @param {number} [skinT] the skin's temperature, K (a flight follows it, skinHeating() above). Left out, the skin
 *   is fully heated (the adiabatic wall), as on a wind tunnel model.
 * @returns {{cd:number, friction:number, pressure:number, base:number}} coefficients on A.Aref
 */
export function cdParts(A, v, atm, nozzleArea = 0, skinT = 0) {
  /* an imported drag profile (RASAero II, OpenRocket, a CFD table): the whole rocket's Cd read off its curve at the
     Mach number, the motor-burning curve while it burns when the file has one. Held at its end values outside the
     Mach numbers it covers. Scaled by any calibration to a real flight, like the fixed Cd below. */
  if (A.curve) {
    const c = A.curve,
      y = nozzleArea > 0 && c.on ? c.on : c.off,
      M = Math.max(v, 0.01) / atm.a;
    /* Adjusted for altitude (when asked): the profile is the drag in sea-level air. Higher up the air is thinner and
       the Reynolds number lower, so skin friction is a larger coefficient; the rest of the drag (pressure, base)
       follows the Mach number. Added: this app's own skin friction for the rocket in the air it is flying through,
       less the same in sea-level air at the same Mach number. */
    let dF = 0;
    if (c.alt) {
      const O = (A._own = A._own || A.own());
      O._frRef = O._frRef || new Map();
      const ref = (k) => {
        if (!O._frRef.has(k)) O._frRef.set(k, cdParts(O, (k / 100) * SEA_LEVEL.a, SEA_LEVEL).friction);
        return O._frRef.get(k);
      };
      const k0 = Math.floor(M * 100),
        t = M * 100 - k0;
      dF = cdParts(O, Math.max(v, 0.01), atm, 0, skinT).friction - (ref(k0) * (1 - t) + ref(k0 + 1) * t);
    }
    return {
      cd: (curveAt(c.m, y, M) * c.k + dF) * (A.scale || 1),
      friction: 0,
      pressure: 0,
      base: 0,
      override: true,
      curve: true,
    };
  }
  // a fixed Cd for the whole rocket (from the design file): used as it is, scaled by any calibration to a real flight
  if (A.override > 0) return { cd: A.override * (A.scale || 1), friction: 0, pressure: 0, base: 0, override: true };
  v = Math.max(v, 0.01);
  const M = v / atm.a,
    nu = kinVisc(atm),
    q0 = stagCp(M),
    cb = baseCpBody(M),
    cb2 = baseCp2D(M),
    cbTe = baseCp2D(M, edge2DW),
    cbBase = baseCpRocket(A.baseB, M),
    S = A.Aref,
    // the friction (drag-model.js) takes the wall's temperature over the air's: the skin's own, or the adiabatic wall's
    vd = skinT > 0 ? skinT / atm.T : 1 + VD_R * 0.2 * M * M;
  /* where the transonic drag rise starts depends on the shape. Bodies: the transonic similarity rule (Oswatitsch) says
     flows over slender bodies match when (1 − M²) scales with (d/l)^(2/3), so a slender body's drag rise comes later than
     a stubby one's: the measured fineness-3 curves are read at an equivalent Mach number, 1 − M_eq² = (1 − M²)·(l/d ÷ 3)^(2/3).
     Fins: the drag-divergence Mach number of a section falls with thickness, about M_dd = 0.96 − 1.5·(t/c) (NACA 0006 ≈ 0.87,
     NACA 0012 ≈ 0.78), and the rise is complete a little past Mach 1. */
  const mEq = (m, f) => (m >= 1 ? m : Math.sqrt(Math.max(0, 1 - (1 - m * m) * Math.pow(Math.max(f, 0.5) / 3, 2 / 3))));
  const bodyFin = A.L / (2 * A.R),
    tr = transonic(mEq(M, bodyFin));
  // skin friction with form factors
  let friction = 0;
  const finCf = new Map(); // each fin set's friction coefficient on its wetted area (for its trailing-edge base drag)
  let ovr = 0;
  const skip = (it) => A.segs[it.seg] && A.segs[it.seg].cdo > 0; // per-part Cd overrides from the design file
  for (const sg of A.segs) {
    if (sg.cdo > 0) {
      ovr += sg.cdo;
      continue;
    }
    friction += plateCf((v * A.L) / nu, A.L, sg.rs, M, A.blMode, vd) * sg.wet;
  }
  friction *= A.ffBody;
  for (const f of A.fins) {
    if (f.cdo > 0) {
      ovr += f.cdo;
      continue;
    }
    const cfF = plateCf((v * f.mac) / nu, f.mac, f.rs, M, A.blMode, vd) * f.ff;
    friction += f.n * cfF * 2 * f.area;
    finCf.set(f, cfF);
  }
  friction /= S;
  // pressure and wave drag
  let pressure = 0,
    base = 0;
  for (const it of A.fore) {
    if (skip(it)) continue;
    /* a flat face: 0.8 of stagnation pressure where nothing stands ahead of it (a flat nose); behind a narrower
       section at least half its radius, the step's own drag. Between the two it is blended on the ratio of the
       radii, which is a guess at how the limits join: the step measurements are for a wall, and a slim body ahead
       of a blunt face (a spike) is known to shed much of the face's drag but isn't measured here. */
    const stepped = it.h > 0 ? mix(0.8 * q0, stepCd(M, it.h, it.x, v, nu), smooth01(it.rIn / 0.5)) : 0.8 * q0;
    if (it.step) {
      pressure += (stepped * it.area) / S;
      continue;
    }
    const wave = (m) => (it.blunt ? stagCp(m) * it.kN : bonneyCd(m, it.sig));
    if (it.nose) {
      let cdn = Math.max(it.sub, noseCdTR100(it.nose.shape, it.nose.param, mEq(M, it.nose.fin), it.nose.scale, M));
      // beyond the measured data, blend from Mach 4 to 6 into modified Newtonian theory: Cp,max·sin²θ over the nose (Lees)
      if (M > 4) cdn = mix(cdn, stagCp(M) * it.kN, smooth01((M - 4) / 2));
      // second-order shock-expansion from Mach 2 (fully by 2.5), for noses that come to a point
      if (M > NOSE_SE_M0 && !it.blunt) {
        const se = noseCdSE(it.nose, M);
        if (se != null) cdn = mix(cdn, se, smooth01((M - NOSE_SE_M0) / 0.5));
      }
      cdn = Math.max(it.sub, noseCdCfd(it.nose, M, cdn)); // CFD tables, where they reach
      if (it.nose.tipF > 0) cdn = (1 - it.nose.tipF) * cdn + it.nose.tipF * tipCapCd(M);
      pressure += (cdn * it.area) / S;
      continue;
    }
    // a flare short beside the boundary layer feels its slow air: the added part takes a step's measured relief
    const more = it.flare && M > 1 ? flareExcessAt(it.flare, M) * stepRelief(it.h, it.x, v, nu) : 0;
    pressure += (Math.min(M < 1 ? (1 - tr) * it.sub + tr * wave(1) : wave(M) + more, stepped) * it.area) / S;
  }
  for (const it of A.aft) {
    if (!skip(it)) base += (it.k * cb * it.area) / S;
  }
  // a Cd override on the last body part stands for all of that part's drag, the base behind it included (as
  // OpenRocket flies it)
  const lastOvr = A.segs.length > 0 && A.segs[A.segs.length - 1].cdo > 0;
  if (A.baseArea > 0 && !lastOvr) base += (cbBase * Math.max(A.baseArea - Math.min(nozzleArea, A.baseArea), 0)) / S;
  /* The pressure drag of a boattail ending at the base (boattailCd, above): linearized supersonic flow over its own
     outline with exact expansion from Mach 1.05 up, and a share of that below Mach 1. Until build 354 this was TR
     R-100's equation 1 for conical afterbodies, (0.010·θ + 0.00071·θ²)/M · [1 − (base radius / maximum radius)⁴]
     (the report prints 0.0010, a misprint its own figure 13(a) shows), faded in from Mach 0.88 to 1, and from Mach
     2.5 a fit to MIL-HDBK-762 figure 5-144. Equation 1 was 0.01 to 0.025 low on short boattails that leave most of
     the base (NASA TM X-1960), gave a curved boattail the drag of a cone between its end radii (two thirds to half
     of what NACA RM E51C06 and RM L51L03 measured), and gave none below Mach 0.88. Only the attached share of a
     cone steeper than 15° counts (the rest is already base area, above). */
  if (A.baseB && A.baseB.attT > 0 && A.baseB.wave && !lastOvr)
    pressure += (A.baseB.attT * boattailBoth(A.baseB.wave, M) * Math.PI * A.baseB.rF * A.baseB.rF) / S;
  for (const f of A.fins) {
    if (f.cdo > 0) continue;
    const Mn = M * f.cosL,
      c2 = f.cosL * f.cosL,
      edge = (f.n * f.s * f.t) / S,
      Mdd = Math.max(0.6, 0.96 - 1.5 * f.tc),
      trF = smooth01((Mn - Mdd) / (1.06 - Mdd));
    /* The two ends of the section. The leading edge is the section's (square, rounded, or sharp for an airfoil, a
       beveled fin and a double wedge). The trailing edge is the section's too unless it is set apart: a sharp
       leading edge with a square or rounded back (many sounding-rocket fins), or a rounded front tapered to a sharp
       edge at the back. Each end takes its own term. */
    const leBlunt = f.edge === "square" || f.edge === "rounded",
      te = f.edgeTE || (leBlunt ? f.edge : "sharp");
    if (f.edge === "square") {
      /* Below the drag rise: 0.4 of stagnation pressure, what a blunt leading edge adds over a rounded one on long
         rectangular sections tested between walls (Hoerner, Fluid-Dynamic Drag, ch. III, figure 22: the flow closes
         again on the sides once the section is 2.5 thicknesses long). Above it, 0.8: a flat face in
         three-dimensional flow. Hoerner's figure 23 also shows a
         corner radius of 0.2 of the thickness is enough to lose the penalty, which is why a rounded leading edge has
         none below Mach 1. */
      pressure += (0.4 + 0.4 * trF) * stagCp(Mn) * c2 * edge;
    } else if (f.edge === "rounded") {
      /* The measured curve on the edge-normal Mach number (roundEdgeCd), so the drag rises from the round's own
         critical speed instead of stepping on at the thin section's drag divergence (until build 350 nothing below
         it, then (2/3)·Cp,stag: too little from an edge-normal Mach 0.6 to 1.0, a little too much at 1.1 to 1.3). */
      pressure += roundEdgeCd(Mn) * c2 * edge;
    } else if (f.ler > 0 && (f.edge === "beveled" || f.edge === "doublewedge")) {
      // a round of radius r on the front of a sharp section (finLeRound)
      const lr = finLeRound(f);
      pressure += lr.add * stagCp(Mn) * trF * c2 * ((f.n * f.s * 2 * lr.r) / S);
    }
    if (te === "square") base += finTeCp(M, cbTe, finCf.get(f), f) * edge;
    else if (te === "rounded") base += finRoundTe(M) * finTeCp(M, cbTe, finCf.get(f), f) * edge;
    if (!leBlunt || te === "sharp") {
      /* Wave drag of sharp-edged fins: linear (thin-wing) theory for the fin's own outline and section, by the
         supersonic area rule (finWave3D in drag-model.js, where its sources and checks are). It gives a swept fin
         less drag than thin-airfoil theory while its edges are swept behind the Mach line, a peak as the Mach line
         passes each edge and ridge, and thin-airfoil theory's K·(t/c)²/β at high Mach numbers. Until build 341 the
         app used thin-airfoil theory held, below the Mach number that puts the Mach line on the leading edge, at
         its value there: flat where six wings measured in flight rise two to tenfold from Mach 1.1 to 1.7 (NACA
         TN 3697). Near Mach 1 linear theory runs to infinity, so β is held at the sonic plateau: never under
         ∛((γ + 1)·M²·t/c), where the transonic similarity parameter (M² − 1)/[(γ + 1)·M²·t/c]^(2/3) is 1, and never
         under 0.4 (Mach 1.08). Transonic small-disturbance theory for a two-dimensional double wedge
         (MIL-HDBK-762 figure 5-132) has the drag flat at exactly linear theory's value there from that parameter's
         0 to about 1.3, then within about 20% of linear theory to 3 and on it from 4 (4/√ of it); in McDevitt's
         units that plateau is 3.0–3.2, which is what Report 1253 measured on long rectangular wings (3.07–3.3).
         Until build 347 β was held only at 0.4, which put a fin thicker than about 3% of its chord above that
         plateau (30% at 6%, 55% at 10%): the drag RM L50E19a's 6% diamond and circular-arc wings add from Mach
         0.75 to 1.5 was 0.060 and 0.096 too much on average, 0.045 and 0.068 with the plateau (Nov 26, 2026).
         The drag rises to that value from the section's drag-divergence Mach number to Mach 1.05, where Missile
         DATCOM's fin method also puts the full value. Figure 5-132's own rise below Mach 1 was tried in its place
         and not kept: it brings the full value in earlier, and three-dimensional wings don't follow it (the
         circular-arc wing went to 0.141 too much; McDevitt's measured chart, the larger term below, holds there).
         A fin with one blunt end, or bevels too short for the flow to stay on (finK), takes the same share of the
         whole section's drag that thin-airfoil theory gives it. */
      const bEff = Math.max(Math.sqrt(Math.max(M * M - 1, 0)), 0.4, Math.cbrt(2.4 * M * M * Math.min(f.tc, 0.12))),
        rise = smooth01((M - Mdd) / (1.05 - Mdd));
      /* Through Mach 1 thin-airfoil theory doesn't hold: the drag there goes as (t/c)^(5/3) and depends on how
         stubby the fin is. It is read from NACA Report 1253's correlation of 22 rectangular wings (finTransonic),
         with the aspect ratio of two panels joined at the root, 2·span²/area. Past the chart's end it eases back
         toward the linear value; the larger of the two terms is used.
         Sweep: the chart's wings are unswept. A fin swept past 30° takes the chart at M·√r and r⁵ of its drag,
         r = cos Λ / cos 30° (the sweep rule fitted to the RM-10's 60° fins, units-and-fin-edges.js), which delays
         and weakens the rise; the 45° fins of TR R-100 figure 5 show none below Mach 0.97.
         Until build 307 the level was set from the drag the Arcas model's fins add near Mach 1 (NASA TN D-4013, 0.03
         on the fin area) and only the chart's trend with aspect ratio was used. That is several times the chart, and
         it put twice the measured drag on a slender missile model with stubby fins at Mach 0.9 (NASA
         TM-2005-213541; its fins were then entered 6.7% thick, though they taper to a point and average 3.6%: found in
         build 351), where the chart agrees with the measurement. The Arcas fins sit on a 15° boattail and carry
         grit strips, so what they add is more than their own wave drag.
         The chart is for airfoil sections; a beveled plate or a double wedge is taken to follow it too. A fin with a
         blunt front and a tapered back has its leading edge's own rise through Mach 1 instead (above). Nothing
         measured says how a blunt back changes the rise of a sharp-nosed fin, so it is left whole. */
      const k2 = finK(f, Math.max(M, 1.05), bEff, cb2, !leBlunt, te === "sharp"),
        lin = rise > 0 ? rise * (f.wave ? (finWave3D(f.wave, bEff) * k2) / f.wave.k2d : (k2 * f.tc * f.tc) / bEff) : 0,
        tcT = Math.min(f.tc, 0.12),
        sw = finSweepRatio(f.cosL),
        t23 = Math.pow(tcT, 2 / 3),
        mEnd = Math.sqrt(1 + t23) / Math.sqrt(sw), // where the chart ends, (M² − 1)/(t/c)^(2/3) = 1
        peak = leBlunt
          ? 0
          : finTransonic((M * M * sw - 1) / t23, ((2 * f.s * f.s) / f.area) * Math.cbrt(tcT)) *
            Math.pow(tcT, 5 / 3) *
            Math.pow(sw, FIN_SWEEP_N) *
            (M > mEnd ? Math.exp(-(M - mEnd) / 0.2) : 1);
      pressure += (Math.max(lin, peak) * f.n * f.area) / S;
    }
  }
  // pods and side boosters: each copy's skin friction (with its own form factor), nose and transition pressure drag, and base
  for (const pd of A.pods || []) {
    const trP = transonic(mEq(M, pd.L / (2 * pd.R)));
    let fr = 0;
    for (const sg of pd.segs) fr += plateCf((v * pd.L) / nu, pd.L, sg.rs, M, A.blMode, vd) * sg.wet;
    friction += (pd.k * fr * pd.ffBody) / S;
    for (const it of pd.fore) {
      let cd;
      if (it.step) cd = 0.8 * q0;
      else if (it.nose) {
        cd = Math.max(it.sub, noseCdTR100(it.nose.shape, it.nose.param, mEq(M, it.nose.fin), it.nose.scale, M));
        if (M > 4) cd = mix(cd, stagCp(M) * it.kN, smooth01((M - 4) / 2));
        cd = Math.max(it.sub, noseCdCfd(it.nose, M, cd));
      } else {
        const wave = (m) => (it.blunt ? stagCp(m) * it.kN : bonneyCd(m, it.sig));
        cd = M < 1 ? (1 - trP) * it.sub + trP * wave(1) : wave(M);
      }
      pressure += (pd.k * cd * it.area) / S;
    }
    for (const it of pd.aft) base += (pd.k * it.k * cb * it.area) / S;
    base += (pd.k * cb * pd.baseArea) / S;
  }
  // tube fins (tubeFinAero above): friction on each tube's outside; the flow through it (Darcy–Weisbach, with the
  // Swamee–Jain friction factor); 0.7 of the stagnation and base pressure on its front face; and both on the gap at the body
  for (const t of A.tubeFins || []) {
    if (t.cdo > 0) {
      ovr += t.cdo;
      continue;
    }
    friction += (t.n * plateCf((v * t.c) / nu, t.c, t.rs, M, A.blMode, vd) * t.wet) / S;
    let inner = 0;
    if (t.inner > 1e-10) {
      // laminar pipe flow (64/Re) below Re 2300, as for launch lugs: the Swamee–Jain formula is for turbulent flow
      // and runs away below a Reynolds number of about 10
      const Re = Math.max((v * 2 * t.ri) / nu, 1),
        fd = Re < 2300 ? 64 / Re : 0.25 / Math.log10((t.rs || 0) / (3.7 * 2 * t.ri) + 5.74 / Math.pow(Re, 0.9)) ** 2;
      inner = ((fd * t.c) / (2 * t.ri)) * t.inner;
    }
    pressure += (t.n * (inner + 0.7 * (q0 + cb) * t.front + (q0 + cb) * t.gap)) / S;
  }
  for (const bt of A.buttons)
    if (bt.cdo > 0) ovr += bt.cdo;
    else pressure += (buttonCd(M) * blFactor(bt.h, bt.x, v, nu) * bt.front) / S;
  for (const b of A.bumps || []) if (!b.fly) pressure += (bumpCd(b, M) * blFactor(b.h, b.x, v, nu) * b.front) / S; // a fly-away guide is gone in flight
  for (const lg of A.lugs) {
    if (lg.cdo > 0) {
      ovr += lg.cdo;
      continue;
    }
    const n = lg.n || 1,
      h = 2 * lg.ro,
      F = blFactor(h, lg.x ?? A.L / 2, v, nu);
    // a rail-type lug is a solid slider: the long box's drag (Hoerner) on its width × height, like a protuberance
    if (lg.rail) {
      pressure += (n * F * bumpCd({ shape: "long" }, M) * (lg.w || h) * h) / S;
      continue;
    }
    const ann = Math.PI * (lg.ro * lg.ro - lg.ri * lg.ri),
      ai = Math.PI * lg.ri * lg.ri;
    let inner = 0;
    if (ai > 1e-12) {
      const Re = Math.max((v * 2 * lg.ri) / nu, 1);
      const fd = Re < 2300 ? 64 / Re : 0.316 / Math.pow(Re, 0.25);
      inner = ((fd * lg.len) / (2 * lg.ri)) * ai;
    }
    pressure += (n * F * (0.8 * q0 * ann + inner)) / S;
    base += (n * F * cb * ann) / S;
  }
  pressure += A.otherCd + ovr;
  const k = A.scale || 1; // drag calibrated from a real flight of this rocket
  return { cd: (friction + pressure + base) * k, friction: friction * k, pressure: pressure * k, base: base * k };
}
/* fin lift with Mach number. Subsonic: Diederich's formula with Prandtl–Glauert compressibility, the form Barrowman (1967)
   uses, CNα ∝ 1/(1 + √(1 + (β·X)²)), β = √(1 − M²). Supersonic: the linear-theory form (Ackeret) with the tip-loss factor
   (1 − 1/(2·AR·β)) for a finite panel, β = √(M² − 1). Ackeret's 2-D value is 4/β; fins on a body lose part of that at
   supersonic speed, so an earlier version used a cautious 2.5/β. Against NASA wind-tunnel data for the Arcas sounding
   rocket (TN D-4014, Mach 1.5–4.63, two body lengths), the full 4/β puts the center of pressure within 2% of body length
   of the measured one at every Mach number, where 2.5/β put it 6–19% too far forward. Those fins are thin with sharp
   (double-wedge) edges, which is what the theory assumes. Blunt edges were expected to lose some of it, but NASA TM X-653
   (Ames, Mach 0.6–5.8) measured fins with round leading edges giving as much or more lift than the same fins with sharp
   edges at every supersonic Mach number, so rounded edges get 4/β too (the app still comes out a little conservative
   against that data). There is no data for square edges, so they keep the cautious 2.5/β, which errs toward a lower
   stability margin. (OpenRocket's supersonic margins come out lower than 4/β.) Subsonic and supersonic are blended across Mach 0.9–1.5. The fin's center of pressure moves
   from a quarter of the mean chord toward Barrowman's supersonic location, x/c = (AR·β − 0.67)/(2·AR·β − 1). */
const FIN_SUB_M = 0.9,
  FIN_SUP_M = 1.5,
  FIN_SUP_K_SHARP = 4,
  FIN_SUP_K_BLUNT = 2.5;
/**
 * The supersonic fin lift constant for a fin set's edge shape (FIN_SUP_K_SHARP or FIN_SUP_K_BLUNT).
 */
const finSupK = (f) => (f.edge === "square" ? FIN_SUP_K_BLUNT : FIN_SUP_K_SHARP);
/* Supersonic lift slope of a fin from linear theory, for any taper and sweep: the generalized charts of
   MIL-HDBK-762 (Design of Aerodynamically Stabilized Free Rockets, 1990), figure 5-35 (its reference 20; the
   same charts as USAF DATCOM's for wings), for the wing the two fin panels make joined at the root. One chart for
   each taper ratio (tip chord over root chord: 0, 0.25, 0.5, 1), a curve for each value of aspect ratio × tan Λ
   (Λ the leading edge's sweep). While the leading edge is behind the Mach line (β < tan Λ) a chart gives
   tan Λ·CNα against β/tan Λ, down to the slender-wing value, π·AR/2, as β goes to zero; once the Mach line has
   passed it, β·CNα against tan Λ/β, up to thin-airfoil theory's 4 at high Mach numbers. Read off the charts at
   β/tan Λ = 0, 0.25, 0.5, 0.75, 1 and tan Λ/β = 0.75, 0.5, 0.25, 0 (nine values a curve, about ±0.1; the delta's row
   is the exact 2π/E). The curve marked "unswept T.E." on each chart is the fin whose trailing edge is square to
   the flow: aspect ratio × tan Λ = 4·(1 − λ)/(1 + λ).
   Until build 341 every fin had 4/β with a rectangular wing's tip loss, which is right for an unswept fin and
   for any fin well past its Mach line, and too much for a swept fin just above Mach 1: 42–61% too much normal
   force on the RM-10 (60° fins of constant chord) from Mach 1.5 to 2, with its center of pressure 5–7% of the
   length too far aft (NACA RM L54I03). */
const FIN_SUP_CHART = [
  [
    0,
    [
      [0.25, [0.39, 0.39, 0.4, 0.42, 0.45, 0.53, 0.82, 1.75, 4]],
      [0.5, [0.79, 0.79, 0.8, 0.82, 0.88, 1.05, 1.5, 2.6, 4]],
      [1, [1.57, 1.58, 1.62, 1.7, 1.82, 2.1, 2.85, 3.75, 4]],
      [2, [3.14, 3.15, 3.18, 3.25, 3.38, 3.5, 3.7, 3.9, 4]],
      [3, [4.7, 5.05, 4.75, 4.2, 3.68, 3.85, 3.95, 4, 4]],
      [4, [6.28, 5.84, 5.19, 4.53, 4, 4, 4, 4, 4]],
      [5, [6.28, 6.25, 5.6, 4.9, 4.25, 4.15, 4.08, 4.02, 4]],
      [6, [6.28, 6.3, 6.0, 5.2, 4.47, 4.3, 4.15, 4.05, 4]],
    ],
  ],
  [
    0.25,
    [
      [0.25, [0.39, 0.39, 0.39, 0.39, 0.4, 0.5, 0.88, 1.85, 4]],
      [0.5, [0.79, 0.78, 0.78, 0.8, 0.86, 1.05, 1.65, 3.05, 4]],
      [1, [1.57, 1.56, 1.62, 1.72, 1.81, 2.4, 3.3, 3.85, 4]],
      [2, [3.14, 3.55, 3.68, 3.45, 3.17, 3.55, 3.8, 3.95, 4]],
      [2.4, [3.77, 4.25, 4.15, 3.8, 3.41, 3.7, 3.9, 3.97, 4]],
      [3, [4.67, 5.0, 4.6, 4.1, 3.65, 3.9, 3.98, 4, 4]],
      [4, [5.38, 5.45, 5.25, 4.6, 4.02, 4.15, 4.1, 4, 4]],
      [5, [5.55, 5.6, 5.5, 4.95, 4.35, 4.4, 4.2, 4.02, 4]],
      [6, [5.7, 5.75, 5.72, 5.3, 4.65, 4.6, 4.3, 4.05, 4]],
    ],
  ],
  [
    0.5,
    [
      [0.25, [0.39, 0.38, 0.37, 0.38, 0.4, 0.5, 0.85, 1.9, 4]],
      [0.5, [0.79, 0.78, 0.79, 0.82, 0.87, 1.1, 1.75, 3.0, 4]],
      [1, [1.57, 1.65, 1.78, 1.88, 1.93, 2.45, 3.05, 3.7, 4]],
      [4 / 3, [2.09, 2.1, 2.4, 2.5, 2.45, 2.95, 3.45, 3.85, 4]],
      [2, [3.14, 3.5, 3.5, 3.25, 3.0, 3.4, 3.75, 3.95, 4]],
      [3, [4.45, 4.45, 4.35, 3.9, 3.5, 3.85, 4, 4, 4]],
      [4, [4.88, 4.85, 4.7, 4.4, 3.97, 4.2, 4.15, 4, 4]],
      [5, [5.1, 5.1, 5.0, 4.8, 4.33, 4.45, 4.25, 4.02, 4]],
      [6, [5.2, 5.25, 5.25, 5.2, 4.65, 4.65, 4.35, 4.05, 4]],
    ],
  ],
  [
    1,
    [
      [0.25, [0.39, 0.41, 0.46, 0.53, 0.64, 0.8, 1.05, 1.75, 4]],
      [0.5, [0.79, 0.83, 0.92, 1.05, 1.22, 1.45, 2.1, 3.0, 4]],
      [1, [1.57, 1.58, 1.68, 1.83, 2.03, 2.45, 3.0, 3.55, 4]],
      [2, [3.14, 3.07, 3.03, 3.0, 2.9, 3.3, 3.7, 3.9, 4]],
      [3, [3.73, 3.8, 3.6, 3.5, 3.44, 3.75, 4, 4, 4]],
      [4, [4.1, 4.15, 4.0, 3.92, 3.91, 4.15, 4.2, 4.05, 4]],
      [5, [4.38, 4.4, 4.3, 4.22, 4.26, 4.45, 4.35, 4.05, 4]],
      [6, [4.48, 4.5, 4.45, 4.45, 4.47, 4.7, 4.45, 4.05, 4]],
    ],
  ],
];
/**
 * Linear theory's supersonic lift slope of a fin (the charts above), on the fin's own area.
 * @param {number} AR aspect ratio of the two panels joined at the root, 2·span²/area
 * @param {number} tanL tan of the leading edge's sweep
 * @param {number} lam taper ratio, tip chord over root chord (0 to 1)
 * @param {number} beta √(M² − 1)
 * @returns {number} CNα per radian
 */
function finSupCna(AR, tanL, lam, beta) {
  // an unswept fin, or one with almost no span: a rectangular wing's 4/β with its tip loss (exact for β·AR ≥ 1)
  const rect = (4 / beta) * Math.max(0.5, 1 - 1 / (2 * AR * beta)),
    p = AR * tanL;
  if (!(tanL > 1e-6) || !(p > 1e-6)) return rect;
  const sub = beta < tanL,
    x = sub ? beta / tanL : tanL / beta, // 0 to 1 on either side of the Mach line reaching the leading edge
    u = sub ? 4 * x : 4 + 4 * (1 - x), // place along the nine values
    i = Math.min(Math.floor(u), 7),
    row = (r) => r[i] + (r[i + 1] - r[i]) * (u - i);
  // one chart at this aspect ratio × tan Λ; below its first curve the slender-wing proportion to it
  const chart = (rows) => {
    const q = Math.min(p, rows[rows.length - 1][0]);
    if (q <= rows[0][0]) return row(rows[0][1]);
    let k = 1;
    while (rows[k][0] < q) k++;
    const t = (q - rows[k - 1][0]) / (rows[k][0] - rows[k - 1][0]);
    return row(rows[k - 1][1]) * (1 - t) + row(rows[k][1]) * t;
  };
  const C = FIN_SUP_CHART,
    l = Math.min(Math.max(lam, 0), 1);
  let k = 1;
  while (C[k][0] < l) k++;
  const t = (l - C[k - 1][0]) / (C[k][0] - C[k - 1][0]),
    v = (chart(C[k - 1][1]) * (1 - t) + chart(C[k][1]) * t) / (sub ? tanL : beta);
  // under the charts' first curve (aspect ratio × tan Λ of 0.25) the fin is nearly unswept: toward the rectangular wing
  return p >= 0.25 ? v : rect + (v - rect) * (p / 0.25);
}
/**
 * A fin set's normal-force slope at a Mach number relative to its incompressible value, and how far its center
 * of pressure moves aft.
 * @param {object} f fin set (from aero())
 * @param {number} M Mach number
 * @returns {{k:number, dx:number}} slope ratio, and CP shift aft (m)
 */
export function finLiftRatio(f, M) {
  // fin normal-force slope at Mach M over its incompressible value, and the fin CP shift aft (m)
  const X = f.cnX,
    base = 1 + Math.sqrt(1 + X * X),
    AR = (2 * f.s * f.s) / Math.max(f.area, 1e-9);
  const sub = (m) => {
    const b = Math.sqrt(Math.max(1 - m * m, 0));
    return base / (1 + Math.sqrt(1 + (b * X) ** 2));
  };
  // supersonic slope per fin area from linear theory's charts (finSupCna; a square-edged fin keeps 2.5/4 of it);
  // the incompressible slope per fin area is 2π·AR/(2 + √(4 + (2X)²))
  const tanL = Math.sqrt(Math.max(1 - f.cosL * f.cosL, 0)) / Math.max(f.cosL, 1e-6),
    lam = f.a > 0 && f.s > 0 ? (2 * f.area) / (f.s * f.a) - 1 : 1;
  const sup = (m) => {
    const b = Math.sqrt(m * m - 1),
      inc = (2 * Math.PI * AR) / (2 + Math.sqrt(4 + 4 * X * X));
    return ((finSupK(f) / 4) * finSupCna(AR, tanL, lam, b)) / inc;
  };
  const cpS = (m) => {
    const ab = AR * Math.sqrt(m * m - 1);
    return f.mac * (Math.max(0.25, Math.min(0.5, (ab - 0.67) / (2 * ab - 1))) - 0.25);
  };
  if (M <= FIN_SUB_M) return { k: sub(M), dx: 0 };
  if (M >= FIN_SUP_M) return { k: sup(M), dx: cpS(M) };
  const w = smooth01((M - FIN_SUB_M) / (FIN_SUP_M - FIN_SUB_M));
  return { k: sub(FIN_SUB_M) * (1 - w) + sup(FIN_SUP_M) * w, dx: cpS(FIN_SUP_M) * w };
}
/**
 * Two-dimensional lift slope of a fin strip at a Mach number, relative to 2π (Prandtl–Glauert below Mach 1,
 * Ackeret above, blended between). Used for roll damping.
 * @param {number} M
 * @returns {number}
 */
function stripLiftRatio(M) {
  const sub = (m) => 1 / Math.sqrt(1 - m * m),
    sup = (m) => 4 / Math.sqrt(m * m - 1) / (2 * Math.PI);
  if (M <= FIN_SUB_M) return sub(M);
  if (M >= FIN_SUP_M) return sup(M);
  const w = smooth01((M - FIN_SUB_M) / (FIN_SUP_M - FIN_SUB_M));
  return sub(FIN_SUB_M) * (1 - w) + sup(FIN_SUP_M) * w;
}
/**
 * An imported center of pressure and normal-force slope (RASAero II's) in place of this app's own, at a Mach number.
 * The totals are the imported ones; how they are shared among the parts is this app's own, every part's slope scaled
 * alike and every part moved by the same distance, so what needs the parts (pitch damping, the fins' share) still has
 * them. The body's lift across the flow at an angle is added by the callers as before.
 * @param {object} A aerodynamic model (stab: the imported curves, or null)
 * @param {object} r this app's own (cnaParts)
 * @param {number} M Mach number
 * @returns {object} r, or the same with the imported totals
 */
function importedCna(A, r, M) {
  const c = A.stab;
  if (!c || !(r.cn > 0)) return r;
  const cn = curveAt(c.m, c.cna, M) * c.k,
    cp = curveAt(c.m, c.cp, M);
  if (!(cn > 0) || !(cp > 0)) return r;
  const k = cn / r.cn,
    dx = cp - r.cp;
  return {
    ...r,
    parts: r.parts.map((p) => ({ ...p, cn: p.cn * k, x: p.x + dx })),
    cn,
    cp,
    cnFin: r.cnFin * k,
    momFin: (r.momFin + r.cnFin * dx) * k,
    imported: true,
  };
}
/**
 * cnaParts() cached per design in 0.01-Mach steps (an imported center of pressure and normal-force slope in its place
 * when the design flies with one).
 * @param {object} A aerodynamic model
 * @param {number} M Mach number
 * @returns {object} see cnaParts
 */
export function cnaPartsM(A, M) {
  A._cnM = A._cnM || new Map();
  const key = Math.round(Math.max(M, 0) * 100);
  if (A._cnM.has(key)) return A._cnM.get(key);
  const r = importedCna(A, cnaParts(A, key / 100), key / 100);
  if (A._cnM.size > 800) A._cnM.clear();
  A._cnM.set(key, r);
  return r;
}
/**
 * rollParts() cached per design in 0.01-Mach steps.
 * @param {object} A aerodynamic model
 * @param {number} M Mach number
 * @returns {object} see rollParts
 */
export function rollPartsM(A, M) {
  A._rpM = A._rpM || new Map();
  const key = Math.round(Math.max(M, 0) * 100);
  if (A._rpM.has(key)) return A._rpM.get(key);
  const r = rollParts(A, key / 100);
  if (A._rpM.size > 800) A._rpM.clear();
  A._rpM.set(key, r);
  return r;
}
/* ---------- the body's own lift above Mach 1 ----------
   Slender-body theory gives a nose 2 per radian at every speed and a cylinder nothing. Above Mach 1 a nose with a
   cylinder behind it carries more, and further aft: MIL-HDBK-762 (Design of Aerodynamically Stabilized Free
   Rockets), figures 5-4 and 5-5, for tangent ogive-cylinders, from measurements (its reference 5; stated accuracy
   ±10% in the slope and half a caliber in the center of pressure). Read off the charts at the crossings of their
   two families of curves: a = d·β/(nose length), b = (cylinder length)/(d·β), β = √(M² − 1). */
const BODY_A = [0, 0.25, 0.5, 1, 1.5, 2],
  BODY_B = [0, 0.5, 1, 2, 3, 4, 6],
  BODY_CN = [
    [2, 2, 2, 2, 2, 2, 2],
    [2.31, 2.49, 2.55, 2.58, 2.58, 2.57, 2.55],
    [2.5, 2.67, 2.875, 3.04, 3.07, 3.08, 3.03],
    [2.42, 2.75, 3.0, 3.27, 3.41, 3.5, 3.545],
    [2.15, 2.64, 2.97, 3.31, 3.54, 3.67, 3.73],
    [1.8, 2.54, 2.9, 3.35, 3.56, 3.68, 3.8],
  ],
  // center of pressure from the nose tip, in nose lengths (the a = 1.5 and 2 curves stop at b = 3: held there)
  BODY_XCP = [
    [0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45],
    [0.49, 0.495, 0.497, 0.498, 0.5, 0.5, 0.498],
    [0.54, 0.588, 0.627, 0.678, 0.692, 0.694, 0.694],
    [0.527, 0.686, 0.77, 0.877, 0.929, 0.957, 0.977],
    [0.515, 0.657, 0.857, 1.035, 1.105, 1.105, 1.105],
    [0.505, 0.62, 0.915, 1.11, 1.173, 1.173, 1.173],
  ];
// cone-cylinder bodies: figures 5-6 and 5-7 of the same handbook, same parameters and grid
const CONE_CN = [
    [1.97, 1.97, 1.97, 1.97, 1.97, 1.97, 1.97],
    [1.96, 2.09, 2.2, 2.36, 2.33, 2.28, 2.26],
    [1.94, 2.25, 2.52, 2.78, 2.78, 2.67, 2.57],
    [1.9, 2.45, 2.85, 3.35, 3.58, 3.68, 3.68],
    [1.88, 2.46, 2.92, 3.58, 4.0, 4.0, 4.0],
    [1.87, 2.47, 2.97, 3.7, 4.28, 4.28, 4.28],
  ],
  CONE_XCP = [
    [0.667, 0.667, 0.667, 0.667, 0.667, 0.667, 0.667],
    [0.668, 0.703, 0.733, 0.766, 0.77, 0.77, 0.77],
    [0.675, 0.746, 0.8, 0.896, 0.944, 0.962, 0.965],
    [0.692, 0.83, 0.935, 1.077, 1.17, 1.225, 1.225],
    [0.7, 0.92, 1.053, 1.2, 1.268, 1.268, 1.268],
    [0.7, 1.0, 1.16, 1.315, 1.315, 1.315, 1.315],
  ];
function bodyChart(tbl, a, b) {
  const at = (v, g) => {
    const x = Math.min(Math.max(v, g[0]), g[g.length - 1]);
    let i = 0;
    while (i < g.length - 2 && x > g[i + 1]) i++;
    return [i, (x - g[i]) / (g[i + 1] - g[i])];
  };
  const [i, u] = at(a, BODY_A),
    [j, v] = at(b, BODY_B);
  return (
    tbl[i][j] * (1 - u) * (1 - v) +
    tbl[i + 1][j] * u * (1 - v) +
    tbl[i][j + 1] * (1 - u) * v +
    tbl[i + 1][j + 1] * u * v
  );
}
/* ---------- the lift the fins put on the body, above Mach 1 ----------
   Pitts, Nielsen and Kaattari, NACA Report 1307 (1957). Barrowman's factor 1 + r/(s + r) is the lift of the fins in
   the presence of the body, K_W(B). The report adds K_B(W), the lift the fins induce on the body beside and behind
   them: by slender-body theory (its equation 21) at subsonic speeds and for low aspect ratios, and above Mach 1,
   when βA(1 + λ)(1/(βm) + 1) > 4, from the pressure field of each fin carried onto the body between the Mach lines
   from the root chord's leading and trailing edges (the planar model, its equations 23 and 25, integrated here
   numerically; the closed forms 24 and 26 are their integrals). The body behind the fins is counted as far as it
   goes: the report's "afterbody" and "no afterbody" cases are the two ends of that. */
const GL = (() => {
  // Gauss–Legendre nodes and weights on (0, 1)
  const n = 24,
    x = [],
    w = [];
  for (let i = 0; i < n; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)),
      pp = 1;
    for (let it = 0; it < 50; it++) {
      let p1 = 1,
        p2 = 0;
      for (let j = 0; j < n; j++) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j + 1) * z * p2 - j * p3) / (j + 1);
      }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const dz = p1 / pp;
      z -= dz;
      if (Math.abs(dz) < 1e-15) break;
    }
    x.push((z + 1) / 2);
    w.push(1 / ((1 - z * z) * pp * pp));
  }
  return { x, w };
})();
/** K_W(B) by slender-body theory (Report 1307, equation 14), τ = body radius / (radius + exposed span). */
function kwSlender(t) {
  if (!(t > 1e-6)) return 1;
  if (t > 0.999) return 2;
  return (
    ((2 / Math.PI) *
      ((1 + t ** 4) * (0.5 * Math.atan(0.5 * (1 / t - t)) + Math.PI / 4) - t * t * (1 / t - t + 2 * Math.atan(t)))) /
    (1 - t) ** 2
  );
}
/**
 * The lift the fins put on the body, and where it acts (Report 1307).
 * @param {object} A aerodynamic model
 * @param {object} f fin set
 * @param {number} rf body radius at the fins
 * @param {number} cnW the fins' own lift slope without the body (per radian, on A.Aref)
 * @param {number} M Mach number
 * @returns {{cn:number, x:number}} lift slope on A.Aref and its station from the nose tip
 */
function bodyCarry(A, f, rf, cnW, M) {
  const s = f.s,
    cr = f.a,
    t = rf / (s + rf);
  if (!(rf > 0) || !(s > 0) || !(cr > 0)) return { cn: 0, x: f.xLead };
  const kb = (1 + t) ** 2 - kwSlender(t),
    tanL = Math.sqrt(Math.max(1 - f.cosL * f.cosL, 0)) / Math.max(f.cosL, 1e-6),
    ct = Math.max((2 * f.area) / s - cr, 0),
    lam = ct / cr,
    AR = (2 * s * s) / f.area;
  // subsonic: where the images of the fins' quarter-chord lifting line act (appendix D, equation D5)
  const xSub = (() => {
    const tq = tanL + (ct - cr) / (4 * s);
    let num = 0,
      den = 0;
    for (let i = 0; i < GL.x.length; i++) {
      // η from r to r + s; u² substitution for the square-root end at the tip
      const u = GL.x[i],
        e = s * (1 - u * u),
        g = (Math.sqrt(Math.max(s * s - e * e, 0)) / (rf + e) ** 2) * 2 * u * s * GL.w[i];
      num += g * e;
      den += g;
    }
    return cr / 4 + (den > 0 ? (tq * num) / den : 0);
  })();
  if (M <= 1) return { cn: kb * cnW, x: f.xLead + xSub };
  const beta = Math.sqrt(M * M - 1),
    m = Math.min(1 / Math.max(tanL, 1e-6), 1e6),
    bm = beta * m,
    d = 2 * rf,
    la = Math.max(A.L - (f.xLead + cr), 0);
  // one fin's pressure field on the body, integrated over the strip between the Mach lines (equations 23 and 25)
  let L = 0,
    Mx = 0;
  for (let i = 0; i < GL.x.length; i++) {
    const eta = d * GL.x[i],
      lo = beta * eta,
      hi = Math.min(cr + beta * eta, cr + la);
    if (hi <= lo) continue;
    for (let j = 0; j < GL.x.length; j++) {
      const u = GL.x[j],
        xi = lo + (hi - lo) * u * u,
        g =
          bm > 1
            ? Math.acos(Math.min(1, Math.max(-1, (xi / beta + bm * eta) / (eta + m * xi))))
            : Math.sqrt(Math.max((xi / beta - eta) / (m * xi + eta), 0)),
        wgt = d * GL.w[i] * (hi - lo) * 2 * u * GL.w[j] * g;
      L += wgt;
      Mx += wgt * xi;
    }
  }
  const pre =
    bm > 1.0001
      ? ((4 / (beta * Math.PI)) * bm) / Math.sqrt(bm * bm - 1)
      : bm > 1
        ? 4 / (beta * Math.PI) // at a sonic leading edge the two forms meet
        : (8 * bm ** 1.5) / (Math.PI * beta * (bm + 1));
  const xPl = L > 0 ? Mx / L : cr / 2,
    // pre·L is the lift one fin's pressure field puts on the body. The report doubles it for a wing's two panels and
    // divides by that wing's lift alone; a set of n fins lifts as n/2 panels in the pitch plane (the same n/2 the
    // fins' own slope carries: four fins are one wing). With n in place of n/2 (as it was until build 349) the
    // planar value was twice the report's, which showed as a step of 15–19% in CNα where the rule below switches
    // theories; the report's figure 5 has the two meeting there
    cnPl = bm > 1 && bm <= 1.0001 ? null : ((f.n / 2) * pre * L) / A.Aref;
  // the report's rule: slender-body theory unless the fins' tips are clear of the strip
  const high = beta * AR * (1 + lam) * (1 / bm + 1) > 4,
    cn = high && cnPl != null ? cnPl : kb * cnW;
  // through Mach 1 the station moves from the subsonic one to the planar model's
  const w = smooth01((M - 1) / 0.2);
  return { cn, x: f.xLead + xSub * (1 - w) + xPl * w };
}
/**
 * Normal-force slope of each component (Barrowman) and where it acts, at a Mach number.
 * @param {object} A aerodynamic model from aero()
 * @param {number} [M=0] Mach number
 * @returns {{parts:{cn:number, x:number, fin?:boolean}[], cn:number, cp:number, cnFin:number, momFin:number,
 *   finPlan:number}} each part's CNα (per radian, on A.Aref) and position (m from the nose tip); the total CNα and
 *   center of pressure; the fins' share of CNα and of its moment; and the fins' planform area term
 */
function cnaParts(A, M = 0) {
  // Barrowman normal-force slope (per radian) of each component and where it acts, at Mach M
  const d = 2 * A.R,
    parts = [];
  for (const sg of A.segs) {
    const A1 = Math.PI * sg.r1 * sg.r1,
      A2 = Math.PI * sg.r2 * sg.r2;
    if (Math.abs(A2 - A1) < 1e-12) continue;
    const c = (2 * (A2 - A1)) / A.Aref,
      xp = sg.x + (sg.len * A2 - sg.vol) / (A2 - A1);
    parts.push({ cn: c, x: isFinite(xp) ? xp : sg.x + sg.len / 2 });
  }
  if (M > 1 && A.segs[0] && A.segs[0].r1 < 1e-6 && parts.length) {
    // the nose with the cylinder behind it (as far as the body keeps the nose's diameter)
    const ns = A.segs[0],
      dn = 2 * ns.r2,
      beta = Math.sqrt(M * M - 1);
    let end = ns.x + ns.len;
    for (let k = 1; k < A.segs.length; k++) {
      const g = A.segs[k];
      if (Math.abs(g.r1 - ns.r2) > 0.02 * ns.r2 || Math.abs(g.r2 - ns.r2) > 0.02 * ns.r2) break;
      end = g.x + g.len;
    }
    const a = (dn * beta) / ns.len,
      b = (end - (ns.x + ns.len)) / (dn * beta),
      w = smooth01((M - 1) / 0.2),
      sc = (Math.PI * ns.r2 * ns.r2) / A.Aref,
      cone = ns.shape === "conical",
      cnC = bodyChart(cone ? CONE_CN : BODY_CN, a, b) * sc,
      xC = ns.x + bodyChart(cone ? CONE_XCP : BODY_XCP, a, b) * ns.len;
    parts[0] = { cn: parts[0].cn * (1 - w) + cnC * w, x: parts[0].x * (1 - w) + xC * w };
  }
  for (const f of A.fins) {
    const { a, s, n } = f,
      xb = f.xLead,
      rf = f.rb != null ? f.rb : radiusAt(A, xb + a / 2);
    const fm = finLiftRatio(f, M),
      cnf = (((1 + rf / (s + rf)) * (4 * n * (s / d) ** 2)) / (1 + Math.sqrt(1 + f.cnX ** 2))) * fm.k * (f.kff || 1);
    parts.push({ cn: cnf, x: xb + f.xcp + fm.dx, fin: true });
    // the fins' lift carried onto the body: faded in from Mach 0.9 to 1.5 (below that the measured cases do not
    // support adding it: see AERODYNAMICS.md)
    const wk = smooth01((M - 0.9) / 0.6);
    if (wk > 0) {
      const bc = bodyCarry(A, f, rf, cnf / (1 + rf / (s + rf)), M);
      parts.push({ cn: bc.cn * wk, x: bc.x, fin: true });
    }
  }
  parts.push(...extraCnParts(A, M));
  const cn = parts.reduce((t, p) => t + p.cn, 0),
    fp = parts.filter((p) => p.fin);
  return {
    parts,
    cn,
    cp: cn > 0 ? parts.reduce((t, p) => t + p.cn * p.x, 0) / cn : A.L / 2,
    cnFin: fp.reduce((t, p) => t + p.cn, 0),
    momFin: fp.reduce((t, p) => t + p.cn * p.x, 0),
    finPlan: A.fins.reduce((t, f) => t + (f.n * f.area) / Math.PI, 0),
  };
}
/**
 * Fin-cant roll forcing and roll damping of all fin sets, at a Mach number. The roll moment is q·Aref·(force −
 * damp·p/V), with p the roll rate. A fin's own normal-force slope is CNα1 = 8(s/d)²/(1+√(1+X²)) (the set's Barrowman
 * slope is N/2 of it); cant tilts each fin's chord, and spinning at p meets each strip at an angle p·r/V.
 * @param {object} A aerodynamic model
 * @param {number} [M=0] Mach number
 * @returns {{force:number, damp:number}}
 */
function rollParts(A, M = 0) {
  const d = 2 * A.R;
  let force = 0,
    damp = 0;
  const strip = stripLiftRatio(M);
  for (const f of A.fins) {
    const rf = f.rb != null ? f.rb : radiusAt(A, f.xLead + f.a / 2),
      cna1 = ((8 * (f.s / d) ** 2) / (1 + Math.sqrt(1 + f.cnX ** 2))) * finLiftRatio(f, M).k;
    // with the body's interference factor (1 + r/(s + r)), as for the fins' normal force
    force += ((f.n * cna1 * (1 + rf / (f.s + rf)) * (f.cant || 0) * Math.PI) / 180) * (rf + (f.yMac ?? f.s / 3));
    // damping by strip theory: each spanwise strip of fin as a 2-D thin-airfoil section, lift slope 2π (Barrowman 1967; Anderson, Fundamentals of Aerodynamics)
    damp +=
      (strip *
        f.n *
        2 *
        Math.PI *
        (f.area > 0 ? f.area * rf * rf + 2 * rf * (f.I1 || 0) + (f.I2 || 0) : f.a * f.s * (rf + f.s / 2) ** 2)) /
      A.Aref;
  }
  // tube fins: each tube's lift, at its distance from the axis, resists the spin as OpenRocket's model has it
  for (const t of A.tubeFins || []) damp += t.n * t.cna1 * (t.rb + t.ro) ** 2;
  return { force, damp };
}
/* the static center of pressure, as a wind tunnel measures it: from the slope of the normal force and pitching moment over
   small angles (±2°), not at exactly 0°. Over that range the body's lift across the flow, K·(planform/reference area)·
   sin α·|sin α|, adds a slope of K·(planform/reference area)·¾·2° acting at the middle of the side outline. Barrowman
   leaves it out. Against the Arcas sounding rocket's measured center of pressure (NASA TN D-4013, Mach 0.6–0.9, two body
   lengths, and TN D-4014, Mach 1.5–4.6), including it brought the error (when it was added) from 3.0% to 2.3% of body length overall (below
   Mach 1, where Barrowman sits aft of the measurements, from 3.6% to 2.5%; above, from 1.5% to 1.8%). It matters most on
   long, thin rockets, and moves their CP forward: the margins it gives are a little lower and safer. K is the
   low-speed value of crossK() below (0.8–1.0 on most rockets; 1.1 until build 355). */
const STATIC_AOA = (2 * Math.PI) / 180;
/* how far off the static CP estimate may be, as one standard deviation in body lengths: the RMS error of the center of
   pressure against every finned rocket measured in validation/cases.js (Arcas short and long, NASA TM X-653, Tomahawk
   with two fin sets, Cajun, Aerobee 150A, RM L56G24, TM-2005-213541 configuration 3, RM-10; 71 points, Mach 0.1–6.9):
   3.8% of body length (build 351; it was 2.3%, the Arcas alone before later changes). The margin's uncertainty is ±
   this. */
export const CP_UNC = 0.038;
/**
 * Adds the body's small-angle lift (see above) to a normal-force slope and where it acts.
 * @param {object} A aerodynamic model
 * @param {number} cn normal-force slope without it (per radian)
 * @param {number} cp where that acts, m from the nose tip
 * @returns {number} the center of pressure with it, m from the nose tip
 */
export function cpWithBodyLift(A, cn, cp) {
  const add = ((crossK(A) * (A.sideArea || 0)) / A.Aref) * 0.75 * STATIC_AOA;
  return cn + add > 0 && A.xPlan != null ? (cn * cp + add * A.xPlan) / (cn + add) : cp;
}
/**
 * Static center of pressure at low speed: Barrowman's method and the body's small-angle lift.
 * @param {object} A aerodynamic model
 * @returns {number} m from the nose tip
 */
export function cpOf(A) {
  // an imported center of pressure: its lowest-speed value, with the body's small-angle lift as below
  if (A.stab) {
    const C = cnaPartsM(A, A.stab.m[0]);
    if (C.imported) return cpWithBodyLift(A, C.cn, C.cp);
  }
  const d = 2 * A.R;
  let CN = 0,
    CNx = 0;
  for (const sg of A.segs) {
    const A1 = Math.PI * sg.r1 * sg.r1,
      A2 = Math.PI * sg.r2 * sg.r2;
    if (Math.abs(A2 - A1) < 1e-12) continue;
    const c = (2 * (A2 - A1)) / A.Aref,
      xp = sg.x + (sg.len * A2 - sg.vol) / (A2 - A1);
    CN += c;
    CNx += c * (isFinite(xp) ? xp : sg.x + sg.len / 2);
  }
  for (const f of A.fins) {
    const { a, s, n } = f,
      xb = f.xLead,
      rf = f.rb != null ? f.rb : radiusAt(A, xb + a / 2);
    const cnf = (((1 + rf / (s + rf)) * (4 * n * (s / d) ** 2)) / (1 + Math.sqrt(1 + f.cnX ** 2))) * (f.kff || 1);
    const xf = xb + f.xcp;
    CN += cnf;
    CNx += cnf * xf;
  }
  for (const p of extraCnParts(A, 0)) {
    CN += p.cn;
    CNx += p.cn * p.x;
  }
  return CN > 0 ? cpWithBodyLift(A, CN, CNx / CN) : A.L / 2;
}
/* ---------- body lift across the flow ----------
   CN = K·(planform area / reference area)·sin²α, K = η·Cdn (Allen and Perkins, NACA Report 1048; Jorgensen, NASA
   TR R-474, 1977): Cdn is the drag of a circular cylinder broadside to a flow at the crossflow Mach number
   Mn = M·sin α (R-474 figure 1: 1.2 to Mn 0.35, rising to 2.0 at Mn 1.0, back to 1.47 at 2 and 1.3 at 4), and η the
   share of it a body of finite length gets, which depends on the crossflow Mach number (figure 6, for bodies 10 to 12
   diameters long: 0.70 at low Mn, 1.0 near Mn 0.85, 0.77 at 1.0, 1.0 from 1.4) and, below Mn 1.4, on the length
   (figure 4: 0.58 at 2 diameters to 0.82 at 40, the difference from 11 diameters added). Until build 355 K was Galejs's
   1.1 at every speed (as OpenRocket has it). Measured body-alone normal force to 22° (NASA TM-2005-213541's digital
   data, Mach 0.6–3.95, and R-474's figures 19–20, Mach 0.6–2) puts K at 0.4–1.0 at low crossflow Mach (wide scatter:
   repeat runs differ by 30%) and 1.3–1.5 at Mn 0.6–0.8, about R-474's curve. */
const CDN_MN = [
    [0, 1.2],
    [0.35, 1.2],
    [0.4, 1.24],
    [0.45, 1.28],
    [0.5, 1.33],
    [0.55, 1.4],
    [0.6, 1.47],
    [0.65, 1.55],
    [0.7, 1.57],
    [0.75, 1.55],
    [0.8, 1.55],
    [0.85, 1.6],
    [0.9, 1.75],
    [0.95, 1.9],
    [1.0, 2.0],
    [1.1, 1.85],
    [1.2, 1.75],
    [1.3, 1.68],
    [1.4, 1.62],
    [1.6, 1.57],
    [2.0, 1.47],
    [2.4, 1.4],
    [2.8, 1.35],
    [3.2, 1.33],
    [4.0, 1.3],
  ],
  ETA_MN = [
    [0, 0.7],
    [0.2, 0.71],
    [0.4, 0.73],
    [0.5, 0.77],
    [0.6, 0.81],
    [0.7, 0.87],
    [0.8, 0.98],
    [0.85, 1.0],
    [0.9, 0.98],
    [1.0, 0.77],
    [1.1, 0.92],
    [1.2, 0.96],
    [1.4, 1.0],
  ],
  ETA_LD = [
    [2, 0.58],
    [5, 0.61],
    [8, 0.64],
    [12, 0.68],
    [16, 0.71],
    [20, 0.74],
    [30, 0.79],
    [40, 0.82],
  ];
const tableAt = (T, x) => {
  if (!(x > T[0][0])) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (x <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (x - T[i - 1][0])) / (T[i][0] - T[i - 1][0]);
  return T[T.length - 1][1];
};
/**
 * The body's crossflow lift factor K = η·Cdn (see above).
 * @param {object} A aerodynamic model (its length and largest radius set η)
 * @param {number} [M] Mach number (0 for the low-speed value)
 * @param {number} [sa] sine of the angle of attack
 * @returns {number} K
 */
export function crossK(A, M = 0, sa = 0) {
  const Mn = Math.abs((M || 0) * (sa || 0)),
    Ld = A && A.R > 0 ? A.L / (2 * A.R) : 11,
    w = Mn <= 0.5 ? 1 : Mn >= 1.4 ? 0 : (1.4 - Mn) / 0.9,
    eta = Math.min(1, tableAt(ETA_MN, Mn) + (tableAt(ETA_LD, Ld) - tableAt(ETA_LD, 11)) * w);
  return eta * tableAt(CDN_MN, Mn);
}
/**
 * The center of pressure at an angle of attack, as the flight works it out: Barrowman's normal force (sin α·cos α)
 * plus the body's crossflow lift (sin²α), which acts at the middle of the body's side outline. On a long rocket that's
 * ahead of the Barrowman CP, so the CP moves forward as the rocket tilts. Below the fins' stall (about 18°).
 * @param {object} A aerodynamic model
 * @param {number} deg angle of attack, degrees
 * @param {number} [M] Mach number
 * @returns {number} m from the nose tip
 */
export function cpAtAoA(A, deg, M = 0) {
  const C = cnaPartsM(A, M),
    a = (deg * Math.PI) / 180,
    lin = C.cn * Math.sin(a) * Math.cos(a),
    x = ((crossK(A, M, Math.sin(a)) * A.sideArea) / A.Aref) * Math.sin(a) ** 2;
  return lin + x > 0 ? (lin * C.cp + x * A.xPlan) / (lin + x) : C.cp;
}
/**
 * Normal force at an angle of attack (nose into the flow, 0–90°), as the flight works it out: Barrowman's slope
 * (sin α·cos α), the fins stalling from 18° to 35° (their linear lift fading to 60%) and then acting as flat plates
 * across the flow (Hoerner, Cd ≈ 1.17 on 2/π of their area), and the body's crossflow lift (Allen–Perkins, K·sin²α).
 * @param {object} A aerodynamic model
 * @param {number} M Mach number
 * @param {number} deg angle of attack, degrees
 * @returns {{cn:number, cnBody:number, cnFins:number, cp:number}} normal-force coefficients on A.Aref, and where the
 *   total acts (m from the nose tip)
 */
export function normalForceAt(A, M, deg) {
  const C = cnaPartsM(A, M),
    al = (deg * Math.PI) / 180,
    sa = Math.sin(al),
    ca = Math.cos(al),
    ks = deg <= 18 ? 1 : deg >= 35 ? 0.6 : 1 - 0.4 * smooth01((deg - 18) / 17),
    cnB = C.cn - C.cnFin,
    linB = cnB * sa * Math.abs(ca),
    linF = ks * C.cnFin * sa * Math.abs(ca),
    cnX = ((crossK(A, M, sa) * A.sideArea) / A.Aref) * sa * sa,
    cnXf =
      deg <= 18
        ? 0
        : ((smooth01((deg - 18) / 17) * 1.17 * (2 / Math.PI) * A.fins.reduce((t, f) => t + f.n * f.area, 0)) / A.Aref) *
          sa *
          sa,
    xFin = C.cnFin > 0 ? C.momFin / C.cnFin : A.L,
    xB = cnB > 0 ? (C.cn * C.cp - C.momFin) / cnB : C.cp,
    cn = linB + linF + cnX + cnXf;
  return {
    cn,
    cnBody: linB + cnX,
    cnFins: linF + cnXf,
    cp: cn > 0 ? (linB * xB + linF * xFin + cnX * A.xPlan + cnXf * xFin) / cn : C.cp,
  };
}
/**
 * How well the rocket damps its own wobble: the damping ratio of its pitch oscillation and the oscillation's frequency
 * (Barrowman; Mandell, Caporaso & Bengen, Topics in Advanced Model Rocketry). The corrective moment coefficient is
 * C1 = ½ρV²·A·CNα·(Xcp − Xcg); the damping moment coefficient C2 = ½ρV·A·Σ CNα,i·(Xi − Xcg)² from the airflow, plus
 * ṁ·(Xnozzle − Xcg)² from the exhaust while the motor burns. Damping ratio ζ = C2 ÷ (2·√(C1·I)). The airflow part
 * doesn't change with speed (V cancels); the exhaust part adds most at low speed. About 0.05–0.3 is the usual guide:
 * below that the rocket keeps oscillating after a gust, above it it's slow to turn back.
 * @param {{cn:number, cp:number, parts:object[]}} C normal-force slopes and where they act (cnaParts)
 * @param {{cg:number, I:number, mdot?:number, xN?:number}} J CG (m from the nose tip), pitch inertia (kg·m²),
 *   propellant burn rate (kg/s) and nozzle position (m)
 * @param {number} rho air density, kg/m³
 * @param {number} v airspeed, m/s
 * @param {number} Aref reference area, m²
 * @returns {{zeta:number, hz:number}|null} null when the rocket isn't statically stable
 */
export function pitchDamping(C, J, rho, v, Aref) {
  const C1 = 0.5 * rho * v * v * Aref * C.cn * (C.cp - J.cg);
  if (!(C1 > 0) || !(J.I > 0)) return null;
  const C2 =
    0.5 * rho * v * Aref * C.parts.reduce((a, p) => a + p.cn * (p.x - J.cg) ** 2, 0) +
    (J.mdot || 0) * ((J.xN ?? J.cg) - J.cg) ** 2;
  return { zeta: C2 / (2 * Math.sqrt(C1 * J.I)), hz: Math.sqrt(C1 / J.I) / (2 * Math.PI) };
}
/**
 * Static stability with a motor: the center of pressure, the CG at liftoff and at burnout, and the margins.
 * @param {object} D design
 * @param {object} m motor (with len, totalMass, propMass)
 * @returns {{cp:number, cgL:number, cgB:number, marginL:number, marginB:number}} positions in m from the nose tip;
 *   margins in calibers (body diameters)
 */
export function stability(D, m) {
  const A = aero(D),
    d = 2 * A.R,
    cp = cpOf(A);
  const mx = (D.mountAft ?? D.length) + D.motorOverhang - m.len / 2;
  const cgL = (D.dryMass * D.cgEmpty + m.totalMass * mx) / (D.dryMass + m.totalMass);
  const mb = m.totalMass - m.propMass;
  const cgB = (D.dryMass * D.cgEmpty + mb * mx) / (D.dryMass + mb);
  return {
    cp,
    cgL,
    cgB,
    marginL: (cp - cgL) / d,
    marginB: (cp - cgB) / d,
    marginL5: (cpAtAoA(A, 5) - cgL) / d,
    marginL10: (cpAtAoA(A, 10) - cgL) / d,
    pctL: ((cp - cgL) / A.L) * 100,
    unc: (CP_UNC * A.L) / d,
    d,
    L: A.L,
  };
}
