@echo off
cd /d "%~dp0"
echo Circuit Cart - starting...
if not exist node_modules (
  echo Unang beses: nag-iinstall ng packages, ilang minuto lang...
  call npm install
  if errorlevel 1 ( echo npm install pumalya. & pause & exit /b 1 )
)
start "" http://localhost:3000
call npm run dev
pause
