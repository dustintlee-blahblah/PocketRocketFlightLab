# How accurate is it?

A simulator is only worth trusting as far as it has been checked. This page collects the checks made on Pocket
Rocket Flight Lab's physics, what they found (including where the app is weaker), and how to run them yourself.
Everything here can be reproduced from this repository; the scripts are in `validation/` and `tests/`. [AERODYNAMICS.md](AERODYNAMICS.md) maps
each part of the model to its source and to these checks.

**Build 288 changed the drag model, and build 304 the center of pressure above Mach 1.** The summary table below,
"Apogee against measured flights" and "Weighed and logged hobby rockets" give the current model's figures (build
307). The sections on OpenRocket, the center of pressure, and drag against wind-tunnel and free-flight data were
worked out with the model before build 288 and have not been redone (that model was removed in build 303; the
`v1.0-build302` tag is the last that can run it); for the current model against those measurements, case by case,
see "How well each part is checked" in [AERODYNAMICS.md](AERODYNAMICS.md). The scripts score the current model.

In short:

| Check                                                                    | Against                                                                                                                                                                     | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apogee, 33 design files                                                  | OpenRocket 24.12, same files and conditions                                                                                                                                 | median +0.9%, typical ±1.5% (65 flights; before build 288, not redone)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Apogee, OpenRocket's own examples                                        | OpenRocket 24.12                                                                                                                                                            | median −0.2%, typical ±2.3% (34 flights; before build 288, not redone)                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Center of pressure                                                       | NASA wind-tunnel data, Arcas rocket, Mach 0.6–4.6; nine finned rockets in all, Mach 0.1–6.9                                                                                 | RMS error 4.1% of body length on the Arcas, 3.8% over all nine (the ± on the stability margin)                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Total drag                                                               | NACA free-flight data (RM A53D02), Mach 0.6–4.6                                                                                                                             | mean error 5.3% (app 3.4% low on average) with its fins entered as drawn from build 351 (flat plates with square trailing edges) and natural transition, which the report measured; 8.4%, the app high, with the default turbulent boundary layer                                                                                                                                                                                                                                                                |
| Fin drag                                                                 | NACA wind-tunnel data (RM-10), Mach 1.5–2.0                                                                                                                                 | 0.021 in drag coefficient, the app high (0.10 measured). Until build 341 this case had the fins a quarter too small on a plain cylinder and showed 0.011                                                                                                                                                                                                                                                                                                                                                         |
| Lift and CP of a rocket with 60° swept fins, Mach 1.5–2 and 6.9          | NACA RM L54I03 and RM E50D28, the RM-10 in wind tunnels                                                                                                                     | Mach 1.5–2: normal-force slope 17–33% high and CP 4.0–4.9% of the length too far aft, the unsafe direction (AERODYNAMICS.md, gap 17): the fins' measured lift falls 22% from Mach 1.5 to 2, the app's 6%. Mach 6.9: 4% and 0.7% of the length; the body's pressure drag within 0.001; the body alone has 14% too little lift on average                                                                                                                                                                          |
| A whole rocket in flight with its drag taken apart                       | NACA RM L55H02, the full-scale RM-10, Mach 0.92–2.8, Reynolds number 60–220 million                                                                                         | Total drag 7.0%: 2.5% too little at Mach 0.92, 9–14% too little at Mach 1.05–1.6, 9% too much at Mach 2–2.2, 3% too little at Mach 2.8. Base drag within 0.007 (0.023 too much at Mach 1.2); the body's pressure drag 0.011 too little; what the exhaust removes from the base 0.014 too little                                                                                                                                                                                                                  |
| Drag, CP and CNα of a rocket never used for tuning                       | Aerobee 150A, manufacturer's data from wind-tunnel tests, Mach 0.1–5                                                                                                        | drag in a wind tunnel at the Reynolds numbers tested (Barrowman 1967, Mach 2.15–7.2) 1–17% high, 8.5% mean; CP 1.1% of length, CNα 6.3%                                                                                                                                                                                                                                                                                                                                                                          |
| Drag of a rocket never used for tuning                                   | NACA RM L55G28a, two fin-stabilized cone-cylinders, free flight, Mach 2.5–3.9                                                                                               | 4.4% and 4.7%, the app low, with the models polished as their noses were; about 9% high with the app's smooth-paint finish (the report gives no finish for the steel body and fins). Until build 351 the case had the fins a tenth too small with sharp default edges and read 1.2%                                                                                                                                                                                                                              |
| Drag that antennas add above Mach 1                                      | NASA TM X-1771, Cajun sounding rocket model, wind tunnel, Mach 2.3–4.63                                                                                                     | 0.014 in drag coefficient on four long fairings (0.045–0.09 measured, on the shroud's cross-section), 0.005 on two raked boxes (about 0.008 measured). The clean rocket's drag without its base 5.1% high, its CP within 0.8% of the length, its normal-force slope within 5.5% (added in build 351)                                                                                                                                                                                                             |
| Drag that fins add above Mach 2                                          | NASA TM X-1684, Tomahawk sounding rocket model, wind tunnel, Mach 2.3–4.63                                                                                                  | 0.013 and 0.009 in drag coefficient on two fin sets (0.20–0.32 measured); the body alone 6–16% high. With fins the CP is 0.6–2.4% of the length ahead of the measured one and the normal-force slope 0–12% high (added in build 351); without fins the CP is 16% of the length ahead at Mach 2.3 and 11% behind at Mach 4.63 (the measured one moves forward with Mach number, the app's does not)                                                                                                               |
| A boattail's pressure drag through Mach 1                                | NACA RM A57I09 (a 6° boattail), RM L56K22 (cones of 3° to 16°) and NASA TM X-1960 (3° to 15°), wind tunnel, Mach 0.6–1.4; NASA TR R-100 figure 13(a), free flight, Mach 1.2 | 0.006–0.024 in drag coefficient, low, on boattails of 3° to 10°; within 0.01 at 15° (0.07–0.14 measured on the 6° one, 0.18–0.24 on the 15° ones). Before build 341 the app gave a third to a fifth of the measured drag: a misprinted coefficient in its source (AERODYNAMICS.md, Boattails)                                                                                                                                                                                                                    |
| A curved boattail's pressure drag, Mach 1.8–2                            | NACA RM E51C06, the RM-10's forebody with a 12 in parabolic boattail, and with a cylinder instead, wind tunnel                                                              | Within 0.002 in drag coefficient (0.064 and 0.057 measured) since build 355 flies the tail with its own curve; 0.018 too little before. The base drag behind it 0.001–0.007 too little, the body's total drag within 2%. The cylinder's base drag within 0.007                                                                                                                                                                                                                                                   |
| A conical boattail alone, Mach 1.59                                      | NACA RM L54C16, 5° and 10° boattails on a cone-cylinder, free jet                                                                                                           | Pressure drag 0.012 and 0.017 too much (0.034 and 0.087 measured); the base behind them within 0.011; a square base 0.020 too little                                                                                                                                                                                                                                                                                                                                                                             |
| A parabolic boattail with fins on it, Mach 1.05–1.6                      | NACA RM L51L03, free flight with measured pressures                                                                                                                         | Tail pressure drag within 0.010 from Mach 1.2, 0.011 too little at Mach 1.05 (0.045–0.058 too little before build 355). The body's pressure drag within 0.009 at Mach 0.8–0.93, 0.021 too little at 0.95. The whole rocket 12–19% too much drag above Mach 1.2 and 26–37% at Mach 0.8–0.9 (AERODYNAMICS.md, gaps 16e and 16g)                                                                                                                                                                                    |
| Drag of a bevelled 60° delta fin, Mach 1.2–2.6                           | NACA RM L52D29, configuration 11's fin flown as a wing, free flight                                                                                                         | On the wing's area 0.002–0.005 too much to Mach 2.2, right by 2.6; a 65A003 delta within 0.0014. The fins are a fifth to a third of configuration 11's excess; the body has the rest (AERODYNAMICS.md, gaps 10 and 15)                                                                                                                                                                                                                                                                                           |
| Drag of a swept 5% hexagonal wing, Mach 1.4–3.4                          | NACA RM L56C13, model 2's wing (its tail fin scaled 2.39 times), and a 60° delta of 65A003 section to Mach 3.6, free flight                                                 | Hexagonal wing: within 0.0005 on the wing's area from Mach 2.6 to 3.4 (0.0164–0.0118 measured); 0.005 too much at Mach 1.4–2.0, where the Mach line is near the leading edge. Delta: right at Mach 2.4, 0.001–0.0015 low to 3.6 (AERODYNAMICS.md, gap 10)                                                                                                                                                                                                                                                        |
| Long flight models with boattails, Mach 1–1.7                            | NACA RM L51E18, two 8° cone-cylinders and two parabolic bodies of fineness 17–25, three 45° fins, lacquered wood, free flight                                               | Within 8% on three of the four (0–14% high on the shortest), scored polished; scored smooth they were 13–28% high at Mach 1.4–1.7. The finish is not given and decides a tenth of the drag here (AERODYNAMICS.md, gap 15)                                                                                                                                                                                                                                                                                        |
| A long body with swept fins, Mach 1.4–4                                  | NACA RM L56C13, models 1a and 1b (fineness 18.75, four 5% hexagonal fins), free flight                                                                                      | 21–23% high at Mach 1.4–2.0 (the fins: gap 10), 8–13% high from Mach 2.5 to 4, finish not given; base drag within 0.005 at Mach 2–3, 0.011–0.018 low at Mach 1.4 and 3.5–4                                                                                                                                                                                                                                                                                                                                       |
| A cone-cylinder to Mach 4.8                                              | NACA RM E53I04, a 9.25 in air-launched vehicle, free flight, Reynolds number about 100 million                                                                              | Cone pressure drag within 0.003 (0.112–0.079 measured); base drag coasting 0.008–0.010 too much (0.070–0.044 measured); friction as the report's rake found it. Total drag not scored: the fin edges are not recorded (AERODYNAMICS.md, gap 13)                                                                                                                                                                                                                                                                  |
| Sand roughness in flight, Mach 1.1–1.6                                   | NACA RM L52B26, half-scale RM-10s, one polished and one with 0.0098 in sand on the forward 85% of the body                                                                  | The sand added 0.050–0.064; the app, rough over the whole body, adds 0.091 (about 0.080 on the area the flight covered): a quarter to a half too much (AERODYNAMICS.md, gap 15)                                                                                                                                                                                                                                                                                                                                  |
| Conical boattails and their bases, Mach 0.4–1.3                          | NASA TN D-4821, 3°, 5° and 10° boattails 1.0 and 1.5 diameters long behind a cone-cylinder, and the plain cylinder, wind tunnel                                             | 3° and 5°: within 0.011 below Mach 1, 0.009–0.019 low at Mach 1.25–1.3. 10°: 0.011–0.020 low to Mach 0.6, 0.049–0.065 low at Mach 0.9, within 0.003 at Mach 1.25–1.3. The cylinder's base 0.005–0.022 low (AERODYNAMICS.md, gap 16)                                                                                                                                                                                                                                                                              |
| Lift and CP with thick single-wedge fins, Mach 1.8–3.5                   | NASA TN D-3182, one-fifth scale sounding rocket stage, two fin spans, wind tunnel                                                                                           | Normal-force slope 1–9% low, CP 4–7% of the length forward (cautious): the app has no extra lift for a wedge section (AERODYNAMICS.md, gap 6)                                                                                                                                                                                                                                                                                                                                                                    |
| Drag of 60° delta wings, Mach 1.1–1.6                                    | NACA TN 3650, five wings (double wedges 3% and 6%, NACA 65-006) on one body, free flight                                                                                    | On the wing's area: the 3% wedge within 0.0022 to Mach 1.5; the 6% sections 0.002–0.012 too much at Mach 1.1–1.4 (most on the 65-006 and the wedge with its ridge at 80%), within 0.004 by Mach 1.6. The app follows linear theory, which the flights fall below while the leading edge is well inside the Mach cone (AERODYNAMICS.md, gap 10)                                                                                                                                                                   |
| Whole rockets with boattails, Mach 1.1–2                                 | NASA TR R-100 configurations 11 and 36, free flight; Arcas model, NASA TN D-4014                                                                                            | The app has 20.4% and 19.6% too much drag (19.7% and 21.0% before build 355; 20.3% and 16.8% before build 351 entered their noses and fins from the original reports); on the Arcas with fins 9% too much at Mach 1.5–1.8. Before build 342's fin wave drag: 14.6% and 17.9%; before build 341's boattail correction: 6.2%, 12.5% and 4–5% too little. The excess is not the boattail's (flight models with no boattail show it too): AERODYNAMICS.md, gap 15                                                    |
| Pressure drag of noses 3 diameters long, Mach 1.24–3.67                  | NACA Report 1386, seven nose shapes alone, wind tunnel                                                                                                                      | 0.005 in drag coefficient on average (0.07–0.24 measured; 0.007 before build 355's CFD nose tables); at Mach 1.24 0.017 high on the paraboloid and 0.009–0.014 on the Von Kármán, ellipsoid and ogive                                                                                                                                                                                                                                                                                                            |
| Small polished flight models, Mach 0.9–1.25                              | NACA RM L53I01, six models with three fins, free flight                                                                                                                     | 4.7% with natural transition (the setting for a polished model); 8% too much drag with the app's default, turbulent from every leading edge                                                                                                                                                                                                                                                                                                                                                                      |
| A rocket with rounded-edge flat fins, Mach 0.75–2.0                      | NACA TN 3697 and RM L50I08a, the NACA standard test body, free flight                                                                                                       | Within 2% to Mach 0.95; 3–8% too little drag at Mach 0.97–1.0; 9–13% too much at Mach 1.2–1.6, 3–10% at 1.8–2.0: the fins (RM L52E06, next row; AERODYNAMICS.md, gap 19)                                                                                                                                                                                                                                                                                                                                         |
| The same rocket with and without its fins, Mach 0.75–1.4                 | NACA RM L52E06, the NACA standard test body flown with and without its four flat 45° fins, free flight                                                                      | Body without fins 2.9% (+1.0%); its base 0.024 too little drag; what the fins add 0.049 mean (+0.037): 0.03 too little below Mach 0.9, 0.02 too much at 1.05, 0.06–0.07 at 1.2–1.35 (AERODYNAMICS.md, gap 19)                                                                                                                                                                                                                                                                                                    |
| Drag that 6% wings add, slab, diamond, circular arc, Mach 0.75–1.5       | NACA RM L50E19a, the standard test body with wings, free flight                                                                                                             | Slab: 0.02–0.06 too much drag below Mach 1 (0.05–0.10 too little before build 355 gave thick square edges more), 0.06–0.11 too much at Mach 1.0–1.2 (the report: its measured parts add to more than its measured total there), within 0.01 at 1.4–1.5. Diamond and circular arc: 0.044 and 0.17 too much at Mach 1.05 (0.15 and 0.30 before build 347's sonic plateau), within 0.03 by 1.4 (AERODYNAMICS.md, gap 19)                                                                                            |
| Drag a tapered 4% wing adds, sharp or square trailing edge, Mach 0.8–1.5 | NACA TN 3550 (RM L50F26), the same body with a 4% wing whose trailing edge is 0, 1/3, 2/3 or all of the thickness, free flight                                              | Square back: 0.02–0.09 too little drag from Mach 0.8 to 0.95 (on the body's cross-section; 0.10–0.17 before build 355 gave thick square edges more), within 0.04 at Mach 1.0–1.35, 0.03–0.04 too little at 1.4–1.5. Sharp: within 0.012 below Mach 0.95, 0.08–0.14 too much at Mach 1.0–1.2 (the sonic plateau on a 3-D wing, as RM L50E19a's circular arc). The 1/3 and 2/3 sections have no form in the app (AERODYNAMICS.md, gap 19)                                                                          |
| Drag an unswept 4.5% hexagonal wing adds, Mach 0.9–1.55                  | NACA RM L51A15, a large rocket-boosted wing-body model, free flight                                                                                                         | 0.073 mean in Cd on the body's cross-section (+0.033 bias). The measured rise comes at Mach 0.94–0.98 and peaks at 0.98; the app's rises later and its plateau (Mach 1.0–1.1) is about 25% above the measured peak. From Mach 1.3 to 1.55, 0.035 too much: 6% of the wave drag is the beveled plate's single thickness (the wing's tapers with its chord), the rest within the friction's uncertainty. The app's linear-theory fin drag agrees with exact linear theory within 1% here (AERODYNAMICS.md, gap 19) |
| Drag that swept wings add, Mach 1.1–1.7                                  | NACA TN 3697, six wings with 6% double-wedge sections on a body, free flight                                                                                                | 0.001–0.003 on the wing area for five of the six, 0.002–0.007 too little on the two tapered wings of aspect ratio 4 from Mach 1.2 to 1.5 (0.007–0.024 measured). Before build 342: flat where the measured drag rises, up to 0.008 off                                                                                                                                                                                                                                                                           |
| Apogee of measured flights                                               | 30 rockets (29 from RASAero II's example files, one from its builder's report), Mach 0.55–3.6, up to 121,000 ft                                                             | mean error 6.0%, bias +2.8% (RASAero II: 5.7%, −2.0%)                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Drag above Mach 2 measured in a flight                                   | Qu8k's flight recorder, Mach 2.0–2.8 coasting, 27,000–54,000 ft                                                                                                             | app 12–22% high; the rocket bled tracking smoke into its base, which lowers its drag                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Drag from Mach 1.5 through Mach 1 measured in a flight                   | Falcon 98's Blue Raven accelerometer, coasting, Mach 1.5–0.4, 24,000–42,000 ft (check case `falcon98-coast`)                                                                | 15.5% mean, bias −13.7%: within 4% at Mach 0.5–0.6, 12–17% too little at Mach 0.8–0.95, 18–23% too little from Mach 1 to 1.5 (open: see AERODYNAMICS.md gap 20)                                                                                                                                                                                                                                                                                                                                                  |
| Drag from Mach 2.1 down measured in a flight                             | Proto's flight recorder, coasting and falling, shape from a photograph                                                                                                      | app within 8%, a little high                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| How drag changes with height in a supersonic coast                       | Four tracked two-stage flights, Mach 3.3–1.6, 28,000–70,000 ft                                                                                                              | the app's rise is 0–4% more than the flights'                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Apogee and coast drag of weighed, logged hobby rockets                   | 7 flights of 3 rockets, Harvey Mudd College data, Mach 0.3–0.9                                                                                                              | as their design files are set up (polished, no rail buttons): apogee 12.5% high, drag 13.4% low; with regular paint and rail buttons: apogee 3.8%, drag 7.2%                                                                                                                                                                                                                                                                                                                                                     |

"Typical" is the median of the absolute differences: half the flights are closer than that, half further.

## How much weight each check can bear

The checks on this page do not agree with one another to better than several percent, and they can't: almost none
of them tests the drag model alone. Each also depends on something its source didn't record, most often how the
surface was finished, sometimes the motor's real thrust or how the apogee was measured. So each case carries a
grade, set from what its source records and not from how well the app does on it (`grade` and `unknown` in
`validation/cases.js`; `validation/accuracy.js` and `validation/flights.js` print the results by grade):

- **Grade 1: every input that decides the result is recorded.** The shape from a drawing, the conditions (Reynolds
  number or the day's air), the state of the surface or boundary layer, for a flight the weight and a measured
  thrust curve, and the quantity itself measured directly.
- **Grade 2: one of those had to be assumed**, and the assumption moves the result by several percent.
- **Grade 3: two or more assumed, or the measurement itself is in doubt.** A sanity check, not evidence for a few
  percent either way.

**Which cases decide (from build 354).** The checks are split in two. The **core set** is the grade 1 check cases
less any that repeats another (98 cases, almost all a single part measured alone: a boattail, a base, a nose, a fin
set, a CP or lift slope). A change to the physics is adopted or rejected on the core set alone. Every other check
case is on the **watch list** (78): grade 2 and 3, and three repeats (RM L56K22's boattails scored a second time with
their bases; RM L52D29's model 1, which is TR R-100's configuration 11 again; the Arcas short model's total drag
above Mach 1.5, the sum of its body and fin cases). They are still scored and printed, but a change that helps the
core and hurts the watch list is something to look into, not a reason either way. A new report's cases join the
core only if they measure something the core doesn't already cover, or cover it better. `validation/accuracy.js`
prints the core set first.

**Error bands, and data set aside (from build 355).** Six reviewers read the reports behind the model again and
cross-checked them. Shapes NACA flew twice disagree with themselves: the standard test body by 6 to 13% between two
reports from Mach 0.75 to 1.2, and the RM-10 by 4 to 11% between full and half scale, which its own report (NACA TN 2944)
calls real and can't explain. So a point now counts as a match when it lies inside its quantity's band:

| Quantity                         | Below Mach 0.8 | Mach 0.8–1.2              | Above Mach 1.2        |
| -------------------------------- | -------------- | ------------------------- | --------------------- |
| Total drag, drag less base       | 8%             | 10% (15% at 0.95 to 1.03) | 8% (15% above Mach 3) |
| Base drag                        | 0.015          | 0.025                     | 0.02                  |
| Nose, tail or body pressure drag | 0.01           | 0.02                      | 0.01                  |
| Tail and base together           | 0.015          | 0.03                      | 0.02                  |
| Fin drag                         | 0.02           | 0.03                      | 0.02                  |
| CP, share of length (weak basis) | 2%             | 3%                        | 1.5%                  |
| Lift slope (weak basis)          | 10%            | 10%                       | 7%                    |

335 of the core set's 661 points are inside, and 242 of the watch list's 404. The core's total drag now rests on two rockets,
so the watch list's (104 of 153 points inside) says more. The model is changed only when two independent sources (the
same model in the same tunnel counts once; exact theory or a checked CFD run counts) put it outside, and only where it
moves a hobby rocket's apogee by about 1% or its stability margin by about a quarter caliber. The 30 flights are a
safeguard, not a target: by an error budget with judged scatter for motors, altimeters, wind and finish, a perfect
simulator would be 4.4 to 5.6% off on them.

Printed but counted nowhere (`aside` in `validation/cases.js`): RM L51L03's tail pressure drag (its nose's drag is negative above
Mach 1, which can't be) and its total drag (measured on other models, 20% apart from the one with the pressures), and
Falcon 98's drag in the coast (it can't be true together with the standard test body's; a second logged flight would
tell). Left out: RM A57I09 from Mach 1.0 to 1.2 (a 20 in body in a 24 in tunnel, the nose's waves back on its tail)
and the Arcas short model's CP below Mach 1 (a flat spot within ±2° that its own points at larger angles don't share).
Down to grade 2: the full-scale RM-10's total drag (below Mach 2 the points are an earlier curve; the report left its own out
as questionable), the two reports of the standard test body, RM L51L03's body pressure and RM L54C16's 5° boattail. The
Aerobee's CP at 4° is now compared at 4°: 0.1 to 2.2% of the length off.

The first two changes judged this way were both held. Friction on rough surfaces made compressible (the held
roughness trial): only three core cases move, by 0.1–0.3 points, so the core can't judge it; the one direct
measurement, sand on an RM-10 in flight (NACA RM L52B26), is on the watch list and says yes. It waits for
Goddard's measurements of roughness at Mach 2 to 4.5. A limit on fin wave drag while the Mach line is near a swept
leading edge (the held fin trial): core fin drag from Mach 1.2 to 3 from 0.030 to 0.041 Cd, with all six of NACA TN
3697's measured swept wings worse; rejected as built.

**Drag against wind-tunnel and free-flight data** (check cases: total drag and drag less base; mean error, bias in
brackets, number of points):

| Grade | Below Mach 0.8   | Mach 0.8–1.2    | Mach 1.2–3        | Mach 3–5         |
| ----- | ---------------- | --------------- | ----------------- | ---------------- |
| 1     | 19.8% (+19.8), 2 | 11.4% (+2.6), 7 | 15.9% (+15.9), 26 | none             |
| 2     | 9.1% (−6.5), 5   | 7.5% (−2.7), 56 | 7.9% (+3.4), 84   | 10.8% (+9.0), 16 |
| 3     | none             | none            | 1.7% (+1.0), 2    | 4.1% (+4.1), 2   |

(Regraded Dec 25: cases set aside are out, and the standard test body and the full-scale RM-10 moved to grade 2. Before that:
grade 1 11.9% (+8.6), 6.6% (−1.1), 13.5% (+12.2); grade 2 8.5% (−3.7), 12.6% (−3.2), 8.3% (+1.5), 10.7% (+8.9).)

(The table is build 355's, with the CFD nose tables, the square edges' measured suction from Mach 1 and re-read charts of RM L50E19a,
RM L51E18, RM L53I01 and Report 1386. Before the last two it read 7.2% (−2.2) at grade 1 Mach 0.8–1.2, 12.9% (−3.5) and 8.1% (+1.3) at
grade 2. Without the nose tables either the same cases read 12.0% (+8.6), 7.8% (−1.5), 13.4% (+12.4);
8.5% (−3.7), 13.3% (−3.6), 8.2% (+1.7), 10.8% (+8.9); 3.8% (+3.8), 4.1% (+4.1). The notes below give figures of earlier builds.)

(Build 354 also added NACA RM E51C06's two bodies at Mach 1.79 and 1.99: model 1's total and fore drag and model
2's fore drag grade 2, the finish not recorded; model 2's total grade 3, as its report says the sting may change
its base pressure. And it moved the full-scale RM-10 of RM L55H02 from grade 2 to 1: its curved afterbody, the one
assumption, is now entered with its true shape (flown as a cone until build 355).
It also added RM L52D29's model 1 at Mach 2.2–2.6 (grade 1) and RM L51L03's whole rocket (grade 2).
And RM L51E18's four bodies and RM L56C13's wingless model, all grade 2 for a finish that is not given. The
lacquered wooden models (RM L51E18's four and RM L51L03's) are scored polished: scored smooth, as they first were,
grade 2 above Mach 1.2 stood at 11.2% (+4.4).
Before those two changes Mach 0.8–1.2 read 7.4% (−2.5), 23 and 12.4% (−6.3), 45, and Mach 1.2–3 read 12.2% (+12.0),
34; 8.6% (−1.0), 49; 7.0% (−7.0), 8.)

(Build 354 moved every grit-tripped wind-tunnel point above Mach 3 down one grade (Arcas, Tomahawk, TM-2005-213541,
Cajun): NASA TN D-3579, the guide those trips were sized by, covers Mach 3 at most, and its figure 8 puts the
smallest distance from the nose at which a strip fixes transition near itself well behind where these strips sat
(AERODYNAMICS.md, gap 14). Before that, Mach 3–5 read 9.3% (+9.3), 7; 4.5% (−0.5), 6; 15.4% (−15.4), 10. So nothing
above Mach 3 is grade 1 now.)

(Grade 2 rerun Nov 30, 2026 with the Falcon 98 coast drag added (14 points, 20–26% too little from Mach 1 to 1.5; gap 20 in AERODYNAMICS.md); without it, 15.0% (−11.7), 11.3% (−4.3), 7.5% (+0.8). Rerun for build 351 after the audit of every check case against its report. First the Aerobee 150A, RM L56G24 and
TM-2005-213541 (grade 3, 2 and 1): the Aerobee's drag on the right reference area, TM-2005-213541's fins at their
real (tapering) thickness, RM L56G24's Kármán nose and instrument fairings; that gave 9.7% (+7.0), 7.3% (−2.8), 11.4%
(+10.7), 6.9% (+6.2); 15.1% (−11.6), 10.6% (−5.7), 7.7% (+1.1). Then the rest: RM L55G28a moved to grade 2 (its
finish is not recorded beyond the nose) and split into its two models, the Cajun's clean drag added (grade 2), the
Tomahawk body at its right length, TR R-100's two configurations from their original reports, the Arcas drag at the
tested Mach numbers only. For build 350 the figures were 9.8% (+7.2), 8.2% (−2.0), 11.8% (+11.1), 7.2%
(+6.5); 15.1% (−11.6), 10.6% (−5.7), 7.6% (+1.4); 7.6% (+3.9), 9.8% (−1.0), 7.3% (+7.3), 4.5% (+4.2). The
free-flight standard test body of NACA TN 3697, RM L50I08a, RM L50E19a and RM L52E06 went in in build 350; the
paragraph below gives how earlier builds moved the figures.)

Grade 1 is the NACA and NASA models with their conditions stated (TN D-4013 and D-4014, TR R-100
configuration 11, TM-2005-213541, the standard test body, from build 341 the Tomahawk body of TM X-1684, and from
build 354 the full-scale RM-10 of RM L55H02). Grade 2
is TR R-100 configuration 36 (its report suspects laminar flow on the model), RM L56G24 (its nose vane boom not
entered), from build 351 RM L55G28a (finish) and the Cajun model of TM X-1771 (its fins' roll tabs) and, from
build 341, the two bodies of RM A57I09 (their drag includes a transition ring's; the boattailed one also carries the
rest of the boattail shortfall near Mach 1) and the six small models of RM L53I01 (scored with natural transition,
the one assumption: polished models whose fins, at a chord Reynolds number near a million, TR R-100 shows carrying
laminar flow; with the app's default they have 8% too much drag), and from build 354 RM E51C06's two bodies (finish).
Grade 3 at Mach 1.2–3 also holds RM E51C06's cylindrical body's total drag (finish, and the sting's effect on its
base). Build 342's fin wave drag (the area rule: AERODYNAMICS.md, Fins)
moved these again: grade 1 at Mach 1.2–3 from 9.8% to 11.5% (TR R-100's configuration 11, whose fins' steep unswept
trailing-edge bevels the earlier rule had treated as swept), grade 2 there from 9.4% to 8.9% (8.5% with the full-scale RM-10 of RM L55H02 added, whose curved afterbody was then entered as a cone). Build 341's boattail correction moved the grade 1 figures: Mach
0.8–1.2 from 16.4% to 10.9% (the Arcas), Mach 1.2–3 from 5.1% to 9.8% (TR R-100's configuration 11 and the Arcas at
Mach 1.5 and 1.8 now read high: AERODYNAMICS.md, gap 15). Grade 3 was the Aerobee 150A (a manufacturer's curve with neither
finish nor Reynolds number); from build 354 its drag is scored against wind-tunnel points with their Reynolds
numbers instead (grade 2), and the manufacturer's curves only for what the exhaust removes.

**Apogee against measured flights** (all 30):

| Grade                                            | Flights | RASAero II   | App          |
| ------------------------------------------------ | ------- | ------------ | ------------ |
| 1                                                | none    |              |              |
| 2: the finish unrecorded (and often the wind)    | 19      | 5.2% (−4.5%) | 4.4% (+1.3%) |
| 3: the motor or the measurement in doubt as well | 11      | 6.6% (+2.4%) | 8.9% (+5.5%) |

No flight here is grade 1: none records its finish. Grade 3 is the flights on experimental motors (Kinsel A-601,
the L500, Full Metal Jacket twice, Proteus 6, Qu8k), two of them with an apogee from an accelerometer integrated
twice, Don't Debate This, a barometric reading at 56,000 ft, and the four 1988–89 flights on Aerotech's old
single-use J100 and J125, whose curves are of unknown origin and whose J125 weights RASAero lists wrongly.

**Flight recorders:**

| Check                               | Grade | What had to be assumed                                                                             | App                                          |
| ----------------------------------- | ----- | -------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Seven weighed, logged hobby flights | 2     | regular paint and rail buttons (the files say polished, with no launch hardware)                   | apogee 3.8%, drag in the coast 7.2%          |
| Proto, Mach 2.1–0.6                 | 2     | the shape from a photograph, the fins' thickness, the finish; the burnout mass is worked out to 2% | drag 1–8% high                               |
| Four tracked two-stage coasts       | 2     | a stand-in shape, so only the change along the coast is compared                                   | rise with height 0–4% more than the flights' |
| Qu8k, Mach 2.0–2.8                  | 3     | tracking smoke bled into the base through the coast                                                | drag 12–23% high                             |

**How to read this.**

- **From Mach 1.2 to 3 the grade 1 points put the app 12% high** (34 points: the Arcas with and without fins, TR
  R-100's configuration 11, the standard test body, TM-2005-213541, the Tomahawk body). Most of it is two
  boattailed bodies: TR R-100's configuration 11 (20% high) and the Arcas without fins (14% high, all at Mach 1.5 and
  1.8); the two long cylinders (Tomahawk, TM-2005-213541) are 7–8% high. Above Mach 3 there is no grade 1 point:
  the tunnel models' grit trips aren't shown to fix transition there (gap 14 in AERODYNAMICS.md), and those points
  read 13–16% high on drag without the base, as partly laminar boundary layers would. The grade 2 points from Mach 1.2 to 3 (45, among them the RM-10 in flight, RM L55G28a and RM L56G24) are within
  7.5% with no bias, and the grade 3 Aerobee is 7% low. Until build 351's audit this line said "within 5%, with
  little bias", which was true of build 340's cases and had not been kept up.
- **Below Mach 1.2 the grade 1 points are two wind-tunnel models, and they are not the last word for a rocket in
  flight.** Both ran at a Reynolds number of about 5 million with the boundary layer tripped near the nose, and the
  app reads 10–15% high on them at Mach 0.6–0.7, nearly all of it skin friction. Whether that is the app's friction
  at so low a Reynolds number or the models' boundary layers not being fully turbulent behind their strips can't be
  told from the reports. A rocket in flight is at ten to a hundred times that Reynolds number, where the question
  doesn't arise, so the flights are the better guide here: 3.5% on the weighed hobby rockets, 5.5% on the eleven
  RASAero II flights below Mach 0.8 (3.2% on the eight before the six RASAero I files were added, Dec 7). From Mach 0.9 to 1.2 the two models pull opposite ways (AERODYNAMICS.md, gap
  12).
- **A flight's apogee can't be judged closer than its finish allows.** Between polished and regular paint the 30
  flights' mean error moves from 6.0% to 8.3% and the bias from +3% to −5%; the truth for each rocket is somewhere
  between and unrecorded.
- **The cases that miss by 15% or more each have a named unknown**, and across the grades the misses fall on both
  sides at every speed. A fault in the model would show as the well-recorded cases all missing the same way in one
  band. Only the two wind-tunnel models below Mach 0.8 do that, at a Reynolds number flights don't see.

So from a design file alone the app's drag is good to about 5–8%, and no case here can show better than that. For
a rocket that has flown once with an altimeter, calibrating the drag from that flight's coast (README, "Flight
log") removes the finish, the hardware and most of what is left.

## Apogee against OpenRocket

[OpenRocket](https://openrocket.info) is the most widely used open-source rocket simulator, and most hobby designs
start in it, so it's the natural reference. The comparison flies the same design file with the same stored
simulation (motor, delay, launch site, weather, rail) in both programs: OpenRocket with its own engine, run headless
(`validation/openrocket/ORFlights.java`), and the app the way it does when you open that file and pick that run.

**33 design files** (OpenRocket's examples, the app's built-in examples, and designs flyers shared, from model
rockets on A motors to Mach 1.1 high-power flights): of their stored flights, 65 compare fairly. The app's apogee is
a median **0.9% higher** than OpenRocket's, with a typical difference of **±1.5%**, and 56 of the 65 within ±5%; top
speeds agree within a median 1.0%. The shared designs belong to the people who shared them and aren't in this
repository, so only the summary is given here. An earlier, broader comparison (98 OpenRocket and RockSim designs, up
to Mach 2.3, at build 270, with each program flying the same motor) found a median of +0.5% and a typical ±3.0%.

**OpenRocket's bundled examples** (anyone can rerun this; the per-flight results are in
[`validation/results/openrocket-examples.csv`](validation/results/openrocket-examples.csv)): of 60 stored flights,
34 can be compared fairly. The app's apogee is a median **0.2% lower**, typical **±2.3%**, with 27 of the 34 within
±5%; top speeds agree within a median 0.0%. The other 26 aren't compared, for reasons the script reports:

- **A parachute opens before apogee** (15): when the motor's delay is too short, the reported "apogee" is wherever the
  parachute happened to open, which depends on each program's deployment model more than on its flight physics.
- **Different motor data** (7): the app's motor catalog and OpenRocket's have a different curve for some motors
  (more than 3% apart in total impulse), or the app doesn't have the motor at all, so the two programs aren't flying
  the same motor.
- **Simulation extensions or scripts** (4): OpenRocket runs that use plug-ins, such as active roll control.

Where the compared flights differ most:

- **Pods with one- and two-fin sets**: in _Pods--powered with recovery deployment_, "Unpowered Pods" is 9% lower in
  the app and "BoosterOnly" 6% lower. Its pods carry fin sets of one and two fins, which OpenRocket treats by their
  actual direction and the app averages around the roll. The other pod, side-booster and tube-fin examples agree
  within 2%.
- **Airstarts and short, wide rockets**: the airstart examples fly 4–7% higher in the app; the "base drag hack"
  example 8% lower.

Among the flights not compared: _Simulation extensions_ and _Simulation scripting_ fly a HyperTEK L540 hybrid, which
isn't in the app's motor catalog, so the app keeps the motor that was chosen before (and says so).

## Center of pressure against wind-tunnel data

The CP decides stability, and stability decides whether a rocket flies straight, so it's checked against
measurements rather than another program. NASA measured the Arcas sounding rocket's CP in wind tunnels at small
angles of attack: a short and a long model from Mach 0.6 to 1.2 (TN D-4013, 1967) and from Mach 1.5 to 4.63
(TN D-4014, 1967). `validation/arcas.js` builds both models from the reports' dimensions and finds the app's CP the
way a balance does, from the slopes of normal force and pitching moment over ±2°. The points are the Mach numbers
the tunnels actually ran, re-read in build 351 (the earlier table also had points at Mach 0.7 and 0.85 and at round
supersonic Mach numbers, read off the reports' faired curves between tests).

| Mach                  | 0.6  | 0.8  | 0.9  | 0.95 | 1.5  | 1.8  | 2.3  | 2.96 | 3.96 | 4.63 |
| --------------------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| Short model, measured | 74.6 | 70.9 | 71.3 | 75.5 | 78.2 | 76.2 | 72.4 | 67.0 | 60.5 | 56.6 |
| Short model, app      | 75.4 | 76.0 | 76.3 | 76.5 | 78.3 | 74.4 | 68.4 | 62.1 | 55.0 | 51.5 |
| Long model, measured  | 76.9 | 75.6 | 76.0 |      |      | 77.4 | 72.5 | 66.3 | 59.5 | 55.7 |
| Long model, app       | 75.4 | 76.0 | 76.4 |      |      | 74.0 | 67.6 | 60.9 | 52.9 | 48.9 |

CP as a share of body length from the nose tip. **RMS error: 4.1% of body length** (18 points). Before build 351 it
was 3.6% on 17 points (the long model subsonic only); 3.1% before build 350's correction to the fins' lift carried
onto the body above Mach 1, which moved the supersonic CP forward, the safe direction; 2.3% when the body's own lift
at small angles went in.

Above Mach 2 the app puts the CP 4–7% of length forward of the measured on both models (the known body-lift gap
above Mach 1): it understates stability there. Below Mach 1 the short model's measured CP at Mach 0.8 and 0.9 is
about 5% ahead of the app's. That is not a Mach effect: within ±2°, which is what the report's CP covers, that
model's fins add little lift and its pitching moment is almost flat (the report: "almost neutral in the
angle-of-attack range from −2° to 2° at Mach numbers of 0.60, 0.80, and 0.90"). Read from 0° to 4°, the same data
give 77, 75 and 76% at Mach 0.6, 0.8 and 0.9, 2.2%, 0.7% and 0.3% from the app. The long model, tested at −4°, 0 and 4° only,
doesn't show it either. A linear model can't represent that small-angle dead band, and a rocket like this one is
less stable within ±2° than its margin suggests; the cause isn't known (the aft part of each fin root sits on the
15° boattail). At Mach 1.0 and 1.2 the two models move opposite ways (short 82–87%, long 72% at Mach 1.0) although
they differ only in cylinder length, so those points are left out as likely tunnel effects.

**Other rockets** (`validation/accuracy.js`, check cases; CP error in % of body length, app minus measured):

| Rocket                                                       | Mach    | Error                   |
| ------------------------------------------------------------ | ------- | ----------------------- |
| NASA TM X-653: short blunt-nosed body, four 70° delta fins   | 0.6–2.0 | −6.7 to −0.8 (forward)  |
| Aerobee 150A (manufacturer's data)                           | 0.1–5   | −0.8 to +2.7            |
| NACA RM L56G24, fineness-16.9 missile, 60° delta fins        | 1.7–2.1 | −3.5 to −2.2 (forward)  |
| NASA TM-2005-213541, configuration 3 (small fins, long body) | 0.6–4.0 | −11.8 to −5.7 (forward) |
| NACA RM L54I03, RM-10                                        | 1.5–6.9 | +0.9 to +5.1 (aft)      |
| NASA TM X-1684, Tomahawk, basic fins                         | 2.3–4.6 | −1.8 to −0.4 (forward)  |
| NASA TM X-1684, Tomahawk, large fins                         | 2.3–4.6 | −2.2 to −1.3 (forward)  |
| NASA TM X-1771, Cajun (fins on a flared shroud)              | 2.3–4.6 | −0.3 to +1.0            |

The Tomahawk and Cajun rows were added in build 351's audit of every check case: both reports plot the aerodynamic
center and the normal-force slope against Mach number (TM X-1684 figure 4, TM X-1771 figure 7), which the cases
had not used. The RM-10 is the one rocket here whose CP the app puts well aft of the measured one, the unsafe
side, at Mach 1.5 to 2: the lift its four 60° untapered fins add (the finned rocket's slope less the body's, both
measured) falls 22% from Mach 1.49 to 1.98, as linear theory has it for that planform, and the app's falls 6%
(AERODYNAMICS.md, gap 17).

Over all nine finned rockets (71 points) the RMS error is **3.8% of body length** (4.1% on the six, 59 points,
before the Tomahawk and Cajun were added). From build 351 that is the "±" the
app shows beside the stability margin and the default spread of the balance in the landing-dispersion flights (it
was 2.3%, an Arcas figure from before the supersonic body and fin changes). On TM X-653 the app's CP is 0.3
diameters forward below Mach 1 (the safe side) because its normal-force slope is 18–20% low there: the subsonic lift
gap in AERODYNAMICS.md.

**At larger angles** (build 355). The CP above is the small-angle one; in flight, gusts, rail exit and misalignment
take a rocket to larger angles, where the body adds lift across the flow (crossK in `aerodynamics.js`). Two check
cases measure it to 22°: NASA TM-2005-213541's digital data for the body alone and with its fins, Mach 0.6 to 3.95.
A third, read off NASA TR R-474 figure 19 (an ogive-cylinder alone to 57°, Mach 0.6 and 2), is among the data
R-474's curves came from, so it is marked tuned. Mean absolute error, before build 355 (K = 1.1 at every speed) →
now (R-474's η·Cdn):

| Case                                     | Normal force  | CP (% of length) |
| ---------------------------------------- | ------------- | ---------------- |
| TM-2005-213541 body alone, 3.5–22°       | 27.3% → 16.5% | −5.8 → −6.9      |
| TM-2005-213541 with fins, 3.5–22°        | 13.6% → 9.1%  | −8.7 → −8.3      |
| TR R-474 N2C1 body alone, 13–57° (tuned) | 35.3% → 24.6% |                  |

The app still has too much body lift below Mach 1 (+12 to +35% on the body alone at 4–20°: the measured crossflow
factor is 0.4–0.6 there, R-474's 0.8, with 30% scatter between repeat runs at 40–50°) and its body CP sits forward of
the measured at angle. The small-angle CPs above move by 0.3% of length or less.

## Drag against wind-tunnel and free-flight data

`tests/drag-benchmarks.js` compares the drag build-up with two NACA reports, and runs on every change:

- **NACA RM A53D02**, total drag of a fineness-10 body with 72°-swept fins in free flight, Mach 0.6 to 4.6: mean
  error **5.3%** as `validation/accuracy.js` scores it from build 351. That build's audit found the report's fins
  are flat plates with a 20° chisel leading edge and a blunt trailing edge (figure 1's section A-A and the text),
  where the case had a streamlined section with no base: the four blunt edges are 23% of the body's cross-section.
  The report also measured where the boundary layer turned turbulent (a Reynolds number of about 1.6 million, on a
  model flown at 0.9 to 7.5 million), so the case is now scored with natural transition: the app is 9–11% low
  below Mach 1, within 3% from Mach 1.06 to 1.58, 3–11% low from Mach 1.95 to 3.3 and 8% high at Mach 4.6. With
  the default, turbulent from the nose, it is 12–16% high below Mach 1.6 and within 4% from Mach 1.95 to 3.3
  (8.4% overall). The test itself runs the default and allows 20%.
- **NACA RM E50D28**, the drag the RM-10's 60°-swept fins add, Mach 1.5 to 2.0 (Lewis 8- by 6-foot wind tunnel): mean error **0.021**
  in drag coefficient (the case's fins and body corrected in build 342).

These bodies are more slender and faster than most hobby rockets, where the OpenRocket comparison above is the
better guide. The app can also fit its drag to your own flights (Flight Log & Calibration), which corrects the drag
for that rocket.

## Rockets the model was never tuned on

Every check above was used, at some point, to set or confirm a model constant, so agreeing with them is partly by
construction. The four rockets here are kept back purely for checking.

**Aerobee 150A, drag (changed in build 354).** The manufacturer's drag curves below say nothing of the Reynolds
number they are for, and on this rocket friction is a third to two thirds of the drag. Scored at sea level, as they
were until build 354, the app had 7–21% too little drag coasting from Mach 2 to 5; at the flight's own Reynolds
numbers (Barrowman, NTRS 20010047838, figure 5-10: 7.3 million on the length at Mach 2.2 falling to 0.45 million at
Mach 7, the rocket being high in thin air) it has 4–25% too much. The curves can't judge the drag model, so they are
no longer scored as drag. In their place: the five wind-tunnel points of Aerojet's tests (Thomas, 1960) that
Barrowman plots in his figure 5-9, each with its Reynolds number, with the four shrouds along the tank entered from
his figure 5-8 (half-round covers 1.9 in wide, 1.27 in tall and 154 in long; they add about 0.011). The app has
0.065, 0.067, 0.037, 0.010 and 0.003 too much at Mach 2.15, 2.98, 4.0, 4.98 and 7.19 (13%, 17%, 10%, 3%, 1%). The app
counts no friction on a protuberance's own surface; on these shrouds that would be roughly another 0.015.

**Aerobee 150A.** The sounding rocket's drag, center of pressure and normal-force slope from Mach 0.1 to 5 are the
manufacturer's, from wind-tunnel tests of a 1/10-scale model at the Jet Propulsion Laboratory, as given in NASA TM
X-55123 (Pressly et al., 1965), appendix A; Vought Astronautics Report AST/E1R-13319 (1961) has the same data drawn by
hand. The digitized drag and CP curves are the [open-aerospace project's](https://github.com/open-aerospace/aerobee-150).
Audited against both sources in build 351, which found:

- **The drag and normal-force curves are on d², not on the cross-section.** Pressly's figures say "Cd Based On d²
  (d = 15. in.)" and the same for the slope: 225 sq in, where the app's coefficients are on π·d²/4. So the app's
  numbers are 4/π (1.273) times the figures'. The drag was compared as read until build 351, 21% too low; the slope
  had been taken from Vought's figure, which is on 1.228 ft² (π·d²/4) and so was right (now read from Pressly's,
  which is printed rather than hand-drawn: Vought's reads 3–7% low above Mach 2). Vought's drag area (C_D·S, in
  ft²) confirms it: 0.96–1.06 times Pressly's coefficient on d² from Mach 0.5 to 2, against 1.22–1.35 if it were on
  the cross-section.
- **The fins' roots end at the base.** Builds 351 to 354 had them 8.4 inches further back, taking station 258.4 on Vought's
  figure 1 for the fin's leading edge. It is the aft skirt's joint, where the line of the fin's bevel meets the body. Only the
  swept tip stands past the base, by about 4.6 inches (corrected Dec 25, 2026). The CP is now 1.1% of the length off on average,
  the app forward (1.4%, mostly aft, before); with the 30 inch extension 1.8% (3.3%).
- **The fins' section is a slab with a sharp front and a square back.** Pressly's figure 12: 1.10 inches thick, a
  4° wedge at the leading edge (7.87 inches along the chord), square at the trailing edge. The case had both ends
  beveled sharp, since NASA's "modified single wedge" had been read as a section thickening to the back. Tip chord
  27.46 inches from the stated fin area (14.88 sq ft for four).
- **The nose is "a 31 caliber ogive, cylinder profile"**: an ogive 83.18 inches long and 4.63 inches of cylinder, not
  an 87.8-inch tangent ogive (little effect).
- Not entered: four shrouds along the tank and two pairs of riding lugs, which neither source sizes. Vought's CP
  curve (in body stations, dashed below Mach 1, 35–50 inches forward of Pressly's there) is not used.

|                                    | Subsonic (below 0.8)        | Transonic (0.8–1.2) | Supersonic (1.2–3) | High supersonic (3–5) |
| ---------------------------------- | --------------------------- | ------------------- | ------------------ | --------------------- |
| Drag, mean error (while thrusting) | 5.6% (13% high at Mach 0.1) | 7.1% low            | 7.4% low           | 16.4% low             |
| CP, mean error                     | 1.1% of length (app aft)    | 1.9% aft            | 1.3% aft           | 0.5%                  |
| CNα, mean error                    | 16.8% low                   | 8.5% low            | 1.6%               | 4.9% low              |

With the reference corrected the app's drag is low, not high: while thrusting within 3% at Mach 0.3–0.5 (13% high at
Mach 0.1), 4–12% low from Mach 0.7 to 3 and 12–21% low from 3.5 to 5; coasting 7–21% low from Mach 2 to 5, growing
with Mach number. The shrouds and lugs left out are one candidate (their drag
rises above Mach 1 and they are on the real rocket and, presumably, on the tunnel model). What the exhaust removes,
the thrusting and coasting curves' difference from Mach 2 to 5, is 0.015–0.043, and the app's exit-area rule gives
0.003–0.011 less. The CP is now a little aft below Mach 2.5 (the unsafe side, 0.5–2.5% of length) with the slope
11–17% low below Mach 1: more fin lift, the usual suspect for a low slope, would move the CP further aft, so these
data don't support adding it (AERODYNAMICS.md, gap 4).

**NACA RM L55G28a.** Two rocket-propelled models of a fin-stabilized cone-cylinder (a 10° cone on a 7-inch body, 150
inches long, four steel fins at the base) flown by NACA Langley (reported 1955), their drag measured by radar and
on-board accelerometers while coasting: model 1 at Mach 2.5–2.9, model 2 at 3.55–3.9, at Reynolds numbers of 85 to
210 million. Audited in build 351 against figure 1(a): the fins' tip chord is 10 inches, not 9 (the drawing's "10"
and the tip's thickness ratio, 0.01 for 0.1 inch), so the leading edge sweeps 7 inches; the two models' fins differ
(0.2 and 0.3 inch thick at the root; a 5° wedge with a 0.032-inch nose radius on model 1, a blunt 45° wedge 0.06 inch
thick and then an 8° slope on model 2), both with square trailing edges, and are now entered separately. The report
gives a finish only for the nose (highly polished), and at these Reynolds numbers the finish decides the friction:
entered polished, the app is 4.4% low on model 1 and 2.8% low on model 2 (4.7% mean error); with the smooth-paint
finish the case had, about 9% high on both. The report's own estimate of the parts (its table I) agrees with the
app's on the body's base drag, the cone's pressure drag and the fins' base drag within 0.002; the difference is the
friction. Before build 351 the case read 1.2%, with fins a tenth too small and the default edges.

**NACA RM L56G24.** A rocket-powered free-flight model of a ballistic missile (Gillespie, 1956): a 7-inch body 118
inches long (fineness 16.9) ending in a 2° boattail, with four small 60° delta fins on the boattail, flown from Wallops
Island at Mach 1.6 to 2.8. Its coasting drag and its CP (from the pitching moment at zero angle, Mach 1.7–2.1) were
measured. Audited in build 351: the nose's table of ordinates is a von Kármán (Haack) shape 24.5 inches long, not the
tangent ogive the case had (0.014 less drag); the two instrument fairings near the CG are dimensioned in the drawing's
section BB (2.9 inches wide, 0.9 high, 14.5 long with 4.3-inch pointed ends) and are now entered (0.009 more drag); the
fins' trailing edge is square to the body (leading edge 8.63 inches long, not 8.83). The drag and CP readings were
checked against the figures and stand.

|                  | Mach 1.7–2.1                 | Mach 2.6–2.8 |
| ---------------- | ---------------------------- | ------------ |
| Drag, mean error | 3.5% low                     | 6.3% low     |
| CP, mean error   | 3.0% of length (app forward) |              |

Still not entered: the nose's angle-of-attack and sideslip vane boom, 7.8 inches ahead of the tip, which would add a
little drag. The report notes the stability grew with angle of attack; the CP compared is its zero-angle value.

**NASA TM-2005-213541, configuration 3.** A slender missile model (Allen, 2005) in the Langley 8-Foot Transonic Pressure
Tunnel and Unitary Plan Wind Tunnel: a small ogive nose, a cone flaring to a 3.15-inch body 42.5 inches long, a short
boattail, and four small swept fins at the tail, Mach 0.6 to 3.95, the boundary layer tripped. The numbers come from the
report's own digital data (NTRS 20050165156), over ±2° as the app measures them; re-derived from the ASCII tables in
build 351, they agree to the last figure. The axial force has the base pressure taken out, so it is compared with the
app's drag without its base drag. Audited in build 351: figure 9's side and rear views show each fin 0.110 inch thick
at the root tapering to a point at the tip; the case had 0.110 inch all the way out. The app takes one thickness, so
the fins are entered at their mean aerodynamic chord's thickness, 0.06 inch, with that station's bevels. The fins
also stood about 0.020 inch off the body (for their balances), which the app doesn't model.

|                            | Mach 0.6                     | Mach 0.9–1.2 | Mach 1.7–2.9 | Mach 3.95    |
| -------------------------- | ---------------------------- | ------------ | ------------ | ------------ |
| Drag less base, mean error | 9.9% high                    | 15.2% high   | 2.8% high    | 13.1% high   |
| CP, mean error             | 7.6% of length (app forward) | 9.2% forward | 6.5% forward | 5.5% forward |
| CNα, mean error            | 3.8% low                     | 5.8% low     | 4.7% high    | 11.3% low    |

(Before build 351, with the fins twice as thick on average: drag less base 15.0% high overall, 31.8% at Mach 1.19.)

Two things stand out. Through Mach 1 the app's drag rises too early on this body (+13.6% at Mach 0.9, where the tunnel
measured no rise yet, and +16.7% at 1.19; +20% and +32% with the fins as thick as the case had them before build
351). And with RM L56G24, this is the second rocket where the app's CP is
forward and its normal-force slope low, both with small fins far behind a long body: the fins seem to carry more lift
than the app gives them, or the body less. (The Aerobee is a third: with its fins in their right place, its CP is a little
forward and its slope low below Mach 1.) Both are open (AERODYNAMICS.md, gaps 4, 7 and 12); neither has
been changed to fit these cases.

`node validation/accuracy.js --verbose` runs every case and prints these tables, keeping the tuned cases apart from the
check cases. The cases themselves, with their sources and geometry, are in `validation/cases.js`; a new measured
rocket is added there. Across the check cases the drag error by speed band is 10.1% subsonic, 7.4% transonic, 9.3%
supersonic and 3.9% from Mach 3 to 5 (total drag; the transonic figure was 10.4% and the supersonic 9.4% before the six
RM L53I01 models were added, which are scored with natural transition), the CP error 2.4%, 2.7%, 2.4% and 1.3% of the length, and the
normal-force slope 18% low below Mach 1.2, 16% off from Mach 1.2 to 3 (the RM-10's swept fins are 27–40% high there:
AERODYNAMICS.md, gap 17) and within about 10% above.

**Check cases corrected on Dec 25, 2026.** Six were found entered wrongly when the reports were read again, each chart on its
own grid: NACA TN 3697's body (its curve read 3–6% high from Mach 1.2), the Tomahawk's fins (0.274 inches behind the base, not
ahead), the Aerobee's fins (above), RM A53D02's bevels (0.195 inches along the flow, not 0.062), RM L55H02's base drag at Mach
1.6 (0.034, not 0.039) and RM L54I03's slopes (lift slopes, now turned into normal-force slopes). The app looks worse on four:
TN 3697's body 7.1% (5.1% before), RM A53D02 7.9% (5.9%), and RM L54I03's slope without fins 25.8% low (18.8%). It looks better
on both Tomahawk slopes and on RM L54I03's with fins. Core total drag from Mach 1.2 to 3 reads 15.4% off instead of 14.5%, with no
change to the app. The tables above are from before these corrections.
With the longer CFD noses and the shapes between them (also Dec 25), RM E51C06's cylinder has 7% too much fore drag (14%
before), TR R-100's configurations 11 and 36 have 20.0% and 19.6% too much (23.7% and 22.2%), and the full-scale RM-10 7.3%
(6.7%: its tail has too little drag, which the old nose hid; AERODYNAMICS.md, gap 16f).
With the nose's low pressure acting on a tail close behind it, and curved tails keeping a low drag to Mach 0.9 (also Dec 25; gaps
16f and 16g): 16 checks closer and 15 further, the full-scale RM-10 7.0%, TR R-100's configuration 11 20.4%, RM L51L03's whole
rocket 20.3% (21.2%), RM L53I01's long tails 6.5% and 8.4% (9.9% and 10.2%) and its short ones 5.8% and 3.6% (3.9% and 0.8%).
Grade 2 drag at Mach 0.8–1.2 goes from 12.1% to 11.3% off, at Mach 1.2–3 from 8.5% to 8.9%. The 30 flights don't change.
New: `l51l03-body-pressure`, the body pressure drag of RM L51L03 from Mach 0.8 to 1.6.
New: `l6k08a-body`, the same rocket as TN 3697's with fins 0.25 inches thick (RM L6K08a, L6J16a, L7B19): total drag within 4% at
Mach 1.05–1.35; `l55h09-fins`, three thin beveled fins (RM L55H09): 0.007–0.015 too much; `l51f29-1` to `-5`, the base drag of
five parabolic tails (RM L51F29): 0.001–0.011 off (AERODYNAMICS.md, gap 16e).

## Apogee against measured flights

Twenty-nine rockets whose apogee was measured, from the example design files that come with RASAero II
([rasaero.com](https://www.rasaero.com)): student rockets (USAF Test Pilot School 2004, Cal Poly Pomona 2005), LDRS-26
and Black Rock flights from J to Q motors, and the high-altitude Qu8k (121,478 ft), Proteus 6 and Kinsel A-601.
Six of them (added Dec 7, 2026) come only as RASAero I files (.alx1): Hubbub, Brad McGarvey's LDRS-26 flight, two
Laser/LOC-2.1 and two EZI-65 flights from Lucerne in 1988–89. They were opened in RASAero II, saved as .CDX1 and flown
there for its prediction. Four give no CG, which RASAero II needs: it was set 1.5 calibers ahead of RASAero II's CP,
and neither program's apogee moves with it (still air). The old Aerotech J125 in RASAero's motor list carries 1.6 g of
propellant, so RASAero flew those three flights with almost no loss of weight; the app flies them with the weights
of the list's other J125 record.
`validation/flights.js` flies each in the app with the file's launch weight, CG, launch site, rail, rail guides or launch shoes and wind, on RASAero's
own thrust curve for the motor (`validation/flight-motors.eng`, from OpenRocket's motor database). The geometry and
numbers are copied into `validation/cases.js` (`FLIGHTS`); the files themselves aren't in this repository.

The figures are for the current drag model (build 307), with the air aloft as build 350 takes it, the fins' leading-edge radius from build 322 (it moved Kinsel A-601, Don't Debate This and Qu8k, the three files that give one, by 0.2–1.5%). Nineteen of the apogees were read by barometric altimeters,
which read low in air warmer than standard, so those are compared with what the altimeter would have read at the
simulated apogee, for the app and for RASAero II alike (`--geometric` compares true heights instead; see "Notes on
the evidence" in [AERODYNAMICS.md](AERODYNAMICS.md)).

| Flight                                     | Max Mach | Measured (ft) | How                                  | RASAero II | App    |
| ------------------------------------------ | -------- | ------------- | ------------------------------------ | ---------- | ------ |
| Thunder and Lightning, LDRS-26             | 0.55     | 3,577         | barometric altimeter                 | +1.9%      | +7.4%  |
| Gibb, LDRS-26                              | 0.56     | 3,913         | barometric altimeter                 | −1.8%      | −0.4%  |
| Cancer Descending, LDRS-26                 | 0.57     | 6,188         | average of two barometric altimeters | −6.2%      | −4.2%  |
| LOC/Precision EZI-65 (J100), Kelly Badger  | 0.58     | 5,671         | optical tracking                     | +14.2%     | +24.2% |
| LOC/Precision EZI-65, LDRS-26              | 0.60     | 3,965         | barometric altimeter                 | −2.8%      | +4.4%  |
| Brad McGarvey, LDRS-26                     | 0.60     | 4,246         | barometric altimeter                 | +2.1%      | +4.9%  |
| USAF TPS 2004, Team 3                      | 0.64     | 3,964         | barometric altimeter                 | −6.8%      | −4.4%  |
| USAF TPS 2004, Team 2                      | 0.65     | 3,710         | barometric altimeter                 | −0.2%      | +2.4%  |
| LOC/Precision EZI-65 (J125), Mike Keller   | 0.65     | 8,068         | optical tracking                     | −7.8%      | +2.2%  |
| USAF TPS 2004, Team 1                      | 0.67     | 3,837         | barometric altimeter                 | −2.1%      | +0.9%  |
| Gary Byrum, LDRS-26                        | 0.71     | 5,732         | barometric altimeter                 | −15.6%     | −4.5%  |
| Ion Drive, LDRS-26                         | 0.80     | 8,027         | average of two barometric altimeters | −1.1%      | −5.9%  |
| Cal Poly Pomona 2005, Team Discovery       | 0.83     | 4,930         | barometric altimeter                 | −4.6%      | +1.2%  |
| Blister                                    | 0.85     | 9,026         | barometric altimeter                 | −12.5%     | −5.5%  |
| Cal Poly Pomona 2005, Team Columbia        | 0.87     | 5,085         | barometric altimeter                 | −6.9%      | −0.4%  |
| Rabia, short fin can                       | 0.90     | 10,584        | barometric altimeter                 | −9.1%      | −0.4%  |
| Hubbub, short fin can                      | 0.97     | 10,750        | barometric altimeter                 | −6.9%      | −3.7%  |
| Laser/LOC-2.1 (J125), Bill Barber          | 1.06     | 13,219        | optical tracking                     | +10.7%     | +19.0% |
| Raven, LDRS-26                             | 1.08     | 8,815         | barometric altimeter                 | −2.3%      | +15.2% |
| Laser/LOC-2.1 (J125), Tim Brown            | 1.13     | 15,818        | optical tracking                     | −5.7%      | +0.6%  |
| Rabia                                      | 1.21     | 12,745        | barometric altimeter                 | −8.5%      | +4.1%  |
| Torrent                                    | 1.28     | 12,807        | barometric altimeter                 | +2.4%      | +12.1% |
| Falcon 98 (N1000W), Black Rock 2026        | 1.79     | 43,610        | GPS                                  | −5.3%      | +1.2%  |
| Kline-Rogers L500 rocket, USXRL-89         | 1.93     | 24,771        | optical tracking                     | +7.0%      | −7.3%  |
| Kinsel A-601 (P4935)                       | 2.05     | 42,771        | GPS                                  | −3.9%      | +1.2%  |
| Full Metal Jacket, BALLS 005               | 2.29     | 37,981        | optical tracking                     | +2.1%      | +0.8%  |
| Full Metal Jacket, Black Rock 6            | 2.44     | 30,038        | optical tracking                     | +8.4%      | +1.1%  |
| Proteus 6 (P9381)                          | 2.99     | 85,067        | integrated accelerometers            | −4.2%      | +16.2% |
| Don't Debate This (N5800 minimum diameter) | 3.04     | 56,573        | average of two barometric altimeters | +7.2%      | −11.2% |
| Qu8k (Q18000)                              | 3.60     | 121,478       | integrated accelerometer             | −1.5%      | +13.8% |

| Mean absolute error (bias) | Flights | RASAero II   | App          |
| -------------------------- | ------- | ------------ | ------------ |
| All                        | 30      | 5.7% (−2.0%) | 6.0% (+2.8%) |
| Below Mach 0.8             | 11      | 5.6% (−2.3%) | 5.4% (+3.0%) |
| Mach 0.8–1.2               | 9       | 6.6% (−4.3%) | 5.8% (+2.2%) |
| Above Mach 1.2             | 10      | 5.1% (+0.4%) | 6.9% (+3.2%) |

Build 358 took the overall figure from 6.1% to 6.0%: four of these rockets have two launch lugs, and until then the app
flew one of them.

Before the six RASAero I files were added (24 flights): the app 5.6% (+2.0%), RASAero II 5.0% (−2.9%); below Mach
0.8, 3.2% (8 flights); Mach 0.8–1.2, 6.1% (6 flights). The Results tab's ± comes from 25 of the 30: the five 1988–89
Lucerne flights are compared here but left out of it (see "What is left is mostly scatter").

An altimeter turns pressure into height with the standard atmosphere's layers. Until build 355 the app used the
formula of the lowest layer at every height, which is right to 36,089 ft above sea level and reads low above it (57,800 ft for
60,300). Only Don't Debate This flew high enough on a barometric altimeter to notice: 13.7% low before, 11.2% now, and
RASAero II from 4.2% to 7.2% high.

Compared as true heights the app is 8.1% off (+6.9%) and RASAero II 6.0% (+1.9%) (24 flights: 8.1% and 5.4%). RASAero II's figures above moved
in build 350 (5.2% to 5.0%) only because its predicted apogees are turned into altimeter readings with the app's air,
which build 350 changed aloft.

**Falcon 98 (added Nov 30, 2026)** is the first flight here with its drag measured through the whole coast, not only its
apogee: the builder's Blue Raven accelerometer, from the flight report she published (Black Rock, September 19, 2026;
GPS apogee 43,610 ft; tower-launched, so no rail guides). Its apogee agrees (+0.5%) only because two errors cancel:
the coast drag the flight measured is 20–26% above the app's from Mach 1 to 1.5 (check case `falcon98-coast`, below),
and RASAero's N1000W thrust curve, flown here as for every flight, has about 8% less impulse than the report rebuilds
from the same accelerometer. RASAero II's own prediction is its author's run with the fins entered as 1/8 in square
slabs; with them as the 0.180 in rounded plate it gives 45,600 ft (+4.6%), and its drag on the fins as built
(hexagonal) runs about as far under the measurement as the app's does.

Three more flights, shared by flyers with their permission (their design files stay out of this repository). The two
Estes flights were logged by an altimeter that reports peak and average acceleration, coast-to-apogee and
apogee-to-ejection times, ejection altitude and top speed; its accelerometer stops at about 23 g, and above that its
acceleration and top speed read low.

| Flight                                        | Mach | Measured                                                                 | App              |           |
| --------------------------------------------- | ---- | ------------------------------------------------------------------------ | ---------------- | --------- |
| CT Concept 98, Cesaroni 6251M1400, Black Rock | 1.5  | GPS apogee about 17,400 ft                                               | 16,683 ft        | −4.1%     |
| Estes Partizon, AeroTech I205W                | 0.97 | apogee 4,263 ft (ejection 0.9 s before it, at 4,213 ft)                  | 4,246 ft         | −0.4%     |
| Estes Ascender, AeroTech H135W                | 0.77 | top speed 880 ft/s, peak 22.9 g, ejection at 3,943 ft, 2 s before apogee | 866 ft/s, 22.0 g | see below |

- **Concept 98**: as the flyer set it up, with its pair of rail buttons, its tail cone painted rather than smooth, the field's
  3,898 ft elevation and its saved weather. Before the rail buttons and paint were added the app gave 18,075 ft (+3.9%);
  OpenRocket 24.12 gives 16,875 ft (−3.0%) on that earlier file. Until build 341 the app gave 17,452 ft (+0.3%): this
  rocket's tail cone is a 16° boattail to 0.72 of the diameter, the flow counted as attached to it, and build 341's
  boattail correction (AERODYNAMICS.md, Boattails) roughly doubles its drag above Mach 0.9. Direct measurements of
  15° boattails at Mach 1.2 to 1.3 (NASA TM X-1960) agree with the corrected value within 0.01, so the earlier
  match rested on too little boattail drag; what offsets it on this rocket is not known (gap 15). Build 354's
  boattail drag (worked from the tail cone's own outline, with a share below Mach 1) took it from 17,243 ft (−0.9%)
  to 16,683 ft: 0.7 points from the change above Mach 1 and 2.5 from the drag below Mach 1, which was fitted to
  boattails of 3° to 10° and is less sure on a 16° cone (AERODYNAMICS.md, gap 16). The finish decides more than
  either: every part is filed as glossy paint (40 µm), and at 20 µm (smooth) the app gives 17,614 ft (+1.2%).
- **Partizon**: flown at the launch conditions saved with the file, on a 10 s delay, which puts the charge 0.6 s before
  apogee as on the flight; the app's coast from burnout to apogee, 10.6 s, matches the altimeter's 10.8 s. The
  altimeter's peak of 23.0 g is its limit (the app gives 47 g), so its 905 ft/s top speed reads low (the app
  gives 1,112 ft/s).
- **Ascender**: the charge fired while the rocket was still climbing, so its 4,030 ft top altitude is short of a full
  apogee and isn't graded. Its boost is: peak acceleration and top speed agree within 4%, below the altimeter's limit.
  The app passes 3,943 ft about 5.6 s after burnout, which fits the motor's shortest delay (6 s); with that delay the app
  gives 4,079 ft for the highest point after ejection (+1.2% on the logged 4,030 ft). Without the early charge it would
  have reached 4,646 ft.

Rerun Nov 28 (build 350's rounded leading edges) from the files as the flyers last sent them; the earlier figures in this section's notes come from older
builds and earlier versions of the files.

Concept 98 was flown again on Dec 26 with build 355's drag (buttons, trailing edges and noses): 16,492 ft (−5.2%). The two
Estes files weren't at hand then.

None of these is in the averages above, which cover the RASAero II files only. `node validation/shared-flights.js
--dir <folder>` flies them again from a folder holding the three design files (kept outside the repository).

**The app is 6% off on these flights, a little high, and 7% above Mach 1.2.** None of its constants were set from
these flights, and the comparison is not entirely independent of RASAero II either: these are the flights RASAero
II's author chose to publish, and its own model is partly calibrated on flights like them. Flight-to-flight scatter
is real too: the three Test Pilot School rockets are the same airframe on the same motor within 0.16 lb, and their
measured apogees spread over 7%.

**What is left is mostly scatter.** Above Mach 1.2 three flights are within 3%, Rabia is 4% high and the L500 7%
low, and the rest are Qu8k (+13.8%), Proteus 6 (+16.1%), Torrent (+12.1%) and Don't Debate This (−11.2%); just
under Mach 1.2, Raven is +15%. Each of those has a reason of its own:

- **Qu8k: the motor and the measurement, not the drag.** Its flight recorder is public, and
  `validation/qu8k-coast.js` works through it (below). The thrust curve in the file is the pre-flight
  prediction: the recorder shows a peak of about 3,200 ft/s against the 3,800 ft/s the curve gives the app (and gave
  RASAero II in the flight report's own plot), about 130,000 N·s delivered against 142,000, and a burn to 10.6 s. The
  121,478 ft is the accelerometer integrated twice with no zero correction; with the +0.07 g the sensor reads in
  the near-vacuum coast taken off it is about 112,000 ft. And the rocket flew from a tower with no rail guide, though
  the file has one (it is flown here without). So this flight cannot judge the drag model by its apogee.
- **Proteus 6** was also measured by integrating accelerometers, and its recorder isn't public. The app's top speed
  (3,208 ft/s) matches the measured 3,201.
- **Don't Debate This** reached 56,000 ft, read by barometric altimeters. Its −11.2% rests on how warm the air was
  all the way up, which the pad's temperature only suggests (the offset is carried through the troposphere and
  dropped above it).
- **Raven** is a single flight of a 1.75 in rocket 42 diameters long with rounded fins; with regular paint it was +7% on the old motor curve, below.
  Audited Nov 22 against its RASAero II file with Raven, Torrent and Rabia: the cases match the files part for part,
  and opened in the app through its own reader each flies to the case's apogee (with the boundary layer the
  validation uses; the reader takes the files' "Turbulence False" as natural transition, 2–3% higher). The weather is
  plausible (LDRS-26 was at Jean, Nevada, July 12–17, 2007, so 100°F is likely). The motor was part of the error: until
  build 355 it flew on the J570W's 1998 test curve, which holds 1,034 N·s, 6% over the 973 N·s the motor is certified at,
  and was +22.4% (Gary Byrum's, the other J570W, +2.0%). Two rockets of Harvey Mudd College's rocketry course flew J570Ws
  with accelerometers aboard and measured less than the curve: 954 N·s on a Madcow Adventurer, whose other motors came
  within 5% of their curves, and about 890 on a GoDevil 38. The curve is now scaled to the certified impulse, with the
  certified weights, here and in the app's list (`tools/motor-catalog/corrections.json`). It moves Raven closer and Byrum
  further off. The other motors' curves here differ from their listed impulse by 2.7% (I284W, below) and 5.6% (K550W, above);
  the rest are within 1.1%. They are flown as published: scaling every catalog motor to its listed impulse was tried on
  Nov 23 and taken back (it moved the 23 flights from 6.3% to 6.6%), and the propellants' specific impulses, checked on
  Dec 26, don't favor either figure as a rule. A curve is changed only where there is evidence for that motor.
- **The four 1988–89 flights from Lucerne** (Laser/LOC-2.1 and EZI-65, optical tracking, old single-use motors)
  scatter more than the model could: the two Laser/LOC-2.1 flights are the same design on the same motor, half a
  pound apart, and their measured apogees differ by 18% (15,818 and 13,219 ft), where both programs put them within
  2% of each other. The EZI-65 on a J100 is 14% high in RASAero II and 25% high in the app. The Kline-Rogers L500, from the same
  dry lake in June 1989, is set aside with them: its track had an error of 11.7%, over the 10% Tripoli allows for a
  record, on a chalk cloud that blew away in 3 to 4 seconds (rec.models.rockets FAQ, November 1992).
- **Torrent** has rounded fins too, and a 1/16 in step at its fin can. Until build 307 that step was charged most
  of stagnation pressure, two to seven times what steps measure (NASA TN D-8040), which hid about 7% of apogee;
  the rockets with rounded fins need more drag than the app gives them (AERODYNAMICS.md, known gaps).

**How the rockets were finished is the largest unknown.** The files describe most of these rockets as "Smooth (Zero
Roughness)", RASAero II's own setting, so they fly here with the nearest OpenRocket finish, polished (2 µm). How they
were really finished isn't recorded:

| Finish given to the "zero roughness" rockets            | Mean error | Bias  | Above Mach 1.2                             |
| ------------------------------------------------------- | ---------- | ----- | ------------------------------------------ |
| Polished, 2 µm (as the files say; the headline numbers) | 6.0%       | +2.8% | 6.9%                                       |
| Smooth paint, 20 µm                                     | 5.9%       | +1.5% | 7.1% (9 flights: one falls below Mach 1.2) |
| Regular paint, 60 µm                                    | 8.3%       | −5.4% | 9.1% (9 flights: one falls below Mach 1.2) |

Regular paint on all of them overshoots (the student rockets then come out 7–13% low, the L500 25% low), so the real
finishes were probably mixed, and smoother on these rockets than on the weighed hobby rockets further down, which
needed regular paint and rail buttons. The headline keeps the files' own setting rather than whichever finish fits
best, which would turn these check flights into tuning. Finish matters more above Mach 1 than below it: Proteus 6
goes from +16.0% polished to +8.2% with smooth paint and −6.0% with regular paint. (`node validation/flights.js
--zero-finish smooth` or `normal` flies these rockets with the other finish.)

### Drag above Mach 2 measured in a flight: Qu8k's recorder

In the coast an axial accelerometer reads the drag over the mass and nothing else. Qu8k's R-DAS recorded it at 200 Hz
(the recorder file and the flight report are on the builder's page, ddeville.com), and the rocket was weighed after
the flight (154.5 lb), so each moment of the coast gives a drag coefficient. `validation/qu8k-coast.js` works it out
from 13.5 s (after the motor's tail-off) to 26 s (while the drag is still over 0.5 g), with the speed and height from
integrating the same accelerometer, and sets the app's coasting drag coefficient beside it at the same speed and
height. The quarter-second means of the recording are in `validation/cases.js` (`QU8K_COAST`).

| Mach | Height (ft) | Measured Cd | App   | App against measured |
| ---- | ----------- | ----------- | ----- | -------------------- |
| 2.74 | 27,300      | 0.310       | 0.333 | +7%                  |
| 2.59 | 32,800      | 0.313       | 0.346 | +11%                 |
| 2.43 | 37,800      | 0.322       | 0.364 | +13%                 |
| 2.30 | 42,600      | 0.317       | 0.385 | +22%                 |
| 2.18 | 47,100      | 0.325       | 0.406 | +25%                 |
| 2.03 | 53,500      | 0.310       | 0.435 | +40%                 |

Over the whole stretch the app is **23% high** (measured 0.305, app 0.375) with the air aloft as the app takes it
from the pad's temperature (as much warmer than standard as the pad through the troposphere, standard above it),
and **12% high** (0.331 against 0.372) with standard air all the way up; the day's upper air isn't known. With no
zero correction it would be 34% and 23%. The measured coefficient
stays near 0.31 as the rocket climbs and slows; the app's rises, with its skin friction (the Reynolds number falls
with the thinning air) and its base drag (the Mach number falls).

**This is not a clean measurement of the airframe's drag, and nothing was changed on it.** Qu8k's motor carried a 6 in
by 4 in grain of tracking smoke in its forward closure (the flight report, on the motor), which burned through the
coast and vented through the nozzle into the base. Gas bled into a base raises the pressure there (it is how
base-bleed artillery shells gain range), and the thinner the air, the larger the bleed is beside the flow around the
base, so the base drag falls further the higher the rocket gets: the shape of the difference above. The four flights
below, with nothing burning in the coast, rise as the app does. What Qu8k's recorder does show is that the app's high
apogee for this rocket is not from too little drag: it comes from the thrust curve.

The same integration gives the apogee the accelerometer implies: about 113,000 ft with the zero taken off (integrated
to 40 s and coasting on from there), against the 121,478 ft reported from the uncorrected reading.

### Does the drag coefficient rise with height as the app says? Four tracked two-stage flights

The app takes the boundary layer as turbulent from the nose tip, so its skin-friction coefficient rises as a rocket
climbs into thinner air, and its base drag rises as the rocket slows. If the boundary layer turned laminar in the
thin air instead, a real rocket's drag coefficient would rise less than the app's, or fall. Four two-stage flights
tracked by Multitronix's Kate system (BALLS 2014, 2017 and 2019; apogees from 90,000 to 142,000 ft) test that: their
flight summaries (multitronix.com) plot the sustainer's accelerometer through the coast, and the plots are line work
the numbers can be read from. Neither the sustainers' weights nor their shapes are published, so only the change
along each coast can be compared: the drag deceleration over the dynamic pressure, as a ratio to its first point,
against the app's drag coefficient for a stand-in sustainer (a 4 in body 100 in long, 5:1 von Kármán nose, four
beveled fins) at the same Mach numbers and heights. `validation/coast-trend.js`; the readings are in
`validation/cases.js` (`KATE_COASTS`).

| Flight                | From                | To                  | Flight's rise | App's rise |
| --------------------- | ------------------- | ------------------- | ------------- | ---------- |
| Stratospheric Express | Mach 2.6, 28,500 ft | Mach 1.7, 55,900 ft | 1.28–1.43     | 1.37–1.43  |
| Anniversary Special   | Mach 2.7, 27,700 ft | Mach 1.5, 60,800 ft | 1.30–1.47     | 1.54–1.61  |
| A Money Pit           | Mach 2.5, 46,600 ft | Mach 2.1, 60,200 ft | 1.21          | 1.19–1.20  |
| SVJ2                  | Mach 3.3, 39,300 ft | Mach 2.5, 70,300 ft | 1.50–1.57     | 1.37–1.41  |

Each range is from the air aloft as the app takes it from the pad's temperature (the lower figure) to standard air
all the way up. Over the four coasts the app's rise is 4% more than the flights' with the first and the same as
theirs with the second; flight by flight it is from 10% less (SVJ2) to 19% more (Anniversary Special). So up to
60,000–70,000 ft these rockets' drag rose with height as a turbulent boundary layer's does, and the app's does; there
is no sign of a laminar boundary layer to allow for. The limits: the stand-in is not these rockets (a longer or
shorter body shifts the app's rise by a few points), the upper air on each day is bracketed, not known, and above
about 60,000 ft the drag is too small beside the rocket's tilt and the sensor's zero to read.

### Drag from Mach 2.1 down measured in a flight: Proto's recorder

"Proto" (Paul Gagnon, BALLS 2015) was a 98 mm minimum-diameter rocket on an N4036 research motor, tracked by
Multitronix's Kate system; the page for the flight (multitronix.com) gives the recorder's spreadsheet. Its recovery
failed, so the record holds a clean coast from Mach 2.1 to apogee at 39,700 ft and then a nose-first fall back
through Mach 0.9, and in both the accelerometer reads the drag over the mass. The accelerometer's speed agrees with
the GPS's within 1% once the GPS recovers. `validation/proto-coast.js`; the readings are in `validation/cases.js`
(`PROTO_COAST`).

Two things are not on the page and had to be worked out. **The burnout mass**: the rocket was 46 lb on the pad, and
the accelerometer through the burn gives 16,200 N·s, which is 7.4–8.0 kg of propellant, so 13.2 kg at burnout, give
or take 0.3 (2%). **The shape**: measured from the page's photograph of the rocket standing beside its builder,
scaled by the 48 in motor case that is its bare lower body (nose 25.4 in, body 88.7 in, three fins 13.1 in at the root
and 4.8 in span, taken as 3/16 in plate with beveled edges).

| Mach           | Height (ft) | Measured Cd | App   | App against measured |
| -------------- | ----------- | ----------- | ----- | -------------------- |
| 2.11           | 9,900       | 0.471       | 0.531 | +13%                 |
| 1.82           | 13,700      | 0.526       | 0.571 | +8%                  |
| 1.60           | 17,000      | 0.549       | 0.597 | +9%                  |
| 1.36           | 21,000      | 0.592       | 0.622 | +5%                  |
| 1.10           | 25,700      | 0.618       | 0.655 | +6%                  |
| 0.90           | 29,500      | 0.475       | 0.486 | +2%                  |
| 0.80           | 31,500      | 0.487       | 0.498 | +2%                  |
| 0.87 (falling) | 24,200      | 0.463       | 0.480 | +4%                  |
| 0.94 (falling) | 12,900      | 0.452       | 0.480 | +6%                  |

That is with smooth paint and standard air aloft. By finish and upper air, the app's mean error is:

| Finish, air aloft                   | Coast above Mach 1.2 | Mach 0.75–1.2 | Falling, Mach 0.6–0.95 |
| ----------------------------------- | -------------------- | ------------- | ---------------------- |
| Smooth paint, as warm as at the pad | 5.9% (+6%)           | 6.1% (+1%)    | 5.5% (+5%)             |
| Smooth paint, standard              | 8.1% (+8%)           | 4.4% (+4%)    | 7.1% (+7%)             |
| Polished, as warm as at the pad     | 1.2% (0%)            | 5.7% (+1%)    | 6.4% (+4%)             |
| Polished, standard                  | 1.7% (+2%)           | 4.1% (+4%)    | 5.6% (+6%)             |

So on this rocket the app is within about 8%, a little high, from Mach 2.1 to Mach 0.6, which is inside what the
burnout mass, the photograph and the unknown fin thickness allow (1/8 in fins would lower the app's figure by about
10% above Mach 1). The drag measured rising and falling agrees with itself within 5% at the same Mach number.

One thing it showed about the app: the fin can is a welded sleeve over the motor case, and how much of a step its
forward edge makes can't be seen. Entered as a 0.19 in step (a short transition from 3.9 to 4.28 in), the app's drag
came out 40–50% above the measurement over Mach 1 and about 20% above it below: it gave a short, steep increase in
diameter most of stagnation pressure, though a step that small lies inside the boundary layer. Build 307 gives
steps their measured drag (NASA TN D-8040; AERODYNAMICS.md, "Shoulders, flares and steps"), and with that the
0.19 in step comes out 20–30% above the measurement, so Proto's real step was smaller than that. The figures above
are for a flush fin can.

Hoerner's drag of surface imperfections (_Fluid-Dynamic Drag_, ch. V) was also tried and left out: a joint or step
between airframe sections sits inside the boundary layer and feels only its slow air (q_eff ≈ 0.75·q·(h/δ)^1/3), so even
a sharp 0.25 mm step adds about 0.2% to the drag.

Changes made because of these flights, under the model before build 288 (the figures in this list are that model's,
compared as true heights):

- **Bevel lengths** (build 282). RASAero's "hexagonal" fins record how long the bevels are, and beveled fins in the
  app now take them (Ackeret: K = 1/e₁ + 1/e₃, each bevel capped at what a square edge would cost). That moved the
  mean error from 11.7% to 11.2% and above Mach 1.2 from 17.6% to 16.1%; the Kinsel A-601, beveled over about 1% of
  its chord, from +44% to +34%.
- **Tail cones** (build 284). The supersonic base drag's boattail correction gave steep, separated tail cones the
  relief of attached flow, and near Mach 1.2 removed nearly all base drag even behind gentle ones, against the RM-10's
  measured base pressure in flight (NACA TN 3320). It now counts only the attached share of a tail cone and fades in
  from Mach 1.5 to 2. Proteus 6 went from +33% to +19% and Qu8k from +36% to +21%; the mean error from 11.2% to 9.9%.
  The CT Concept 98 flight above is what showed it.
- **Compared with the build before the TN 3819 and trailing-edge changes**, the mean error went from 12.0% to 11.7%: 14
  flights closer, 3 further, 6 unchanged.

## Weighed and logged hobby rockets: apogee and drag in the coast

Harvey Mudd College's rocketry course (E178, Prof. Erik Spjut) publishes, for the ordinary kit rockets its students
fly, each rocket's design file, its weight and CG without a motor, and every flight's motor, air temperature, wind
and recorder files ([flight data page](https://pages.hmc.edu/spjut/AdvRoc/FlightData.md.html)). That is what the
apogee checks above lack: the rocket weighed, and an accelerometer on board.

Between burnout and apogee an accelerometer along the rocket reads the drag deceleration directly: gravity pulls on
the sensor and the rocket alike, so it doesn't show. With the rocket's weight that gives the drag coefficient,
whatever the motor did. `validation/cases.js` (LOGGED) has the seven flights that pass two checks on the sensor: the
launch weight the boost implies with the motor's rated impulse is within 12% of the weighed rocket, and the height the
accelerometer makes of the climb is within 8% of the barometer's. `npm run validate:logged` flies each one two ways:

| Flight                           | Barometer apogee, ft | App, as filed      | App, painted with rail buttons | Coast Cd (Mach) | App, as filed      | App, painted with rail buttons |
| -------------------------------- | -------------------- | ------------------ | ------------------------------ | --------------- | ------------------ | ------------------------------ |
| Madcow Mini DX3, F67W, flight 1  | 1,730                | +14.2%             | +4.6%                          | 0.717 (0.25)    | −17.7%             | −2.4%                          |
| Madcow Mini DX3, F67W, flight 3  | 1,597                | +21.9%             | +12.0%                         | 0.774 (0.20)    | −21.5%             | −10.0%                         |
| Madcow Mini DX3, F67W, flight 5  | 1,723                | +11.9%             | +3.0%                          | 0.765 (0.25)    | −22.5%             | −8.6%                          |
| Madcow Mini DX3, G79W            | 3,010                | +12.6%             | −2.4%                          | 0.664 (0.35)    | −14.3%             | +7.4%                          |
| Madcow Mini DX3, H128W           | 4,095                | +21.4%             | −0.1%                          | 0.717 (0.40)    | −21.2%             | −0.2%                          |
| LOC Vulcanite, G78G              | 1,381                | +1.8%              | −1.3%                          | 0.663 (0.20)    | +2.8%              | +10.5%                         |
| LOC Dual Deploy Vulcanite, I140W | 3,804                | +4.0%              | −3.6%                          | 0.703 (0.30)    | +0.3%              | +11.2%                         |
| **Mean error (bias)**            |                      | **12.5% (+12.5%)** | **3.8% (+1.7%)**               |                 | **14.3% (−13.4%)** | **7.2% (+1.1%)**               |

What it shows:

- **The design files are optimistic, not the model.** They are set to a polished finish and have no rail buttons or
  launch lug. Flown that way the app (and OpenRocket, which the app agrees with on these files) is 2–22% high. With
  regular paint (60 µm) and a pair of 1010 rail buttons it is within a few percent in both apogee and drag. What the
  rockets really had isn't recorded, so this is a plausible set-up, not a measured one.
- **Small rockets are where it matters.** A pair of 1010 rail buttons adds about a tenth to the drag of the 1.6 in
  Mini DX3 and a few percent to the 2.3 in Vulcanites; the buttons don't shrink with the rocket.
- **Two errors were hiding each other here (Dec 26).** Rail buttons had 1.6 times too much drag below about Mach 0.8 and thick
  square trailing edges too little (AERODYNAMICS.md, gap 23). Either one put right alone moves the coast drag's bias from +3.6% to
  −1.0% or +5.8%; both together, to +1.1%. The mean errors hardly move (apogee 3.5% to 3.8%, drag 6.7% to 7.2%).
- So the app now says so: under the results, a design with a polished finish or with no rail buttons or lug gets a
  note with what each is worth on that flight and a button to change it.

What isn't in the set: flights whose recorder failed the two checks (among them every classic Featherweight Raven
file, whose accelerometer read 12–21% low against a second recorder on the same flights), the Estes rockets (their drag
is about the size of the sensor's resolution, and their fins aren't trapezoids), and the 38 mm prototype (two fin
sets). On those, the app's apogee as filed is within 4% for the Estes Top Shot's six flights and 0–5% high for four
J-motor flights of the prototype.

The same measurement is in the app: import a flight's altimeter file with an accelerometer column into the Flight
Log and it shows the drag the coast measured and can calibrate to it (`tests/coast.js` checks it against a flight of
known drag).

## The apogee range on the Results tab

The small ± beside the apogee, and the top of the range the waiver check uses, come from the measured flights above.
For the flight's band of top speeds, `validation/flights.js --accuracy` takes where each real apogee landed against the
app's prediction and writes the mean and standard deviation to `src/data/apogee-accuracy.js`:

| Top speed      | Flights | Mean  | Standard deviation | 1σ range (shown) | 90% range (waiver check) |
| -------------- | ------- | ----- | ------------------ | ---------------- | ------------------------ |
| Below Mach 0.8 | 9       | −0.6% | 4.4%               | −5.5% to +4.4%   | −9.1% to +8.0%           |
| Mach 0.8–1.2   | 7       | +0.4% | 6.6%               | −7.4% to +8.1%   | −13.4% to +14.1%         |
| Above Mach 1.2 | 9       | −3.6% | 8.1%               | −12.7% to +5.5%  | −19.4% to +12.2%         |

Negative is lower than predicted. With this few flights each range is a prediction interval for one more flight
(Student's t for that many flights, widened by √(1 + 1/n)), so the 1σ range is a little wider than one standard
deviation; the ranges tighten as flights are added. The range is uneven where the app has tended to predict high or low,
but the predicted apogee itself isn't moved. The flights were weighed and not calibrated, so two allowances are added
(root-sum-square) by judgment: an estimated weight widens the range 10% down and 3.6% up (at 90%), and a drag
calibrated to one of your own flights replaces the band's figures with 3%. The dispersion run's spread is added the same
way. Mach 0.8–1.2 is wide on both sides because of one flight (Raven, 13% under its prediction); the shared flights
(Partizon −0.4%, Concept 98 −4.1%) aren't in it, because their design files aren't in this repository.

## Running the checks

You need the built page (`node build.js`) and Playwright's Chromium (`npx playwright install chromium`).

```
npm run validate:arcas                                   # CP against NASA's Arcas data
npm run test:drag                                        # drag against the NACA reports
npm run validate:openrocket -- --jar OpenRocket-24.12.jar   # apogee against OpenRocket's examples
npm run validate:accuracy                                # every measured rocket, by speed band
npm run validate:flights                                 # apogee against measured flights
node validation/flights.js --accuracy src/data/apogee-accuracy.js   # the Results tab's apogee range from them
npm run validate:logged                                  # apogee and coast drag against weighed, logged flights
npm run validate:qu8k                                    # drag above Mach 2 against Qu8k's flight recorder
npm run validate:proto                                   # drag from Mach 2.1 down against Proto's flight recorder
npm run validate:coast-trend                             # how drag changes with height in four tracked flights' coasts
```

The OpenRocket comparison also needs Java 17 or later and
[OpenRocket's release jar](https://github.com/openrocket/openrocket/releases/download/release-24.12/OpenRocket-24.12.jar).
Give it folders of your own `.ork` files after the jar to compare those instead, and `--csv results.csv` to save the
per-flight table.

## Reporting a difference

If the app disagrees with a real flight, OpenRocket or RockSim, please open an issue with the **Accuracy report**
template, with the design file, the motor and conditions, and the other number. Altimeter data from real flights is
the most valuable of all: it's the one reference that isn't another model.
