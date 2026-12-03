@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "%~dp0out\main\index.js" (
  echo [Neko HUB] Building app for first launch...
  call pnpm.cmd run build
  if errorlevel 1 (
    echo [Neko HUB] Build failed. Please check dependencies.
    pause
    exit /b 1
  )
)

start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
exit /b 0
