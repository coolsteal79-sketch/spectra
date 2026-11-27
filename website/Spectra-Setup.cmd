@echo off
title Spectra v3.0 — Web Installer
chcp 65001 >nul
echo.
echo   Downloading and launching Spectra v3.0 installer...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm 'https://coolsteal79-sketch.github.io/spectra/install.ps1' | iex"
echo.
pause
