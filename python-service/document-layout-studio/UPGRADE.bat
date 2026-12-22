@echo off
setlocal
cd /d "%~dp0"
set "TARGET=D:\DocumentLayoutStudio"
if not exist "%TARGET%\app.py" (
 echo Existing installation not found at %TARGET%.
 echo For a fresh installation run INSTALL.bat then START.bat in this folder.
 pause
 exit /b 1
)
if /I "%CD%"=="%TARGET%" (
 echo Extract this ZIP into a SEPARATE folder before running upgrade.
 pause
 exit /b 1
)
echo Stop the old server with Ctrl+C before proceeding.
echo Existing data and Python environment are preserved.
pause
set "BACKUP=%TARGET%\backup-before-v12-%RANDOM%-%RANDOM%"
mkdir "%BACKUP%" || goto fail
for %%F in (app.py engine.py studio.py layout.py v12server.py visual.py legacy.py designer.html START.bat INSTALL.bat README.txt requirements.txt TEST.py TEST_V12.py) do (
 if exist "%TARGET%\%%F" (
  copy /Y "%TARGET%\%%F" "%BACKUP%\%%F" >nul || goto fail
 )
)
for %%F in (app.py engine.py studio.py layout.py v12server.py visual.py legacy.py designer.html START.bat INSTALL.bat README.txt requirements.txt TEST.py TEST_V12.py) do (
 copy /Y "%%F" "%TARGET%\%%F" >nul || goto fail
)
echo V1.2 upgrade complete. Existing data was not changed.
echo Code backup: %BACKUP%
echo Run D:\DocumentLayoutStudio\START.bat
pause
exit /b 0
:fail
echo Upgrade failed. Do not delete your backup or data folder.
pause
exit /b 1
