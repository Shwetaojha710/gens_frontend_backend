@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo Run INSTALL_FFD.bat first.
  pause
  exit /b 1
)
if not defined FFD_INTERNAL_KEY set FFD_INTERNAL_KEY=dev-ffd-local-key
if not defined FFD_PORT set FFD_PORT=5050
echo Starting Free Formatting Document service on 127.0.0.1:%FFD_PORT%
echo LibreOffice is the intended renderer. Word COM is optional.
echo PyMuPDF is AGPL — legal review required before production shipping.
.venv\Scripts\python.exe ffd_gateway.py
pause
