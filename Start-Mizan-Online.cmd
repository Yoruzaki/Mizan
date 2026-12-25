@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Mizan - Online pilot
cd /d "%~dp0"
where.exe pwsh.exe >nul 2>nul
if errorlevel 1 (
  echo PowerShell 7 is required. Open this project in Codex to restart Mizan.
  pause
  exit /b 1
)
pwsh.exe -NoProfile -File scripts\pilot.ps1 Start -Domain mizan.auresnix.com
echo.
echo Mizan pilot: https://mohami40.com
echo Legacy Android clients: https://mizan.auresnix.com
echo Keep this PC awake and connected to the internet.
pause
