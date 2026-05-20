@echo off
setlocal EnableExtensions
title DFX AI TRADER - LOCAL MT5 BRIDGE

set "BASE_DIR=%~dp0"
set "BACKEND_DIR=%BASE_DIR%backend"
set "PYTHON_EXE=%BASE_DIR%venv\Scripts\python.exe"
set "WEB_URL=https://dfx-syndicate.vercel.app/?api=http://127.0.0.1:8000&ws=ws://127.0.0.1:8000"

echo ################################################
echo #       DFX AI TRADER LOCAL BRIDGE START       #
echo #   Backend MT5 bridge + Web dashboard link    #
echo ################################################
echo.

if not exist "%PYTHON_EXE%" (
    echo [ERROR] Python venv tidak ditemukan:
    echo         %PYTHON_EXE%
    echo Jalankan setup dependency/venv dulu.
    pause
    exit /b 1
)

if not exist "%BACKEND_DIR%\main.py" (
    echo [ERROR] Backend main.py tidak ditemukan:
    echo         %BACKEND_DIR%\main.py
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [WARNING] npm tidak ditemukan di PATH. Frontend lokal tidak akan distart.
    set "HAS_NPM=0"
) else (
    set "HAS_NPM=1"
)

echo [1/5] Membersihkan proses lama di port 8000 dan 5173...
for %%P in (8000 5173) do (
    for /f "tokens=5" %%A in ('netstat -aon ^| findstr ":%%P" ^| findstr "LISTENING"') do (
        echo       Stop PID %%A on port %%P
        taskkill /F /PID %%A >nul 2>&1
    )
)

echo.
echo [2/5] Starting FastAPI backend bridge di http://127.0.0.1:8000 ...
start "DFX Backend - MT5 Bridge" cmd /k "cd /d ""%BACKEND_DIR%"" && ""%PYTHON_EXE%"" -m uvicorn main:app --host 127.0.0.1 --port 8000"

echo [3/5] Menunggu backend health check...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok=$false; for($i=0;$i -lt 40;$i++){ Start-Sleep -Milliseconds 500; try { $r=Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 2; if($r.status -eq 'ok'){ $ok=$true; break } } catch {} }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo [ERROR] Backend belum merespons di http://127.0.0.1:8000/api/health
    echo Cek window "DFX Backend - MT5 Bridge" untuk detail error.
    pause
    exit /b 1
)
echo       Backend OK.

echo.
echo [4/5] Starting MT5 Admin Sync Engine...
if exist "%BACKEND_DIR%\mt5_sync_engine.py" (
    start "DFX MT5 Sync" cmd /k "cd /d ""%BACKEND_DIR%"" && ""%PYTHON_EXE%"" mt5_sync_engine.py"
) else (
    echo       mt5_sync_engine.py tidak ditemukan, skip sync engine.
)

echo.
echo [5/5] Membuka dashboard web production dengan backend lokal...
start "" "%WEB_URL%"

if "%HAS_NPM%"=="1" (
    echo.
    echo Bonus: Starting frontend lokal di http://localhost:5173 ...
    start "DFX Local Frontend" cmd /k "cd /d ""%BASE_DIR%"" && npm run dev"
)

echo.
echo ################################################
echo # SYSTEM ACTIVE                               #
echo # Backend local: http://127.0.0.1:8000         #
echo # Web app: https://dfx-syndicate.vercel.app    #
echo ################################################
echo.
echo Jangan tutup window Backend dan MT5 Sync selama dashboard dipakai.
echo Kalau dashboard web belum baca MT5, refresh halaman web setelah backend OK.
echo.
pause
