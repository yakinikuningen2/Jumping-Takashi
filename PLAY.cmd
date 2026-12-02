@echo off
setlocal
cd /d "%~dp0"
title Jumping Takashi - Local Game
if exist "Jumping-Takashi.html" (
  start "" "%~dp0Jumping-Takashi.html"
  exit /b 0
)
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 LTS from https://nodejs.org/
  pause
  exit /b 1
)
if not exist "node_modules\vite\bin\vite.js" (
  echo Installing game dependencies...
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Starting Jumping Takashi. Keep this window open while playing.
echo Press Ctrl+C to stop.
call npm.cmd run dev -- --open
pause
