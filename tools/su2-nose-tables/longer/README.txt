MORE NOSES (SU2, no friction): the lengths and shapes the first set left out

To run: double-click run_noses.bat. It makes its own meshes. To stop, press Ctrl+C or close the window; run it again
and it carries on. When it says "All done", tell Claude, or send send_to_claude.zip.

It goes in this order (435 runs):
  1. Solver check, 22 runs: a 3-diameter cone against exact theory, and an ogive at Mach 0.6 that should have no drag.
     If either is off, it stops there.
  2. The seven shapes of the first set, 8 and 10 diameters long, and a parabolic nose 15 diameters long.
  3. Three shapes that lie between those: parabolic K = 0.91, parabolic K = 0.775, and Haack C = 1/3 (LV-Haack), each
     2, 3, 4, 5, 6, 8 and 10 diameters long.
  4. Proof: two 10-diameter noses on a mesh twice as fine; one with the far field at 100 diameters.
Every nose is run at Mach 0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.2, 1.5, 2, 3 and 5.

It is set up exactly as the first set was: true axisymmetric slice, slip walls, wall cells 0.01 D, far field 40 D,
each Mach number started from its neighbour's finished solution. The one change: a run may stop after 300 steps when it
has settled, where the first set always did 500.
To use less of the computer, edit the JOBS line in run_noses.bat.
