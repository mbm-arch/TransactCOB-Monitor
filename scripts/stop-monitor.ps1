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
      Write-Step "Deteniendo monitor por PID $pidValue..."
      Stop-Process -Id $pidValue -Force -ErrorAction SilentlyContinue
      $stopped = $true
      Write-Ok "Proceso detenido."
    } else {
      Write-WarnMsg "PID $pidValue no esta activo."
    }
  } else {
    Write-WarnMsg "Archivo PID invalido."
  }
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
}

# Fallback: busca proceso node con next start para este repo y puerto.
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
  Write-Step "Deteniendo proceso residual PID $($item.ProcessId)..."
  Stop-Process -Id $item.ProcessId -Force -ErrorAction SilentlyContinue
  $stopped = $true
}

if ($stopped) {
  Write-Ok "Monitor detenido."
  exit 0
}

Write-WarnMsg "No se encontro un proceso activo del monitor."
exit 0
