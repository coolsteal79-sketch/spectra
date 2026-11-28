# Spectra v3.1 -- Windows Web Installer (works with or without Node.js)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

Write-Host ""
Write-Host "   ____  ____  _____ ____ _____ ____      _    " -ForegroundColor Red
Write-Host "  / ___||  _ \| ____/ ___|_   _|  _ \    / \   " -ForegroundColor DarkYellow
Write-Host "  \___ \| |_) |  _|| |     | | | |_) |  / _ \  " -ForegroundColor Yellow
Write-Host "   ___) |  __/| |__| |___  | | |  _ <  / ___ \ " -ForegroundColor Magenta
Write-Host "  |____/|_|   |_____\____| |_| |_| \_\/_/   \_\" -ForegroundColor DarkMagenta
Write-Host ""
Write-Host "  Spectra v3.1 -- Terminal & Studio Workspace" -ForegroundColor Yellow
Write-Host ""

$installRoot = Join-Path $env:USERPROFILE '.spectra'
$appDir      = Join-Path $installRoot 'app'
$binDir      = Join-Path $env:LOCALAPPDATA 'Spectra\bin'

$exeUrl      = 'https://github.com/coolsteal79-sketch/spectra/releases/latest/download/Spectra.exe'
$siteBundle  = 'https://coolsteal79-sketch.github.io/spectra/downloads/spectra-full.zip'
$rawBundle   = 'https://github.com/coolsteal79-sketch/spectra/raw/main/website/downloads/spectra-full.zip'

New-Item -ItemType Directory -Path $appDir -Force | Out-Null

# 1. Download standalone Spectra.exe (no Node.js needed) + full bundle assets
Write-Host "  [*] Downloading Spectra package from website..." -ForegroundColor Yellow
$tmpZip = Join-Path $env:TEMP 'spectra-full.zip'
$tmpExt = Join-Path $env:TEMP 'spectra-extract'
$downloaded = $false
foreach ($url in @($siteBundle, $rawBundle)) {
    try {
        Invoke-WebRequest -Uri $url -OutFile $tmpZip -UseBasicParsing
        if ((Get-Item $tmpZip).Length -gt 10000) { $downloaded = $true; break }
    } catch {}
}
if (-not $downloaded) {
    Write-Host "  [X] Failed to download package." -ForegroundColor Red
    exit 1
}

if (Test-Path $tmpExt) { Remove-Item $tmpExt -Recurse -Force }
Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force
Get-ChildItem -Path $appDir -Exclude 'runtime' | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
Get-ChildItem -Path $tmpExt | ForEach-Object { Copy-Item -Path $_.FullName -Destination (Join-Path $appDir $_.Name) -Recurse -Force }
Remove-Item $tmpZip, $tmpExt -Recurse -Force -ErrorAction SilentlyContinue

$nodeExe = Get-Command node -ErrorAction SilentlyContinue
$hasNode = $false
if ($nodeExe) {
    $maj = [int](((& node -v) -replace '^v','').Split('.')[0])
    if ($maj -ge 18) { $hasNode = $true }
}

if (-not $hasNode) {
    Write-Host "  [*] Node.js not found -- downloading standalone Spectra.exe..." -ForegroundColor Yellow
    try {
        Invoke-WebRequest -Uri $exeUrl -OutFile (Join-Path $appDir 'Spectra.exe') -UseBasicParsing
        Write-Host "  [OK] Standalone Spectra.exe downloaded (no Node.js required)" -ForegroundColor Green
    } catch {
        Write-Host "  [*] Downloading portable Node.js runtime..." -ForegroundColor Yellow
        $rt = Join-Path $appDir 'runtime'
        New-Item -ItemType Directory -Path $rt -Force | Out-Null
        $nZip = Join-Path $env:TEMP 'spectra-node.zip'
        $nExt = Join-Path $env:TEMP 'spectra-node-ext'
        Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip' -OutFile $nZip -UseBasicParsing
        Expand-Archive -Path $nZip -DestinationPath $nExt -Force
        $sub = Get-ChildItem -Path $nExt -Directory | Select-Object -First 1
        Copy-Item (Join-Path $sub.FullName 'node.exe') (Join-Path $rt 'node.exe') -Force
        Remove-Item $nZip, $nExt -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# 2. Register global 'spectra' command
New-Item -ItemType Directory -Path $binDir -Force | Out-Null
$shim = @"
@echo off
chcp 65001 >nul
if exist "$appDir\Spectra.exe" (
  "$appDir\Spectra.exe" %*
) else (
  call "$appDir\Spectra.cmd" %*
)
"@
Set-Content -Path (Join-Path $binDir 'spectra.cmd') -Value $shim -Encoding ASCII
$npmBin = Join-Path $env:APPDATA 'npm'
if (Test-Path $npmBin) { Set-Content -Path (Join-Path $npmBin 'spectra.cmd') -Value $shim -Encoding ASCII }

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath -notlike "*$binDir*") {
    [Environment]::SetEnvironmentVariable('Path', $(if ($userPath) { "$userPath;$binDir" } else { $binDir }), 'User')
}

# 3. Desktop & Start Menu shortcuts
$iconScript = Join-Path $appDir 'Create-Desktop-Icon.ps1'
if (Test-Path $iconScript) { & powershell -NoProfile -ExecutionPolicy Bypass -File $iconScript | Out-Null }

Write-Host "  [OK] Spectra v3.1 installed! Run: spectra  or  spectra --gui" -ForegroundColor Green
Write-Host ""