param(
  [int]$Port = 3000
)

$ErrorActionPreference = "Stop"

function Write-Step {
  param([string]$Message)
  Write-Host "[stop] $Message" -ForegroundColor Cyan
}

function Write-WarnMsg {
  param([string]$Message)
  Write-Host "[warn] $Message" -ForegroundColor Yellow
}

function Write-Ok {
  param([string]$Message)
  Write-Host "[ok] $Message" -ForegroundColor Green
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$runDir = Join-Path $projectRoot "run"
$pidFile = Join-Path $runDir "monitor.pid"
$stopped = $false

if (Test-Path $pidFile) {
  $pidRaw = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
  if ($pidRaw -match "^\d+$") {
    $pidValue = [int]$pidRaw
    $proc = Get-Process -Id $pidValue -ErrorAction SilentlyContinue
    if ($proc) {
      Write-Step "Stopping monitor by PID $pidValue..."
      Stop-Process -Id $pidValue -Force -ErrorAction SilentlyContinue
      $stopped = $true
      Write-Ok "Process stopped."
    } else {
      Write-WarnMsg "PID $pidValue is not active."
    }
  } else {
    Write-WarnMsg "Invalid PID file."
  }
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
}

# Fallback: find a node process running next start for this repository and port.
$rootPath = (Resolve-Path $projectRoot).Path
$rootPattern = [regex]::Escape($rootPath)
$portPattern = "(^|\s)-p\s+$Port(\s|$)"
$fallback = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -match "^node(\.exe)?$" -and
  $_.CommandLine -match "next\\dist\\bin\\next" -and
  $_.CommandLine -match "\sstart\s" -and
  $_.CommandLine -match $portPattern -and
  $_.CommandLine -match $rootPattern
}

foreach ($item in $fallback) {
  Write-Step "Stopping residual process PID $($item.ProcessId)..."
  Stop-Process -Id $item.ProcessId -Force -ErrorAction SilentlyContinue
  $stopped = $true
}

if ($stopped) {
  Write-Ok "Monitor stopped."
  exit 0
}

Write-WarnMsg "No active monitor process was found."
exit 0