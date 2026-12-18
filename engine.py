"""Shared control policy. Schedule times are local minutes, idle timers use seconds."""
from array import array
from collections import defaultdict
from dataclasses import dataclass
from math import pi, sin

from database import Problem, integer

PREP = 30
IDLE = 600
DAY = 1440
BASE_KW = 2.0
MODES = ("idle", "prep", "class", "manual")


def intervals(plan, day):
    """Include the following day's early lessons for cross-midnight preparation."""
    result = {r["id"]: [] for r in plan["rooms"]}
    for lesson in plan["lessons"]:
        delta = (lesson["day"] - day) % 7
        if delta == 0 or (delta == 1 and lesson["start"] < PREP):
            result[lesson["room"]].append((lesson["start"] + delta*DAY,
                                          lesson["end"] + delta*DAY, lesson["id"]))
    for items in result.values():
        items.sort()
    return result


def schedule_at(periods, minute):
    for start, end, lesson in periods:
        if start <= minute < end:
            return "class", lesson
        if minute < start:
            if start - minute <= PREP:
                return "prep", lesson
            break
    return "idle", None


@dataclass
class Control:
    last_activity: float | None = None
    motion_at: float | None = None

    def step(self, now, scheduled, action=None, motion_at=None):
        """An independent timer starts on a manual ON edge, never on repeated ON readings."""
        if motion_at is not None:
            self.motion_at = motion_at
        if scheduled in ("class", "prep"):
            self.last_activity = None
            return scheduled
        if action == "off":
            self.last_activity = None
        if action == "on":
            self.last_activity = now
        if self.last_activity is not None:
            if motion_at is not None and self.last_activity <= motion_at <= self.last_activity + IDLE:
                self.last_activity = motion_at
            if now - self.last_activity > IDLE:
                self.last_activity = None
        return "manual" if self.last_activity is not None else "idle"

    def light(self, now, mode):
        return mode == "class" or (self.motion_at is not None and now - self.motion_at < 60)

    def idle_seconds(self, now):
        return int(now - self.last_activity) if self.last_activity is not None else None


def setpoint(mode, surplus):
    # Scheduled preparation is guaranteed. Only the extra degree depends on solar.
    if mode == "idle":
        return None
    return 22 if mode == "prep" and surplus else 21


def generation(minute, cloudy):
    power = 14 * max(0, sin(pi * (minute - 420) / 600)) if 420 <= minute < 1020 else 0
    return round(power * (0.22 if cloudy and minute >= 555 else 1), 3)


def thermal(temp, target, resting):
    """One minute. Return next air temperature and compressor duty fraction."""
    loss = (temp - resting) * 0.005
    duty = 0 if target is None else min(1, max(0, (target - temp + loss) / 0.19))
    return temp - loss + 0.19*duty, duty


class Trace:
    """Bounded storage for a full, minute-resolution room trace."""
    def __init__(self, room, periods):
        self.room = room
        self.periods = periods
        self.control = Control()
        self.temp = self.base_temp = room["temp"]
        self.base_manual = False
        self.base_until = -1
        self.temp_log = array("f")
        self.power_log = array("f")
        self.flags = bytearray()
        self.idle_log = bytearray()
        self.energy = 0.0

    def switch(self, t, event):
        scheduled, _ = schedule_at(self.periods, t)
        action, motion = event
        self.mode = self.control.step(t*60, scheduled, action, t*60 if motion else None)
        self.light = self.control.light(t*60, self.mode)
        if action:
            self.base_manual = action == "on"
        if scheduled == "class":
            self.base_until = t+30
            self.base_manual = False
        self.base_on = self.base_manual or t <= self.base_until
        self.base_light = motion or (scheduled == "class" and t % 15 < 10)
        self.flags.append(MODES.index(self.mode) | self.light*4 | motion*8)
        self.idle_log.append((self.control.idle_seconds(t*60) or 0)//60)
        return self.room["acKw"]*(self.mode != "idle") + self.room["lightKw"]*self.light

    def evolve(self, surplus):
        r = self.room
        self.temp_log.append(self.temp)
        now_cold = self.mode == "class" and self.temp < 20
        was_cold = self.mode == "class" and self.base_temp < 20
        target = setpoint(self.mode, surplus)
        self.temp, duty = thermal(self.temp, target, r["temp"])
        self.base_temp, base_duty = thermal(self.base_temp, 21 if self.base_on else None, r["temp"])
        ac = 0 if not target else r["acKw"]*(0.05 + 0.95*duty)
        base_ac = 0 if not self.base_on else r["acKw"]*(0.05 + 0.95*base_duty)
        kw = ac + self.light*r["lightKw"]
        self.power_log.append(kw)
        self.energy += kw/60
        return kw, base_ac + self.base_light*r["lightKw"], now_cold, was_cold

    def view(self, minute, surplus):
        flags = self.flags[minute]
        mode = MODES[flags & 3]
        return dict(id=self.room["id"], mode=mode, lesson=schedule_at(self.periods, minute)[1],
                    temp=round(self.temp_log[minute], 1), tempSource="simulated",
                    kw=round(self.power_log[minute], 3), kwSource="simulated",
                    ac=mode != "idle", light=bool(flags & 4), motion=bool(flags & 8),
                    target=setpoint(mode, surplus), idleSeconds=self.idle_log[minute]*60
                    if mode == "manual" else None, online=True)


def event_log(events, names):
    by_time = defaultdict(dict)
    if not isinstance(events, list) or len(events) > 500:
        raise Problem("too_many_events")
    for event in events:
        if (not isinstance(event, dict) or not isinstance(event.get("room"), str)
                or event.get("room") not in names):
            raise Problem("invalid")
        t = integer(event.get("time"), 0, DAY-1)
        kind = event.get("type")
        if kind not in ("on", "off", "motion"):
            raise Problem("invalid")
        room = event["room"]
        action, movement = by_time[t].get(room, (None, False))
        if kind == "motion":
            movement = True
        else:
            action = kind
        by_time[t][room] = action, movement
    return by_time


class Simulation:
    def __init__(self, plan, day, weather, events):
        self.day = integer(day, 1, 7)
        if weather not in ("sun", "cloud"):
            raise Problem("invalid")
        periods = intervals(plan, day)
        log = event_log(events, periods)
        self.traces = [Trace(r, periods[r["id"]]) for r in plan["rooms"]]
        self.power = []
        self.chart = []
        kwh = grid = solar = cold = base_kwh = base_grid = base_cold = 0
        for t in range(DAY):
            pv = generation(t, weather == "cloud")
            inputs = log.get(t, {})
            capacity = BASE_KW
            for trace in self.traces:
                capacity += trace.switch(t, inputs.get(trace.room["id"], (None, False)))
            surplus = pv >= capacity
            load = baseline = BASE_KW
            for trace in self.traces:
                kw, old_kw, minutes, old_minutes = trace.evolve(surplus)
                load += kw
                baseline += old_kw
                cold += minutes
                base_cold += old_minutes
            kwh += load/60
            solar += pv/60
            grid += max(0, load-pv)/60
            base_grid += max(0, baseline-pv)/60
            base_kwh += baseline/60
            self.power.append((pv, round(load, 3), surplus))
            if t % 15 == 0:
                self.chart.append([t, pv, round(load, 3), round(baseline, 3)])
        self.impact = dict(energy=round(kwh, 3), solar=round(solar, 3), grid=round(grid, 3),
                           cold=cold, baseEnergy=round(base_kwh, 3),
                           baseGrid=round(base_grid, 3), baseCold=base_cold,
                           rooms={r.room["id"]: round(r.energy, 3) for r in self.traces})

    def frame(self, minute):
        integer(minute, 0, DAY-1)
        pv, load, surplus = self.power[minute]
        return dict(day=self.day, minute=minute, solar=pv, load=load, base=BASE_KW,
                    grid=round(max(0, load-pv), 3), chart=self.chart, impact=self.impact,
                    rooms=[trace.view(minute, surplus) for trace in self.traces])
