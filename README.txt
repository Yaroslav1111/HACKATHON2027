SUNSHIFT - CIU Inter-University Hackathon 2026 - Track 02: Campus Energy
=========================================================================

Sunshift prepares classrooms from the university timetable, keeps them
comfortable during class and stops wasting electricity on empty rooms and
rooms with open windows. Everything shown is a labelled simulation of six
classrooms; no hardware, internet or account is needed.


HOW TO RUN (one step)
---------------------
Windows : double-click START_HERE_Windows.cmd
          (uses Sunshift.exe in this folder; no installation needed.
          If Windows SmartScreen warns, choose "More info" > "Run anyway".)
macOS   : double-click START_HERE_macOS.command (right-click > Open if blocked)
          Needs Python 3.10+ from https://www.python.org/downloads/
Linux   : run ./START_HERE_Linux.sh  (needs python3)
Any OS  : python source/app.py --open

The browser opens http://127.0.0.1:8765 and a one-minute guided tour starts.
Keep the black server window open while you use Sunshift; close it to stop.
Every section has a "?" button explaining what it does and which problem it
solves. The "Tour" button replays the tour.


WHAT TO TRY (about two minutes)
-------------------------------
A. Everyday use - a student has a short break and a cold classroom.
   Select room A102 (class at 09:30). Type 08:59 in the time box, press
   Enter, then "+1 min": the AC starts preparing the room 30 minutes early.
   At 09:30 the room is warm and the lights stay on during the lecture.

B. What if...? Change one condition, keep the timetable.
   - Click the outdoor weather and pick "Mild" (25 C): automatic AC pauses.
     Pick "Hot" (29 C): rooms are cooled instead.
   - Open window: at start a window in A105 is already open (a scenario:
     rooms have no window sensors). Select A105 and press Play. At 09:15 the
     AC starts preparing the room, the temperature barely moves, Sunshift
     shows "waiting for confirmation" and at 09:45 stops the AC. Only the
     "Restart AC" button turns it back on. A maintenance ticket explains why.
     The Energy comparison leaves this demo window out.

Impact - open "Energy" to compare the same day with and without Sunshift.


RESULTS (simulated estimates: one Friday, six rooms, clear sky)
---------------------------------------------------------------
Compared with "forgotten AC" (what usually happens today: switched on in the
first class and left running until the cleaners come at 20:00; one room in six
is missed and runs all night):
Environmental        12 C: classroom AC and lights 15.67 -> 9.67 kWh (-38%)
                     12 C: grid import             34.00 -> 29.00 kWh (-5.00)
                     25 C: classroom AC and lights  5.99 -> 1.65 kWh (-72%)

Compared with a careful timer (best case without Sunshift):
Student benefit      12 C: class minutes in rooms below 20 C   78 -> 0
                     29 C: class minutes in rooms above 26 C   29 -> 0
Environmental        25 C: total electricity       50.87 -> 49.65 kWh (-1.22)
                     12 C: grid import             29.17 -> 29.00 kWh (-0.17)
Limitation           12 C: total electricity rises 56.72 -> 57.67 kWh (+0.95)
                     because rooms are warmed before students arrive.
Assumptions: 2 kW building base load, 14 kW solar peak, careful timer runs AC from
class start until 30 minutes after, simple thermal model. Not CIU measurements.


PROJECT CONTENTS
----------------
README.txt, START_HERE_*, Sunshift.exe    this guide, launchers, Windows app
source/                                   all source code and documentation:
  app.py, database.py, schedule.sql       local web server, API and SQLite storage
  policy.py, engine.py                    automation rules and minute-by-minute simulation
  live.py, esp32/, HARDWARE.md            optional hardware mode (MQTT + one ESP32 per room)
  maintenance.py                          maintenance tickets
  web/                                    browser interface, tour and "?" explanations
  test_*.py, qa/                          unit, browser, accessibility and MQTT tests
  README.md                               full documentation


AI TOOLS USED
-------------
- Claude Code (Anthropic, Claude Opus models): code review, refactoring,
  tests, the guided tour and help texts, documentation and translation.
- OpenAI Codex: code generation and editing during development.
All AI output was reviewed by the team and checked with the automated tests
(42 unit tests, browser flows in Chrome, accessibility checks with axe-core,
an MQTT test with a virtual room) and by running the demo by hand.


OPEN-SOURCE TOOLS AND LIBRARIES
-------------------------------
Python 3 standard library and SQLite        server, storage, simulation
paho-mqtt (EPL-2.0 / EDL-1.0)               hardware mode only
MicroPython and umqtt.simple (MIT)          ESP32 firmware
Manrope font (SIL Open Font License 1.1)    interface typeface
PyInstaller (GPL-2.0 with bootloader exception)  Windows build
Playwright (Apache-2.0), axe-core (MPL-2.0), Aedes MQTT broker (MIT)  tests
