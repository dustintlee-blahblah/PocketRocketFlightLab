# The aerodynamic model, term by term

Pocket Rocket Flight Lab works out drag and stability the way every practical rocket and missile code does (USAF
DATCOM, Missile DATCOM, the Aeroprediction Code, RASAero): the rocket is split into pieces (skin, nose, shoulders,
boattail, base, fins, rail buttons), each piece gets the method best supported by measurements for it, and the pieces
are added. No single equation covers a rocket from a standstill to Mach 5. The flow below about Mach 0.8, through the
speed of sound, and well above it behave differently, and the transonic range in between has no closed-form theory
at all, only measurements.

This page is the map: for every term, which source governs it at which speed, where one source hands over to the next,
and how well each part has been checked against real measurements. Each term's code is in
`src/js/physics/aerodynamics.js` (and the fin edge helpers in `src/js/core/units-and-fin-edges.js`), with the same
sources cited beside it. [VALIDATION.md](VALIDATION.md) has the full comparisons and how to rerun them.

## Speed bands

| Band            | Mach                  | What changes                                                                               |
| --------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| Subsonic        | below 0.8             | Drag is mostly skin friction and base. Compressibility only scales things a little.        |
| Transonic       | 0.8–1.2 (fins to 1.5) | Shocks form on the nose and fins; drag rises steeply and the CP moves. Measured data only. |
| Supersonic      | 1.2–4                 | Wave drag from shocks; linear supersonic theory works for thin fins and slender noses.     |
| Hypersonic edge | 4–6                   | Past most of the measured data; blended into modified Newtonian theory.                    |

Where one method hands over to another the two are blended smoothly over a stated Mach range (a smoothstep), so no
coefficient jumps.

## Where the drag model comes from

The drag model was built term by term from public sources: mainly the method choices recorded in the Missile DATCOM
final report (Vukelich et al., AFWAL-TR-86-3091 Volume I, 1988, approved for public release) and the NACA and NASA
reports it relies on, with Hoerner's _Fluid-Dynamic Drag_ and the US Army handbook _Design of Aerodynamically
Stabilized Free Rockets_ (MIL-HDBK-762, 1990) for the terms those leave open. Each constant fitted to a measurement
is named below with the measurement it came from, and the cases a constant was fitted on are kept apart from the
cases held back for checking.

It has been the app's drag model since build 288. The model before it could be chosen in Settings until build 302
and was removed in build 303; the `v1.0-build302` tag is the last that can run both. A drag calibration saved by a
build before 288 belongs to that earlier model and is not applied: refit it from the logged flights.

## Drag at zero angle of attack (`cdParts`)

Every drag coefficient is on the reference area, the frontal area of the widest body section.

### Skin friction

|                  | All speeds                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Smooth surface   | Prandtl–Schlichting turbulent flat plate, 0.455/(log Re)^2.58, boundary layer turbulent from the nose tip (Schlichting, _Boundary-Layer Theory_). "Natural transition": laminar Blasius flow below Re 5×10⁵, then the mixed laminar–turbulent law.                                                                                                                                                                                                  |
| Rough surface    | White's fully rough plate law (_Viscous Fluid Flow_), blended in by roughness Reynolds number between Nikuradse's smooth (k⁺ ≈ 5) and fully rough (k⁺ ≈ 70) limits. Each surface's roughness is measured against its own length (Raymer).                                                                                                                                                                                                           |
| Compressibility  | Van Driest II (Van Driest, Aeronautical Engineering Review, October 1956, as Hopkins and Inouye give it, AIAA Journal, 1971) at the skin's own temperature, as a ratio to the incompressible value: recovery factor 0.89, viscosity exponent 0.76. Missile DATCOM's choice for turbulent boundary layers at all speeds. At Mach 5 on a fully heated skin it is about 0.43 of the low-speed friction (MIL-HDBK-762, figure 5-134, reads about 0.38). |
| Skin temperature | In a flight, followed from the pad's air temperature as the boundary layer heats the skin (below). With no flight history (the Wind Tunnel, the drag cases) the skin is fully heated (the adiabatic wall), as on a wind tunnel model.                                                                                                                                                                                                               |
| Form factors     | Hoerner, _Fluid-Dynamic Drag_: body 1 + 1.5(d/l)^1.5 + 7(d/l)³; fins 1 + 2(t/c) + 60(t/c)⁴.                                                                                                                                                                                                                                                                                                                                                         |

**The skin's temperature in flight.** One temperature for the whole skin. The boundary layer heats it at
h·(Taw − Tw), with h from the body's own friction coefficient by the Reynolds–Colburn analogy (St = Cf/2·Pr^−2/3) and
Taw the adiabatic wall temperature (recovery factor 0.89). The heat goes into the wall down to the depth a steadily
heated thick solid would have warmed, √(π·α·t)/2 (Carslaw and Jaeger), up to the wall's thickness: all of a thin
metal skin, only the outer part of a composite or paper one. The wall's thickness and density come from the design
file (a body average); its heat capacity and diffusivity are typical values for the density's class (steel and
titanium, aluminium, laminates, paper and plastics). Left out: the motor's heat, radiation, the fins' thinner
sections, and the much hotter nose tip and fin leading edges, so it is the temperature the friction sees, not a check
on what the airframe survives. A cooler skin has more friction, so a rocket's drag is highest early in a fast flight.
The code is in `src/js/physics/drag-model.js`.

### Nose

| Mach                                                           | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| below the drag rise                                            | Hoerner's shoulder-angle rule, 0.8·sin²(angle where the nose meets the body): nearly zero for tangent noses.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 0.6 – 3 (handed over by Mach 4), noses 2 to 10 diameters long  | From build 355: CFD tables (`src/js/physics/nose-tables.js`), 71 noses at eleven Mach numbers from 0.6 to 5 solved without friction in SU2 8.6.0: cones, tangent ogives, Von Kármán, LV-Haack, parabolic (K = 1, 0.91, 0.775), ½ and ¾ power and ellipsoids, to 10 diameters long (parabolic K = 1 to 15). Shapes between those are blended from them. The tables hand back to the methods below by 1.5 and by 13 diameters (parabolic 20). A Haack nose from C = ⅓ to ⅔, a parabolic one from K = 0.775 to 0.5 and a power shape from ½ to ¼ hand back too, as the shapes beyond weren't run. Never less than the shoulder-angle rule above. |
| 0.8 – 2                                                        | Noses outside the CFD tables. Measured: NASA TR R-100 (Stoney, 1961), fig. 12, curves for cones, ogives, parabolic, power-series, Haack and elliptical noses of fineness 3, interpolated between shapes; other fineness ratios scaled by fig. 11. Where the drag rise starts follows the Oswatitsch transonic similarity rule: slender bodies rise later.                                                                                                                                                                                                                                                                                     |
| above 2, noses that come to a point                            | Second-order shock-expansion (Syvertson and Dennis, NACA Report 1328) from the exact Taylor–Maccoll cone solution at the tip, summed over the nose (the routine behind the Wind Tunnel's flow picture). It takes over from the TR R-100 curves between Mach 2 and 2.5. Missile DATCOM's choice; its report found the method about 20% high below Mach 2, which is why the measured curves are kept to there.                                                                                                                                                                                                                                  |
| above 2, blunt noses (and where shock-expansion has no answer) | The TR R-100 curves to their last measured point (about Mach 3.6), then Bonney's correlation for cones or the trend of the nearest measured shape, blended from Mach 4 to 6 into modified Newtonian theory, Cp,max·sin²θ over the nose (Lees).                                                                                                                                                                                                                                                                                                                                                                                                |
| Rounded tip                                                    | DATCOM's blunted-cone build-up: the sharp nose's drag over the rest of its area plus a hemisphere cap (0 below Mach 0.8, rising to Cp,max/2 by Mach 1.3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

### Shoulders, flares and steps (sections that grow)

| Mach                                               | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| below 0.8                                          | Hoerner's shoulder-angle rule, 0.8·sin²(angle).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 0.8 – 1                                            | Blended toward the Mach 1 wave drag (Oswatitsch similarity sets where).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| above 1                                            | Bonney's cone correlation (Fleeman, _Tactical Missile Design_); blunt shapes by modified Newtonian.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A flat face with nothing ahead of it (a flat nose) | 0.8 × stagnation pressure on its area.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A step up behind a narrower section                | The flow leaves the wall ahead of a step and rides over a pocket of slow air, so the face feels far less than stagnation pressure, and less again when the step is short beside the boundary layer. Above Mach 1.6: NASA TN D-8040 (Patel and Czarnecki, 1975), figure 15, the face's drag coefficient against the step's height over the boundary layer's thickness, measured at Mach 1.61 and 2.20 (0.58 and 0.44 for a tall step, 0.32 and 0.23 at a tenth of the boundary layer), with the report's tall-step theory to Mach 6. Below Mach 0.9: Hoerner, chapter V, figure 10, 0.40 on the mean dynamic pressure the boundary layer leaves the step. Blended between. Where the narrower section is under half the wider one's radius it is blended toward the flat face (a guess: nothing here measures a slim body ahead of a blunt face). |
| A flare behind a narrower section                  | A cone standing alone as above, plus a share of what a flat ramp of the same angle has over it (exact oblique shock): 1/(1 + 0.44·x^0.46/k²), x the flare's length over β times the tube's radius, k the tube's radius over the flare's end radius. Fitted to 193 solutions of the exact frictionless flow (`tools/flare-drag`), 4% off on average where the cone alone is 25%; checked on NASA TM X-653's flares (gap 22). Only where a tube of the flare's own starting width is ahead. The added part fades in a straight line to none at Mach 1 from Mach 1.5 (or 0.1 above where the shock leaves the corner), and takes a step's measured relief inside the boundary layer (NASA TN D-8040). Never more than a flat step of the same height.                                                                                               |

### Boattails (sections that shrink)

| Term                                           | Mach           | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whether the flow follows it                    | all            | Attached up to a 15° half-angle, fully separated past 25°, blended between. The separated share of the step counts as base area. TR R-100 checked its afterbody equation against flight data for slopes up to 15°, and the Arcas model's 15° boattail (NASA TN D-4013) keeps its base at or above free-stream pressure below Mach 0.95, which a separated tail cone could not.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Pressure drag of a boattail ending at the base | 1.05 and above | Linearized supersonic flow over the boattail's own outline behind a cylinder (von Kármán and Moore's stepwise sources), each station's pressure taken as the two-dimensional turn linear theory would need for it and that turn expanded exactly (Prandtl–Meyer). No fitted constant. Within 2% of Jack's second-order theory (NACA TN 2972), which TR R-100's equation 1 approximated; mean error 0.009 on 76 measurements from seven reports, cones of 3° to 15° and two curved boattails (equation 1, used until build 354: 0.018, all too little). Close behind a nose (faded out from 6 to 8 diameters of tube of the same width) the whole body is worked through from the nose tip, since the air there is still below free-stream pressure and pulls on the tail (gap 16f). Only the attached share counts. |
| The same                                       | below 1        | The Mach 1.05 value times 0.15 + 0.85·((M − 0.75)/0.25)³ (0.15 below Mach 0.75). Fitted to NACA RM A57I09's boattail pressures (Mach 0.6 to 0.975) and NASA TN D-4821's 3°, 5° and 10° boattails with their bases (Mach 0.4 to 0.9); each report left out of the fit is predicted within 0.008 and 0.022. A curved tail that leaves the tube without a corner takes 0.15 + 0.85·s instead, s rising smoothly from 0 at Mach 0.9 to 1 at Mach 1.05; tails between take a mix by their slope at the start over their mean slope (gap 16g).                                                                                                                                                                                                                                                                            |

A boattail that ends before the base (more body behind it) has only the separation rule. Pods keep an older rule
(see Protuberances, pods and tube fins).

### Base

| Term                                    | Mach       | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Body base pressure                      | 0.5 – 2    | NASA TR R-100 (Stoney, 1961), fig. 3: the flight-measured curve for a cylindrical afterbody with a turbulent boundary layer (the middle of its band: −Cp,base 0.136 below Mach 0.9, a peak of 0.214 at Mach 1.05, meeting TN 3819 at Mach 2). Missile DATCOM takes cylinder base drag from this report. Below Mach 0.5 the Mach 0.5 value is held. The band is about ±0.013 wide below Mach 1 and ±0.025 at the peak.                                                                                                                |
| Body base pressure                      | above 2    | NACA TN 3819 (Love, 1957), fig. 18, limited to 95% of a vacuum.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Behind a boattail                       | all        | The body curve's pressure times base radius / maximum radius, for the attached share of the boattail: TR R-100's rule (the cylinder's base drag times the cube of that ratio, on the maximum cross-section). On the RM-10 (base 0.6 of the maximum) it gives 0.12 at Mach 1.2, where NACA TN 3320 measured about 0.11 in flight. Below Mach 1 it is also the form of Hoerner's base drag rule. Behind a curved tail the ratio is raised to the slope at the base over the mean slope, at most 2 (build 355; NACA RM L51F29, gap 16e) |
| Fins near the base                      | above 0.95 | TN 3819's fin term (fig. 35): added suction that grows with the fins' thickness, number and span and fades as their trailing edges sit further ahead of the base. Blended in from Mach 0.95 to 1.2. Only for fins whose sections close toward the trailing edge (airfoil, double wedge, beveled): from build 350 none for flat fins with square or rounded trailing edges (NACA TN 2360 traces the suction to the airfoil's pressure field; NACA RM L52E06 measured flat fins lowering the base drag).                               |
| Fin trailing edges (square and rounded) | below 0.95 | The larger of Hoerner's two-dimensional base rule, 0.135/∛(the friction ahead of the edge on the edge's area), and 0.12 + 0.13 M². Hoerner's rule is raised for edges thicker than 1.5% of the chord, 1.6 times at 4%, 1.7 at 6% and 1.9 at 10%, as measured in NACA TN 2074, TN 3550, RM L50E19a and ARC R&M 3427 (build 355; gap 23).                                                                                                                                                                                              |
| Fin trailing edges                      | above 1    | TN 3819's two-dimensional curve (fig. 5), to Mach 4; past it, the body curve or 0.73 of a vacuum if less. Eased in from the subsonic value between Mach 0.95 and 1, as square edges measured in flight do (NACA RM L50E19a, TN 3550).                                                                                                                                                                                                                                                                                                |
| Pods, lugs and tube fins                | all        | The body curve.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Motor burning                           | all        | The nozzle exit area is taken off the base (entered, or estimated from the motor's average thrust). The exhaust plume's effect on the pressure around it isn't modeled.                                                                                                                                                                                                                                                                                                                                                              |

### Fins

| Term                                                                                                                   | Mach                | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Square leading edge                                                                                                    | all                 | 0.4 × stagnation pressure on the edge's face below the drag rise, rising to 0.8 through it, swept by the independence principle (cos²Λ). Hoerner (ch. III, figure 22): a blunt leading edge adds 0.4 over a rounded one on sections between walls; 0.8 is a flat face in three-dimensional flow.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Rounded leading edge                                                                                                   | all                 | Measured pressure drag of a cylinder's front half against the Mach number normal to the edge, times the edge's frontal area: 0.11 of dynamic pressure up to an edge-normal Mach number of 0.3 (NACA TN 2960 figure 5), rising to 0.65 at 1.0 and 0.83 at 1.2 (NASA CR-149372 figures 8a and 8b), then into modified Newtonian theory, ⅔ × stagnation pressure, by 1.49 (1.01 there; TN 2960 measured 1.01 at Mach 1.49, and Holder and Chinneck 1.0–1.07 at Mach 1.42–1.79 on blunt-nosed flat plates). Sweep by the independence principle. Until build 350 nothing below the section's drag rise, then the Newtonian value.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Leading-edge radius on a sharp section (beveled, double wedge; the builder's Leading-edge radius, RASAero's LE radius) | from the drag rise  | A round of radius r tangent to the section's faces, which meet at half-angle δ (atan of half the thickness over the bevel length, or t/c for a double wedge). Modified Newtonian on the arc that shows is k·Cp,max on its height 2r, k = cos δ − cos³δ/3; the sharp wedge it replaces had sin²δ·cos δ of that, so the round adds (⅔)·cos³δ·Cp,max on 2r: nothing at r = 0, the rounded edge's ⅔ for a thin wedge. The section's thin-airfoil wave drag is left as it is (taking out the wedge's share by linear theory, held to the square edge's cap, made a steep bevel lose drag when rounded). Swept as the other edges (cos²Λ on span × 2r, normal Mach number). Checked: ⅔·Cp,max is within 1% of Barrowman's cylinder formula from Mach 1.1 to 6.9 and about 3% under Gowen and Perkins' cylinder at Mach 2.9 (NACA TN 2960, front only); on NASA TM X-27's 45° wing (radius raised from about 0.17% to 0.36% of the chord over the outer 40% of the span) it gives 0.0006 at Mach 2–2.2, where the report measured under 0.001–0.0015. Moves the three measured flights that give a radius 0.2–1.5% lower.                                                                                                                                                                                                                                                                                                         |
| Square and rounded trailing edges                                                                                      | all                 | The base drag above on the edge's area; a rounded edge takes 0.7 of a square one's below Mach 0.95 (NASA TN D-6637: round against square trailing edges on turbine blades, 0.64–0.78) and all of it from Mach 1 (ARC R&M 3427 figure 45, and SU2: gap 23).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A trailing edge unlike the leading edge (the builder's Trailing edge field)                                            | all                 | Each end of the section takes its own term. A sharp leading edge with a square or rounded back: the base drag above on the trailing edge, and of the wave drag only the front's share (thin-airfoil wave drag is the chordwise sum of the surface slope squared, so the tapering front and the tapering back each add their own part and a flat part between adds none): half of a double wedge's or an airfoil's K, or the leading bevel's 1/e₁. The peak near Mach 1 is left whole. A square or rounded front tapered to a sharp edge at the back: no base drag, the leading edge's own term, and the trailing bevel's 1/e₃ of wave drag. Checked on RM L55G28a's fins (wedge leading edges, square trailing edges).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Sharp edges (airfoil, beveled, double wedge)                                                                           | above the drag rise | Linear (thin-wing) theory for the fin's own outline and section, worked out numerically by the supersonic area rule (NACA Report 1284): the average, over every angle a Mach plane can take, of the slender-body drag of the areas that plane cuts from the fin and its mirror image in the root. For a wide unswept fin it is thin-airfoil theory, K·(t/c)²/β (double wedge 4, airfoil 16/3, a beveled plate 1/e₁ + 1/e₃ from its bevels as shares of the chord: 10 with the default 20% bevels); a swept fin has less than that while its edges are behind the Mach line, and a peak as the Mach line passes each edge and ridge. A double wedge and an airfoil keep their thickness ratio along the span; a beveled plate keeps its thickness and its bevels' lengths (they meet, slopes unchanged, where the chord is shorter than both together). β is never taken under 0.4, and the drag rises to that value from the section's drag-divergence Mach number to Mach 1.05, where Missile DATCOM's fin method also puts the full value. Each bevel is still held to at most what a square leading edge or a blunt trailing edge of the same thickness would cost, as a share of the whole section's drag. Worked out once per fin shape and Mach number and kept. Until build 341: thin-airfoil theory, held while the leading edge was swept behind the Mach line at its value where the Mach line reaches the edge. |
| Sharp edges, through Mach 1                                                                                            | about 0.85 – 1.5    | NACA Report 1253 (McDevitt, 1955), figure 8: the pressure drag of 22 rectangular wings (NACA 63A sections 2–10% thick, aspect ratios 0.5–6) correlated by the transonic similarity rules, drag over (t/c)^(5/3) against (M² − 1)/(t/c)^(2/3) for each value of aspect ratio × (t/c)^(1/3). A stubby fin's drag rises later and stops far lower than a long one's: at Mach 1 a fin of aspect ratio 1 and 3% thickness has a third of a long fin's. Swept fins take the chart at M·√r with r⁵ of its drag, r = cos Λ / cos 30° (fitted to the RM-10's 60° fins, NACA RM E50D28). It eases back past the chart's end; the larger of this and the linear term is used. Until build 307 the level came from what the Arcas model's fins add (several times the chart; those fins sit on a boattail and carry grit strips).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Drag divergence                                                                                                        |                     | M_dd = 0.96 − 1.5(t/c) (NACA 0006 ≈ 0.87, 0012 ≈ 0.78).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Protuberances, pods and tube fins

| Term                                                                                | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rail buttons                                                                        | A stub about as tall as it is wide: 0.75 × stagnation pressure to Mach 0.8 (wind tunnels and a flight pair), eased by Mach 1.2 to a long cylinder's (Hoerner's 1.2 through Mach 1, modified Newtonian plus base above 1.3), on its own outline, reduced by how deep it sits in a 1/7-power turbulent boundary layer (build 355; gap 23).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Protuberances (a camera, a switch box, an antenna, a shroud: the Protuberance part) | Hoerner, chapter V, figure 13: on the frontal area, 1.20 for a blunt box about as long as tall, 0.74 for one over twice as long, 0.78 for an upright cylinder or bolt, 0.07 for a streamlined blister; 0.39 for a long box with a sloped front and a square back (built from the 0.74 box and his steps on a wall, figure 10: a square forward-facing step 0.40, the same beveled at about 30° to the surface 0.11, a square rear-facing step 0.22, so the sloped front keeps 0.11/0.40 of the front's share); reduced by the boundary layer as the buttons are (Hoerner's 0.75·∛(h/δ) is the same within a few percent). Above Mach 1 there is no data: blunt shapes rise as the rail button does, a streamlined one takes the Newtonian pressure on its front slope if larger (the slope is its height over half its length, or over the length of one tapered end where the item has a straight middle and that length is given); the sloped-front box stays a share of the long blunt box, 0.53 below Mach 1 and above it the share his free-flight steps give (rear-facing 0.45 plus modified Newtonian on a 30° front, against forward-facing 0.75 plus the same rear: 0.70 at Mach 1.5). A bare 1 in cube on a 4 in rocket adds 0.09 to Cd; the same size streamlined, 0.005 below Mach 1 and 0.03 above. An item sits on one side of the body, so it also turns the rocket: taken as a uniform block centered at body radius + half its height, its weight puts the CG off the centerline by Σm·r/M, giving the moment e·(thrust − drag) of two centerline forces passing beside the CG, and its own drag acts at that radius, giving q·CdA·r. Both turn with the rocket's roll; items set evenly around the body (the Angle around the body field) cancel. A fly-away rail guide (the Protuberance part's last shape) is a blunt box, 1.20, and is on the rocket only while it is on the rail: its drag and its weight count up to the rail's end and not after. |
| Launch lugs                                                                         | Stagnation pressure on the front face, base on the back, pipe friction through the bore.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Pods                                                                                | Each pod's own body, once per copy: friction as above; its nose from the CFD tables where they reach, otherwise the TR R-100 curves, blended into modified Newtonian theory from Mach 4 to 6 (no shock-expansion); a boattail on it separates between 8° and 20° (Hoerner) and has no wave drag term; its base takes the body curve.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Tube fins                                                                           | Ribner's ring airfoil for lift (J. Aeronautical Sciences, 1947); friction outside, Darcy–Weisbach pipe flow inside (Swamee–Jain friction factor), stagnation and base pressure on the front face and the gap at the body (worked out by plane geometry; the same breakdown as OpenRocket's).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Tumbling                                                                            | Allen–Perkins crossflow drag averaged over all pitch angles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

## Normal force and center of pressure (`cnaParts`)

| Term                                 | Mach      | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nose, shoulders, boattails           | all       | Barrowman (1966/67) slender-body theory: CNα = 2(A₂ − A₁)/A_ref at the section's centroid. Doesn't change with Mach, except for the nose above Mach 1 (next row).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Nose with the cylinder behind it     | above 1   | MIL-HDBK-762 figures 5-4 and 5-5 (tangent ogive-cylinders, used for every nose shape but a cone) and 5-6 and 5-7 (cone-cylinders): the slope and center of pressure of the nose and the body behind it, as far as the body keeps the nose's diameter, against d·β/(nose length) and (cylinder length)/(d·β), β = √(M² − 1). From measurements; the handbook gives ±10% in the slope and half a caliber in the CP. Read off the printed charts (to about ±0.05), faded in from Mach 1 to 1.2. Replaces the nose's slender-body 2.                                                                                                                                                                                                                                                                 |
| Fins                                 | below 0.9 | Diederich's formula with Prandtl–Glauert compressibility, as Barrowman uses it. Any outline, by spanwise strips.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Fins                                 | above 1.5 | Linear supersonic theory for the fin's taper and sweep: the generalized charts of MIL-HDBK-762 figure 5-35 (the same as USAF DATCOM's), for the two panels joined at the root. While the leading edge is swept behind the Mach line the lift is below thin-airfoil theory's 4/β, down to the slender-wing value at Mach 1; past it, it tends to 4/β. An unswept fin has 4/β with a rectangular wing's tip loss, (1 − 1/(2·AR·β)), as every fin had until build 341. Sharp and rounded edges take the full value (checked against Arcas TN D-4014 and NASA TM X-653), square edges 2.5/4 of it (no data; the cautious value). The fin's CP moves from ¼ of the mean chord toward Barrowman's supersonic location.                                                                                 |
| Fins                                 | 0.9 – 1.5 | Blended between the two.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Fin–body interference                | all       | Barrowman's factor, 1 + r/(s + r): the fins' lift with the body between them. Doesn't change with Mach.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| The fins' lift carried onto the body | above 0.9 | Pitts, Nielsen and Kaattari, NACA Report 1307: by slender-body theory, (1 + τ)² − K_W(B) with τ = r/(s + r) (its equations 14 and 21), or, when βA(1 + λ)(1/(βm) + 1) > 4, each fin's pressure field carried onto the body between the Mach lines from the root chord (its equations 23 and 25, integrated numerically, over the body behind the fins as far as it goes; one panel's field, taken n/2 times for n fins, as the fins' own lift is: the report doubles it for a wing's two panels. Until build 350 it was taken n times, twice the report's, which showed as a 15–19% step in CNα where the rule switches). Faded in from Mach 0.9 to 1.5. Not used below Mach 0.9, where it made the lift 4–29% too high on the three measured rockets and moved the Arcas CP 5–9% of length aft. |
| Five or more fins                    | all       | MIL-HDBK-762, p. 5-24: six fins 1.37 and eight 1.62 times the normal force of four, so 0.913 and 0.81 of each fin's share; five and seven interpolated (0.948, 0.854), more than eight held at 0.75. OpenRocket uses the same factors.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Body lift across the flow            | all       | CN = K·(side area / A_ref)·sin²α, K = η·Cdn (Jorgensen, NASA TR R-474): the cylinder crossflow drag at the crossflow Mach number M·sin α (1.2 up to 0.35, 2.0 at 1.0, 1.47 at 2) times the share a finite body gets (0.58 for 2 diameters to 0.82 for 40 at low speed, 0.7–1.0 by crossflow Mach; about 0.8 on a typical rocket at low speed, 1.3–1.6 at a crossflow Mach of 0.6–1.5). Acting at the middle of the side outline. The static CP includes it at a typical 2°. Until build 355, K = 1.1 (Galejs) at every speed.                                                                                                                                                                                                                                                                    |
| At larger angles                     | all       | The fins stall from about 18° to 35° (their linear lift fades to 60%) and then act as flat plates across the flow (Hoerner, Cd ≈ 1.17 on 2/π of their area).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Roll: fin cant forcing with the same interference factor; roll damping by strip theory with the 2-D lift slope
(Prandtl–Glauert below Mach 0.9, Ackeret above 1.5).

## How well each part is checked

`validation/accuracy.js` scores every measured rocket in `validation/cases.js`, `validation/flights.js` the measured
flights, and `validation/arcas.js` the center of pressure. "Tuned" means a constant in the model was set or checked
while looking at that case, so its score is not independent; "check" cases were never used that way. Drag cases
have no flight history, so they are scored with the skin fully heated (right for a wind tunnel model;
`--skin cold` gives the other limit, which matters for the two free-flight models).

| Part                                                                                            | Against                                                                                                                                                                                                                                       | Result (mean absolute error)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Center of pressure, Mach 0.6–4.6 (tuned)                                                        | NASA TN D-4013/4014, Arcas sounding rocket, two body lengths, wind tunnel                                                                                                                                                                     | RMS error 4.1% of body length (18 points at the Mach numbers tested, both models subsonic and supersonic, re-read in build 351; 3.6% on the earlier 17 points, which had the long model subsonic only). Over all nine finned rockets with a measured CP (Arcas short and long, NASA TM X-653, Tomahawk with two fin sets, Cajun, Aerobee 150A, RM L56G24, TM-2005-213541, RM-10; 71 points) 3.8%, the ± on the stability margin from build 351. Worst: the short model 4.8% too far aft at Mach 0.8–0.9 (its ±2° dead band, gap 3; 0.2–2% off taken from 0° to 4°), and both models 4–7% too far forward from Mach 2.3 up (4–5% before build 350, 2–3% before the supersonic body terms went in). |
| Normal-force slope of the same short model, Mach 0.6–4.63 (check)                               | NASA TN D-4013 figure 7(b), TN D-4014 figure 5, with and without fins                                                                                                                                                                         | With fins 10.7%: 10% low to 5% high at Mach 0.6–0.9 (re-read in build 351; the small-angle slope there depends on the span read, gap 3), 20–33% low at Mach 0.95–1.2, within 7% from Mach 1.5 to 3 (16–24% high at Mach 1.5–1.8 before build 350's carryover correction), 10–15% low at Mach 4–4.63. Body alone (TN D-4014 only from build 351: below Mach 1.2 the model had its fin anchors standing proud) 9%: within 4% at Mach 1.5–2.3, 10% low at 2.96, 22% low at 4.63.                                                                                                                                                                                                                     |
| Total drag, Mach 0.6–4.6 (tuned)                                                                | NACA RM A53D02, fineness-10 body with 72° fins, free flight                                                                                                                                                                                   | 5.3% with natural transition (the report measured it at a Reynolds number of 1.6 million) and the fins' blunt trailing edges entered, both from build 351's audit: 9–11% low below Mach 1, within 3% at Mach 1.06–1.58, 3–11% low to Mach 3.3, 8% high at Mach 4.6. With the default turbulent layer 8.4%: 12–16% high below Mach 1.6, within 4% from Mach 1.95 to 3.3. (6.6% before the audit, with streamlined fins and no fin base.)                                                                                                                                                                                                                                                           |
| Fin drag, Mach 1.5–2.0 (tuned)                                                                  | NACA RM E50D28, RM-10 fins (half scale), wind tunnel                                                                                                                                                                                          | 0.021 in Cd, high (0.098–0.106 measured): 0.014 at Mach 1.5 rising to 0.036 at Mach 2, the fins' wave drag near the Mach number that puts the Mach line on their leading edge (gap 10). Until build 341 the case had the fins a quarter too small (5.24 in of span for 6.82) on a plain cylinder, and showed 0.011.                                                                                                                                                                                                                                                                                                                                                                               |
| The full-scale RM-10 in flight, Mach 1.2–2.8 (check)                                            | NACA RM L55H02, Reynolds number 60–220 million; curved afterbody (gap 16d)                                                                                                                                                                    | From build 355: total drag 6.7%: 9–13% low at Mach 1.05–1.6, 9–10% high at Mach 2–2.2. Base drag within 0.004 to Mach 1.6, 0.009–0.016 low above. The body's pressure drag 0.011 low. What the exhaust removes from the base (0.028–0.053 measured) 0.023 low.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Boattail pressure drag, Mach 2.5 and 3.5 (tuned)                                                | MIL-HDBK-762 figure 5-144, four conical boattails, wind tunnel                                                                                                                                                                                | Within 0.002 in Cd.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Fin-stabilized cone-cylinder, Mach 2.5–3.9 (check)                                              | NACA RM L55G28a, free flight                                                                                                                                                                                                                  | Drag 4.4% low (model 1, Mach 2.5–2.9) and 2.8% low (model 2, Mach 3.55–3.9) with the models polished, the only finish the report gives (for the nose); about 9% high with smooth paint. Build 351's audit corrected the fins (tip chord 10 in, not 9; each model's own thickness and leading edge); before it the case read 1.2%.                                                                                                                                                                                                                                                                                                                                                                 |
| Boattailed body with fins, Mach 0.6–1.2 (check; one term was sized on it)                       | NASA TN D-4013, Arcas short model, 15° boattail, wind tunnel                                                                                                                                                                                  | Drag 9.2%: 15% high at Mach 0.6–0.7, 15–20% low at Mach 0.9–0.95, within 3% from Mach 1 to 1.1, 8% high at Mach 1.2 (14.3% before build 341's boattail correction: 14–27% low from Mach 0.9 to 1.05).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The same model, Mach 1.5–4.63 (check)                                                           | NASA TN D-4014, wind tunnel                                                                                                                                                                                                                   | Drag 12.4% high with fins (9% at Mach 1.5 and 1.8, 12–15% from Mach 2.3), 20.1% high without (32% at Mach 1.5, 21% at 1.8, where its report says the reflexed lip on its base lowers the base force: gap 15; 15–18% from Mach 2.3). Corrected in build 355: this row had kept older figures (5.5% and 11.8%). What the four fins add: 0.019 in Cd, low (0.065 low at Mach 1.5, 0.03 at 1.8).                                                                                                                                                                                                                                                                                                      |
| Drag antennas add, Mach 2.3–4.63 (check)                                                        | NASA TM X-1771, 0.410-scale Cajun, wind tunnel                                                                                                                                                                                                | Four long fairings with short pointed ends (0.045–0.09 measured, on the fin shroud's cross-section, the app's reference): 0.014 in Cd. Two raked boxes (about 0.008 measured): 0.005 in Cd, high. Added in build 351 with the shroud and the fins' section entered: the clean rocket's drag without its base 3.5–6.3% high, its CP within 0.8% of the length, its normal-force slope 0–5.5% high.                                                                                                                                                                                                                                                                                                 |
| Slender body and its fins, Mach 2.3–4.63 (check)                                                | NASA TM X-1684, 0.25-scale Tomahawk, wind tunnel                                                                                                                                                                                              | What four fins add (0.20–0.32 measured, two fin sets): 0.013 and 0.009 in Cd. The body alone, without its base: 5–7% high at Mach 2.3–2.96, 16% high at Mach 3.95–4.63 (gap 14; 7–18% before build 351, when the case had the body 4.5 in too long). Added in build 351: with fins the CP 0.6–2.4% of the length forward and the normal-force slope 0–12% high; without fins the CP 16% of the length forward at Mach 2.3 and 11% aft at Mach 4.63, the slope 15% low to 45% high (the measured body-alone lift falls with Mach number and its center moves forward; the app's does neither).                                                                                                     |
| Body with and without a boattail, Mach 0.6–1.4 (check)                                          | NACA RM A57I09, fineness-10 body with a Kármán nose, wind tunnel                                                                                                                                                                              | The boattail's pressure drag (0.07–0.14 measured from Mach 1 to 1.4): 0.024 in Cd, low (0.052 before build 341). Drag without the base: 13–17% low on the plain body, whose measurement includes a transition ring.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Conical boattails alone, Mach 0.8–1.3 (check)                                                   | NACA RM L56K22, cones of 3°, 5.6°, 8° and 16° to 0.55, 0.70 and 0.85 of the diameter, wind tunnel                                                                                                                                             | Pressure drag: 0.012–0.024 in Cd low on the 3° to 8° cones (0.024–0.061 before build 341). Pressure and base drag together: within 0.025 on those, from 0.011 low to 0.016 high. The 16° cones: 0.03–0.05 off either way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Conical afterbodies in flight, Mach 1.2 (check)                                                 | NASA TR R-100 figure 13(a), four afterbodies                                                                                                                                                                                                  | Pressure and base drag within 0.012 in Cd (0.015–0.071 low before build 341).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Short conical boattails, Mach 1.22 and 1.32 (check)                                             | NASA TM X-1960, 13 boattails of 3° to 15°, 0.6 to 1.0 diameters long, wind tunnel, jet off                                                                                                                                                    | Pressure drag: 15° within 0.01 in Cd; 3° to 10°, 0.006–0.022 too little. All 13: 0.013 on average (0.052 before build 341).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Curved boattail and a cylinder, Mach 1.79 and 1.99 (check)                                      | NACA RM E51C06, models 1 and 2: the RM-10 forebody with a 12 in parabolic boattail to 0.61 of the diameter, or a cylinder; wind tunnel, Reynolds number 33 million                                                                            | From build 355: the boattail's pressure drag within 0.002 (0.064 and 0.057 measured), the base behind it 0.001–0.007 low, model 1's total drag within 2% and its fore drag 3% high. The cylinder: base drag within 0.007, total within 3%, fore drag 7% high (14% before the longer CFD noses).                                                                                                                                                                                                                                                                                                                                                                                                   |
| Conical boattails alone, Mach 1.59 (check)                                                      | NACA RM L54C16: cone-cylinders with 5° and 10° boattails to 0.67 of the diameter and with a square base; free jet, Reynolds number 17.8 million                                                                                               | Boattail pressure drag within 0.001 (0.034 and 0.087 measured); base drag within 0.001 behind the 5° cone, 0.011 too much behind the 10°, 0.020 too little on the square base. Added in build 354.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Parabolic boattail with fins on it, Mach 0.8–1.6 (check)                                        | NACA RM L51L03: body of fineness 8.91, boattail ending at 17.5°, three 45° fins; free flight with measured pressures                                                                                                                          | From build 355: the boattail's pressure drag within 0.010 (0.133–0.184 measured; 0.011 low at Mach 1.05); the body's within 0.009 below Mach 0.95 but for 0.021 low at 0.95, and 0.023–0.037 high from Mach 1.05, where the nose measured impossibly low; total drag 12–19% high above Mach 1.2 and 26–37% high at Mach 0.8–0.9 (gaps 16e and 16g).                                                                                                                                                                                                                                                                                                                                               |
| Von Kármán ogive's base, Mach 1.62–2.41 (check)                                                 | NACA TN 3708, model 7: fineness 8, full base; wind tunnel                                                                                                                                                                                     | Base drag within 0.014 (0.179, 0.168, 0.119 measured). Added in build 354.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Boattailed bodies in flight, Mach 0.8–2 (check)                                                 | NASA TR R-100, configurations 11 (8° boattail) and 36 (4°), free flight                                                                                                                                                                       | Drag 20.4% high on configuration 11 (15% at Mach 1.1 rising to 27% at Mach 2); 19.6% high on configuration 36 (19.7% and 21.0% before build 355), with both noses and configuration 11's fins entered from the original reports in build 351 (20.3% and 16.8% before) (14.6% and 17.9% before build 342's fin wave drag; 6.2% and 12.5% before build 341's boattail correction: gap 15).                                                                                                                                                                                                                                                                                                          |
| Noses 3 diameters long, alone, Mach 1.24–3.67 (check)                                           | NACA Report 1386: cone, tangent ogive, Von Kármán, ¾, ½ and ¼ power, ellipsoid; wind tunnel, laminar friction taken off                                                                                                                       | Pressure drag 0.005 in Cd on average (0.07–0.24 measured; 0.007 before build 355's CFD tables): within 0.005 on most points; at Mach 1.24 the paraboloid is 0.018 high, the Von Kármán 0.013, the ellipsoid 0.011 and the ogive 0.009; the ¼ power nose, not in the tables, 0.006–0.010 high. For other lengths the report's second-order theory (figures 13 and 14, noses 2 to 7 diameters long) is within 10% of the app at Mach 2.5 and 3.                                                                                                                                                                                                                                                     |
| Six small flight models, Mach 0.9–1.25 (check)                                                  | NACA RM L53I01, parabolic nose, three 45° fins, afterbody square or tapered; free flight                                                                                                                                                      | Drag 4.3% with natural transition, 8% too much with the default (turbulent fins): gap 15. Build 351's audit re-read the conical afterbodies' curves (one had been read off the parabolic afterbody's line below Mach 1) and corrected the fins' span and position.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The RM-10 in wind tunnels, Mach 1.49–6.9 (check)                                                | NACA RM L54I03 (Mach 6.9, and its collection of the lower Mach numbers); curved afterbody (gap 16d)                                                                                                                                           | With fins, Mach 1.49–1.98: the normal-force slope 17–33% high and the CP 4.0–4.9% of the length too far aft (42–61% and 5.4–6.6% before build 342's fin lift, 27–40% and 4.5–5.3% before build 350's carryover correction: gap 17). At Mach 6.9: slope 4% high, CP 0.7% of the length aft, the body's pressure drag within 0.001 (also at Mach 2.41).                                                                                                                                                                                                                                                                                                                                             |
| Pressure drag of 45° fins 2.8% thick (check)                                                    | NASA TR R-100 figure 5, free flight                                                                                                                                                                                                           | 0.011 in Cd (on the body's cross-section, 0.046 measured): 0.014 under at Mach 1.1, 0.017 over at Mach 1.5 where the Mach line crosses the leading edge, 0.02 under past Mach 2.5. The report draws one level line from Mach 1.05 to 3 and says it did not try for accuracy.                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A rocket with rounded-edge flat fins through Mach 1 (check)                                     | NACA TN 3697 figure 5 and RM L50I08a figure 4(b): the NACA standard test body, four 45° fins 0.091 in thick (1.9%), rounded leading edges, square trailing edges; free flight                                                                 | Drag within 2% from Mach 0.75 to 0.95; 3–8% too little at Mach 0.97–1.0; 9–13% too much at Mach 1.2–1.6, 3–10% at 1.8–2.0: the fins (gap 19).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Six swept wings on a body, Mach 1.1–1.7 (check)                                                 | NACA TN 3697: 6% double wedges swept 50°, aspect ratio 2 and 4, taper 0, 1/3 and 2/3; free flight                                                                                                                                             | What the wing adds, in Cd on the body's cross-section (0.07–0.26 measured): 0.006, 0.007 and 0.017 at aspect ratio 2; 0.023, 0.033 and 0.031 at aspect ratio 4, where linear theory itself is low from Mach 1.2 to 1.5 on the tapered wings. Before build 342: 0.035, 0.030, 0.039, 0.046, 0.062 and 0.068.                                                                                                                                                                                                                                                                                                                                                                                       |
| 60° delta wings, Mach 1.1–1.6 (check)                                                           | NACA TN 3650: double wedges 3% and 6% thick (ridge at 20%, 50%, 80%) and NACA 65-006, aspect ratio 2.31, on a fin-stabilized body; free flight                                                                                                | What the wing adds, on its exposed area: 3% wedge within 0.0035 (low past Mach 1.5); 6% wedge 0.002–0.004 high to Mach 1.4; ridge at 80% 0.006–0.011 high; 65-006 (entered as the app's airfoil) 0.012 high at Mach 1.1, right by 1.6. The app follows linear theory; the flights are below it at Mach 1.1–1.4 (gap 10). Added in build 354.                                                                                                                                                                                                                                                                                                                                                      |
| Configuration 11's fin as a wing, and a 65A003 delta, Mach 1.2–2.6 (check)                      | NACA RM L52D29: 60° delta wings on the configuration 11 body; free flight                                                                                                                                                                     | On the wing's area: the bevelled plate 0.002–0.005 too much to Mach 2.2 (most at Mach 1.2 and 2.0), right by 2.6; the 65A003 within 0.0014. Model 1's total drag 16–25% high at Mach 2.2–2.6, as configuration 11 is below (gaps 10 and 15). Added in build 354.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Aerobee 150A, Mach 0.1–5 (check)                                                                | Manufacturer's data from Aerojet wind-tunnel tests                                                                                                                                                                                            | Drag (build 354) against Aerojet's wind-tunnel points at their Reynolds numbers, Mach 2.15–7.2 (Barrowman 1967, figures 5-8 to 5-10, shrouds entered): 1–17% too much, 8.5% mean; the manufacturer's curves, whose Reynolds number is not given, only for what the exhaust removes.                                                                                                                                                                                                                                                                                                                                                                                                               |
| Fineness-16.9 missile with 60° delta fins, Mach 1.7–2.8 (check)                                 | NACA RM L56G24, free flight                                                                                                                                                                                                                   | Drag 4.6% low (build 351: its Kármán nose and instrument fairings entered; 3.8% low before, as a tangent ogive without fairings); CP 2–3.5% of length forward (within 1–2.5% aft before build 350's carryover correction; 6% forward before the supersonic body terms).                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Slender missile with small tail fins, Mach 0.6–3.95 (check)                                     | NASA TM-2005-213541, configuration 3, wind tunnel (the report's digital data)                                                                                                                                                                 | Drag less base 6.8% off (8.8% before build 355's nose tables; 15.0% before build 351 entered the fins at their real tapering thickness): within 6% from Mach 1.7 to 2.9 and at 0.9, 11–13% high at Mach 0.6, 1.19 and 3.95 (gap 12); CP 5–12% of length forward (4–9% before build 350); CNα 10% low at Mach 1.19, 9% high at 1.7, within 11% above (19% high at 1.7 before build 350).                                                                                                                                                                                                                                                                                                           |
| Apogee, 30 measured flights, Mach 0.55–3.6 (check)                                              | Altimeters, GPS, accelerometers and optical tracking; RASAero II example files                                                                                                                                                                | 6.0% (bias +2.8%), barometric readings compared as the altimeter reads them; RASAero II 5.7% (−2.0%). Below Mach 0.8, 5.4%; Mach 0.8–1.2, 5.8%; above 1.2, 6.9%. As true heights: 8.1% and 6.0%.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Drag coasting at Mach 2.0–2.8, 27,000–54,000 ft (check)                                         | Qu8k's flight recorder: its accelerometer in the coast, with the rocket weighed after the flight                                                                                                                                              | App 23% high with the air aloft as the app takes it from the pad's temperature, 12% with standard air all the way up (the day's upper air isn't known). Not a clean check: the motor bled tracking smoke into the base through the coast, which lowers base drag. Nothing was changed on it.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Drag coasting from Mach 2.1 to 0.5 and falling at Mach 0.6–0.95 (check)                         | Proto's flight recorder (98 mm minimum diameter, N4036): its accelerometer, the burnout mass worked out from the burn, the shape measured from a photograph                                                                                   | App 1–8% high above Mach 1.2 and 4–7% high below, depending on the finish and the upper air: inside what the mass and the shape allow.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| How the drag coefficient changes with height in a coast, Mach 3.3–1.6, 28,000–70,000 ft (check) | Four two-stage flights tracked by Multitronix's Kate system: the sustainers' accelerometers, read from the flight summaries' plots; weights and shapes unknown, so only the change along each coast is compared, against a stand-in sustainer | The app's rise over the coasts is 4% more than the flights' with the air aloft as the app takes it, the same with standard air: no sign of a laminar boundary layer up to 60,000–70,000 ft.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Nose drag to Mach 2                                                                             | NASA TR R-100                                                                                                                                                                                                                                 | These are the source curves, so this isn't an independent check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Apogee, 65 flights                                                                              | OpenRocket 24.12                                                                                                                                                                                                                              | Median +0.9%, typical ±1.5%, worked out before build 288 and not redone. Another program, not a measurement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Large angles of attack, rounded tips, pods, tube fins, drag above Mach 5                        | —                                                                                                                                                                                                                                             | Not checked against measurements. The app says so on any flight that passes Mach 5.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

All check cases together, by speed band (mean absolute error, mean signed error in brackets):

| Quantity                          | Below Mach 0.8 | 0.8–1.2        | 1.2–3          | 3–5            |
| --------------------------------- | -------------- | -------------- | -------------- | -------------- |
| Drag                              | 10.1% (+7.6)   | 7.4% (−0.3)    | 9.3% (+6.9)    | 3.9% (+3.5)    |
| What fins or wings add, in Cd     |                | 0.020 (+0.016) | 0.020 (−0.011) | 0.007 (0.000)  |
| A nose's pressure drag, in Cd     |                |                | 0.005 (+0.003) | 0.004 (+0.001) |
| A boattail's pressure drag, in Cd |                | 0.019 (−0.008) | 0.011 (−0.007) | 0.003 (+0.001) |
| CP, share of length               | 2.4% (−2.4)    | 3.3% (−3.2)    | 3.2% (−1.2)    | 2.4% (−2.4)    |
| CNα                               | 17.7% (−17.7)  | 19.8% (−19.8)  | 10.1% (+2.8)   | 9.3% (−7.8)    |

## Notes on the evidence

**Barometric altimeters read low on warm days.** Seventeen of the 23 apogees were read by barometric altimeters,
which turn pressure into height with the standard atmosphere whatever the day's temperature. In air warmer than
standard the same pressure change spans more height, so the altimeter reads low: about 1% for every 3 °C, 9% at
LDRS-26's 100 °F (Featherweight's Raven manual says 10% or more; Nakka's flights with GPS and a barometric altimeter
side by side show the same). `validation/flights.js` compares those 17 with what the altimeter would have read at
the simulated apogee, for both the app's and RASAero II's predictions; `--geometric` compares true heights instead.
The cases differ in how much their sources record, and so in how much weight they can bear: VALIDATION.md, "How
much weight each check can bear", grades each one and gives these figures by grade.

As the altimeter reads, the app is 5.6% off with a +2.0% bias and RASAero II 5.0% with −2.9%; as true heights the
app would be 8.1% (+6.6%). Limits: it assumes no altimeter's reading was corrected for temperature afterwards, and
that the air's temperature runs in a straight line from the pad's to the standard tropopause's (−56.5 °C at 11 km)
and is standard above (as OpenRocket's atmosphere has it; until build 350 the pad's offset was held through the
whole troposphere, which on a hot afternoon made the air above the tropopause 13% denser than standard where the Air
Force Reference Atmosphere for the month has it within 5%; see "The air aloft on a hot day" below), which is still
only a guess at the day for Don't Debate This (56,000 ft; 11.2% low on this reading). A well-mixed layer to 3 km above the pad with the standard tropopause, in
place of a uniform shift, moves the 23 flights by a few tenths of a percent: the result does not hang on the
profile; that one flight does. What is left below Mach 0.8 is the EZI-65 (+9%; its file says 70 °F, and it is flown at the
100 °F of the other six LDRS-26 flights) and Thunder and Lightning (+6%); above it, Raven
(+22%), Proteus 6 (+17%, measured by accelerometer) and Qu8k (+18%: its recorder shows the motor delivered less
than the file's thrust curve and that the reported apogee is the accelerometer integrated without a zero correction;
VALIDATION.md, "Drag above Mach 2 measured in a flight").

The app works out an altimeter's reading with the standard atmosphere's layers (`stdHeight`); until build 355 it used the
lowest layer's formula at every height, which reads low above 36,089 ft above sea level.

The Results tab says what a barometric altimeter would read for the predicted apogee when the day's air puts it 2%
or more from the true height.

**The air aloft on a hot day (build 350).** The app turns the pad's temperature and pressure into the air at each
height. Until build 350 the pad's difference from the standard temperature was held through the whole troposphere
and faded out from 11 to 15 km. On Qu8k's day (80 °F at 3,750 ft, 19 °C above standard) that put the air at 8 km at
−18 °C and the air above 15 km 13% denser than standard. The Air Force Reference Atmospheres (Handbook of Geophysics
and the Space Environment, 1985, chapter 14, tables 14-2) give each month's mean air at 15°N to 75°N: for October at
Black Rock's 40.8°N (between the 30°N and 45°N tables) −31.5 °C at 8 km and densities 0.5–4.5% above standard from 12 to
30 km. A hot day at the pad is mostly the air near the ground. Joining the pad's temperature to the standard
tropopause in a straight line, as OpenRocket's ExtendedISAModel does (read from its source, release 24.12), gives
−31.1 °C at 8 km and densities within 0.2–4.2% of the reference above 8 km. On the reference atmospheres' own months
(January, July and October at 30°N and 45°N, the pad at each table's sea-level temperature and pressure) the two rules
do about equally well, 3.6% and 3.4% mean density error from 8 to 30 km, so the straight line costs nothing on an
average day and is much closer on a hot or cold one. Flights: the 23 stay at 6.3% (bias +2.4% to +2.7%); Qu8k
+13.4% to +14.8%, Don't Debate This −14.2% to −12.5%, Kinsel +2.9% to +0.8%, Full Metal Jacket +1.2%/+2.4% to
+0.1%/+1.1%; the slow flights move a few tenths through the barometric correction, which uses the same air. A
sounding for the Qu8k day (Reno, October 1, 2011, 00Z) would settle that flight.

**The skin's temperature and the free-flight drag cases.** A model boosted to speed in seconds is somewhere between
a cold skin and a fully heated one. The two free-flight cases pull opposite ways: RM A53D02 scores 7.7% heated and
5.0% cold, RM L55G28a 1.2% heated and 16.7% cold. So the skin's temperature does not explain what is left of
either. The measured flights are flown with the skin followed in time, but `validation/cases.js` gives every one of
them the same placeholder wall (2 mm, density 1000), which heats within a few seconds; published build details give
only the Qu8k's material (aluminium), so each rocket's real wall is a missing input there.

**The base.** TR R-100's flight-measured base pressure (0.136 below Mach 0.9) is lower than the correlations often
used at subsonic speeds (Fleeman's 0.12 + 0.13 M² gives 0.17–0.24). Two other sources agree with the lower level:
MIL-HDBK-762's base-pressure data (figure 5-140) scatter from 0.06 to 0.13 below Mach 0.8, and its chart of total
drag against boattail size (figure 5-120, from NSWC TR 81-156, itself a prediction) reads 0.23, 0.195, 0.17, 0.13 and
0.11 at Mach 0.8 for bases 1.0, 0.9, 0.8, 0.6 and 0.4 of the diameter, where the app gives 0.239, 0.201, 0.171, 0.130
and 0.108. Hoerner's rule for bodies (0.029/√ of the forebody's drag on the base area, ch. III, equations 34 and 35)
has the same base-diameter-cubed form but a level a third to a half of TR R-100's on a long rocket; tried, it fixed
the Arcas and configuration 36 below Mach 1 and put the eight slowest flights about 11% high, so the level stays.
The fin correction above Mach 1 is TN 3819's increment over its own body curve; on R-100's higher curve from Mach 1
to 2 it may count some of the fins' effect twice.

**Boattails.** Three flight and tunnel cases check them: two rocket-boosted models from TR R-100's appendix
(configuration 11, an 8° boattail to 0.67 of the diameter with delta fins; configuration 36, 4° to 0.72 with 45°
untapered fins) and the Arcas short model (NASA TN D-4013 and D-4014: 15° to 0.65, with the base's own force given
separately below Mach 1.2). The measured flights' boattails are all steeper than 25° and count as separated. The
NACA models were polished metal and are flown with a 2 µm finish; with 20 µm their friction would be a third
higher, because at those Reynolds numbers 20 µm is rough. What is left: on the Arcas the app is 15% high below Mach
0.8, where the tunnel's base force is negative (−0.04; a sting was in the wake) and the app's is +0.04;
configuration 36 is high throughout, about half of it below Mach 1 where the report suspects laminar flow on the
fins, and its nose (a curved tip faired into a cone, entered as a power-series shape of exponent 0.45) is only
roughly what the app can describe. The Arcas case was used to size the 15° attachment limit and the Mach 0.88 start
of the wave drag, so its score is not fully independent.

_The misprint (build 341)._ Those three are whole rockets. Build 341 added the first measurements of a boattail by
itself, and they came out three to five times what the app gave: pressures along a 6° boattail (NACA RM A57I09:
0.07 to 0.14 from Mach 1 to 1.4, the app 0.02 to 0.03) and along cones of 3° to 16° (NACA RM L56K22). The cause is
in the source. TR R-100 prints its equation 1 as (0.0010·θ + 0.00071·θ²)/M, and the app used it as printed. The
report's own figure 13(a) draws the equation at Mach 1.2 for afterbodies 1.78, 3.5 and 5 diameters long, and the
drawn curves are (0.010·θ + 0.00071·θ²)/M: a cone 1.78 diameters long to a point reads 0.29 on the figure, where
the equation gives 0.288 with 0.010 and 0.159 with 0.0010; the other two curves fit the same way. The report says
the term "approximates the second-order theoretical values calculated by Jack" (NACA TN 2972), which is true with
0.010 and not as printed:

| Jack's theory, Mach 1.5, base area 0.6 of the maximum | 3°    | 5°    | 7°    | 9°    | 11°   |
| ----------------------------------------------------- | ----- | ----- | ----- | ----- | ----- |
| NACA TN 2972, figure 3                                | 0.018 | 0.037 | 0.057 | 0.075 | 0.094 |
| Equation 1 with 0.010                                 | 0.016 | 0.029 | 0.045 | 0.063 | 0.084 |
| Equation 1 as printed (0.0010)                        | 0.004 | 0.010 | 0.018 | 0.028 | 0.041 |

So the coefficient is 0.010 from build 341. Against the measurements, in drag coefficient on the body's
cross-section (mean error; `validation/accuracy.js`):

| Measured                                                                                    | With 0.010              | As printed      |
| ------------------------------------------------------------------------------------------- | ----------------------- | --------------- |
| RM L56K22, pressure drag of 3°, 5.6° and 8° cones, Mach 0.9–1.3                             | 0.012–0.024 low         | 0.024–0.061 low |
| The same, pressure and base drag together                                                   | 0.011 low to 0.016 high | 0.001–0.044 low |
| RM A57I09, pressure drag of a 6° boattail, Mach 0.6–1.4                                     | 0.022 low               | 0.052 low       |
| TM X-1960, pressure drag of 15° cones 0.6 to 1.0 diameters long, Mach 1.22 and 1.32         | within 0.01             | 0.08–0.11 low   |
| The same, 3° to 10°                                                                         | 0.006–0.022 low         | 0.012–0.087 low |
| TR R-100 figure 13(a), four conical afterbodies in flight, Mach 1.2, pressure and base drag | 0.005–0.012 low         | 0.015–0.071 low |
| Arcas short model with fins, Mach 0.6–1.2, total drag                                       | 9.2%                    | 14.3%           |

In flight with fins on, too: NACA RM L53I01 flew finned models differing only in afterbody. What each of its four
conical boattails changes (its model's drag less the square-based model's, Mach 1.15) is −0.085, −0.064, −0.100 and
−0.143 measured; −0.090, −0.063, −0.127 and −0.165 with 0.010; −0.119, −0.131, −0.137 and −0.190 as printed.

Whole rockets above Mach 1 went the other way, and now show too much drag (TR R-100's configurations 11 and 36):
the too-small boattail drag had been cancelling an excess that models without a boattail show as well. Gap 15
lists what has been found of it.

**Fins.** RM L55G28a's fins have wedge leading edges and square trailing edges, as its report says. Entered that
way (and, from build 351's audit, with their 10 in tip chord and each model's own thickness and leading edge)
the app's parts agree with the report's own estimate of them (its table I) on the fins' base drag (0.019 against
0.020 at Mach 2.75) and nearly on their leading edges' (0.047 against 0.042); the whole rocket then turns on its
finish, which the report gives only for the nose: 4–5% low polished, 9% high with smooth paint. The Tomahawk
model's fins (NASA TM X-1684: a 3.5° wedge with a rounded nose at the front, a slab left blunt at the back, two
planforms) are a cleaner check, within 0.02 of the 0.20 to 0.32 they add from Mach 2.3 to 4.63, and the Cajun
model's (NASA TM X-1771, the same kind of section) leave the whole model's drag without its base 4–6% high.
RM A53D02's fins are of this kind too (a chisel leading edge and a blunt trailing edge), which build 351's audit
found; all four are supersonic or nearly so. On the 45° fins of TR R-100 figure 5 (0.0037 on the fin area, drawn as one level line from Mach 1.05 to 3; the
report says it did not try for accuracy) linear theory for the fins' own shape gives 0.0026 at Mach 1.1, 0.0050 at
Mach 1.5, where the Mach line crosses the leading edge, 0.0031 at Mach 2 and 0.0017 at Mach 3; the peak near Mach 1
gives 0.0057 against 0.0055. Six swept wings measured in flight (NACA TN 3697) follow the theory from Mach 1.1 to
1.7: gap 10. The RM-10's fins (RM E50D28) are 5% thick along the
flow: the report's 0.10 is measured normal to the 60° leading edge (NACA Report 1160). Left open: the Arcas fins add
0.065 more drag at Mach 1.5 and 0.03 more at Mach 1.8 than the app gives. Those fins sit on a 15° boattail and
carry grit strips on both faces, so the increment is not the fins' wave drag alone, and the two fin sets the peak
was built on have neither. Square and rounded edges rest on Hoerner's sections between walls; nothing public says
how blunt hand-finished edges are.

**The motor's exhaust.** While the motor burns the app takes the base drag off the nozzle's exit area and leaves it
on the rest. The Aerobee's two curves, thrusting and coasting, overlap from Mach 2 to 5, and their difference is that
term measured: 0.043 at Mach 2 falling to 0.015 at Mach 5 on the cross-section (build 351: the source's curves are on
d²; read as printed it looked like 0.034 to 0.011). The app's exit-area rule gives 0.036 to 0.011: 0.003–0.011 too
little, a quarter to a third of the measured, which on this rocket points to the jet lowering the base drag on more
than the exit area. Hoerner (p. 16-10) reports the pressure on the ring around a nozzle falling to about −0.2 at Mach
2 with the jet running, twice the coasting value, which would add drag; the Aerobee curves show no such thing. Below
Mach 2 nothing here checks it.

**Protuberances above Mach 1.** Hoerner's free-flight values at Mach 1 to 2 (p. 20-14: 0.75 for a forward-facing
step, 0.45 for a rear-facing one, 0.8 for blunt rings, 2.0 for round rivet heads) bracket what the app gives a blunt
box there (about 1.3). One wind-tunnel test checks the rest: NASA TM X-1771 (Jernell, 1969), a 0.410-scale Cajun
sounding rocket with and without its antennas at Mach 2.3 to 4.63, turbulent, each antenna about as tall as the
boundary layer. Two boxes with fronts raked back 45° add about 0.01 to the axial-force coefficient and the app's
sloped-front box gives 0.016. Four fairings 15.6 in long with a half-round top and pointed ends 0.82 in long add
0.12 at Mach 2.3 falling to 0.06–0.07 above Mach 4. A streamlined shape's drag above Mach 1 is the Newtonian
pressure on its front slope, and until build 341 that slope was always taken over half the item's length, which
gave these fairings 0.011, six to ten times too little. The streamlined shape now has a field for the length of
each tapered end; with 0.82 in the app gives 0.083 (0.019 off on average, flat where the measurement falls). Left
at 0 the slope is over half the length as before, and below Mach 1 the field changes nothing. The same report's four rod
antennas, swept 45°, add 0.11 to 0.165, less than a swept cylinder's Newtonian estimate (0.20); the app has no such
shape. RASAero II's rail guide, at about five times the app's, has no support here (see below). A streamlined shroud
shaped along its whole length is still an estimate above Mach 1, and a round stub is checked only against a laminar
boundary layer (NASA TN D-7369).

**Finish labels.** Missile DATCOM's roughness table puts carefully applied smooth paint at 6 µm, average paint at
10 µm and production spray paint at 30 µm. OpenRocket's names for 20 and 60 µm ("smooth paint", "regular paint")
suggest something smoother than they are, so the builder's list says what each height corresponds to. Roughness
matters little until it is large. The Aerobee's manufacturer's drag curves give no Reynolds number, and its score swung from
7–21% too little drag to 4–25% too much between sea level and the flight's own Reynolds numbers, so from build 354 its
drag is scored on wind-tunnel points with their Reynolds numbers instead (Barrowman 1967), shrouds entered.

**Where the remaining apogee error sits.** Scaling each flight's whole drag until its apogee matches gives the
factor that rocket needs (`validation/drag-factors.js`, as the altimeter reads). The fourteen rockets with beveled or
square fins need 1.00 on average (0.86 to 1.19), and the seven of them above Mach 1.2 need 1.02: there is no
general shortfall of drag, at any speed. The nine whose fins are entered as rounded (five sport rockets measured at
LDRS-26, Blister, Rabia twice and Torrent) need 1.09 on average, from 0.87 to 1.40 (1.10 before build 350's rounded
leading edge). The largest single factors:

| Flight                                                              | Factor     | Note                                                                                                             |
| ------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------- |
| Raven, LDRS-26 (Mach 1.15)                                          | 1.40       | rounded fins                                                                                                     |
| Torrent (Mach 1.29)                                                 | 1.25       | rounded fins                                                                                                     |
| Proteus 6 (Mach 2.95)                                               | 1.19       | boattail; measured by integrated accelerometers                                                                  |
| Thunder and Lightning                                               | 1.15       | rounded fins                                                                                                     |
| Qu8k (Mach 3.6)                                                     | 1.14       | boattail; measured by integrated accelerometer                                                                   |
| LOC/Precision EZI-65, Rabia (Mach 1.21)                             | 1.13, 1.12 | rounded fins                                                                                                     |
| Cancer Descending, Blister, Ion Drive, Don't Debate This (Mach 3.0) | 0.86–0.88  | the first two have rounded fins; Don't Debate This reached 56,000 ft, where the altimeter correction is doubtful |

What was tried:

- Flying the rounded fins as square ones brings their average to 1.02, but not their scatter (0.80 to 1.33): it
  fixes the EZI-65 (0.97) and overshoots Cancer Descending and Blister (0.80, 0.80), and Raven still needs 1.33.
  Hand-rounded plywood and fiberglass edges are likely blunter than the model's rounded edge, but these flights
  can't say by how much, and RASAero II is also 6–12% high on four of the LDRS-26 rockets.
- A 3 mm aluminium wall in place of the placeholder (a skin that stays cooler, so more friction) moves the factors
  by 0.01 on average and 0.02 to 0.04 on the fastest flights. The wall is not what Proteus 6 and Qu8k are missing.
- Rail buttons were worth 2.5% of apogee here, less since build 355 cut their drag below Mach 1.2 (gap 23). RASAero II gives a rail
  guide about five times the drag the app had, and a launch shoe more (its drag tables, exported with and without them on Raven, Torrent and
  Rabia: 0.07 to 0.5 of drag coefficient against the app's 0.015 to 0.08); its author describes that as a rule of
  thumb ("typically a rail guide will have 5 times the drag of a typical rocket body"). The flights don't support
  it: with the app's guide drag times five, the twelve flights below Mach 0.95 that carry guides go from a bias of
  −0.3% (mean error 3.6%) to −8.2% (8.3%), and RASAero II itself is −6.1% on them. Above Mach 1 there is no room
  for more either: NASA TN D-7369 measured cylinders as tall as they are wide on a plate at Mach 2.3 to 4.6
  (laminar boundary layer) at a drag coefficient of 0.45 to 0.5 when as tall as the boundary layer and 0.77 at
  nearly twice that, where the app's button has about 0.9 and 1.1.
- RASAero II's blunt fin edges cost three to five times the app's (square in place of rounded edges adds 0.21 to
  0.31 on Raven against the app's 0.045 to 0.07). On the six rounded-fin flights below Mach 0.95 the app is +1.2%
  and RASAero II −5.8%: its fit to Raven, Rabia and Torrent comes with too much drag on the slower flights. With
  the guides taken off in both programs they agree within 10% below Mach 0.9, and from Mach 1 to 1.2 the app has
  0.66 to 0.84 of RASAero II's drag on those three rockets: that band, on blunt flat fins, is where the app is
  short, and no measurement of it has been found.
- A rougher finish closes the sport rockets' gap only by giving the good flights far too much drag.
- A fin–body interference term of the size Box, Bishop and Hunt take from Mandell (the fin's friction on the root
  chord times half the body diameter) would add 0.03–0.06 to every rocket: about what the good flights and the
  polished NACA models don't need.

So there is no one missing term. Rounded edges are where the evidence points, with too much scatter between
rockets to fit a number to; the two boattailed rockets above Mach 2.9 are the other group, and both were measured
by accelerometer, not altimeter.

**RASAero II on the same drag cases.** Each body was written as a RASAero II design file, opened in RASAero II on
Windows, and its drag table exported (Aero Plots, Export to CSV). Mean error against the same measured points:

| Case                                                                                        | App                                                                                                                | RASAero II         | RASAero II settings                                                                                   |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------- |
| RM A53D02 (as entered before build 351's audit; RASAero II not rerun on the corrected fins) | 6.6% (now 5.3%, or 8.4% all turbulent)                                                                             | 7.0%               | all turbulent flow, as the app assumes (16.6% low with its default transition)                        |
| RM L55G28a (as entered before build 351's audit)                                            | 1.2% (now 4–5% low polished, 9% high with smooth paint)                                                            | 9.4% to 15.1%, low | Rough Camouflage Paint to Camouflage Paint, which bracket the app's 20 µm (20.1% with zero roughness) |
| Arcas short model, Mach 0.6–1.2                                                             | 7.8%                                                                                                               | 19.1%              | zero roughness; low by 21–41% from Mach 0.9 to 1.1                                                    |
| TR R-100 configuration 11                                                                   | 19.7% from build 351 (20.3% before; 14.6% before build 342, 6.2% before build 341)                                 | 6.5%               | zero roughness                                                                                        |
| TR R-100 configuration 36                                                                   | 21.0% from build 351, with the nose's own ordinates (16.8% before; 17.9% before build 342, 12.5% before build 341) | 11.7%              | zero roughness, tangent ogive nose                                                                    |
| Aerobee coasting                                                                            | 5.3% (13.8% low from build 351)                                                                                    | 4.2% to 7.4%       | Rough Camouflage Paint to Camouflage Paint                                                            |
| Aerobee thrusting                                                                           | 7.2% (8.8%, 7.1% low, from build 351)                                                                              | 6.3% to 6.4%       | the same, with the nozzle exit entered                                                                |
| Aerobee, what the exhaust removes                                                           | 0.002 Cd (0.008 Cd low from build 351)                                                                             | 0.003 Cd           |                                                                                                       |

The Aerobee rows were scored against the source's curves as printed, on d², 4/π smaller than on the cross-section
(found in build 351; VALIDATION.md); both programs' Aerobee figures there are for that reference, and the app's on the
corrected one and corrected geometry are in brackets. RASAero II was not rerun.

Limits: RASAero II has no power-series nose and no fin anchors were entered for the Arcas (Rogers adds them as rail
guides). Its fin sections were the nearest it offers (Biconvex for the app's airfoil, Hexagonal with the same bevel
lengths). A Mach-altitude table was entered to match each case's Reynolds numbers; RASAero II's exported Reynolds
numbers follow it within 10% on the TR R-100 cases, partly on the Arcas and A53D02, and not at all on L55G28a, which
ran at sea-level Reynolds numbers (1.8 times the flight's: a few percent of drag).

**How RASAero II handles Mach 0.9 to 1.05 (Dec 7, 2026).** RASAero II's Run Test (Tools menu) prints its drag
build-up at every Mach number from 0.01 to 25. It was run on 14 check cases written out by the app's own RASAero II
export, at its own conditions (its Reynolds numbers are within 30% of most NACA free-flight tests' and 1.4 to 13
times the Arcas, Falcon 98 and TM-2005-213541 tests'). From Mach 0.91 to
1.04, the band its manual calls transonic, it prints only the total. That band is a bridge between two computed ends,
Mach 0.90 and 1.05:

- the normal-force slope and the CP are straight lines in Mach number between the two ends;
- the drag has one shape on every rocket, within 0.05 of its rise: level to Mach 0.90, a bend to about 0.93, then a
  straight line to the supersonic value at Mach 1.05, which is also its peak. The line points back to about Mach 0.92
  on every rocket run, long nose or short, finned or not.

So a nose's shape and a fin's sweep and section reach the band only through its two ends; nothing in it moves the
start of the rise. Its flight simulation reads the same table (a Qu8k flight's drag is a straight line in Mach number
from 0.92 to 1.05, climbing and coasting).

Against the measured points of the 12 drag cases that exported whole (the export drops fins on a boattail or a
transition, so those cases were not run), mean error and bias. A higher Reynolds number means less friction, so the
second pair of columns keeps only the points where RASAero II's is within 30% of the test's:

| Band            | All points | App              | RASAero II   | Matched points | App          | RASAero II    |
| --------------- | ---------- | ---------------- | ------------ | -------------- | ------------ | ------------- |
| Below Mach 0.8  | 11         | 9.7% (bias +0.8) | 16.5% (−7.3) | 4              | 10.8% (−8.4) | 13.5% (−13.5) |
| Mach 0.8 to 1.2 | 45         | 9.1% (−4.8)      | 14.1% (−8.2) | 29             | 4.5% (−2.6)  | 10.8% (−4.4)  |
| Mach 1.2 to 3   | 46         | 12.0% (+4.2)     | 13.1% (+2.7) | 31             | 10.3% (+7.2) | 11.3% (+9.8)  |

On the standard test body (NACA TN 3697, RM L50E19a) the measured drag rises slowly to Mach 0.95 and steeply to 1:
by Mach 1.00 it has 84–94% of its rise from Mach 0.90 to 1.05, the app 76%, RASAero II's line 62%. RASAero II also
makes that rise 60% too big (0.26 against 0.16–0.18; the app 0.16), from too little drag at Mach 0.90 (a plain base
of 0.088, where RM L52E06 measured 0.155 at Mach 0.75–0.85) and too much at 1.05 (its nose wave drag 0.115, the app's
0.081). At Mach 0.9 it has too little drag on 8 of the 10 cases measured there, by 3.5% to 31%. Where RASAero II is
the closer: TR R-100 configuration 11
(gap 15; its boattail's pressure drag is 0.035 at Mach 1.2, the app's 0.099, though the app's boattail method agrees
with 76 boattail measurements), TM-2005-213541's drag without the base at Mach 0.9–1.2, and RM A53D02 at Mach 0.9.
Where both are off together: the rounded-edge flat fins of RM L52E06, 0.06 too much at Mach 1.2–1.35 in each (gap
19); Falcon 98, too little from Mach 0.8 (the app 12–26%, RASAero II 19–26%; gap 20); the Arcas at Mach 0.95, about
20% too little. A lead, not a finding: on the Arcas's normal-force slope, read as gap 4 describes, the app is 20–34%
low at Mach 0.95–1.2 and RASAero II's straight line 14–25% low; on TM-2005-213541's at Mach 1.19, 11% and 7% low.
Nothing in RASAero II's transonic band is a method to adopt.

## Known gaps, in the order they're worth fixing

1. **Base drag with fins between Mach 1 and 2.** The fin term was TN 3819's increment over its own body curve,
   added to TR R-100's higher curve, which counted up to 0.02 twice; build 355 takes it over the curve it is added to. The app is 3–15%
   low on RM A53D02 from Mach 1 to 3.3, so the base isn't the whole story on that body. From build 350 flat fins
   with square or rounded trailing edges take no fin term (NACA TN 2360 traces it to the airfoil's own pressure
   field; NACA RM L52E06 measured flat 45° fins lowering the base drag, 0.038 below Mach 1 and 0.019–0.026 at
   Mach 1.05–1.1). That relief itself is not modelled: the app gives such fins no effect on the base either way.
   NACA RM L52J21a (read in build 354; Mach 1.62 to 2.41, 45° struts of 8% circular-arc section holding the
   body) finds the same from the other side: once the boundary layer ahead of the base is turbulent, fins
   change the base pressure coefficient by 0.012 at most; the large changes it measured came from the fins
   tripping a laminar layer. Its fins sat ahead of the base, not at it, so it is not entered as a case.
2. **The exhaust plume.** A burning motor's plume changes the pressure on the base around the nozzle. Only the
   nozzle's area is taken off now. The Aerobee data (on the cross-section, build 351) put that 0.003–0.011 too
   little from Mach 2 to 5: the jet takes away about a third more than the exit area. Below Mach 2 the
   one check is the full-scale RM-10 in flight (NACA RM L55H02: a boattailed base three quarters filled by the
   nozzle), where the jet took away all the base drag and more, 0.03 to 0.05 from Mach 1.2 to 2.8, and the app
   takes away 0.014 less. It goes the other way on a square-ended body with a small nozzle: in a tunnel from
   Mach 0.6 to 1.4 (NACA RM L58A27: a cylinder with one sonic nozzle 0.625 of the base across, or two Mach 2.5
   nozzles) the jet lowered the pressure on the rest of the base, to a pressure coefficient of −0.4 to −0.5 near
   Mach 1.1, where the app leaves that pressure as it is with the motor off. So the app has too much base drag
   under thrust behind a boattail with a large nozzle and too little on a blunt base with a small one; which way
   and how much depends on the nozzle's size, the jet's pressure and the afterbody (also NACA RM E54D02 on
   parabolic afterbodies and RM E54L14 on a multi-jet base at Mach 1.9, both read in summary only). No method was taken from these.
   A third test says the same as RM L58A27 with a real motor (NACA RM L54C16, found Dec 25 in a report used here only for
   its coasting data): solid propellant, Mach 1.59, nozzle 0.435 of the base across. The base pressure coefficient falls
   by up to 0.175 on the square-ended model and 0.125 on the boattailed ones near a jet pressure equal to the outside
   air's, and on the boattailed ones is back to its coasting value at twice the outside pressure. A trial that doubles the suction around the nozzle takes 1
   to 4% off most of the 30 apogees and up to 14%. RM L58A27 found 40% less base drag with the nozzle sticking out a third
   of a diameter, and hobby nozzles are smaller than either test's. Nothing changed: it needs a flight's acceleration
   during the burn.
3. **Transonic center of pressure: not a Mach effect (build 351 audit).** The Arcas short model's CP read about 4–5%
   of length ahead of the app's at Mach 0.8–0.9. Re-reading NASA TN D-4013 shows why: its "−2° ≤ α ≤ 2°" CP comes
   from a range where that model's fins add little lift and the pitching moment is almost flat (figure 7(c); the
   report calls it "almost neutral in the angle-of-attack range from −2° to 2° at Mach numbers of 0.60, 0.80, and
   0.90", and fins canted 2° move the CP aft there). Taken from 0° to 4°, the same plotted points give 77, 75 and 76%
   of length at Mach 0.6, 0.8 and 0.9 (from −2° to 4°: 78, 74, 75.5), against the app's 75.2, 75.7 and 76.1. The long
   model was tested only at −4°, 0 and 4°, and its curve shows no shift. NASA TM X-653 (a short body with four delta
   fins on a straight tube, check cases `x653-*`) shows its CP moving 0.1–0.17 diameter aft from Mach 0.6 to 1.0, and
   the app's moves 0.13 with it. What remains is a dead band of the Arcas short model within ±2° below Mach 0.95, which
   a linear model doesn't represent; its cause isn't known (the aft 1.54 in of each fin root sits on the 15° boattail,
   with fin-anchor fairings under the fins; TN D-4014 figure 1). At Mach 1.0 and 1.2 the two Arcas models move
   opposite ways (short 82–87% of length, long 72% at Mach 1.0) although they differ only in cylinder length; those
   points are left out of the check cases as likely tunnel effects. (NASA TM X-40 and TM X-582, blunt finned bodies
   near Mach 1, are not on NTRS; NASA TM-74058, a finned projectile at Mach 0.7–1.2, has fins swept back past the
   base and was not used.)
4. **Lift below Mach 1.** The normal-force slope is low on most finned rockets below Mach 1: Aerobee 150A 11–17%,
   NASA TM X-653 18–20% (where the CP is 5.5–6.6% of length forward), but within 1–4% on TM-2005-213541 configuration
   3 (whose CP is 6–8% forward all the same). On the Arcas short model the answer depends on the span of angles read,
   because of the dead band above: the normal force at 2°, halved (the check case, re-read in build 351: the first
   reading was 12–14% high), puts the app 10% low at Mach 0.6 and 2–5% high at 0.8–0.9; the slope from −2° to 2° puts
   it 11–32% high, from 0° to 4° 13–20% low. TM X-653's body alone is within 5%; the Arcas short model without fins
   is not a plain body below Mach 1.2 (its fin anchors stood proud of the skin) and those points were dropped. Report
   1307's carryover of the fins' lift onto the body is used only above Mach 0.9. **Tried at every speed (build 351,
   scratch build, not adopted):** TM X-653 comes right (slope within 0–5%, CP within 1% of length), but the Arcas CP
   goes 3–9% of length aft of the figure-11/12 values (still 2–5% aft of the 0°–4° values; the unsafe direction;
   Arcas CP RMS 4.1% → 5.5%) and its slope 20–40% high, the Aerobee 7–14% high with its CP 3–5% of length aft (with build 351's corrected fin position, where its CP is already 0.5–2.5% aft without the carryover) and configuration
   3 25–29% high. Fin size against body radius doesn't separate them (r/(s + r): TM X-653 0.50 wants the carryover,
   configuration 3 0.45 wants none, Aerobee 0.32 about half for its lift but none for its CP, Arcas 0.35 little). A body narrowing under or behind the
   fins was looked at as the difference (the Arcas and configuration 3 have one) and slender-body theory doesn't
   support it: there the lift is set by the cross-section at the fins' trailing edge, π(s² − a² + a⁴/s²), which for
   the Arcas grows when the body narrows under fin roots that follow it down (a = 1.125 → 0.712 in: +6.8%), so it
   would call for more carryover there, not less. Four rockets don't make a method, and a fraction of the carryover
   would be a fitted factor, so the subsonic model is unchanged.
   **That reason is weaker than it looked (review, Dec 25).** Report 1307's own figures 18 and 19 have about twenty
   subsonic wing-bodies within 10% with the carryover in, and at 8° the Arcas models' CP is at 76 to 79% of the length,
   where the app has 70 to 72% and would have 75 to 77% with it: only the flat spot within ±2° speaks against it, and no
   one knows its cause. Against it: pitch rates logged on one hobby rocket, which already run 5 to 10% below the app's.
   Adding it would raise the margins shown by about 0.7 caliber, so it waits for a rocket with both a gyro log and a
   measured (swing-test) inertia. Its CP errors below Mach 1 run from 7% forward to
   5% aft of length; the ± on the stability margin (3.8%, all finned CP measurements) covers that spread.
5. **Body lift above Mach 1.** The nose-cylinder charts stop at the first change of diameter, so a boattail keeps
   its slender-body value at every speed: MIL-HDBK-762's supersonic boattail chart (figure 5-18) is cut off in the
   public copy. The charts are for ogives and cones; other nose shapes use the ogive chart. With both supersonic
   terms the lift was 15–28% high around Mach 1.5–2 on the Arcas, the Aerobee and TM-2005-213541; most of that was
   the fins' lift on the body counted twice (gap 17, corrected in build 350). Now the slope is within 7% on the
   Arcas and the Aerobee from Mach 1.5 to 3 and 9% high on TM-2005-213541 at Mach 1.7, and the CP is 1–6% of length
   forward of the measured on the supersonic CP cases (the app understates stability there: the safe direction;
   the Arcas 5–6% above Mach 3, L56G24 about 3%). Nothing measured checks the cone
   chart: no rocket with a measured CP or slope here has a conical nose. At large angles the body's lift across the
   flow follows Jorgensen (NASA TR R-474) from build 355.
6. **Single-wedge fins.** A fin with a sharp leading edge and a blunt trailing edge can be entered (the Trailing
   edge field), and RM L55G28a's fins check it. The Aerobee 150A's "modified single wedge" fins turned out to be
   that kind too (build 351 audit): NASA TM X-55123 figure 12 draws a 1.10 in slab with a 4° wedge at the front and
   a square back, which is how the case is entered now. Until then they were entered as beveled at both ends, as a
   section thickening to the back could not be entered; with the drag reference corrected the square back is what
   brings the case within 8.8% thrusting.
   **Their lift (NASA TN D-3182, added in build 354).** A 6 in body with four thick single-wedge fins (10° included
   angle, 1.6 in thick at the root's blunt back), Mach 1.79 to 3.47: the app's normal-force slope is 1–9% low and
   its CP 4–7% of the length forward, both on the cautious side, and the gap widens with Mach number. That is the
   wedge's doing: each face of a wedge meets the flow at an angle already, so it gains more pressure per degree
   than a flat plate, by 22% at Mach 2 and 31% at Mach 3 for this section in second-order theory; the report
   needed that factor (NACA RM L54F21) to match its own data. The app's lift does not use the section's thickness.
   Entered with square edges these fins would get the cautious 2.5/β and read a quarter low with the CP 9–14% of
   the length forward, so a fin that is sharp in front and blunt behind should be entered sharp. The fins' drag
   (a wedge with a blunt back as thick as that) cannot be scored: the app has no such section.
7. **CP with small fins on a long body.** On NASA TM-2005-213541's configuration 3 the CP is 4–12% of length
   forward at every speed (the safe direction), 6–8% below Mach 1 where items 4 and 5 don't reach, 12% at Mach
   1.19. Split with the report's body-alone runs and fin balances (Dec 7, 2026): the body alone lifts at 23% of
   length below Mach 1 and 26–28% above (app 18%), and everything the fins add acts at 97–105% of length (app
   94–95%), with the fins' own balances putting their load at about 94% (from the hinge moments). The body-alone
   lift that grows with the angle acts at 90–100% of length at 4–6°, 72% at 12° and 67% at 20° on this body, but at
   or ahead of mid-body on R-474's two ogive-cylinders (figures 19 and 20), so moving it aft is not general; not
   done. The CP errors across all finned rockets split in sign (forward on TM-2005-213541, RM D-3182, TM X-653 below
   Mach 1, the Arcas above Mach 2; aft on the Aerobee and the RM-10), and no single term tried (subsonic carryover,
   the crossflow's size or position, fin lift) improves both groups. In flight, the pitch frequency read from the
   Harvey Mudd College flight computers' gyros matches the app's within 3% on the Adventurer (both J flights) and is
   5–10% below it on the Vulcanite: no sign there that the app understates stability.
8. **Rounded and hand-finished fin edges.** The rockets with rounded fins need about 9% more drag than the
   model gives them on average, with wide scatter (see "Where the remaining apogee error sits"). The EZI-65 (0.25 in
   rounded fins, 3.6% of the chord) is 6% high (9% before build 350's measured rounded leading edge, gap 19).
9. **Very short bevels.** With bevels of about 1% of the chord, as on the Kinsel A-601, linear theory would give
   more drag than a square edge, so each bevel is capped there. How a nearly square bevel really behaves between
   the two is open (the Kinsel A-601 is 4% high).
10. **Fins from Mach 1 to 2.** From build 342 a sharp-edged fin's wave drag is linear theory for its own outline
    and section (the area rule), which six wings measured in flight follow (NACA TN 3697). What is still off: the
    two tapered wings of aspect ratio 4 there have 0.003 to 0.007 more drag (on the wing area) than the theory
    from Mach 1.2 to 1.5, as their report also finds; TR R-100 figure 5's 45° fins stay level from Mach 1.05 to 3
    where the theory peaks at Mach 1.4 and falls away (0.014 under at Mach 1.1, 0.017 over at Mach 1.5, 0.02 under
    past Mach 2.5, on the body's cross-section; the report says it did not try for accuracy); the Arcas fins (on
    a 15° boattail, with grit strips) add 0.06 more at Mach 1.5 and 0.03 more at Mach 1.8 than the app gives.
    **The RM-10's fins (60°, constant chord, circular-arc sections 5% thick along the flow) do not show the
    theory's peak.** Linear theory puts a broad rise in their wave drag from Mach 1.8 to 2.6, centred on Mach 2
    where the Mach line lies along both edges (0.058, 0.083, 0.063 at Mach 1.8, 2 and 2.6, on the body's
    cross-section). The full-scale vehicle's total drag in flight (RM L55H02) falls smoothly through there, and
    the app goes from 5–7% too little at Mach 1.2–1.6 to 13–15% too much at Mach 2–2.2; the report's own
    breakdown leaves the fins about 0.03 to 0.045 of wave drag at every Mach number from 1.2 to 3, and the
    half-scale model in a tunnel (RM E50D28) has 0.014 to 0.036 less than the app from Mach 1.5 to 2. Averaging
    the theory over the band of Mach numbers where the flow normal to the edge is transonic (tried, not kept)
    takes only 0.008 off the peak: it is the level past the peak that is high, not a narrow spike. TR R-100
    figure 5's thinner 45° fins say the opposite past their peak (measured above the theory at Mach 2.5 and 3),
    and TN 3697's wings, measured up to Mach 1.7, do show the peak the theory gives where the Mach line reaches
    their thickest line. So nothing was changed; a fin whose leading edge the Mach line has just passed is where
    the fin drag is least certain.
    **60° delta wings in flight (NACA TN 3650, added in build 354): too much drag from Mach 1.1 to 1.4, while the
    leading edge is well inside the Mach cone.** Five wings on the same body, the wing's own drag measured (winged
    less wingless model, Mach 0.7–1.6). On the wing's exposed area, scored polished (the app's friction on them,
    0.006, is then the report's own estimate): the 3% double wedge within 0.0022 from Mach 1.2 to 1.5 and 0.0035
    low at 1.6; the 6% double wedge 0.002–0.004 high at Mach 1.1–1.4, 0.001 low at 1.5 and 0.0035 low at
    1.6; the 6% wedge with its ridge at 20% 0.005 high at Mach 1.1–1.2 and within 0.0016 from 1.3; with its ridge
    at 80%, 0.006–0.011 high at Mach 1.1–1.4 and 0.001–0.003 at 1.5–1.6; the NACA 65-006, entered as the app's
    airfoil section, 0.012 high at Mach 1.1 falling to nothing by 1.6 (on the body's cross-section, ten times
    these). On the symmetric wedges and the 65-006 the measured drag rises towards Mach 1.6 while the app's
    falls. Where the report draws linear theory (Puckett and Stewart, plus 0.006 for friction: the 50% and 80%
    wedges) the app is within about 0.0015 of it from Mach 1.3 (0.0035 above it on the 80% wedge at 1.2), and the
    measurements sit below the theory from Mach 1.2 to 1.4 and meet it near 1.6. So the excess on these wings is
    linear theory's own while the normal Mach number is 0.55 to 0.7; the report calls the theory's agreement
    qualitative on the 6% wedges and very good on the 3% one. The 65-006 is the lowest of the 6% sections in
    flight, where the app (with any section it can enter) puts a rounded nose above a double wedge. This is the
    same direction as the RM-10's 60° fins (0.014 to 0.036 high, RM E50D28) and TR R-100's configuration 11 with
    its delta fins (gap 15), already 15% high at Mach 1.1. Not changed: a correction needs a source for how far
    below linear theory a subsonic leading edge brings the drag, by Mach number and section. Where to look next:
    NACA's other free-flight delta-wing tests (NACA TN 3081, AGARD model 2: a 60° delta with a 4% circular-arc
    section on a smaller body, total drag only) and transonic theory for such wings.
    **Configuration 11's own fin, flown as a wing (NACA RM L52D29, added in build 354).** The same vehicle flew
    with two of its 60° delta fins replaced by the fin scaled 1.95 times, and with a 60° delta of NACA 65A003
    sections, to Mach 2.6. On the wing's exposed area the bevelled flat plate has 0.0132 falling to 0.0089 from Mach
    1.2 to 2.6; the app 0.0046 too much at Mach 1.2, 0.002 to 0.003 at 1.4–1.8, 0.004 at Mach 2.0 (linear theory's
    peak, where the Mach line reaches the leading edge: the flight shows none), 0.0005 at 2.6. The 65A003 wing is
    within 0.0014 from Mach 1.8 to 2.6. So of configuration 11's excess (0.10 at Mach 1.2, 0.08 at 1.6, 0.07 at 2.0,
    0.05 at 2.4, on the body's cross-section) its four fins account for 0.030, 0.015, 0.027 and 0.009; the body has
    the rest (gap 15).
    **A swept wing of hexagonal section to Mach 3.4, and a 60° delta to 3.6 (NACA RM L56C13, added in build
    354).** A wing swept 56.77° at the leading edge, taper 0.2, 5% thick with wedges over the first and last
    quarter of the chord, on a 5.8 in body: on the wing's area its drag is 0.0188 from Mach 1.4 to 2.0, level,
    then falls to 0.0118 at Mach 3.4. The app has 0.0241 at Mach 1.4 and 2.0 (0.0265 at Mach 1.8, where the Mach
    line lies along the leading edge) and is within 0.0005 from Mach 2.6 to 3.4. So the area rule is right once
    the leading edge is well ahead of the Mach line, and a quarter to a third too much while the Mach line is near
    or ahead of the leading edge, on a second wing and a second section; the flight shows no peak at all. The same
    fins at their own size make the wingless model 21–23% high at Mach 1.4 to 2.0 and 8–13% high from Mach 2.5 to
    4 (finish not given; scored smooth). The 60° delta of 65A003 section is right at Mach 2.4 and 0.001 to 0.0015
    low (on the wing's area) at Mach 3.0 to 3.6, about the reading error; the report finds a round-nosed section's
    drag holds up at high Mach number as Newtonian theory says, where the app's falls as thin-airfoil theory does.
    Not changed: what is wanted is a sourced limit on linear theory's peak for a leading edge near the Mach line.
    Whole rockets: the app is 1–14% low on RM A53D02 (72° fins), 2–7% low on RM L56G24, 1–17% high on the Aerobee in
    a wind tunnel from Mach 2.15 to 7.2 (build 354; until then 7–21% low on a curve with no Reynolds number), and 0–9% high on Proto's flight. A plate fin with a pointed tip and bevels of constant length is
    thick for its chord near the tip, and the theory gives it more drag there than the mean-chord rule did
    (TR R-100's configuration 11, the L500 flight): right for the shape as entered, but it leans on how the
    bevels were really cut.
11. **More test cases.** Each new measured rocket goes in `validation/cases.js`, kept apart from the cases the
    model was tuned on. The Aerobee 150A, RM L55G28a, RM L56G24, TM-2005-213541, the TR R-100 and Arcas drag cases
    and the 23 flights are the check cases so far.
12. **Transonic drag: two models pull opposite ways.** On TM-2005-213541's configuration 3 (stubby fins on a
    straight body, 0.110 in thick at the root tapering to a point at the tip: 3.6% of the mean chord, entered so from
    build 351; until then they were entered 0.110 in all the way out, 6.7%) the app's drag without base is 14% high at
    Mach 0.9 and 17% at Mach 1.19 (20% and 32% with the thicker fins); before build 307, with
    the fins' transonic drag sized from the Arcas model, it was twice the measured value at Mach 0.9. On the Arcas
    short model (fins on a 15° boattail) the app was then 14–27% low from Mach 0.9 to 1.05, where it had been 4–9%
    low; ten of the sixteen transonic check points are that one model, and the band's figure rose from 8.6% to
    12.6%. Build 341's boattail correction (a misprinted coefficient: see Boattails above) accounts for most of
    that: the Arcas is now within 3% from Mach 1 to 1.1 and 15–20% low only at Mach 0.9 and 0.95, where its drag
    rise starts earlier than the app's, and the band is at 10.4%.
13. **Above Mach 5** one rocket checks the whole drag, the Aerobee in a wind tunnel to Mach 7.2 (gap 10). Another model checks parts of it at Mach 6.9 (the RM-10, NACA
    RM L54I03): the body's pressure drag is within 0.001 (0.022 measured), and with the fins on the CP is within
    0.3% of the length and the normal-force slope within 3%. Its total drag there is a laminar boundary layer's,
    which the app does not assume, so it is not compared. Above Mach 1 protuberances have one check (NASA TM X-1771: box-like
    antennas and long fairings, Mach 2.3 to 4.63); nothing checks them from Mach 1 to 2.3, a fully streamlined one, or
    a round stub in a turbulent boundary layer.
    **A cone-cylinder flown to Mach 5.18 (NACA RM E53I04, added in build 354).** A 9.25 in body, 20° cone,
    polished steel, four plate fins, air-launched at 35,000 ft, Reynolds number about 100 million. The cone's
    pressure drag from Mach 1.95 to 4.8 is within 0.003 of the app's (0.112 falling to 0.079). The base drag
    coasting from Mach 3.6 to 4.7 is 0.070 falling to 0.044; the app has 0.008 to 0.010 more. The friction the
    report worked out from a boundary-layer rake, 0.09 at Mach 1.75 and 0.038 at Mach 5.18 (Reynolds number 31 and
    107 million), is the app's: 0.091 and 0.038. The total coasting drag,
    0.215 at Mach 4 and 0.198 at 4.8, lies between the app's with bevelled fin edges (0.200 and 0.171) and with
    rounded ones (0.246 and 0.220); the report does not say how the 0.125 in plate's edges were cut, so the total
    is not scored. The same base at Mach 3.5 to 4 on NACA RM L56C13's body reads the other way (0.063 to 0.068
    measured, the app 0.014 to 0.018 less, on a plot that can be read to about 0.01), so above Mach 3.5 the base
    rule is within 0.02 with no clear lean.
14. **A long body's drag above Mach 3.** On the Tomahawk model without fins (NASA TM X-1684: fineness ratio 27,
    transition fixed) the app's drag without the base is 0.02 high at Mach 2.3 and 0.03 high at Mach 3.95 to 4.6
    (6–8% and 16%; build 351's audit found the case had the body 4.5 in too long, the drawing's longest of three
    lengths, and re-read the points, which had it 7% and 15–18%). Nearly all of that drag is friction. The same report's fins come out within 0.02 at every Mach
    number, and the Arcas body alone (TN D-4014, fineness 16) is within 4% from Mach 2.3 to 4, so this is one model
    so far and nothing was changed. An earlier check by NACA TN 4363's method (grit tall enough for a roughness
    Reynolds number of 600) found the grit strips adequate to Mach 4. Its successor, NASA TN D-3579 (Braslow, Hicks
    and Harris, 1966: the guide these tests sized their trips by), restricts the method to Mach 3 and shows two more
    conditions above it (figure 8): the roughness Reynolds number needed rises from 600 to several thousand by Mach 4
    to 4.6, and a strip only fixes transition near itself once the Reynolds number on its distance from the nose tip
    reaches about 0.26 million at Mach 2.3, 0.37 at 2.96, 0.53 at 3.95 and 0.64 at 4.63. These tests put the nose
    strip at 0.15 to 0.25 million on the free-stream unit Reynolds number (the local value on the nose is somewhat
    higher), so above Mach 3 the bodies may well have been partly laminar behind the strip, with less friction than
    the app's turbulent boundary layer: the Tomahawk reads 6–8% high to Mach 3 and 16% above, TM-2005-213541's body
    1–7% and 13%. From build 354 those points are scored a grade lower (VALIDATION.md). The Arcas body, whose strip
    sat as far forward, does not show it (within 7% at Mach 3.96 and 4.63), so this is the likeliest reading, not a
    measured one.
15. **Whole flight models from Mach 1 to 2: too much drag, and not from the boattail.** Build 341 corrected the
    boattail's pressure drag (a coefficient misprinted in TR R-100: see Boattails above). With it the app has too
    much drag on whole flight models in this range: TR R-100's configuration 11 (8° boattail, delta fins: 5% too
    much at Mach 1.1 rising to 20% from Mach 1.6; it was 9% too little to 9% too much), configuration 36 (4°:
    13–20% too much above Mach 1, 7–14% before), and, worked through but not yet entered as cases, the six models
    of NACA RM L53I01 (5–15% too much) and the model of NACA RM L55F09a (8–19% too much). The excess is not the
    boattail's: RM L53I01's two models with a square base and no boattail have the same 7–15% too much, and what
    its boattails change (a boattailed model's drag less the square-based model's) comes out within 0.001 to 0.027
    with the corrected coefficient against 0.034 to 0.067 as printed. The old, too-small boattail drag had been
    cancelling it. What has been found of it:
    - _Base drag behind a boattail of 7° to 9°:_ up to 0.02 too much above Mach 1.1, and near 0.035 too much from
      Mach 0.9 to 1 on RM L55F09a's model, whose measured base pressure is above free-stream there (24 points:
      RM L53C02, RM L55F09a, RM L56K22, with RM L51F29 in support). Measured base pressure rises with the
      boattail's angle; the rule used (the plain body's base pressure times base over body diameter: TR R-100,
      also Hoerner's and Missile DATCOM's) has no angle in it. Love's method in RM L53C02 has, but needs the Mach
      number and pressure on the boattail just ahead of the base, and covers supersonic speeds only. Not done.
    - _Friction on small polished fins (found)._ The app takes every boundary layer as turbulent from its leading
      edge unless the design is set to natural transition. TR R-100's small models carry three fins of 1.8 in chord
      at a chord Reynolds number near a million, and its data sheets put their measured drag on its "turbulent
      body, laminar fins" line. Eight of its bodies that close to a point (no base: configurations 9, 17, 26, 35,
      39, 48, 51 and 53), where the drag below Mach 1 is nearly all friction, have 3% to 42% too much drag with
      turbulent fins (26% on average over seven; configuration 48 closes at 29° and is left out), 14% too little to
      21% too much with natural transition (6% too much on average) and 21% too little to 12% too much with fully
      laminar fins. The body's friction shows no steady offset. RM L53I01's six models go from 8% too much drag to
      2% with natural transition on the fins, and are entered as check cases that way. This is a property of
      polished models, not of the default: the measured flights below Mach 0.8 (painted rockets) average 3.7% with
      a little too little drag as it is.
    - _The large models are not explained by it._ Configurations 11 and 36 have fins of 7 and 9 in chord, at 5 to
      9 million: natural transition takes 1 to 3 points off their 13% to 19% too much drag from Mach 1.3 to 2.
    - _Noses 3 diameters long (checked, not the cause)._ NACA Report 1386's seven noses alone, Mach 1.24 to 3.67:
      the app was 0.007 high on average and within 0.012 except at Mach 1.24 on the ogive (0.019) and the paraboloid
      (0.025); with build 355's CFD tables it is 0.005 off. Its second-order theory for noses 2 to 7 diameters long agrees with the app within 10% at Mach 2.5
      and 3.
    - _Slender noses below Mach 2:_ for RM L53I01's parabolic nose 7.13 diameters long the app has 0.030 at Mach
      1.2 and the report's method-of-characteristics value is 0.015. The app scales every nose shape's drag with
      slenderness by one curve (TR R-100 figure 11); Report 1386 does not reach this corner (Mach number over
      fineness ratio below 0.4). One model. Build 355's CFD tables reach
      10 diameters (15 for a parabola): this nose is now 0.022.
    - _Fin pressure drag (changed in build 342, and not the cause)._ The app held a swept fin's wave drag flat
      at its sonic-leading-edge value; it is now linear theory for the fin's own shape (gap 10). On configuration
      36's 45° fins that takes 0.02 off near Mach 1.1 and adds 0.012 at Mach 1.5 to 1.7 (16.8% too much drag over
      the run, from 17.9%). On configuration 11 it adds: its fins are plates with a nearly pointed tip and a
      trailing-edge bevel 0.375 in long, unswept and steep (9.7° a side), which thin-airfoil theory alone gives
      0.028 at Mach 2; the old rule had cut that down with the leading edge's sweep. The fins' pressure drag there
      goes from 0.031 to 0.043 at Mach 2 and from 0.031 to 0.07 at Mach 1.1 (the report's own estimate, scaled
      from a 6% delta wing: 0.036 falling to 0.020), and the model from 14.6% to 20.3% too much drag.
    - _Configuration 11 at Mach 2,_ piece by piece: the app has 0.330 against 0.265. Friction 0.103 (the report's
      curve: 0.097), fin pressure 0.043 (the report's estimate 0.020), nose 0.083, boattail 0.052, base 0.046. So
      about 0.03 is in the nose, boattail and base together (0.181 against about 0.148), in the range where
      nothing measures a boattail or the base behind it alone, and 0.02 rests on the fins' bevels as sketched.
      The Arcas model without fins at Mach 1.5 and 1.8 (32% and 23% too much drag; 11% and 5% before) is a separate
      matter: its boattail ends in a reflexed lip the app has no part for, and its report (TN D-4014) says the base
      force is unusually low at exactly those two Mach numbers, "particularly for the fin-off condition", because of
      the lip. None of the 23 measured flights has an attached boattail above Mach 0.88, so the apogee figures did
      not move; one flight shared by a flyer has (16° to 0.72 of the diameter, Mach 1.5), and went from 0.3% above
      its measured apogee to 4.3% below.
      **Where configuration 11's excess is (build 354, from NACA RM L52D29 and RM L54C16).** Taking the measured
      wing-plus-interference drag of its own fin off model 1 leaves the body with 0.284, 0.231, 0.210, 0.187 at Mach
      1.2, 1.6, 2.0, 2.4; the app's body alone has 0.343, 0.288, 0.253, 0.220: 0.03 to 0.06 too much (16–25%), falling
      as the Reynolds number rises (11 to 62 million on the length). It is not the afterbody: RM L54C16's 5° and 10°
      boattails with their bases total 0.088 and 0.130 at Mach 1.59 (the app 0.086 and 0.138), which leaves about
      0.11 to 0.12 for this nose and the body's friction together where the app has 0.17 (nose 0.08, friction 0.09).
      A turbulent boundary layer from the nose cannot give so little; long laminar runs on polished bodies in flight
      could (the app's natural-transition setting takes off only 0.003 here, turning turbulent far earlier). NACA RM
      L52B26 (surface condition on fin-stabilized bodies in flight) is the report to read next. Nothing changed.
      **RM L52B26, read (build 354): it does not support long laminar runs.** Its smooth half-scale RM-10s were
      "naturally turbulent", so that idea stays unproven. What it does give is a roughness check in flight: 60-mesh
      sand (0.0098 in grains) on the forward 85% of the body added 0.050 to 0.064 to the drag from Mach 1.1 to
      1.6. The app, which can only make the whole body rough, adds 0.091 (check case `l52b26-sand`); allowing for
      the eighth of the wetted area the flight left smooth that is about 0.080 against 0.055–0.064, a quarter to a
      half too much. The roughness term has no allowance for compressibility; a trial that gives it one (held, not
      applied) brings this to 0.063–0.070.
      **Four more flight models, the same lean (NACA RM L51E18, added in build 354).** Two 8° cone-cylinders with
      4° conical afterbodies and two parabolic bodies, fineness 17 to 25, three 45° fins each, lacquered wood,
      Reynolds number 44 to 152 million: the app is 3–11% high at Mach 1.0–1.1 and 13–28% high at Mach 1.4–1.7,
      the measured drag falling with Mach number where the app's stays level. At these Reynolds numbers the answer
      turns on the finish, which is not given: scored polished (2 µm) in place of smooth (20 µm) the four are 14%,
      6%, 8% and 6% high at Mach 1.4. The report's own estimate fits its measurements with a friction coefficient
      of 0.0017 to 0.0020 on the wetted area, which is a hydraulically smooth skin's. So the smooth setting is too
      rough for lacquered wood on a model this size, and these four and RM L51L03's model are scored polished
      from build 354 (three within 8%, the shortest cone-cylinder 0–14% high; RM L51L03 within 4.3% above Mach 1.2).
      Rescoring all fifteen whole-rocket cases that were scored smooth did not narrow the spread between them
      (10.7 to 11.0 points): the Aerobee and RM L56G24, already low, go 14% and 9% lower, and RM L56C13's two wing
      cases get worse, so those stay smooth. Each rocket's finish is its own unknown; no one setting fits all.
      **Laminar runs and the base behind them (build 354, read and tried; nothing changed).** RM L52E06's finless
      standard body: drag ahead of the base 0.074 at Mach 0.75 and 0.149 to 0.155 at Mach 1.1 to 1.3 (the app 0.105
      and 0.173 to 0.183), base drag 0.155 and 0.221 to 0.225 (the app 0.135 and 0.190 to 0.203); the report says
      laminar flow covered much of the body. Natural transition near a Reynolds number of 6 million subsonic and 10
      million supersonic fits its fore drag; NACA RM L52C24 found a clean RM-10 laminar to 11 million at Mach 1.6, and
      TR R-100 says long laminar runs were seen in flight only on its carefully finished RM-10s (configurations 104 and
      105), not on configuration 11. NACA Report 1036 (Chapman and Perkins, Mach 1.5), figure 27(b), gives the
      turbulent base pressure against boundary-layer thickness: model 1 (l/D = 7) −0.176, −0.179, −0.182 at
      Reynolds numbers 1.27, 2.56, 4.38 million, model 12 (l/D = 5) −0.190 to −0.191 at 1.1 to 2.75 million: about
      0.028 more suction for each unit that ln[(l/D)·Re^−0.2] (the boundary layer's relative thickness) falls. A laminar run to 6–10 million thins the base's
      boundary layer by about a fifth, worth about 0.006, a quarter of RM L52E06's base gap. So the laminar run
      explains its fore drag but not its base, and modelling it alone makes that body 4–6% low; it does not explain
      configuration 11 either. Real rockets are turbulent from the nose (TN 3819; RM L52C24 found transition moved
      forward with any surface flaw), so the default stays. TR R-100's figure 3 band was re-read at 300 dpi: the
      app's middle line is within 0.003 of it; measured flat bases lie above its top edge at Mach 1.2–1.3 (RM L52E06,
      TN D-4821) and at Mach 1.59 and 1.93 (RM L54C16, TN 3708), within it at Mach 1.62 and 1.79 to 1.99 (TN 3708,
      RM E51C06), below it at Mach 1.4 (RM L56C13). The band is for an afterbody of infinite length (TR R-100, after
      TN 3819), which leaves the nose's pressure field ahead of the base as the open question.
      **A fitted flat-base level, tested offline (build 354; not in the app).** Every measured flat, finless base
      but one point sits above TR R-100's middle line: TN D-4821 +0.005 to +0.022, RM L52E06 +0.019 to +0.031, RM
      L54C16 +0.020, Report 1036 +0.002 and +0.011, TN 3708 model 7 +0.006 and +0.014 (its Mach 1.62 and 1.93 curves
      re-read: 0.179 and 0.167 after the drop at the highest Reynolds numbers), RM E51C06 −0.001 and +0.007. The
      curve plus 0.015 below Mach 0.9 and 0.014 from Mach 1 to 2 (fading out by Mach 3) predicts each report left
      out of the fit better on average (0.0148 to 0.0093 over 20 points; four of six reports better) and improves the
      boattails with their bases, which were not in the fit (core 0.008, 0.014, 0.010 to 0.004, 0.009, 0.005). But the
      flights, the final test, did not improve: the 24 measured flights 5.6% to 5.9% (bias +2.0% to +0.6%), the
      seven logged hobby flights 3.5% to 3.7% on apogee and 6.7% to 7.7% on coast drag. Finless, smooth test bodies
      are not a real rocket's base, so it stays out.
16. **Boattails: what is still off.** _Build 354 replaced the boattail's pressure drag (see Boattails above), which
    settles (a), (b) and (d) below as far as the measurements go: short boattails that leave most of the base (TM
    X-1960: mean error 0.019 to 0.004 at 5° to 10°), drag below Mach 0.9 (TN D-4821's boattails with their bases:
    0.013 low to 0.002 low), and curved boattails (RM E51C06: 0.038 and 0.034 to 0.062 and 0.057 against 0.064 and
    0.057 measured; RM L51L03 within 0.011 from Mach 1.2; but see (e): the app flew them curved only from build 355). Over every boattail measured alone the mean error went
    from 0.025 to 0.019 between Mach 0.8 and 1.2 and from 0.019 to 0.012 above; with the base behind it, from 0.008,
    0.014, 0.010 to 0.004, 0.003, 0.008 (core cases, three speed bands). What is left: RM A57I09's long 6° boattail
    from Mach 1 to 1.2 (0.099 to 0.140 measured, 0.069 here); TN D-4821's 10° boattails at Mach 0.9 (0.02 to 0.04
    low); the base behind a boattail, where three rules with the angle in them (Love's, TN 3819; and two fitted forms)
    were tried on every base and total measured and none predicted the reports left out better than the present one;
    and RM L56K22's totals near Mach 1, 0.03 to 0.06 above measured (its bases read near free-stream pressure there).
    Whole models with boattails, which the app already gave too much drag (gap 15), get 1 to 4 points more: RM
    L51L03's, the one whose boattail pressures were measured in flight and now agree, goes from 0% to 18% too much
    above Mach 1.15, so its earlier agreement was the old boattail drag hiding an excess elsewhere on the body. None
    of the 24 measured flights has an attached boattail, so their apogee figures did not move. One flight shared by
    a flyer has (the CT Concept 98: a 16° cone to 0.72 of the diameter, Mach 1.5): 0.9% below its measured apogee to
    4.1% below, 0.7 points of it from the change above Mach 1 and 2.5 from the share below Mach 1. That share was
    fitted to boattails of 3° to 10°; at 15° to 16° RM L56K22's cones have the suction but their bases read at or
    above free-stream pressure, and the Arcas model is 12.5% high below Mach 0.8 with it (8.0% without). Fading the
    share out between 10° and 15° (trialled, not applied) gives the Concept 98 −2.4% and the Arcas 8.0%. That flight
    cannot settle it: with its paint taken as 20 µm in place of the 40 µm filed, it is 1.2% above. The earlier notes
    follow._
    (a) Short boattails of 3° to 10° that leave most of the base (0.65 to 0.94
    of the diameter): 0.01 to 0.02 too little pressure drag at Mach 1.2 to 1.3 (NASA TM X-1960, 10 boattails; the
    15° ones are within 0.01). The equation's factor for the base's size, 1 − (base radius / maximum radius)⁴,
    falls off faster than these show as the base nears full size. (b) Below Mach 0.9 the app gives a boattail no
    pressure drag. RM L56K22's cones have 0.02 to 0.04, with about that much less base drag than the app gives,
    so the two together agree within 0.03 up to 8°; TM X-1960's 15° boattails have 0.06 at Mach 0.5 rising to
    0.15 at Mach 0.9, which the app does not have. NASA TN D-4821 (added in build 354: 3°, 5° and 10° cones 1.0 and 1.5 diameters long
    behind a cone-cylinder, turbulent, Mach 0.4 to 1.3) gives the boattail and its base together: below Mach 1 the
    app is within 0.011 on the 3° and 5° ones (low at all but one point), as it is on the plain cylinder's base
    there until Mach 0.9 (0.141 to 0.157 measured, the app 0.136), and on the 10° ones 0.011 to 0.020 low to Mach 0.6, 0.024 to
    0.030 low at Mach 0.8 and 0.049 to 0.065 low at Mach 0.9, where their drag climbs steeply (0.049 to 0.097 for
    the shorter one) and the app's does not. At Mach 1.25 and 1.3 the 10° ones are within 0.003 and the others
    0.009 to 0.019 low. So a tail cone of 10° or more has too little drag from Mach 0.8 to 1 by up to 0.065, and
    gentler ones are right to 0.01. The same report recessed the bases: a cavity a quarter of the base radius deep
    or more raises the base pressure coefficient 0.01 to 0.03, less base drag than a flat base by a tenth to a
    fifth, which the app does not model (a motor mount set forward of the tail end is such a cavity). (c) A conical boattail alone at Mach 1.59 is now measured (NACA RM L54C16, added in build 354: 5° and 10°
    cones to 0.67 of the diameter in a free jet, Reynolds number 17.8 million): pressure drag 0.034 and 0.087, the
    app 0.034 and 0.086; base drag behind them 0.053 and 0.041, the app 0.052 for both (it has no angle in its
    base rule: 0.011 too much behind the 10° cone); the square-based body's base 0.195, the app 0.175. So the
    equation holds between Mach 1.4 and 2.5 at this one Mach number; David Taylor Model Basin Aero Report 857
    (Patterson, 1954: conical afterbodies, Mach 0.40 to 2.47) would fill in the rest. (d) Curved boattails get about half their pressure drag above
    Mach 1.5 (found in build 354, not yet modelled). NACA RM E51C06's model 1 ends in a 12 in parabolic boattail
    to 0.61 of the diameter, leaving the cylinder with no slope and steepening to 11.1° at the base: measured
    0.064 and 0.057 at Mach 1.79 and 1.99 (model 1's fore drag less model 2's, which has a cylinder there), the app
    0.038 and 0.034 (check case `e51c06-boattail-pressure`). The RM-10's longer parabolic afterbody, 4.8° at the
    base, shows the same (0.027 measured at Mach 1.5 to 1.6 and 0.0235 at 1.8 to 2 in the same tunnel, RM E51C06 figure 9 from RM E50D28 and its companion
    RM E50C10; 0.014 in the app). The boattail equation takes its slope from the tail cone's end radii only, as
    if every boattail were a straight cone (5.6° on model 1), and a curved one steepens towards the base, where
    the flow turns most. The base drag behind model 1 is 0.006–0.013 too much, so its total drag comes out within
    3.4%. A curved boattail's shape also doesn't survive import: a design that
    is only a nose, tubes and a tail cone is read into the quick form, which rebuilds the tail cone straight. Kept
    as segments instead (trialled, not applied) it would add 0.001–0.002 of friction on these bodies and move the
    RM-10's CP 0.6% of the length forward (towards the measurement); the boattail term would not change. A third body
    says the same (NACA RM L51L03, free flight, added in build 354): a parabolic boattail to 0.44 of the diameter,
    ending at 17.5°, with fins on it, has 0.184 to 0.133 of pressure drag from Mach 1.05 to 1.6 by integrated
    pressures; the app 0.135 to 0.088, two thirds of it. Over the three bodies the measured drag is 1.4 to 1.9
    times the cone's between the same end radii, most on the gentlest (the RM-10). That report also gives the
    method of characteristics for its body at Mach 1.4 (0.134 against 0.157 measured, and linear theory 0.184).
    Below Mach 1 the same boattail has 0.06 to 0.08 of pressure drag where the app has almost none, though the
    nose's suction (−0.035) takes half of it back, and the app's whole rocket is 17–18% high there. A model
    for the shape needs a source: second-order or method-of-characteristics theory for curved afterbodies, checked
    against these two bodies.
    (e) _Curved tails flown as cones, found and corrected Dec 25 (build 355)._ The calculation above was right when
    given a curved tail, but a design that is only a nose, tubes and a tail had its tail straightened on import, so the
    app flew a cone. The check cases, which go through the same import, showed it. With the outline kept, the tail's
    pressure drag is 0.010 too little on RM L51L03 (0.050 before), 0.001 on RM E51C06 (0.018) and 0.011 on the RM-10
    (0.016, body pressure drag). Alone that gave the whole bodies too much drag (RM E51C06's model 1 11% instead of 1%),
    because the base behind a curved tail had too much too: NACA RM L51F29's five parabolic tails (check cases
    `l51f29-1` to `-5`), all closing to 0.437 of the diameter, have base pressure coefficients from 0 to −0.096 at Mach
    1.2 as the slope they end at goes from 8.8° to 3.3°; the app gave −0.086 for all. So the diameter ratio in the base
    rule is raised to the slope at the base over the tail's mean slope (1 for a cone, which is unchanged, to 2 for a
    parabola). Their mean errors go from 0.016, 0.013, 0.009, 0.005, 0.002 to 0.008, 0.004, 0.001, 0.004, 0.011, and RM
    E51C06's base from 0.010 to 0.004. No constant is fitted, but the form was chosen after seeing the data. What is
    left: the RM-10's base is 0.009 to 0.016 low above Mach 1.8, and the gentlest tail's 0.011 low. A tail that is
    gentle on average but steeper than about 15° at the base is still taken as fully attached. Love's method (TN 3819)
    is right on the RM-10 above Mach 1.6 and fails below 1.4.
    RM L51L03's whole rocket then read 9–16% too much above Mach 1.2 (12–19% with (f)). Its figure 11 says where, at Mach
    1.4: body friction 0.055 against about 0.04 (what the report has left over once the other parts are taken off), the
    nose 0.026 (0.022 since the CFD tables, as exact theory has it) against 0.015 by a coarse hand calculation, the tail 0.147 against 0.157 measured and 0.134 by characteristics,
    the fins 0.061 against about 0.05, the base within 0.003. So the excess is spread over the nose, the fins and
    the friction, not in the tail. The report adds that the one model with pressure orifices had about 20% more drag than
    the three whose mean is plotted. None of the 30 measured flights has a curved tail.
    (f) _A tail right behind the nose has too little pressure drag (Dec 25)._ The app works out a tail as if an endless
    tube were ahead of it. Close behind a nose the air is still below free-stream pressure, and that suction acts on the
    tail too. NACA RM E50D10's figure 4, read on the chart's own grid and added up along the RM-10's tail, gives 0.0226,
    0.0241 and 0.0223 at Mach 1.59, 1.78 and 1.98; the app 0.0191, 0.0179 and 0.0168; the same method started at the nose
    tip 0.0239, 0.0226 and 0.0214. RM E51C06's figure 9(d) agrees (about 0.0235 at Mach 1.8 to 2, 0.027 at 1.5 to 1.6). On
    RM A57I09's boattailed body at Mach 1.2, the app's own SU2 run with friction gives 0.0754, the method from the nose tip
    0.0752 and the app 0.0711. Fixed the same day: behind a nose and tubes of its own diameter, the tail is worked out with
    the body ahead of it. Checked against 108 frictionless SU2 runs of nine bodies (`tools/su2-long-tails`; a finer grid
    and a farther outer edge move the tails by 0.0003 or less): the body's pressure drag was 0.0064 off on average from Mach 1.2
    to 2.4 and is 0.0021 off; at Mach 1 to 1.1 0.0144 and now 0.0102. The effect is gone 6 to 8 diameters of tube behind
    the nose. The measurements are split, 15 checks closer and 15 further: RM L53I01's tails 5 diameters long go from
    9.9% and 10.2% too little drag to 6.5% and 8.4%, the RM-10's body pressure from 0.015 too little to 0.011, while
    RM L53I01's short tails go from 3.9% and 0.8% off to 5.8% and 3.6%, RM E51C06's model 1 from 3.1% to 4.9% too much
    fore drag, and RM L54C16's cones from 0.006 and 0.013 too much to 0.012 and 0.017 (not explained: SU2 agrees with the
    app on cones like them). RM L53I01's own breakdown, 0.059 for a long cone at Mach 1.2, comes from estimated parts; SU2
    gives 0.036. The RM-10's nose, from the same chart, measures 0.023 to 0.024 (0.021 to 0.0255 by side) at Mach 1.78 and
    1.98; the CFD tables have 0.019.
    (g) _Curved tails below Mach 1 (Dec 25)._ The share of the Mach 1.05 drag that a tail has below Mach 1 was fitted to
    cones, whose corner at the start chokes the air early. A tail that leaves the tube smoothly keeps a low drag to about
    Mach 0.9 and then climbs to Mach 1.05. The shape of that climb was first taken from RM A57I09's S-shaped tail (shares of 0.02 at
    Mach 0.9, 0.28 at 0.95, 0.48 at 0.97, 0.80 at 1.0). RM L51L03's parabolic tail was read afterwards (figure 11(a), check
    case `l51l03-body-pressure`): its body's pressure drag at Mach 0.8 to 0.93 was up to 0.034 too much in the app and is
    now 0.003 to 0.009 too little, 0.021 too little at Mach 0.95 and right at 0.98 and 1.02. It also shows the 0.15 floor
    is real: 0.16 to 0.20 of the Mach 1.05 value at Mach 0.8 to 0.9, where SU2 without friction has none. The whole
    rocket at Mach 0.9 goes from 54% to 26% too much; the RM-10 at Mach 0.92 from 0.8% too much to 2.5% too little. From
    Mach 1.05 the same body's pressure drag reads 0.023 to 0.037 too much, but the report's nose drag there is negative,
    which it calls impossible, and SU2 has 0.177 at Mach 1.4 against the app's 0.180 and 0.151 measured. Still
    open: short, steep cones have too little drag at Mach 0.9 to 1.05 (0.023 to 0.045 below SU2 on one 1.78 diameters long
    closing to 0.44). A57I09's shares are of its
    Mach 1.05 value, which that tunnel's walls had raised (its points from Mach 1.0 to 1.2 are no longer scored), so what
    the climb rests on is RM L51L03 and SU2, not A57I09.
17. **Lift of swept fins on a tapering afterbody: still too much, and the CP too far aft.** Until build 341 every
    fin had thin-airfoil theory's lift slope above Mach 1, 4/β with a rectangular wing's tip loss. That is right
    for an unswept fin and for any fin well past its Mach line, and too much for a swept fin whose leading edge is
    still behind it. On the RM-10 (60° fins of constant chord, the Mach line ahead of the leading edge until Mach 2) the normal-force slope with fins was 42–61% high from Mach 1.49 to 1.98 and the CP 5.4–6.6% of the length
    too far aft (NACA RM E50D28's tunnel data as RM L54I03 collects them). From build 342 the fin's own lift comes
    from linear theory's charts for its taper and sweep (Lift above): 27–40% high and 4.5–5.3% too far aft; at
    Mach 6.9, 6% and 1.1%. The other rockets' checks moved by under a point. Build 350 corrects the fins' lift on the
    body (Report 1307's planar value had been taken for every fin, not every pair: twice the report's): 17–33% high
    and 4.0–4.9% too far aft; at Mach 6.9, 4.4% and 0.7%.
    What is left is not the fin's own lift (the chart's 1.93 per radian on the fin area at Mach 1.5 against about
    1.8 implied by the measurement) but what the app adds for the body beside the fins (NACA Report 1307's K_W(B) +
    K_B(W) for a body of constant diameter), still more than the measurement implies (about 1.13 times the fin
    alone). These fins sit on an afterbody that tapers from 0.81 to 0.61 of the diameter along their root, with a
    boundary layer the reports put at an inch or more on the 12 in vehicle; Report 1307 has no case for either.
    One model, so nothing was fitted to it. It is the unsafe direction: this rocket's stability margin is
    overstated by about half a body diameter from Mach 1.5 to 2. The chart values were read by eye, to about ±0.1
    in 4.
    Build 351's audit added the same figure's body-alone line as a check (0.021 to 0.028 per degree from Mach 1.49
    to 1.98; the app is 14% low on average). With it the lift the fins add can be taken straight from the
    measurements: 9.5 per radian at Mach 1.49 falling to 7.5 at Mach 1.98, 22% less, where the app's addition goes
    from 11.4 to 10.7, 6% less. So the excess grows with Mach number, from 1.2 times to 1.4 times, which a single
    interference factor that is too large would not do; the fin's own slope near the Mach number where its leading
    edge turns supersonic (Mach 2 for 60°) is the other place to look. Nothing was changed.
18. **What was tried in build 342 and left alone, and why.**
    - _Base drag behind a boattail by Love's method_ (the boattail's end pressure and local Mach number, then the
      cylinder's base-pressure ratio there: NACA TN 3819). Worked through on 29 measured points with the app's own
      shock-expansion pressures: 0.114 in Cd off on average, against 0.010 for the rule in use. The method needs
      the pressure at the end of the boattail, which nothing here gives reliably below about Mach 2. The rule in
      use is up to 0.02 too much behind 7–9° boattails near Mach 1.2 and otherwise close.
    - _What fins do to the base_ (gap 1). On the RM-10's own base the app has 0.006 where the tunnel measured
      0.004–0.007. The 0.02 once quoted here came from a check case with a plain cylinder for a body.
    - _A boattail's pressure drag below Mach 0.9._ On 3–8° cones the app has none but too much base drag, and the
      two together are within 0.025 of RM L56K22. On 16° cones the two together are 0.024 too little at Mach 0.8
      and 0.059 at Mach 0.9. NASA TM X-1960 gives the pressure part for boattails 0.6 diameters long (15°: 0.068
      at Mach 0.5, 0.112 at 0.8, 0.153 at 0.9; 10°: 0.048, 0.062, 0.10; 5°: 0.023, 0.027, 0.035) but not the base
      behind them, so a rule for steep boattails would rest on a guessed base. A tail cone steeper than about 10°
      has too little drag below Mach 1 in the app.
    - _Friction in flight._ With the skin taken as cold the full-scale RM-10 goes from 5–7% too little drag to
      within 4% at Mach 1.2–1.6, and from 13–15% to 21–24% too much at Mach 2–2.2: friction is not what is off at
      Mach 2. The Tomahawk body says too much friction above Mach 3 (gap 14), the RM-10 report's own friction
      says too little. No change.
19. **Rounded fin edges near Mach 1 (found Nov 22; the leading edge changed in build 350).** The one flight
    measurement here of a rocket with flat rounded-edge fins through Mach 1, the NACA standard test body (NACA TN
    3697 figure 5 with RM L50I08a figure 4(b), check case `tn3697-body`), had the app within 4% below Mach 0.93,
    7–13% too little drag at Mach 0.95–1.05, and 12–21% too much at Mach 1.4–1.8. Since build 350 it is within 2%
    to Mach 0.95, 4–9% too little at Mach 0.97–1.0, and 10–15% too much at Mach 1.2–1.6 (mean 6.5%, bias +3.9%,
    was 8.6%, +1.8%; 7.7%, +5.3% with the measured leading edge alone). Findings:
    - _Build 350: the rounded leading edge follows a measured curve._ The pressure drag of a cylinder's front half
      (0–90° from the stagnation point), on its frontal area, against the Mach number normal to the edge: 0.11 up
      to Mach 0.3 and 0.16 at 0.5 (NACA TN 2960, Gowen and Perkins, figure 5, pressures integrated), 0.22 at 0.6, 0.32 at 0.7,
      0.42 at 0.8, 0.57 at 0.9, 0.65 at 1.0, 0.73 at 1.1 and 0.83 at 1.2 (NASA CR-149372, Macha, figures 8a and
      8b), then a straight line into modified Newtonian theory's (2/3)·Cp,stag, reached at Mach 1.49, where TN 2960
      measured 1.01 (1.16 at 1.98, 1.24 at 2.9). Graham's sonic 0.70 (ARC R&M 3465) agrees with Macha's 0.65 within
      the two programs' scatter. Holder and Chinneck (Aeronautical Quarterly 4, 1954) measured the nose drag of a
      semicircular-nosed flat plate at 1.0–1.07 from Mach 1.42 to 1.79, the cylinder's value: on an unswept edge the
      plate behind the round doesn't change it. A swept round edge is taken by the independence principle (the
      edge-normal Mach number, the drag times cos²Λ); no measurement of a swept round edge in supersonic flow was
      found to check that. The front half's low-speed pressure integral is negative with the flow attached (−0.31),
      so 0.11 is the measured value with the boundary layer as these cylinders had it, not an attached-flow one.
      Effect: the 23 flights 6.1% (+2.5%) to 5.8% (+2.1%), below Mach 0.8 3.8% to 3.2%, above 1.2 8.4% to 8.0%
      (EZI-65 +9.5% to +5.8%, Torrent +15.3% to +12.9%, Gibb +1.2% to 0.0%, Raven +22.6% to +22.1%); the shared
      flights 0.9% to 0.6%; the logged hobby flights unchanged; the transonic drag check cases 7.9% (−3.2) to 6.8%
      (−1.8), above Mach 1.2 9.8% to 10.2%; `l50e19a-body` 12.6% (−4.2) to 11.3% (0.0). What is left on this body,
      too much drag from Mach 1.2 to 1.6, is mostly the step the old model already had (+6…+12% there before,
      +13…+17% now): either the swept edge has less than the independence principle gives or something else on the
      body is high there; nothing in hand separates the two.
    - _What the other programs do (Nov 28, not measurements)._ RockSim 11 flies the same 29 mm rocket (Mach 0.77)
      to within 0.5 ft whether its fins are square, rounded or airfoiled, so its fin section does not change its
      drag at that speed. RASAero II, on Raven with the leading edge swept 0°, 45° and 68° (tip chord 0, same span),
      gives square edges 0.28, 0.25 and 0.21 more drag coefficient than rounded at Mach 0.3, and 0.59, 0.36 and 0.24
      at Mach 1.5: its edge terms fall with sweep about as cos Λ, less steeply than the independence principle's
      cos²Λ with the edge-normal Mach number. No measurement of a swept round edge was found to say which is right.
    - _NACA RM L52E06 (Hart, 1952) splits this rocket's drag (found Nov 28; check cases `l52e06-body`, `-fins`,
      `-base`)._ The same body and fins flown with and without the fins, Mach 0.7–1.35, with base pressures. The body
      without fins is right in the app (2.4%, within 0.01 above Mach 1; the plain base 0.024 low and the fore drag
      about as much high). **What the fins add is where the excess is:** measured 0.106 subsonic (with 0.038 of
      base relief in it), 0.117 at Mach 1.05, falling to 0.063 at 1.3 and 0.062 at 1.35; the app had 0.085, 0.119,
      then 0.150 at 1.3 (friction 0.044, the rounded leading edge 0.038, the square trailing edges 0.043, the fins'
      added base suction 0.014). Build 350 drops the last for flat-sided fins (gap 1): fins 0.050 → 0.041 Cd mean,
      TN 3697 body 7.7% → 6.5% (bias +5.3 → +3.9), RM L50E19a body 11.3% → 10.5%. Tried and not adopted:
      (1) a square trailing edge within a quarter of a root chord of the base taking the body's base pressure
      instead of the two-dimensional one (reasoning only: its wake joins the base's dead air; TN 3550's wing, whose
      edge is far from the base, keeps the 2-D value): with the change above, fins 0.026 (+0.011), TN 3697 body
      5.1% (+0.5), RM L50E19a body 10.0% (−4.7), the 23 flights unchanged; applied to rounded trailing edges too it
      takes Raven to +23.5%, Torrent +14.1%, Rabia +7.8% and the flights to 6.0%. (2) Half the swept rounded
      leading edge's drag closes what is left on these fins (0.025–0.047 too much at Mach 1.2–1.35), but no
      measurement supports it. Both wait for data: a swept rounded edge at an edge-normal Mach number just under 1
      on a flat fin, and a fin trailing edge's base pressure at the rocket's base above Mach 1.
    - _Flat fins above Mach 1.2: what is known and left alone (Dec 25)._ RM L52E06's fins add 0.113, 0.074 and 0.063 at
      Mach 1.05, 1.2 and 1.35 (figure read again on its own grid); the app has 0.134, 0.136 and 0.135. Part by part at Mach
      1.35, from other reports: fronts 0.030 to 0.048 (app 0.040), backs 0.040 to 0.053 (0.050), friction 0.020 to 0.045
      (0.045), the fins' effect on the base −0.025 to 0 (0). They add to about 0.11, lowest 0.065, so no one part is shown to
      be wrong, and the measurement itself is a difference of two flights good to about ±0.025. The same fins 0.25 in thick
      (check case `l6k08a-body`) are within 4% in total, and three thin beveled fins in a tunnel (`l55h09-fins`) read 0.007
      to 0.015 too much. So nothing is changed. The measurement that would settle it: the base pressure of a flat-based body
      with and without flat fins near Mach 1.35.
    - _The sweep rule itself, checked (Nov 28)._ The pressure drag of a yawed cylinder's front half against yaw
      follows the edge-normal Mach number: NACA RM A55H31 (Goodwin, Creager and Winkler, 1956, figure 12) at Mach
      3.9 (0.70, 0.41, 0.16 of the unyawed value at 30°, 44°, 60°; the app's rule 0.64, 0.36, 0.12) and, with it,
      Penland's NACA RM L54A14 at Mach 6.86 (0.90, 0.66, 0.36, 0.13, 0.015 at 15–75°; the rule 0.90, 0.65, 0.35,
      0.12, 0.015); NACA RM L56E09 (Beckwith and Gallagher, 1956) found the pressures on cylinders yawed 44.7° at
      Mach 1.98 and 4.08 follow modified Newtonian theory on the normal Mach number. All have the normal Mach
      number above 1. Searched and not found: a measurement with it under 1 (studies of "leading-edge radius" on
      swept wings, NACA RM L52G17, RM A55D11, TN 3172, ARC R&M 3270, are all blended airfoil noses, radius at most
      about 13% of the thickness, where the round costs little; inclined bodies at subsonic crossflow, NACA RM
      L51L20, carry lee-side vortices a fin edge doesn't have).
    - _Before build 350 the rounded leading edge was switched on too late and too hard._ The app gave it nothing until the Mach
      number normal to the edge reaches the section's drag-divergence value (0.93 for these 1.9% fins; Mach 1.32 on
      a 45° edge), then modified Newtonian theory, (2/3)·Cp,stag on the edge's frontal area, by Mach 1.5 here: a
      step of 0.057 in this rocket's drag that the flight does not show. Graham (ARC R&M 3465, 1965) measured the
      pressures on cylindrical leading edges at sonic speed and found them close to p/H₀ = sin θ (θ the surface
      slope), as Chushkin's exact solution gives; over a half-round that is 0.70 on the edge's frontal area at an
      edge-normal Mach number of 1, where the app's Newtonian value is about 0.85, and the drag rises from the
      round's own critical speed (about Mach 0.4–0.6 normal to the edge for a half-round), not the thin section's.
      Macha's cylinders (NASA CR-149372) give the shape of that rise between an edge-normal Mach number of 0.6 and
      1.2, which TN 2960's cylinder pressures (to 0.7, then from 1.49) lacked: build 350 uses both (above).
    - _Smoothly blended round noses cost little; slabs are different._ Graham and Wilby (ARC CP 921, 1967) find a
      round nose blended into a curved airfoil adds little or no pressure drag at Mach 1 to 1.4, because suction
      just behind it acts on forward-facing surface. On a flat slab the surface behind the round is parallel to
      the flow, so that offset is lost; Graham notes the standard estimate (RAeS Data Sheets) rests on cylinders
      and on Holder and Chinneck's blunted flat plates (Aeronautical Quarterly, 1954) at Mach 1.4–1.8. An
      airfoiled fin with a round nose is already treated as sharp-edged in the app, as these reports support.
      Neither finding explains the hand-rounded flights (Raven, Torrent, Rabia): Raven's 68° edges keep the
      edge-normal Mach number under 0.5 in its flight, where the measured curve gives only 0.11–0.16 of dynamic
      pressure on the edge (build 350's change moved Raven from +22.6% to +22.1%). For those the trailing edge
      (rounded, taken as 0.7 of a square edge from turbine-blade data) and the body near Mach 1 remain the suspects.
      The 7–13% too little drag at Mach 0.95–1.05 here is not the fins' thickness (a sharp section of the same
      thickness adds 0.004–0.008) and is still unexplained.
    - _NACA RM L50E19a (Morrow and Katz, 1950) settles part of it._ The same body was flown with three 6% wings of
      aspect ratio 2.7, a slab with a sharp wedge front and a square back, a diamond and a circular arc (check cases
      `l50e19a-body`, `-slab`, `-diamond`, `-circular-arc`). Three findings:
      - _The square trailing edge has too little drag below Mach 1.1._ The slab's base pressure, measured at slits
        in the trailing edge (figure 6), is Cp = −0.55 to −0.60 from Mach 0.65 to 0.95, −0.82 at 0.98 and −0.77 at
        1.0, easing to −0.59 at 1.1 and −0.30 at 1.6. The app's square edge gives −0.26 to −0.28 below Mach 1.0
        and −0.40 at 1.1, and matches from Mach 1.2. That shortfall over the wing's trailing edge accounts for the
        0.09 the app is short subsonic on this wing. The authors warn the central slits may overstate the average
        (their parts added to more than the total below Mach 1.35). Hoerner's formula the app uses is for a
        trailing edge buried in a thick boundary layer; this 0.575 in edge is thick compared with its boundary
        layer and acts like a free 2-D base, where −0.5 to −0.6 is the usual figure. Hobby fins (1/8 to 1/4 in
        thick on 5–10 in chords) sit nearer Hoerner's case. Raising the square edge's subsonic base drag 1.8 times
        (to −0.48, a test only, not kept) cut Raven's error from +22.0% to +19.7%, Torrent's from +14.5% to +13.6%
        and Rabia's from +6.0% to +4.1%, but pushed the subsonic flights further toward too much drag (Cancer
        Descending −3.6% to −6.0%, Blister −5.2% to −7.5%, Gibb +0.7% to −0.9%); overall 6.3% to 6.1%. A blanket
        factor is not justified. What the data do support is the rise from Mach 0.95 to 1.1 (−0.6 to −0.8),
        which the app's blend into the 2-D base (TN 3819, from Mach 0.95 over 0.25) reaches too slowly, and a base
        that depends on edge thickness against boundary-layer thickness (Nash's 2-D data) in place of a single
        formula. **Done for build 355 (Dec 23):** the trailing edge takes TN 3819's two-dimensional curve from Mach 1,
        eased in from Mach 0.95 instead of until 1.2 (`edge2DW`): −0.50, −0.49, −0.47, −0.45 at Mach 1, 1.05, 1.1, 1.2 from
        −0.28, −0.34, −0.40, −0.45, against −0.78, −0.67, −0.59, −0.48 at the slab's slits. NACA TN 3550's three blunt
        edges less its sharp one give 0.37–0.46 at Mach 1 and 0.40–0.54 at 1.05 (±0.07 to ±0.21). The 30 flights 6.41% to
        6.35%, the logged hobby flights unchanged; Falcon 98 16.0% to 15.3%, the standard body 10.0% to 9.1%, TN 3550's square
        back 0.067 to 0.058 Cd; the slab's total goes the other way, 0.051 to 0.069, but the report says its parts add to more
        than it below Mach 1.35. Tried and not kept: a base that depends on the friction layer over the edge's thickness, from
        SU2 above Mach 1 (flights 6.36%, four cases better and six worse) and from the measurements below it (flights 6.24%, but
        the logged hobby apogees 3.5% to 4.0% and their coast drag 6.7% to 8.8%).
        _What each case can and can't say about it._ (1) TN 3550's square back less its sharp one is the cleanest: same body,
        wing and program, so the wing's effect on the base cancels. Measured 0.271, 0.279, 0.256 at Mach 1, 1.05, 1.1; the app was
        0.177, 0.193, 0.155 short and is 0.041, 0.100, 0.107 short. (2) The slab's total scores worse (+0.018 to +0.112 at Mach
        1.05), but it is a winged rocket less a wingless one; with the base relief RM L51A15 measured on another body (next
        note) the errors would be about −0.08, −0.07, −0.05 before and +0.06, +0.03, 0 after. (3) RM L52E06's fins score worse at
        Mach 1.05–1.15 (−0.003 to +0.017 at 1.05). They stand at the base, as hobby fins do, and take 0.016–0.024 off its drag,
        which the app doesn't model; allowing for that, the fins themselves are within 0.01 at 1.05. The whole rocket, which holds both,
        is closer in both programs together: mean error −0.054, −0.025, −0.004 at Mach 1, 1.05, 1.1 before, −0.025, −0.005,
        +0.006 after. (4) A53D02 is a 0.25 in model with one point in the range (−0.006 to +0.026) and its transition setting
        was chosen to fit: weak, but against. (5) The flights are not evidence here: the three that moved were already
        predicted too high, so any added drag helps them, and all three have rounded edges. The 0.7 of a square edge that a
        rounded one takes comes from turbine blades below Mach 0.8. (This note said no measurement here covers a rounded
        trailing edge near Mach 1. ARC R&M 3427 figure 45 does: see the rounded edge, below.)
      - _What a wing adds may hide a change at the base (Dec 23)._ These reports take a wing's drag as the winged rocket's
        less the wingless one's. NACA RM L51A15 measured the base pressure on both: its wing took 0.08–0.10 off the base's
        suction at Mach 1.05–1.18 and 0.02–0.03 at 1.3–1.5. On this body's full-diameter base that would be 0.08–0.10 of
        the drag the diamond, the circular arc and TN 3550's sharp wing seem to lack at Mach 1.0–1.2. A different body, so
        not proof; the app's wave drag there isn't to be lowered on these cases until it is settled.
      - _Linear theory takes over too early on thicker sharp fins._ The app gives the diamond 0.15 and the
        circular arc 0.30 too much drag at Mach 1.05 (about twice the measured pressure drag of each from Mach 1.0
        to 1.2), and both match by Mach 1.5. The cause is `max(lin, peak)`: at the β floor of 0.4 linear theory
        exceeds the Report 1253 transonic chart while (M²−1)/(t/c)^(2/3) is still under 1, which is inside the
        transonic range where that chart, not linear theory, applies. For 6% sections that is up to Mach 1.15; for
        hobby fins of 3–5% it is up to Mach 1.07–1.1. Tried Nov 22 (scratch builds, not kept): (a) the chart alone wherever (M²−1)/(t/c)^(2/3) ≤ 1, swept fins included, takes TN 3697's swept wings from within 0.006–0.033 to 0.016–0.071 too little drag, because the chart's sweep rule (fitted to the RM-10) stands in for the area rule up to Mach 1.3 and more; (b) the chart alone only on fins swept 30° or less (the chart's own wings are unswept), easing back to linear theory past its end as the code already does: the diamond at Mach 1.05 from 0.15 too much to within 0.002, the circular arc from 0.30 to 0.023 too much, but both still 0.04–0.08 too much at Mach 1.1–1.3; the slab 0.02–0.045 more too much at Mach 1.1–1.3; the Arcas (unswept fins on a 15° boattail) from within 2% to 6–9% too little drag at Mach 1.0–1.05; TM-2005-213541 configuration 3 15.0% to 14.3%; none of the 23 flights changes (their sharp fins are swept more than 30°). Not adopted: mixed on the check cases, nothing on the flights, and what is still too much at Mach 1.1–1.3 needs a sourced curve between the chart's end and linear theory, which nothing in hand gives. **Done since (Nov 26, build 347): linear theory held at the sonic plateau.** A sweep of the drag model in 0.002 Mach steps (13 rockets, each fin edge type) showed no jumps anywhere, but on every airfoil, double-wedge and beveled fin linear theory at the 0.4 floor won `max(lin, peak)` from about Mach 0.89, with a flat top from Mach 1.05 to 1.08 (twice the chart at Mach 0.95–1.0 on an Estes Ascender). MIL-HDBK-762 figure 5-132 (transonic small-disturbance theory for a two-dimensional double wedge, in similarity form) gives the curve past Mach 1: the drag sits flat at linear theory's value at χ = (M²−1)/[(γ+1)M²·t/c]^(2/3) = 1 from χ = 0 to about 1.3, is within about 20% of linear theory to χ = 3 and on it from 4. Its plateau in Report 1253's units is 3.0–3.2, McDevitt's measured plateau for long wings 3.07–3.3. So β is now never taken under ∛((γ+1)·M²·t/c) as well as 0.4 (the floor rises above 0.4 on fins thicker than about 3%). Drag the 6% wings add, mean over Mach 0.75–1.5: diamond 0.060 → 0.045 (Mach 1.05: 0.150 → 0.055 too much), circular arc 0.096 → 0.068 (0.298 → 0.172), slab 0.051 either way; transonic fin-drag check cases 0.073 (+0.034) → 0.054 (+0.012); TN 3697, the Arcas, the Aerobee, the other check cases, the 23 flights, the shared flights and the golden snapshot unchanged. Tried and not kept: figure 5-132's own rise below Mach 1 in place of the drag-divergence fade-in (it brings the full value in much earlier; three-dimensional wings don't follow it: circular arc 0.141 too much, diamond 0.057, transonic fin checks 0.078). Still open: the circular arc's 0.12–0.17 too much at Mach 1.0–1.1 (linear theory's 16/3 against 4 for a double wedge; the measured arc and diamond wings have nearly the same drag there), the 2-D theory's rise above linear theory from χ = 1.3 to 3, and the chart's unsourced exponential fade past its end. **NACA RM L51A15 entered the same day (check case `l51a15-wing`):** a large rocket-boosted model with an unswept, tapered 4.5% wing of modified hexagonal section (27.5% of the chord tapering in at each end), aspect ratio 3.04, Mach 0.9–1.55. Mean 0.073 on the body's cross-section, +0.033 bias. (1) The measured drag rises at Mach 0.94–0.98 and peaks at 0.98; the app's rises later (McDevitt's chart, for 63A sections, gives this sharp section about half its measured sonic drag, and linear theory comes in only through the drag-divergence fade-in) and its plateau, from Mach 1.0 to 1.1, is about 25% above the measured peak. Figure 5-132's earlier rise in place of the fade-in makes this case worse too (0.073 → 0.100: earlier, but at the same too-high level), as it did the RM L50E19a wings. (2) From Mach 1.3 to 1.55 the app has 0.035 too much. **`finWave3D` is not the cause:** checked against exact linear theory, worked out independently by the supersonic source distribution (the potential of each strip in closed form; drag from the potential at the section's breaks), it agrees within about 1% for this wing (Mach 1.5: 0.01447 against 0.01454) and for rectangular wings (0.993 of thin-airfoil theory, where the exact answer is 1: on a rectangle the tips relieve the front and back of the section alike, and the drag is the two-dimensional value). This wing's linear-theory drag is genuinely about 1.1 times the two-dimensional value (the trailing edge is swept forward). What the app can't enter is the wing's thickness tapering with its chord: the beveled plate keeps one thickness, which gives this wing 6% more than its real section would (exact theory 0.01454 against 0.01374 at Mach 1.5). The rest, about 0.02–0.03 (8–12%), sits between turbulent friction (the case uses one Reynolds number, Mach 1.1's, for every point; the flight's rose 40% to Mach 1.5) and what the flight measured; the report's own calculation (Nielsen, NACA TN 1487, with Van Driest's friction) fell a little under the measurement, so the measurement isn't below linear theory by much. Not resolved: the sonic plateau's level on a sharp hexagonal section, and why it comes before Mach 1 on this wing but not on RM L50E19a's.
      - _The body itself has too little drag in this program._ These flights read about 7% above RM L50I08a's
        for the same body below Mach 1 (0.357 against 0.332 at Mach 0.75), so the app is 7–13% short there
        (10–17% before build 350) against within 2% of L50I08a; above Mach 1.3 both show the rounded-leading-edge step's excess (+26%
        at Mach 1.5 here before build 350, +23% after). The 7% is between test programs (Reynolds number, finish), not the model.

20. **Falcon 98: the measured coast drag is 20–26% above the app's from Mach 1 to 1.5 (found Nov 30, 2026; open).**
    The first flight in the set with its drag measured through the coast (check case `falcon98-coast`; flight in
    VALIDATION.md): a 4.01 in minimum-diameter rocket, tower-launched, four fins 1/8 in thick at the edges with a
    rounded leading edge swept 65.7° and a blunt trailing edge. Measured against the app (on the flight's own Mach and
    Reynolds numbers): within 4% from Mach 0.4 to 0.7, 0.07 too little at Mach 0.8–0.9, 0.16 at Mach 1.0, 0.21 at
    1.05, 0.17 at 1.2, 0.13 at 1.5. RASAero II's drag for the fins as built is about as far under the measurement (the
    builder's comparison: 0.39 against 0.54 at Mach 0.8, 0.56 against 0.74 at Mach 1.15); its 1/8 in square-slab model
    matches only through its heavy square-edge drag. The app's parts at Mach 1.05: body friction 0.21, nose 0.02,
    base 0.21 (TR R-100's body curve), fins 0.12 (friction 0.07, square trailing edge 0.04, rounded leading edge
    0.003). Checked and not the cause: the accelerometer (its integrated height is within 1.6% of the GPS track; its
    speed within about 2% of the GPS climb rate), the winds (speed over the ground, not the air, moves the drag by
    about 1–3% here), the rocket's wobble (0.3° rms through Mach 1). Not settled: the rocket's mass after burnout
    (the report's 23.42 lb; the drag scales with it), and the motor: the impulse the report rebuilds (15,417 N·s) is
    about 8% above the N1000W's curve, which a burnout mass about 8% too high would also explain, and that would take
    a third of the gap with it. **Tried Nov 30 (scratch build, nothing kept):** (a) the square trailing edge's base at
    Nash's measured two-dimensional value below Mach 0.95 (−Cp 0.62, ARC R&M 3427) and TN 3819's table from Mach 1:
    the subsonic gap closes, the supersonic one stays, and Mach 0.4–0.6 goes 10–24% too high; (b) the rounded leading
    edge's sweep relief at cos Λ in place of cos²Λ (as RASAero II's square-edge drag behaves, gap 19): 0.01–0.04
    less gap; (c) no sweep relief at all: the curve within 0.04 from Mach 1.1 to 1.5 and within 0.10 elsewhere, but
    the flights go from 5.6% to 6.1% (Byrum +3.6% to −6.3%, Blister −5.6% to −10.6%, Raven still +10%), and nothing
    measured supports it (yawed cylinders follow the independence principle, gap 19); (d) (c) above Mach 1 only: the
    flights 5.8%, Don't Debate This −12.5% to −19.9%. What the measurement wants is about 0.15–0.2 more from Mach 1
    to 1.2 on a rocket whose fins' blunt edges total 16% of the body's cross-section, with the drag rise starting at
    Mach 0.95 rather than the body's 0.975 and peaking at 1.05: the same rockets (rounded or square edges, Mach
    1.1–1.3: Raven, Torrent, Rabia) are the ones the apogees put too high. Next: more measured coast drag (the same
    builder's other flights; a Blue Raven flight of an LPV2 to about Mach 1.4 is planned for December 5) and a
    transonic CFD run of the Falcon (STEP export) to see where on the airframe the drag sits.
21. **A drag model rebuilt from the data up, and a sealed test (Dec 6, 2026; nothing changed).** Offline, two
    alternatives were fitted to every measured drag item (154 check cases, 48 TR R-100 configurations, 7 logged
    flights, the Proto coast) and scored by 8-fold cross-validation by source report, with a friction factor per
    report for its unrecorded transition state: (a) the app's own terms with fitted factors (fin linear wave drag
    ×0.65 for airfoil sections, ×0.96 double wedge, ×0.76 other; nose pressure drag ×0.94 above Mach 1.2; rounded
    tip cap ×0.63); (b) a model written from scratch, every term in its own physical form with about 60 free
    constants. Cross-validated, both cut the R-100 bank's error (13.4% to 10.4% and 11.0%); (b) lost on the
    transonic totals of the standard test body and the Arcas, cases the app was itself tuned on. All three were then
    frozen and scored once on 16 R-100 configurations no fit had seen (the bumpy and area-ruled bodies 116 to 175,
    274 points, Mach 0.6–1.3, digitized for this test and checked against each sheet's table): mean error per
    configuration app 25.5%, (a) 27.0%, (b) 27.5%, and the app is best in every subset tried. The two
    configurations with NACA 64A007 fins (141, 175) refute the airfoil factor: app 7%, (a) 17%. What all three
    miss: subsonic drag of 0.085–0.092 on 140 and 147, below their turbulent friction alone (about 0.12; laminar
    runs on polished models, as TR R-100 reports for its finished RM-10s), with 122 at its friction level; separated
    flow on 116 (its drag climbs from Mach 0.6); supersonic drag 14–20% under on the bumpy bodies (the bumps' wave
    drag). These are area-rule research bodies, not rockets, but neither alternative generalized better, so the app
    stays as it is.
    **Where the app sits off centre (Dec 6, offline; nothing changed).** Counting each source report once, the
    app's total drag runs a few percent high on the measured models: median +4.9% below Mach 0.85 (9 sources high, 7
    low), +3.5% from 0.85 to 1.15 (10 and 8), +6.0% from 1.15 to 2.5 (19 and 8), +6.0% above (8 and 3); the 24
    measured flights go the other way (apogees 2.0% high, so their drag a little low). The largest offsets belong to
    sources, not terms: RM L53D14a's eight blunted bodies are 14–48% high from Mach 0.9 to 1.5 at every cap size from 3.5% to 65% of the
    frontal area, so it is not the cap. Factors per term and Mach band fitted to everything and held out by source
    can zero the R-100 bank's and the core cases' supersonic bias, but only by cutting nose and friction drag 10–20%,
    which pushes the watch list, the components and the sealed bodies the other way. Two term-level findings have
    independent support: (a) above Mach 1.2 the app's slender noses carry more drag than both second-order
    shock-expansion (the app's own method above Mach 2) and slender-body theory, which agree with each other: 13% more
    at fineness 6, 22–34% at 7 to 15, and at Mach 2 the app's two methods differ by up to half. Using shock-expansion
    from Mach 1.2 (full by 1.6) wherever the shock is attached takes 1–1.5 points off the supersonic bias of the bank,
    the core cases and Proto's coast, and moves the flights from 5.64% to 5.75%. (b) Boattail pressure drag is low in
    six reports at every Mach number, and below Mach 0.9 the app has none, while the base behind a boattail runs high,
    so the totals mostly agree: a wrong split, which gap 16 describes.
    **What the excess on whole models is (Dec 6, after the boattail change of build 354; nothing changed).** Mostly
    friction: laminar runs the app's turbulent boundary layer does not have. Below Mach 0.9, where friction is
    nearly all of the drag, RM L51L03's model measures 0.100 at Mach 0.8 and the app's turbulent friction alone is
    0.108; with turbulent friction on every model RM L9I30's five are 36% high there, RM L53D14a's 27%, TR R-100's
    28%, the Arcas tunnel model 23%, RM L53K17's 19%, Proto's coast 9%. A transition Reynolds number of 0.5 to 3
    million removes each of those; above Mach 1.2 the same sources need 0.5 to 14 million (22 of 26 sources need
    some laminar run in one band or the other). It cannot be predicted from what the reports record: one transition
    law for all (fitted, each source left out in turn) leaves the sources no better than the cases as scored now
    (mean source bias 9.4% now, 10.0% held out), because RM A57I09, RM L56G24 and RM A53D02 are already low with
    turbulent flow while RM L51L03, RM L52D29 and TR R-100's flight models need 10 million. So it is each model's
    finish, as gap 15 found for the smooth setting, and the default (turbulent from the nose) stays: the measured
    flights do not have too much drag. Two pieces are not friction. RM L53D14a's blunted bodies would need
    laminar flow to 100 million above Mach 1.2, more than friction can give (about 0.03 of drag is left). And the standard test body's four swept flat fins (rounded leading edge,
    square trailing edge, 1.6% thick): the body without fins is within 0.015 from Mach 0.75 to 1.4 (RM L52E06), but
    what the fins add falls from 0.117 at Mach 1.05 to 0.062 at 1.35 where the app's rises from 0.114 to 0.135
    (friction 0.046, leading edge 0.035, trailing edge 0.055). A boundary layer thick beside the trailing edge is
    not the reason: NACA Report 1109 (Chapman, Wimbrow and Kester) covers that ratio for these fins and found the
    base pressure of a blunt trailing edge insensitive to it below Mach 3.1. That leaves the fins' friction and the
    rounded leading edge (gap 19).

22. **Flares behind a tube (Dec 25, 2026; changed in build 355).** The app gave a widening section the drag of a cone
    standing alone. Behind a tube the air turns first as along a flat ramp, with two to four times a cone's pressure,
    and a short flare never gets back to the cone's: a 10° flare from 0.8 of its end diameter has 0.23, 0.20 and 0.14 on
    its added area at Mach 1.75, 2 and 3 behind a long tube, against 0.11, 0.11 and 0.09 for the cone. The measurements
    (NASA TM X-653, figure 4(c), in the library before but used only for stability) sit between the two, because its
    models had their flares 2 diameters behind the nose, whose low pressure reaches them. Given the 20° model's real
    shape the exact solver has 0.402, 0.316 and 0.273 at Mach 1.97, 2.94 and 4.05; measured 0.388, 0.335 and 0.264. The
    app doesn't count that nose effect (0.03 less behind 2 diameters of tube, half that behind 3.4), so on those models
    it is too high: check cases `x653-flare-10` 0.030 (0.038 with the lone cone) and `x653-flare-20` 0.073 (0.094) on the
    body's cross-section. Below Mach 1.5 there is no theory for it here, and one report: the 10° flare has 0.187 and
    0.179 at Mach 1.2 and 1.4 on its added area, the app 0.19 and 0.22. On the flights it moves Don't Debate This from
    12.4% to 13.7% too low and Qu8k from 14.8% to 13.8% too high; the other 28 by nothing. Their flares are fin cans'
    ramps, a tenth of the boundary layer high; the relief used for that was measured on steps, not ramps.
23. **Rail buttons and thick square trailing edges below Mach 1 (Dec 26, 2026; changed in build 355).** Two errors of
    opposite sign that partly hid each other.
    - _Rail buttons had too much drag._ The app gave a button a long cylinder's 1.2. A stub about as tall as it is wide has less, because
      air spills over its free end: 0.70 to 0.79 in five wind tunnels at low speed with the cylinder taller than the boundary layer
      (tabulated in Pattenden's Southampton thesis). Karbon (NAR R&D, 2026) flew one 42 mm rocket with a Blue Raven from a tower
      and with two 1010 buttons, two flights each: the buttons added 0.057 of drag coefficient (10%) at Mach 0.27–0.38, his CFD 0.04 (7%). On the
      button's 74 mm² outline and the layer's mean dynamic pressure that is 0.74, ±0.22 because the two tower flights differ by about 0.025.
      RASAero II adds 27% on the same rocket.
    - _Through Mach 1 the relief goes._ Robertson (Wyle Laboratories WR 69-3, 1969) measured pressures round an 8 in cylinder on
      the wall of a 16 ft tunnel, Mach 0.6 to 1.6. Integrated here (5–8%), as tall as wide: 0.50, 0.65, 1.01, 1.23, 1.21, 1.18 at Mach
      0.6, 0.8, 1, 1.2, 1.4, 1.6; the old formula 1.13, 1.21, 1.45, 1.17, 1.11, 1.13. The first two are probably low for a button (Reynolds
      number 2 million). The ease from 0.75 at Mach 0.8 to the long cylinder's by Mach 1.2 was drawn through these points.
    - _What is not known._ No tunnel test of a real spool-shaped button was found. One cylinder half as tall as its layer (Taniguchi, 1981)
      reads 0.70, which on the free stream would mean about 1.1 on the layer's mean; its reference speed isn't confirmed. The Protuberance part's
      upright cylinder keeps Hoerner's 0.78 and has no rise of its own through Mach 1.
    - _Thick square trailing edges had too little._ Measured suction over Hoerner's rule: about 1 at 1.4% of the chord (0.6 with a rough
      skin, 1.4 smooth) and 1.25 to 1.7 at 4% (NACA TN 2074); 1.5 at 2.7% and 1.8 at 4% (TN 3550, blunt less sharp); 1.5 at 6% (RM L50E19a, blunt less
      sharp); 1.9 at 10% (ARC R&M 3427). The factor in the table above was drawn through them. TN 3550's square back goes from 0.058 to 0.036 off,
      RM L50E19a's slab from 0.05–0.10 too little to 0.02–0.06 too much below Mach 1, RM A53D02 from 7.9% to 6.6%. SU2 failed its check on
      R&M 3427 below Mach 1, so it has no say here.
    - _Rounded trailing edges from Mach 1 have a square one's drag (Dec 26)._ Until then they took 0.7 of it at every speed, from turbine
      blades below Mach 0.8. Two sources say otherwise. ARC R&M 3427 (figure 45: half-round against square, 10% of the chord thick, one
      pressure tap at the middle of the base) has the two together at Mach 1.0 (−Cp about 0.73 and 0.77) and 1.1 (0.62). SU2 (2-D, turbulent,
      a 1/8 in fin, half-round against square) puts the round's drag at 1.05–1.06 of the square's at Mach 1.05–1.2 and 1.03–1.04 at 1.5, 1.05 at
      1.2 on a finer mesh; its pressures at the middle of the base agree within 1%, as the report's do, and the rest is on the round's
      shoulders. Taken as equal; the few percent more is within what a mesh changes. From Mach 1.1 up it rests on SU2 alone; at Mach 2 the runs
      never settled. Rabia +5.2% to +4.1%, Torrent +12.9% to +12.1%, Raven +16.1% to +15.2%, the others unchanged; the 30: 6.2% (+3.0%) to 6.1%
      (+2.9%). Below Mach 0.95 the 0.7 stays, and is unsure: in figure 45 the round has about half the square's suction at Mach
      0.3–0.5, the same at 0.6 and half as much again at 0.9. That edge is thicker than a hobby fin's (2–4%); the report cites tests where
      rounding 3% edges saved drag. SU2 can't settle it: stepped through time it gave 1.01 at Mach 0.4 where the square edge measured 0.62.
    - _Rounded leading edges checked (Dec 26), not changed._ SU2 with friction, on a flat fin's half-round front: a 1/8 in fin is within
      0.04 of the app's curve (on the edge's area) from Mach 0.3 to 1.7, 1/16 in up to 0.06 more and 1/4 in up to 0.08 less at Mach 0.3–0.6. No
      flight moves by more than 0.12%. An edge only partly rounded, its corners a quarter of the thickness, has 0.28–0.29 at Mach
      0.3 where the full round has about 0.1.
    - _Flights, a safeguard rather than the reason._ The 30: 6.3% (+3.2%) to 6.3% (+3.4%). Logged hobby rockets' coast drag, bias: +3.6% now, −1.0%
      with the buttons alone, +5.8% with the edges alone, +1.1% with both. The December 23 trial of a thickness-dependent edge was dropped for
      raising that figure; the buttons are why it did.

## Further reading for the open gaps

Public documents worth working through next, all freely available (NASA's Technical Reports Server, or DTIC reports
marked approved for public release), with the gap each one bears on.

| Document                                                                                                                                                                                                                                                                                                  | What's in it                                                                                                                                               | Gaps          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Box, Bishop and Hunt, _Estimating the dynamic and aerodynamic parameters of passively controlled high power rockets for flight simulation_ (Cambridge Rocketry, 2009; [University of Southampton](https://eprints.soton.ac.uk/73938/))                                                                    | A complete drag build-up for high-power rockets, protuberances and finish included, checked against flights. The closest published work to this app's job. | 8             |
| Rosema, Doyle and Blake, _Missile DATCOM User Manual, 2014 Revision_ (AFRL-RQ-WP-TR-2014-0281; [DTIC AD1000581](https://apps.dtic.mil/sti/pdfs/AD1000581.pdf))                                                                                                                                            | The methods behind the standard semi-empirical body–fin code: body alone, fins alone and their synthesis, with the sources for each.                       | 3, 4, 5, 7, 8 |
| Huerta, _Base Drag of Various Boattail Shapes with Simulated Base Rocket Exhaust_ (BRL MR 1983, 1969; [DTIC AD0855156](https://apps.dtic.mil/sti/pdfs/AD0855156.pdf))                                                                                                                                     | Supersonic base pressure of boattails with a jet, against the Brazzel–Henderson correlation (1966) for power-on base drag.                                 | 1, 2          |
| Pitts, Nielsen and Kaattari, _Lift and Center of Pressure of Wing-Body-Tail Combinations at Subsonic, Transonic, and Supersonic Speeds_ (NACA Report 1307, 1957; [NTRS](https://ntrs.nasa.gov/citations/19930091008))                                                                                     | Fin–body lift carryover (K_W(B), K_B(W)) as it changes with Mach number and fin size, in one framework.                                                    | 4, 7          |
| Jorgensen, _Prediction of Static Aerodynamic Characteristics for Slender Bodies Alone and with Lifting Surfaces to Very High Angles of Attack_ (NASA TR R-474, 1977; [NTRS](https://ntrs.nasa.gov/citations/19770026166)); and NASA TN D-7228 (1973; [NTRS](https://ntrs.nasa.gov/citations/19730012271)) | Body normal force and its center from 0° to 90° and across Mach numbers: slender-body theory plus crossflow drag with a measured crossflow coefficient.    | 5             |
| _Aerodynamic Characteristics from Mach 0.22 to 4.65 of a Two-Stage Rocket_ (NASA; [NTRS](https://ntrs.nasa.gov/api/citations/19650000798/downloads/19650000798.pdf))                                                                                                                                      | Wind-tunnel drag, normal force and CP of a sounding rocket across the whole speed range: a further check case, transonic CP included.                      | 3, 11         |
| Barrowman, _The Practical Calculation of the Aerodynamic Characteristics of Slender Finned Vehicles_ (1967; [NTRS](https://ntrs.nasa.gov/citations/20010047838))                                                                                                                                          | The full thesis behind the Barrowman equations, including the subsonic and supersonic fin methods and the drag build-up that the app's CP follows.         | 3, 4          |
| Finck, _USAF Stability and Control DATCOM_ (1978) and the Digital DATCOM documentation ([DTIC ADA086557](https://apps.dtic.mil/sti/pdfs/ADA086557.pdf); references at [pdas.com](https://www.pdas.com/datcomrefs.html))                                                                                   | The aircraft DATCOM: body and wing–body methods, transonic drag rise and lift, the sources behind much of Missile DATCOM.                                  | 3, 4, 5       |
