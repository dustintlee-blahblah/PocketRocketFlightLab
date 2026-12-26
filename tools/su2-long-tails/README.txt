LONG TAILS (SU2, no friction): what the nose does to the drag of the tail behind it

To run: double-click run_tails.bat. It makes its own meshes. To stop, press Ctrl+C or close the window; run it again
and it carries on. The results of the
December 25, 2026 run are in report.txt and results.csv; AERODYNAMICS.md, gaps 16f and 16g, say what they showed.

156 runs, about an hour and a half on a desktop:
  1. Nine whole bodies: the RM-10; RM E51C06 model 1; RM L51L03; five from RM L53I01; and a short model rocket with an
     ogive nose, a tube 2 diameters long and a tail cone.
  2. Three of the same tails alone behind an endless tube. The difference is what the nose does.
     All at Mach 0.8, 0.9, 0.95, 1.0, 1.05, 1.1, 1.2, 1.4, 1.6, 1.8, 2 and 2.4.
  3. Proof: two bodies on a mesh twice as fine, one with the far field at 100 diameters.

The bodies have no fins, and a tube of the base's size stands in for the wake, as in the boattail runs of December 21.
It is set up as the nose runs were: a true axisymmetric slice, slip walls, wall cells 0.01 D, far field 40 D, each Mach
number started from its neighbour's finished solution.
To use less of the computer, edit the JOBS line in run_tails.bat.
