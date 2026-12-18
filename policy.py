"""Room-level safety conditions. Power is measured in kW; temperatures are in °C."""
from dataclasses import dataclass

DEFAULTS = dict(limit=5, nightStart=1320, nightEnd=360, nightLimit=0, minutes=15, gain=0.3,
                heatBelow=20, coolAt=28)


def climate(outdoor, rules):
    if outdoor is None:
        return "unknown"
    if outdoor < rules["heatBelow"]:
        return "heat"
    if outdoor >= rules["coolAt"]:
        return "cool"
    return "pause"


def direction(mode, outdoor, temp, rules):
    if mode == "idle":
        return "off"
    branch = climate(outdoor, rules)
    if branch == "unknown":
        branch = climate(temp, rules)
    if branch == "pause":
        if mode == "manual":
            return "heat" if temp < 22 else "cool"
        return "off"
    return branch


def nighttime(t, rules):
    start, end = rules["nightStart"], rules["nightEnd"]
    return start <= t < end if start < end else t >= start or t < end


def power_issue(kw, minute, rules):
    high = kw > rules["limit"]
    night = nighttime(minute, rules) and kw > rules["nightLimit"]
    if not (high or night):
        return None
    return dict(kw=kw, peak=kw, high=high, night=night, limit=rules["limit"],
                nightLimit=rules["nightLimit"], nightStart=rules["nightStart"], nightEnd=rules["nightEnd"])


@dataclass
class HeatGuard:
    start: float | None = None
    initial: float | None = None
    source: str | None = None
    evidence: dict | None = None
    last_sample: float | None = None
    direction: str | None = None

    def check(self, now, enabled, window, temperature, rules, *,
              source="simulated", measured_on=None, retry=False, max_gap=65, target=21, hvac="heat"):
        """Cut heat on a positive contact. A flat temperature is never proof of an open window."""
        if window or not enabled or retry or self.direction != hvac:
            self.start = self.evidence = None
        self.direction = hvac
        if window:
            return "window"
        if not enabled:
            return None
        if self.evidence:
            return "stalled"
        # Never count disconnected time, a sensor change or time at the setpoint.
        if self.last_sample is not None and now-self.last_sample > max_gap:
            self.start = None
        self.last_sample = now
        sign = -1 if hvac == "cool" else 1
        if measured_on is False or (target - temperature)*sign < 1:
            self.start = None
            return None
        if self.start is None or source != self.source:
            self.start, self.initial, self.source = now, temperature, source
            return None
        seconds = now - self.start
        if seconds >= rules["minutes"] * 60:
            rise = (temperature - self.initial)*sign
            if rise + 1e-8 < rules["gain"]:
                self.evidence = dict(initial=self.initial, final=temperature, gain=round(rise, 3),
                                     seconds=round(seconds), minimum=rules["gain"], source=source, hvac=hvac)
                return "stalled"
            self.start, self.initial = now, temperature
        return None
