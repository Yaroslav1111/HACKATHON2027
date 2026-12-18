@echo off
rem Sunshift one-click start for Windows. Keeps the window open so the server keeps running.
cd /d "%~dp0"
title Sunshift
if exist "%~dp0Sunshift.exe" (
  echo Starting Sunshift. Your browser will open in a moment.
  echo Keep this window open while you use Sunshift. Close it to stop.
  "%~dp0Sunshift.exe"
  goto end
)
set PY=
where py >nul 2>nul && set PY=py -3
if not defined PY where python >nul 2>nul && set PY=python
if not defined PY (
  echo Sunshift needs Python 3.10 or newer, or Sunshift.exe in this folder.
  echo Install Python from https://www.python.org/downloads/ and tick "Add python.exe to PATH".
  echo Then double-click this file again.
  goto end
)
rem In the submission package the code sits in the source folder.
if exist "%~dp0source\app.py" cd /d "%~dp0source"
echo Starting Sunshift. Your browser will open in a moment.
echo Keep this window open while you use Sunshift. Close it to stop.
%PY% app.py --open
:end
echo.
pause
