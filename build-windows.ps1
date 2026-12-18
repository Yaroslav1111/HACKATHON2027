# Run from PowerShell after installing PyInstaller and requirements.txt.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
python -m unittest -q
if ($LASTEXITCODE -ne 0) { throw "Server tests failed" }
python -m PyInstaller --noupx --noconfirm --onefile --name Sunshift --add-data 'web:web' --add-data 'schedule.sql:.' --hidden-import paho.mqtt.client app.py
if ($LASTEXITCODE -ne 0) { throw "Packaging failed" }
Write-Host "Built dist/Sunshift.exe"
