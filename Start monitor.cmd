@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-monitor.ps1"
if errorlevel 1 (
  echo.
  echo The monitor could not be started.
  pause
)
endlocal