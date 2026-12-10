@echo off
title Genesys Cloud Composable Desktop Demo Server
cd /d "%~dp0"

echo ======================================================
echo    Genesys Cloud Composable Desktop SDK Simulator
echo ======================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERRORE] Node.js non trovato. Installare Node.js per avviare il server.
    pause
    exit /b 1
)

echo Avvio server locale su http://localhost:8080 ...
start "" http://localhost:8080/index.html
node server.js

pause
