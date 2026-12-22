@echo off
rem Nose and boattail pressure-drag tables in SU2: makes its own meshes, checks the solver, then runs everything.
rem Close the window or press Ctrl+C to stop; run it again to carry on. Needs Python 3 and SU2.
rem To use less of the computer, remove "rem " from the next line (runs at the same time, 2 processes each):
rem set "JOBS=2"
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (where python >nul 2>nul && set "PY=python")
if not defined PY (
  echo Python was not found. Install it from https://www.python.org/downloads/ and tick
  echo "Add python.exe to PATH" on the first screen of the installer. Then run this again.
  pause
  exit /b 1
)
%PY% -c "import gmsh, numpy" 2>nul || (
  echo Installing gmsh and numpy, once...
  %PY% -m pip install --upgrade gmsh numpy || (echo pip failed. & pause & exit /b 1)
)
%PY% -u run_tables.py all
echo.
pause
