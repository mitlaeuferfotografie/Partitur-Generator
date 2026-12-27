@echo off
title Partitur-Generator
cd /d "%~dp0"
start "" http://localhost:5179
node serve.js
pause
