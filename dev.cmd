@echo off
cd /d "%~dp0"
python dev.py --open
if errorlevel 1 pause
