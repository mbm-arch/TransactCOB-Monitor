param(
  [int]$Port = 3000
)

$ErrorActionPreference = "Stop"

function Write-Step {
  param([string]$Message)
  Write-Host "[start] $Message" -ForegroundColor Cyan
}

function Write-WarnMsg {
  param([string]$Message)
  Write-Host "[warn] $Message" -ForegroundColor Yellow
}

function Write-Ok {
  param([string]$Message)
  Write-Host "[ok] $Message" -ForegroundColor Green
}

function Command-Exists {
  param([string]$Name)
  return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

function Refresh-Path {
  $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $env:Path = "$machinePath;$userPath"
}

function Ensure-NodeAndNpm {
  if (Command-Exists "node" -and (Command-Exists "npm")) {
    return
  }

  if (-not (Command-Exists "winget")) {
    throw "No hay Node.js/npm y tampoco winget. Instala Node.js LTS manualmente y vuelve a intentar."
  }

  Write-Step "Instalando Node.js LTS con winget..."
  winget install --id OpenJS.NodeJS.LTS --exact --source winget --accept-package-agreements --accept-source-agreements
  Refresh-Path

  if (-not (Command-Exists "node" -and (Command-Exists "npm"))) {
    throw "Node.js/npm no quedaron disponibles en PATH. Cierra y abre terminal, luego ejecuta de nuevo."
  }
}

function Ensure-NodeVersion {
  $min = [Version]"18.17.0"
  $raw = (node --version).Trim()
  if ($raw.StartsWith("v")) {
    $raw = $raw.Substring(1)
  }
  $current = [Version]$raw
  if ($current -lt $min) {
    throw "Node.js $current no soportado. Se requiere >= $min."
  }
  Write-Ok "Node.js $current listo."
}

function Ensure-EnvFile {
  param([string]$ProjectRoot)
  $envLocal = Join-Path $ProjectRoot ".env.local"
  $envExample = Join-Path $ProjectRoot ".env.example"

  if (Test-Path $envLocal) {
    Write-Ok ".env.local ya existe."
    return
  }
  if (-not (Test-Path $envExample)) {
    Write-WarnMsg "No existe .env.example. Crea .env.local manualmente."
    return
  }
  Copy-Item $envExample $envLocal
  Write-Ok "Se creo .env.local desde .env.example."
}

function Install-DependenciesIfNeeded {
  param([string]$ProjectRoot)
  $nodeModules = Join-Path $ProjectRoot "node_modules"
  $nextCli = Join-Path $ProjectRoot "node_modules\next\dist\bin\next"

  if ((Test-Path $nodeModules) -and (Test-Path $nextCli)) {
    Write-Ok "Dependencias ya instaladas."
    return
  }

  if (Test-Path (Join-Path $ProjectRoot "package-lock.json")) {
    Write-Step "Instalando dependencias con npm ci..."
    & npm ci
  } else {
    Write-Step "Instalando dependencias con npm install..."
    & npm install
  }
}

function Ensure-BuildIfNeeded {
  param([string]$ProjectRoot)
  $buildId = Join-Path $ProjectRoot ".next\BUILD_ID"
  if (Test-Path $buildId) {
    Write-Ok "Build existente detectado."
    return
  }

  Write-Step "Generando build de produccion (npm run build)..."
  & npm run build
}

function Wait-ForMonitor {
  param(
    [int]$Port,
    [int]$TimeoutSeconds = 40
  )

  $url = "http://localhost:$Port"
  for ($i = 0; $i -lt $TimeoutSeconds; $i++) {
    Start-Sleep -Seconds 1
    try {
      $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
      if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) {
        return $true
      }
    } catch {
      # Continue waiting.
    }
  }
  return $false
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$runDir = Join-Path $projectRoot "run"
$pidFile = Join-Path $runDir "monitor.pid"
$outLog = Join-Path $runDir "monitor.out.log"
$errLog = Join-Path $runDir "monitor.err.log"

New-Item -ItemType Directory -Force -Path $runDir | Out-Null
Set-Location -LiteralPath $projectRoot

if (Test-Path $pidFile) {
  $existingPidRaw = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
  if ($existingPidRaw -match "^\d+$") {
    $existingProc = Get-Process -Id ([int]$existingPidRaw) -ErrorAction SilentlyContinue
    if ($existingProc) {
      Write-Ok "El monitor ya esta ejecutandose (PID $existingPidRaw)."
      Start-Process "http://localhost:$Port"
      exit 0
    }
  }
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
}

Write-Step "Validando prerequisitos..."
Ensure-NodeAndNpm
Ensure-NodeVersion
Ensure-EnvFile -ProjectRoot $projectRoot
Install-DependenciesIfNeeded -ProjectRoot $projectRoot
Ensure-BuildIfNeeded -ProjectRoot $projectRoot

$nextCli = Join-Path $projectRoot "node_modules\next\dist\bin\next"
if (-not (Test-Path $nextCli)) {
  throw "No se encontro next CLI en node_modules."
}

Write-Step "Iniciando monitor en segundo plano (puerto $Port)..."
$proc = Start-Process `
  -FilePath "node" `
  -ArgumentList @($nextCli, "start", "-H", "0.0.0.0", "-p", "$Port") `
  -WorkingDirectory $projectRoot `
  -WindowStyle Hidden `
  -RedirectStandardOutput $outLog `
  -RedirectStandardError $errLog `
  -PassThru

Set-Content -Path $pidFile -Value $proc.Id -Encoding ascii

if (Wait-ForMonitor -Port $Port) {
  Write-Ok "Monitor iniciado correctamente."
  Write-Host "URL: http://localhost:$Port" -ForegroundColor Green
  Write-Host "PID: $($proc.Id)"
  Write-Host "Logs: $outLog / $errLog"
  Start-Process "http://localhost:$Port"
  exit 0
}

$stillRunning = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
if (-not $stillRunning) {
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
  throw "El proceso del monitor termino durante el arranque. Revisa: $errLog"
}

Write-WarnMsg "El monitor sigue iniciando; puede tardar un poco mas."
Write-Host "URL: http://localhost:$Port"
Write-Host "PID: $($proc.Id)"
Write-Host "Logs: $outLog / $errLog"
Start-Process "http://localhost:$Port"
