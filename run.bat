@echo off
cd /d "%~dp0"
".runtime\node-v24.22.3-win-x64\node.exe" src\app.ts
exit /b %errorlevel%
