@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-monitor.ps1"
if errorlevel 1 (
  echo.
  echo No se pudo detener el monitor.
  pause
)
endlocal
