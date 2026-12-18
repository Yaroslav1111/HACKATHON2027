# Sunshift · CIU Campus Energy

**Track 02 · Campus Energy.** Sunshift prepares classrooms from the university timetable, keeps them comfortable during class and stops wasting electricity on empty or badly ventilated rooms.

The demo runs on one computer with no internet, no hardware and no accounts. Every number on screen is labelled as simulated.

## Run it in one step

| You have | Do this |
|---|---|
| Windows | Double-click **`START_HERE_Windows.cmd`**. It opens `Sunshift.exe` if it is in the folder, otherwise Python. |
| macOS | Double-click **`START_HERE_macOS.command`**. If macOS blocks it, right-click → Open. Needs Python 3.10+ (`python3`). |
| Linux | Run **`./START_HERE_Linux.sh`**. Needs Python 3.10+. |
| Any terminal | `python app.py --open` (or `python3`). The demo needs no pip packages. |

Your browser opens at http://127.0.0.1:8765 and a short guided tour starts. Keep the server window open while you use it, and press Ctrl+C or close the window to stop it. If port 8765 is busy, Sunshift picks a free one and prints it.

Every section has a **?** button that explains what it does and which problem it solves. The **Tour** button in the header replays the tour. **RU** switches the interface to Russian.

## The problem

Classrooms are heated or cooled by hand or by fixed timers. Rooms are often still cold when class starts, and they keep running after everyone leaves. Air conditioning runs against open windows, and a weak unit can waste energy for weeks without anyone noticing.

## What Sunshift does

- **Follows the timetable.** AC starts 30 minutes before each class and stops when it ends, unless the next class follows. Lights stay on for the whole class and follow motion otherwise.
- **Follows the weather.** Below 20 °C outside it heats, from 28 °C it cools, and in between automatic AC pauses. With spare solar power, preparation heats or cools one extra degree.
- **Notices open windows without sensors.** Rooms have no window contacts. If the AC runs but the temperature barely moves towards the target for 30 minutes, Sunshift first shows *waiting for confirmation*, then stops the AC and explains why. Only a person pressing the AC button restarts it. After that restart it runs normally until the class ends or, outside class, until 10 minutes pass without motion.
- **Opens maintenance tickets.** A stopped AC, a room above 5 kW or any draw at night (22:00–06:00) opens one ticket per room and problem, with the evidence.
- **Measures the impact.** The Energy page compares a full simulated day with and without Sunshift: grid import and total electricity (environmental benefit) and class minutes in rooms that are too cold or too hot (student benefit).

## Two-minute demo

The demo starts on Friday at 09:15 with six rooms in Block A.

1. **Everyday use.** Select **A102**. Its Physics class starts at 09:30. Type `08:59`, press Enter, then **+1 min**. At 09:00 the AC starts preparing the room. At 09:30 the status changes to *In class* and the lights stay on without motion.
2. **Open window.** When the demo starts, a window in **A105** is already open. This is a scenario: Sunshift cannot see it. Select A105: at 09:15 its AC starts preparing the room for the 09:45 class. Press **+10 min**. The room card says *waiting for confirmation*, because the temperature barely moves. Press **+10 min** twice more. At 09:45 the AC stops, the room shows a warning, and the timeline shows each step. A ticket appears under **Maintenance**. Press **Restart AC** to turn it back on. You can open a window in any other room the same way. The Energy comparison leaves the demo window out.
3. **What if it is warmer?** Click the outdoor weather and choose **Mild** (25 °C). Automatic AC pauses. Choose **Hot** (29 °C) and the rooms cool instead.
4. **Impact.** Open **Energy** and compare the day with and without Sunshift.
5. **Timetable.** Open **Timetable** and move a class. The map follows. Changes survive a restart.

To start over from the original data, use a new database file: `python app.py --db local-data/clean.sqlite3 --open`.

## Simulated results (one Friday, six rooms, clear sky)

Sunshift is compared with two baselines on the same day and weather. **Forgotten AC** is what usually happens on campus: students switch the AC on in the first class and it runs until the cleaners switch it off at 20:00; the cleaners miss one room in six, and there it runs all night. **Careful timer** is the best case without Sunshift.

**Against the forgotten AC**

| Scenario | Forgotten AC | Sunshift | Change |
|---|---:|---:|---:|
| 12 °C · classroom AC and lights | 15.67 kWh | 9.67 kWh | −6.00 kWh (−38%) |
| 12 °C · grid import | 34.00 kWh | 29.00 kWh | −5.00 kWh |
| 12 °C · class minutes below 20 °C | 62 | 0 | −62 |
| 25 °C · classroom AC and lights | 5.99 kWh | 1.65 kWh | −4.34 kWh (−72%) |
| 29 °C · classroom AC and lights | 11.94 kWh | 7.73 kWh | −4.21 kWh (−35%) |

**Against a careful timer**

| Scenario | Careful timer | Sunshift | Change |
|---|---:|---:|---:|
| 12 °C · class minutes below 20 °C | 78 | 0 | −78 |
| 12 °C · grid import | 29.17 kWh | 29.00 kWh | −0.17 kWh |
| 12 °C · total electricity | 56.72 kWh | 57.67 kWh | +0.95 kWh |
| 25 °C · total electricity | 50.87 kWh | 49.65 kWh | −1.22 kWh |
| 29 °C · class minutes above 26 °C | 29 | 0 | −29 |

These are estimates from a simple model, not CIU measurements. Totals include a 2 kW building base load (48 kWh a day), so the classroom rows show the part Sunshift controls. The forgotten-AC estimate is conservative: the night before the first class is not counted. Against a careful timer, in cold weather Sunshift spends slightly more electricity in total because it warms rooms before students arrive, but it buys less from the grid and students stop sitting in the cold. The careful timer starts AC when class starts and leaves it on for 30 minutes after; its lights go out for 5 of every 15 class minutes without motion. The building base load is 2 kW. Model assumptions are listed under the chart on the Energy page.

## Timetable and rooms

- Pick a day and room on **Timetable**. The pencil edits, the bin deletes after confirmation. Clicking a room code jumps to the map.
- **Rooms** sets the code, block, floor and rated AC and lighting power. Renaming a room moves its classes. Move or delete a room's classes before deleting the room.
- Times are 24-hour. Classes in one room cannot overlap. An end time of 00:00 means midnight.
- The floor map is illustrative. Floors with more than six rooms get extra sections.
- Data is stored in SQLite at `%LOCALAPPDATA%\Sunshift\demo.sqlite3` on Windows or `~/.local/share/Sunshift/demo.sqlite3` elsewhere. Hardware mode uses `live.sqlite3`. `--db` sets another path.
- **Export backup** saves rooms, classes and rules as JSON. **Restore** validates the file and asks before replacing data. Resetting the simulation clears demo tickets but keeps the timetable and rules.

## Hardware mode

`python app.py --mqtt` connects to an MQTT broker and controls ESP32 boards, one per room. Simulation controls are hidden in this mode. See [HARDWARE.md](HARDWARE.md).

## Project structure

| Part | Files |
|---|---|
| Web server and API | `app.py` |
| Database | `database.py`, `schedule.sql` |
| Shared rules (climate, power, open-window check) | `policy.py` |
| Simulation and baseline comparison | `engine.py` |
| Hardware bridge (MQTT) | `live.py` |
| Maintenance tickets | `maintenance.py` |
| Room controller firmware (MicroPython) | `esp32/` |
| Interface, tour and ? explanations | `web/` |
| Tests | `test_*.py`, `qa/` |

## Checks and builds

- `python -m unittest -v` tests the timetable, API, automation, open-window check, tickets and hardware bridge without devices.
- Browser tests need Chrome and Node.js: `npm install --prefix qa --ignore-scripts`, then `node qa/browser.cjs`. Add `--climate` to run only the weather, window and ticket flow. `node qa/browser.cjs dist/Sunshift.exe` tests the Windows build.
- `node qa/mqtt.cjs` runs a private MQTT broker on 127.0.0.1 and a virtual room. It needs `python -m pip install -r requirements.txt`.
- `python dev.py --open` (or `dev.cmd`) reloads the page when files in `web/` change. `node qa/preview.cjs` tests it.
- GitHub Actions runs all of the above on every pull request.
- Windows build: `python -m pip install pyinstaller -r requirements.txt`, then `.\build-windows.ps1` in PowerShell. `python package.py` then assembles the submission folder `dist/Project` and `dist/Sunshift_Project.zip`.

## Credits

Manrope font under the [SIL Open Font License](web/manrope-license.txt). See README.txt for the AI and open-source tools used.
