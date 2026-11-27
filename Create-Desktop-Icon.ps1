# ===========================================================================
#  Spectra v3.0 -- Create Desktop & Start Menu Shortcuts
# ===========================================================================
$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$cmdPath   = Join-Path $scriptDir 'Spectra.cmd'
$icoPath   = Join-Path $scriptDir 'assets\spectra.ico'
$desktop   = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Spectra'

if (-not (Test-Path $cmdPath)) {
    Write-Host "  [ERROR] Spectra.cmd not found at: $cmdPath" -ForegroundColor Red
    exit 1
}

$shell = New-Object -ComObject WScript.Shell

function New-SpectraShortcut {
    param([string]$LnkPath, [string]$Args, [string]$Desc)
    $sc = $shell.CreateShortcut($LnkPath)
    $sc.TargetPath       = $cmdPath
    if ($Args) { $sc.Arguments = $Args }
    $sc.WorkingDirectory = $env:USERPROFILE
    $sc.Description      = $Desc
    $sc.WindowStyle      = 1
    if (Test-Path $icoPath) { $sc.IconLocation = "$icoPath,0" }
    $sc.Save()
}

New-SpectraShortcut (Join-Path $desktop 'Spectra.lnk') '' 'Spectra AI -- Terminal & Studio Code Engine'
New-SpectraShortcut (Join-Path $desktop 'Spectra Studio.lnk') '--gui' 'Spectra Studio GUI'

if (-not (Test-Path $startMenu)) { New-Item -ItemType Directory -Path $startMenu -Force | Out-Null }
New-SpectraShortcut (Join-Path $startMenu 'Spectra CLI.lnk') '' 'Spectra CLI'
New-SpectraShortcut (Join-Path $startMenu 'Spectra Studio GUI.lnk') '--gui' 'Spectra Studio GUI'

Write-Host ""
Write-Host "  [OK] Shortcuts created on Desktop and Start Menu!" -ForegroundColor Green
Write-Host ""