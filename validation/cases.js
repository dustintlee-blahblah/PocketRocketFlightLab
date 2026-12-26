/*
 * The measured rockets the aerodynamic model is checked against, in one place: each one's geometry (as an OpenRocket
 * design the app reads), what was measured, how, and whether the model was tuned on it.
 *
 * role "tuned": a model constant was chosen or checked while looking at this case, so agreement here is partly by
 *   construction. role "check": never used to set anything; the honest test.
 * tier: how the reference numbers were obtained (wind tunnel, free flight, or a manufacturer's data sheet built from
 *   its own wind-tunnel tests).
 * Quantities: "cd" zero-lift drag coefficient on the reference area; "cdFins" the drag a fin set adds; "cdBump" the
 *   drag a set of protuberances adds; "cp" center of
 *   pressure as a share of body length from the nose tip; "cna" normal-force slope per radian on the reference area.
 * Points are [Mach, value] or, for drag measured at a known Reynolds number, [Mach, value, Reynolds number on the body
 *   length]. Without one the drag is worked out in standard sea-level air.
 *
 * Used by tests/drag-benchmarks.js, validation/arcas.js and validation/accuracy.js.
 */
"use strict";
const IN = 0.0254;

/**
 * An OpenRocket design: an ogive (or conical) nose, a body tube and one set of four trapezoidal fins at the aft end (sizes in
 * inches).
 * @param {object} o {name, finish, nose, body, r, cr, ct, sw, s, t, edge, n?, shape?}
 * @returns {string} XML
 */
function finnedOrk(o) {
  const m = '<material type="bulk" density="2800">Aluminum</material>';
  return `<?xml version='1.0' encoding='utf-8'?>
<openrocket version="1.9" creator="validation"><rocket><name>${o.name}</name><id>r</id>
<motorconfiguration configid="c" default="true"><stage number="0" active="true"/></motorconfiguration>
<referencetype>maximum</referencetype><subcomponents><stage><name>Stage</name><id>s</id><subcomponents>
<nosecone><name>nose</name><id>n</id><finish>${o.finish}</finish>${m}<length>${o.nose * IN}</length>
<thickness>${o.r * IN}</thickness><shape>${o.shape || "ogive"}</shape><shapeclipped>false</shapeclipped><shapeparameter>${o.shape === "conical" ? 0 : 1}</shapeparameter>
<aftradius>${o.r * IN}</aftradius><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength>
<aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></nosecone>
<bodytube><name>body</name><id>b</id><finish>${o.finish}</finish>${m}<length>${o.body * IN}</length>
<thickness>${o.r * IN}</thickness><radius>${o.r * IN}</radius><subcomponents>
<trapezoidfinset><name>fins</name><id>f</id><axialoffset method="bottom">0</axialoffset><finish>${o.finish}</finish>${m}
<fincount>${o.n || 4}</fincount><rotation>0</rotation><thickness>${o.t * IN}</thickness><crosssection>${o.edge}</crosssection>${o.te ? `<prfltrailingedge>${o.te}</prfltrailingedge>` : ""}
<cant>0</cant><rootchord>${o.cr * IN}</rootchord><tipchord>${o.ct * IN}</tipchord><sweeplength>${o.sw * IN}</sweeplength>
<height>${o.s * IN}</height></trapezoidfinset></subcomponents></bodytube></subcomponents></stage></subcomponents>
</rocket></openrocket>`;
}

/**
 * An OpenRocket design built from a list of body parts (sizes in inches): a nose, then tubes ("tube": len, d) and
 * conical transitions ("tail": len, d0, d1), any of which can carry a set of trapezoidal fins
 * ({n, cr, ct, s, sw, t, edge, le?, te?, ler?, teEdge?, aft}: aft is the root trailing edge's distance ahead of the part's
 * aft end; teEdge a trailing edge set apart from the section, as the app's own files carry it).
 * A tube can carry protuberances instead (bumps). No masses: for drag and CP only.
 * @param {object} o {name, finish, nose: {len, shape, param?}, parts}
 * @returns {string} XML
 */
function partsOrk(o) {
  const m = '<material type="bulk" density="2800">Aluminum</material>',
    fin = `<finish>${o.finish}</finish>${m}`,
    sh0 =
      "<aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped>",
    fins = (F) =>
      F
        ? `<trapezoidfinset><name>fins</name><axialoffset method="bottom">${-(F.aft || 0) * IN}</axialoffset>${fin}<fincount>${F.n || 4}</fincount><rotation>0</rotation><thickness>${F.t * IN}</thickness><crosssection>${F.edge}</crosssection>${F.teEdge ? `<prfltrailingedge>${F.teEdge}</prfltrailingedge>` : ""}<cant>0</cant>${F.le > 0 || F.te > 0 ? `<prflbevelle>${(F.le || 0) * IN}</prflbevelle><prflbevelte>${(F.te || 0) * IN}</prflbevelte>` : ""}${F.ler > 0 ? `<prflleradius>${F.ler * IN}</prflleradius>` : ""}<rootchord>${F.cr * IN}</rootchord><tipchord>${F.ct * IN}</tipchord><sweeplength>${F.sw * IN}</sweeplength><height>${F.s * IN}</height></trapezoidfinset>`
        : "",
    // protuberances on a tube, as the app's own files carry them (a mass with the app's shape tags): {shape, w, h, len,
    // end (a streamlined one's tapered end, if shorter than half of it), at (its front, from the tube's front), n (how
    // many, spaced round the body)}
    bumps = (B) =>
      B && B.length
        ? `${B.map((k) =>
            Array.from(
              { length: k.n || 1 },
              (_, j) =>
                `<masscomponent><name>${k.shape}</name><axialoffset method="top">${k.at * IN}</axialoffset><packedlength>${k.len * IN}</packedlength><packedradius>${(k.w / 2) * IN}</packedradius><radialposition>0</radialposition><radialdirection>${(360 * j) / (k.n || 1)}</radialdirection><mass>0</mass><masscomponenttype>masscomponent</masscomponenttype><prflbump>${k.shape}</prflbump><prflbumpw>${k.w * IN}</prflbumpw><prflbumph>${k.h * IN}</prflbumph>${k.end ? `<prflbumpend>${k.end * IN}</prflbumpend>` : ""}</masscomponent>`,
            ).join(""),
          ).join("")}`
        : "",
    subs = (x) => (x ? `<subcomponents>${x}</subcomponents>` : ""),
    part = (p, i) =>
      p.t === "tail"
        ? `<transition><name>t${i}</name>${fin}<length>${p.len * IN}</length><thickness>0.002</thickness><shape>${p.shape || "conical"}</shape><shapeclipped>false</shapeclipped><shapeparameter>${p.param ?? 0}</shapeparameter><foreradius>${(p.d0 / 2) * IN}</foreradius><aftradius>${(p.d1 / 2) * IN}</aftradius><foreshoulderradius>0</foreshoulderradius><foreshoulderlength>0</foreshoulderlength><foreshoulderthickness>0</foreshoulderthickness><foreshouldercapped>false</foreshouldercapped>${sh0}${subs(fins(p.fins))}</transition>`
        : `<bodytube><name>b${i}</name>${fin}<length>${p.len * IN}</length><thickness>0.002</thickness><radius>${(p.d / 2) * IN}</radius>${subs(fins(p.fins) + bumps(p.bumps))}</bodytube>`;
  const d0 = o.parts[0].d ?? o.parts[0].d0;
  return `<?xml version='1.0' encoding='utf-8'?>
<openrocket version="1.9" creator="validation"><rocket><name>${o.name}</name>
<motorconfiguration configid="c" default="true"><stage number="0" active="true"/></motorconfiguration>
<referencetype>maximum</referencetype><subcomponents><stage><name>Stage</name><subcomponents>
<nosecone><name>nose</name>${fin}<length>${o.nose.len * IN}</length><thickness>0.002</thickness><shape>${o.nose.shape}</shape><shapeclipped>false</shapeclipped><shapeparameter>${o.nose.param ?? 1}</shapeparameter><aftradius>${(d0 / 2) * IN}</aftradius>${sh0}</nosecone>
${o.parts.map(part).join("\n")}
</subcomponents></stage></subcomponents></rocket></openrocket>`;
}

/**
 * The Arcas sounding rocket as NASA tested it (TN D-4013/4014): a 9.375 in ogive-like nose (fitted to the reports'
 * coordinates: ogive, shape parameter 0.75), a 2.25 in body, four trapezoidal fins and a conical boattail.
 * Checked against TN D-4014 figure 1, the one drawing dimensioned in inches (build 351 audit): overall 40.950 in
 * (short) and 53.500 in (long); nose table to R = 1.125 at x = 9.375 (the app's ogive 0.75 is up to 0.011 in fat at
 * x = 3.4–7.4 in; the 0.062 in tip radius is left out); fins root 3.380, tip 2.165, span 2.103, leading edge 30°,
 * trailing edge square to the body, leading edge at 37.300 / 49.850 in; double wedge with its ridge swept 15°, 0.150
 * in thick at the root and 0.096 at the tip (entered as airfoil, 0.12). Simplified here: the drawing's boattail starts
 * 1.810 in ahead of the base (not 1.46), runs at 15° to R 0.654 and ends in a reflexed lip 0.053 in long out to R 0.735;
 * the case runs a straight cone 1.46 in long to R 0.735. So the aft 1.54 in of each fin root sits on the cone (the root
 * follows it down; the fin is 0.33 sq in larger per fin than the trapezoid, about 6%) and fin-anchor fairings sit on
 * the body under the fins. Entering the drawing's cone and lip moves the CP 0.1% of length (with the lip as an
 * expanding transition) or 0.3–1.5% forward (cone to R 0.640, no lip) and the fins' extra root area moves it about
 * 0.8% aft; the drag cases move much more (subsonic total drag 9% → 23% off with the lip, as the app has no reflexed
 * lip), so the simpler shape is kept until the lip is settled. D-4013 figure 1(a)'s "4.71d" and "1.78d" are joints
 * between model sections (nose piece, tail piece), not the nose length or the fins' position.
 * @param {number} tubeLen body tube length, in
 * @param {number} finOffset fins' leading edge from the tube's front, in
 * @param {boolean} [fins] false for the body alone (the fins shrunk to nothing: a design needs a fin set)
 * @returns {string} XML
 */
function arcasOrk(tubeLen, finOffset, fins = true) {
  return `<?xml version="1.0" encoding="utf-8"?>
<openrocket version="1.9" creator="Pocket Rocket Flight Lab validation"><rocket><name>Arcas</name><subcomponents><stage><name>Stage</name><subcomponents>
<nosecone><name>Nose</name><finish>smooth</finish><material type="bulk" density="2700">Aluminum</material><length>${9.375 * IN}</length><thickness>0.002</thickness><shape>ogive</shape><shapeclipped>false</shapeclipped><shapeparameter>0.75</shapeparameter><aftradius>${1.125 * IN}</aftradius><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></nosecone>
<bodytube><name>Body</name><finish>smooth</finish><material type="bulk" density="2700">Aluminum</material><length>${tubeLen * IN}</length><thickness>0.002</thickness><radius>${1.125 * IN}</radius><subcomponents>
<trapezoidfinset><name>Fins</name><axialoffset method="top">${finOffset * IN}</axialoffset><finish>smooth</finish><material type="bulk" density="2700">Aluminum</material><fincount>4</fincount><rotation>0</rotation><thickness>${(fins ? 0.12 : 0.0001) * IN}</thickness><crosssection>airfoil</crosssection><cant>0</cant><tabheight>0</tabheight><tablength>0</tablength><tabposition relativeto="front">0</tabposition><rootchord>${(fins ? 3.38 : 0.01) * IN}</rootchord><tipchord>${(fins ? 2.165 : 0.01) * IN}</tipchord><sweeplength>${(fins ? 1.214 : 0) * IN}</sweeplength><height>${(fins ? 2.103 : 0.001) * IN}</height></trapezoidfinset>
</subcomponents></bodytube>
<transition><name>Boattail</name><finish>smooth</finish><material type="bulk" density="2700">Aluminum</material><length>${1.46 * IN}</length><thickness>0.002</thickness><shape>conical</shape><shapeclipped>false</shapeclipped><shapeparameter>0</shapeparameter><foreradius>${1.125 * IN}</foreradius><aftradius>${0.735 * IN}</aftradius><foreshoulderradius>0</foreshoulderradius><foreshoulderlength>0</foreshoulderlength><foreshoulderthickness>0</foreshoulderthickness><foreshouldercapped>false</foreshouldercapped><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></transition>
</subcomponents></stage></subcomponents></rocket></openrocket>`;
}

/* NASA TM X-1771 (Jernell, 1969): antennas on a 0.410-scale model of the Cajun sounding rocket in the Langley Unitary
   Plan wind tunnel, Mach 2.30 to 4.63, Reynolds number 2.0 million per foot, transition fixed near the nose. The model:
   a 14.40 in conical nose (its tip rounded to 0.103 in radius, 0.86 in back from the cone's point) on a 2.668 in body,
   67.65 in long from the cone's point. The body flares at 19.87° to a 3.073 in shroud 58.21 in from the point
   (figure 1(a): the flare and shroud run 8.96 in and end 0.48 in ahead of the base), which carries the four fins
   (figure 1(b): root 8.61 in, tip 4.92, span 3.69, leading edge swept 45°, a 0.202 in slab with a 5° leading-edge
   wedge, so 1.15 in long, a 0.032 in nose radius, a blunt trailing edge, and a 7° roll tab on the last 0.308 in),
   their trailing edge 0.48 in ahead of the base. The shroud and the fins' section were entered from build 351 (the
   case had the fins straight on the 2.668 in body with the app's default bevels); the roll tabs, the rounded tip
   and the step down behind the shroud are left out. Axial-force coefficient at zero angle of
   attack on the body's cross-section, read off figure 8 (to about ±0.01): the clean rocket, and with each antenna set.
   Figure 7(a), added in build 351: the clean rocket's aerodynamic center as a share of the length and its
   normal-force slope per degree, near zero angle of attack, curves faired through the four test Mach numbers and
   read there (the five antenna arrangements' curves lie within 0.03 of the length of each other and are told apart
   by line style: about ±0.01 of the length; ±0.006 per degree).
   Dovap antennas (figure 1(c)): four fairings 15.60 in long starting 18.98 in behind the nose, a half-round of 0.31 in
   radius on a 0.20 in riser (0.51 in high, 0.62 wide, 0.275 sq in of frontal area), with pointed ends 0.82 in long.
   Entered as the app's streamlined shape with ends 0.82 in long, of that height and frontal area (0.539 in wide).
   Quadraloop antennas (figure 1(d)): two boxes 0.41 in wide, 0.26 high and 2.72 long with the front raked back 45°,
   1.41 in behind the nose; their curve lies on the clean one within the reading, taken as +0.01.
   The turnstile antennas (four rods swept 45°) have no shape in the app and aren't entered. */
const CAJUN_RE_PER_M = 2.0e6 / 0.3048,
  CAJUN_CLEAN = [
    [2.3, 0.65],
    [2.96, 0.555],
    [3.95, 0.47],
    [4.63, 0.42],
  ],
  CAJUN_DOVAP = [0.77, 0.64, 0.53, 0.49],
  CAJUN_QUAD = 0.01,
  // [Mach, aerodynamic center / length, normal-force slope per degree]
  CAJUN_STAB = [
    [2.3, 0.842, 0.41],
    [2.96, 0.828, 0.346],
    [3.95, 0.792, 0.287],
    [4.63, 0.754, 0.266],
  ],
  CAJUN_FLARE = (3.073 - 2.668) / 2 / Math.tan((19.87 * Math.PI) / 180),
  // the report's coefficients are on the 2.668 in body's cross-section, the app's on the shroud's (its widest)
  CAJUN_AREF = (2.668 / 3.073) ** 2,
  cajunOrk = (bumps) =>
    partsOrk({
      name: "Cajun, TM X-1771",
      finish: "polished",
      nose: { len: 14.4, shape: "conical", param: 0 },
      parts: [
        { t: "tube", len: 58.21 - 14.4, d: 2.668, bumps },
        { t: "tail", len: CAJUN_FLARE, d0: 2.668, d1: 3.073 },
        {
          t: "tube",
          len: 67.65 - 58.21 - CAJUN_FLARE,
          d: 3.073,
          fins: {
            n: 4,
            cr: 8.61,
            ct: 4.92,
            s: 3.69,
            sw: 3.69,
            t: 0.202,
            edge: "beveled",
            teEdge: "square",
            le: 1.15,
            ler: 0.032,
            aft: 0.48,
          },
        },
      ],
    });

/* NASA TM X-1684 (Jernell, 1968): a 0.25-scale Tomahawk sounding rocket in the Langley Unitary Plan wind tunnel, Mach
   2.30 to 4.63, Reynolds number 2.5 million per foot, transition fixed 1.2 in behind the nose tip and 0.4 in behind
   the fins' leading edges. The model (figure 1, configuration N1E2B1): a 6.75 in tangent-ogive nose (fineness 3) on a
   2.25 in body, 55.52 in long (fineness 24.7). Figure 1(a) is drawn and dimensioned, 152.454 cm (60.02 in), with the
   longest of three body extensions, E3 (8 diameters); every curve used here was measured with E2 (6 diameters,
   11.43 cm shorter), and the case had the drawing's length until build 351. Basic fins F1: root 5.475 in, tip 2.025, span 3.45, leading edge swept 45°, trailing
   edge unswept and left blunt, 0.274 in behind the base (figure 1(a)'s 0.695 cm; entered as ahead of it until build 355); a slab tapering from 0.125 in thick at the root to 0.0625 at
   the tip (entered at its mean, 0.094), its leading edge a wedge of 3.5° running back 0.94 in at the root and 0.22 at
   the tip (0.58 at the mean) with a 0.023 in nose radius. Large fins F5: the same root and edges, tip 2.91 in, span
   4.03 (31% more area), the trailing edge at 70° to the root so the tip's is 1.47 in behind the root's. The small
   cones that fair each fin's pivot at its root (0.45 in across, 0.6 high) are left out, and so is the notch at the
   root's trailing corner (cut at 22° over the last 1.07 in of the root on F1, 0.79 in on F5; under 2% of the area).
   The axial-force coefficient is adjusted to free-stream pressure on the base, so it is the drag without the base;
   read off figure 3 at zero angle of attack (to about ±0.01; the chart's gridlines, not its labels, which sit up
   to 0.03 above them; re-read at 500 dpi for build 351, which moved the points by up to 0.015): the body alone,
   with the basic fins, with the large fins.
   Figure 4 (added in build 351): the aerodynamic center as a share of the length, from the nose, and the
   normal-force slope per degree on the body's cross-section, both near zero angle of attack, as curves faired
   through the four test Mach numbers and read there (about ±0.005 of the length and ±0.005 per degree): with the
   basic fins (the report draws one curve for all three body lengths), with the large fins, and the body alone.
   [Mach, basic, large, body]. */
const TOMA_RE_PER_M = 2.5e6 / 0.3048,
  TOMA_L = 55.521,
  TOMA_CA = [
    [2.3, 0.285, 0.567, 0.6],
    [2.96, 0.26, 0.485, 0.52],
    [3.95, 0.206, 0.421, 0.447],
    [4.63, 0.186, 0.387, 0.413],
  ],
  TOMA_XAC = [
    [2.3, 0.809, 0.85, 0.35],
    [2.96, 0.777, 0.82, 0.285],
    [3.95, 0.71, 0.771, 0.178],
    [4.63, 0.686, 0.736, 0.097],
  ],
  TOMA_CNA_DEG = [
    [2.3, 0.33, 0.412, 0.084],
    [2.96, 0.272, 0.329, 0.076],
    [3.95, 0.23, 0.254, 0.063],
    [4.63, 0.21, 0.219, 0.055],
  ],
  TOMA_FIN = { n: 4, t: 0.094, edge: "beveled", teEdge: "square", le: 0.58, ler: 0.023, aft: -0.274 },
  tomahawkOrk = (fins) =>
    partsOrk({
      name: "Tomahawk, TM X-1684",
      finish: "polished",
      nose: { len: 6.75, shape: "ogive" },
      parts: [{ t: "tube", len: TOMA_L - 6.75, d: 2.25, fins: { ...TOMA_FIN, ...fins } }],
    }),
  TOMA = {
    // a design needs a fin set: the body alone carries one shrunk to nothing
    body: tomahawkOrk({ cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, le: 0, ler: 0 }),
    f1: tomahawkOrk({ cr: 5.475, ct: 2.025, s: 3.45, sw: 3.45 }),
    f5: tomahawkOrk({ cr: 5.475, ct: 2.91, s: 4.031, sw: 4.031 }),
  };

/* Conical boattails behind a long cylinder: the drag from pressures measured along the boattail, and the base drag
   behind it, each on the cylinder's cross-section. The body ahead is entered as a fineness-3 ogive and 10 diameters
   of cylinder (the pressure terms compared don't depend on it), the boattail as each source gives it.

   NACA RM L56K22 (Silhan & Cubbage, 1956): 1 in afterbodies on a sting running upstream through the nozzle of a
   4.5 in slotted tunnel, Mach 0.6 to 1.3, a thick turbulent boundary layer ahead of the boattail. Cones of 3°, 5.6°,
   8° and 16° cut off at 0.85, 0.70 and 0.55 of the diameter; boattail drag and total (boattail plus base) read off
   figure 8's plotted points (to about ±0.005). The report puts some doubt on the points near Mach 1 (wall effects)
   and at Mach 1.1 on the 8° and 16° models (three orifices). Rows: [Mach, boattail, boattail + base].

   NASA TM X-1960 (Compton & Runckel, 1970): truncated conical boattails of 3° to 15°, 0.6, 0.8 and 1.0 diameters
   long, on a strut-mounted nacelle 15.24 cm in diameter in the Langley 16-foot transonic tunnel, Reynolds number 8
   to 16 million; the jet-off axial force from the pressures along the top of the boattail (the row clear of the
   strut). Read off figure 10 at Mach 1.22 and 1.32, where the report plots its Mach 1.20 and 1.30 data (the flow
   reaching the boattail was 0.02 faster than the tunnel's); the method of characteristics agrees with them except
   at 15°, where it is up to 0.02 higher. The report drops its data between Mach 0.95 and 1.2 (shocks from the
   strut). The report names each boattail by its flap's length along the slope, in diameters; figure 4 tabulates the
   length along the axis and the base diameter that go with it (15° and 1.0: 0.966 diameters long to 0.482 of the
   diameter). Until build 351 the case took the flap's length as the axial length and worked the base out from
   it (0.464 there). Rows: [degrees, flap length in diameters, at Mach 1.22, at Mach 1.32, axial length in
   diameters, base diameter over the body's].

   NASA TR R-100 (Stoney, 1961), figure 13(a): free-flight models with conical afterbodies at Mach 1.2, afterbody
   pressure drag plus base drag. The figure's curves are the report's equation 1, and they are only reproduced with
   the equation's first coefficient as 0.010, not the 0.0010 printed (see cdParts). */
const SILHAN = {
  "3,0.70": [
    [0.8, 0.023, 0.083],
    [0.9, 0.019, 0.07],
    [0.99, 0.028, 0.077],
    [1.08, 0.044, 0.078],
    [1.17, 0.041, 0.106],
    [1.26, 0.032, 0.113],
  ],
  "3,0.85": [
    [1.0, 0.026, 0.098],
    [1.08, 0.031, 0.14],
    [1.18, 0.028, 0.163],
    [1.265, 0.025, 0.133],
  ],
  "5.6,0.55": [
    [0.9, 0.025, 0.033],
    [1.0, 0.065, 0.082],
    [1.08, 0.093, 0.098],
    [1.165, 0.085, 0.14],
    [1.26, 0.076, 0.115],
  ],
  "5.6,0.70": [
    [0.9, 0.025, 0.035],
    [1.0, 0.067, 0.075],
    [1.1, 0.067, 0.11],
    [1.17, 0.07, 0.145],
    [1.28, 0.056, 0.108],
  ],
  "5.6,0.85": [
    [0.9, 0.025, 0.058],
    [1.0, 0.063, 0.11],
    [1.09, 0.047, 0.14],
    [1.13, 0.047, 0.165],
    [1.27, 0.039, 0.158],
  ],
  "8,0.55": [
    [0.9, 0.03, 0.027],
    [1.0, 0.113, 0.1],
    [1.09, 0.125, 0.138],
    [1.17, 0.113, 0.142],
    [1.27, 0.098, 0.113],
  ],
  "8,0.70": [
    [0.9, 0.05, 0.052],
    [1.09, 0.115, 0.172],
    [1.175, 0.094, 0.147],
    [1.26, 0.088, 0.134],
  ],
  "8,0.85": [
    [0.9, 0.04, 0.065],
    [1.0, 0.085, 0.14],
    [1.09, 0.074, 0.185],
    [1.18, 0.057, 0.17],
    [1.28, 0.056, 0.158],
  ],
  "16,0.55": [
    [0.8, 0.078, 0.05],
    [0.9, 0.113, 0.105],
    [1.0, 0.226, 0.235],
    [1.085, 0.256, 0.257],
    [1.12, 0.255, 0.255],
  ],
  "16,0.70": [
    [0.8, 0.083, 0.073],
    [0.995, 0.181, 0.232],
    [1.08, 0.225, 0.263],
    [1.125, 0.214, 0.256],
  ],
  "16,0.85": [
    [0.8, 0.052, 0.088],
    [1.0, 0.077, 0.193],
    [1.08, 0.125, 0.252],
    [1.175, 0.108, 0.232],
    [1.275, 0.088, 0.208],
  ],
};
const X1960 = [
  [15, 1, 0.243, 0.226, 0.966, 0.482],
  [10, 1, 0.142, 0.125, 0.985, 0.653],
  [5, 1, 0.047, 0.043, 0.996, 0.825],
  [3, 1, 0.02, 0.019, 1, 0.895],
  [15, 0.8, 0.222, 0.2, 0.773, 0.586],
  [10, 0.8, 0.128, 0.112, 0.788, 0.722],
  [5, 0.8, 0.042, 0.037, 0.797, 0.861],
  [3.3, 0.8, 0.019, 0.017, 0.8, 0.916],
  [15, 0.6, 0.21, 0.18, 0.58, 0.698],
  [10, 0.6, 0.11, 0.098, 0.59, 0.792],
  [7.5, 0.6, 0.068, 0.06, 0.595, 0.843],
  [5, 0.6, 0.035, 0.03, 0.598, 0.895],
  [3, 0.6, 0.014, 0.012, 0.599, 0.937],
];
// [length in diameters, base over maximum diameter, afterbody pressure + base drag at Mach 1.2]
const R100_F13 = [
  [1.78, 0.44, 0.14],
  [1.78, 0.7, 0.115],
  [5, 0.44, 0.06],
  [5, 0.7, 0.085],
];
const boattailOrk = (len, h) =>
  partsOrk({
    name: "boattail",
    finish: "polished",
    nose: { len: 12, shape: "ogive" },
    // a design needs a fin set: one shrunk to nothing
    parts: [
      { t: "tube", len: 40, d: 4, fins: { n: 4, cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, edge: "square" } },
    ].concat(len > 0 ? [{ t: "tail", len, d0: 4, d1: 4 * h }] : []),
  });
const BOATTAIL_CASES = [];
for (const [k, rows] of Object.entries(SILHAN)) {
  const [deg, h] = k.split(",").map(Number),
    xml = boattailOrk((2 * (1 - h)) / Math.tan((deg * Math.PI) / 180), h),
    c = {
      grade: 1,
      tier: "wind tunnel",
      role: "check",
      xml,
      xmlBody: boattailOrk(0, 1),
    };
  BOATTAIL_CASES.push(
    {
      ...c,
      id: `l56k22-${deg}-${h * 100}-pressure`,
      title: `NACA RM L56K22, ${deg}° conical boattail to ${h.toFixed(2)} of the diameter, Mach ${rows[0][0]}–${rows[rows.length - 1][0]}: its pressure drag`,
      quantity: "cdAftPressure",
      pts: rows.map(([M, v]) => [M, v]),
    },
    {
      ...c,
      id: `l56k22-${deg}-${h * 100}-total`,
      // the same boattail's pressure drag is its own case; its base is checked again by TN D-4821's flat bases
      watch: "repeats the boattail's pressure-drag case, with the base behind it",
      title: `NACA RM L56K22, ${deg}° conical boattail to ${h.toFixed(2)} of the diameter: pressure and base drag`,
      quantity: "cdAft",
      pts: rows.map(([M, , v]) => [M, v]),
    },
  );
}
for (const [deg, ld, a, b, len, h] of X1960) {
  BOATTAIL_CASES.push({
    id: `x1960-${deg}-${ld * 10}`,
    grade: 1,
    title: `NASA TM X-1960, ${deg}° conical boattail ${ld.toFixed(1)} diameters long (to ${h.toFixed(2)} of the diameter), Mach 1.22 and 1.32: its pressure drag`,
    tier: "wind tunnel",
    role: "check",
    quantity: "cdAftPressure",
    xml: boattailOrk(4 * len, h),
    xmlBody: boattailOrk(0, 1),
    pts: [
      [1.22, a],
      [1.32, b],
    ],
  });
}
for (const [ld, h, v] of R100_F13)
  BOATTAIL_CASES.push({
    id: `r100-f13-${ld}-${h * 100}`,
    grade: 1,
    title: `NASA TR R-100 figure 13(a), conical afterbody ${ld} diameters long to ${h.toFixed(2)} of the diameter, Mach 1.2: pressure and base drag`,
    tier: "free flight",
    role: "check",
    quantity: "cdAft",
    xml: boattailOrk(4 * ld, h),
    xmlBody: boattailOrk(0, 1),
    pts: [[1.2, v]],
  });

/* NACA RM A57I09 (Lee & Summers, 1957): two bodies of fineness ratio 10 in the Ames 2- by 2-foot transonic wind
   tunnel, Mach 0.6 to 1.4, Reynolds number 8 million on the 20 in length, transition fixed by a ring at 20% of the
   length. Both have a Kármán nose over the front half of a 2 in body; one ends square, the other in a boattail over
   its last 4 in, down to 0.575 of the diameter (an S-shaped curve with no slope at either end, steepest at 7.4°;
   entered as the cone of the same length and base, 6.1°). Foredrag is the balance's drag less the base's, on the
   body's cross-section; the report puts it within ±0.005. It includes the drag of the transition ring, a brass
   wire 0.032 in square round the nose where it is 1.22 in across (a face 0.039 of the cross-section), which the app
   has no part for: grade 2.
   The cylindrical body (figures 9 and 17, which its sting doesn't change): Mach 0.6 and 1.4, each the mean of the
   two figures' rows of points (0.126 and 0.128; 0.155 and 0.155). At Mach 1.00 the two figures disagree by one
   grid square (0.117 and 0.164), so it is left out.
   The boattailed body (figure 13, on the thinnest sting, 0.43 of the base; the two thicker ones read up to 0.01
   lower near Mach 1): 13 Mach numbers. The report warns of shocks reflected off the tunnel walls from Mach 1.06 to
   1.15. The body is 20 in long in a 24 in tunnel, and by its geometry the nose's waves come back onto the last 4 in, the
   boattail, up to about Mach 1.3; its boattail drag there is up to 1.8 times what TM X-1960, theory and SU2 give, and
   agrees with them again at Mach 1.4. So from build 355 the points from Mach 1.0 to 1.2 are listed but not scored
   (A57_WALL).
   The boattail's own pressure drag, from pressures along it with the body held from the side and no sting
   (figure 15, plotted negative: its sign is fixed by the two bodies' foredrag, which differ by this much). */
const A57_RE = 8e6,
  A57_CYL = [
    [0.6, 0.127],
    [1.4, 0.155],
  ],
  // Mach, foredrag of the boattailed body, the boattail's pressure drag
  A57_BT = [
    [0.6, 0.131, 0.013],
    [0.8, 0.139, 0.011],
    [0.9, 0.15, 0.003],
    [0.925, 0.158, 0.024],
    [0.95, 0.171, 0.037],
    [0.975, 0.21, 0.064],
    [1.0, 0.239, 0.106],
    [1.025, 0.25, 0.14],
    [1.05, 0.241, 0.133],
    [1.075, 0.265, 0.108],
    [1.1, 0.257, 0.103],
    [1.2, 0.237, 0.099],
    [1.4, 0.22, 0.074],
  ],
  A57_WALL = (q) => q[0] < 0.99 || q[0] > 1.3,
  a57Ork = (boattail) =>
    partsOrk({
      name: "RM A57I09",
      finish: "polished",
      nose: { len: 10, shape: "haack", param: 0 },
      // a design needs a fin set: one shrunk to nothing
      parts: [
        {
          t: "tube",
          len: boattail ? 6 : 10,
          d: 2,
          fins: { n: 4, cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, edge: "square" },
        },
      ].concat(boattail ? [{ t: "tail", len: 4, d0: 2, d1: 1.15 }] : []),
    });

/* NACA RM A53D02 (James & Carros, 1953): free-flight total drag of a fin-stabilized body of fineness ratio 10 (tangent
   ogive nose, four trapezoidal fins swept 72° with 4% sections), figure 12 and table I. Coefficients on the body's
   cross-section; Reynolds number on the model length. Figure 1(a): a 0.250 in body 2.50 in long, the nose a tangent
   ogive 1.00 in long (radius 4 1/16 in); fins 0.75 in at the root and 0.375 at the tip, 0.500 in tip to tip, their
   trailing edges unswept at the base; 0.030 in thick at the root and 0.015 at the tip (4% of the local chord).
   Section A-A and the text ("asymmetric-wedge leading-edge profiles and blunt, unswept trailing edges"): a flat
   plate with a 20° chisel leading edge and a square trailing edge. Until build 351 the case had a streamlined
   (airfoil) section, so no fin base drag: the four fins' blunt edges are 23% of the body's cross-section. Entered
   as a slab with a square trailing edge and a symmetric leading-edge bevel as long as the chisel (thickness over
   tan 20°, 0.062 in at the mean thickness). The body's base is hollow (a 3/16 in bore 1.25 in deep), which the
   report says may change the base drag.
   The boundary layer: the report's shadowgraphs put transition at a Reynolds number of about 1.6 million (its
   figure 15), so the body was laminar over all its length below about Mach 1.1 and over half of it at Mach 2;
   its own drag estimate uses that. From build 351 the case is scored with the app's natural-transition setting
   (transition at 0.5 million), the nearer of the app's two; with the default (turbulent from the nose, as the case
   was scored before) the app reads 12 to 16% high below Mach 1.6 and within 4% from Mach 1.95 to 3.3. */
const A53 = {
  name: "RM A53D02",
  finish: "polished",
  nose: { len: 1.0, shape: "ogive" },
  parts: [
    {
      t: "tube",
      len: 1.5,
      d: 0.25,
      fins: {
        n: 4,
        cr: 0.75,
        ct: 0.375,
        s: 0.125,
        sw: 0.375,
        t: 0.04 * 0.5625, // 4% of the mean chord (the sections taper in thickness to keep 4%)
        edge: "beveled",
        teEdge: "square",
        // the 20° bevel is cut square to the 71.6° swept leading edge: 0.195 in along the flow (0.062 until build 355)
        le: (0.04 * 0.5625) / Math.tan((20 * Math.PI) / 180) / Math.cos(Math.atan(0.375 / 0.125)),
        aft: 0,
      },
    },
  ],
};
// [Mach, measured Cd, Reynolds number on the model length]
const A53_PTS = [
  [0.598, 0.36, 0.86e6],
  [0.901, 0.365, 1.28e6],
  [1.06, 0.535, 1.54e6],
  [1.32, 0.515, 1.9e6],
  [1.48, 0.475, 2.1e6],
  [1.58, 0.45, 2.3e6],
  [1.95, 0.45, 2.9e6],
  [2.09, 0.425, 3.2e6],
  [2.3, 0.39, 3.5e6],
  [2.56, 0.38, 3.8e6],
  [2.91, 0.325, 4.3e6],
  [3.29, 0.3, 4.9e6],
  [3.99, 0.24, 6.6e6],
  [4.57, 0.2, 7.5e6],
];

/* NACA RM E50D28 (1950): the half-scale RM-10 missile in the Lewis 8- by 6-foot tunnel, Mach 1.49 to 1.98. The drag
   its four 60°-swept fins (circular-arc sections 10% thick normal to the leading edge, as NACA Report 1160 gives
   them, so 5% along the flow; taper ratio 1) add to the body (figure 8(d) minus figure 6), less the fins' measured
   base-pressure increase (figure 9), on the body's maximum cross-section. Reynolds number 4.5 million per foot.
   The body is the RM-10's own with its tapering afterbody as one cone (until build 341 a 6 in ogive and cylinder:
   its base was 2.7 times too large, and so was what the app had the fins do to it, 0.017 for the 0.006 it has on
   the real base, where the tunnel measured 0.004 to 0.007).
   The fins, from figure 2: chord 9.07 in along the flow (the flight vehicle's 18.14 in, NACA RM L55H02, at half
   scale), tips 8.95 in from the axis, roots on the tapering afterbody from station 64.5 (radius 2.44 in) to the base
   (1.82 in), so about 6.82 in of exposed span. Until build 341 this case had the 9.07 in as the leading edge's sweep
   length and so 5.24 in of span: fins a quarter too small, which hid about 0.03 of excess drag (the sweep rule of
   the fins' transonic peak was fitted with them, units-and-fin-edges.js; it leaves the peak next to nothing at 60°
   either way). */
/** The RM-10 as an OpenRocket design: scale 1 is the flight vehicle (12 in across), 0.5 the tunnel model. */
const RM10 = (fins, scale = 0.5, finish = "smooth") =>
  partsOrk({
    name: "RM-10",
    finish,
    // a parabolic arc with its greatest diameter 90 in back, cut off at a base 7.272 in across (NACA RM L55H02,
    // figure 1). The arc behind its greatest diameter, r = 6·[1 − ((x − 90)/90)²], is exactly a shrinking
    // parabolic transition with shape parameter 1 (r − r_base = Δr·(2u/L − (u/L)²), u from the base), so the last
    // 56.45 in is entered as that. Until build 354 it was entered as a cone, and until build 355
    // the app flew it as one (AERODYNAMICS.md, gap 16e).
    nose: { len: 90 * scale, shape: "parabolic", param: 1 },
    parts: [
      { t: "tube", len: 0.05 * scale, d: 12 * scale },
      {
        t: "tail",
        len: 56.45 * scale,
        d0: 12 * scale,
        d1: 7.272 * scale,
        shape: "parabolic",
        param: 1,
        fins: fins
          ? {
              n: 4,
              cr: 18.14 * scale,
              ct: 18.14 * scale,
              s: 13.6 * scale,
              sw: 13.6 * scale * Math.tan(Math.PI / 3),
              t: 0.907 * scale,
              edge: "airfoil",
              aft: -0.64 * scale,
            }
          : // a design needs a fin set: the body alone carries one shrunk to nothing
            { n: 4, cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, edge: "airfoil", aft: 0 },
      },
    ],
  });
// [Mach, what the four fins add: body with fins (figure 8(d)) less the body alone (figure 6)]. That includes what the
// fins do to the base pressure, as the app's own difference does; the report measures that part at 0.004 to 0.007
// (figure 9), where the app has about 0.02 (AERODYNAMICS.md, gap 1). Until build 341 it was taken off the measurement only.
const RM10_PTS = [
  [1.49, 0.255 - 0.157],
  [1.59, 0.255 - 0.155],
  [1.78, 0.255 - 0.151],
  [1.98, 0.255 - 0.149],
];

/* NACA RM E51C06 (Cohen, 1951): four bodies of revolution in the Lewis 8- by 6-foot supersonic tunnel, Mach 1.50 to
   1.99, Reynolds number about 33 million on the length (table II), sting-mounted, forces on the body only and base
   pressure from four orifices. Models 1 and 2 share the RM-10's parabolic forebody: r = x·√(c/2)·(2 − x/45),
   c = 2/15², to a 6 in diameter at station 45 (the app's parabolic nose, shape parameter 1, 45 in long), then a
   cylinder to station 61.25. Model 1 ends in a 12 in boattail, r = 3 − x₁²/121.8 (x₁ from station 61.25), to a
   3.6354 in base (Ab/Amax 0.367) at station 73.25; it leaves the cylinder with no slope and ends at 11.1°. That is
   exactly a shrinking parabolic transition with shape parameter 1 and is entered as one. Model 2 ends in a 12 in
   cylinder instead (73.25 in long, a flat base the full diameter). Table I's coordinates at stations 64 and 68
   (2.966, 2.727) disagree with its own equation (2.938, 2.626), which the other five stations match to 0.008: the
   equation is taken. No fins: each design carries a fin set shrunk to nothing.
   Drag at zero angle of attack on the maximum cross-section, figure 9 (total, base, fore drag, and boattail surface
   pressure drag, which the report takes as model 1's fore drag less model 2's), read in build 354 twice: once by eye
   and once by the centroids of the plotted markers at 2400 px across the page, against the local grid lines (the
   scan is slightly skewed); the two agree within 0.002. Base drag also checked against figure 10's base pressure
   coefficient × Ab/Amax (within 0.004); the values here average the two. Mach 1.50 and 1.60 are left out: the
   report says the tunnel's flow irregularities probably lowered the drag there by up to 6% and extrapolates the
   curves through them. The report records neither the finish nor where the boundary layer turned turbulent
   (scored as polished with the app's default transition: grade 2 where friction counts). It notes the sting (0.40
   of the diameter, 2.71 diameters free) leaves model 1's base pressure and boattail drag alone but may change
   model 2's base pressure "significantly", so model 2's base and total drag are grade 3. The boattail's pressure
   drag by the report's definition also holds the friction model 2's last 12 in has over the boattail's, about
   0.002, inside the reading. */
// a design needs a fin set: a body alone carries one shrunk to nothing
const NO_FINS = { n: 4, cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, edge: "airfoil", aft: 0 };
const E51C06 = (boattail) =>
  partsOrk({
    name: `RM E51C06 model ${boattail ? 1 : 2}`,
    finish: "polished",
    nose: { len: 45, shape: "parabolic", param: 1 },
    parts: boattail
      ? [
          { t: "tube", len: 16.25, d: 6 },
          { t: "tail", len: 12, d0: 6, d1: 3.6354, shape: "parabolic", param: 1, fins: NO_FINS },
        ]
      : [{ t: "tube", len: 28.25, d: 6, fins: NO_FINS }],
  });
// [Mach, model 1, model 2] at Mach 1.79 and 1.99; Reynolds numbers from table II
const E51C06_RE = { 1: [32.7e6, 32.6e6], 2: [31.7e6, 33.4e6] },
  E51C06_PTS = {
    cd: [
      [1.79, 0.18, 0.257],
      [1.99, 0.175, 0.249],
    ],
    cdBase: [
      [1.79, 0.023, 0.162],
      [1.99, 0.027, 0.157],
    ],
    cdFore: [
      [1.79, 0.156, 0.093],
      [1.99, 0.148, 0.092],
    ],
    cdAftPressure: [
      [1.79, 0.064],
      [1.99, 0.057],
    ],
  };

/* NACA TN 3650 (Welsh, 1956; supersedes RM L50F01): 60° delta wings on rocket-propelled bodies in free flight, Mach
   0.7 to 1.6, the wing's drag (with its interference on the body) as the winged models' drag less the wingless
   model's, on the exposed wing area of 200 sq in (figures 5 and 6). The leading edge is inside the Mach cone over the
   whole run (normal Mach number M·cos 60° under 1 to Mach 2), the case the app's fin wave drag is least sure of.
   Figure 1: a pine and balsa body 5 in across and 55.063 in long, a pointed ogive 17.5 in long (2.30 in across at
   station 5, 4.50 at 12.5: close to a tangent ogive's 2.47 and 4.60, entered as one); the wing's theoretical apex
   1.03 in behind station 17.5 and its unswept trailing edge at station 41.48, 26.48 in across (aspect ratio 2.31): a
   theoretical root chord of 22.95 in, so 18.60 in at the body and 10.74 in of exposed span per panel. Sections
   streamwise, the same share of the chord all along the span (entered at that share of the exposed panel's mean chord,
   12.40 in, as the app takes thickness ratio from it): double wedges 6% thick with the ridge at 20%, 50% and 80% of
   the chord, a 3% double wedge, and NACA 65-006. Four aluminum tail fins 0.091 in thick, leading edge swept 45°, tip
   chord 1.36 in, roughly 4.6 in of span, between the wing panels: entered approximately (root 5.95, span 4.59), as
   they are on both models and cancel in the difference. Reynolds number on the wing's 15.25 in mean chord, figure 3:
   3.4 million at Mach 0.61 rising about linearly to 13.8 million at Mach 1.77.
   Read in build 354 by tracing each experimental curve (solid, against the dashed theory) along the scan at 2400 px
   across the page, checked against the grid by eye; ±0.0005 of reading. The report's probable error: ±0.002 at Mach
   0.8, ±0.0013 at Mach 1.1, +0.0035/−0.0015 at Mach 1.4; most configurations flew once. Subsonic points are left out
   (there the difference is small beside the body's drag and the report calls it low in accuracy). The finish of the
   aluminum wings is not recorded (scored polished: the app's friction on them then matches the report's own 0.006).
   The ridge at 20% or 80% is entered as bevels of 20% and 80% of the mean chord (the app's bevels are lengths), and
   the 65-006 as the app's airfoil section (a circular arc): one more assumption each. */
const TN3650_TAIL = { n: 4, cr: 5.95, ct: 1.36, s: 4.59, sw: 4.59, t: 0.091, edge: "square", aft: 0 };
const tn3650Ork = (wing) =>
  partsOrk({
    name: `NACA TN 3650 ${wing ? wing.name : "wingless body"}`,
    finish: "polished",
    nose: { len: 17.5, shape: "ogive", param: 1 },
    parts: [
      {
        t: "tube",
        len: 55.063 - 17.5 - 13.583,
        d: 5,
        fins: wing
          ? {
              n: 2,
              cr: 18.6,
              ct: 0.01,
              s: 10.74,
              sw: 18.59,
              t: wing.tc * 12.4,
              edge: wing.edge,
              le: wing.le,
              te: wing.te,
              aft: 0,
            }
          : null,
      },
      { t: "tube", len: 13.583, d: 5, fins: TN3650_TAIL },
    ],
  });
// Reynolds number per metre at a Mach number (figure 3, on the 15.25 in mean chord)
const tn3650Re = (M) => (3.43e6 + 8.9e6 * (M - 0.613)) / (15.25 * IN),
  TN3650_K = (Math.PI * 2.5 * 2.5) / 200, // the wing's coefficients onto the body's cross-section
  TN3650 = [
    // [id, title, wing, grade, unknown, [Mach, CDw]]
    [
      "dw6-50",
      "6% double wedge, ridge at 50%",
      { name: "6% double wedge", tc: 0.06, edge: "doublewedge" },
      2,
      "the wings' finish (scored polished)",
      [
        [1.1, 0.0183],
        [1.2, 0.0182],
        [1.3, 0.0177],
        [1.4, 0.019],
        [1.5, 0.0204],
        [1.6, 0.0217],
      ],
    ],
    [
      "dw3-50",
      "3% double wedge, ridge at 50%",
      { name: "3% double wedge", tc: 0.03, edge: "doublewedge" },
      2,
      "the wings' finish (scored polished)",
      [
        [1.2, 0.0117],
        [1.3, 0.0099],
        [1.4, 0.01],
        [1.5, 0.0108],
        [1.6, 0.0121],
      ],
    ],
    [
      "dw6-20",
      "6% double wedge, ridge at 20%",
      { name: "6% wedge, ridge at 20%", tc: 0.06, edge: "beveled", le: 0.2 * 12.4, te: 0.8 * 12.4 },
      3,
      "the wings' finish (scored polished); the ridge entered as bevels of the mean chord",
      [
        [1.1, 0.0164],
        [1.2, 0.0153],
        [1.3, 0.0172],
        [1.4, 0.0189],
        [1.5, 0.0204],
        [1.6, 0.0216],
      ],
    ],
    [
      "dw6-80",
      "6% double wedge, ridge at 80%",
      { name: "6% wedge, ridge at 80%", tc: 0.06, edge: "beveled", le: 0.8 * 12.4, te: 0.2 * 12.4 },
      3,
      "the wings' finish (scored polished); the ridge entered as bevels of the mean chord",
      [
        [1.1, 0.032],
        [1.2, 0.0285],
        [1.3, 0.0248],
        [1.4, 0.0238],
        [1.5, 0.025],
        [1.6, 0.0247],
      ],
    ],
    [
      "naca65-006",
      "NACA 65-006",
      { name: "NACA 65-006", tc: 0.06, edge: "airfoil" },
      3,
      "the wings' finish (scored polished); the 65-006 entered as the app's airfoil section",
      [
        [1.1, 0.0149],
        [1.2, 0.0141],
        [1.3, 0.0143],
        [1.4, 0.016],
        [1.5, 0.019],
        [1.6, 0.0197],
      ],
    ],
  ];
const TN3650_CASES = TN3650.map(([id, name, wing, grade, unknown, pts]) => ({
  id: `tn3650-${id}`,
  grade,
  unknown,
  title: `NACA TN 3650, 60° delta wing, ${name}, free flight, Mach 1.1–1.6: the drag the wing adds`,
  tier: "free flight",
  role: "check",
  quantity: "cdFins",
  xml: tn3650Ork(wing),
  xmlBody: tn3650Ork(null),
  pts: pts.map(([M, v]) => [M, +(v / TN3650_K).toFixed(4), tn3650Re(M)]),
}));
const E51C06_CASES = [];
for (const model of [1, 2])
  for (const q of ["cd", "cdBase", "cdFore"]) {
    const sting = model === 2 && q !== "cdFore",
      grade = sting ? 3 : model === 1 && q === "cdBase" ? 1 : 2,
      unknown = [
        ...(q === "cdBase" && model === 1 ? [] : ["the finish (not recorded; scored as polished)"]),
        ...(sting ? ["what the sting does to the base pressure (the report: it may be significant)"] : []),
      ];
    E51C06_CASES.push({
      id: `e51c06-m${model}-${q === "cd" ? "total" : q === "cdBase" ? "base" : "fore"}`,
      grade,
      ...(unknown.length ? { unknown: unknown.join("; ") } : {}),
      title: `NACA RM E51C06 model ${model}, ${model === 1 ? "parabolic forebody with a curved 12 in boattail" : "parabolic forebody with a cylindrical afterbody"}, Mach 1.79 and 1.99: ${q === "cd" ? "total drag" : q === "cdBase" ? "base drag" : "fore drag (total less base)"}`,
      tier: "wind tunnel",
      role: "check",
      quantity: q,
      xml: E51C06(model === 1),
      pts: E51C06_PTS[q].map((r, i) => [r[0], r[model], E51C06_RE[model][i]]),
    });
  }
E51C06_CASES.push({
  id: "e51c06-boattail-pressure",
  grade: 1,
  title:
    "NACA RM E51C06, curved 12 in boattail to 0.61 of the diameter (model 1 less model 2), Mach 1.79 and 1.99: its pressure drag",
  tier: "wind tunnel",
  role: "check",
  quantity: "cdAftPressure",
  xml: E51C06(true),
  xmlBody: E51C06(false),
  pts: E51C06_PTS.cdAftPressure,
});

/* Four reports read in build 354 for the boattail and 60°-fin gaps (PDFs in the reference library).

   NACA RM L54C16 (de Moraes and Nowitzky, 1954): three cone-cylinders 18.90 in long and 2.40 in across (fineness
   7.87), 10° half-angle conical nose, in the Wallops preflight jet at Mach 1.59, Reynolds number 17.8 million on
   the length, natural transition (turbulent at the base). Model 1 ends square; models 2 and 3 end in conical
   boattails of 5° and 10° to a 1.60 in base (figure 2's orifice radii put the base radius at 0.80 in on both: area
   0.444 of the maximum), so 4.57 in and 2.27 in long (1.90 and 0.945 diameters, as figures 5(a) and 7 show). The
   table's 1.120 in for model 3's orifice at 0.924 of the length doesn't fit a 10° cone through its other two (1.05
   would): a misprint, not used. Power off: boattail pressure drag (figure 5(b), from the measured pressures; model
   3's from two orifices with the curve drawn parallel to theory, so grade 2), base pressure coefficient (figure 6:
   −0.195, −0.120, −0.093, stated accuracy ±0.005) times the base's share of the area. Figure 7's afterbody drag
   (0.195, 0.088, 0.130) is their sum within 0.003. This is the first measurement here of a conical boattail alone
   between Mach 1.4 and 2.5 (AERODYNAMICS.md, gap 16c).

   NACA TN 3708 (Bromm and Goodwin, 1956; supersedes RM L53I29b): seven bodies of fineness 8 (8 in long, 1 in across)
   shaped for least wave drag by NACA TN 2550, in the Langley 9-inch tunnel at Mach 1.62, 1.93, 2.41. Model 7 has no
   boattail: it is the von Kármán ogive (the equation's limit), which the app has exactly (Haack, parameter 0).
   Base drag from figure 5 after the boundary layer has turned turbulent ahead of the base (the abrupt drop the
   report describes): stated accuracy ±0.002. Models 1 to 6 are not entered: their afterbodies are S-shaped (no
   slope where they leave the greatest diameter and none at the base), which no tail cone shape here describes.

   NACA RM L51L03 (Stoney, 1952): a rocket-propelled body of fineness 8.91 in free flight, Mach 0.6 to 1.9, with
   pressures measured at eight stations and the base. Figure 1 and the text's equations: 66.8 in long, 7.5 in
   across at 80% of the length; ahead of that r/R = 1 − (x/L − 0.8)²/0.64 (the app's parabolic nose, parameter 1,
   53.44 in long), behind it r/R = 1 − 14.063·(x/L − 0.8)² to a 3.28 in base (area 0.191): exactly a shrinking
   parabolic transition of parameter 1, 13.36 in long, ending at 17.5° ("sharply convergent"). Three 45° swept
   untapered fins of 9 in chord, 0.25 in thick with 3 in wedges each end (hexagonal, 2.78%), tips 12.6 in from the
   axis (exposed area 1.69 sq ft in all: 9.0 in of span), root trailing edge at station 60.5, so the roots run
   from just ahead of the greatest diameter onto the boattail. Wood with a clear lacquer finish (scored polished from build 354, as for RM L51E18 below).
   Figure 11(a): the boattail's pressure drag from the integrated pressures (the text's table gives 0.157 at Mach
   1.4, which the trace here reads as 0.159: 0.002 taken off every reading). Figure 11(c): total drag (the mean of
   three identical models of the report's reference 1, without this model's nose boom); Reynolds number from
   figure 3. Total drag at Mach 1.0 to 1.1 is left out (the report: least reliable through the drag rise).

   NACA RM L52D29 (Hopko and Sandahl, 1952): the vehicle of TR R-100's configuration 11 (same body ordinates, 8°
   boattail and 60° delta fins) flown with four fins (model 1, to Mach 2.7) and with two of its fins replaced by
   wings of 200 to 242 sq in exposed area. Wing 2 is the fin itself scaled 1.95 times (root 20.598 in, tip 1.95,
   exposed span 10.725, 0.250 in thick, bevels 1.462 and 0.731 in along the chord); wing 5 is a 60° delta with
   NACA 65A003 sections (root 18.612, span 10.746, entered as the app's airfoil section at 3%). Root trailing
   edges at station 49.22. Figure 8: wing plus interference drag on the exposed wing area (stated accuracy
   ±0.001), which the report got by taking a body with two fins off each winged model. Figure 7(a): model 1's
   total drag (±0.010), entered above Mach 2 only: below that it repeats configuration 11 (0.369, 0.329, 0.299,
   0.273 at Mach 1.2, 1.4, 1.6, 2.0 against that case's 0.386, 0.332, 0.300, 0.265). Reynolds number from figure 6
   (on the fins' 5.78 in mean chord: 0.20 to 1.11 million per inch from Mach 1.2 to 2.7). */
const L54C16 = (beta) => {
  const nose = 1.2 / Math.tan((10 * Math.PI) / 180),
    tail = beta ? 0.4 / Math.tan((beta * Math.PI) / 180) : 0;
  return partsOrk({
    name: `RM L54C16 ${beta}° boattail`,
    finish: "polished",
    nose: { len: nose, shape: "conical", param: 0 },
    parts: beta
      ? [
          { t: "tube", len: 18.9 - nose - tail, d: 2.4 },
          { t: "tail", len: tail, d0: 2.4, d1: 1.6, fins: NO_FINS },
        ]
      : [{ t: "tube", len: 18.9 - nose, d: 2.4, fins: NO_FINS }],
  });
};
const L54C16_CASES = [
  ...[
    [5, 0.034, 2], // the report's Mach number is good to ±0.03, worth ±0.025 of pressure coefficient at the boattail
    [10, 0.087, 2],
  ].map(([beta, v, grade]) => ({
    id: `l54c16-b${beta}-pressure`,
    grade,
    ...{
      unknown:
        beta > 5
          ? "the pressure curve was drawn through two orifices, parallel to theory"
          : "the Mach number, to ±0.03",
    },
    title: `NACA RM L54C16, ${beta}° conical boattail to 0.67 of the diameter, Mach 1.59: its pressure drag`,
    tier: "wind tunnel",
    role: "check",
    quantity: "cdAftPressure",
    xml: L54C16(beta),
    xmlBody: L54C16(0),
    pts: [[1.59, v]],
  })),
  ...[
    [0, 0.195],
    [5, 0.053],
    [10, 0.041],
  ].map(([beta, v]) => ({
    id: `l54c16-b${beta}-base`,
    grade: 1,
    title: `NACA RM L54C16, ${beta ? `${beta}° conical boattail` : "cone-cylinder with a square base"}, Mach 1.59: base drag`,
    tier: "wind tunnel",
    role: "check",
    quantity: "cdBase",
    xml: L54C16(beta),
    pts: [[1.59, v, 17.8e6]],
  })),
];
const TN3708_CASES = [
  {
    id: "tn3708-m7-base",
    grade: 1,
    title: "NACA TN 3708 model 7, von Kármán ogive of fineness 8 with a full base, Mach 1.62 to 2.41: base drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdBase",
    xml: partsOrk({
      name: "TN 3708 model 7",
      finish: "polished",
      nose: { len: 7.99, shape: "haack", param: 0 },
      parts: [{ t: "tube", len: 0.01, d: 1, fins: NO_FINS }],
    }),
    pts: [
      [1.62, 0.179, 9.5e6],
      [1.93, 0.168, 9.7e6],
      [2.41, 0.119, 7.0e6],
    ],
  },
];
const L51L03 = (fins, tail = true) =>
  partsOrk({
    name: "RM L51L03",
    finish: "polished",
    nose: { len: 53.44, shape: "parabolic", param: 1 },
    parts: tail
      ? [{ t: "tail", len: 13.36, d0: 7.5, d1: 3.28, shape: "parabolic", param: 1, fins: fins || NO_FINS }]
      : [{ t: "tube", len: 0.01, d: 7.5, fins: NO_FINS }],
  });
// Reynolds number on the 66.8 in length, coasting (figure 3)
const L51L03_RE = [
  [0.8, 22e6],
  [0.9, 26e6],
  [1.2, 37.5e6],
  [1.3, 41.5e6],
  [1.4, 46e6],
  [1.5, 51e6],
  [1.6, 56e6],
];
/* NACA RM L51F29 (Katz and Stoney, 1951): base pressure in flight on five parabolic bodies, all closing to the same base
   (0.437 of the diameter, area 0.191) over tails 3.62 to 9.8 diameters long, so that only the slope they end at differs
   (8.8° to 3.3°). 7.5 in across, lacquered wood, three of RM L51L03's fins ending at 90.53% of the length. Figure 6(a),
   traced on the chart's own grid (75 crossings, mean error 0.8 px, about 0.0004); the base pressure times 0.191. Stated
   accuracy of the pressure ±0.015 at Mach 1.1 and ±0.005 at 1.4 (±0.003 and ±0.001 of drag here). The app's
   base rule for curved tails was chosen with these in view (AERODYNAMICS.md, gap 16e). */
const L51F29 = [
  // [forebody, tail (diameters), slope at the base, [Mach, base pressure coefficient]]
  [
    1,
    2.42,
    3.62,
    8.8,
    [
      [0.9, 0.022],
      [1.05, 0.007],
      [1.1, 0.0055],
      [1.2, -0.0005],
      [1.3, -0.0105],
      [1.4, -0.022],
    ],
  ],
  [
    2,
    3.56,
    5.35,
    6,
    [
      [0.9, 0.001],
      [1.05, -0.0282],
      [1.1, -0.024],
      [1.2, -0.017],
      [1.3, -0.0128],
      [1.4, -0.013],
    ],
  ],
  [
    3,
    10.67,
    7.11,
    4.5,
    [
      [1.05, -0.0367],
      [1.1, -0.0385],
      [1.2, -0.0406],
      [1.3, -0.0415],
      [1.4, -0.032],
    ],
  ],
  [
    4,
    5,
    7.5,
    4.3,
    [
      [0.9, -0.051],
      [1.05, -0.062],
      [1.1, -0.0779],
      [1.2, -0.06],
      [1.3, -0.046],
      [1.4, -0.0392],
    ],
  ],
  [
    5,
    14.7,
    9.8,
    3.3,
    [
      [1.15, -0.0983],
      [1.2, -0.096],
      [1.3, -0.0946],
      [1.4, -0.0943],
    ],
  ],
];
const L51F29_CASES = L51F29.map(([k, fore, aft, deg, pts]) => ({
  id: `l51f29-${k}`,
  grade: 1,
  title: `NACA RM L51F29 body ${k}, parabolic tail ${aft} diameters long ending at ${deg}°, free flight, Mach ${pts[0][0]} to 1.4: base drag`,
  tier: "free flight",
  role: "check",
  quantity: "cdBase",
  xml: partsOrk({
    name: `RM L51F29 ${k}`,
    finish: "polished",
    nose: { len: 7.5 * fore, shape: "parabolic", param: 1 },
    parts: [
      {
        t: "tail",
        len: 7.5 * aft,
        d0: 7.5,
        d1: 3.28,
        shape: "parabolic",
        param: 1,
        fins: {
          n: 3,
          cr: 9,
          ct: 9,
          s: 9,
          sw: 9,
          t: 0.25,
          edge: "beveled",
          le: 3,
          te: 3,
          aft: 0.0947 * 7.5 * (fore + aft),
        },
      },
    ],
  }),
  pts: pts.map(([M, cp]) => [M, -cp * 0.191]),
}));
const L51L03_CASES = [
  {
    id: "l51l03-boattail-pressure",
    aside:
      "the split between nose and boattail can't be right: the nose's drag is negative above Mach 1, and the report allows 0.025 more on every pressure, which takes 0.02 off the boattail's",
    grade: 3,
    title:
      "NACA RM L51L03, parabolic boattail ending at 17.5° and 0.44 of the diameter, fins on it, free flight, Mach 1.05 to 1.6: its pressure drag",
    tier: "free flight",
    role: "check",
    quantity: "cdAftPressure",
    xml: L51L03(null),
    xmlBody: L51L03(null, false),
    pts: [
      [1.05, 0.184],
      [1.2, 0.174],
      [1.3, 0.167],
      [1.4, 0.157],
      [1.5, 0.145],
      [1.6, 0.133],
    ],
  },
  // figure 11(a)'s total (nose and boattail, from the measured pressures), read on its printed grid to about ±0.002; at
  // Mach 1.4 it reads the 0.151 that figure 11(b) prints. Reynolds numbers don't matter to a pressure drag here.
  {
    id: "l51l03-body-pressure",
    grade: 2,
    unknown: "the level of the pressures (up to 0.025 low by the report, which moves this sum by about 0.005)",
    title:
      "NACA RM L51L03, parabolic body of fineness 8.91, fins on its boattail, free flight, Mach 0.8 to 1.6: the body's pressure drag",
    tier: "free flight",
    role: "check",
    quantity: "cdBodyPressure",
    xml: L51L03(null),
    pts: [
      [0.8, 0.028],
      [0.85, 0.031],
      [0.9, 0.034],
      [0.93, 0.042],
      [0.95, 0.082],
      [0.98, 0.111],
      [1.02, 0.173],
      [1.05, 0.172],
      [1.1, 0.165],
      [1.2, 0.162],
      [1.3, 0.158],
      [1.4, 0.151],
      [1.5, 0.142],
      [1.6, 0.135],
    ].map(([M, v]) => [M, v, 31e6 * M]),
  },
  {
    id: "l51l03-cd",
    aside:
      "the total is the mean of three other models; the one whose pressures were measured had about 20% more, unexplained",
    grade: 3,
    unknown: "the finish (clear lacquer on wood; scored polished)",
    title:
      "NACA RM L51L03, parabolic body of fineness 8.91 with three 45° fins on its boattail, free flight, Mach 0.8 to 1.6: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: L51L03({ n: 3, cr: 9, ct: 9, s: 9, sw: 9, t: 0.25, edge: "beveled", le: 3, te: 3, aft: 6.3 }),
    pts: [0.1, 0.106, 0.277, 0.265, 0.254, 0.2505, 0.2495].map((v, i) => [L51L03_RE[i][0], v, L51L03_RE[i][1]]),
  },
];
const L52D29 = (fins) =>
  partsOrk({
    name: "RM L52D29",
    finish: "polished",
    nose: { len: 17.5, shape: "parabolic", param: 0.91 },
    parts: [
      { t: "tube", len: 32.72, d: 5, fins: fins || NO_FINS },
      { t: "tail", len: 5.78, d0: 5, d1: 3.376 },
    ],
  });
// Reynolds number per inch at a Mach number (figure 6, model 1's curve over its fins' 5.78 in mean chord)
const l52d29Re = (M) => {
  const T = [
    [1.2, 0.2],
    [1.4, 0.26],
    [1.6, 0.346],
    [1.8, 0.45],
    [2.0, 0.57],
    [2.2, 0.71],
    [2.4, 0.865],
    [2.6, 1.04],
    [2.7, 1.11],
  ];
  for (let i = 1; i < T.length; i++)
    if (M <= T[i][0])
      return 1e6 * (T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (M - T[i - 1][0])) / (T[i][0] - T[i - 1][0]));
  return 1.11e6;
};
const L52D29_CASES = [
  ...[
    [
      "wing2",
      "the configuration 11 fin scaled 1.95 times (flat plate 0.25 in thick, bevelled)",
      { n: 2, cr: 20.598, ct: 1.95, s: 10.725, sw: 18.648, t: 0.25, edge: "beveled", le: 1.462, te: 0.731, aft: 1 },
      242,
      1,
      undefined,
      [0.0132, 0.0118, 0.0106, 0.0101, 0.0097, 0.0094, 0.0092, 0.0089],
      1.2,
    ],
    [
      "wing5",
      "NACA 65A003 sections",
      { n: 2, cr: 18.612, ct: 0.01, s: 10.746, sw: 18.602, t: 0.03 * 12.41, edge: "airfoil", aft: 1 },
      200,
      2,
      "the 65A003 entered as the app's airfoil section; its rounded tip entered pointed",
      [0.0087, 0.0082, 0.008, 0.0079, 0.008],
      1.8,
    ],
  ].map(([id, name, wing, area, grade, unknown, vals, M0]) => ({
    id: `l52d29-${id}`,
    grade,
    ...(unknown ? { unknown } : {}),
    // The report gets each wing's drag by taking off "the body and two fins", which it finds by extrapolating
    // linearly in fin area from model 1 (four fins: TR R-100's configuration 11) and model 2 (two fins, two fins
    // scaled 1.95 times): so the scaled fin's figure is made from configuration 11's own total drag, not measured apart.
    ...(id === "wing2"
      ? { watch: "derived from configuration 11's own drag (r100-11-cd) and model 2's by extrapolation" }
      : {}),
    title: `NACA RM L52D29, 60° delta wing, ${name}, free flight, Mach ${M0} to 2.6: the drag the wing adds`,
    tier: "free flight",
    role: "check",
    quantity: "cdFins",
    xml: L52D29(wing),
    xmlBody: L52D29(null),
    pts: vals.map((v, i) => {
      const M = +(M0 + 0.2 * i).toFixed(1);
      return [M, +((v * area) / (Math.PI * 6.25)).toFixed(4), l52d29Re(M) / IN];
    }),
  })),
  {
    id: "l52d29-model1-cd",
    watch: "the same vehicle as TR R-100's configuration 11 (r100-11-cd)",
    grade: 1,
    title: "NACA RM L52D29 model 1 (TR R-100's configuration 11 again), free flight, Mach 2.2 to 2.6: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: L52D29({
      n: 4,
      cr: 10.53,
      ct: 1,
      s: 5.5,
      sw: 9.53,
      t: 0.128,
      edge: "beveled",
      le: 0.75,
      te: 0.375,
      aft: -2.75,
    }),
    pts: [
      [2.2, 0.2575],
      [2.4, 0.246],
      [2.6, 0.234],
    ].map(([M, v]) => [M, v, l52d29Re(M) * 56]),
  },
];

/* NACA RM L52B26 (Jackson, 1952): two half-scale RM-10s flown from Wallops, one polished, one with
   60-mesh sand (grains 0.0098 in, "saturation density") cemented on the forward 84.6% of the body; both bodies had a
   turbulent boundary layer without it. Total drag from figure 5: 0.255, 0.245, 0.238, 0.232, 0.227, 0.223 smooth and
   0.305, 0.300, 0.292, 0.290, 0.288, 0.287 rough at Mach 1.1 to 1.6. Scored as what the roughness adds. The app has
   one finish for the whole body, so its rough body is rough to the base and its fins stay polished: it carries sand
   on about an eighth more wetted area than the flight did, which is why this is grade 2. Reynolds number on the
   73.2 in length from figure 4, 20e6 at Mach 0.95 rising 52e6 per unit of Mach. */
const L52B26_RE = (M) => (20e6 + (M - 0.95) * 52e6) / (73.2 * IN);
const L52B26_CASES = [
  {
    id: "l52b26-sand",
    grade: 2,
    title:
      "NACA RM L52B26, half-scale RM-10 in flight, Mach 1.1 to 1.6: what 0.0098 in sand on the forward 85% of the body adds to the drag",
    tier: "free flight",
    role: "check",
    quantity: "cdBump",
    xml: RM10(true, 0.5, "polished"),
    design: { finish: 0.0098 * IN, finFinish: 2e-6 },
    xmlBody: RM10(true, 0.5, "polished"),
    pts: [
      [1.1, 0.05],
      [1.2, 0.055],
      [1.3, 0.054],
      [1.4, 0.058],
      [1.5, 0.061],
      [1.6, 0.064],
    ].map(([M, v]) => [M, v, L52B26_RE(M)]),
  },
];

/* NACA RM E53I04 (Messing, Rabb and Disher, 1953): a 9.25 in cone-cylinder, 80 in long, dropped from an aeroplane at
   35,000 ft and driven to Mach 5.18 by its own rocket. Skin hand-polished stainless steel; four fins of 0.125 in
   steel plate, root 11.5 in, tip 7.5 in, span 25.25 in over all, whose edge shape the report does not give.
   Figure 2 marks the cone both as 20° and as 27.50 in long, which disagree (20° makes 26.23 in; 27.50 in makes
   19.1°). The cone's pressure, measured at one orifice 17 in back, follows the report's theory for a 10° half-angle
   while the rocket burns, so the cone is entered as 20° and 26.23 in.
   Cone pressure drag, figure 12, rocket burning: that one orifice's pressure coefficient, taken as the whole
   cone's. The same orifice read 0.015 to 0.02 higher on the way down (0.10 near Mach 4), above the theory, which the
   report puts to lag in the instrument; those points are not used.
   Base drag, figure 13, coasting after burnout: one orifice in the annulus round a dead nozzle, the pressure taken
   over the whole 0.467 sq ft base. Reynolds number on the length about 103e6.
   Total drag while coasting (accelerometer, figure 17) is 0.215, 0.208, 0.205, 0.204, 0.198 at Mach 4.0 to 4.8. It
   is not scored: the app gives 0.200 with bevelled fin edges, 0.246 rounded and 0.258 square at Mach 4, and the
   report does not say which the fins had (AERODYNAMICS.md, gap 13). */
const E53I04 = partsOrk({
  name: "RM E53I04",
  finish: "polished",
  nose: { len: 26.23, shape: "conical", param: 0 },
  parts: [
    {
      t: "tube",
      len: 53.77,
      d: 9.25,
      fins: { n: 4, cr: 11.5, ct: 7.5, s: 8, sw: 4, t: 0.125, edge: "rounded", aft: 0 },
    },
  ],
});
const E53I04_CASES = [
  {
    id: "e53i04-cone-pressure",
    grade: 2,
    title: "NACA RM E53I04, 20° cone in flight, Mach 1.95 to 4.8: cone pressure drag from one orifice",
    tier: "free flight",
    role: "check",
    quantity: "cdNose",
    xml: E53I04,
    pts: [
      [1.95, 0.112],
      [2.66, 0.093],
      [3.19, 0.085],
      [4.15, 0.077],
      [4.78, 0.079],
    ],
  },
  {
    id: "e53i04-base",
    grade: 2,
    title: "NACA RM E53I04, 9.25 in cone-cylinder coasting after burnout, Mach 3.6 to 4.7: base drag",
    tier: "free flight",
    role: "check",
    quantity: "cdBase",
    xml: E53I04,
    pts: [
      [3.59, 0.07, 103e6],
      [4.0, 0.058, 103e6],
      [4.46, 0.051, 103e6],
      [4.74, 0.044, 103e6],
    ],
  },
];

/* NASA TN D-3182 (Yuska, 1966): one-fifth scale models of a sounding rocket's second stage in the Lewis
   8- by 6-foot and 10- by 10-foot tunnels, Mach 1.79 to 3.47. A 6 in body 65.9 in long (model A) with four fins of
   single-wedge section, 10° included angle, sharp at the leading edge and blunt at the trailing edge (1.6 in thick at
   the root): root 9.15 in, tip 6.54 in, span 4.95 in, leading edge swept 45°, trailing edge swept back 2.34 in at the
   tip. Model C is model A with the outer 0.57 in of each fin cut off. Fins canted 0.8°.
   The nose is called "approximately three-quarter power" but the table of figure 1 is fuller than that and comes in
   tangent to the cylinder. A parabolic series nose with shape parameter 0.8 is within 0.09 in of every tabulated
   radius and has the same volume to 0.5% (0.459 of the cylinder's against 0.461).
   Normal-force slope per radian on the body's cross-section and centre of pressure from the tip, both at zero
   normal force, read from figure 4 (least-squares slopes between −3° and 4°); the scatter between tunnels and roll
   angles is about 5% in the slope and 0.05 calibre in the centre of pressure. The app has no single-wedge section.
   Its lift uses the section only to tell a sharp leading edge from a square one (4/β against the cautious 2.5/β),
   so the fins are entered as sharp-edged, at the wedge's mean thickness; the drag (figure 5) is not scored. */
const D3182 = (span) =>
  partsOrk({
    name: "TN D-3182",
    finish: "smooth",
    nose: { len: 25.9, shape: "parabolic", param: 0.8 },
    parts: [
      {
        t: "tube",
        len: 40,
        d: 6,
        fins: {
          n: 4,
          cr: 9.15,
          ct: 9.15 + ((6.54 - 9.15) * span) / 4.95,
          s: span,
          sw: span,
          t: 0.69,
          edge: "doublewedge",
          aft: 0,
        },
      },
    ],
  });
const D3182_CP = (pts) => pts.map(([M, x]) => [M, +((x * 6) / 65.9).toFixed(4)]);
const D3182_CASES = [
  [
    "a",
    "model A",
    4.95,
    [12.9, 11.5, 10.5, 9.5, 8.9, 8.65],
    [8.83, 8.75, 8.53, 8.36, 8.2, 8.25],
    [1.79, 2.0, 2.37, 2.78, 3.16, 3.47],
  ],
  [
    "c",
    "model C (fins cut to 4.38 in span)",
    4.38,
    [10.33, 9.25, 9.0, 8.05, 8.2],
    [8.58, 8.36, 8.13, 8.0, 8.0],
    [2.0, 2.37, 2.78, 3.16, 3.47],
  ],
].flatMap(([id, name, span, cna, cp, mach]) => [
  {
    id: `d3182-${id}-cna`,
    grade: 2,
    title: `NASA TN D-3182 ${name}, body with four thick single-wedge fins, Mach ${mach[0]} to 3.47: normal-force slope`,
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: D3182(span),
    pts: mach.map((M, i) => [M, cna[i]]),
  },
  {
    id: `d3182-${id}-cp`,
    grade: 2,
    title: `NASA TN D-3182 ${name}, body with four thick single-wedge fins, Mach ${mach[0]} to 3.47: CP`,
    tier: "wind tunnel",
    role: "check",
    quantity: "cp",
    xml: D3182(span),
    pts: D3182_CP(mach.map((M, i) => [M, cp[i]])),
  },
]);

/* NASA TN D-4821 (Compton, 1968): a 15.24 cm cone-cylinder nacelle (14° half-angle cone, rounded shoulder) on a
   swept strut in the Langley 16-foot transonic tunnel, Mach 0.3 to 1.3, transition fixed 5 cm from the tip, Reynolds
   number 8e6 to 16e6 on the length; the boundary layer at the afterbody was 0.1 diameter thick. Conical boattails of
   3°, 5° and 10°, 1.0 and 1.5 diameters long, and a plain cylinder, each with a flat base (figure 5, configurations 4,
   7, 12, 15, 19, 22 and 27; the same boattails were also run with recessed and open bases, which raised the base
   pressure coefficient 0.01 to 0.03). Afterbody pressure drag, figure 17: the pressures on the boattail and the base
   from the top row of orifices, on the body's cross-section, no friction. Read at the flat-base symbols (about ±0.003;
   the 10° boattail 1.5 diameters long from a smaller plot, ±0.004). The report sets aside Mach 0.95 to 1.2 for shocks
   reflected from the strut, so nothing is read there.
   [boattail angle, its length in diameters, station B, station E, base radius (cm), [Mach, afterbody pressure drag]] */
const D4821 = [
  [
    3,
    1.0,
    104.14,
    119.38,
    6.82,
    [
      [0.4, 0.097],
      [0.6, 0.102],
      [0.8, 0.1],
      [0.9, 0.106],
      [1.25, 0.157],
      [1.3, 0.157],
    ],
  ],
  [
    5,
    1.0,
    104.14,
    119.3,
    6.29,
    [
      [0.4, 0.084],
      [0.6, 0.086],
      [0.8, 0.084],
      [0.9, 0.09],
      [1.25, 0.153],
      [1.3, 0.148],
    ],
  ],
  [
    10,
    1.0,
    104.14,
    119.15,
    4.97,
    [
      [0.4, 0.049],
      [0.6, 0.049],
      [0.8, 0.061],
      [0.9, 0.097],
      [1.25, 0.169],
      [1.3, 0.163],
    ],
  ],
  [
    3,
    1.5,
    96.52,
    119.35,
    6.38,
    [
      [0.4, 0.085],
      [0.6, 0.09],
      [0.8, 0.089],
      [0.9, 0.092],
      [1.25, 0.147],
      [1.3, 0.143],
    ],
  ],
  [
    5,
    1.5,
    96.52,
    119.29,
    5.63,
    [
      [0.4, 0.063],
      [0.6, 0.064],
      [0.8, 0.065],
      [0.9, 0.0695],
      [1.25, 0.129],
      [1.3, 0.125],
    ],
  ],
  [
    10,
    1.5,
    96.52,
    119.03,
    3.65,
    [
      [0.4, 0.03],
      [0.6, 0.035],
      [0.8, 0.045],
      [0.9, 0.092],
      [1.25, 0.15],
      [1.3, 0.144],
    ],
  ],
];
const d4821Ork = (B, E, Rb) => {
  const CM = 1 / 2.54,
    cone = 7.62 / Math.tan((14 * Math.PI) / 180),
    fins = { n: 4, cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, edge: "airfoil", aft: 0 };
  return partsOrk({
    name: "TN D-4821",
    finish: "smooth",
    nose: { len: cone * CM, shape: "conical", param: 0 },
    parts: Rb
      ? [
          { t: "tube", len: (B - cone) * CM, d: 15.24 * CM },
          { t: "tail", len: (E - B) * CM, d0: 15.24 * CM, d1: 2 * Rb * CM, fins },
        ]
      : [{ t: "tube", len: (E - cone) * CM, d: 15.24 * CM, fins }],
  });
};
const D4821_CASES = [
  {
    id: "d4821-cylinder-base",
    grade: 1,
    title: "NASA TN D-4821, cone-cylinder with a flat base, Mach 0.4 to 1.3: base drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdBase",
    xml: d4821Ork(0, 119.38, 0),
    pts: [
      [0.4, 0.141, 9e6],
      [0.6, 0.147, 12e6],
      [0.7, 0.144, 13e6],
      [0.8, 0.146, 14e6],
      [0.9, 0.157, 15e6],
      [1.25, 0.214, 16e6],
      [1.3, 0.203, 16e6],
    ],
  },
  ...D4821.map(([deg, ld, B, E, Rb, pts]) => ({
    id: `d4821-${deg}-${ld * 10}`,
    grade: deg === 10 && ld === 1.5 ? 2 : 1,
    title: `NASA TN D-4821, ${deg}° conical boattail ${ld.toFixed(1)} diameters long with a flat base, Mach 0.4 to 1.3: pressure and base drag`,
    tier: "wind tunnel",
    role: "check",
    quantity: "cdAft",
    xml: d4821Ork(B, E, Rb),
    xmlBody: d4821Ork(0, E, 0),
    pts,
  })),
];

/* NACA RM L51E18 (Welsh and deMoraes, 1951): four wooden bodies 7.5 in across, lacquered, flown from Wallops and
   tracked by Doppler radar while coasting, Mach 0.95 to 1.7, Reynolds number 40e6 to 155e6 on the length (figure 4).
   Two are cone-cylinders: an 8° cone 53.8 in long, a cylinder, and a conical afterbody 30.3 in long down to a
   3.28 in base (4° a side), 129.1 and 159.1 in over all. Two are parabolic arcs with the greatest diameter at 0.6 of
   the length, 133.2 and 183.8 in long, to the same base: d = D − (D/K²)(K − x/L)² ahead of it and
   d = D·[1 − 0.5627·(x/L − K)²/(1 − K)²] behind, which are a parabolic nose and a shrinking parabolic transition of
   shape parameter 1. Three fins on each, swept 45°, 9 in chord along the stream, 0.25 in thick with 3 in wedges at
   both edges, 1.69 sq ft exposed in all (9.01 in span each), trailing edge meeting the body at 90.53% of the length.
   Total drag from figure 8 (and figure 5 for the parabolic bodies; the cone-cylinders read again against the grid for
   build 355, 0.001 to 0.010 lower than before); the report gives ±0.01 at Mach 1 and ±0.005 at
   Mach 1.4. The base pressure of the parabolic bodies (figure 5) makes their base drag 0.007 and 0.018.
   At these Reynolds numbers the finish decides a tenth of the answer. First scored smooth (20 µm), the four read
   12–28% high at Mach 1.2 to 1.7; polished (2 µm) they read 3–9% high on average, and the report's own estimate
   fits its measurements with a friction coefficient of 0.0017 to 0.0020 on the wetted area, a hydraulically
   smooth skin's. So they are scored polished, as is RM L51L03's model (the same laboratory's lacquered wood,
   which moved the same way); grade 2 stays. RM L56C13's magnesium models are left smooth: polished, the wingless
   model improves (14.7% to 10.1% mean) but its two wing cases get worse at Mach 2.6 to 3.6 (by 0.04 to 0.08). */
const L51E18 = (L, cyl) => {
  const fins = (aft) => ({ n: 3, cr: 9, ct: 9, s: 9.01, sw: 9.01, t: 0.25, edge: "beveled", le: 3, te: 3, aft });
  return partsOrk({
    name: "RM L51E18",
    finish: "polished",
    nose: cyl ? { len: 53.8, shape: "conical", param: 0 } : { len: 0.6 * L, shape: "parabolic", param: 1 },
    parts: cyl
      ? [
          { t: "tube", len: L - 53.8 - 30.3, d: 7.5 },
          { t: "tail", len: 30.3, d0: 7.5, d1: 3.28, fins: fins(0.0947 * L) },
        ]
      : [
          { t: "tube", len: 0.01, d: 7.5 },
          { t: "tail", len: 0.4 * L - 0.01, d0: 7.5, d1: 3.28, shape: "parabolic", param: 1, fins: fins(0.0947 * L) },
        ],
  });
};
const L51E18_CASES = [
  [
    "cc172",
    "8° cone-cylinder of fineness 17.2 with a 4° afterbody",
    129.1,
    true,
    [
      [1.0, 0.244, 44e6],
      [1.1, 0.241, 51e6],
      [1.2, 0.233, 60e6],
      [1.3, 0.222, 70e6],
      [1.4, 0.209, 81e6],
      [1.5, 0.2, 92e6],
    ],
  ],
  [
    "cc212",
    "8° cone-cylinder of fineness 21.2 with a 4° afterbody",
    159.1,
    true,
    [
      [1.3, 0.256, 76e6],
      [1.4, 0.25, 87e6],
      [1.5, 0.239, 100e6],
      [1.6, 0.228, 118e6],
      [1.7, 0.221, 135e6],
    ],
  ],
  [
    "p178",
    "parabolic body of fineness 17.78",
    133.2,
    false,
    [
      [1.05, 0.203, 59e6],
      [1.2, 0.196, 76e6],
      [1.3, 0.192, 88e6],
      [1.4, 0.188, 100e6],
    ],
  ],
  [
    "p245",
    "parabolic body of fineness 24.5",
    183.8,
    false,
    [
      [1.1, 0.232, 87e6],
      [1.2, 0.222, 100e6],
      [1.3, 0.215, 117e6],
      [1.4, 0.208, 135e6],
      [1.5, 0.202, 152e6],
    ],
  ],
].map(([id, name, L, cyl, pts]) => ({
  id: `l51e18-${id}`,
  grade: 2,
  unknown: "the finish (clear lacquer on wood; scored polished)",
  title: `NACA RM L51E18, ${name} and three 45° fins, free flight, Mach ${pts[0][0]} to ${pts[pts.length - 1][0]}: total drag`,
  tier: "free flight",
  role: "check",
  quantity: "cd",
  xml: L51E18(L, cyl),
  pts,
}));

/* NACA RM L56C13 (Jackson, 1956): magnesium bodies 5.80 in across and 108.75 in long (parabolic nose 35 in long,
   r = 2.90 − 2.90·((35 − x)/35)², cylinder to 104.50 in, cone down to a 4.99 in base, 0.136 sq ft), flown from
   Wallops to Mach 4 and measured while coasting. Models 1a and 1b carry four swept fins and no wing: 5% hexagonal
   sections (wedges over the first and last quarter of the chord), leading edge swept 56.77°, root 11.40 in from
   station 96.25, tip 2.28 in, 26.30 in tip to tip. The other models carry two of those fins and a wing of 5.556 sq ft
   exposed. Model 2's wing is the fin scaled up 2.39 times (root 27.22 in from station 77.28, tip 5.44 in, 54.80 in
   tip to tip); model 5's is a 60° delta of NACA 65A003 section (root 37.23 in from station 67.28, 48.80 in tip to
   tip). The app takes one thickness for a fin: 5% and 3% of the mean aerodynamic chord here.
   Total and base drag of the body with four fins from figure 7(a); the wings' drag ("wing plus interference": the
   winged model less the body with two fins, base drag taken out of both) from figures 8 and 9(b). The report plots
   everything on the 5.556 sq ft; here it is on the body's 0.184 sq ft cross-section (30.2 times as much). It gives
   ±0.0007 on the wing area for the total drag, which is ±0.02 here, and says the wings' drag may be worse. The delta
   and diamond wings' curves in figure 9(b) lie within 0.001 of each other and are hard to tell apart, so the delta's
   is read to ±0.001 (±0.03 here). Reynolds number per foot from figure 6. The finish is not given. */
const L56C13 = (wing) => {
  const hex = (k, n, aft) => ({
    n,
    cr: 11.4 * k,
    ct: 2.28 * k,
    s: 10.25 * k,
    sw: 15.65 * k,
    t: 0.05 * 7.853 * k,
    edge: "beveled",
    le: 0.25 * 7.853 * k,
    te: 0.25 * 7.853 * k,
    aft,
  });
  return partsOrk({
    name: "RM L56C13",
    finish: "smooth",
    nose: { len: 35, shape: "parabolic", param: 1 },
    parts: [
      {
        t: "tube",
        len: 69.5,
        d: 5.8,
        fins:
          wing === "fins"
            ? hex(1, 4, -3.15)
            : wing === "hex"
              ? hex(27.22 / 11.4, 2, 0)
              : wing === "delta"
                ? { n: 2, cr: 37.23, ct: 0.01, s: 21.5, sw: 37.22, t: 0.03 * 24.82, edge: "airfoil", aft: 0 }
                : NO_FINS,
      },
      { t: "tail", len: 4.25, d0: 5.8, d1: 4.994 },
    ],
  });
};
const L56C13_K = 5.556 / 0.184,
  L56C13_FT = 1 / 0.3048;
const L56C13_CASES = [
  {
    id: "l56c13-body-cd",
    grade: 2,
    unknown: "the finish (magnesium; scored smooth)",
    title:
      "NACA RM L56C13 models 1a and 1b, fineness-18.75 body with four swept 5% fins, free flight, Mach 1.4 to 4: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: L56C13("fins"),
    pts: [
      [1.4, 0.01775, 1.3e6],
      [2.0, 0.015, 3.8e6],
      [2.5, 0.013, 7e6],
      [3.0, 0.01125, 11.2e6],
      [3.5, 0.0099, 16e6],
      [4.0, 0.009, 13.5e6],
    ].map(([M, v, re]) => [M, +(v * L56C13_K).toFixed(3), (re * 108.75) / 12]),
  },
  {
    id: "l56c13-body-base",
    grade: 2,
    title: "NACA RM L56C13 models 1a and 1b, the same body coasting, Mach 1.4 to 4: base drag",
    tier: "free flight",
    role: "check",
    quantity: "cdBase",
    xml: L56C13("fins"),
    pts: [
      [1.4, 0.0049, 1.3e6],
      [2.0, 0.0034, 3.8e6],
      [2.5, 0.00275, 7e6],
      [3.0, 0.0024, 11.2e6],
      [3.5, 0.00225, 16e6],
      [4.0, 0.0021, 13.5e6],
    ].map(([M, v, re]) => [M, +(v * L56C13_K).toFixed(3), (re * 108.75) / 12]),
  },
  {
    id: "l56c13-wing2",
    grade: 2,
    title:
      "NACA RM L56C13 model 2, swept tapered wing of 5% hexagonal section, free flight, Mach 1.4 to 3.4: the drag the wing adds",
    tier: "free flight",
    role: "check",
    quantity: "cdFins",
    xml: L56C13("hex"),
    xmlBody: L56C13(null),
    pts: [
      [1.4, 0.0188, 2.4e6],
      [2.0, 0.0187, 5.2e6],
      [2.6, 0.0164, 9.5e6],
      [3.0, 0.0142, 13e6],
      [3.4, 0.0118, 16.5e6],
    ].map(([M, v, re]) => [M, +(v * L56C13_K).toFixed(3), re * L56C13_FT]),
  },
  {
    id: "l56c13-wing5",
    grade: 2,
    title:
      "NACA RM L56C13 model 5, 60° delta wing of NACA 65A003 section, free flight, Mach 2.4 to 3.6: the drag the wing adds",
    tier: "free flight",
    role: "check",
    quantity: "cdFins",
    xml: L56C13("delta"),
    xmlBody: L56C13(null),
    pts: [
      [2.4, 0.0078, 3e6],
      [3.0, 0.0075, 7.5e6],
      [3.6, 0.0073, 13e6],
    ].map(([M, v, re]) => [M, +(v * L56C13_K).toFixed(3), re * L56C13_FT]),
  },
];

/* Arcas short model: slope of the normal force with angle of attack near zero, per degree, on the body's
   cross-section. Read off the plotted points of NASA TN D-4013 figure 7(b) (Mach 0.6 to 1.2: the normal force at 2°,
   halved) and TN D-4014 figure 5 (Mach 1.5 to 4.63: the points from about −4° to +4°), fins on at zero deflection and
   fins off. The reports give no table. Re-read in the build 351 audit at 600 dpi by the centroid of the plotted
   markers: Mach 0.6, 0.8 and 0.9 were 0.22, 0.207 and 0.202 (12–14% above these readings, more than the ±0.015 the
   first reading claimed); 0.95 and 1.2 stand (0.2325 and 0.285 now). The report's own accuracy is ±0.03 in the normal
   force, ±0.015 per degree here. Below Mach 0.95 the short model's normal force and pitching moment bend at small
   angles (figure 7(b), (c): the fins add little within ±2°, and the pitching moment is nearly flat there at Mach 0.8
   and 0.9), so the slope depends on the span read: −2° to +2° gives 0.159, 0.147, 0.141, and 0° to 4° gives 0.22,
   0.20, 0.21 per degree at Mach 0.6, 0.8, 0.9. */
const ARCAS_CNA_DEG = [
  [0.6, 0.195],
  [0.8, 0.178],
  [0.9, 0.177],
  [0.95, 0.232],
  [1.0, 0.285],
  [1.2, 0.283],
  [1.5, 0.228],
  [1.8, 0.2],
  [2.3, 0.172],
  [2.96, 0.15],
  [3.96, 0.134],
  [4.63, 0.13],
];
/* The short model without fins: TN D-4014 only. In TN D-4013 (Mach 0.6–1.2) its fin slots were plugged with the fin
   anchors, which stood proud of the skin (the report blames them for its fins-off drag), so it is not a plain body;
   and its normal force at 2° (0.06–0.10) is within two or three times the balance's ±0.03. Those points (0.0365,
   0.03, 0.05, 0.054, 0.051 per degree at Mach 0.6–1.2) were dropped in build 351. */
const ARCAS_BODY_CNA_DEG = [
  [1.5, 0.036],
  [2.3, 0.045],
  [2.96, 0.052],
  [4.63, 0.065],
];

/* Arcas: measured CP, % of body length from the nose tip, from NASA TN D-4013 (1967), figures 11 and 12 (Mach 0.6–1.2,
   short and long models, "−2° ≤ α ≤ 2°") and TN D-4014 (1967), figure 7 (both models, Mach 1.5–4.63). Re-read in the
   build 351 audit at 300–600 dpi, at the Mach numbers actually tested (the figures' curves are faired between them):
   D-4013 tested 0.60, 0.80, 0.90, 0.95 (short only), 1.00 and 1.20; D-4014 1.50 (short only), 1.80, 2.30, 2.96, 3.96
   and 4.63. Until build 351 the case also had points at 0.7 and 0.85 (and 2, 2.5, 3.5, 4.6) read off the faired curves.
   Below Mach 0.95 the short model's figure-11 CP (Mach 0.8, 0.9: about 71%) is the slope within ±2°, where its fins
   add little lift and the pitching moment is almost flat (figure 7(c); the report: "almost neutral in the
   angle-of-attack range from −2° to 2° at Mach numbers of 0.60, 0.80, and 0.90"); taken from 0° to 4° the same data
   give 77, 75 and 76% (Mach 0.6, 0.8, 0.9), from −2° to 4° 78, 74 and 75.5%. The long model was tested at −4°, 0 and 4°
   only, so its figure-12 curve spans ±4°. Left out: Mach 1.0 and 1.2, where the two models move opposite ways (short
   82–87%, aft; long 72% at Mach 1.0, forward) although they differ only in the cylinder's length, which points to the
   tunnel (wall-reflected shocks in the 8-foot slotted tunnel) rather than the rocket. */
const ARCAS = {
  short: {
    xml: arcasOrk(30.115, 27.925),
    cp: {
      0.6: 74.6,
      0.8: 70.9,
      0.9: 71.3,
      0.95: 75.5,
      1.5: 78.2,
      1.8: 76.2,
      2.3: 72.4,
      2.96: 67.0,
      3.96: 60.5,
      4.63: 56.6,
    },
  },
  long: {
    xml: arcasOrk(42.665, 40.475),
    cp: { 0.6: 76.9, 0.8: 75.6, 0.9: 76.0, 1.8: 77.4, 2.3: 72.5, 2.96: 66.3, 3.96: 59.5, 4.63: 55.7 },
  },
};

/* Arcas short model: axial force at zero angle of attack, fins undeflected, NASA TN D-4013 figure 11 (Mach 0.6–1.2,
   3 million per foot, the model 40.95 in long). The report gives the force with the base at free-stream pressure
   (C_A,corr) and the base's own share (C_A,b) separately; a boattail ends the body at 0.65 of its diameter. The base
   reads above free-stream pressure below Mach 0.95 (a negative base drag, with a sting in the wake). The model's
   fin anchors, small lugs at the fin roots, are not in the design. The figure's curves are faired through the six
   Mach numbers tested (0.60, 0.80, 0.90, 0.95, 1.00, 1.20) and are read there; until build 351 the case also had
   points at Mach 0.7, 0.85, 1.05 and 1.1, read off the fairing between them.
   [Mach, C_A,corr, C_A,b] */
const ARCAS_CA = [
  [0.6, 0.299, -0.039],
  [0.8, 0.329, -0.045],
  [0.9, 0.415, -0.019],
  [0.95, 0.593, -0.011],
  [1.0, 0.686, 0.014],
  [1.2, 0.593, 0.041],
];
const ARCAS_RE = (3e6 * 40.95) / 12;
/* The same model from Mach 1.5 to 4.63: NASA TN D-4014 figure 5, the axial force at zero angle of attack with the fins
   off (a) and on, undeflected (b), read off the plots (about ±0.005). The report did not correct these to free-stream
   pressure at the base, so they are the whole drag; 3 million per foot, with grit strips behind the nose tip and the
   fins' leading edges to make the boundary layer turbulent. The fins (figure 1(b): double wedges of 2.72° half-angle,
   0.150 in thick at the root and 0.096 at the tip) sit on the 15° boattail, and each carries a strip of No. 60 grit
   (about 0.01 in high) on both faces, so what they add includes the grit's own drag, perhaps 0.03 at Mach 1.5, and
   their effect on the boattail. The app's fin drag is low by 0.065 at Mach 1.5 and 0.03 at Mach 1.8 here and
   was left alone: the two fin sets it was built on (TR R-100 figure 5, the RM-10) have no grit and no boattail.
   [Mach, C_A fins on, C_A fins off] */
const ARCAS_CA_SUP = [
  [1.5, 0.535, 0.349],
  [1.8, 0.47, 0.337],
  [2.3, 0.382, 0.293],
  [2.96, 0.305, 0.241],
  [3.96, 0.234, 0.186],
  [4.63, 0.202, 0.157],
];

/* Aerobee 150A sounding rocket, sustainer (the vehicle without its booster), Aerojet-General / Space-General.
   Sources: Pressly et al., "Sounding Rockets", NASA TM X-55123 (1965), appendix A (figure 1A dimensions, figure 12
   fin, text p. 23–24; part II figures 1–3 the aerodynamic curves), and Vought Astronautics AST/E1R-13319 (Baber,
   1961), figures 1 and 22. Audited against both in build 351. Geometry (in), as the curves assume ("a total rocket
   length of 288.9 inches, a diameter of 15 inches, an ogival nose cone", i.e. with the 9.41 in payload extension):
   nose 87.81 long, "a 31 caliber ogive, cylinder profile" (a tangent ogive of radius 465 in is 83.18 long, then 4.63
   of cylinder); body to 288.97. Fins (Pressly figure 12 and p. 24): four, root chord 38.96, span 16.13, leading
   edge swept 45°, 1.10 thick, "a modified single wedge": a slab with the leading edge tapered at 4° a side (7.87 in
   chordwise) and a square trailing edge; total area 14.88 sq ft (3.72 a fin, so a tip chord of 27.46). They are
   bolted to the 31 in aft skirt, the root's trailing edge at the base and the swept tip's 4.6 in past it (Vought figure
   1: station 258.4 is the skirt's joint, where the fin's bevel line meets the body, not its leading edge; builds 351 to
   354 took it for that and had the fins 8.39 in too far back). Until build 351 the case had a 28 in tip chord, a 87.8 in
   tangent ogive and beveled (sharp) trailing edges (the open-aerospace project's reconstruction,
   github.com/open-aerospace/aerobee-150). Not entered: the four shrouds along the tank (lines and cabling) and the
   two sets of riding lugs, which neither source sizes. The sustainer's nozzle exit area is 0.297 ft² (Pressly,
   trajectory inputs). */
const AEROBEE_XML = partsOrk({
  name: "Aerobee 150A sustainer",
  finish: "smooth",
  nose: { len: 83.18, shape: "ogive", param: 1 },
  parts: [
    { t: "tube", len: 87.81 - 83.18, d: 15 },
    {
      t: "tube",
      len: 288.97 - 87.81,
      d: 15,
      fins: {
        n: 4,
        cr: 38.96,
        ct: 27.46,
        s: 16.13,
        sw: 16.13,
        t: 1.1,
        edge: "beveled",
        le: 7.87,
        te: 0,
        teEdge: "square",
        aft: 0,
      },
    },
  ],
});
// with the four shrouds (Barrowman figure 5-8)
const AEROBEE_TUNNEL_XML = partsOrk({
  name: "Aerobee 150A sustainer",
  finish: "smooth",
  nose: { len: 83.18, shape: "ogive", param: 1 },
  parts: [
    { t: "tube", len: 87.81 - 83.18, d: 15 },
    {
      t: "tube",
      len: 288.97 - 87.81,
      d: 15,
      fins: {
        n: 4,
        cr: 38.96,
        ct: 27.46,
        s: 16.13,
        sw: 16.13,
        t: 1.1,
        edge: "beveled",
        le: 7.87,
        te: 0,
        teEdge: "square",
        aft: 0,
      },
      bumps: [{ shape: "faired", w: 1.9, h: 1.27, len: 154.04, end: 3, at: 9.4, n: 4 }],
    },
  ],
});
/* The aerodynamic curves are Pressly's part II figures 1–3, "the aerodynamic parameters ... generated from data
   gathered in wind tunnel tests ... in the Jet Propulsion Laboratory supersonic and hypersonic wind tunnels using a
   1/10 scale rocket model" (where the subsonic parts come from isn't said). Figures 1 and 2 put the drag and the
   normal-force slope on d², 225 sq in ("Cd Based On d² (d = 15. in.)"), not on the cross-section: the app's
   coefficients are on π·d²/4, so they are 4/π times the figures' numbers. Until build 351 the drag was compared as
   read, 21% too low. Vought figure 22 agrees: its normal-force slope on 1.228 ft² is Pressly's times 1.27–1.30 to
   Mach 2 (4/π = 1.273; 1.19–1.24 beyond, off its hand-drawn curve), and its drag area (C_D·S, ft²) is 0.96–1.06 times
   Pressly's coefficient on 1.5625 ft² from Mach 0.5 to 2 and 1.11–1.19 at Mach 4 (1.22–1.52 if Pressly's were on the
   cross-section). Drag and CP points are the
   open-aerospace digitization of Pressly's figures 1 and 3 (checked at 300 dpi: CP within 0.6 in); the CP is in
   inches from the nose tip on the 288.97 in vehicle. The normal-force slope was read from Vought's hand-drawn figure
   until build 351 (3–7% low above Mach 2 against Pressly); it is Pressly's figure 2, read at 300 dpi. Vought's CP
   curve is not used: it is in body stations and, below Mach 1, 35–50 in forward of Pressly's, drawn dashed. */
/* The same sustainer with a 30 in payload extension, "configuration B-2" of the U.S. Naval Ordnance Laboratory's
   wind-tunnel tests (Lawrence, Goddard X-671-64-47, 1964, not seen), as reproduced in appendix B of NASA CR-76800
   (Alpha Research report 65-9566-7, "Aerobee 150A Roll Lock-In Study", 1965). Its figure 2: 309.60 in long, 15.00 in
   diameter, nose 87.80, extension 30.00, fins as above with a 28.00 in tip chord (drawn past the base, as on the
   flight vehicle). Tested at Mach 2.53, 3.50, 4.85 and 6.80. Figure 35: normal-force centre of pressure in inches
   from the base at 4° angle of attack, fins in line with the wind (the 45° roll curve is 4 in further forward):
   72.4, 86.0, 97.0, 104.1. Figure 38: normal-force slope per radian below 4° (its level matches Pressly's on the
   cross-section, π·d²/4; the curve is drawn from Mach 1.6 to 6.1, read at the three tested Mach numbers inside it):
   15.2, 13.2, 11.8. Read from the 170 dpi scan against the gridlines, about ±0.5 in and ±0.15. Figures 25–32 (normal
   force and pitching moment against angle, moments about 125 in from the base) give the CP below 4° only roughly
   (±1.5% of length; the forces are small on the charts): about 3% of length further aft at 1–2° than at 4° at
   Mach 2.53 and about 1% at Mach 3.5, so the app's zero-angle CP is nearer the measurement than these points show. */
const AEROBEE_B2_LEN = 309.6;
const AEROBEE_B2_XML = partsOrk({
  name: "Aerobee 150A sustainer, configuration B-2",
  finish: "smooth",
  nose: { len: 83.18, shape: "ogive", param: 1 },
  parts: [
    { t: "tube", len: 87.8 - 83.18, d: 15 },
    {
      t: "tube",
      len: AEROBEE_B2_LEN - 87.8,
      d: 15,
      fins: {
        n: 4,
        cr: 38.96,
        ct: 28.0,
        s: 16.13,
        sw: 16.13,
        t: 1.1,
        edge: "beveled",
        le: 7.87,
        te: 0,
        teEdge: "square",
        aft: 0,
      },
    },
  ],
});
// [Mach, CP in inches from the base] and [Mach, normal-force slope per radian]
const AEROBEE_B2_CP_BASE = [
  [2.53, 72.4],
  [3.5, 86.0],
  [4.85, 97.0],
  [6.8, 104.1],
];
const AEROBEE_B2_CNA = [
  [2.53, 15.2],
  [3.5, 13.2],
  [4.85, 11.8],
];
const AEROBEE_D2 = 4 / Math.PI;
const AEROBEE_LEN = 288.97;
const AEROBEE_NOZZLE_DIA = Math.sqrt((4 * 0.297) / Math.PI) * 0.3048; // m, from the exit area
/* Drag in a wind tunnel at stated Reynolds numbers: Barrowman, "The Practical Calculation of the Aerodynamic
   Characteristics of Slender Finned Vehicles" (Catholic University thesis, 1967; NTRS 20010047838), figure 5-9 (the
   five wind-tunnel points of Thomas, "Windtunnel tests of the Aerobee 150A", Aerojet-General, 1960, on d², read at
   300 dpi by the markers' centres; the Mach 4 marker sits on the theory curve, about ±0.005) and figure 5-10 (the
   Reynolds number on the length used at each test point: 7.3 million at Mach 2.2 falling to 0.45 million at Mach 7,
   the flight's own, high in thin air). Barrowman's figure 5-8 dimensions the four shrouds along the tank the cases
   had left out: half-round covers 1.9 in wide and about 1.27 in tall (a 0.875 in radius 0.39 in off the body), 154.04 in
   long from 9.4 in behind the nose's base, with short pointed ends, here taken as 3 in.
   [Mach, Cd on the cross-section, Reynolds number on the length] */
const AEROBEE_TUNNEL = [
  [2.15, 0.507, 7.0e6],
  [2.98, 0.397, 4.07e6],
  [4.0, 0.356, 2.1e6],
  [4.98, 0.341, 1.35e6],
  [7.19, 0.331, 0.43e6],
];
/* Pressly's drag curves (below) are no longer scored as drag: neither says what Reynolds number it is for, and on
   this rocket the friction is a third to two thirds of the drag. Scored at sea level (as until build 354) the app had
   7–21% too little drag from Mach 2 to 5 coasting; at Barrowman's flight Reynolds numbers 4–25% too much. Only
   their difference, what the exhaust removes, is kept: it hardly depends on the Reynolds number. */
// Cd on d², thrusting (from Mach 0.1; the curve below Mach 2 is the sustainer flying on its own motor)
const AEROBEE_CD_ON = [
  [0.1, 0.3374],
  [0.3, 0.337],
  [0.5, 0.3401],
  [0.7, 0.3474],
  [0.8, 0.3553],
  [0.9, 0.3722],
  [1.0, 0.4763],
  [1.1, 0.5385],
  [1.2, 0.5375],
  [1.3, 0.527],
  [1.5, 0.4894],
  [1.7, 0.4507],
  [2.0, 0.3987],
  [2.5, 0.3334],
  [3.0, 0.2911],
  [3.5, 0.2599],
  [4.0, 0.2367],
  [4.5, 0.2177],
  [5.0, 0.2025],
];
// Cd on d², coasting (drawn from Mach 2)
const AEROBEE_CD_OFF = [
  [2.0, 0.4324],
  [2.5, 0.3652],
  [3.0, 0.3172],
  [3.5, 0.2829],
  [4.0, 0.2554],
  [4.5, 0.2332],
  [5.0, 0.214],
];
// CP, inches from the nose tip
const AEROBEE_CP_IN = [
  [0.1, 233.88],
  [0.3, 232.71],
  [0.5, 231.66],
  [0.7, 231.47],
  [0.8, 229.9],
  [0.9, 229.79],
  [1.0, 232.63],
  [1.1, 236.83],
  [1.2, 240.5],
  [1.4, 244.06],
  [1.6, 243.52],
  [2.0, 239.82],
  [2.5, 233.57],
  [3.0, 227.2],
  [3.5, 221.49],
  [4.0, 217.06],
  [4.5, 213.16],
  [5.0, 209.87],
];
// normal-force slope, per degree on d² (Pressly part II figure 2, "Vehicle")
const AEROBEE_CNA_D2 = [
  [0.1, 0.2314],
  [0.5, 0.2315],
  [0.9, 0.2267],
  [1.2, 0.2737],
  [1.45, 0.3138],
  [1.6, 0.3098],
  [1.8, 0.2813],
  [2.0, 0.2599],
  [2.5, 0.2205],
  [3.0, 0.1955],
  [4.0, 0.1712],
  [5.0, 0.1489],
];

/* NACA RM L55G28a (Rumsey, 1955): free-flight drag of a fin-stabilized cone-cylinder, two rocket-propelled models
   flown by NACA Langley. Figure 1(a): a 10° (total angle) cone 40 in long on a 7.0 in body, 150 in overall
   (fineness 21.4); four fins at the base, 25 in tip to tip (9 in of span each), root chord 18 in, tip chord 10 in
   with its trailing edge 1 in ahead of the base, so the leading edge sweeps back 7 in (the tip's thickness ratio,
   0.01 for 0.1 in, confirms the 10 in; until build 351 the case had a 9 in tip and 8 in of sweep). Steel fins with
   square trailing edges, 0.1 in thick at the tip and at the root 0.2 in (model 1) or 0.3 in (model 2). Leading
   edges: model 1 a wedge of 5° included angle rounded to 0.032 in radius (1.72 in long at the mean thickness);
   model 2 a blunt 45° wedge to 0.06 in thick, then an 8° slope (1.0 in at the mean thickness); the app has no
   two-stage wedge, so the 45° tip is entered as a rounded edge of 0.011 in radius, which has the same pressure drag
   (a 22.5° wedge at the edge's normal Mach number, about 2.9, carries a pressure coefficient near 0.42, a round
   edge about 1.2 on its frontal area). Until build 351 the case flew one design for both, the mean thickness
   with the app's default bevel. The report's own estimate of the parts (table I, Mach 2.75 and 3.75): fins'
   friction 0.047 and 0.042, fins' base 0.020 and 0.015, leading edges 0.042 and 0.036, body friction 0.105 and
   0.092, body base 0.108 and 0.073, cone 0.029 and 0.026.
   The finish: the report gives it only for the nose ("highly polished", about 5 microinches RMS); the body was
   rolled sheet steel and the fins steel, with nothing said of paint. At these Reynolds numbers (85 to 208 million)
   it decides the friction: entered as polished from build 351 (the report's own friction estimate takes a smooth
   wall), where the app reads about 6% low; with the app's smooth-paint finish, as before, it reads about 9% high.
   Hence grade 2.
   Drag coefficients from figure 5 (coasting, radar and telemeter data), on the body's cross-section: Mach 2.5–2.9
   is model 1, Mach 3.55–3.9 model 2 (its Mach 6–6.9 points are beyond the app's range). Reynolds numbers on the body
   length from figure 2 (model-alone coasting lines). The figure was read off the scan to about ±0.003 in Cd. Model
   1 also carried a total-pressure tube on a small pylon at the front of the cylinder (a 3/16 in tube 4 in long on
   a 1.5 in double-wedge strut), not entered; the report puts the two models' drag within 2% of each other. */
const l55Ork = (model) =>
  partsOrk({
    name: `RM L55G28a model ${model}`,
    finish: "polished",
    nose: { len: 40, shape: "conical", param: 0 },
    parts: [
      {
        t: "tube",
        len: 110,
        d: 7,
        fins: {
          n: 4,
          cr: 18,
          ct: 10,
          sw: 7,
          s: 9,
          edge: "beveled",
          teEdge: "square",
          aft: 0,
          ...(model === 1 ? { t: 0.15, le: 0.075 / Math.tan((2.5 * Math.PI) / 180), ler: 0.032 } : {}),
          ...(model === 2 ? { t: 0.2, le: 0.07 / Math.tan((4 * Math.PI) / 180), ler: 0.011 } : {}),
        },
      },
    ],
  });
// [Mach, Cd, Reynolds number on the body length]
const L55_PTS = [
  [2.48, 0.389, 121e6],
  [2.54, 0.384, 130e6],
  [2.63, 0.378, 149e6],
  [2.73, 0.372, 169e6],
  [2.82, 0.368, 188e6],
  [2.92, 0.362, 208e6],
  [3.55, 0.275, 85e6],
  [3.67, 0.273, 110e6],
  [3.76, 0.273, 141e6],
  [3.86, 0.276, 176e6],
];

/* NASA TR R-100 (Stoney, 1961), appendix: total drag of rocket-boosted free-flight models with conical boattails ending
   at the base, the only measured cases here that have one. Geometry from each data sheet's sketch and table
   (inches); the drag and Reynolds number curves read off its plot (about ±0.006 in Cd). Both models' fins have a
   flat-sided section with wedge edges and straddle the start of the boattail. The build 351 audit went back to
   the two reports the data sheets were drawn from, which dimension the models fully:
   Configuration 11 is model 1 of NACA RM L54I21 (Hopko, 1954; its table I and figure 1): 5 in diameter, 56 in long.
     The 17.5 in nose is called ogival, but its ordinates are slimmer than a tangent ogive's (by 0.08 in RMS, 0.12
     at most, on a 2.5 in radius) and fit a parabolic nose of shape parameter 0.91 within 0.02 (0.04); the case had
     a tangent ogive until build 351. The 8° boattail starts at 50.22 in and runs 5.78 in to 3.376 in (base area
     0.456 of the maximum). Four 60° delta fins: tip 8.0 in from the axis, tip chord 1 in (the data sheet's 0.375
     is the width of the leading edge's bevel measured square to the edge, 0.750 along the chord; the case had it
     as the tip chord until build 351), trailing edge square to the body at 52.97 in, so the root is 10.53 in at
     the body (the data sheet's 10.5) with its last 2.75 in on the boattail; 0.128 in thick, trailing bevel 0.375.
     Mach 1.1 to 2.07.
   Configuration 36 is the basic body of NACA RM L52F23 (Piland, 1952; figure 2(a)'s table): 5 in diameter, 75 in
     long. The nose is a parabolic curve 12.344 in long to 3.906 in (the table's seven ordinates fit shape
     parameter 0.775 within 0.002 in), then a cone to 4.936 in at 20.783 in and on to the full 5 in at 22.5 in;
     until build 351 the case had a power-series nose of exponent 0.45, off by up to 0.15 in. A 4.0° boattail from
     65 in to 3.6 in at the base (base area 0.52), three untapered 45°-swept fins of 9 in chord and 9 in span
     (tips 11.5 in from the axis), leading edge at 61 in, 0.25 in thick with 3 in wedges; mahogany body with a
     smooth plastic coat, polished duralumin fins. Mach 0.88 to 1.7. */
const R100_11 = {
  title: "TR R-100 configuration 11",
  finish: "polished",
  nose: { shape: "parabolic", len: 17.5, param: 0.91 },
  parts: [
    {
      t: "tube",
      len: 32.72,
      d: 5,
      fins: {
        n: 4,
        cr: 10.53,
        ct: 1,
        s: 5.5,
        sw: 9.53,
        t: 0.128,
        loc: 7.78,
        edge: "beveled",
        le: 0.75,
        te: 0.375,
      },
    },
    { t: "tail", len: 5.78, d0: 5, d1: 3.376 },
  ],
  rail: null,
  w: 50,
  cg: 28,
};
const R100_36 = {
  title: "TR R-100 configuration 36",
  finish: "polished",
  nose: { shape: "parabolic", len: 12.344, param: 0.775, d: 3.906 },
  parts: [
    { t: "tail", len: 8.439, d0: 3.906, d1: 4.936 },
    { t: "tail", len: 1.717, d0: 4.936, d1: 5 },
    {
      t: "tube",
      len: 42.5,
      d: 5,
      fins: { n: 3, cr: 9, ct: 9, s: 9, sw: 9, t: 0.25, loc: 4, edge: "beveled", le: 3, te: 3 },
    },
    { t: "tail", len: 10, d0: 5, d1: 3.6 },
  ],
  rail: null,
  w: 50,
  cg: 37,
};
// [Mach, Cd on the maximum cross-section, Reynolds number on the body length]
const R100_11_PTS = [
  [1.1, 0.4],
  [1.2, 0.386],
  [1.3, 0.36],
  [1.4, 0.332],
  [1.5, 0.315],
  [1.6, 0.3],
  [1.7, 0.288],
  [1.8, 0.28],
  [1.9, 0.272],
  [2.0, 0.265],
].map(([M, cd]) => [M, cd, 17e6 + (M - 0.95) * 37.4e6]);
const R100_36_PTS = [
  [0.9, 0.241],
  [0.95, 0.243],
  [1.05, 0.35],
  [1.1, 0.363],
  [1.2, 0.367],
  [1.3, 0.358],
  [1.4, 0.344],
  [1.5, 0.33],
  [1.6, 0.316],
  [1.7, 0.303],
].map(([M, cd]) => [M, cd, 17.7e6 + (M - 0.8) * 50.6e6]);
const NO_MOTOR = { totalMass: 0, len: 0 };
/* TR R-100 figure 5: the pressure (wave) drag of the report's fin types A and B, the 45°-swept untapered fins of
   configuration 36 (2.8% thick, flat-sided with wedge edges), measured on special gun-launched and rocket models with
   cylindrical bodies: nothing below Mach 0.97, a brief peak at Mach 1, then a level 0.0037 on the fins' exposed planform
   area from Mach 1.05 to 3. Here on configuration 36's three fins (12.4 times the body's cross-section), as the
   difference in pressure drag between that body with its fins and with token ones. */
const R100_36_BARE = {
  ...R100_36,
  parts: R100_36.parts.map((p) =>
    p.fins ? { ...p, fins: { n: 3, cr: 0.3, ct: 0.3, s: 0.2, sw: 0, t: 0.02, loc: 1, edge: "square" } } : p,
  ),
};
/* Conical boattails behind a cylinder: the pressure (wave) drag on the boattail's own surface, on the body's
   cross-section, from wind-tunnel pressure measurements at Mach 2.5 and 3.5 (Rubin, Brazzel and Henderson, The Effects
   of Jet Plume and Boattail Geometry on Base and Afterbody Pressures of a Body of Revolution at Mach Numbers of 2.0 to
   3.5, US Army Missile Command RD-TR-70-5, 1970, read off MIL-HDBK-762 figure 5-144, about ±0.004). Four boattails,
   named by length and base diameter over the body's diameter; the forebody (not given in the handbook) is taken as
   a fineness-3 ogive and six diameters of cylinder, and the same body without the boattail is taken off.
   [length/d, base d/d, [Mach, drag]...] */
const BT144 = [
  [0.818, 0.818, [2.5, 0.027], [3.5, 0.016]],
  [0.818, 0.727, [2.5, 0.045], [3.5, 0.029]],
  [1.2, 0.818, [2.5, 0.02], [3.5, 0.014]],
  [1.2, 0.727, [2.5, 0.038], [3.5, 0.026]],
];
const bt144 = (len, ratio) => ({
  title: "boattail",
  finish: "polished",
  nose: { shape: "ogive", len: 15 },
  parts: [
    {
      t: "tube",
      len: 30,
      d: 5,
      fins: { n: 3, cr: 0.3, ct: 0.3, s: 0.2, sw: 0, t: 0.02, loc: 1, edge: "square" },
    },
    ratio < 1 ? { t: "tail", len: 5 * len, d0: 5, d1: 5 * ratio } : { t: "tube", len: 5 * len, d: 5 },
  ],
  rail: null,
  w: 50,
  cg: 28,
});
const R100_FIN_A_PTS = [0.9, 1.1, 1.2, 1.3, 1.5, 1.7, 2.0, 2.5, 3.0].map((M) => [
  M,
  M < 1 ? 0 : (0.0037 * 3 * 9 * 9) / (Math.PI * 2.5 * 2.5),
]);

/* NACA RM L56G24 (Gillespie, 1956): a rocket-powered free-flight model of a ballistic missile flown from Wallops
   Island, Mach 1.6 to 2.8. Figure 2 and table I: a 7.00 in body 118.25 in long, the aft end a 2° (half-angle) boattail
   to 5.00 in at the base, so 28.64 in long. The nose (table I) reaches full radius at 24.50 in and is a von Kármán
   (Haack) shape: the table's ordinates fit Haack's within 0.03 in RMS (0.07 at most), a tangent ogive 25 in long only
   within 0.10 (0.15); its tip is blunted to 0.17 in radius; 0.50 in of cylinder follows. Until build 351 the case
   had it as a 25 in tangent ogive (0.014 more drag). Four 60° delta fins on the boattail, the horizontal pair's root
   chord 9.02 in with its trailing edge 9.05 in ahead of the base, tip chord 0.392 in, 16.15 in tip to tip, trailing
   edge square to the body (the leading edge runs 8.63 in back to the tip; the case had 8.83 until build 351); the
   exposed span here is taken from the body's radius at the fin's mid-root, 2.97 in, giving 5.1 in: 24.0 in² a fin
   against the report's 0.18 ft² (25.9 in²; the hinge lines at 11.29 and 11.93 in from the base are within 0.2 in of 0.65 and 0.55 of
   this planform's mean chord). Sections: flat plates 4% thick (here 0.24 in, 4% of the mean chord) with a 5°51'
   leading-edge bevel and an 8° trailing-edge bevel (bevel lengths 1.17 and 0.85 in). The two accelerometer
   fairings near the CG are dimensioned (figure 2, section BB: 2.875 in wide with 0.625 in corner radii, their top
   4.375 in from the axis, 0.875 in above the body, 14.50 in long from station 47.25 with pointed ends about 4.3 in
   long), top and bottom, and are entered as streamlined protuberances from build 351 (0.009 of drag). Not modeled:
   the nose's α–β vane boom (7.80 in ahead of the tip) and the vertical fins' trailing-edge extension (0.47 in).
   Drag (figure 8, on the 7 in body's area), coasting: Mach 1.7–2.08, the line the report extrapolated to zero lift
   from its drag polars; Mach 2.6–2.8, the second coast's measured points (at α ≈ 0 with sideslip up to about 7°, which
   in the first coast added about 0.007). Reynolds numbers from figure 6(a), on the body length (9.85 ft). Read to about
   ±0.004; the report gives ±0.015 for its axial force.
   CP from figure 15 (dCm/dCN at zero angle of attack, in body diameters, about a CG at 54.4 in), first coast; re-read
   in build 351 (within 0.03 diameter and 0.01 of Mach). The report notes static stability grew with angle of attack:
   the zero-angle value is the one to compare. Figure 12's normal-force slope is not used: its units aren't legible in
   the scan (its values don't match figure 10's slope, about 0.14 a degree, on either a degree or a radian). */
const L56 = {
  name: "RM L56G24",
  finish: "smooth",
  nose: { len: 24.5, shape: "haack", param: 0 },
  parts: [
    { t: "tube", len: 0.5, d: 7 },
    {
      t: "tube",
      len: 64.61,
      d: 7,
      bumps: [{ shape: "faired", w: 2.875, h: 0.875, len: 14.5, end: 4.3, at: 47.25 - 25, n: 2 }],
    },
    {
      t: "tail",
      len: 28.64,
      d0: 7,
      d1: 5,
      fins: { n: 4, cr: 9.02, ct: 0.392, s: 5.1, sw: 8.628, t: 0.24, edge: "beveled", le: 1.17, te: 0.85, aft: 9.05 },
    },
  ],
};
const L56_LEN = 9.854; // ft
// [Mach, Cd, Reynolds number on the body length]
const L56_CD = [
  [1.7, 0.358, 9.5e6 * L56_LEN],
  [1.8, 0.351, 11.0e6 * L56_LEN],
  [1.9, 0.343, 12.2e6 * L56_LEN],
  [2.0, 0.335, 13.2e6 * L56_LEN],
  [2.08, 0.329, 14.0e6 * L56_LEN],
  [2.6, 0.302, 8.2e6 * L56_LEN],
  [2.7, 0.293, 9.2e6 * L56_LEN],
  [2.8, 0.284, 10.2e6 * L56_LEN],
];
// [Mach, dCm/dCN in diameters about the CG at 54.4 in] → CP as a share of the 118.25 in length
const L56_CP = [
  [1.71, -3.0],
  [1.75, -2.9],
  [1.9, -2.75],
  [2.01, -2.42],
  [2.08, -2.14],
].map(([M, s]) => [M, (54.4 - 7 * s) / 118.25]);

/* NASA TM-2005-213541 (Allen, 2005): a slender missile in the Langley 8-Foot Transonic Pressure Tunnel and Unitary
   Plan Wind Tunnel, Mach 0.6 to 3.95, 1.5 million per foot, boundary layer tripped near the nose and the fins'
   leading edges. Configuration 3 (small nose, no strakes, four tail fins), from figures 6 and 9: a 6.293 in nose
   (taken as a tangent ogive) on a 2.694 in body 7.41 in long, a 3.875 in cone out to 3.150 in, 23.579 in at 3.150 in,
   then a 1.371 in boattail to 3.040 in at the base (42.528 in overall). Fins: root chord 1.992 in from 39.165 in, tip
   chord 1.213 in, span 1.953 in, trailing edge unswept and ending where the boattail starts. Figure 9's rear and side
   views show each fin 0.110 in thick at the root and tapering to a point at the tip, its ridges at about 4° to the
   faces (root bevels 0.778 and 0.576 in, both running out at the tip); the app takes one thickness, so it is entered
   at the mean aerodynamic chord's span station (0.897 in out): 0.06 in, with that station's bevels, 0.42 and 0.39
   in. Until build 351 the case had 0.110 in all the way out (bevels 0.63 and 0.47), twice the thickness on average:
   its drag less base was 15.0% high, now 8.8%; CP and normal force hardly change. The fins stood off the body by a
   gap of about 0.020 in at the root, for their balances (not modelled).
   The numbers are from the report's digital data (NTRS 20050165156, the CD-ROM's ASCII tables): roll angle 0, fins
   undeflected, runs 1412, 1392, 1372, 655, 666, 677 and 251, the points within ±2.1° of zero (as the app's ±2°
   balance; wider spans pick up the body's nonlinear lift). CNα is the slope of the
   normal force over those points (per radian, on the 3.15 in body's area), the CP is the moment reference (23.387 in)
   less dCm/dCN in diameters, and the axial force is at zero angle of attack. The axial force has the base pressure
   taken out (the report corrects it to free-stream pressure in the base), so it is compared with the app's drag
   without its base drag. */
const ALLEN = {
  name: "TM-2005-213541 configuration 3",
  finish: "polished",
  nose: { len: 6.293, shape: "ogive" },
  parts: [
    { t: "tube", len: 7.41, d: 2.694 },
    { t: "tail", len: 3.875, d0: 2.694, d1: 3.15 },
    {
      t: "tube",
      len: 23.579,
      d: 3.15,
      fins: { n: 4, cr: 1.992, ct: 1.213, s: 1.953, sw: 0.779, t: 0.06, edge: "beveled", le: 0.42, te: 0.39, aft: 0 },
    },
    { t: "tail", len: 1.371, d0: 3.15, d1: 3.04 },
  ],
};
const ALLEN_RE = 1.5e6 * (42.528 / 12); // on the body length
// [Mach, CA at zero angle of attack without base, CP in inches from the nose tip, CNα per radian] (re-derived from the
// ASCII tables in build 351: the same to the last figure)
const ALLEN_PTS = [
  [0.6, 0.1687, 30.63, 6.25],
  [0.9, 0.1747, 31.04, 6.57],
  [1.19, 0.2967, 33.21, 8.43],
  [1.7, 0.3009, 28.52, 6.13],
  [2.36, 0.2621, 24.17, 5.16],
  [2.86, 0.2293, 22.41, 4.83],
  [3.95, 0.1854, 20.09, 4.66],
];

/* TM-2005-213541 at angles of attack (build 355): the same runs as ALLEN_PTS and configuration 6 (the body alone, small
   nose, no strakes, no fins: runs 1451, 1442, 1433, 683, 685, 688, 262), every point from 3.5° to 22° in the report's
   ASCII tables, the normal force and pitching moment at zero angle taken off (interpolated). [Mach, CN on the 3.15 in
   body's area, angle of attack in degrees, CP as a share of the 42.528 in length]. They check the body's lift across the
   flow (crossK, NASA TR R-474) and the fins' stall model at angle; none of these numbers was used to set either. */
const ALLEN_BODY = {
  ...ALLEN,
  name: "TM-2005-213541 configuration 6",
  parts: ALLEN.parts.map((q) =>
    q.fins ? { ...q, fins: { n: 4, cr: 0.01, ct: 0.01, s: 0.001, sw: 0, t: 0.0001, edge: "airfoil" } } : q,
  ),
};
const ALLEN_BODY_AOA = [
  [0.6, 0.158, 4.0, 0.2608],
  [0.6, 0.266, 5.99, 0.313],
  [0.6, 0.397, 7.99, 0.3523],
  [0.6, 0.715, 11.98, 0.3969],
  [0.6, 1.126, 15.97, 0.4268],
  [0.6, 1.63, 19.95, 0.4553],
  [0.9, 0.164, 3.98, 0.2689],
  [0.9, 0.276, 5.99, 0.3185],
  [0.9, 0.416, 7.98, 0.3624],
  [0.9, 0.763, 11.97, 0.4064],
  [0.9, 1.225, 15.94, 0.4352],
  [0.9, 1.791, 19.92, 0.4582],
  [1.19, 0.179, 3.99, 0.2724],
  [1.19, 0.297, 5.97, 0.3163],
  [1.19, 0.465, 7.99, 0.3787],
  [1.19, 0.879, 11.95, 0.429],
  [1.19, 1.372, 15.95, 0.4267],
  [1.19, 2.172, 19.89, 0.4501],
  [1.19, 2.593, 21.9, 0.4634],
  [1.7, 0.189, 3.62, 0.3034],
  [1.7, 0.321, 5.57, 0.3365],
  [1.7, 0.509, 7.62, 0.3797],
  [1.7, 0.719, 9.61, 0.4003],
  [1.7, 1.332, 13.63, 0.4265],
  [2.36, 0.217, 3.74, 0.2979],
  [2.36, 0.367, 5.74, 0.3364],
  [2.36, 0.599, 7.76, 0.3838],
  [2.36, 0.929, 9.76, 0.4077],
  [2.36, 1.757, 13.71, 0.4572],
  [2.36, 2.623, 16.69, 0.49],
  [2.86, 0.218, 3.88, 0.2828],
  [2.86, 0.403, 5.97, 0.3426],
  [2.86, 0.642, 7.95, 0.3959],
  [2.86, 0.965, 9.93, 0.4282],
  [2.86, 1.91, 13.94, 0.4933],
  [2.86, 2.706, 16.95, 0.5148],
  [3.95, 0.403, 5.29, 0.403],
  [3.95, 0.725, 7.34, 0.465],
  [3.95, 1.062, 9.29, 0.4888],
  [3.95, 1.777, 13.3, 0.5126],
  [3.95, 2.454, 16.29, 0.5262],
  [3.95, 3.145, 19.36, 0.5325],
  [3.95, 3.653, 21.34, 0.5367],
];
const ALLEN_AOA = [
  [0.6, 0.482, 4.02, 0.7419],
  [0.6, 0.773, 6.05, 0.7495],
  [0.6, 1.065, 8.0, 0.7498],
  [0.6, 1.582, 12.06, 0.7191],
  [0.6, 1.945, 15.98, 0.6661],
  [0.6, 2.586, 19.99, 0.6554],
  [0.6, 2.935, 21.98, 0.6637],
  [0.9, 0.53, 4.01, 0.7621],
  [0.9, 0.855, 6.0, 0.7713],
  [0.9, 1.197, 8.08, 0.7694],
  [0.9, 1.78, 11.98, 0.7433],
  [0.9, 2.393, 16.02, 0.7113],
  [0.9, 3.06, 19.95, 0.685],
  [0.9, 3.509, 21.94, 0.6837],
  [1.19, 0.609, 3.98, 0.7855],
  [1.19, 0.909, 5.99, 0.7771],
  [1.19, 1.263, 8.02, 0.7728],
  [1.19, 1.973, 11.97, 0.751],
  [1.19, 2.666, 15.95, 0.7119],
  [1.19, 3.65, 19.92, 0.6766],
  [1.19, 4.118, 21.91, 0.6666],
  [1.7, 0.418, 3.86, 0.6772],
  [1.7, 0.683, 5.86, 0.6785],
  [1.7, 0.974, 7.79, 0.6717],
  [1.7, 1.271, 9.78, 0.6608],
  [1.7, 2.072, 13.84, 0.6268],
  [2.36, 0.342, 3.66, 0.5715],
  [2.36, 0.604, 5.71, 0.5796],
  [2.36, 0.886, 7.78, 0.5769],
  [2.36, 1.23, 9.72, 0.5715],
  [2.36, 2.299, 13.79, 0.5666],
  [2.36, 3.108, 16.68, 0.5681],
  [2.86, 0.338, 3.94, 0.5395],
  [2.86, 0.586, 6.04, 0.5526],
  [2.86, 0.834, 7.96, 0.5582],
  [2.86, 1.266, 9.97, 0.5613],
  [2.86, 2.24, 13.96, 0.5722],
  [2.86, 3.074, 17.02, 0.5788],
  [3.95, 0.262, 3.52, 0.4773],
  [3.95, 0.508, 5.5, 0.5176],
  [3.95, 0.864, 7.47, 0.5478],
  [3.95, 1.238, 9.6, 0.5525],
  [3.95, 2.045, 13.5, 0.5664],
  [3.95, 2.747, 16.54, 0.574],
  [3.95, 3.544, 19.57, 0.5783],
  [3.95, 4.091, 21.56, 0.5806],
];
/* NASA TR R-474 (Jorgensen, 1977) figure 19: body N2C1 of its reference 16 (a tangent-ogive nose 3.5 diameters long on a
   cylinder 7 diameters long), normal force against angle of attack at Mach 0.6 (Reynolds number 6.5e5) and 2.0 (3.8e5),
   read off the figure at 250 dpi (about ±0.15 in CN). These data are among those R-474 drew its crossflow curves from
   (figures 5 and 6), so the case is not independent. [Mach, CN on the body's area, angle in degrees]. */
const N2C1 = {
  name: "TR R-474 body N2C1",
  finish: "polished",
  nose: { len: 7, shape: "ogive" },
  parts: [
    { t: "tube", len: 14, d: 2, fins: { n: 4, cr: 0.01, ct: 0.01, s: 0.001, sw: 0, t: 0.0001, edge: "airfoil" } },
  ],
};
const N2C1_AOA = [
  [0.6, 0.61, 14.4],
  [0.6, 1.09, 19.9],
  [0.6, 1.98, 26.3],
  [0.6, 2.47, 30.2],
  [0.6, 3.32, 34.0],
  [0.6, 7.5, 46.5],
  [0.6, 8.6, 50.5],
  [0.6, 10.0, 57.3],
  [2.0, 1.1, 13.3],
  [2.0, 1.46, 15.2],
  [2.0, 2.47, 19.4],
  [2.0, 3.56, 23.4],
  [2.0, 4.5, 26.3],
  [2.0, 5.5, 30.0],
];

/** Every case, for validation/accuracy.js. */
/* Noses 3 diameters long, alone, in a wind tunnel at Mach 1.24 to 3.67 (Perkins, Jorgensen and Sommer, Investigation
   of the Drag of Various Axially Symmetric Nose Shapes of Fineness Ratio 3 for Mach Numbers from 1.24 to 7.4, NACA
   Report 1386, 1958): the foredrag (total less base) on the base area, read off figures 11, 12, 15 and 16, about
   ±0.003. The models were 1.75 in across and polished, and the schlieren pictures showed laminar flow, so the
   report takes the friction as Blasius' flat-plate value on the wetted area at the tunnel's Reynolds number on the
   model's length (its table: 2.42, 3.14, 4.14, 4.00 and 3.45 million at the five Mach numbers); that friction, 0.004
   to 0.008, is taken off here to leave the nose's pressure (wave) drag, which is what the app is compared with.
   The report found the flow partly turbulent at Mach 3 and above on the ogive and the ¾ power nose, where the laminar
   friction is then too small a correction, so those two stop at Mach 1.96. The report's footnote 6 says its ogive
   came out about 10% below the ogive of its reference 7 (NACA Report 1306) with no explanation found, so the ogive
   is grade 2. Rows are [shape, shape parameter,
   length/diameter, title, [[Mach, foredrag], ...]]. */
const R1386_RE = { 1.24: 2.42e6, 1.44: 3.14e6, 1.96: 4.14e6, 3.06: 4.0e6, 3.67: 3.45e6 };
const R1386 = [
  [
    "conical",
    0,
    3,
    "cone",
    [
      [1.24, 0.134],
      [1.44, 0.124],
      [1.96, 0.099],
      [3.06, 0.085],
    ],
  ],
  [
    "ogive",
    1,
    2.93,
    "tangent ogive",
    [
      [1.24, 0.111],
      [1.44, 0.116],
      [1.96, 0.11],
    ],
  ],
  [
    "haack",
    0,
    3,
    "Von Kármán (L-D Haack)",
    [
      [1.24, 0.083],
      [1.44, 0.095],
      [1.96, 0.085],
      [3.06, 0.076],
      [3.67, 0.076],
    ],
  ],
  [
    "power",
    0.75,
    3,
    "¾ power",
    [
      [1.24, 0.1],
      [1.44, 0.096],
      [1.96, 0.082],
    ],
  ],
  [
    "power",
    0.5,
    3,
    "½ power (paraboloid)",
    [
      [1.24, 0.0745],
      [1.44, 0.093],
      [1.96, 0.093],
      [3.06, 0.09],
      [3.67, 0.086],
    ],
  ],
  [
    "power",
    0.25,
    3,
    "¼ power",
    [
      [1.24, 0.144],
      [1.44, 0.173],
      [1.96, 0.213],
      [3.06, 0.246],
      [3.67, 0.251],
    ],
  ],
  [
    "ellipsoid",
    0,
    3,
    "ellipsoid",
    [
      [1.24, 0.118],
      [1.44, 0.145],
      [1.96, 0.155],
      [3.06, 0.155],
      [3.67, 0.155],
    ],
  ],
];
/** A nose's wetted area over its base area (radius 1, length 2·f), by summing its profile. */
const r1386Wet = (shape, param, f) => {
  const L = 2 * f,
    rho = (L * L + 1) / 2, // tangent ogive's arc radius
    r = (x) => {
      const t = x / L;
      if (shape === "conical") return t;
      if (shape === "power") return Math.pow(t, param);
      if (shape === "ellipsoid") return Math.sqrt(1 - (1 - t) * (1 - t));
      if (shape === "ogive") return Math.sqrt(rho * rho - (L - x) * (L - x)) - (rho - 1);
      const th = Math.acos(1 - 2 * t); // Haack with C = 0
      return Math.sqrt((th - Math.sin(2 * th) / 2) / Math.PI);
    };
  let s = 0;
  const n = 4000;
  for (let i = 0; i < n; i++) {
    const a = r((i * L) / n),
      b = r(((i + 1) * L) / n);
    s += (a + b) * Math.hypot(L / n, b - a);
  }
  return s;
};
const R1386_CASES = R1386.map(([shape, param, f, name, pts]) => ({
  id: `r1386-${shape}-${param * 100}`,
  grade: shape === "ogive" ? 2 : 1,
  ...(shape === "ogive" ? { unknown: "the report's ogive is 10% below another report's, unexplained" } : {}),
  title: `NACA Report 1386, ${name} nose ${f} diameters long, Mach 1.24–${pts[pts.length - 1][0]}: its pressure drag`,
  tier: "wind tunnel",
  role: "check",
  quantity: "cdNose",
  xml: partsOrk({
    name: `Report 1386 ${name}`,
    finish: "polished",
    nose: { len: f * 1.75, shape, param },
    // the file reader wants a fin set; the nose's pressure drag is taken with the fins and the base left out
    parts: [{ t: "tube", len: 10.5, d: 1.75, fins: { n: 3, cr: 1, ct: 1, s: 1, sw: 0, t: 0.03 } }],
  }),
  pts: pts.map(([M, v]) => [M, v - (1.328 / Math.sqrt(R1386_RE[M])) * r1386Wet(shape, param, f)]),
}));
/* Six small flight models, three 45° fins on a parabolic nose and a short afterbody, Mach 0.9 to 1.25 (Stoney,
   Some Experimental Effects of Afterbody Shape on the Zero-Lift Drag of Bodies for Mach Numbers Between 0.8 and 1.3,
   NACA RM L53I01, 1953; the same family as TR R-100's figure 13): total drag, the square-ended bodies off figure 3
   and the conical afterbodies off figure 4, read to about ±0.002; the report puts the drag within ±0.008, plus up
   to ±0.005 from the day's air temperature, and ±0.015 above Mach 1.05 for the short body tapered to 0.7.
   Body 1.5 in across, nose 10.695 in, afterbody 1.78 or 5 diameters long, square-ended or tapered to 0.7 or 0.438 of
   the diameter; fins 1.8 in chord, 0.05 in thick with 0.6 in wedges, exposed span 1.80 in (three fins of 5.505 times
   the body's cross-section; the drawing's "about 2.5 in" tip radius gave 1.75 until build 351), the trailing edge's
   line reaching the body's axis at 87% of the length, so the root's trailing edge is 0.75 in behind that (the case
   had the root's trailing edge itself at 87% until build 351). Reynolds number on the length 6 to 8.5 million
   (short bodies) and 8.2 to 11.6 million (long) from Mach 0.8 to 1.3, so about 1 million on the fins' chord.
   Build 351 re-read figure 4 with figure 3 beside it to tell its four line styles apart below Mach 1: the short
   body tapered to 0.7 reads 0.168 at Mach 0.9 (the case had 0.153, which is near the parabolic afterbody's 0.149),
   and the other conical points moved by 0.005 or less.
   Scored with the app's natural-transition setting, not its default (turbulent from every leading edge): these were
   polished models, and TR R-100 (its friction section and data sheets) shows the measured drag of its small-finned
   models on its "turbulent body, laminar fins" line. Eight of its bodies with no base, where the drag below Mach 1 is
   nearly all friction, have 3% to 42% too much drag with turbulent fins and 14% too little to 21% too much with
   natural transition. With the default these six cases have 8% too much drag (mean); the setting is the one
   assumption, hence grade 2. Keys are "afterbody length in diameters, base radius over body radius". */
const L53I01 = {
  "1.78,1": [
    [0.9, 0.25],
    [1.05, 0.36],
    [1.15, 0.345],
    [1.25, 0.335],
  ],
  "1.78,0.7": [
    [0.9, 0.168],
    [1.05, 0.259],
    [1.15, 0.255],
    [1.25, 0.255],
  ],
  "1.78,0.438": [
    [0.9, 0.136],
    [1.05, 0.28],
    [1.15, 0.279],
    [1.25, 0.275],
  ],
  "5,1": [
    [0.9, 0.278],
    [1.05, 0.378],
    [1.15, 0.37],
    [1.25, 0.35],
  ],
  "5,0.7": [
    [0.9, 0.207],
    [1.05, 0.271],
    [1.15, 0.269],
    [1.25, 0.266],
  ],
  "5,0.438": [
    [0.9, 0.153],
    [1.05, 0.227],
    [1.15, 0.224],
    [1.25, 0.223],
  ],
};
const l53i01Ork = (ld, h) => {
  const D = 1.5,
    NOSE = 10.695,
    la = ld * D,
    L = NOSE + la,
    te = 0.87 * L + D / 2,
    T = 0.02; // a sliver of tube ahead of a tail cone, to carry the fins
  const fins = { n: 3, cr: 1.8, ct: 1.8, s: 1.8, sw: 1.8, t: 0.05, edge: "beveled", le: 0.6, te: 0.6 };
  return partsOrk({
    name: `RM L53I01 afterbody ${ld} to ${h}`,
    finish: "polished",
    nose: { len: NOSE, shape: "parabolic", param: 1 },
    parts:
      h >= 1
        ? [{ t: "tube", len: la, d: D, fins: { ...fins, aft: L - te } }]
        : [
            { t: "tube", len: T, d: D, fins: { ...fins, aft: NOSE + T - te } },
            { t: "tail", len: la - T, d0: D, d1: D * h },
          ],
  });
};
const L53I01_CASES = Object.keys(L53I01).map((k) => {
  const [ld, h] = k.split(",").map(Number);
  return {
    id: `l53i01-${ld}-${h * 1000}`,
    grade: 2,
    unknown: "where the boundary layer turned turbulent (scored with natural transition)",
    title: `NACA RM L53I01, afterbody ${ld} diameters long ${h >= 1 ? "with a square end" : `tapered to ${h} of the diameter`}, Mach 0.9–1.25: total drag`,
    tier: "free flight",
    role: "check",
    quantity: "cd",
    design: { blMode: "natural" },
    xml: l53i01Ork(ld, h),
    pts: L53I01[k].map(([M, v]) => [M, v, ld < 3 ? 6e6 + (M - 0.8) * 5e6 : 8.2e6 + (M - 0.8) * 6.8e6]),
  };
});
/* The nose of the Langley "standard test body" (TN 3697, RM L52E06, RM L50E19a, RM L50I08a, RM L51A15 and TR R-100's
   configuration 11): 17.5 in long on the 5 in body, "of nearly circular arc profile". TN 3697's figure 1 tabulates
   it (radius 1.15 in at 5.0 in, 2.25 at 12.5) and RM L54I21's table I gives ten ordinates of the same shape (1.130
   and 2.252 there): slimmer than a tangent ogive (1.237 and 2.300), and a parabolic nose of shape parameter 0.91
   within 0.02 in RMS. The cases had a tangent ogive until build 351. */
const STD_NOSE = { len: 17.5, shape: "parabolic", param: 0.91 };
/* Six swept wings on a body, measured in flight, Mach 1.1 to 1.7 (Pittel, Flight Tests at Supersonic Speeds to
   Determine the Effect of Taper on the Zero-Lift Drag of Sweptback Low-Aspect-Ratio Wings, NACA TN 3697, 1956): the
   drag the two wing panels add (winged model less the wingless body, six of which were flown), friction and
   interference included, read off figure 8's experimental curves, about ±0.001 on the wing area; the report puts its
   own accuracy at ±0.002. Sections 6% thick double wedges in the flight direction, the mid-chord line swept 50°,
   200 in² of exposed wing; aspect ratio (of the two exposed panels) 2 and 4, taper ratio 0, 1/3 and 2/3. The body: 5 in
   across, 55.06 in long, a nose 17.5 in long of nearly circular-arc profile, four tail fins (figure 1: flat plates
   0.091 in thick with rounded leading edges swept 45° and square trailing edges, root chord 8.38 in from station
   46.44, tip chord 1.38 in, the trailing edge unswept; 136.5 in² exposed for the four gives 6.99 in of span). Reynolds number
   5 to 13 million on the wing's mean chord (figure 3), here 28 million a metre throughout.
   The report compares these with linear theory (NACA TN 1448 and TN 1672) and finds it good above Mach 1.2 except on
   the two tapered wings of aspect ratio 4. They are what the app's fin wave drag (the area rule, drag-model.js) was
   checked against when it was written, not fitted to: it has no constant to fit.
   Rows: [name, root chord, tip chord, panel span, leading-edge sweep length, root leading edge's station,
   [wing drag on 200 in² at Mach 1.1, 1.2 ... 1.7]]. */
const TN3697_M = [1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7];
const TN3697 = [
  ["aspect ratio 2, pointed tip", 20, 0, 10, 21.92, 23.85, [0.015, 0.0163, 0.0158, 0.016, 0.0162, 0.0168, 0.0173]],
  ["aspect ratio 2, taper 1/3", 15, 5, 10, 16.92, 24.7, [0.0133, 0.0133, 0.0155, 0.0175, 0.0192, 0.0195, 0.0187]],
  ["aspect ratio 2, taper 2/3", 12, 8, 10, 13.92, 25.45, [0.0078, 0.0103, 0.0139, 0.0158, 0.0173, 0.0192, 0.02]],
  [
    "aspect ratio 4, pointed tip",
    14.142,
    0,
    14.142,
    23.925,
    24.18,
    [0.0133, 0.0167, 0.0175, 0.0182, 0.0203, 0.0225, 0.0233],
  ],
  [
    "aspect ratio 4, taper 1/3",
    10.607,
    3.536,
    14.142,
    20.39,
    24.0,
    [0.0083, 0.0133, 0.0175, 0.0213, 0.0238, 0.0255, 0.0247],
  ],
  [
    "aspect ratio 4, taper 2/3",
    8.485,
    5.657,
    14.142,
    18.27,
    24.15,
    [0.0069, 0.012, 0.0163, 0.0217, 0.0256, 0.0259, 0.0247],
  ],
];
const tn3697Ork = (w) => {
  const wing = w && {
    n: 2,
    cr: w[1],
    ct: Math.max(w[2], 0.01),
    s: w[3],
    sw: w[4],
    // 6% of the mean aerodynamic chord: the app keeps a double wedge's thickness ratio along the span
    t: (0.06 * (2 / 3) * (w[1] * w[1] + w[1] * w[2] + w[2] * w[2])) / (w[1] + w[2]),
    edge: "doublewedge",
    aft: 46.44 - (w[5] + w[1]),
  };
  return partsOrk({
    name: `TN 3697 ${w ? w[0] : "body"}`,
    finish: "polished",
    nose: STD_NOSE,
    parts: [
      { t: "tube", len: 46.44 - 17.5, d: 5, ...(wing ? { fins: wing } : {}) },
      {
        t: "tube",
        len: 55.06 - 46.44,
        d: 5,
        fins: { n: 4, cr: 8.38, ct: 1.38, s: 6.99, sw: 6.99, t: 0.091, edge: "rounded", teEdge: "square", aft: 0.24 },
      },
    ],
  });
};
const TN3697_CASES = TN3697.map((w, i) => ({
  id: `tn3697-${i + 1}`,
  grade: 1,
  title: `NACA TN 3697, 6% double-wedge wing swept 50°, ${w[0]}, Mach 1.1–1.7: drag the wing adds`,
  tier: "free flight",
  role: "check",
  quantity: "cdFins",
  xml: tn3697Ork(w),
  xmlBody: tn3697Ork(null),
  rePerM: 28e6,
  // on the body's cross-section, as the app's coefficients are
  pts: TN3697_M.map((M, j) => [M, +((w[6][j] * 200) / (Math.PI * 2.5 * 2.5)).toFixed(4)]),
}));
/* The full-scale RM-10 in flight, Mach 1.2 to 3, Reynolds number 60 to 220 million on its length (Hoffman,
   Free-Flight Tests To Determine the Power-On and Power-Off Pressure Distribution and Drag of the NACA RM-10
   Research Vehicle at Large Reynolds Numbers Between Mach Numbers 0.8 and 3.0, NACA RM L55H02, 1955). Two
   rocket-propelled models carrying pressure orifices along the body, on a fin and in the base. Read off the report's
   figures, about ±0.003: the total drag coasting (figure 15: the two models agree; the report's accuracy ±0.005), the
   base drag coasting (figure 15) and thrusting (figure 17(a); with the jet on only the ring around the nozzle counts)
   and the body's pressure drag from the measured pressures (figure 16, jet off; the report notes it is about 10%
   above four wind tunnels' and theory's, perhaps from the nose's static-pressure tube).
   The body (figure 1): 12 in across and 146.5 in long, a parabolic arc with its greatest diameter 90 in back,
   r = (x/7.5)·(1 − 0.8133·x/L), cut off at a base 7.272 in across. Its last 56.45 in (leaving the greatest
   diameter with no slope and steepening to 4.8° at the base) is exactly a shrinking parabolic transition with
   shape parameter 1 and is entered as one from build 354, so these cases moved from grade 2 to grade 1 (until then
   it was entered as one cone to the same base, 2.4° a side, the one assumption). The app flew it
   as a cone until build 355 (AERODYNAMICS.md, gap 16e). Four 60° fins of constant chord, 18.14 in along the
   flow, circular-arc sections 5% thick along the flow, tips 17.94 in from the axis, the root's leading edge 129 in
   back: about 13.6 in of exposed span. The motor's nozzle exit was 6.25 in across.
   Figure 15's total drag also runs down through Mach 1 (0.167 at Mach 0.92, 0.270 at Mach 1.05), added to the
   total-drag case in build 351.
   Rows: [Mach, total, base coasting, base thrusting, body pressure]. */
const L55H02 = [
  [1.2, 0.268, 0.0275, -0.024, 0.059],
  [1.4, 0.261, 0.033, -0.02, 0.0575],
  [1.6, 0.254, 0.034, -0.014, 0.055], // base: the two models read 0.032 and 0.0345 (0.039 until build 355)
  [1.8, 0.237, 0.036, -0.008, 0.053],
  [2.0, 0.225, 0.036, -0.004, 0.051],
  [2.2, 0.214, 0.036, -0.002, 0.049],
  [2.4, 0.211, 0.034, 0, 0.047],
  [2.6, 0.199, 0.033, 0.002, 0.0455],
  [2.8, 0.193, 0.03, 0.002, 0.044],
];
const L55H02_XML = RM10(true, 1, "polished");
const l55h02Case = (id, quantity, title, col, extra) => ({
  id: `l55h02-${id}`,
  grade: 1,
  title: `NACA RM L55H02, full-scale RM-10 in flight, Mach 1.2–2.8: ${title}`,
  tier: "free flight",
  role: "check",
  quantity,
  xml: L55H02_XML,
  // Reynolds number on the length, from figure 4: about 73 million times the Mach number
  pts: L55H02.map((r) => [r[0], col(r), 73e6 * r[0]]),
  ...extra,
});
const L55H02_CASES = [
  {
    // Below Mach 2 the points are not this report's: it left its own out ("questionable accelerometer measurements")
    // and drew the curve of earlier full-scale models. And NACA TN 2944 finds half-scale RM-10s in flight with 4 to 11%
    // less drag than the full-scale ones, about half the base drag, "not readily explainable".
    ...l55h02Case("cd", "cd", "total drag coasting", (r) => r[1]),
    grade: 2,
    unknown: "why half-scale models of the same shape have 4 to 11% less drag (NACA TN 2944)",
    title: "NACA RM L55H02, full-scale RM-10 in flight, Mach 0.92–2.8: total drag coasting",
    pts: [[0.92, 0.167], [1.05, 0.27], ...L55H02.map((r) => [r[0], r[1]])].map(([M, v]) => [M, v, 73e6 * M]),
  },
  l55h02Case("base", "cdBase", "base drag coasting", (r) => r[2]),
  l55h02Case("body-pressure", "cdBodyPressure", "the body's pressure drag", (r) => r[4]),
  l55h02Case("jet", "cdJet", "base drag the exhaust removes", (r) => +(r[2] - r[3]).toFixed(4), {
    nozzleDia: 6.25 * IN,
  }),
];
/* The RM-10 at Mach 6.9, and its lift and center of pressure from Mach 1.49 up (McCauley and Feller, An
   Investigation of the Characteristics of the NACA RM-10 (With and Without Fins) in the Langley 11-Inch Hypersonic
   Tunnel at a Mach Number of 6.9, NACA RM L54I03, 1954). A 1/12-scale polished model at a Reynolds number of 2 to
   4.5 million, the boundary layer laminar; the report gathers the lower Mach numbers from the Lewis 8- by 6-foot
   tunnel (RM E50D28) on its figures 10 and 11. Used here: the body's pressure drag from the measured pressures
   (the report's table: 0.02179 at Mach 6.9; and the Langley 9-inch tunnel's point at Mach 2.41 on figure 9), and,
   with the fins on, the lift-curve slope near zero angle (figure 10, per degree on the body's cross-section) and
   the center of pressure (figure 11, body lengths from the nose, angles up to 6°), each read to about ±0.005.
   These are the only measurements here above Mach 5. Not used: the total drag and the base drag at Mach 6.9, which
   are a laminar boundary layer's (friction a third of a turbulent one's, and a base at nearly free-stream pressure). */
const L54I03 = {
  bodyPressure: [
    [2.41, 0.041, 3.1e6],
    [6.9, 0.0218, 4e6],
  ],
  /* Figure 10 is the lift-curve slope. The normal-force slope is that plus the drag at zero lift (per radian), added here
     from build 355: RM E50D28's 0.255 with fins and 0.157 to 0.149 without, and at Mach 6.9 this report's own 0.054 without. */
  cnaDeg: [
    [1.49, 0.188 + 0.255 / 57.3],
    [1.59, 0.172 + 0.255 / 57.3],
    [1.78, 0.165 + 0.255 / 57.3],
    [1.98, 0.158 + 0.255 / 57.3],
    [6.9, 0.078],
  ],
  // the body alone, figure 10's lower line (added in build 351)
  bodyCnaDeg: [
    [1.49, 0.021 + 0.157 / 57.3],
    [1.59, 0.0255 + 0.155 / 57.3],
    [1.78, 0.0265 + 0.151 / 57.3],
    [1.98, 0.028 + 0.149 / 57.3],
    [6.9, 0.038 + 0.054 / 57.3],
  ],
  cp: [
    [1.49, 0.855],
    [1.59, 0.85],
    [1.78, 0.85],
    [1.98, 0.84],
    [6.9, 0.68],
  ],
};
const l54i03Case = (id, quantity, title, pts) => ({
  id: `l54i03-${id}`,
  grade: 1,
  title: `NACA RM L54I03, RM-10 in wind tunnels, Mach 1.49–6.9: ${title}`,
  tier: "wind tunnel",
  role: "check",
  quantity,
  xml: L55H02_XML,
  pts,
});
const L54I03_CASES = [
  l54i03Case("body-pressure", "cdBodyPressure", "the body's pressure drag (Mach 2.41 and 6.9)", L54I03.bodyPressure),
  l54i03Case(
    "cna",
    "cna",
    "normal-force slope with fins",
    L54I03.cnaDeg.map(([M, v]) => [M, (v * 180) / Math.PI]),
  ),
  l54i03Case("cp", "cp", "CP with fins", L54I03.cp),
  {
    ...l54i03Case(
      "body-cna",
      "cna",
      "normal-force slope without fins",
      L54I03.bodyCnaDeg.map(([M, v]) => [M, (v * 180) / Math.PI]),
    ),
    xml: RM10(false, 1, "polished"),
  },
];
/* The same report's standard body alone: the one flight measurement here of a whole rocket whose fins are flat plates
   with rounded leading edges and square trailing edges, through Mach 1, the kind of fin most hobby rockets carry.
   Its four fins are 0.091 in thick (1.9% of the mean chord) and carry 7 times the body's cross-section in exposed
   area. Mach 1.0 to 2.0: NACA TN 3697 figure 5 (six models without wings, on 200 in²), its faired curve, measured on
   the chart's own grid on Dec 25, 2026 (the page is tilted: until then the case read 3 to 6% high from Mach 1.2), about
   ±0.0003 there (±0.003 here, on the body's cross-section; the six models scatter by about ±0.01 above Mach 1.12). Mach 0.75 to 0.98: Hart, Flight Investigation at Mach Numbers From
   0.8 to 1.5 to Determine the Effects of Nose Bluntness on the Total Drag of Two Fin-Stabilized Bodies of Revolution,
   NACA RM L50I08a, 1950, figure 4(b), its pointed-nose reference curve for this same body (from NACA RM L50F01), on
   the body's cross-section, about ±0.005; the two agree within 0.03 where they meet. The fuselage was sanded wood with
   clear lacquer, the fins polished duralumin. Reynolds number on the body's length from RM L50I08a figure 3: about 19
   million at Mach 0.8, rising by 50 million per unit of Mach number. */
const TN3697_BODY = [
  [0.75, 0.332],
  [0.85, 0.335],
  [0.9, 0.338],
  [0.93, 0.35],
  [0.95, 0.37],
  [0.97, 0.41],
  [0.98, 0.43],
  [1.0, 0.0495 * 10.186],
  [1.05, 0.0504 * 10.186],
  [1.1, 0.0487 * 10.186],
  [1.2, 0.045 * 10.186],
  [1.3, 0.0422 * 10.186],
  [1.4, 0.0404 * 10.186],
  [1.5, 0.0393 * 10.186],
  [1.6, 0.0383 * 10.186],
  [1.8, 0.0375 * 10.186],
  [2.0, 0.0383 * 10.186],
];
/* The same standard test body flown with and without its fins (Hart, Effects of Stabilizing Fins and a Rear-Support
   Sting on the Base Pressure of a Body of Revolution in Free Flight at Mach Numbers From 0.7 to 1.3, NACA RM L52E06,
   1952). Figure 1: the ogive-cylinder of fineness 11 (5 in, 17.5 in nose, 55.06 in long) and the same four 45° fins
   as TN 3697's (root 8.38 in from station 46.44, tip 1.38 in, tips 9.5 in from the axis). Read off figure 9 (the
   finless bodies: A plain, D with a tail nut, which reads up to 0.01 higher transonically; A to Mach 1.26, D after),
   figure 11 (the fins' drag with interference, E less D and G less F, on the fins' 136.6 in²: × 6.96 to the body's
   cross-section; the two pairs disagree from Mach 0.9 to 1.0, left out) and figure 8 (the base drag of the plain
   body, A, from rim and centre pressures over their areas), about ±0.005. Measured again from the
   scan's pixels on Dec 25, 2026 (the fins' drag is the mean of the two pairs; figure 10 less figure 9 agrees). Reynolds number on the body's length from
   figure 5: 17.5 million at Mach 0.65 rising to 43.5 million at 1.35. The report says the finless body's low
   subsonic fore drag shows laminar flow over much of it, and that these fins reduce the body's base drag (figure 8:
   0.038 less subsonic, 0.024 at Mach 1.05, 0.016 at 1.1, with the fin-stabilized base model C of NACA RM L50I28a);
   other fins increased it (NACA TN 2360). */
const l52e06Ork = (fins) =>
  partsOrk({
    name: `RM L52E06 body${fins ? " with fins" : ""}`,
    finish: "polished",
    nose: STD_NOSE,
    parts: [
      { t: "tube", len: 46.44 - 17.5, d: 5 },
      {
        t: "tube",
        len: 55.06 - 46.44,
        d: 5,
        // the reader needs a fin set: without fins, a vanishing one (0.01 in chords, 0.001 in span)
        fins: fins
          ? { n: 4, cr: 8.38, ct: 1.38, s: 7.0, sw: 7.0, t: 0.091, edge: "rounded", teEdge: "square", aft: 0.24 }
          : { n: 4, cr: 0.01, ct: 0.01, s: 0.001, sw: 0, t: 0.0001, edge: "airfoil", aft: 0.24 },
      },
    ],
  });
const l52e06Re = (M) => 17.5e6 + 37e6 * (M - 0.65);
const L52E06_CASES = [
  {
    id: "l52e06-body",
    grade: 2,
    unknown: "laminar flow over part of the body below Mach 1 (the report)",
    title: "NACA RM L52E06, the standard test body without fins, Mach 0.75–1.4: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: l52e06Ork(false),
    pts: [
      [0.75, 0.229],
      [0.85, 0.229],
      [0.9, 0.232],
      [1.05, 0.375],
      [1.1, 0.38],
      [1.15, 0.377],
      [1.2, 0.372],
      [1.25, 0.371],
      [1.3, 0.372],
      [1.35, 0.368],
      [1.4, 0.366],
    ].map(([M, v]) => [M, v, l52e06Re(M)]),
  },
  {
    id: "l52e06-fins",
    grade: 1,
    title:
      "NACA RM L52E06, the standard test body's four 45° rounded-edge flat fins, Mach 0.75–1.35: drag the fins add",
    tier: "free flight",
    role: "check",
    quantity: "cdFins",
    xml: l52e06Ork(true),
    xmlBody: l52e06Ork(false),
    rePerM: l52e06Re(1.15) / (55.06 * 0.0254),
    pts: [
      [0.75, 0.0165],
      [0.85, 0.0166],
      [1.05, 0.0163],
      [1.1, 0.0143],
      [1.15, 0.0123],
      [1.2, 0.0106],
      [1.25, 0.0095],
      [1.3, 0.0089],
      [1.35, 0.009],
    ].map(([M, v]) => [M, +(v * 6.96).toFixed(4)]),
  },
  {
    id: "l52e06-base",
    grade: 1,
    title: "NACA RM L52E06, the standard test body without fins, Mach 0.75–1.3: base drag",
    tier: "free flight",
    role: "check",
    quantity: "cdBase",
    xml: l52e06Ork(false),
    pts: [
      [0.75, 0.155],
      [0.85, 0.155],
      [1.05, 0.239],
      [1.1, 0.225],
      [1.2, 0.223],
      [1.3, 0.221],
    ].map(([M, v]) => [M, v, l52e06Re(M)]),
  },
];
const TN3697_BODY_CASE = {
  id: "tn3697-body",
  grade: 2,
  unknown: "why two reports have this same body 6 to 13% apart from Mach 0.75 to 1.2",
  title: "NACA TN 3697 and RM L50I08a, standard test body with rounded-edge flat fins, Mach 0.75–2.0: total drag",
  tier: "free flight",
  role: "check",
  quantity: "cd",
  xml: tn3697Ork(null),
  pts: TN3697_BODY.map(([M, v]) => [M, +v.toFixed(3), 19e6 + 50e6 * (M - 0.8)]),
};
/* The same fins 0.25 in thick instead of 0.091: the flat, rounded-edge fins of NACA's first 5 in test bodies (Alexander, RM
   L6K08a, 1947; Alexander and Katz, RM L6J16a, 1947; Katz, RM L7B19, 1947). Four fins, "flat surfaces with rounded leading
   edges swept back 45° and trailing edges cut off perpendicular", exposed area 136.5 in², root 8.375 and tip 1.375 in, tips
   9.50 in from the axis, trailing edges at station 56.50 (L6K08a figure 1). The body: the 17.5 in nose of the standard body,
   5.00 in across, narrowing over its last 5.8 in to about 3.7 in at station 55.2 (scaled from the drawing, ±0.2 in), so the
   fins end 1.3 in behind it. Not entered: a radar reflector strip on the trailing edges, whose thickness isn't given.
   Total drag coasting, fins included, on the body's cross-section, the mean of the three reports' sharp-nosed curves
   (0.65/0.67/0.67 at Mach 1.05 and 0.61/0.63/0.62 at 1.35), measured on each chart's grid; ±0.02. Reynolds number 3 to 4
   million on the diameter. No finless body of this kind was flown, so this can't say what the fins alone add. */
const THICK_FIN_CASE = {
  id: "l6k08a-body",
  grade: 2,
  title: "NACA RM L6K08a, L6J16a and L7B19, 5 in body with 0.25 in rounded-edge flat fins, Mach 1.05–1.35: total drag",
  tier: "free flight",
  role: "check",
  quantity: "cd",
  xml: partsOrk({
    name: "RM L6K08a sharp nose",
    finish: "smooth",
    nose: { len: 17.5, shape: "ogive" },
    parts: [
      {
        t: "tube",
        len: 49.4 - 17.5,
        d: 5,
        fins: { n: 4, cr: 8.375, ct: 1.375, s: 7, sw: 7, t: 0.25, edge: "rounded", teEdge: "square", aft: 49.4 - 56.5 },
      },
      { t: "tail", len: 5.8, d0: 5, d1: 3.7 },
    ],
  }),
  pts: [
    [1.05, 0.662, 33e6],
    [1.1, 0.641, 35e6],
    [1.2, 0.6265, 38e6],
    [1.35, 0.6185, 44e6],
  ],
};
/* Three thin beveled fins on and off a small parabolic body (Howell and Braslow, Comparison of the Drag of a Fin-Stabilized
   Body of Revolution and of a Complete Airplane Configuration as Obtained at Transonic Speeds in a Slotted Wind Tunnel and
   in Free Flight, NACA RM L55H09, 1955). Figure 1 and page 4: r = 0.406 − a(6.09 − x)², a = 0.01097 ahead of station 6.09 in
   and 0.01445 behind, 10.15 in long, base 0.356 in on a sting; fins 0.975 in chord, 45° swept, 0.030 in thick, flat over the
   middle third and beveled to thin edges, tips 1.282 in from the axis, the tip's trailing edge at the base. Figure 6's solid
   symbols: fins on and off at the same Reynolds number (50 psia, 1.3 to 1.4 million per inch). ±0.01. */
const L55H09 = (fins) =>
  partsOrk({
    name: "RM L55H09 body",
    finish: "polished",
    nose: { len: 6.09, shape: "parabolic", param: 1 },
    parts: [
      { t: "tube", len: 0.005, d: 0.812 },
      {
        t: "tail",
        len: 4.055,
        d0: 0.812,
        d1: 0.336,
        shape: "parabolic",
        param: 1,
        fins: fins
          ? {
              n: 3,
              cr: 0.975,
              ct: 0.975,
              s: 0.97,
              sw: 0.97,
              t: 0.03,
              edge: "beveled",
              teEdge: "beveled",
              le: 0.325,
              te: 0.325,
              aft: 0.97,
            }
          : { n: 3, cr: 0.02, ct: 0.02, s: 0.002, sw: 0, t: 0.0001, edge: "airfoil", aft: 0 },
      },
    ],
  });
const L55H09_CASE = {
  id: "l55h09-fins",
  grade: 1,
  title: "NACA RM L55H09, three thin beveled 45° fins on a small parabolic body, Mach 0.81–1.4: drag the fins add",
  tier: "wind tunnel",
  role: "check",
  quantity: "cdFins",
  xml: L55H09(true),
  xmlBody: L55H09(false),
  pts: [
    [0.81, 0.047, 13.5e6],
    [1.32, 0.078, 13.7e6],
    [1.4, 0.08, 13.7e6],
  ],
};
/* The same standard test body in another program, with and without wings (Morrow and Katz, Flight Investigation at
   Mach Numbers From 0.6 to 1.7 To Determine Drag and Base Pressures on a Blunt-Trailing-Edge Airfoil and Drag of
   Diamond and Circular-Arc Airfoils at Zero Lift, NACA RM L50E19a, 1950; also NACA TN 3548). Figure 4 gives the
   body (the same ogive and fins as TN 3697's) and the wings: two rectangular panels at zero lift, chord 9.582 in,
   10.44 in of exposed span each (200 in², aspect ratio 2.7), leading edge at station 32.104, all 6% thick (0.575
   in): a diamond, a circular arc, and a "slab", a plate with a wedge over its first 40% of chord (3.833 in) and a
   square back. Read off figure 7 (four wingless models, total drag on 200 in²) and figure 10 (what each wing adds,
   the winged model less the wingless curve, interference included, ±0.002 on the wing area as the report gives
   it), about ±0.0005 more for the reading (figure 10 read again at 400 dpi for build 355: the diamond had been up to
   0.004 low, and the wing was entered with its trailing edge at station 32.104). Reynolds number from figure 5: 2.8 million on the wing chord at Mach 0.62
   rising to 9.7 million at Mach 1.72, here 5 million at Mach 1 rising 6.7 million per unit of Mach number, times
   5.75 on the body's length. The slab's base pressure, figure 6, is not a drag case here: see AERODYNAMICS.md, gap
   19, for how the app's trailing-edge rule compares with it. */
const MK_M = [0.75, 0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2, 1.3, 1.4, 1.5];
const MK_BODY = [0.035, 0.0355, 0.036, 0.0375, 0.041, 0.0525, 0.0535, 0.052, 0.048, 0.044, 0.041, 0.0395];
const MK_WINGS = {
  slab: ["beveled", [0.033, 0.032, 0.0325, 0.0327, 0.039, 0.044, 0.046, 0.045, 0.042, 0.038, 0.038, 0.036]],
  diamond: [
    "doublewedge",
    [0.0084, 0.0085, 0.0125, 0.0184, 0.0294, 0.0315, 0.0291, 0.0271, 0.0225, 0.0207, 0.0189, 0.0184],
  ],
  "circular-arc": [
    "airfoil",
    [0.004, 0.0042, 0.0048, 0.0071, 0.0174, 0.0251, 0.026, 0.0262, 0.0263, 0.0243, 0.0229, 0.0238],
  ],
};
const mkRe = (M) => (5e6 + 6.7e6 * (M - 1)) * 5.75;
const mkOrk = (kind) => {
  const wing = kind && {
    n: 2,
    cr: 9.582,
    ct: 9.582,
    s: 10.44,
    sw: 0,
    t: 0.575,
    edge: MK_WINGS[kind][0],
    ...(kind === "slab" ? { le: 3.833, teEdge: "square" } : {}),
    aft: 46.44 - (32.104 + 9.582),
  };
  return partsOrk({
    name: `RM L50E19a ${kind || "wingless body"}`,
    finish: "polished",
    nose: STD_NOSE,
    parts: [
      { t: "tube", len: 46.44 - 17.5, d: 5, ...(wing ? { fins: wing } : {}) },
      {
        t: "tube",
        len: 55.06 - 46.44,
        d: 5,
        fins: { n: 4, cr: 8.38, ct: 1.38, s: 6.99, sw: 6.99, t: 0.091, edge: "rounded", teEdge: "square", aft: 0.24 },
      },
    ],
  });
};
const MK_CASES = [
  {
    id: "l50e19a-body",
    grade: 2,
    unknown: "why two reports have this same body 6 to 13% apart from Mach 0.75 to 1.2",
    title: "NACA RM L50E19a, the standard test body without wings (rounded-edge flat fins), Mach 0.75–1.5: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: mkOrk(null),
    pts: MK_M.map((M, i) => [M, +((MK_BODY[i] * 200) / (Math.PI * 2.5 * 2.5)).toFixed(3), mkRe(M)]),
  },
  ...Object.keys(MK_WINGS).map((k) => ({
    id: `l50e19a-${k}`,
    grade: 1,
    title: `NACA RM L50E19a, 6% ${k === "slab" ? "slab (square back)" : k} wing, aspect ratio 2.7, Mach 0.75–1.5: drag the wing adds`,
    tier: "free flight",
    role: "check",
    quantity: "cdFins",
    xml: mkOrk(k),
    xmlBody: mkOrk(null),
    rePerM: mkRe(1) / (55.06 * IN),
    pts: MK_M.map((M, i) => [M, +((MK_WINGS[k][1][i] * 200) / (Math.PI * 2.5 * 2.5)).toFixed(4)]),
  })),
];
/* The same body with a tapered 4% wing, its trailing edge sharp or as thick as the wing (Morrow, Measurements of the
   Effect of Trailing-Edge Thickness on the Zero-Lift Drag of Thin Low-Aspect-Ratio Wings, NACA TN 3550, 1955;
   supersedes RM L50F26, 1950). Figure 2: two panels, root chord 14.07 in at the body (leading edge at station
   28.85), tip chord 6.50 in, 17.000 in from the axis to the tip (14.5 in exposed), leading edge swept 23°: 298.4 in²
   exposed (the report's 2.072 sq ft). Sections 4% thick: a circular arc back to 40% of the chord, then a straight line
   to a trailing edge of thickness 0, 1/3, 2/3 or all of the maximum. The app holds a fin's thickness constant along
   the span, so these are entered 4% of the mean chord thick (0.411 in): the sharp wing as an airfoil, the full-
   thickness one as a beveled plate with a 4.11 in leading bevel and a square back (the 1/3 and 2/3 sections have no
   form here). Figure 5: the drag the wing adds, interference included, on the exposed area, read off at 400 dpi
   (±0.002 in the report, ±0.0005 more for the reading). Reynolds number from figure 3: 3.5 million on the 0.962 ft
   mean chord at Mach 0.7 rising to 10.2 million at Mach 1.6. */
const TN3550_M = [0.8, 0.85, 0.9, 0.95, 1.0, 1.02, 1.05, 1.1, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5];
const TN3550 = {
  "full-thickness square back": [
    { edge: "beveled", le: 4.114, teEdge: "square" },
    [
      0.0253, 0.0274, 0.0276, 0.0263, 0.0332, 0.0349, 0.0347, 0.0322, 0.0293, 0.0283, 0.0276, 0.0272, 0.0272, 0.0267,
      0.0263,
    ],
  ],
  "sharp trailing edge": [
    { edge: "airfoil" },
    [
      0.0076, 0.0073, 0.0079, 0.0113, 0.0154, 0.0161, 0.0163, 0.0153, 0.0147, 0.0142, 0.0142, 0.0149, 0.0151, 0.0153,
      0.016,
    ],
  ],
};
const tn3550Ork = (k) => {
  const w = TN3550[k][0];
  return partsOrk({
    name: `TN 3550 ${k}`,
    finish: "polished",
    nose: STD_NOSE,
    parts: [
      {
        t: "tube",
        len: 46.44 - 17.5,
        d: 5,
        fins: { n: 2, cr: 14.07, ct: 6.5, s: 14.5, sw: 6.155, t: 0.411, ...w, aft: 46.44 - (28.85 + 14.07) },
      },
      {
        t: "tube",
        len: 55.06 - 46.44,
        d: 5,
        fins: { n: 4, cr: 8.38, ct: 1.38, s: 6.99, sw: 6.99, t: 0.091, edge: "rounded", teEdge: "square", aft: 0.24 },
      },
    ],
  });
};
const TN3550_CASES = Object.keys(TN3550).map((k) => ({
  id: `tn3550-${k.split(" ")[0]}`,
  grade: 1,
  title: `NACA TN 3550, tapered 4% wing with a ${k}, Mach 0.8–1.5: drag the wing adds`,
  tier: "free flight",
  role: "check",
  quantity: "cdFins",
  xml: tn3550Ork(k),
  xmlBody: mkOrk(null),
  rePerM: (3.5e6 + (6.7e6 / 0.9) * 0.3) / (0.962 * 0.3048),
  pts: TN3550_M.map((M, i) => [M, +((TN3550[k][1][i] * 298.4) / (Math.PI * 2.5 * 2.5)).toFixed(4)]),
}));
/* An unswept 4.5% wing through Mach 1 on a large rocket-boosted model (Schult, Large-Scale Flight Measurements of
   Zero-Lift Drag at Mach Numbers From 0.8 to 1.6 of a Wing-Body Combination Having an Unswept 4.5-Percent-Thick Wing
   With Modified Hexagonal Sections, NACA RM L51A15, 1951). Figure 1 and the text: a fineness-10 parabolic body 130 in
   long, 13.00 in at its widest (52 in back) and 6.46 in at the base (table I); a wing of aspect ratio 3.04, taper
   0.394, 81.74 in tip to tip, 15.26 sq ft in all (root chord 38.56 in at the centre line, tip 15.19), its 74.5% chord
   line unswept (leading edge 23.03°, trailing edge −8.28°), 80% of the area exposed; sections 4.5% thick, "modified
   hexagonal": 27.5% of the chord tapering in at each end, 45% flat. Polished lacquer. Entered as a beveled plate of
   constant thickness, 4.5% of the exposed panel's mean chord (26.52 in: 1.193 in thick, bevels 7.29 in), the exposed
   panel taken from where the body is 5.9 in in radius along the root (root chord 35.19 in, span 34.97 in, leading
   edge 14.87 in further back at the tip: 880 sq in a panel, the report's 80%), on a 13 in tube between the parabolic
   nose and a conical afterbody to the base, with two tail fins (the wingless model flew with four and the report took two off; here both have two, and
   they cancel). Figure 5(b): the drag the wing
   adds, interference included (the winged model less the wingless one less two tail fins, both flown), on the total
   wing area, read off at 300 dpi (±0.0005 in the report, ±0.0005 more for the reading), here on the body's
   cross-section (× 16.56). The telemetry's "dip" at Mach 0.96–0.97 (figure 6) is left out. Reynolds number 13
   million on the 2.375 ft mean chord at Mach 1 (figure 4), here per metre at Mach 1.1. */
const L51A15_M = [
  0.9, 0.92, 0.94, 0.95, 0.98, 0.99, 1.0, 1.02, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5, 1.55,
];
const L51A15_WING = [
  0.0094, 0.0097, 0.0116, 0.0145, 0.0269, 0.0263, 0.0255, 0.024, 0.0225, 0.0205, 0.0195, 0.0187, 0.018, 0.0175, 0.0168,
  0.0156, 0.0146, 0.0136, 0.013,
];
const l51a15Ork = (wing) =>
  partsOrk({
    name: `RM L51A15 ${wing ? "winged" : "body"}`,
    finish: "polished",
    nose: { len: 52, shape: "parabolic", param: 1 },
    parts: [
      {
        t: "tube",
        len: 50,
        d: 13,
        ...(wing
          ? {
              fins: {
                n: 2,
                cr: 35.19,
                ct: 15.19,
                s: 34.97,
                sw: 14.87,
                t: 1.193,
                edge: "beveled",
                le: 7.29,
                te: 7.29,
                aft: 0.84,
              },
            }
          : {}),
      },
      {
        t: "tail",
        len: 28,
        d0: 13,
        d1: 6.46,
        // the winged model's two tail fins (figure 1, roughly); the wingless one flew with four, less two in the report
        fins: { n: 2, cr: 14, ct: 8.83, s: 13, sw: 7.5, t: 0.375, edge: "doublewedge", aft: 0 },
      },
    ],
  });
const L51A15_CASE = {
  id: "l51a15-wing",
  grade: 1,
  title: "NACA RM L51A15, unswept 4.5% hexagonal wing, aspect ratio 3.04, Mach 0.9–1.55: drag the wing adds",
  tier: "free flight",
  role: "check",
  quantity: "cdFins",
  xml: l51a15Ork(true),
  xmlBody: l51a15Ork(false),
  rePerM: (13e6 + 0.1 * 18.4e6) / (2.375 * 0.3048),
  pts: L51A15_M.map((M, i) => [M, +(L51A15_WING[i] * 16.556).toFixed(4)]),
};
/* NASA TM X-653 (Jorgensen, Spahr and Hill, 1962): a short body in the Ames 2- by 2-foot transonic and 1- by 3-foot
   supersonic tunnels, boundary layer tripped by a wire ring on the nose, small angles of attack. d = 1.25 in. Body
   NBCL (figure 1(a)): a 14°2' cone blunted by a sphere of radius 0.25d (1.22d long), then a 3.37d cylinder; 4.59d in
   all. Finned (figure 1(c), NBCFS): four triangular fins on the last 1.37d, root 1.37d, tip at the base, 0.5d span
   (leading edge 70°, trailing edge square to the body), 0.05d thick, sharp. Entered: the sphere cap as a 0.19d
   ellipsoid of the tangent-point radius (0.2425d), the cone as a 1.03d conical transition from there to d; fins as
   airfoil sections (sharp). Read off figure 5 at 300 dpi (about ±0.002 per degree and ±0.05d): the two finned curves
   below Mach 1.4 are the sharp- and blunt-finned models; the lower normal-force curve is taken as the sharp fins (the
   report: blunt fins gave more lift and stability). CP from the nose tip as a share of the 4.59d length; normal-force
   slope per radian on the cylinder's cross-section. The body alone's transonic points scatter (±0.2d) and are left
   out. */
const X653_D = 1.25;
const x653Ork = (fins) =>
  partsOrk({
    name: `NASA TM X-653 ${fins ? "NBCFS" : "NBCL"}`,
    finish: "polished",
    nose: { len: 0.19 * X653_D, shape: "ellipsoid", param: 1 },
    parts: [
      { t: "tail", len: 1.03 * X653_D, d0: 0.485 * X653_D, d1: X653_D },
      { t: "tube", len: 2.0 * X653_D, d: X653_D },
      {
        t: "tube",
        len: 1.37 * X653_D,
        d: X653_D,
        fins: fins
          ? {
              n: 4,
              cr: 1.37 * X653_D,
              ct: 0.0001,
              s: 0.5 * X653_D,
              sw: 1.37 * X653_D,
              t: 0.05 * X653_D,
              edge: "airfoil",
            }
          : { n: 4, cr: 0.01, ct: 0.01, s: 0.001, sw: 0, t: 0.0001, edge: "airfoil" },
      },
    ],
  });
const X653_CP = (pts) => pts.map(([M, x]) => [M, +((1.22 + x) / 4.59).toFixed(4)]),
  X653_CNA = (pts) => pts.map(([M, v]) => [M, +((v * 180) / Math.PI).toFixed(3)]);
/* The same report's flares (figure 4(c)): the drag a flare adds, less base drag, on the 1.25 in body's cross-section, read
   on the printed grid at 400 dpi (±0.005; the report's own ±0.013 a model makes ±0.02 on the difference). All are 1.373
   body diameters long: 10° to 1.48 diameters behind the blunted cone and 2 diameters of tube, less the cylinder of the
   same length; 20° to 2 diameters behind the pointed 14° cone and 2 diameters of tube, less that body without it (figure
   3(c); its Mach 2.94 value between the two measured). Below Mach 1.6 the flow had left the 20° flare's corner. */
const x653FlareOrk = (sharp, d1) =>
  partsOrk({
    name: "NASA TM X-653 flare",
    finish: "polished",
    nose: sharp
      ? { len: 2 * X653_D, shape: "conical", param: 1 }
      : { len: 0.19 * X653_D, shape: "ellipsoid", param: 1 },
    parts: [
      ...(sharp ? [] : [{ t: "tail", len: 1.03 * X653_D, d0: 0.485 * X653_D, d1: X653_D }]),
      { t: "tube", len: 2 * X653_D, d: X653_D, fins: NO_FINS },
      d1
        ? { t: "tail", len: 1.373 * X653_D, d0: X653_D, d1: d1 * X653_D }
        : { t: "tube", len: 1.373 * X653_D, d: X653_D },
    ],
  });
const X653_FLARES = [
  [
    10,
    false,
    1.484,
    [
      [1.2, 0.224],
      [1.4, 0.215],
      [1.97, 0.172],
      [2.94, 0.144],
      [4.05, 0.091],
    ],
  ],
  [
    20,
    true,
    2,
    [
      [1.97, 1.164],
      [2.94, 1.005],
      [4.05, 0.793],
    ],
  ],
].map(([deg, sharp, d1, pts]) => ({
  id: `x653-flare-${deg}`,
  grade: 1,
  title: `NASA TM X-653, a ${deg}° flare behind a tube: the pressure drag it adds`,
  tier: "wind tunnel",
  role: "check",
  quantity: "cdFlare",
  xml: x653FlareOrk(sharp, d1),
  xmlBody: x653FlareOrk(sharp, 0),
  pts,
}));
const X653_CASES = [
  ...X653_FLARES,
  {
    id: "x653-finned-cp",
    grade: 2,
    title: "NASA TM X-653, short blunt-nosed body with four triangular fins: CP",
    tier: "wind tunnel",
    role: "check",
    quantity: "cp",
    xml: x653Ork(true),
    pts: X653_CP([
      [0.6, 1.52],
      [0.8, 1.52],
      [1.0, 1.63],
      [1.2, 1.63],
      [1.38, 1.6],
      [2.0, 1.5],
    ]),
  },
  {
    id: "x653-finned-cna",
    grade: 2,
    title: "NASA TM X-653, short blunt-nosed body with four triangular fins: normal-force slope",
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: x653Ork(true),
    pts: X653_CNA([
      [0.6, 0.099],
      [0.8, 0.105],
      [1.0, 0.109],
      [1.2, 0.11],
      [1.38, 0.108],
      [2.0, 0.105],
    ]),
  },
  {
    id: "x653-body-cp",
    grade: 2,
    title: "NASA TM X-653, the same body without fins: CP",
    tier: "wind tunnel",
    role: "check",
    quantity: "cp",
    xml: x653Ork(false),
    pts: X653_CP([
      [0.6, -0.52],
      [0.8, -0.39],
      [1.2, -0.43],
      [2.0, 0.22],
    ]),
  },
  {
    id: "x653-body-cna",
    grade: 2,
    title: "NASA TM X-653, the same body without fins: normal-force slope",
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: x653Ork(false),
    pts: X653_CNA([
      [0.6, 0.036],
      [0.8, 0.038],
      [1.0, 0.0385],
      [1.2, 0.04],
      [2.0, 0.052],
    ]),
  },
];
/* Falcon 98's fins as the app takes them (see the Falcon 98 flight in FLIGHTS): what meets the air at the edges. */
const FALCON98_FINS = {
  n: 4,
  cr: 10.5,
  ct: 2.25,
  s: 4.0625,
  sw: 8.98,
  t: 0.125,
  loc: 10.5,
  edge: "rounded",
  teEdge: "square",
};
/* Falcon 98's drag in the coast, measured in flight (Black Rock, 19 September 2026; the flight is in FLIGHTS): the
   Blue Raven's axial accelerometer (500 Hz) over the rocket's mass after burnout (23.42 lb), against the dynamic
   pressure from the speed rebuilt from the same accelerometer and the air density and temperature of the day's
   balloon soundings: the flight report's data file (absurdrealities.com, Rocket Flight Log 1.51.4), 0.1 s rows from
   16.9 s (after the motor's tail-off, which the report finds lasted to 16.7 s) to 41.3 s, averaged here in bands of
   ±0.025 in Mach number. The Reynolds number on the 89.5 in length is worked out from the same rows (density from the
   dynamic pressure and speed, temperature from the speed of sound, Sutherland's viscosity). The report gives about
   ±6% at 95% from Mach 0.6 to 1.5 and more below. Speeds are over the ground, not the air: the winds on the way up
   aren't known (the descent drifted 1.8 mi), which matters most near apogee, the slowest points. Clean airframe:
   tower-launched, no guides. */
const FALCON98_COAST = [
  [0.4, 0.5007, 4.13e6],
  [0.5, 0.5066, 5.46e6],
  [0.6, 0.5262, 6.99e6],
  [0.7, 0.5311, 8.75e6],
  [0.8, 0.5492, 10.81e6],
  [0.9, 0.5455, 13.36e6],
  [0.95, 0.58, 14.75e6],
  [1.0, 0.7029, 16.08e6],
  [1.05, 0.7793, 17.52e6],
  [1.1, 0.7638, 19.0e6],
  [1.2, 0.7366, 21.85e6],
  [1.3, 0.7063, 24.98e6],
  [1.4, 0.6813, 28.21e6],
  [1.5, 0.6554, 31.71e6],
];
const FALCON98_CASE = {
  id: "falcon98-coast",
  aside:
    "it needs 0.14 to 0.17 more drag from Mach 1.2 to 1.5 where the NACA standard body, with fins much like it, needs 0.04 to 0.07 less; waiting for a second logged flight",
  grade: 3,
  unknown: "the finish (painted fiberglass, scored as smooth paint)",
  title: "Falcon 98, Mach 0.4–1.5: total drag in the coast, measured in flight",
  tier: "free flight",
  role: "check",
  quantity: "cd",
  xml: partsOrk({
    name: "Falcon 98",
    finish: "smooth",
    nose: { len: 23.25, shape: "haack", param: 1 / 3 },
    parts: [{ t: "tube", len: 66.25, d: 4.01, fins: { ...FALCON98_FINS, aft: 0 } }],
  }),
  pts: FALCON98_COAST,
};
/* Which cases decide (build 354). The core set is the check cases with every input that decides the result recorded
   (grade 1), less any that repeats another: a physics change is adopted or rejected on the core set alone. The rest
   (grade 2 and 3, the tuned cases, and the repeats, marked with watch: and the reason) are the watch list: still
   scored and reported, but a change that helps the core and hurts the watch list is something to look into, not a
   reason to adopt or reject it. A new report's cases go in the core only if they measure something the core doesn't
   already cover, or cover it better. */
const isCore = (c) => c.role === "check" && c.grade === 1 && !c.watch && !c.aside;
/* From build 355 a case marked aside: (and why) is printed but counted nowhere: its measurement contradicts itself or
   data that can't both be right. And a point within its quantity's band counts as a match (BANDS): two good tests of
   the same shape disagree by about that much. The bands for total drag rest on models of one shape that NACA flew more
   than once (the standard test body, 6 to 13% apart; the RM-10 at two sizes, 4 to 11%); the parts' on the reports'
   stated accuracy and repeats; the CP's and the slope's on stated accuracy alone (weak). Columns: below Mach 0.8, to
   1.2, above. Physics is changed only when two independent sources put the app outside, and it matters to a flight. */
const ERROR_BANDS = {
  cd: [8, 10, 8],
  cdFore: [8, 10, 8],
  cdBase: [0.015, 0.025, 0.02],
  cdNose: [0.01, 0.02, 0.01],
  cdAftPressure: [0.01, 0.02, 0.01],
  cdBodyPressure: [0.01, 0.02, 0.01],
  cdAft: [0.015, 0.03, 0.02],
  cdFins: [0.02, 0.03, 0.02],
  cdFinsPressure: [0.02, 0.03, 0.02],
  cp: [2, 3, 1.5],
  cpAt: [2, 3, 1.5],
  cna: [10, 10, 7],
  cnAt: [10, 10, 7],
};
/** The band for a quantity at a Mach number (total drag's is 15% at the drag rise and above Mach 3), or null. */
const errorBand = (q, M) => {
  const b = ERROR_BANDS[q];
  if (!b) return null;
  if (/^cd(Fore)?$/.test(q) && ((M >= 0.95 && M <= 1.03) || M > 3)) return 15;
  return b[M < 0.8 ? 0 : M <= 1.2 ? 1 : 2];
};
const CASES = [
  {
    id: "a53d02-cd",
    grade: 2,
    unknown:
      "where the boundary layer turned turbulent (the report: about 1.6 million; scored with natural transition)",
    title: "NACA RM A53D02, fineness-10 body with 72° fins: total drag",
    tier: "free flight",
    role: "tuned",
    quantity: "cd",
    design: { blMode: "natural" },
    xml: partsOrk(A53),
    pts: A53_PTS,
  },
  {
    id: "rm10-fins",
    grade: 1,
    title: "NACA RM E50D28, RM-10: drag of its 60° fins",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cdFins",
    xml: RM10(true),
    xmlBody: RM10(false),
    rePerM: 4.5e6 / 0.3048,
    pts: RM10_PTS,
  },
  {
    id: "arcas-short-cp",
    grade: 1,
    title: "NASA TN D-4013/4014, Arcas short model: CP",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cp",
    xml: ARCAS.short.xml,
    // Below Mach 1 the short model is "almost neutral" within ±2° (TN D-4013), a flat spot its own points at 4 to 8°
    // don't share, and no one knows why: from build 355 those points are left out.
    pts: Object.entries(ARCAS.short.cp)
      .filter(([M]) => +M > 1)
      .map(([M, v]) => [+M, v / 100]),
  },
  {
    id: "arcas-long-cp",
    grade: 1,
    title: "NASA TN D-4013/4014, Arcas long model: CP",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cp",
    xml: ARCAS.long.xml,
    pts: Object.entries(ARCAS.long.cp).map(([M, v]) => [+M, v / 100]),
  },
  {
    id: "arcas-short-cna",
    grade: 1,
    title: "NASA TN D-4013/4014, Arcas short model: normal-force slope",
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: ARCAS.short.xml,
    pts: ARCAS_CNA_DEG.map(([M, v]) => [M, (v * 180) / Math.PI]),
  },
  {
    id: "arcas-short-body-cna",
    grade: 1,
    title: "NASA TN D-4013/4014, Arcas short model without fins: normal-force slope",
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: arcasOrk(30.115, 27.925, false),
    pts: ARCAS_BODY_CNA_DEG.map(([M, v]) => [M, (v * 180) / Math.PI]),
  },
  ...X653_CASES,
  {
    id: "l55g28a-cd",
    grade: 2,
    unknown: "the finish of its steel body and fins (entered as polished, like its nose)",
    title: "NACA RM L55G28a, fin-stabilized cone-cylinder, model 1, Mach 2.5–2.9: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: l55Ork(1),
    pts: L55_PTS.filter(([M]) => M < 3.2),
  },
  {
    id: "l55g28a-2-cd",
    grade: 2,
    unknown: "the finish of its steel body and fins (entered as polished, like its nose)",
    title: "NACA RM L55G28a, fin-stabilized cone-cylinder, model 2, Mach 3.55–3.9: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: l55Ork(2),
    pts: L55_PTS.filter(([M]) => M > 3.2),
  },
  {
    id: "arcas-short-cd",
    grade: 1,
    title: "NASA TN D-4013, Arcas short model (boattailed): total drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cd",
    xml: ARCAS.short.xml,
    pts: ARCAS_CA.map(([M, corr, b]) => [M, corr + b, ARCAS_RE]),
  },
  {
    id: "arcas-short-cd-sup",
    grade: 1,
    watch: "the sum of the body alone and its fins, each its own case",
    title: "NASA TN D-4014, Arcas short model, Mach 1.5–4.63: total drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cd",
    xml: ARCAS.short.xml,
    pts: ARCAS_CA_SUP.map(([M, on]) => [M, on, ARCAS_RE]),
  },
  {
    id: "arcas-short-body-sup",
    grade: 1,
    title: "NASA TN D-4014, Arcas short model without fins, Mach 1.5–4.63: total drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cd",
    xml: arcasOrk(30.115, 27.925, false),
    pts: ARCAS_CA_SUP.map(([M, , off]) => [M, off, ARCAS_RE]),
  },
  {
    id: "arcas-short-fins-sup",
    grade: 1,
    title: "NASA TN D-4014, Arcas short model, Mach 1.5–4.63: drag its four fins add",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFins",
    xml: ARCAS.short.xml,
    xmlBody: arcasOrk(30.115, 27.925, false),
    rePerM: 3e6 / 0.3048,
    pts: ARCAS_CA_SUP.map(([M, on, off]) => [M, on - off]),
  },
  {
    id: "tomahawk-body",
    grade: 1,
    title: "NASA TM X-1684, Tomahawk without fins, Mach 2.3–4.63: drag without the base",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFore",
    xml: TOMA.body,
    pts: TOMA_CA.map(([M, body]) => [M, body, TOMA_RE_PER_M * TOMA_L * IN]),
  },
  {
    id: "tomahawk-fins",
    grade: 1,
    title: "NASA TM X-1684, Tomahawk, Mach 2.3–4.63: drag its four basic fins add",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFins",
    xml: TOMA.f1,
    xmlBody: TOMA.body,
    rePerM: TOMA_RE_PER_M,
    pts: TOMA_CA.map(([M, body, f1]) => [M, +(f1 - body).toFixed(3)]),
  },
  {
    id: "tomahawk-large-fins",
    grade: 1,
    title: "NASA TM X-1684, Tomahawk, Mach 2.3–4.63: drag its four large fins add",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFins",
    xml: TOMA.f5,
    xmlBody: TOMA.body,
    rePerM: TOMA_RE_PER_M,
    pts: TOMA_CA.map(([M, body, , f5]) => [M, +(f5 - body).toFixed(3)]),
  },
  ...[
    ["f1", 1, "with its four basic fins"],
    ["f5", 2, "with its four large fins"],
    ["body", 3, "without fins"],
  ].flatMap(([k, i, what]) => [
    {
      id: `tomahawk-${k}-cp`,
      grade: 1,
      title: `NASA TM X-1684, Tomahawk ${what}, Mach 2.3–4.63: CP`,
      tier: "wind tunnel",
      role: "check",
      quantity: "cp",
      xml: TOMA[k],
      pts: TOMA_XAC.map((r) => [r[0], r[i]]),
    },
    {
      id: `tomahawk-${k}-cna`,
      grade: 1,
      title: `NASA TM X-1684, Tomahawk ${what}, Mach 2.3–4.63: normal-force slope`,
      tier: "wind tunnel",
      role: "check",
      quantity: "cna",
      xml: TOMA[k],
      pts: TOMA_CNA_DEG.map((r) => [r[0], (r[i] * 180) / Math.PI]),
    },
  ]),
  {
    id: "a57i09-cylinder",
    grade: 2,
    unknown: "the drag of the ring that fixes transition is in the measurement",
    title: "NACA RM A57I09, fineness-10 body with a Kármán nose: drag without the base",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFore",
    xml: a57Ork(false),
    pts: A57_CYL.map(([M, v]) => [M, v, A57_RE]),
  },
  {
    id: "a57i09-boattail",
    grade: 2,
    unknown: "the drag of the ring that fixes transition is in the measurement",
    title: "NACA RM A57I09, the same body boattailed to 0.575 of its diameter, Mach 0.6–1.4: drag without the base",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFore",
    xml: a57Ork(true),
    pts: A57_BT.filter(A57_WALL).map(([M, v]) => [M, v, A57_RE]),
  },
  {
    id: "a57i09-boattail-pressure",
    grade: 1,
    title: "NACA RM A57I09, boattail to 0.575 of the diameter, Mach 0.6–1.4: its pressure drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdAftPressure",
    xml: a57Ork(true),
    xmlBody: a57Ork(false),
    pts: A57_BT.filter(A57_WALL).map(([M, , v]) => [M, v]),
  },
  ...BOATTAIL_CASES,
  ...E51C06_CASES,
  ...TN3650_CASES,
  ...L54C16_CASES,
  ...TN3708_CASES,
  ...L51L03_CASES,
  ...L51F29_CASES,
  ...L52D29_CASES,
  ...L52B26_CASES,
  ...E53I04_CASES,
  ...D3182_CASES,
  ...D4821_CASES,
  ...L51E18_CASES,
  ...L56C13_CASES,
  {
    id: "cajun-dovap",
    grade: 1,
    title: "NASA TM X-1771, Cajun, Mach 2.3–4.63: drag its four Dovap antenna fairings add",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdBump",
    xml: cajunOrk([{ shape: "faired", w: 0.539, h: 0.51, len: 15.6, end: 0.82, at: 18.98, n: 4 }]),
    xmlBody: cajunOrk(),
    rePerM: CAJUN_RE_PER_M,
    pts: CAJUN_CLEAN.map(([M, clean], i) => [M, +((CAJUN_DOVAP[i] - clean) * CAJUN_AREF).toFixed(4)]),
  },
  {
    id: "cajun-quadraloop",
    grade: 1,
    title: "NASA TM X-1771, Cajun, Mach 2.3–4.63: drag its two quadraloop antennas add",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdBump",
    xml: cajunOrk([{ shape: "ramp", w: 0.41, h: 0.26, len: 2.72, at: 1.41, n: 2 }]),
    xmlBody: cajunOrk(),
    rePerM: CAJUN_RE_PER_M,
    pts: CAJUN_CLEAN.map(([M]) => [M, CAJUN_QUAD * CAJUN_AREF]),
  },
  {
    id: "cajun-clean",
    grade: 2,
    unknown: "the drag of its fins' roll tabs (7° wedges on the trailing edges) is in the measurement",
    title: "NASA TM X-1771, Cajun, Mach 2.3–4.63: drag without the base",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFore",
    xml: cajunOrk(),
    pts: CAJUN_CLEAN.map(([M, clean]) => [M, clean * CAJUN_AREF, CAJUN_RE_PER_M * 67.65 * IN]),
  },
  {
    id: "cajun-cp",
    grade: 1,
    title: "NASA TM X-1771, Cajun, Mach 2.3–4.63: CP",
    tier: "wind tunnel",
    role: "check",
    quantity: "cp",
    xml: cajunOrk(),
    pts: CAJUN_STAB.map(([M, x]) => [M, x]),
  },
  {
    id: "cajun-cna",
    grade: 1,
    title: "NASA TM X-1771, Cajun, Mach 2.3–4.63: normal-force slope",
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: cajunOrk(),
    pts: CAJUN_STAB.map(([M, , c]) => [M, (c * CAJUN_AREF * 180) / Math.PI]),
  },
  {
    id: "r100-11-cd",
    grade: 1,
    title: "NASA TR R-100 configuration 11, ogive body with an 8° boattail: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    get xml() {
      return flightOrk(R100_11, NO_MOTOR);
    },
    pts: R100_11_PTS,
  },
  {
    id: "r100-36-cd",
    grade: 2,
    unknown: "the report suspects laminar flow over part of its model",
    title: "NASA TR R-100 configuration 36, body with a 4° boattail: total drag",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    get xml() {
      return flightOrk(R100_36, NO_MOTOR);
    },
    pts: R100_36_PTS,
  },
  {
    id: "boattail-1",
    grade: 1,
    title: "MIL-HDBK-762 figure 5-144, 6.4° boattail to 0.82 of the diameter: its pressure drag",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cdAftPressure",
    get xml() {
      return flightOrk(bt144(BT144[0][0], BT144[0][1]), NO_MOTOR);
    },
    get xmlBody() {
      return flightOrk(bt144(BT144[0][0], 1), NO_MOTOR);
    },
    pts: BT144[0].slice(2),
  },
  {
    id: "boattail-2",
    grade: 1,
    title: "MIL-HDBK-762 figure 5-144, 9.5° boattail to 0.73 of the diameter: its pressure drag",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cdAftPressure",
    get xml() {
      return flightOrk(bt144(BT144[1][0], BT144[1][1]), NO_MOTOR);
    },
    get xmlBody() {
      return flightOrk(bt144(BT144[1][0], 1), NO_MOTOR);
    },
    pts: BT144[1].slice(2),
  },
  {
    id: "boattail-3",
    grade: 1,
    title: "MIL-HDBK-762 figure 5-144, 4.3° boattail to 0.82 of the diameter: its pressure drag",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cdAftPressure",
    get xml() {
      return flightOrk(bt144(BT144[2][0], BT144[2][1]), NO_MOTOR);
    },
    get xmlBody() {
      return flightOrk(bt144(BT144[2][0], 1), NO_MOTOR);
    },
    pts: BT144[2].slice(2),
  },
  {
    id: "boattail-4",
    grade: 1,
    title: "MIL-HDBK-762 figure 5-144, 6.5° boattail to 0.73 of the diameter: its pressure drag",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cdAftPressure",
    get xml() {
      return flightOrk(bt144(BT144[3][0], BT144[3][1]), NO_MOTOR);
    },
    get xmlBody() {
      return flightOrk(bt144(BT144[3][0], 1), NO_MOTOR);
    },
    pts: BT144[3].slice(2),
  },
  {
    id: "r100-fin-a",
    grade: 1,
    title: "NASA TR R-100 figure 5, 45° untapered fins 2.8% thick: fin pressure drag",
    tier: "free flight",
    role: "check",
    quantity: "cdFinsPressure",
    get xml() {
      return flightOrk(R100_36, NO_MOTOR);
    },
    get xmlBody() {
      return flightOrk(R100_36_BARE, NO_MOTOR);
    },
    pts: R100_FIN_A_PTS,
  },
  {
    id: "aerobee-cd-tunnel",
    grade: 2,
    unknown: "the shrouds' end shape (drawn short and pointed, not dimensioned)",
    title: "Aerobee 150A sustainer in a wind tunnel, Mach 2.15 to 7.2, at the Reynolds numbers tested: drag",
    tier: "wind tunnel",
    role: "check",
    quantity: "cd",
    xml: AEROBEE_TUNNEL_XML,
    pts: AEROBEE_TUNNEL,
  },
  {
    id: "aerobee-cd-jet",
    grade: 3,
    unknown: "neither the finish nor the Reynolds number is given",
    title: "Aerobee 150A sustainer: drag coasting less drag thrusting (what the exhaust removes)",
    tier: "manufacturer (from wind-tunnel tests)",
    role: "check",
    quantity: "cdJet",
    xml: AEROBEE_XML,
    nozzleDia: AEROBEE_NOZZLE_DIA,
    // the two curves above, where both are drawn (Mach 2 to 5)
    pts: AEROBEE_CD_OFF.map(([M, off]) => [M, (off - AEROBEE_CD_ON.find((q) => q[0] === M)[1]) * AEROBEE_D2]),
  },
  {
    id: "aerobee-cp",
    grade: 2,
    unknown: "a manufacturer's curve, its tests not described",
    title: "Aerobee 150A sustainer: CP",
    tier: "manufacturer (from wind-tunnel tests)",
    role: "check",
    quantity: "cp",
    xml: AEROBEE_XML,
    pts: AEROBEE_CP_IN.map(([M, x]) => [M, x / AEROBEE_LEN]),
  },
  {
    id: "aerobee-cna",
    grade: 2,
    unknown: "a manufacturer's curve, its tests not described",
    title: "Aerobee 150A sustainer: normal-force slope",
    tier: "manufacturer (from wind-tunnel tests)",
    role: "check",
    quantity: "cna",
    xml: AEROBEE_XML,
    pts: AEROBEE_CNA_D2.map(([M, v]) => [M, (v * AEROBEE_D2 * 180) / Math.PI]),
  },
  {
    id: "aerobee-b2-cp",
    grade: 2,
    unknown: "read from a contractor's reproduction of the tunnel report",
    title: "Aerobee 150A sustainer with a 30 in extension (NOL tests, NASA CR-76800): CP at 4°, Mach 2.5 to 6.8",
    tier: "wind tunnel (as reproduced)",
    role: "check",
    // figure 35 is marked "α = 4 degrees"; until build 355 it was scored near zero angle
    quantity: "cpAt",
    xml: AEROBEE_B2_XML,
    pts: AEROBEE_B2_CP_BASE.map(([M, x]) => [M, (AEROBEE_B2_LEN - x) / AEROBEE_B2_LEN, 4]),
  },
  {
    id: "aerobee-b2-cna",
    grade: 2,
    unknown: "read from a contractor's reproduction of the tunnel report",
    title: "Aerobee 150A sustainer with a 30 in extension (NOL tests, NASA CR-76800): normal-force slope",
    tier: "wind tunnel (as reproduced)",
    role: "check",
    quantity: "cna",
    xml: AEROBEE_B2_XML,
    pts: AEROBEE_B2_CNA,
  },
  {
    id: "l56g24-cd",
    grade: 2,
    unknown: "its nose's vane boom isn't entered",
    title: "NACA RM L56G24, fineness-16.9 missile with 60° delta fins: drag coasting",
    tier: "free flight",
    role: "check",
    quantity: "cd",
    xml: partsOrk(L56),
    design: { noseTip: 0.17 * IN },
    pts: L56_CD,
  },
  {
    id: "l56g24-cp",
    grade: 1,
    title: "NACA RM L56G24, fineness-16.9 missile with 60° delta fins: CP",
    tier: "free flight",
    role: "check",
    quantity: "cp",
    xml: partsOrk(L56),
    design: { noseTip: 0.17 * IN },
    pts: L56_CP,
  },
  {
    id: "tm2005-cdfore",
    grade: 1,
    title: "NASA TM-2005-213541, configuration 3: drag without the base",
    tier: "wind tunnel",
    role: "check",
    quantity: "cdFore",
    xml: partsOrk(ALLEN),
    pts: ALLEN_PTS.map(([M, ca]) => [M, ca, ALLEN_RE]),
  },
  {
    id: "tm2005-cp",
    grade: 1,
    title: "NASA TM-2005-213541, configuration 3: CP",
    tier: "wind tunnel",
    role: "check",
    quantity: "cp",
    xml: partsOrk(ALLEN),
    pts: ALLEN_PTS.map(([M, , x]) => [M, x / 42.528]),
  },
  {
    id: "tm2005-cna",
    grade: 1,
    title: "NASA TM-2005-213541, configuration 3: normal-force slope",
    tier: "wind tunnel",
    role: "check",
    quantity: "cna",
    xml: partsOrk(ALLEN),
    pts: ALLEN_PTS.map(([M, , , c]) => [M, c]),
  },
  {
    id: "tm2005-body-cn-aoa",
    grade: 1,
    title: "NASA TM-2005-213541, the body alone (configuration 6), 3.5–22°: normal force",
    tier: "wind tunnel",
    role: "check",
    quantity: "cnAt",
    xml: partsOrk(ALLEN_BODY),
    pts: ALLEN_BODY_AOA.map(([M, cn, a]) => [M, cn, a]),
  },
  {
    id: "tm2005-body-cp-aoa",
    grade: 1,
    title: "NASA TM-2005-213541, the body alone (configuration 6), 3.5–22°: CP",
    tier: "wind tunnel",
    role: "check",
    quantity: "cpAt",
    xml: partsOrk(ALLEN_BODY),
    pts: ALLEN_BODY_AOA.map(([M, , a, cp]) => [M, cp, a]),
  },
  {
    id: "tm2005-cn-aoa",
    grade: 1,
    title: "NASA TM-2005-213541, configuration 3, 3.5–22°: normal force",
    tier: "wind tunnel",
    role: "check",
    quantity: "cnAt",
    xml: partsOrk(ALLEN),
    pts: ALLEN_AOA.map(([M, cn, a]) => [M, cn, a]),
  },
  {
    id: "tm2005-cp-aoa",
    grade: 1,
    title: "NASA TM-2005-213541, configuration 3, 3.5–22°: CP",
    tier: "wind tunnel",
    role: "check",
    quantity: "cpAt",
    xml: partsOrk(ALLEN),
    pts: ALLEN_AOA.map(([M, , a, cp]) => [M, cp, a]),
  },
  {
    id: "r474-n2c1-cn-aoa",
    grade: 2,
    title: "NASA TR R-474 figure 19, ogive-cylinder N2C1 alone, 13–57°: normal force",
    tier: "wind tunnel",
    role: "tuned",
    quantity: "cnAt",
    xml: partsOrk(N2C1),
    pts: N2C1_AOA,
  },
  ...TN3697_CASES,
  TN3697_BODY_CASE,
  THICK_FIN_CASE,
  L55H09_CASE,
  ...L52E06_CASES,
  ...TN3550_CASES,
  ...MK_CASES,
  L51A15_CASE,
  ...L55H02_CASES,
  ...L54I03_CASES,
  ...R1386_CASES,
  ...L53I01_CASES,
  FALCON98_CASE,
];

/* Grit trips above Mach 3. The Langley Unitary Plan tests below fixed transition with a strip of carborundum grit
   near the nose (and the fins' leading edges), sized and placed by NASA TN D-3579 (Braslow, Hicks and Harris, 1966).
   That method is "restricted to Mach numbers up to 3". Its figure 8 shows that above that a trip fixes transition near
   itself only once the Reynolds number on its distance from the nose tip reaches a minimum that grows with Mach
   number (read off the figure: about 0.26 million at Mach 2.3, 0.37 at 2.96, 0.53 at 3.95 and 0.64 at 4.63), and that
   the grit's own roughness Reynolds number must rise from 600 to several thousand by Mach 4–4.6. These tests put
   the nose strip at 0.15 to 0.25 million (TM X-1684: No. 50 grit, 1.2 in back at 2.5 million per foot; TN D-4014:
   No. 60, 0.75 in at 3 million; TM X-1771: No. 60, 1.2 in at 2 million; TM-2005-213541: No. 35, 1.2 in at 1.5
   million), so above Mach 3 part of each body may have stayed laminar behind the strip, with less friction than the
   app's fully turbulent boundary layer. Their drag points above Mach 3 are scored as a separate case one grade lower,
   with that as the unknown; below Mach 3 the cases are unchanged. In build 354 these points read 13–16% high on the
   bodies' drag without the base (TM X-1684, TM-2005-213541), against 1–8% below Mach 3. */
const GRIT_ABOVE_M3 = [
  "arcas-short-cd-sup",
  "arcas-short-body-sup",
  "arcas-short-fins-sup",
  "tomahawk-body",
  "tomahawk-fins",
  "tomahawk-large-fins",
  "tm2005-cdfore",
  "cajun-dovap",
  "cajun-quadraloop",
  "cajun-clean",
];
for (const id of GRIT_ABOVE_M3) {
  const i = CASES.findIndex((c) => c.id === id);
  if (i < 0) throw new Error(`grit split: no case ${id}`);
  const c = CASES[i],
    lo = c.pts.filter(([M]) => M <= 3),
    hi = c.pts.filter(([M]) => M > 3);
  if (!hi.length) continue;
  const why = "whether the grit strip fixed transition above Mach 3 (TN D-3579 covers Mach 3 at most)";
  CASES.splice(
    i,
    1,
    { ...c, pts: lo, title: `${c.title} (to Mach 3)` },
    {
      ...c,
      id: `${id}-above-m3`,
      grade: Math.min(c.grade + 1, 3),
      unknown: c.unknown ? `${c.unknown}; ${why}` : why,
      title: `${c.title} (above Mach 3)`,
      pts: hi,
    },
  );
}

/* ---------- measured flights (apogee) ----------
   Rockets whose apogee was measured (barometric altimeters, GPS, integrated accelerometers or optical tracking), as
   RASAero II's author published them in the example design files that come with RASAero II (rasaero.com). Each entry
   is copied from one file: geometry, launch weight and CG, launch site, rail guides (rail), launch shoes (shoe: the
   frontal area of each, in²) or launch lugs (lug: diameter and length), wind, motor, RASAero II's prediction, and the
   measured apogee from the file's notes (where two instruments are given, the file's own average or final value).
   The files themselves aren't in this repository. Sizes in inches, weights in lb, temperatures in °F, wind in mph, site
   altitude and apogees in ft, as in the files.
   Parts after the nose, front to back: "tube" (a body tube, with its fins if it has them; RASAero's fin location is
   from the tube's aft end to the root leading edge) and "tail" (a conical transition: a fin can's shoulder or a
   boattail). RASAero "hexagonal" fins (flat with beveled leading and trailing edges) fly as the app's beveled section;
   their bevel lengths (le, te: RASAero's FX1 and FX3) go in as the app's bevel lengths, and the leading-edge radius
   (ler: RASAero's LE radius) as the app's.
   The motors' thrust curves are RASAero's own (validation/flight-motors.eng). */
const LB = 0.45359237,
  FT = 0.3048,
  MPH = 0.44704;
/* grade (CASES and FLIGHTS): how much weight a case can bear, from what its source records, not from how well the
   app does on it.
     1  everything that decides the result is recorded: the shape from a drawing, the conditions (Reynolds number or
        the day's air), the state of the surface or boundary layer, and for a flight the weight and a measured
        thrust curve; the quantity itself measured directly.
     2  one of those had to be assumed, and the assumption moves the result by several percent (unknown: which).
     3  two or more assumed, or the measurement itself is in doubt. A sanity check, not evidence for a few percent. */
const FLIGHTS = [
  {
    title: "Blister",
    grade: 2,
    unknown: "the finish",
    file: "Blister.CDX1",
    nose: {
      len: 13.0,
      shape: "ogive",
      tip: 0.125,
    },
    parts: [
      {
        t: "tube",
        len: 68.625,
        d: 3.0,
      },
      {
        t: "tail",
        len: 0.75,
        d0: 3.0,
        d1: 3.125,
      },
      {
        t: "tube",
        len: 12.25,
        d: 3.125,
        fins: {
          n: 3,
          cr: 12.25,
          ct: 3.0,
          s: 4.5,
          sw: 7.0,
          t: 0.2,
          loc: 12.375,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.5,
    },
    finish: "polished",
    noz: 1.3125,
    motor: "K1075GG",
    mfr: "AMW",
    w: 17.81,
    cg: 55.25,
    site: 2400.0,
    tF: 80.0,
    rod: 10.0,
    angle: 0.0,
    wind: 8.0,
    meas: 9026,
    how: "barometric altimeter",
    ras: 8301.0,
  },
  {
    title: "Gary Byrum, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "Byrum.CDX1",
    nose: {
      len: 13.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 71.75,
        d: 3.0,
        fins: {
          n: 3,
          cr: 11.75,
          ct: 1.875,
          s: 3.1875,
          sw: 7.875,
          t: 0.25,
          loc: 13.0,
          edge: "square",
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.0,
    motor: "J570W",
    mfr: "AT",
    w: 7.75,
    cg: 56.0,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 5732,
    how: "barometric altimeter",
    ras: 5281.0,
  },
  {
    title: "USAF TPS 2004, Team 3",
    grade: 2,
    unknown: "the finish",
    file: "CalIsp1.CDX1",
    nose: {
      len: 11.25,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 48.0,
        d: 3.1,
        fins: {
          n: 4,
          cr: 8.5,
          ct: 0.75,
          s: 3.5,
          sw: 7.18,
          t: 0.125,
          loc: 9.5,
          edge: "beveled",
          le: 0.4375,
          te: 0.25,
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.63,
    motor: "I205",
    mfr: "CTI",
    w: 3.41,
    cg: 40.0,
    site: 2302.0,
    tF: 77.0,
    rod: 10.0,
    angle: 3.0,
    wind: 0.0,
    meas: 3964,
    how: "barometric altimeter",
    ras: 3876.0,
  },
  {
    title: "USAF TPS 2004, Team 1",
    grade: 2,
    unknown: "the finish",
    file: "CalIsp2.CDX1",
    nose: {
      len: 11.25,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 48.0,
        d: 3.1,
        fins: {
          n: 4,
          cr: 8.5,
          ct: 0.75,
          s: 3.5,
          sw: 7.18,
          t: 0.125,
          loc: 9.5,
          edge: "beveled",
          le: 0.4375,
          te: 0.25,
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.63,
    motor: "I205",
    mfr: "CTI",
    w: 3.25,
    cg: 40.0,
    site: 2302.0,
    tF: 78.0,
    rod: 10.0,
    angle: 3.0,
    wind: 0.0,
    meas: 3837,
    how: "barometric altimeter",
    ras: 3948.0,
  },
  {
    title: "USAF TPS 2004, Team 2",
    grade: 2,
    unknown: "the finish",
    file: "CalIsp3.CDX1",
    nose: {
      len: 11.25,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 48.0,
        d: 3.1,
        fins: {
          n: 4,
          cr: 8.5,
          ct: 0.75,
          s: 3.5,
          sw: 7.18,
          t: 0.125,
          loc: 9.5,
          edge: "beveled",
          le: 0.4375,
          te: 0.25,
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.63,
    motor: "I205",
    mfr: "CTI",
    w: 3.4,
    cg: 40.0,
    site: 2302.0,
    tF: 76.0,
    rod: 10.0,
    angle: 3.0,
    wind: 0.0,
    meas: 3710,
    how: "barometric altimeter",
    ras: 3876.0,
  },
  {
    title: "Cal Poly Pomona 2005, Team Columbia",
    grade: 2,
    unknown: "the finish",
    file: "CalIsp4.CDX1",
    nose: {
      len: 11.25,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 48.0,
        d: 3.1,
        fins: {
          n: 4,
          cr: 8.5,
          ct: 0.75,
          s: 3.5,
          sw: 7.18,
          t: 0.125,
          loc: 9.5,
          edge: "beveled",
          le: 0.4375,
          te: 0.25,
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.63,
    motor: "I285",
    mfr: "CTI",
    w: 3.36,
    cg: 40.0,
    site: 2848.0,
    tF: 62.0,
    rod: 10.0,
    angle: 3.0,
    wind: 0.0,
    meas: 5085,
    how: "barometric altimeter",
    ras: 4847.0,
  },
  {
    title: "Cal Poly Pomona 2005, Team Discovery",
    grade: 2,
    unknown: "the finish",
    file: "CalIsp5.CDX1",
    nose: {
      len: 11.25,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 48.0,
        d: 3.1,
        fins: {
          n: 4,
          cr: 8.5,
          ct: 0.75,
          s: 3.5,
          sw: 7.18,
          t: 0.125,
          loc: 9.5,
          edge: "beveled",
          le: 0.4375,
          te: 0.25,
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.63,
    motor: "I285",
    mfr: "CTI",
    w: 3.55,
    cg: 40.0,
    site: 2848.0,
    tF: 64.0,
    rod: 10.0,
    angle: 3.0,
    wind: 0.0,
    meas: 4930,
    how: "barometric altimeter",
    ras: 4836.0,
  },
  {
    title: "Cancer Descending, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "CancerDescending.CDX1",
    nose: {
      len: 24.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 85.0,
        d: 6.0,
        fins: {
          n: 3,
          cr: 19.0,
          ct: 5.5,
          s: 9.0,
          sw: 16.0,
          t: 0.375,
          loc: 21.0,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.5,
      h: 0.5,
    },
    finish: "polished",
    noz: 0.0,
    motor: "M1297W",
    mfr: "AT",
    w: 49.84,
    cg: 74.0,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 6188,
    how: "average of two barometric altimeters",
    ras: 6328.0,
  },
  {
    title: "Don't Debate This (N5800 minimum diameter)",
    grade: 3,
    unknown: "the finish; a barometric reading at 56,000 ft, where the correction for the day's air is a guess",
    file: "DontDebateThisN5800MinDia.CDX1",
    nose: {
      len: 18.0,
      shape: "conical",
      tip: 0.05,
    },
    parts: [
      {
        t: "tube",
        len: 67.25,
        d: 3.9173,
      },
      {
        t: "tail",
        len: 0.5,
        d0: 3.9173,
        d1: 4.15,
      },
      {
        t: "tube",
        len: 12.5,
        d: 4.15,
        fins: {
          n: 3,
          cr: 12.0,
          ct: 2.25,
          s: 4.0,
          sw: 10.3,
          t: 0.189,
          loc: 12.25,
          edge: "beveled",
          le: 1.0,
          te: 1.0,
          ler: 0.025,
        },
      },
    ],
    rail: null,
    finish: "smooth",
    noz: 2.488,
    motor: "N5800-CS",
    mfr: "CTI",
    w: 48.19,
    cg: 64.69,
    site: 3750.0,
    tF: 80.0,
    rod: 10.0,
    angle: 2.0,
    wind: 5.0,
    meas: 56573,
    how: "average of two barometric altimeters",
    ras: 61982.0,
  },
  {
    title: "LOC/Precision EZI-65, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "EZI65-1.CDX1",
    nose: {
      len: 13.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 72.0,
        d: 4.0,
        fins: {
          n: 3,
          cr: 7.0,
          ct: 4.5,
          s: 4.75,
          sw: 1.25,
          t: 0.25,
          loc: 7.0,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.625,
      h: 0.469,
    },
    finish: "polished",
    noz: 0.0,
    motor: "J450ST",
    mfr: "AMW",
    w: 10.06,
    cg: 59.0,
    site: 2750.0,
    // its RASAero II file says 70 °F; the other six LDRS-26 flights, from the same site, all say 100 °F, so that is
    // taken as the day's temperature here too
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 3965,
    how: "barometric altimeter",
    ras: 4214.0,
  },
  {
    title: "Full Metal Jacket, BALLS 005",
    grade: 3,
    unknown: "the finish; an experimental motor's thrust curve",
    file: "Full Metal Jacket1.CDX1",
    nose: {
      len: 16.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 101.8125,
        d: 4.0,
      },
      {
        t: "tail",
        len: 0.2415,
        d0: 4.0,
        d1: 4.25,
      },
      {
        t: "tube",
        len: 14.2585,
        d: 4.25,
        fins: {
          n: 3,
          cr: 12.5,
          ct: 4.0,
          s: 4.4,
          sw: 8.5,
          t: 0.125,
          loc: 13.5,
          edge: "beveled",
          le: 0.25,
          te: 0.125,
        },
      },
    ],
    rail: null,
    finish: "polished",
    noz: 2.5,
    motor: "O10000",
    mfr: "Hist",
    w: 70.0,
    cg: 86.0,
    site: 3933.0,
    tF: 80.0,
    rod: 12.0,
    angle: 0.0,
    wind: 0.0,
    meas: 37981,
    how: "optical tracking",
    ras: 38772.0,
  },
  {
    title: "Full Metal Jacket, Black Rock 6",
    grade: 3,
    unknown: "the finish; an experimental motor's thrust curve",
    file: "Full Metal Jacket2.CDX1",
    nose: {
      len: 5.75,
      shape: "conical",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 103.3125,
        d: 4.0,
      },
      {
        t: "tail",
        len: 0.2415,
        d0: 4.0,
        d1: 4.25,
      },
      {
        t: "tube",
        len: 14.2585,
        d: 4.25,
        fins: {
          n: 3,
          cr: 12.5,
          ct: 4.0,
          s: 4.4,
          sw: 8.5,
          t: 0.125,
          loc: 13.5,
          edge: "beveled",
          le: 0.25,
          te: 0.125,
        },
      },
    ],
    rail: null,
    finish: "polished",
    noz: 2.5,
    motor: "O10000",
    mfr: "Hist",
    w: 65.0,
    cg: 85.0,
    site: 3933.0,
    tF: 80.0,
    rod: 12.0,
    angle: 0.0,
    wind: 0.0,
    meas: 30038,
    how: "optical tracking",
    ras: 32548.0,
  },
  {
    title: "Gibb, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "Gibb.CDX1",
    nose: {
      len: 13.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 57.75,
        d: 3.0,
        fins: {
          n: 4,
          cr: 5.5625,
          ct: 2.375,
          s: 3.75,
          sw: 3.0,
          t: 0.093,
          loc: 8.75,
          edge: "rounded",
        },
      },
    ],
    rail: null,
    shoe: 0.075,
    finish: "polished",
    noz: 0.0,
    motor: "I284W",
    mfr: "AT",
    w: 6.16,
    cg: 50.5,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 3913,
    how: "barometric altimeter",
    ras: 4205.0,
  },
  {
    title: "Ion Drive, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "IonDrive.CDX1",
    nose: {
      len: 19.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 49.5,
        d: 4.0,
        fins: {
          n: 3,
          cr: 9.5,
          ct: 2.0625,
          s: 4.375,
          sw: 7.0,
          t: 0.093,
          loc: 12.25,
          edge: "beveled",
          le: 0.75,
          te: 0.5,
        },
      },
      {
        t: "tail",
        len: 1.5,
        d0: 4.0,
        d1: 2.5,
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.0,
    motor: "K550W",
    mfr: "AT",
    w: 11.37,
    cg: 39.5,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 8027,
    how: "average of two barometric altimeters",
    ras: 8642.0,
  },
  {
    title: "Kinsel A-601 (P4935)",
    grade: 3,
    unknown: "the finish; an experimental motor's thrust curve",
    file: "Kinsel_P4935_A-601_Rocket.CDX1",
    nose: {
      len: 35.0,
      shape: "ogive",
      tip: 0.03,
    },
    parts: [
      {
        t: "tube",
        len: 114.0,
        d: 6.125,
      },
      {
        t: "tail",
        len: 0.5,
        d0: 6.125,
        d1: 6.5,
      },
      {
        t: "tube",
        len: 19.5,
        d: 6.5,
        fins: {
          n: 4,
          cr: 17.0,
          ct: 6.0,
          s: 7.0,
          sw: 9.5,
          t: 0.25,
          loc: 20.0,
          edge: "beveled",
          le: 0.125,
          te: 0.125,
          ler: 0.015,
        },
      },
    ],
    rail: {
      d: 0.75,
      h: 0.75,
    },
    finish: "smooth",
    noz: 3.09,
    motor: "P4935",
    mfr: "LR-EX",
    w: 154.46,
    cg: 113.2,
    site: 3933.0,
    tF: 80.0,
    rod: 14.0,
    angle: 0.0,
    wind: 0.0,
    meas: 42771,
    how: "GPS",
    ras: 41098.0,
  },
  {
    // a 1992 rec.models.rockets FAQ gives the track's error as 11.7%, over the 10% Tripoli allows
    title: "Kline-Rogers L500 rocket, USXRL-89",
    grade: 3,
    noRange: true,
    unknown: "the finish; an experimental motor's thrust curve; the optical track's error was 11.7%",
    file: "L500Roc.CDX1",
    nose: {
      len: 10.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 52.0,
        d: 2.26,
        fins: {
          n: 3,
          cr: 11.0,
          ct: 0.0,
          s: 5.0,
          sw: 9.798,
          t: 0.125,
          loc: 12.0,
          edge: "beveled",
          le: 0.66,
          te: 0.3,
        },
      },
    ],
    rail: null,
    finish: "polished",
    noz: 1.0,
    motor: "L500",
    mfr: "Hist",
    w: 8.5,
    cg: 42.6,
    site: 2848.0,
    tF: 80.0,
    rod: 8.0,
    angle: 0.0,
    wind: 0.0,
    meas: 24771,
    how: "optical tracking",
    ras: 26509.0,
  },
  {
    title: "Proteus 6 (P9381)",
    grade: 3,
    unknown: "the finish; an experimental motor's thrust curve; the apogee is an accelerometer integrated twice",
    file: "Proteus6.CDX1",
    nose: {
      len: 28.5,
      shape: "conical",
      tip: 0.25,
    },
    parts: [
      {
        t: "tube",
        len: 141.5,
        d: 6.0,
        fins: {
          n: 3,
          cr: 10.1,
          ct: 3.05,
          s: 9.0,
          sw: 7.05,
          t: 0.1875,
          loc: 14.0,
          edge: "beveled",
          le: 2.0,
          te: 1.0,
        },
      },
      {
        t: "tail",
        len: 1.0,
        d0: 6.0,
        d1: 5.0,
      },
    ],
    rail: {
      d: 1.5,
      h: 0.7,
    },
    finish: "polished",
    noz: 4.8,
    motor: "P9381",
    mfr: "LR-EX",
    w: 186.7,
    cg: 111.0,
    site: 3933.0,
    tF: 80.0,
    rod: 18.0,
    angle: 2.0,
    wind: 0.0,
    meas: 85067,
    how: "integrated accelerometers",
    ras: 81499.0,
  },
  {
    title: "Qu8k (Q18000)",
    grade: 3,
    unknown:
      "the finish; the thrust curve is the pre-flight prediction; the apogee is an accelerometer integrated twice with no zero correction",
    file: "Qu8k.CDX1",
    nose: {
      len: 42.0,
      shape: "conical",
      tip: 0.0125,
    },
    parts: [
      {
        t: "tube",
        len: 100.0,
        d: 8.0,
      },
      {
        t: "tail",
        len: 0.75,
        d0: 8.0,
        d1: 8.375,
      },
      {
        t: "tube",
        len: 23.25,
        d: 8.375,
        fins: {
          n: 4,
          cr: 22.0,
          ct: 5.0,
          s: 7.5,
          sw: 14.0,
          t: 0.25,
          loc: 23.0,
          edge: "beveled",
          le: 0.75,
          te: 0.6,
          ler: 0.02,
        },
      },
      {
        t: "tail",
        len: 1.1,
        d0: 8.375,
        d1: 6.7,
      },
    ],
    // RASAero II's file carries a 1.021 in rail guide; the rocket flew from a tower with none (the flight report:
    // "most pads require use of a launch lug or rail guide ... the desire to keep drag low ... drove me to make my
    // own launch tower"), so it is flown without
    finish: "smooth",
    noz: 6.0,
    motor: "Q18000",
    mfr: "DEAP-EX",
    w: 314.5,
    cg: 110.0,
    site: 3750.0,
    tF: 80.0,
    rod: 16.0,
    angle: 2.0,
    wind: 0.0,
    meas: 121478,
    how: "integrated accelerometer",
    ras: 119684.0,
  },
  {
    title: "Rabia, short fin can",
    grade: 2,
    unknown: "the finish",
    file: "Rabia-ShortFinCan.CDX1",
    nose: {
      len: 13.25,
      shape: "conical",
      tip: 0.031,
    },
    parts: [
      {
        t: "tube",
        len: 71.5,
        d: 3.126,
      },
      {
        t: "tail",
        len: 1.0,
        d0: 3.126,
        d1: 3.19,
      },
      {
        t: "tube",
        len: 11.5,
        d: 3.19,
        fins: {
          n: 3,
          cr: 10.5,
          ct: 0.0,
          s: 4.25,
          sw: 9.625,
          t: 0.1875,
          loc: 11.5,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.5,
    },
    finish: "polished",
    noz: 1.187,
    motor: "L730",
    mfr: "CTI",
    w: 17.68,
    cg: 51.75,
    site: 3400.0,
    tF: 85.0,
    rod: 10.0,
    angle: 0.0,
    wind: 14.0,
    meas: 10584,
    how: "barometric altimeter",
    ras: 10225.0,
  },
  {
    title: "Rabia",
    grade: 2,
    unknown: "the finish",
    file: "Rabia.CDX1",
    nose: {
      len: 14.75,
      shape: "conical",
      tip: 0.031,
    },
    parts: [
      {
        t: "tube",
        len: 83.0,
        d: 3.0,
      },
      {
        t: "tail",
        len: 0.75,
        d0: 3.0,
        d1: 3.125,
      },
      {
        t: "tube",
        len: 13.25,
        d: 3.125,
        fins: {
          n: 3,
          cr: 12.375,
          ct: 0.0,
          s: 4.25,
          sw: 11.25,
          t: 0.188,
          loc: 13.75,
          edge: "rounded",
        },
      },
    ],
    rail: null,
    shoe: 0.15,
    finish: "polished",
    noz: 1.188,
    motor: "L1080BB",
    mfr: "AMW",
    w: 18.44,
    cg: 61.5,
    site: 2400.0,
    tF: 80.0,
    rod: 10.0,
    angle: 0.0,
    wind: 8.0,
    meas: 12745,
    how: "barometric altimeter",
    ras: 12197.0,
  },
  {
    title: "Raven, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "Raven.CDX1",
    nose: {
      len: 8.5,
      shape: "vonkarman",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 65.0,
        d: 1.75,
        fins: {
          n: 3,
          cr: 7.5,
          ct: 0.0,
          s: 2.375,
          sw: 6.0,
          t: 0.125,
          loc: 9.370003,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.3438,
    },
    finish: "polished",
    noz: 0.0,
    motor: "J570W",
    mfr: "AT",
    w: 5.44,
    cg: 54.9,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 8815,
    how: "barometric altimeter",
    ras: 9332.0,
  },
  {
    title: "Thunder and Lightning, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "Thunder&Lightning.CDX1",
    nose: {
      len: 15.25,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 60.5,
        d: 3.1,
        fins: {
          n: 3,
          cr: 11.43,
          ct: 0.0,
          s: 4.0,
          sw: 8.75,
          t: 0.0625,
          loc: 13.5,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.5,
      h: 0.5,
    },
    finish: "polished",
    noz: 0.0,
    motor: "I284W",
    mfr: "AT",
    w: 6.17,
    cg: 51.5,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 3577,
    how: "barometric altimeter",
    ras: 3989.0,
  },
  {
    title: "Torrent",
    grade: 2,
    unknown: "the finish",
    file: "Torrent.CDX1",
    nose: {
      len: 20.0,
      shape: "conical",
      tip: 0.031,
    },
    parts: [
      {
        t: "tube",
        len: 82.5,
        d: 4.0,
      },
      {
        t: "tail",
        len: 0.05,
        d0: 4.0,
        d1: 4.125,
      },
      {
        t: "tube",
        len: 6.95,
        d: 4.125,
        fins: {
          n: 3,
          cr: 8.25,
          ct: 3.25,
          s: 5.0,
          sw: 5.0,
          t: 0.125,
          loc: 9.5,
          edge: "rounded",
        },
      },
    ],
    rail: {
      d: 0.375,
      h: 0.5,
    },
    finish: "polished",
    noz: 1.625,
    motor: "M1850GG",
    mfr: "AMW",
    w: 29.13,
    cg: 66.5,
    site: 2400.0,
    tF: 80.0,
    rod: 10.0,
    angle: 0.0,
    wind: 10.0,
    meas: 12807,
    how: "barometric altimeter",
    ras: 13717.0,
  },
  /* Six flights whose RASAero files came only in RASAero I's format (.alx1, in RASAero II's Examples folder), opened
     in RASAero II (which reads them), saved as .CDX1 and flown there for its prediction. The measured apogee is from
     each file's notes. Four of the files give no CG (RASAero I's flights don't use one, but RASAero II won't fly
     without one): there the CG is set 1.5 calibers ahead of the CP RASAero II draws (Mach 0). Neither RASAero II's
     apogee nor the app's moves with it (all four flew in still air: a caliber either way changes the app's by under
     0.1%). Launch lugs are 1 in long, RASAero II's default. The Aerotech J125
     ("Historical", single-use) in RASAero's motor list carries 1.6 g of propellant, so RASAero (I and II) flew those
     rockets with almost no loss of weight: its predictions for them are low for that reason. The app flies them on
     the same thrust curve with the propellant and loaded weight of the other J125 record in that list (Aerotech,
     same size): see validation/flight-motors.eng. The four 1988–89 flights (optical tracking, the old single-use
     motors) are compared but left out of the app's ± (noRange: validation/flights.js --accuracy): the two
     Laser/LOC-2.1 flights, one design on one motor, were measured 18% apart. The 1989 L500 flight is left out
     too: its track's error was 11.7%. */
  {
    // Ray Kinsel, 13 June 2008 (the day and site of "Rabia, short fin can"); data from the builder. The file puts the
    // fins' leading edge 88 in from the tip, 17.75 in ahead of its 8.25 in fin can (whose length is the fins' root
    // chord); RASAero II reads it so, and so it is flown here (with them on the can instead, the app's apogee is 0.2%
    // lower). Its CG (48.38 in) is the file's.
    title: "Hubbub, short fin can",
    grade: 2,
    unknown: "the finish",
    file: "Hubbub.alx1",
    nose: {
      len: 16.75,
      shape: "ogive",
      tip: 0.063,
    },
    parts: [
      {
        t: "tube",
        len: 89.0,
        d: 4.024,
        fins: {
          n: 3,
          cr: 8.25,
          ct: 3.25,
          s: 5.0,
          sw: 5.0,
          t: 0.125,
          loc: 17.75,
          edge: "rounded",
        },
      },
      {
        t: "tail",
        len: 0.125,
        d0: 4.024,
        d1: 4.149,
      },
      {
        t: "tube",
        len: 8.125,
        d: 4.149,
      },
    ],
    rail: {
      d: 0.375,
      h: 0.5,
    },
    finish: "polished",
    noz: 1.25,
    motor: "L1080BB",
    mfr: "AMW",
    w: 22.61,
    cg: 48.38,
    site: 3400.0,
    tF: 85.0,
    rod: 10.0,
    angle: 0.0,
    wind: 14.0,
    meas: 10750,
    how: "barometric altimeter",
    ras: 10646.0,
  },
  {
    // Tim Brown, Lucerne Dry Lake, Octoberfest 1988
    title: "LOC/Precision Laser/LOC-2.1 (J125), Tim Brown",
    grade: 3,
    noRange: true,
    unknown: "the finish; a 1980s single-use motor's thrust curve, and its weights (RASAero's are wrong)",
    file: "LOC2P1-1.alx1",
    nose: {
      len: 10.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 34.0,
        d: 2.26,
        fins: {
          n: 3,
          cr: 8.8175,
          ct: 0.0,
          s: 3.109,
          sw: 6.6875,
          t: 0.0938,
          loc: 9.3175,
          edge: "beveled",
        },
      },
    ],
    rail: null,
    lug: {
      d: 0.375,
      len: 1.0,
    },
    finish: "polished",
    noz: 0.5,
    motor: "J125",
    mfr: "Hist",
    w: 4.5,
    cg: 30.29,
    site: 2848.0,
    tF: 80.0,
    rod: 8.0,
    angle: 0.0,
    wind: 0.0,
    meas: 15818,
    how: "optical tracking",
    ras: 14916.0,
  },
  {
    // Bill Barber, the same launch and rocket design as Tim Brown's, half a pound heavier
    title: "LOC/Precision Laser/LOC-2.1 (J125), Bill Barber",
    grade: 3,
    noRange: true,
    unknown: "the finish; a 1980s single-use motor's thrust curve, and its weights (RASAero's are wrong)",
    file: "LOC2P1-2.alx1",
    nose: {
      len: 10.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 34.0,
        d: 2.26,
        fins: {
          n: 3,
          cr: 8.8175,
          ct: 0.0,
          s: 3.109,
          sw: 6.6875,
          t: 0.0938,
          loc: 9.3175,
          edge: "beveled",
        },
      },
    ],
    rail: null,
    lug: {
      d: 0.375,
      len: 1.0,
    },
    finish: "polished",
    noz: 0.5,
    motor: "J125",
    mfr: "Hist",
    w: 5.0,
    cg: 30.29,
    site: 2848.0,
    tF: 80.0,
    rod: 8.0,
    angle: 0.0,
    wind: 0.0,
    meas: 13219,
    how: "optical tracking",
    ras: 14627.0,
  },
  {
    // Brad McGarvey, LDRS-26, Jean Dry Lake (the day and site of Raven and Gary Byrum's flight)
    title: "Brad McGarvey, LDRS-26",
    grade: 2,
    unknown: "the finish",
    file: "McGarvey.alx1",
    nose: {
      len: 13.0,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 54.5,
        d: 3.0,
        fins: {
          n: 3,
          cr: 8.75,
          ct: 2.0,
          s: 4.0,
          sw: 6.25,
          t: 0.0625,
          loc: 10.5,
          edge: "square",
        },
      },
    ],
    rail: null,
    shoe: 0.075,
    finish: "polished",
    noz: 0.0,
    motor: "J350W-L",
    mfr: "AT",
    w: 6.53,
    cg: 48.37,
    site: 2750.0,
    tF: 100.0,
    rod: 10.0,
    angle: 0.0,
    wind: 0.0,
    meas: 4246,
    how: "barometric altimeter",
    ras: 4737.0,
  },
  {
    // Kelly Badger; a different EZI-65 from the LDRS-26 one (a longer nose, a shorter tube)
    title: "LOC/Precision EZI-65 (J100), Kelly Badger",
    grade: 3,
    noRange: true,
    unknown: "the finish; a 1980s single-use motor's thrust curve",
    file: "EZI65Hist-1.alx1",
    nose: {
      len: 16.5,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 42.5,
        d: 3.998,
        fins: {
          n: 3,
          cr: 5.5625,
          ct: 3.75,
          s: 5.0,
          sw: 0.5938,
          t: 0.125,
          loc: 5.5625,
          edge: "beveled",
        },
      },
    ],
    rail: null,
    lug: {
      d: 0.6,
      len: 1.0,
    },
    finish: "polished",
    noz: 0.4,
    motor: "J100",
    mfr: "Hist",
    w: 4.9,
    cg: 40.88,
    site: 2848.0,
    tF: 70.0,
    rod: 8.0,
    angle: 0.0,
    wind: 0.0,
    meas: 5671,
    how: "optical tracking",
    ras: 6474.0,
  },
  {
    // Mike Keller, Lucerne Dry Lake, 1989; the same rocket design as Kelly Badger's
    title: "LOC/Precision EZI-65 (J125), Mike Keller",
    grade: 3,
    noRange: true,
    unknown: "the finish; a 1980s single-use motor's thrust curve, and its weights (RASAero's are wrong)",
    file: "EZI65Hist-2.alx1",
    nose: {
      len: 16.5,
      shape: "ogive",
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 42.5,
        d: 3.998,
        fins: {
          n: 3,
          cr: 5.5625,
          ct: 3.75,
          s: 5.0,
          sw: 0.5938,
          t: 0.125,
          loc: 5.5625,
          edge: "beveled",
        },
      },
    ],
    rail: null,
    lug: {
      d: 0.6,
      len: 1.0,
    },
    finish: "polished",
    noz: 0.4,
    motor: "J125",
    mfr: "Hist",
    w: 7.5,
    cg: 40.88,
    site: 2848.0,
    tF: 80.0,
    rod: 8.0,
    angle: 0.0,
    wind: 0.0,
    meas: 8068,
    how: "optical tracking",
    ras: 7437.0,
  },
  /* Falcon 98 (Colleen Sweeny), Black Rock, 19 September 2026: a 4.01 in minimum-diameter rocket on an AeroTech
     N1000W, flown from a tower (no rail guides). From the builder's flight report (absurdrealities.com, "Falcon 98 —
     September 19, 2026", Rocket Flight Log 1.51.4) and her posts in the Rocketry Forum thread "Blue Raven Data and
     Tilt Angles -vs- Angle of Attack" (Nov 2026): 89.5 in long, an LV-Haack nose 23.25 in long; four fins, root 10.5,
     tip 2.25, span 4 1/16, sweep 8.98 in, measured off the fins: a 0.180 in plate beveled over 5/8 in (square to
     each edge) down to 1/8 in at the edge, the leading edge rounded, the trailing edge a blunt 1/8 in flat. The app
     has no bevel ending in a flat, so the fins go in as what meets the air at the edges: 1/8 in thick, a rounded
     (half-round) leading edge and a square trailing edge; the 2.5° bevels that thin the plate to that are left out.
     Weight 41.70 lb with the motor, CG 62.6 in (the report); nozzle exit 1.75 in. Pad 3,916 ft; the air at the pad
     79 °F by the day's balloon soundings (Reno, Elko, Medford). The tower leaned about 5° (the Blue Raven's first
     motion was 5.4° off the pad's gravity, and a 5° launch gives the 10,500 ft the rocket was downrange at apogee).
     Apogee 43,610 ft above the pad by GPS (28 satellites, about ±50 ft). The finish (painted fiberglass) is entered
     as smooth paint. RASAero II's prediction is its author's run on the stock N1000W at a 4,000 ft, 75 °F site,
     vertical, with the fins as 1/8 in square slabs (41,313 ft; as 0.180 in rounded fins, 45,600 ft): Chuck Rogers in
     the same thread, with his .CDX1 files. The coast drag the flight's accelerometer measured is check case
     falcon98-coast, and it is 20–26% above the app's from Mach 1 to 1.5: the apogee here agrees only because
     RASAero's N1000W curve (14,138 N·s, as ThrustCurve's) is about 8% under the 15,417 N·s the report rebuilds from
     the same accelerometer (thrust = mass × acceleration + the coast's drag less the base the exhaust fills). */
  {
    title: "Falcon 98 (N1000W)",
    grade: 2,
    unknown: "the finish",
    file: "Falcon98_cm_reduced thickness square fins N1000W.CDX1",
    nose: {
      len: 23.25,
      shape: "haack",
      param: 1 / 3,
      tip: 0.0,
    },
    parts: [
      {
        t: "tube",
        len: 66.25,
        d: 4.01,
        fins: FALCON98_FINS,
      },
    ],
    finish: "smooth",
    noz: 1.75,
    motor: "N1000W",
    mfr: "AT",
    w: 41.7,
    cg: 62.6,
    site: 3916.0,
    tF: 79.0,
    rod: 6.0,
    angle: 5.0,
    wind: 0.0,
    meas: 43610,
    how: "GPS",
    ras: 41313.0,
  },
];

/* ---------- weighed and logged flights (apogee and drag in the coast) ----------
   Ordinary hobby rockets flown for Harvey Mudd College's rocketry course (E178, Prof. Erik Spjut), which publishes
   each rocket's design, its weight and CG without a motor, and every flight's motor, air temperature, wind and
   recorder files: https://pages.hmc.edu/spjut/AdvRoc/FlightData.md.html. Nothing from those files is in this
   repository: each entry is the rocket's outline as its design file gives it, the page's weight, CG and conditions,
   and two figures worked out here from the flight's data-logger file:
     baro   the barometer's apogee above the pad, as an altimeter reads it (standard atmosphere), ft;
     cd     [Mach, drag coefficient on the body's cross-section]: the drag the logger's accelerometer read in the
            coast, where it reads the drag deceleration directly, whatever the motor did. Fitted through zero against
            dynamic pressure below Mach 0.8, with the sensor's zero taken just before apogee and the speed from the
            accelerometer itself, for the weighed rocket less its propellant.
   Only flights that pass two checks are here: the launch weight the boost implies with the motor's rated impulse is
   within 12% of the weighed rocket, and the height the accelerometer makes of the climb is within 8% of the
   barometer's. Site: Lucerne Dry Lake, California; "site" is the pad's pressure altitude from the logger.
   The design files have a polished finish and no rail buttons or launch lug; what the rockets really had isn't
   recorded, so validation/logged-flights.js flies each both as filed and with regular paint and a pair of 1010 rail
   buttons. Rail length and angle aren't recorded either: 6 ft and vertical are assumed. Units as for FLIGHTS;
   dry (g) and cgDry (in from the nose tip) are without a motor. The motors are the app's own (name, maker). */
const MINI_DX3 = {
    nose: { len: 6.5, shape: "ogive", tip: 0 },
    parts: [
      { t: "tube", len: 8.0, d: 1.61 },
      {
        t: "tube",
        len: 22.0,
        d: 1.61,
        fins: { n: 3, cr: 5.403, ct: 1.504, s: 1.689, sw: 2.924, t: 0.092, loc: 5.703, edge: "square" },
      },
    ],
    dry: 333.55,
    cgDry: 19.0,
  },
  VULCANITE_FINS = { n: 3, cr: 4.5, ct: 1.5, s: 3.25, sw: 2.25, t: 0.125, loc: 5.0, edge: "square" },
  VULCANITE = {
    nose: { len: 9.5, shape: "ogive", tip: 0 },
    parts: [
      { t: "tube", len: 10.0, d: 2.299 },
      { t: "tube", len: 34.0, d: 2.299, fins: VULCANITE_FINS },
    ],
    dry: 802.0,
    cgDry: 30.5,
  },
  DD_VULCANITE = {
    nose: { len: 9.5, shape: "ogive", tip: 0 },
    parts: [
      { t: "tube", len: 16.25, d: 2.26 },
      { t: "tube", len: 34.0, d: 2.26, fins: VULCANITE_FINS },
    ],
    dry: 1055.2,
    cgDry: 30.5,
  };
const LOGGED = [
  {
    title: "Madcow Mini DX3, F67W, 15 Nov 2019 flight 1",
    ...MINI_DX3,
    motor: "F67W",
    mfr: "AeroTech",
    site: 2609,
    tF: 45,
    wind: 2,
    baro: 1730,
    cd: [0.25, 0.717],
  },
  {
    title: "Madcow Mini DX3, F67W, 15 Nov 2019 flight 3",
    ...MINI_DX3,
    motor: "F67W",
    mfr: "AeroTech",
    site: 2615,
    tF: 57,
    wind: 0,
    baro: 1597,
    cd: [0.2, 0.774],
  },
  {
    title: "Madcow Mini DX3, F67W, 15 Nov 2019 flight 5",
    ...MINI_DX3,
    motor: "F67W",
    mfr: "AeroTech",
    site: 2620,
    tF: 65,
    wind: 1,
    baro: 1723,
    cd: [0.25, 0.765],
  },
  {
    title: "Madcow Mini DX3, G79W, 5 Feb 2021",
    ...MINI_DX3,
    motor: "G79W/L",
    mfr: "AeroTech",
    site: 2567,
    tF: 40,
    wind: 1,
    baro: 3010,
    cd: [0.35, 0.664],
  },
  {
    title: "Madcow Mini DX3, H128W, 10 Apr 2021",
    ...MINI_DX3,
    motor: "H128W",
    mfr: "AeroTech",
    site: 2804,
    tF: 65,
    wind: 10,
    baro: 4095,
    cd: [0.4, 0.717],
  },
  {
    title: "LOC Vulcanite, G78G, 5 Feb 2021",
    ...VULCANITE,
    motor: "G78G/L",
    mfr: "AeroTech",
    site: 2593,
    tF: 48,
    wind: 1,
    baro: 1381,
    cd: [0.2, 0.663],
  },
  {
    title: "LOC Dual Deploy Vulcanite, I140W, 11 Feb 2023",
    ...DD_VULCANITE,
    motor: "HP-I140W",
    mfr: "AeroTech",
    site: 2943,
    tF: 64,
    wind: 1,
    baro: 3804,
    cd: [0.3, 0.703],
  },
].map((f) => ({ ...f, rod: 6, angle: 0, how: "barometric altimeter" }));

/**
 * A measured flight's rocket as an OpenRocket design: the nose, the parts in order, rail buttons on the longest tube,
 * and the stage's mass and CG set so the loaded rocket matches the file's launch weight and CG (the motor's own mass
 * and CG, flush with the rocket's aft end, are taken off).
 * @param {object} f one of FLIGHTS
 * @param {{totalMass:number, len:number}} motor the motor (kg, m)
 * @returns {string} XML
 */
function flightOrk(f, motor) {
  const len = (f.nose.len + f.parts.reduce((s, p) => s + p.len, 0)) * IN,
    W = f.w * LB,
    dry = W - motor.totalMass,
    xm = len - motor.len / 2,
    cgDry = (W * f.cg * IN - motor.totalMass * xm) / dry,
    m = '<material type="bulk" density="1000">Fiberglass</material>',
    fin = `<finish>${f.finish}</finish>${m}`,
    shape = f.nose.shape === "vonkarman" ? "haack" : f.nose.shape,
    param = f.nose.param ?? (f.nose.shape === "ogive" ? 1 : 0),
    tubes = f.parts.filter((p) => p.t === "tube"),
    railOn = tubes.reduce((a, b) => (b.len > a.len ? b : a)),
    lastTube = tubes[tubes.length - 1],
    tailAfter = f.parts.slice(f.parts.indexOf(lastTube) + 1).reduce((s, p) => s + p.len, 0);
  const part = (p, i) => {
    if (p.t === "tail")
      return `<transition><name>t${i}</name>${fin}<length>${p.len * IN}</length><thickness>0.002</thickness><shape>conical</shape><shapeclipped>false</shapeclipped><shapeparameter>0</shapeparameter><foreradius>${(p.d0 / 2) * IN}</foreradius><aftradius>${(p.d1 / 2) * IN}</aftradius><foreshoulderradius>0</foreshoulderradius><foreshoulderlength>0</foreshoulderlength><foreshoulderthickness>0</foreshoulderthickness><foreshouldercapped>false</foreshouldercapped><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></transition>`;
    const F = p.fins,
      fins = F
        ? `<trapezoidfinset><name>fins</name><axialoffset method="bottom">${-(F.loc - F.cr) * IN}</axialoffset>${fin}<fincount>${F.n}</fincount><rotation>0</rotation><thickness>${F.t * IN}</thickness><crosssection>${F.edge}</crosssection>${F.teEdge ? `<prfltrailingedge>${F.teEdge}</prfltrailingedge>` : ""}<cant>0</cant>${F.le > 0 || F.te > 0 ? `<prflbevelle>${(F.le || 0) * IN}</prflbevelle><prflbevelte>${(F.te || 0) * IN}</prflbevelte>` : ""}${F.ler > 0 ? `<prflleradius>${F.ler * IN}</prflleradius>` : ""}<rootchord>${F.cr * IN}</rootchord><tipchord>${F.ct * IN}</tipchord><sweeplength>${F.sw * IN}</sweeplength><height>${F.s * IN}</height></trapezoidfinset>`
        : "",
      rail =
        f.rail && p === railOn
          ? `<railbutton><name>buttons</name><axialoffset method="bottom">${-0.05 - 0.5 * p.len * IN}</axialoffset><outerdiameter>${f.rail.d * IN}</outerdiameter><innerdiameter>${0.6 * f.rail.d * IN}</innerdiameter><height>${f.rail.h * IN}</height><instancecount>2</instancecount><instanceseparation>${0.5 * p.len * IN}</instanceseparation></railbutton>`
          : "",
      // RASAero's launch shoes (a frontal area each, in²), as the app's reader of its files takes them: two blunt boxes
      // of that frontal area, a quarter and three quarters of the way along the tube
      shoeAt = (at) => {
        const a = Math.sqrt(f.shoe) * IN;
        return `<masscomponent><name>Launch shoe</name><axialoffset method="top">${at * p.len * IN}</axialoffset><packedlength>${a}</packedlength><packedradius>${a / 2}</packedradius><radialposition>0</radialposition><radialdirection>0</radialdirection><mass>0</mass><masscomponenttype>masscomponent</masscomponenttype><prflbump>long</prflbump><prflbumpw>${a}</prflbumpw><prflbumph>${a}</prflbumph></masscomponent>`;
      },
      shoes = f.shoe > 0 && p === railOn ? shoeAt(0.25) + shoeAt(0.75) : "",
      // RASAero's launch lug (two of them, as it models every guide), placed as the app's reader of its files puts them
      lugs =
        f.lug && p === railOn
          ? `<launchlug><name>Launch lugs</name><axialoffset method="bottom">${-Math.min(0.05, 0.25 * p.len * IN)}</axialoffset>${fin}<radius>${(f.lug.d / 2) * IN}</radius><thickness>0.0005</thickness><length>${f.lug.len * IN}</length><instancecount>2</instancecount><instanceseparation>${0.5 * p.len * IN}</instanceseparation></launchlug>`
          : "",
      mount =
        p === lastTube
          ? `<motormount><ignitionevent>automatic</ignitionevent><ignitiondelay>0</ignitiondelay><overhang>${tailAfter * IN}</overhang></motormount>`
          : "";
    return `<bodytube><name>b${i}</name>${fin}<length>${p.len * IN}</length><thickness>0.002</thickness><radius>${(p.d / 2) * IN}</radius>${mount}<subcomponents>${fins}${rail}${shoes}${lugs}</subcomponents></bodytube>`;
  };
  return `<?xml version='1.0' encoding='utf-8'?>
<openrocket version="1.9" creator="validation"><rocket><name>${f.title}</name>
<motorconfiguration configid="c" default="true"><stage number="0" active="true"/></motorconfiguration>
<referencetype>maximum</referencetype><subcomponents><stage><name>Stage</name>
<overridemass>${dry}</overridemass><overridesubcomponentsmass>true</overridesubcomponentsmass>
<overridecg>${cgDry}</overridecg><overridesubcomponentscg>true</overridesubcomponentscg><subcomponents>
<nosecone><name>nose</name>${fin}<length>${f.nose.len * IN}</length><thickness>0.002</thickness><shape>${shape}</shape><shapeclipped>false</shapeclipped><shapeparameter>${param}</shapeparameter><aftradius>${((f.nose.d || f.parts[0].d) / 2) * IN}</aftradius><aftshoulderradius>0</aftshoulderradius><aftshoulderlength>0</aftshoulderlength><aftshoulderthickness>0</aftshoulderthickness><aftshouldercapped>false</aftshouldercapped></nosecone>
${f.parts.map(part).join("\n")}
</subcomponents></stage></subcomponents></rocket></openrocket>`;
}

/**
 * Qu8k's flight recorder (Derek Deville, Black Rock, 30 September 2011): the R-DAS's axial accelerometer, 200 Hz in
 * 0.1 g steps, averaged over quarter seconds from liftoff to 40 s, in g. From the recorder file and the flight
 * report on the builder's page (ddeville.com, Qu8k). The reading is the thrust less the drag over the mass; in the
 * coast it is the drag alone.
 *   zero: what the sensor reads with nothing acting on it. It read 1.1 g on the pad and averages +0.07 g from 60 to
 *     88 s, above 100,000 ft, where the drag is under 0.01 g.
 *   burnoutLb: the rocket weighed right after the flight (the report's table of weights).
 *   from, to: the seconds of the coast used: after the motor's tail-off, and while the drag is over 0.5 g.
 * Not a clean drag measurement: the motor's forward closure held a 6 in by 4 in grain of tracking smoke (the flight
 * report, on the motor), which burned through the coast and vented through the nozzle into the base. Gas bled into
 * a base raises the pressure there, more so as the air thins, so the drag measured is below the airframe's own.
 */
const QU8K_COAST = {
  title: "Qu8k (Q18000)",
  dt: 0.25,
  zero: 0.07,
  burnoutLb: 154.5,
  from: 13.5,
  to: 26,
  acc: [
    12.422, 10.34, 9.818, 9.74, 9.572, 9.462, 9.53, 9.588, 9.564, 9.726, 9.816, 10.036, 10.294, 10.488, 10.3, 10.342,
    10.342, 10.468, 10.54, 10.46, 10.572, 10.632, 10.78, 10.964, 11.162, 11.254, 11.502, 11.816, 12.056, 12.32, 12.612,
    13.214, 13.662, 13.73, 13.4, 12.682, 11.662, 10.354, 9.008, 6.924, 4.806, 2.472, 0.54, -0.694, -1.474, -2.048,
    -2.23, -2.58, -2.698, -2.552, -2.522, -2.488, -2.464, -2.592, -2.782, -2.602, -2.468, -2.366, -2.246, -2.178, -2.05,
    -1.94, -1.942, -1.844, -1.754, -1.67, -1.596, -1.548, -1.446, -1.416, -1.354, -1.32, -1.272, -1.188, -1.136, -1.07,
    -1.038, -0.97, -0.922, -0.912, -0.89, -0.844, -0.818, -0.8, -0.728, -0.764, -0.7, -0.652, -0.654, -0.628, -0.578,
    -0.52, -0.494, -0.488, -0.484, -0.45, -0.442, -0.422, -0.394, -0.394, -0.374, -0.38, -0.37, -0.358, -0.344, -0.324,
    -0.31, -0.302, -0.28, -0.264, -0.252, -0.236, -0.234, -0.26, -0.238, -0.176, -0.194, -0.15, -0.154, -0.13, -0.104,
    -0.128, -0.152, -0.138, -0.112, -0.12, -0.106, -0.076, -0.064, -0.078, -0.076, -0.068, -0.06, -0.064, -0.036, -0.04,
    -0.052, -0.024, -0.04, -0.036, -0.024, -0.016, -0.026, -0.026, -0.022, -0.022, -0.01, -0.02, -0.006, -0.008, -0.012,
    -0.01, -0.01, 0.002, 0.008, -0.008, 0.008, -0.002, 0.016, 0.004,
  ],
};

/**
 * Four two-stage flights tracked by Multitronix's Kate system, whose flight summaries (multitronix.com, "Flights")
 * plot the sustainer's accelerometer through the coast. Read from the plots' line work: three-second means of the
 * drag deceleration (the plotted acceleration less gravity, taken as vertical), with the accelerometer's speed and
 * the GPS height at the middle of each, while the drag is over 0.4 g (below that the tilt of the rocket and the
 * sensor's zero matter too much). Neither the sustainers' weights nor their shapes are published, so these give how
 * the drag coefficient changes along a coast, not its size.
 *   rows: [seconds from liftoff, height above the pad (ft), speed (ft/s), drag deceleration (g)]
 */
const KATE_COASTS = [
  {
    title: "Stratospheric Express (N5800 to N3301), BALLS 2017",
    site: 3941,
    tF: 78,
    rows: [
      [19.5, 28506, 2596, 2.951],
      [22.5, 35356, 2275, 1.712],
      [25.5, 42206, 2039, 1.172],
      [28.5, 49056, 1860, 0.75],
      [31.5, 55906, 1698, 0.506],
    ],
  },
  {
    title: "Anniversary Special (3 N2400 to N2400), BALLS 2014",
    site: 3900,
    tF: 80,
    rows: [
      [17, 27668, 2748, 4.692],
      [20, 35068, 2294, 2.616],
      [23, 42468, 2006, 1.582],
      [26, 49869, 1786, 0.998],
      [29, 56123, 1612, 0.65],
      [32, 60773, 1465, 0.421],
    ],
  },
  {
    title: "A Money Pit (N5800 to N1560), BALLS 2014",
    site: 3900,
    tF: 80,
    rows: [
      [26.5, 46567, 2409, 1.092],
      [29.5, 53558, 2230, 0.743],
      [32.5, 60193, 2070, 0.507],
    ],
  },
  {
    title: "SVJ2 (P8535 to O6061), BALLS 2019",
    site: 3900,
    tF: 80,
    rows: [
      [32, 39348, 3223, 2.059],
      [35, 47090, 2960, 1.214],
      [38, 54832, 2771, 0.77],
      [41, 62574, 2613, 0.551],
      [44, 70316, 2469, 0.428],
    ],
  },
];

/**
 * "Proto" (Paul Gagnon, BALLS 2015): a 98 mm minimum-diameter rocket on an N4036 research motor, tracked by
 * Multitronix's Kate system, whose page for the flight (multitronix.com, "40k flight") gives the recorder's
 * spreadsheet. The recovery failed, so the record holds a coast from Mach 2.1 to apogee and a nose-first fall back
 * through Mach 0.9. In both the accelerometer reads the drag over the mass.
 *   rows: [seconds from liftoff, height above the pad (ft, GPS; before the GPS recovers at 9 s, the accelerometer's
 *     less 2.5% for the tilt), speed (ft/s, GPS; the accelerometer's before 9 s), drag deceleration (g)], means over
 *     0.8 to 4 s. The drag is the recorded acceleration plus 1 g, with the sensor's zero from apogee (−0.012 g).
 *   burnoutKg: not weighed. The rocket was 46 lb on the pad; the accelerometer through the burn gives 16,200 N·s,
 *     which is 7.4–8.0 kg of propellant at a specific impulse of 225–205 s, so 13.2 kg at burnout, give or take 0.3.
 *   The shape is measured from the page's photograph of the rocket standing beside its builder, scaled by the 48 in
 *     motor case that is its bare lower body: nose 25.4 in, body 88.7 in at 3.9 in diameter, three fins 13.1 in at
 *     the root, 2.3 in at the tip, 4.8 in span, swept 10.5 in. The fin thickness (3/16 in plate assumed), the edges
 *     and any step at the welded fin can's sleeve cannot be read from the photograph.
 */
const PROTO_COAST = {
  title: "Proto (N4036), BALLS 2015",
  site: 3921,
  tF: 87,
  burnoutKg: 13.2,
  design: {
    title: "Proto",
    nose: { len: 25.4, shape: "ogive" },
    parts: [
      {
        t: "tube",
        len: 88.7,
        d: 3.9,
        fins: { n: 3, cr: 13.1, ct: 2.3, s: 4.8, sw: 10.5, t: 0.1875, loc: 13.1, edge: "beveled", le: 0.5, te: 0.3 },
      },
    ],
    w: 46,
    cg: 70,
  },
  rows: [
    [5.7, 9871, 2236, 5.225],
    [6.6, 11753, 2067, 4.442],
    [7.6, 13693, 1903, 3.729],
    [8.6, 15474, 1762, 3.088],
    [9.5, 16986, 1653, 2.629],
    [10.8, 18971, 1514, 2.155],
    [12.2, 21020, 1379, 1.713],
    [14.0, 23339, 1233, 1.312],
    [16.0, 25650, 1096, 0.957],
    [17.9, 27606, 984, 0.654],
    [19.9, 29461, 887, 0.418],
    [22.4, 31509, 779, 0.306],
    [25.4, 33638, 660, 0.187],
    [28.9, 35677, 531, 0.115],
    [64.9, 33244, 615, 0.164],
    [70.8, 29164, 758, 0.304],
    [76.9, 24239, 874, 0.48],
    [82.9, 18754, 952, 0.687],
    [88.9, 12870, 989, 0.889],
    [95.0, 6838, 990, 1.055],
  ],
};

module.exports = {
  isCore,
  PROTO_COAST,
  KATE_COASTS,
  QU8K_COAST,
  LOGGED,
  IN,
  LB,
  FT,
  MPH,
  finnedOrk,
  partsOrk,
  arcasOrk,
  flightOrk,
  A53,
  A53_PTS,
  RM10,
  RM10_PTS,
  R100_F13,
  boattailOrk,
  ARCAS_CA,
  ARCAS_CA_SUP,
  ARCAS,
  CASES,
  errorBand,
  FLIGHTS,
};
