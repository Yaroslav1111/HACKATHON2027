"""Shared control policy. Schedule times are local minutes, idle timers use seconds."""
from array import array
from collections import defaultdict
from dataclasses import dataclass
from math import pi, sin

from database import Problem, integer, number
from policy import DEFAULTS, TemperatureGuard, climate, direction

PREP = 30
IDLE = 600
DAY = 1440
BASE_KW = 2.0
# "Forgotten AC" baseline: cleaners switch ACs off at 20:00 and miss one room in six.
CLEANERS = 20*60
MISSED_EVERY = 6
MODES = ("idle", "prep", "class", "manual")
HVAC = ("off", "heat", "cool")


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


def setpoint(mode, surplus, hvac="heat", outdoor=12):
    if mode == "idle" or hvac == "off":
        return None
    boost = int(mode == "prep" and surplus)
    if hvac == "cool":
        return 25 - boost
    return (20 if outdoor is not None and outdoor >= 18 else 21) + boost


def generation(minute, clouds, cloud_start=555):
    power = 14 * max(0, sin(pi * (minute - 420) / 600)) if 420 <= minute < 1020 else 0
    # 0..100% cloud cover. Keep the original two preset scenarios as endpoints.
    return round(power * (1 - 0.78 * clouds / 100 if minute >= cloud_start else 1), 3)


def thermal(temp, target, resting, hvac="heat", failed=False, window=False, humidity=55):
    """One minute. Return next air temperature and compressor duty fraction."""
    loss = (temp - resting) * (0.005, 0.06, 0.115)[int(window)]
    sign = -1 if hvac == "cool" else 1
    # In this illustrative model, some cooling capacity goes to moisture removal.
    latent = max(0, humidity - 55) / 45 * 0.25 if hvac == "cool" else 0
    rate = 0.19 * (1 - latent)
    duty = 0 if target is None else min(1, max(0, sign*(target - temp + loss) / rate))
    if failed and target is not None and not window:
        return temp + sign * min(0.1/15, rate*duty), duty
    return temp - loss + sign*rate*duty, duty


class Trace:
    """Bounded storage for a full, minute-resolution room trace."""
    def __init__(self, room, periods, rules, outdoor, humidity, missed=False):
        self.room = room
        self.missed = missed
        self.habit_on = False
        self.periods = periods
        self.control = Control()
        self.temp = self.base_temp = self.habit_temp = room["temp"]
        self.base_manual = False
        self.base_until = -1
        self.temp_log = array("f")
        self.power_log = array("f")
        self.flags = bytearray()
        self.idle_log = bytearray()
        self.energy = 0.0
        self.rules = rules
        self.outdoor = outdoor
        self.outside_rh = humidity
        self.indoor_rh = 50.0
        self.rh_log = bytearray()
        self.guard = TemperatureGuard()
        # Open windows are a demo scenario. Sunshift cannot see them; it only sees the temperature.
        self.panes = [False, False]
        self.fault = False
        self.pane_log = bytearray()
        self.tests = {}
        self.story = []
        self.flat_since = None
        self.extra = 0
        self.extra_log = array("f")
        self.hvac_log = bytearray()
        self.failures = {}
        self.weather_ref_temp = self.temp
        self.weather_delta = 0
        self.resting = room["temp"] + max(-6, (outdoor - 12) * 0.53)

    def switch(self, t, event):
        scheduled, _ = schedule_at(self.periods, t)
        action, motion = event.get("action"), event.get("motion", False)
        was_open = any(self.panes)
        for pane, is_open in event.get("panes", {}).items():
            self.panes[pane] = is_open
        self.window = sum(self.panes)
        if any(self.panes) != was_open:
            self.story.append((t, "opened" if self.window else "closed"))
        self.pane_log.append(self.panes[0] | self.panes[1]*2)
        # The AC button is applied after this minute's check (see evolve).
        self.restart = action == "on"
        self.extra = event.get("extra", self.extra)
        self.fault = event.get("fault", self.fault)
        if event.get("fault"):
            self.temp = self.base_temp = self.weather_ref_temp = 30 if climate(self.outdoor, self.rules)=="cool" else 17
        self.mode = self.control.step(t*60, scheduled, action, t*60 if motion else None)
        self.light = self.control.light(t*60, self.mode)
        if action:
            self.base_manual = action == "on"
        if scheduled == "class":
            self.base_until = t+30
            self.base_manual = False
        self.base_on = self.base_manual or t <= self.base_until
        # Forgotten AC: switched on by the first class, left running until the cleaners'
        # evening round. A missed room keeps running through the night.
        if scheduled == "class" or action == "on":
            self.habit_on = True
        if action == "off" or (t == CLEANERS and not self.missed):
            self.habit_on = False
        self.base_light = motion or (scheduled == "class" and t % 15 < 10)
        self.flags.append(MODES.index(self.mode) | self.light*4 | motion*8 | self.fault*32)
        self.extra_log.append(self.extra)
        self.idle_log.append((self.control.idle_seconds(t*60) or 0)//60)
        self.hvac = direction(self.mode, self.outdoor, self.temp, self.rules)
        if "fault" in event and not self.guard.evidence:
            # A synthetic fault starts a new observation at its injected temperature.
            self.guard.start = None
        return (self.room["acKw"]*(self.hvac!="off" and not self.guard.evidence)
                + self.room["lightKw"]*self.light + self.extra)

    def evolve(self, t, surplus):
        r = self.room
        self.temp_log.append(self.temp)
        self.rh_log.append(round(self.indoor_rh))
        cooling = climate(self.outdoor, self.rules) == "cool"
        now_cold = self.mode == "class" and (self.temp > 26 if cooling else self.temp < 20)
        was_cold = self.mode == "class" and (self.base_temp > 26 if cooling else self.base_temp < 20)
        target = setpoint(self.mode, surplus, self.hvac, self.outdoor)
        latched = bool(self.guard.evidence)
        reason = self.guard.check(t*60, self.hvac!="off", self.temp, self.rules,
                                  target=target, hvac=self.hvac)
        if self.guard.evidence and not latched:
            self.story.append((t, "stopped"))
        if self.restart:
            if self.guard.evidence:
                self.story.append((t, "restarted"))
            self.guard.restart()
            reason = None
        if reason:
            self.hvac, target = "off", None
        if self.guard.evidence:
            self.failures[t] = self.guard.evidence
        elif self.guard.start is not None and t-3 >= self.guard.start/60:
            # "Waiting for confirmation" starts once the room stops moving towards the target
            # for 3 minutes. The decision itself is taken over the full check period.
            sign = -1 if self.hvac == "cool" else 1
            flat = (self.temp - self.temp_log[t-3])*sign < 0.03
            if not flat:
                self.flat_since = None
            elif self.flat_since is None:
                self.flat_since = t-3
                self.story.append((t, "suspect"))
            if self.flat_since is not None:
                since = int(self.guard.start/60)
                self.tests[t] = dict(minutes=t-self.flat_since, since=since, decide=since+self.rules["minutes"],
                                     change=round((self.temp-self.temp_log[self.flat_since])*sign, 2))
        else:
            self.flat_since = None
        self.hvac_log.append(HVAC.index(self.hvac))
        baseline_mode = "cool" if cooling else "heat"
        resting = self.outdoor if self.window else self.resting
        self.temp, duty = thermal(self.temp, target, resting, self.hvac, self.fault, self.window, self.outside_rh)
        # Synthetic indoor relative humidity. A window speeds up air exchange.
        equilibrium = self.outside_rh if self.window else (
            0.7*self.outside_rh + 15 + 1.5*(self.outdoor-self.temp) + 3*(self.mode == "class"))
        self.indoor_rh += (equilibrium-self.indoor_rh)*(0.01, 0.09, 0.17)[self.window]
        if self.hvac == "cool" and not self.fault:
            self.indoor_rh -= 0.4*duty
        self.indoor_rh = min(100, max(0, self.indoor_rh))
        self.base_temp, base_duty = thermal(self.base_temp, (25 if cooling else 21) if self.base_on else None,
                                            resting, baseline_mode, self.fault, self.window, self.outside_rh)
        self.habit_temp, habit_duty = thermal(self.habit_temp, (25 if cooling else 21) if self.habit_on else None,
                                              resting, baseline_mode, self.fault, self.window, self.outside_rh)
        ac = 0 if not target else r["acKw"]*(0.05 + 0.95*duty)
        base_ac = 0 if not self.base_on else r["acKw"]*(0.05 + 0.95*base_duty)
        habit_ac = 0 if not self.habit_on else r["acKw"]*(0.05 + 0.95*habit_duty)
        habit_cold = self.mode == "class" and (self.habit_temp > 26 if cooling else self.habit_temp < 20)
        if climate(self.outdoor, self.rules) == "pause":
            reference = (self.mode != "idle" and not self.guard.evidence)
            ref_mode = ("heat" if self.weather_ref_temp < 22 else "cool") if self.mode!="manual" else self.hvac
            ref_target = (21 if ref_mode=="heat" else 25) if reference else None
            self.weather_ref_temp, ref_duty = thermal(self.weather_ref_temp, ref_target, resting,
                                                     ref_mode, self.fault, self.window, self.outside_rh)
            ref_kw = r["acKw"]*(0.05+0.95*ref_duty) if reference else 0
            self.weather_delta += (ref_kw-ac)/60
        kw = ac + self.light*r["lightKw"] + self.extra
        self.power_log.append(kw)
        self.energy += kw/60
        lights = self.base_light*r["lightKw"] + self.extra
        return kw, base_ac + lights, now_cold, was_cold, habit_ac + lights, habit_cold

    def view(self, minute, surplus):
        flags = self.flags[minute]
        mode = MODES[flags & 3]
        hvac = HVAC[self.hvac_log[minute]]
        failure = self.failures.get(minute)
        contacts = self.pane_log[minute]
        next_minute = min(minute+10, DAY-1)
        block = ("stalled" if failure else
                 "weather" if hvac=="off" and mode in ("prep","class") else None)
        return dict(id=self.room["id"], mode=mode, lesson=schedule_at(self.periods, minute)[1],
                    temp=round(self.temp_log[minute], 1), tempSource="simulated", humidity=self.rh_log[minute],
                    kw=round(self.power_log[minute], 3), kwSource="simulated",
                    ac=hvac!="off", light=bool(flags & 4), motion=bool(flags & 8),
                    hvac=hvac, windowOpen=bool(contacts & 3), block=block, failure=failure,
                    windows=[bool(contacts & 1), bool(contacts & 2)],
                    story=[dict(minute=at, kind=kind) for at, kind in self.story if at <= minute][-6:],
                    monitoring=self.tests.get(minute), nextTemp=round(self.temp_log[next_minute],1),
                    nextMinute=next_minute,
                    fault=bool(flags & 32), extra=round(self.extra_log[minute],3),
                    target=setpoint(mode, surplus, hvac, self.outdoor), idleSeconds=self.idle_log[minute]*60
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
        room = event["room"]
        change = by_time[t].setdefault(room, {})
        if kind in ("on", "off"):
            change["action"] = kind
        elif kind == "motion":
            change["motion"] = True
        elif kind in ("open", "close"):
            pane = integer(event.get("pane", 1), 1, 2)
            change.setdefault("panes", {})[pane-1] = kind == "open"
        elif kind in ("fault", "repaired"):
            change["fault"] = kind == "fault"
        elif kind == "load":
            change["extra"] = number(event.get("value"), 0, 1000)
        else:
            raise Problem("invalid")
    return by_time


class Simulation:
    def __init__(self, plan, day, weather, events, outdoor=12, humidity=55, clouds=None, cloud_start=555):
        self.day = integer(day, 1, 7)
        if weather not in ("sun", "cloud"):
            raise Problem("invalid")
        periods = intervals(plan, day)
        log = event_log(events, periods)
        self.outdoor = number(outdoor, -50, 60)
        self.humidity = number(humidity, 0, 100)
        self.clouds = (100 if weather == "cloud" else 0) if clouds is None else number(clouds, 0, 100)
        self.cloud_start = integer(cloud_start, 0, 1439)
        self.rules = plan.get("rules", DEFAULTS)
        self.traces = [Trace(r, periods[r["id"]], self.rules, outdoor, humidity, i % MISSED_EVERY == MISSED_EVERY-1)
                       for i, r in enumerate(plan["rooms"])]
        self.power = []
        self.chart = []
        kwh = grid = solar = cold = base_kwh = base_grid = base_cold = habit_kwh = habit_grid = habit_cold = 0
        for t in range(DAY):
            pv = generation(t, self.clouds, self.cloud_start)
            inputs = log.get(t, {})
            capacity = BASE_KW
            for trace in self.traces:
                capacity += trace.switch(t, inputs.get(trace.room["id"], {}))
            surplus = pv >= capacity
            load = baseline = habit = BASE_KW
            for trace in self.traces:
                kw, old_kw, minutes, old_minutes, habit_kw, habit_minutes = trace.evolve(t, surplus)
                load += kw
                baseline += old_kw
                habit += habit_kw
                cold += minutes
                base_cold += old_minutes
                habit_cold += habit_minutes
            kwh += load/60
            solar += pv/60
            grid += max(0, load-pv)/60
            base_grid += max(0, baseline-pv)/60
            base_kwh += baseline/60
            habit_kwh += habit/60
            habit_grid += max(0, habit-pv)/60
            self.power.append((pv, round(load, 3), surplus))
            if t % 15 == 0:
                self.chart.append([t, pv, round(load, 3), round(baseline, 3), round(habit, 3)])
        self.impact = dict(energy=round(kwh, 3), solar=round(solar, 3), grid=round(grid, 3),
                           cold=cold, baseEnergy=round(base_kwh, 3),
                           baseGrid=round(base_grid, 3), baseCold=base_cold,
                           habitEnergy=round(habit_kwh, 3), habitGrid=round(habit_grid, 3),
                           habitCold=habit_cold,
                           weatherDelta=round(sum(r.weather_delta for r in self.traces), 3),
                           rooms={r.room["id"]: round(r.energy, 3) for r in self.traces})

    def frame(self, minute):
        integer(minute, 0, DAY-1)
        pv, load, surplus = self.power[minute]
        return dict(day=self.day, minute=minute, solar=pv, load=load, base=BASE_KW,
                    cleaners=CLEANERS, missedEvery=MISSED_EVERY,
                    outdoor=self.outdoor, climate=climate(self.outdoor,self.rules),
                    humidity=self.humidity, clouds=self.clouds if minute >= self.cloud_start else 0,
                    cloudStart=self.cloud_start,
                    grid=round(max(0, load-pv), 3), chart=self.chart, impact=self.impact,
                    rooms=[trace.view(minute, surplus) for trace in self.traces])
