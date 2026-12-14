@echo off
setlocal
title SIPMA - FastAPI ^& React
cd /d "%~dp0"

set "VENV_PY=%~dp0..\code\backend\venv\Scripts\python.exe"
if not exist "%VENV_PY%" (
    echo [ERROR] Python venv tidak ditemukan di: "%VENV_PY%"
    goto :setup_error
)

where node.exe >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Instal Node.js yang mendukung versi Vite proyek ini.
    goto :setup_error
)

if not exist "%~dp0front-end\node_modules\vite\bin\vite.js" (
    echo [INFO] Memasang dependensi React...
    call npm.cmd --prefix "%~dp0front-end" ci
    if errorlevel 1 goto :setup_error
)

"%VENV_PY%" -u "%~dp0back-end\serve.py"
set "RESULT=%errorlevel%"
if not "%RESULT%"=="0" (
    echo [ERROR] Portal berhenti dengan kode %RESULT%.
    pause
)
exit /b %RESULT%

:setup_error
pause
exit /b 1
