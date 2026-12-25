NOSE AND BOATTAIL PRESSURE-DRAG TABLES (SU2, no friction)

To run: double-click run_tables.bat. It makes its own meshes. To stop, press Ctrl+C or close the window; run it
again and it carries on. When it says "All done", the figures are in report.txt and
results.csv. results.csv here is the run of December 21, 2026, behind src/js/physics/nose-tables.js. That file uses
the nose runs only; the app does not use the boattail runs.

It goes in this order:
  1. Solver check, 26 runs. A 3-diameter cone is compared with exact theory (Taylor and Maccoll) at Mach 1.5 to 5,
     and an ogive at Mach 0.6, where the drag should be zero. If either is off, it stops there.
  2. Noses: conical, tangent ogive, Von Karman, parabolic (K = 1), elliptical, 1/2 power, 3/4 power, each 2, 3, 4,
     5 and 6 diameters long, with sharp or natural tips and a long cylinder behind.
  3. Boattails: straight cones of 5, 10 and 15 degrees down to 0.6, 0.7 and 0.8 of the diameter, with a long cylinder
     ahead and a cylinder of the small diameter behind.
     Both at Mach 0.6, 0.8, 0.9, 0.95, 1.0, 1.05, 1.2, 1.5, 2, 3 and 5.
  4. Proof: four shapes on meshes twice as coarse and twice as fine; two with the far field at 100 diameters. (The
     standing-start against warm-start comparison is part of step 1.)

How it is set up:
  - A true axisymmetric slice (SU2's AXISYMMETRIC option), not a 3-D wedge.
  - No friction: slip walls, and a viscosity too small to matter. (SU2 8.6.0's Euler option crashes on
    axisymmetric flow, a known fault in that version, so its viscous solver is used this way.)
  - Wall cells 0.01 D, finer at tips and corners. Far field 40 D away in every direction.
  - Warm starts: each shape starts once at Mach 2, first order. Every other Mach number starts from its neighbour's
    finished solution. If that fails, it tries a first-order stage, then a standing start.
  - A run counts as converged when the density residual is down 3 orders and the drag has moved less than 0.0002 in
    the last 300 steps. It is continued up to 12,000 steps to get there. Anything that doesn't is marked with *.

report.txt has the tables and checks, results.csv every run, work\ the meshes, settings and histories.
To use less of the computer, edit the JOBS line in run_tables.bat.
These are pressure drag only. They say nothing about base drag or friction.

longer\ is the second set, December 22, 2026: noses 8, 10 and 15 diameters long, and shapes between those above.
It has its own README, scripts and results.
