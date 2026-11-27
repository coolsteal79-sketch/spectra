@echo off
chcp 65001 >nul
set "DIR=%~dp0"
if exist "%DIR%runtime\node.exe" (
  "%DIR%runtime\node.exe" "%DIR%dist\index.js" %*
) else (
  node "%DIR%dist\index.js" %*
)
