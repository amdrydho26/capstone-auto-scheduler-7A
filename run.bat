@echo off
setlocal EnableExtensions DisableDelayedExpansion
title SIPMA - FastAPI ^& React

if not defined SRI_API_DIR (
    set "SRI_API_DIR=%~dp0back-end\api"
)
if not exist "%SRI_API_DIR%\app\main.py" (
    echo [ERROR] FastAPI tidak ditemukan di: "%SRI_API_DIR%"
    echo Atur SRI_API_DIR ke path lengkap folder backend yang dipakai SIPMA.
    goto :setup_error
)

set "VENV_PY=%SRI_API_DIR%\venv\Scripts\python.exe"
set "NEED_VENV=0"
if not exist "%VENV_PY%" (
    set "NEED_VENV=1"
) else (
    "%VENV_PY%" -c "import fastapi, uvicorn, ortools" >nul 2>&1
    if errorlevel 1 set "NEED_VENV=1"
)

if "%NEED_VENV%"=="1" (
    where python.exe >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] Python 3 tidak ditemukan. Instal Python 3.11+ terlebih dahulu.
        goto :setup_error
    )
    echo [INFO] Menyiapkan Python virtual environment lokal...
    if exist "%SRI_API_DIR%\venv" rmdir /s /q "%SRI_API_DIR%\venv"
    python -m venv "%SRI_API_DIR%\venv"
    if errorlevel 1 goto :setup_error
    "%VENV_PY%" -m pip install -r "%SRI_API_DIR%\requirements.txt"
    if errorlevel 1 goto :setup_error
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
