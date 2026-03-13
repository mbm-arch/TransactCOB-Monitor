param(
  [switch]$InstallMissingTools,
  [switch]$SkipNpmInstall,
  [switch]$RunDev
)

$ErrorActionPreference = "Stop"

function Write-Step {
  param([string]$Message)
  Write-Host "[setup] $Message" -ForegroundColor Cyan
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
  $nodeExists = Command-Exists "node"
  $npmExists = Command-Exists "npm"

  if ($nodeExists -and $npmExists) {
    return
  }

  if (-not $InstallMissingTools) {
    throw "Node.js y npm no estan disponibles. Re-ejecuta con -InstallMissingTools o instala Node.js LTS manualmente."
  }

  if (-not (Command-Exists "winget")) {
    throw "No se encontro winget para instalar Node.js automaticamente. Instala Node.js LTS manualmente desde https://nodejs.org/"
  }

  Write-Step "Instalando Node.js LTS con winget..."
  winget install --id OpenJS.NodeJS.LTS --exact --source winget --accept-package-agreements --accept-source-agreements
  Refresh-Path

  $nodeExists = Command-Exists "node"
  $npmExists = Command-Exists "npm"
  if (-not ($nodeExists -and $npmExists)) {
    throw "Node.js/npm aun no estan disponibles en PATH. Cierra y abre la terminal, luego vuelve a ejecutar el script."
  }
}

function Assert-NodeVersion {
  $minimumVersion = [Version]"18.17.0"
  $raw = (node --version).Trim()
  if ($raw.StartsWith("v")) {
    $raw = $raw.Substring(1)
  }
  $currentVersion = [Version]$raw

  if ($currentVersion -lt $minimumVersion) {
    throw "Version de Node.js no soportada: $currentVersion. Se requiere >= $minimumVersion."
  }

  Write-Ok "Node.js $currentVersion detectado."
  Write-Ok "npm $((npm --version).Trim()) detectado."
}

function Install-Dependencies {
  if ($SkipNpmInstall) {
    Write-WarnMsg "Se omitio instalacion de dependencias por -SkipNpmInstall."
    return
  }

  if (Test-Path "package-lock.json") {
    Write-Step "Instalando dependencias con npm ci..."
    npm ci
  } else {
    Write-Step "Instalando dependencias con npm install..."
    npm install
  }
}

function Ensure-EnvFile {
  if (Test-Path ".env.local") {
    Write-Ok ".env.local ya existe."
    return
  }

  if (-not (Test-Path ".env.example")) {
    Write-WarnMsg "No se encontro .env.example. Crea .env.local manualmente."
    return
  }

  Copy-Item ".env.example" ".env.local"
  Write-Ok "Se creo .env.local desde .env.example."
  Write-WarnMsg "Edita .env.local con tus URLs y credenciales antes de ejecutar la app."
}

$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

Write-Step "Proyecto: $projectRoot"
Ensure-NodeAndNpm
Assert-NodeVersion
Install-Dependencies
Ensure-EnvFile

Write-Host ""
Write-Ok "Setup finalizado."
Write-Host "Siguientes pasos:" -ForegroundColor Cyan
Write-Host "  1) Revisa .env.local"
Write-Host "  2) Ejecuta: npm run dev"
Write-Host "  3) Abre:    http://localhost:3000"

if ($RunDev) {
  Write-Step "Iniciando app en modo desarrollo..."
  npm run dev
}
