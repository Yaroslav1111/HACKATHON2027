# Sunshift · Presentation material

**CIU Inter-University Hackathon 2026 · Sustainable Campus 2030 · Track 02 — Campus Energy**

**Sunshift. Comfortable classrooms, powered by the campus timetable.**

The submission allows **90 seconds**. It must show everyday use (A), one changed constraint (B), both benefits and one limitation, with simulations labelled. Start with the student's problem; show hardware and architecture only after the benefit.

## Seven slides (about 12 seconds each)

Quoted text can go on the slides as is. Notes below are for the speaker.

### 1. "Class starts at 09:30. Why does heating start at 09:30?"

> A student has a short break. The next classroom is cold. During the lecture, the lights switch off when everyone sits still.

A fictional scenario with two constraints: a short break and a cold room. The student cannot warm the room in time, and a motion sensor does not see a still group.

### 2. "The room is ready before students arrive." (A · everyday use)

> 09:00 · Prepare A102<br>
> 09:30 · Keep the lights on for the whole lecture<br>
> 10:30 · Stop scheduled AC and return lighting to motion control

Show the [room map](room-map.png). At 09:15 green rooms are in class, yellow ones are preparing, grey ones are free. Then show the [timetable editor](timetable.png). No stop happens between back-to-back classes. AC switched on by hand outside class stops after 10 minutes without motion.

### 3. "What if the weather changes?" (B · one changed constraint)

> 19 °C · Heat gently<br>
> 25 °C · Skip automatic AC<br>
> 29 °C · Cool the room

Only the outdoor temperature changes; the timetable stays the same. Below 20 °C Sunshift heats, from 20 °C up to 28 °C automatic AC pauses, from 28 °C it cools. These thresholds are editable. With spare solar power during preparation, the room is heated or cooled one extra degree.

### 4. "An open window is noticed without a sensor."

> Window open → temperature stops moving → waiting for confirmation → AC stopped<br>
> Only a button press turns it back on

Rooms have no window sensors. If the AC runs but the temperature moves less than 0.3 °C towards the target in 30 minutes (and the room is at least 1 °C from the target), Sunshift stops the AC and explains why on the map, with a timeline: window opened, waiting for confirmation, AC stopped. The same check catches a weak or failing AC. A person restarts it with the AC button; after that it runs normally until the class ends. A maintenance ticket records the evidence. Above 5 kW per room or any draw at night (22:00–06:00) also opens a ticket.

### 5. "One local server. One controller per classroom."

> The server combines the timetable, weather and solar output. Each ESP32 reports room conditions over the campus network and receives control requests.

Use the [architecture diagram](architecture.svg). Python and SQLite on the server, MQTT on the local network. Each room needs an ESP32, a motion sensor, a temperature source, a power meter and compatible light and AC interfaces. The demo runs offline. No cameras or face recognition.

### 6. "Measure comfort and electricity separately."

Use the same weather and timetable with and without Sunshift in each comparison. Two baselines: **Forgotten AC** (what usually happens: switched on in the first class, left on until the cleaners' round at 20:00, one room in six missed and running all night) and **Careful timer** (the best case without Sunshift). The Energy page switches between them.

| Scenario | Forgotten AC | Sunshift | Difference |
|---|---:|---:|---:|
| 12 °C · classroom AC and lights | 15.67 kWh | 9.67 kWh | −6.00 kWh (−38%) |
| 12 °C · grid import | 34.00 kWh | 29.00 kWh | −5.00 kWh |
| 25 °C · classroom AC and lights | 5.99 kWh | 1.65 kWh | −4.34 kWh (−72%) |

| Scenario | Careful timer | Sunshift | Difference |
|---|---:|---:|---:|
| 12 °C · class minutes below 20 °C | 78 | 0 | −78 |
| 12 °C · grid import | 29.17 kWh | 29.00 kWh | −0.17 kWh |
| 12 °C · total electricity | 56.72 kWh | 57.67 kWh | +0.95 kWh |
| 25 °C · total electricity | 50.87 kWh | 49.65 kWh | −1.22 kWh |

> **Simulated results · Six classrooms · One Friday · Clear sky · No manual overrides**

Headline: **78 → 0 cold class minutes** (student benefit) and **38% less classroom AC and lighting energy than the forgotten AC on a 12 °C day** (environmental benefit). Against even a careful timer Sunshift still saves 1.22 kWh on a mild day. A class minute is one minute of class in one room, not a number of students. **Limitation:** against a careful timer, on a cold day total electricity rises slightly because rooms are warmed before students arrive. Say it openly.

The careful timer starts AC when class starts and keeps it on 30 minutes after. Without motion its lights go out for 5 of every 15 class minutes. Building base load is 2 kW, the model steps once a minute, exports are not netted against imports. To reproduce: the original 6 rooms and 65 weekly classes, Friday, Sunny, the listed temperatures, a clean demo database.

### 7. "Start with one block. Prove the savings before scaling."

> Pilot six rooms. Measure comfort, grid electricity and maintenance response. Expand only after validating the results.

Agree the equipment with the engineers, collect baseline readings, then pilot in comparable rooms. Compare days with similar weather and class hours. Measure grid kWh, use per occupied hour, minutes outside the comfort band, false light shut-offs and technician response time. Use the real tariff for money and a verified grid factor for CO₂. No prices, payback or yearly percentages yet.

## 90-second script

> Imagine walking into a cold classroom with only a few minutes before your lecture. The AC has just started. Halfway through, the lights go out because nobody moved.
>
> Sunshift reads the university timetable and prepares the room thirty minutes early. Lights stay on during class and follow motion afterwards. When it is mild outside, the AC stays off; when it is hot, it cools. Spare solar power prepares the next room.
>
> We have no window sensors, so Sunshift watches the temperature. If the AC runs but nothing changes for thirty minutes, it assumes an open window or a weak unit, stops the AC, explains why and opens a maintenance ticket. Only a person can restart it.
>
> In our six-room simulation, cold class time fell from seventy-eight minutes to zero on a cold Friday, and a mild Friday used 1.22 fewer kilowatt-hours. The limitation: on cold days total use rises slightly because we warm rooms early. These are model estimates; our next step is a measured pilot in one block.

## Splitting the work

- One member builds the student story, the map and the "what if" scenario (slides 1–3).
- One member builds the open-window logic, architecture, comparison and pilot (slides 4–7).
- The technical member records the demo: A102 preparation, weather change, open window and the ticket. Keep local copies of the images in this folder in case of problems.

Design: [Sunshift mark](mark.svg), Manrope font, dark green `#103E37`, green `#006C56`, sun yellow `#FFB735`, background `#F3F6F5`. One idea and one large example per slide.

## Answers for the jury

- **What actually works?** The editor, database, automation, simulation, browser interface, tour and the exchange with a virtual room over a local broker. CIU sensors and AC units were not tested.
- **Why not just a timer?** Timetables change. A timer does not see the temperature, a window left open, motion or abnormal power.
- **How do you know a window is open without a sensor?** We do not know for sure. A flat temperature while the AC runs means the energy is wasted either way, by an open window or a weak unit. Stopping is safe because a person can restart the AC with one button.
- **What if the network fails?** The controller drops its requests when commands stop. Local manual control and fail-safe lighting must be checked before deployment.
- **What if there is no spare solar?** Comfort in occupied rooms comes first; the grid covers the gap.
- **Are savings guaranteed?** No. They depend on behaviour, weather, tariffs and equipment. That is what the pilot is for.
