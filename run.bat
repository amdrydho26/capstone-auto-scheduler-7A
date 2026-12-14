@echo off
setlocal EnableExtensions DisableDelayedExpansion
title SIPMA - FastAPI ^& React

if not defined SRI_API_DIR (
    if exist "%~dp0..\code\backend\app\main.py" (
        set "SRI_API_DIR=%~dp0..\code\backend"
    ) else (
        set "SRI_API_DIR=%~dp0..\uas-project\code\backend"
    )
)
if not exist "%SRI_API_DIR%\app\main.py" (
    echo [ERROR] FastAPI tidak ditemukan di: "%SRI_API_DIR%"
    echo Atur SRI_API_DIR ke path lengkap folder backend yang dipakai SIPMA.
    goto :setup_error
)

set "VENV_PY=%SRI_API_DIR%\venv\Scripts\python.exe"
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
