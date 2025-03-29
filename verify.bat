@echo off
cd /d "%~dp0"
set "PATH=%CD%\.runtime\node-v24.22.3-win-x64;%PATH%"
set "npm_config_cache=%CD%\.runtime\cache\npm"
set npm_config_offline=true
set "SUITE=%1"
call node_modules\.bin\tsc.cmd -p tsconfig.server.json
if errorlevel 1 exit /b 1
call npm.cmd run build
if errorlevel 1 exit /b 1
call npm.cmd test
exit /b %errorlevel%
