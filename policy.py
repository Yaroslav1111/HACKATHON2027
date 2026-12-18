"""Room-level safety conditions. Power is measured in kW; temperatures are in °C."""
from dataclasses import dataclass

DEFAULTS = dict(limit=5, nightStart=1320, nightEnd=360, nightLimit=0, minutes=30, gain=0.3,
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
class TemperatureGuard:
    """Stops the AC when the room temperature does not move towards the target.

    Rooms have no window sensors. A flat temperature while the AC runs is how Sunshift
    notices an open window (or a weak AC). The stop is latched: only a person pressing the
    AC button restarts it. After that restart the AC runs normally until the session ends
    (the class is over or the manual timer expires), so a deliberate restart is not overruled.
    """
    start: float | None = None
    initial: float | None = None
    source: str | None = None
    evidence: dict | None = None
    last_sample: float | None = None
    direction: str | None = None
    trusted: bool = False

    def restart(self):
        """A person pressed the AC button."""
        self.start = self.evidence = None
        self.trusted = True

    def progress(self, temperature):
        """Minutes watched and change towards the target so far, or None when not watching."""
        if self.start is None or self.last_sample is None:
            return None
        sign = -1 if self.direction == "cool" else 1
        return (self.last_sample-self.start)/60, (temperature-self.initial)*sign

    def check(self, now, enabled, temperature, rules, *,
              source="simulated", measured_on=None, max_gap=65, target=21, hvac="heat"):
        if self.evidence:
            return "stalled"
        if not enabled:
            # The AC session ended. The next session is watched again.
            self.start, self.trusted = None, False
            return None
        if self.trusted:
            return None
        if self.direction != hvac:
            self.start = None
        self.direction = hvac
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
            change = (temperature - self.initial)*sign
            if change + 1e-8 < rules["gain"]:
                self.evidence = dict(initial=self.initial, final=temperature, gain=round(change, 3),
                                     seconds=round(seconds), minimum=rules["gain"], source=source,
                                     hvac=hvac, since=self.start, at=now)
                return "stalled"
            self.start, self.initial = now, temperature
        return None
