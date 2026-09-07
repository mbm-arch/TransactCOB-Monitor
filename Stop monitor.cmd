@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-monitor.ps1"
if errorlevel 1 (
  echo.
  echo The monitor could not be stopped.
  pause
)
endlocal