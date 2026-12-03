@echo off
setlocal
cd /d "%~dp0"
set "SPRITEFORGE_URL=http://127.0.0.1:5176/"

curl.exe --noproxy "*" --fail --silent --max-time 1 "%SPRITEFORGE_URL%" | findstr /L /C:"<title>SpriteForge 3D</title>" >nul
if not errorlevel 1 (
  start "" "%SPRITEFORGE_URL%"
  exit /b 0
)

echo Keep this window open while using SpriteForge 3D. Close it to stop the preview.
call npm.cmd run preview -- --host 127.0.0.1 --port 5176 --strictPort --open
if errorlevel 1 pause
