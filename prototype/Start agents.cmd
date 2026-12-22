@echo off
title SuperDock
where node >nul 2>nul || (echo SuperDock needs Node.js 18 or newer: https://nodejs.org & pause & exit /b 1)
node "%~dp0agents\bridge.mjs"
pause
