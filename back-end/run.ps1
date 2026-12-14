# Script Runner PowerShell untuk Penjadwalan Otomatis STI
$pythonPath = Join-Path $PSScriptRoot '..\..\code\backend\venv\Scripts\python.exe'

if (-not (Test-Path $pythonPath)) {
    Write-Host "[ERROR] Virtual environment tidak ditemukan di $pythonPath" -ForegroundColor Red
    exit 1
}

& $pythonPath (Join-Path $PSScriptRoot 'run_scheduler.py')
exit $LASTEXITCODE
