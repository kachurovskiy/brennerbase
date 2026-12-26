@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install a supported Node.js LTS release, then try again.
  pause
  exit /b 1
)
node scripts/start-local.mjs
if errorlevel 1 pause
