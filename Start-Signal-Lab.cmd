@echo off
cd /d "%~dp0"
set "SIGNAL_LAB_NODE=%USERPROFILE%\Documents\Codex\tools\node-v24.16.0-win-x64\node.exe"
if exist "%SIGNAL_LAB_NODE%" (
  "%SIGNAL_LAB_NODE%" scripts/launch.mjs
) else (
  node scripts/launch.mjs
)
if errorlevel 1 pause
