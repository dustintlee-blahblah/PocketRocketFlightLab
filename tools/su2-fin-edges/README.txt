ROUNDED FIN EDGES (SU2, with friction): the drag of a round front and a round back on a flat fin

To run: double-click run_fin_edges.bat. It makes its own meshes. To stop, press Ctrl+C or close the window; run it
again and it carries on. The results of the December 26, 2026 run are in report.txt and results.csv; AERODYNAMICS.md,
gap 23, says what they showed.

96 runs, two-dimensional, on a flat fin section, about nine hours on a desktop:
  1. Tests against measurements: a plate with corners rounded by 1/8 and 1/4 of its thickness (where the air comes back
     to the side), and a half-round front at Mach 1.5 and 1.7. Both passed.
  2. A half-round front on 1/16, 1/8 and 1/4 in fins, Mach 0.2 to 1.7, laminar until it breaks down and turbulent from the
     front, and an edge only partly rounded.
  3. Half-round and square backs behind sides 20 and 44 thicknesses long, Mach 1.05 to 2. The four at Mach 2 never settled.
  4. Finer meshes for each.
The Mach number is the one square to the edge, so a swept fin sees less than the rocket's.

Below Mach 1 a square back's wake sheds vortices, and SU2 missed the measured suction there (ARC R&M 3427) both steady and
stepped through time, so no backs are run below Mach 1.05.
To use less of the computer, edit the JOBS line in run_fin_edges.bat.
