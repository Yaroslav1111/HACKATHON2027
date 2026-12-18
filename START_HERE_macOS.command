#!/bin/sh
# Sunshift one-click start for macOS. Keep this window open while you use Sunshift.
cd "$(dirname "$0")" || exit 1
# In the submission package the code sits in the source folder.
[ -f source/app.py ] && cd source
if ! command -v python3 >/dev/null 2>&1; then
  echo "Sunshift needs Python 3.10 or newer: https://www.python.org/downloads/"
  read -r _
  exit 1
fi
echo "Starting Sunshift. Your browser will open in a moment. Press Ctrl+C to stop."
exec python3 app.py --open
