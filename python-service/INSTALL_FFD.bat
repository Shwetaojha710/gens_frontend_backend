@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (set "PYTHON=python") else (set "PYTHON=py -3")
%PYTHON% -m venv .venv
if errorlevel 1 goto fail
.venv\Scripts\python.exe -m pip install -r document-layout-studio\requirements.txt
if errorlevel 1 goto fail
echo Installation complete. Run START_FFD.bat
pause
exit /b 0
:fail
echo Installation failed. Install Python 3.11 or newer and retry.
pause
exit /b 1
