@echo off
rem ============================================================
rem  Health Buddy - lokaler Start per Doppelklick
rem  Startet einen Mini-Webserver auf http://localhost:8080 und
rem  oeffnet den Standardbrowser. Fenster schliessen = Server aus.
rem ============================================================
setlocal
cd /d "%~dp0"
title Health Buddy - Server (Fenster schliessen zum Beenden)
set PORT=8080

where python >nul 2>nul
if %errorlevel%==0 goto :python
where py >nul 2>nul
if %errorlevel%==0 goto :py
where node >nul 2>nul
if %errorlevel%==0 goto :node

echo.
echo  Weder Python noch Node.js gefunden.
echo  Bitte eines davon installieren (kostenlos):
echo    Python:  https://www.python.org/downloads/   (Haken bei "Add to PATH" setzen)
echo    Node.js: https://nodejs.org/
echo  Danach start.bat erneut doppelklicken.
echo.
pause
exit /b 1

:python
echo Health Buddy laeuft auf http://localhost:%PORT%  (Fenster schliessen zum Beenden)
start "" "http://localhost:%PORT%"
python -m http.server %PORT% --bind 127.0.0.1
goto :end

:py
echo Health Buddy laeuft auf http://localhost:%PORT%  (Fenster schliessen zum Beenden)
start "" "http://localhost:%PORT%"
py -m http.server %PORT% --bind 127.0.0.1
goto :end

:node
echo Health Buddy laeuft auf http://localhost:%PORT%  (Fenster schliessen zum Beenden)
start "" "http://localhost:%PORT%"
node server.js %PORT%
goto :end

:end
endlocal
