Pressure drag of a flare behind a tube in supersonic flow (frictionless).

flare.c      Marches the exact (Euler) equations for a body of revolution from the nose back: a pointed parabolic nose, a tube
             and a conical flare. Usage: flare r1 angle M cells stretch 0 0 1 start tube, lengths in flare end diameters.
             The same solver with a cone as the body is within 0.1% of Taylor and Maccoll's exact theory.
results.txt  [tube radius / flare end radius, angle in degrees, Mach number, drag on the added area], 20 diameters of tube.
run.py       Solves them again (--solve) and fits the share of a flat ramp's extra pressure.

Against a wind tunnel: NASA TM X-653's 20 degree flare behind a pointed cone 2 diameters long and 2 diameters of tube, given
to the solver as it was built, comes out at 0.402, 0.316 and 0.273 at Mach 1.97, 2.94 and 4.05; measured 0.388, 0.335 and
0.264. Behind a long tube instead it is 0.03 more: the nose's low pressure reaches a flare close behind it.
