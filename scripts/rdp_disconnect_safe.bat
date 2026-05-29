@echo off
REM DFX Syndicate RDP Safe Disconnect
REM Purpose: Safely disconnect RDP session without logging out Windows
REM WARNING: Administrator permission may be required to execute this script
REM This script uses tscon.exe to disconnect RDP sessions gracefully.
REM It does NOT logout Windows, kill MT5, or stop the backend.

setlocal enabledelayedexpansion

echo.
echo ============================================================
echo DFX Syndicate RDP Safe Disconnect
echo ============================================================
echo.
echo WARNING: Administrator privilege may be required.
echo This script disconnects RDP sessions WITHOUT logging out.
echo It does NOT kill MT5 or stop the backend.
echo.

REM Get the current RDP session ID
for /f "tokens=1" %%i in ('query session ^| find /i "RDP-Tcp"') do (
    set SESSION_ID=%%i
)

if "!SESSION_ID!"=="" (
    echo No RDP session found. Nothing to disconnect.
    timeout /t 5
    exit /b 0
)

echo Found RDP session: !SESSION_ID!
echo.
echo Disconnecting RDP session !SESSION_ID! gracefully...
echo.

REM Use tscon to disconnect the session
REM tscon requires the session ID you want to disconnect FROM (using the /id parameter)
REM The /server parameter specifies the terminal server (use localhost for local)

tscon !SESSION_ID! /server:localhost

if errorlevel 0 (
    echo.
    echo RDP session !SESSION_ID! disconnected successfully.
    echo Windows session remains running.
    echo MT5 and backend continue running in the background.
) else (
    echo.
    echo ERROR: Failed to disconnect RDP session.
    echo Administrator privilege may be required.
)

timeout /t 5
