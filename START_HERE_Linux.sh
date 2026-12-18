#!/bin/sh
# Sunshift one-click start for Linux. Keep this terminal open while you use Sunshift.
cd "$(dirname "$0")" || exit 1
# In the submission package the code sits in the source folder.
[ -f source/app.py ] && cd source
if ! command -v python3 >/dev/null 2>&1; then
  echo "Sunshift needs Python 3.10 or newer (for example: sudo apt install python3)."
  exit 1
fi
echo "Starting Sunshift. Your browser will open in a moment. Press Ctrl+C to stop."
exec python3 app.py --open
