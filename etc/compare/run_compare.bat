@echo off
title Evaluasi Perbandingan Jadwal - ML + CP-SAT vs Manual Prodi
cd /d "%~dp0"

echo ========================================================================================
echo    MENJALANKAN EVALUASI PERBANDINGAN JADWAL (OTOMATIS ML+CP-SAT VS MANUAL PRODI)
echo ========================================================================================
echo.

..\..\..\code\backend\venv\Scripts\python.exe compare_schedules.py
if errorlevel 1 (
    echo.
    echo [ERROR] Eksekusi skrip perbandingan gagal dengan kode keluar %errorlevel%.
    if /i not "%~1"=="--no-pause" pause
    exit /b %errorlevel%
)

echo.
if /i not "%~1"=="--no-pause" pause
