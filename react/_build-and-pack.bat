@echo off
setlocal
cd /d "%~dp0.."
call npm run pack:react
exit /b %errorlevel%
