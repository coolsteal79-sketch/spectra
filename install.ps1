# ═══════════════════════════════════════════════════════════════════════════
#  Spectra v3.0 — Windows Web & Full-Program Installer
#  Downloads the full Spectra package directly from the website!
#  Usage:
#    irm https://coolsteal79-sketch.github.io/spectra/install.ps1 | iex
#    irm https://raw.githubusercontent.com/coolsteal79-sketch/spectra/main/install.ps1 | iex
# ═══════════════════════════════════════════════════════════════════════════

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Show-Banner {
    Write-Host ""
    Write-Host "   ███████╗██████╗ ███████╗ ██████╗████████╗██████╗  █████╗ " -ForegroundColor Red
    Write-Host "   ██╔════╝██╔══██╗██╔════╝██╔════╝╚══██╔══╝██╔══██╗██╔══██╗" -ForegroundColor DarkYellow
    Write-Host "   ███████╗██████╔╝█████╗  ██║        ██║   ██████╔╝███████║" -ForegroundColor Yellow
    Write-Host "   ╚════██║██╔═══╝ ██╔══╝  ██║        ██║   ██╔══██╗██╔══██║" -ForegroundColor Magenta
    Write-Host "   ███████║██║     ███████╗╚██████╗   ██║   ██║  ██║██║  ██║" -ForegroundColor DarkMagenta
    Write-Host "   ╚══════╝╚═╝     ╚══════╝ ╚═════╝   ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝" -ForegroundColor DarkMagenta
    Write-Host ""
    Write-Host "   Spectra v3.0 — Next-Gen Terminal & Studio AI Coding Engine" -ForegroundColor Yellow
    Write-Host "   Solar Obsidian Edition · by coolsteal79-sketch" -ForegroundColor DarkGray
    Write-Host ""
}

function Write-Step { param($m) Write-Host "  [*] $m" -ForegroundColor Yellow }
function Write-Ok   { param($m) Write-Host "  [✓] $m" -ForegroundColor Green }
function Write-Warn { param($m) Write-Host "  [!] $m" -ForegroundColor DarkYellow }
function Write-Err  { param($m) Write-Host "  [✗] $m" -ForegroundColor Red }

$installRoot = Join-Path $env:USERPROFILE '.spectra'
$appDir      = Join-Path $installRoot 'app'
$runtimeDir  = Join-Path $appDir 'runtime'
$binDir      = Join-Path $env:LOCALAPPDATA 'Spectra\bin'

$siteBundleUrl   = 'https://coolsteal79-sketch.github.io/spectra/downloads/spectra-full.zip'
$rawBundleUrl    = 'https://github.com/coolsteal79-sketch/spectra/raw/main/website/downloads/spectra-full.zip'
$repoArchiveUrl  = 'https://github.com/coolsteal79-sketch/spectra/archive/refs/heads/main.zip'

Show-Banner

# 1. Locate or install Node.js
Write-Step "Checking Node.js runtime..."
$nodeExe = Get-Command node -ErrorAction SilentlyContinue
$nodeVersionOk = $false
if ($nodeExe) {
    $verRaw = (& node -v) -replace '^v', ''
    $major = [int]($verRaw.Split('.')[0])
    if ($major -ge 18) { $nodeVersionOk = $true }
}

if (-not $nodeVersionOk) {
    Write-Warn "Node.js 18+ not found on PATH."
    $installedNode = $false
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        try {
            Write-Step "Attempting winget install of Node.js LTS..."
            winget install OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
            $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
            if (Get-Command node -ErrorAction SilentlyContinue) { $installedNode = $true }
        } catch {}
    }

    if (-not $installedNode) {
        Write-Step "Downloading portable Node.js LTS directly into Spectra runtime..."
        New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
        $nodeZip = Join-Path $env:TEMP 'spectra-node.zip'
        $nodeTmp = Join-Path $env:TEMP 'spectra-node-ext'
        $nodeVer = 'v22.14.0'
        $nodeUrl = "https://nodejs.org/dist/$nodeVer/node-$nodeVer-win-x64.zip"
        Invoke-WebRequest -Uri $nodeUrl -OutFile $nodeZip -UseBasicParsing
        if (Test-Path $nodeTmp) { Remove-Item $nodeTmp -Recurse -Force }
        Expand-Archive -Path $nodeZip -DestinationPath $nodeTmp -Force
        $folder = Get-ChildItem -Path $nodeTmp -Directory | Select-Object -First 1
        Copy-Item -Path (Join-Path $folder.FullName 'node.exe') -Destination (Join-Path $runtimeDir 'node.exe') -Force
        Remove-Item $nodeZip -Force -ErrorAction SilentlyContinue
        Remove-Item $nodeTmp -Recurse -Force -ErrorAction SilentlyContinue
        Write-Ok "Portable node.exe installed to $runtimeDir"
    } else {
        Write-Ok "Node.js $(node -v) ready"
    }
} else {
    Write-Ok "Node.js $(node -v) detected"
}

# 2. Download full Spectra program from website (or local copy if running offline from cloned folder)
$localPkg = $null
if ($PSScriptRoot) {
    $candidate = Join-Path $PSScriptRoot 'package.json'
    if (Test-Path $candidate) { $localPkg = $PSScriptRoot }
}

New-Item -ItemType Directory -Path $installRoot -Force | Out-Null
$tmpZip = Join-Path $env:TEMP 'spectra-full.zip'
$tmpExt = Join-Path $env:TEMP 'spectra-extract'

if ($localPkg -and (Test-Path (Join-Path $localPkg 'dist\index.js'))) {
    Write-Step "Installing from local package directory..."
    if (Test-Path $appDir) {
        Get-ChildItem -Path $appDir -Exclude 'runtime' | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    } else {
        New-Item -ItemType Directory -Path $appDir -Force | Out-Null
    }
    foreach ($item in @('dist', 'assets', 'package.json', 'Spectra.cmd', 'spectra.sh', 'Create-Desktop-Icon.ps1', 'README.md', 'LICENSE')) {
        $src = Join-Path $localPkg $item
        if (Test-Path $src) { Copy-Item -Path $src -Destination (Join-Path $appDir $item) -Recurse -Force }
    }
    Write-Ok "Copied full program to $appDir"
} else {
    Write-Step "Downloading full Spectra package from website..."
    $downloaded = $false
    foreach ($url in @($siteBundleUrl, $rawBundleUrl, $repoArchiveUrl)) {
        try {
            Write-Host "      -> $url" -ForegroundColor DarkGray
            Invoke-WebRequest -Uri $url -OutFile $tmpZip -UseBasicParsing
            if ((Get-Item $tmpZip).Length -gt 10000) {
                $downloaded = $true
                break
            }
        } catch {
            Write-Warn "Mirror unavailable, trying next source..."
        }
    }

    if (-not $downloaded) {
        Write-Err "Could not download Spectra from any source."
        exit 1
    }

    if (Test-Path $tmpExt) { Remove-Item $tmpExt -Recurse -Force }
    Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force

    # Handle either flat bundle or nested repo-main folder
    $sourceRoot = $tmpExt
    if (-not (Test-Path (Join-Path $sourceRoot 'package.json'))) {
        $nested = Get-ChildItem -Path $tmpExt -Directory | Select-Object -First 1
        if ($nested) { $sourceRoot = $nested.FullName }
    }

    if (-not (Test-Path $appDir)) { New-Item -ItemType Directory -Path $appDir -Force | Out-Null }
    Get-ChildItem -Path $appDir -Exclude 'runtime' | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    Get-ChildItem -Path $sourceRoot | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination (Join-Path $appDir $_.Name) -Recurse -Force
    }

    Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue
    Remove-Item $tmpExt -Recurse -Force -ErrorAction SilentlyContinue
    Write-Ok "Downloaded & extracted full program to $appDir"
}

# Build only if dist/ wasn't pre-packaged
if (-not (Test-Path (Join-Path $appDir 'dist\index.js')) -and (Test-Path (Join-Path $appDir 'tsconfig.json'))) {
    Write-Step "Building TypeScript sources..."
    Push-Location $appDir
    & cmd.exe /c "npm install && npm run build" | Out-Null
    Pop-Location
    Write-Ok "Build completed"
}

# 3. Install global 'spectra' shim (works in CMD, PowerShell, Terminal without ExecutionPolicy issues)
Write-Step "Registering global 'spectra' command..."
New-Item -ItemType Directory -Path $binDir -Force | Out-Null
$shimContent = @"
@echo off
chcp 65001 >nul
call "$appDir\Spectra.cmd" %*
"@
Set-Content -Path (Join-Path $binDir 'spectra.cmd') -Value $shimContent -Encoding ASCII

$npmBin = Join-Path $env:APPDATA 'npm'
if (Test-Path $npmBin) {
    Set-Content -Path (Join-Path $npmBin 'spectra.cmd') -Value $shimContent -Encoding ASCII
}

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath -notlike "*$binDir*") {
    $newPath = if ($userPath) { "$userPath;$binDir" } else { $binDir }
    [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
    $env:Path += ";$binDir"
}
Write-Ok "Global 'spectra' command registered"

# 4. Create Desktop & Start Menu shortcuts
Write-Step "Creating Desktop & Start Menu shortcuts..."
$iconScript = Join-Path $appDir 'Create-Desktop-Icon.ps1'
if (Test-Path $iconScript) {
    & powershell -NoProfile -ExecutionPolicy Bypass -File $iconScript | Out-Null
    Write-Ok "Shortcuts created (Spectra & Spectra Studio)"
}

Write-Host ""
Write-Host "  ══════════════════════════════════════════════════════" -ForegroundColor Green
Write-Host "    Spectra v3.0 installed successfully!" -ForegroundColor Green
Write-Host "  ══════════════════════════════════════════════════════" -ForegroundColor Green
Write-Host ""
Write-Host "    CLI Mode:     spectra" -ForegroundColor Yellow
Write-Host "    Studio GUI:   spectra --gui" -ForegroundColor Magenta
Write-Host "    Install Dir:  $appDir" -ForegroundColor DarkGray
Write-Host ""
