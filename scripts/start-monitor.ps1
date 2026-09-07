param(
  [int]$Port = 3000,
  [string]$BindAddress = "",
  [switch]$Network,
  [switch]$ForceBuild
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
    throw "Node.js/npm are not available and winget was not found. Install Node.js LTS manually and try again."
  }

  Write-Step "Installing Node.js LTS with winget..."
  winget install --id OpenJS.NodeJS.LTS --exact --source winget --accept-package-agreements --accept-source-agreements
  Refresh-Path

  if (-not (Command-Exists "node" -and (Command-Exists "npm"))) {
    throw "Node.js/npm are still not available in PATH. Close and reopen the terminal, then run the script again."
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
    throw "Unsupported Node.js version $current. Version >= $min is required."
  }
  Write-Ok "Node.js $current is ready."
}

function Get-EffectiveEnvContent {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    return ""
  }

  $entries = @()
  foreach ($line in Get-Content -LiteralPath $Path -ErrorAction SilentlyContinue) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) {
      continue
    }
    $match = [regex]::Match($trimmed, "^([^=]+?)\s*=\s*(.*)$")
    if ($match.Success) {
      $name = $match.Groups[1].Value.Trim()
      $value = $match.Groups[2].Value.Trim()
      $entries += "$name=$value"
    }
  }
  return (($entries | Sort-Object) -join "`n")
}

function ConvertFrom-SecureStringValue {
  param([securestring]$Value)
  if ($null -eq $Value) {
    return ""
  }

  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    if ($bstr -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  }
}

function Prompt-EnvValue {
  param(
    [string]$Label,
    [string]$Default = "",
    [switch]$Secret,
    [switch]$Required
  )

  while ($true) {
    $suffix = ""
    if ($Default.Trim()) {
      $suffix = " [$Default]"
    }

    if ($Secret) {
      $secure = Read-Host -Prompt "$Label$suffix" -AsSecureString
      $value = ConvertFrom-SecureStringValue -Value $secure
    } else {
      $value = Read-Host -Prompt "$Label$suffix"
    }

    if (-not $value.Trim() -and $Default.Trim()) {
      $value = $Default
    }

    if (-not $Required -or $value.Trim()) {
      return $value.Trim()
    }

    Write-WarnMsg "$Label is required."
  }
}

function Prompt-AuthMode {
  while ($true) {
    $value = (Prompt-EnvValue -Label "AUTH_MODE (none/basic)" -Default "basic" -Required).ToLowerInvariant()
    if ($value -eq "none" -or $value -eq "basic") {
      return $value
    }
    Write-WarnMsg "AUTH_MODE must be 'none' or 'basic'."
  }
}

function Format-EnvValue {
  param([string]$Value)
  if ($null -eq $Value) {
    return ""
  }

  $textValue = [string]$Value
  if ($textValue -match '\s|#|"') {
    return '"' + $textValue.Replace('"', '\"') + '"'
  }
  return $textValue
}

function Set-EnvLineValue {
  param(
    [string[]]$Lines,
    [string]$Name,
    [string]$Value
  )

  $encodedValue = Format-EnvValue -Value $Value
  $pattern = "^\s*$([regex]::Escape($Name))\s*=.*$"
  $updated = $false
  $output = @()

  foreach ($line in $Lines) {
    if (-not $updated -and $line -match $pattern) {
      $output += "$Name=$encodedValue"
      $updated = $true
      continue
    }
    $output += $line
  }

  if (-not $updated) {
    $output += "$Name=$encodedValue"
  }

  return ,$output
}

function Test-BaseUrlConnectivity {
  param(
    [string]$Name,
    [string]$Url
  )

  if (-not $Url.Trim()) {
    Write-WarnMsg "$Name validation false - empty URL."
    return
  }

  try {
    $uri = [Uri]$Url
    if (-not ($uri.Scheme -eq "http" -or $uri.Scheme -eq "https")) {
      Write-WarnMsg "$Name validation false - URL must start with http:// or https://."
      return
    }
  } catch {
    Write-WarnMsg "$Name validation false - invalid URL."
    return
  }

  try {
    $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -Method Get -TimeoutSec 5
    Write-Ok "$Name validation true (HTTP $($response.StatusCode))."
  } catch {
    $statusCode = $null
    if ($_.Exception.Response -and $_.Exception.Response.StatusCode) {
      try {
        $statusCode = [int]$_.Exception.Response.StatusCode
      } catch {
        $statusCode = $null
      }
    }

    if ($statusCode) {
      Write-Ok "$Name validation true (HTTP $statusCode)."
      return
    }

    Write-WarnMsg "$Name validation false - $($_.Exception.Message)"
  }
}

function Start-InitialEnvSetup {
  param([string]$ProjectRoot)
  $envLocal = Join-Path $ProjectRoot ".env.local"
  $envExample = Join-Path $ProjectRoot ".env.example"

  if (-not (Test-Path -LiteralPath $envExample)) {
    Write-WarnMsg ".env.example was not found. Create and configure .env.local manually before starting the monitor."
    return $false
  }

  Write-Step "Initial configuration wizard"
  Write-Host "This wizard creates .env.local for your DEV/test Transact environment."
  Write-Host "HTTP validations are informational only; a failed validation does not block file creation."
  Write-Host ""

  $authMode = Prompt-AuthMode
  $irfBaseUrl = Prompt-EnvValue -Label "IRF_BASE_URL" -Default "http://localhost:9089" -Required
  Test-BaseUrlConnectivity -Name "IRF_BASE_URL" -Url $irfBaseUrl

  $tafJBaseUrl = Prompt-EnvValue -Label "TAFJ_BASE_URL" -Default "http://localhost:9089" -Required
  Test-BaseUrlConnectivity -Name "TAFJ_BASE_URL" -Url $tafJBaseUrl

  Write-Host ""
  Write-Host "HTTP Basic user for IRF/TAFJEE endpoint"
  if ($authMode -eq "basic") {
    $basicUser = Prompt-EnvValue -Label "BASIC_USER" -Required
    $basicPass = Prompt-EnvValue -Label "BASIC_PASS" -Secret -Required
  } else {
    $basicUser = Prompt-EnvValue -Label "BASIC_USER"
    $basicPass = Prompt-EnvValue -Label "BASIC_PASS" -Secret
  }

  Write-Host ""
  Write-Host "Transact/OFS user used inside ofsRequest"
  $tafJUser = Prompt-EnvValue -Label "TAFJ_USER" -Required
  $tafJPass = Prompt-EnvValue -Label "TAFJ_PASS" -Secret -Required

  Write-Host ""
  Write-Host "DBTools user"
  $dbToolsUser = Prompt-EnvValue -Label "DBTOOLS_USER" -Required
  $dbToolsPass = Prompt-EnvValue -Label "DBTOOLS_PASS" -Secret -Required

  $lines = Get-Content -LiteralPath $envExample -ErrorAction Stop
  $lines = Set-EnvLineValue -Lines $lines -Name "AUTH_MODE" -Value $authMode
  $lines = Set-EnvLineValue -Lines $lines -Name "IRF_BASE_URL" -Value $irfBaseUrl
  $lines = Set-EnvLineValue -Lines $lines -Name "TAFJ_BASE_URL" -Value $tafJBaseUrl
  $lines = Set-EnvLineValue -Lines $lines -Name "BASIC_USER" -Value $basicUser
  $lines = Set-EnvLineValue -Lines $lines -Name "BASIC_PASS" -Value $basicPass
  $lines = Set-EnvLineValue -Lines $lines -Name "TAFJ_USER" -Value $tafJUser
  $lines = Set-EnvLineValue -Lines $lines -Name "TAFJ_PASS" -Value $tafJPass
  $lines = Set-EnvLineValue -Lines $lines -Name "DBTOOLS_AUTH_MODE" -Value "basic"
  $lines = Set-EnvLineValue -Lines $lines -Name "DBTOOLS_USER" -Value $dbToolsUser
  $lines = Set-EnvLineValue -Lines $lines -Name "DBTOOLS_PASS" -Value $dbToolsPass

  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines($envLocal, $lines, $utf8NoBom)

  Write-Ok ".env.local file is configured."
  Write-WarnMsg "Before running Start monitor.cmd again, create the required VERSION and ENQUIRY records through TSS/OFS using the README instructions."
  Write-WarnMsg "Then validate .env.local and execute Start monitor.cmd again."
  return $false
}

function Read-EnvValue {
  param(
    [string]$ProjectRoot,
    [string]$Name
  )
  $envLocal = Join-Path $ProjectRoot ".env.local"
  if (-not (Test-Path $envLocal)) {
    return ""
  }

  foreach ($line in Get-Content -LiteralPath $envLocal -ErrorAction SilentlyContinue) {
    $trimmed = $line.Trim()
    if (-not $trimmed -or $trimmed.StartsWith("#")) {
      continue
    }
    $match = [regex]::Match($trimmed, "^$([regex]::Escape($Name))\s*=\s*(.*)$")
    if ($match.Success) {
      return $match.Groups[1].Value.Trim().Trim('"').Trim("'")
    }
  }
  return ""
}

function Test-MinimumEnvConfiguration {
  param([string]$ProjectRoot)

  $demoMode = (Read-EnvValue -ProjectRoot $ProjectRoot -Name "DEMO_MODE").ToLowerInvariant()
  if ($demoMode -eq "true") {
    Write-Ok "DEMO_MODE=true. Real Transact startup checks were skipped."
    return $true
  }

  $authMode = (Read-EnvValue -ProjectRoot $ProjectRoot -Name "AUTH_MODE").ToLowerInvariant()
  $required = @("AUTH_MODE", "IRF_BASE_URL", "TAFJ_BASE_URL", "TAFJ_USER", "TAFJ_PASS")

  if ($authMode -eq "basic") {
    $required += @("BASIC_USER", "BASIC_PASS")
  } elseif ($authMode -ne "none") {
    Write-WarnMsg "AUTH_MODE must be 'none' or 'basic'."
    return $false
  }

  $dbToolsAuthMode = (Read-EnvValue -ProjectRoot $ProjectRoot -Name "DBTOOLS_AUTH_MODE").ToLowerInvariant()
  if ($dbToolsAuthMode -eq "basic") {
    $required += @("DBTOOLS_USER", "DBTOOLS_PASS")
  } elseif ($dbToolsAuthMode -ne "none" -and $dbToolsAuthMode.Trim()) {
    Write-WarnMsg "DBTOOLS_AUTH_MODE must be 'none' or 'basic'."
    return $false
  }

  $missing = @()
  foreach ($name in ($required | Select-Object -Unique)) {
    $value = Read-EnvValue -ProjectRoot $ProjectRoot -Name $name
    if (-not $value.Trim()) {
      $missing += $name
    }
  }

  if ($missing.Count -gt 0) {
    Write-WarnMsg ".env.local is missing required startup values: $($missing -join ', ')."
    Write-WarnMsg "The monitor was not started. Configure .env.local, then run Start monitor.cmd again."
    return $false
  }

  return $true
}

function Ensure-EnvFile {
  param([string]$ProjectRoot)
  $envLocal = Join-Path $ProjectRoot ".env.local"
  $envExample = Join-Path $ProjectRoot ".env.example"

  if (-not (Test-Path -LiteralPath $envLocal)) {
    return (Start-InitialEnvSetup -ProjectRoot $ProjectRoot)
  }

  if (-not (Test-Path -LiteralPath $envExample)) {
    Write-WarnMsg ".env.example was not found. Validate .env.local manually before starting the monitor."
    return (Test-MinimumEnvConfiguration -ProjectRoot $ProjectRoot)
  }

  $localEffective = Get-EffectiveEnvContent -Path $envLocal
  $exampleEffective = Get-EffectiveEnvContent -Path $envExample
  if ($localEffective -eq $exampleEffective) {
    Write-WarnMsg ".env.local still matches .env.example in effective configuration."
    return (Start-InitialEnvSetup -ProjectRoot $ProjectRoot)
  }

  if (-not (Test-MinimumEnvConfiguration -ProjectRoot $ProjectRoot)) {
    return $false
  }

  Write-Ok ".env.local exists and has the minimum startup configuration."
  return $true
}

function Resolve-BindAddress {
  param([string]$ProjectRoot)
  if ($Network) {
    return "0.0.0.0"
  }
  if ($BindAddress.Trim()) {
    return $BindAddress.Trim()
  }
  $configured = Read-EnvValue -ProjectRoot $ProjectRoot -Name "MONITOR_BIND_ADDRESS"
  if ($configured.Trim()) {
    return $configured.Trim()
  }
  return "127.0.0.1"
}

function Assert-BindAddress {
  param([string]$Address)
  if ($Address -match "^https?://" -or $Address -match "[/\\]") {
    throw "BindAddress must be a host or IP address, not a URL or path."
  }
}

function Display-UrlForBindAddress {
  param(
    [string]$Address,
    [int]$Port
  )
  if ($Address -eq "0.0.0.0" -or $Address -eq "127.0.0.1") {
    return "http://localhost:$Port"
  }
  return "http://$Address`:$Port"
}

function Install-DependenciesIfNeeded {
  param([string]$ProjectRoot)
  $nodeModules = Join-Path $ProjectRoot "node_modules"
  $nextCli = Join-Path $ProjectRoot "node_modules\next\dist\bin\next"

  if ((Test-Path $nodeModules) -and (Test-Path $nextCli)) {
    Write-Ok "Dependencies are already installed."
    return
  }

  if (Test-Path (Join-Path $ProjectRoot "package-lock.json")) {
    Write-Step "Installing dependencies with npm ci..."
    & npm ci
  } else {
    Write-Step "Installing dependencies with npm install..."
    & npm install
  }
}

function Get-LatestSourceWriteTimeUtc {
  param([string]$ProjectRoot)
  $paths = @(
    "app",
    "components",
    "lib",
    "scripts",
    "package.json",
    "package-lock.json",
    "next.config.mjs",
    "tsconfig.json",
    ".env.local"
  )
  $latest = [DateTime]::MinValue
  foreach ($item in $paths) {
    $pathValue = Join-Path $ProjectRoot $item
    if (-not (Test-Path $pathValue)) {
      continue
    }
    $entry = Get-Item -LiteralPath $pathValue
    if ($entry.PSIsContainer) {
      $child = Get-ChildItem -LiteralPath $pathValue -Recurse -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTimeUtc -Descending |
        Select-Object -First 1
      if ($child -and $child.LastWriteTimeUtc -gt $latest) {
        $latest = $child.LastWriteTimeUtc
      }
      continue
    }
    if ($entry.LastWriteTimeUtc -gt $latest) {
      $latest = $entry.LastWriteTimeUtc
    }
  }
  return $latest
}

function Ensure-BuildIfNeeded {
  param(
    [string]$ProjectRoot,
    [switch]$Force
  )
  $buildId = Join-Path $ProjectRoot ".next\BUILD_ID"
  if ((Test-Path $buildId) -and -not $Force) {
    $buildTime = (Get-Item -LiteralPath $buildId).LastWriteTimeUtc
    $latestSource = Get-LatestSourceWriteTimeUtc -ProjectRoot $ProjectRoot
    if ($buildTime -ge $latestSource) {
      Write-Ok "Existing production build is current."
      return
    }
    Write-WarnMsg "Source/config files changed after the existing build. A new build will be generated."
  }

  if ($Force) {
    Write-WarnMsg "ForceBuild was requested. A new build will be generated."
  }
  Write-Step "Generating production build with npm run build..."
  & npm run build
}

function Wait-ForMonitor {
  param(
    [string]$Url,
    [int]$TimeoutSeconds = 40
  )

  for ($i = 0; $i -lt $TimeoutSeconds; $i++) {
    Start-Sleep -Seconds 1
    try {
      $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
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

Set-Location -LiteralPath $projectRoot

if (-not (Ensure-EnvFile -ProjectRoot $projectRoot)) {
  exit 1
}

New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$resolvedBindAddress = Resolve-BindAddress -ProjectRoot $projectRoot
Assert-BindAddress -Address $resolvedBindAddress
$displayUrl = Display-UrlForBindAddress -Address $resolvedBindAddress -Port $Port

if ($resolvedBindAddress -eq "0.0.0.0") {
  Write-WarnMsg "The monitor will bind to 0.0.0.0 and may be reachable from the network. Use only in controlled DEV/test networks and at your own risk."
}

if (Test-Path $pidFile) {
  $existingPidRaw = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
  if ($existingPidRaw -match "^\d+$") {
    $existingProc = Get-Process -Id ([int]$existingPidRaw) -ErrorAction SilentlyContinue
    if ($existingProc) {
      Write-Ok "The monitor is already running (PID $existingPidRaw)."
      Start-Process $displayUrl
      exit 0
    }
  }
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
}

Write-Step "Validating prerequisites..."
Ensure-NodeAndNpm
Ensure-NodeVersion
Install-DependenciesIfNeeded -ProjectRoot $projectRoot
Ensure-BuildIfNeeded -ProjectRoot $projectRoot -Force:$ForceBuild

$nextCli = Join-Path $projectRoot "node_modules\next\dist\bin\next"
if (-not (Test-Path $nextCli)) {
  throw "Next CLI was not found in node_modules."
}

Write-Step "Starting monitor in the background ($resolvedBindAddress`:$Port)..."
$proc = Start-Process `
  -FilePath "node" `
  -ArgumentList @($nextCli, "start", "-H", $resolvedBindAddress, "-p", "$Port") `
  -WorkingDirectory $projectRoot `
  -WindowStyle Hidden `
  -RedirectStandardOutput $outLog `
  -RedirectStandardError $errLog `
  -PassThru

Set-Content -Path $pidFile -Value $proc.Id -Encoding ascii

if (Wait-ForMonitor -Url $displayUrl) {
  Write-Ok "Monitor started successfully."
  Write-Host "URL: $displayUrl" -ForegroundColor Green
  Write-Host "PID: $($proc.Id)"
  Write-Host "Logs: $outLog / $errLog"
  Start-Process $displayUrl
  exit 0
}

$stillRunning = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
if (-not $stillRunning) {
  Remove-Item -Force $pidFile -ErrorAction SilentlyContinue
  throw "The monitor process exited during startup. Review: $errLog"
}

Write-WarnMsg "The monitor is still starting; it may need a little more time."
Write-Host "URL: $displayUrl"
Write-Host "PID: $($proc.Id)"
Write-Host "Logs: $outLog / $errLog"
Start-Process $displayUrl