# Sunshift · Local MQTT test bench

The demo mode never sends commands to equipment. A hardware bench needs a separate broker on an isolated network, the server and one ESP32 with MicroPython per room. Reading the AC remote's own temperature sensor and a power meter needs an adapter that is compatible with the installed equipment. The protocol of the CIU units is not known yet.

## 1. Server

Install the dependency with `python -m pip install -r requirements.txt`. Set the test broker credentials in PowerShell:

```powershell
$env:MQTT_HOST = '192.168.1.10'
$env:MQTT_PORT = '1883'
$env:MQTT_USER = 'sunshift-server'
$env:MQTT_PASSWORD = [Net.NetworkCredential]::new('',(Read-Host -AsSecureString)).Password
python app.py --mqtt --open
```

On first start the separate `live.sqlite3` database has no rooms. Add rooms and classes in the browser. A room code must match `ROOM` in the board's `config.py` exactly. Time comes from the server's clock, so set the correct time zone. A saved timetable applies at once. Simulation controls (time, weather, window scenarios) are hidden in this mode.

To import a CSV when the database is created: `python app.py --mqtt weekly.csv --db local-data/pilot.sqlite3 --open`. The format is in `weekly.example.csv`; the fifth column, title, is optional. Weekdays run from 1 (Monday) to 7. Restarting does not overwrite an existing SQLite file. With the Windows build use `.\Sunshift.exe` instead of `python app.py`.

## 2. Messages

Give each device its own broker account limited to its topics. Disable anonymous access and retained messages. Send JSON without retain at QoS 0. The exception is ticket notifications, which the server publishes at QoS 1.

| Publisher | Topic | Example |
|---|---|---|
| Building meter | sunshift/power | `{"solar":10,"base":2,"outdoor":12,"humidity":65}` |
| Weather station (optional) | sunshift/weather | `{"outdoor":12,"humidity":65,"clouds":40}` |
| ESP32 A101 | sunshift/sensor/A101 | `{"temp":18,"remoteTemp":19.7,"humidity":49,"motion":false,"acOn":true,"lightOn":false,"powerKw":0.62}` |
| Room meter A101 (optional) | sunshift/meter/A101 | `{"powerKw":0.62}` |
| Server | sunshift/cmd/A101 | `{"heat":true,"cool":false,"ac":true,"hvac":"heat","light":false,"class":false,"target":22}` |
| Server | sunshift/maintenance/tickets | `{"event":"created","eventId":7,"ticket":3,"room":"A101","kind":"power",...}` |

- `solar` is generation in kW and `base` is the building load without the controlled rooms, in kW. Send at least every 5 seconds. The extra preparation degree is used only when all data is fresh and solar covers the load.
- `motion` (boolean) and at least one temperature in °C are required. `remoteTemp` is the air temperature measured by the AC remote, not its setpoint, and takes priority over `temp`.
- `acOn` and `lightOn` are confirmed states. Without feedback the panel shows the state as unknown next to the server's request. `powerKw` is the room's measured power. Without it, and with both states known, a clearly labelled estimate from rated power is used. The total load is hidden until every room reports.
- Outside class, manual use starts on a rising edge of `acOn` or a one-off `"manual":"on"` event; `"manual":"off"` reports a manual stop. Do not repeat the event in every packet. `motionAgeMs` is the age of the last motion pulse in milliseconds. A constant `acOn` alone does not reset the idle timer.
- `outdoor` is the outdoor temperature in °C. Below the "Heat below" threshold the server heats, from "Cool from" it cools, and in between scheduled AC pauses. Without a fresh `outdoor` (2 minutes) the room temperature decides. `humidity` and `clouds` are informational percentages.
- **Rooms have no window sensors.** While the AC runs and the room is at least 1 °C from the target, the server watches the temperature. If it moves less than the minimum change (default 0.3 °C) during the check period (default 30 minutes), the server assumes an open window or a weak unit, stops the AC and opens a "Heating had no effect" or "Cooling had no effect" ticket. The AC stays off until someone presses its button (a `"manual":"on"` event or a rising `acOn` edge). After that restart it runs normally: during class it is not stopped again, and outside class it stops after 10 minutes without motion. Older firmware fields `windowOpen` and `windows` are ignored.
- `sunshift/meter/CODE` reports a separate room meter. Each value is checked against the power thresholds at once, so a short peak also opens a ticket. Thresholds are set on the Maintenance page.
- `sunshift/maintenance/tickets` carries the events created, escalated, repeated, cleared, working and closed. The server keeps an outbox in SQLite and resends with the same `eventId` until the broker acknowledges it. Receivers must drop duplicates by `eventId`.
- `hvac` is off, heat or cool. `heat` and `cool` repeat it as booleans for simple relays, `ac` is the overall AC request and `target` is the setpoint or null when off. Implement a local thermostat and the minimum restart interval from the equipment manual. If a room sends no telemetry for 20 seconds, the server stops sending it commands. The board drops its requests after 10 seconds without an update. Temperature and power readings are never treated as proof of a physical switch position.

## 3. ESP32

Install MicroPython and `umqtt.simple`. Copy `esp32/config.example.py` to the board as `config.py`, fill in the credentials and upload `esp32/main.py` and `esp32/adapter.py`. The bench uses a DHT22 on GPIO 4, a PIR on GPIO 27 and logic-level requests for heating on GPIO 25, cooling on GPIO 32 and lighting on GPIO 26. The DHT22 can be omitted when the adapter reliably sends `remoteTemp`. Without either sensor, control is suspended.

With `USE_UART=True` the board expects LF-terminated JSON lines from an adapter for a compatible remote or building controller. Defaults: UART2, 115200 baud, RX 16, TX 17. Send lines of up to 384 bytes at least every 3 seconds, for example:

```json
{"remoteTemp":20.2,"powerKw":0.62,"acOn":true,"lightOn":true}
```

Fields update independently. A value older than 6 seconds is left out of the next report. The board sends the adapter requests such as `{"ac":true,"light":true,"target":21,"leaseMs":10000}`. The adapter must drop requests when the lease expires. This is a project interface, not a universal AC protocol. The actual IR, BLE or wired gateway, inverter integration and meter are chosen after the equipment is identified.

## 4. Bench limits

Tests use logic-level outputs only, without switching mains circuits. Never connect GPIO to mains power. Provide independent manual control, emergency lighting and a safe loss-of-connection mode in advance. A pilot needs an engineering review, agreement with IT and a separate secured network segment. The test board uses MQTT without TLS; a real installation needs encrypted transport with certificate checks at both ends. The server accepts a CA path in `MQTT_CA`.

## 5. Testing without devices

`node qa/mqtt.cjs --ui` starts a throwaway broker on 127.0.0.1 only. A virtual room T1 sends the remote temperature, light, AC and meter readings. The script checks a new class, the 30-minute start, the end of class, motion, manual start and editing through Chrome. Never run `mqtt_check.py` against a production broker.
