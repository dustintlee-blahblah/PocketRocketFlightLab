@echo off
rem Rounded fin edges in SU2, with friction: makes its own meshes, runs the tests, then the rest.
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
%PY% -c "import numpy" 2>nul || (
  echo Installing numpy, once...
  %PY% -m pip install --upgrade numpy || (echo pip failed. & pause & exit /b 1)
)
%PY% -u run_fin_edges.py all
echo.
pause
