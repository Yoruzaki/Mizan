@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Mizan - Connect Android phone
set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if not exist "%ADB%" set "ADB=%ANDROID_HOME%\platform-tools\adb.exe"
set "APK=%~dp0mobile-app\build\app\outputs\flutter-apk\Mizan-USB.apk"
echo Mizan - Android phone via USB
echo.
if not exist "%ADB%" (
  echo Android platform tools are missing. Check your Android SDK installation.
  goto failed
)
if not exist "%APK%" (
  echo Missing Mizan-USB.apk. See mobile-app\README.md to rebuild the phone app.
  goto failed
)
curl.exe --noproxy "*" --max-time 5 -fsS http://127.0.0.1:3100/api/v1/health | findstr.exe /L /C:"maintenance" >nul
if errorlevel 1 (
  echo Mizan API is offline. Start the local PostgreSQL database and backend first.
  goto failed
)
echo Server is responding. Checking for one authorized Android phone...
"%ADB%" -d get-state
if errorlevel 1 (
  echo Connect one unlocked phone with a USB data cable and enable USB debugging.
  echo Accept "Allow USB debugging" on your phone for this computer, then retry.
  goto failed
)
"%ADB%" -d reverse tcp:3100 tcp:3100
if errorlevel 1 (
  echo The USB connection could not be established. Reconnect the phone and try again.
  goto failed
)
echo USB connection ready. On first use choose Y to replace the emulator build.
choice /C YN /M "Install or update the Mizan USB test app on this phone"
if errorlevel 2 goto launch
"%ADB%" -d install -r "%APK%"
if errorlevel 1 (
  echo Installation failed. Check your phone for an installation prompt.
  goto failed
)
:launch
"%ADB%" -d shell am start -W -n dz.khenchela.legal_requests/.MainActivity
if errorlevel 1 goto failed
echo Keep the USB cable connected and the PC awake. Use a lawyer account.
echo If the app was already open, tap Retry. Re-run this file after reconnecting.
pause
exit /b 0
:failed
pause
exit /b 1
