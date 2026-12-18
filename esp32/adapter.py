"""Small newline-delimited serial protocol for an optional external gateway."""
import json
import time


class Adapter:
    def __init__(self, uart):
        self.uart = uart
        self.buffer = b""
        self.skip = False
        self.values = {}

    def command(self, ac, light, target, hvac=None):
        # Desired state only. Never use it as a measured response.
        request = {"ac": ac, "light": light, "target": target, "leaseMs": 10000,
                   "hvac": hvac or ("heat" if ac else "off")}
        self.uart.write((json.dumps(request) + "\n").encode())

    def poll(self, now):
        chunk = self.uart.read(512)
        if not chunk:
            return
        parts = (self.buffer + chunk).split(b"\n")
        self.buffer = parts.pop()
        for line in parts:
            if self.skip:
                self.skip = False
                continue
            if not line or len(line) > 384:
                continue
            try:
                fields = json.loads(line.decode())
            except (ValueError, UnicodeError):
                continue
            if not isinstance(fields, dict):
                continue
            for key in ("remoteTemp", "humidity", "acOn", "lightOn", "powerKw", "manual", "windowOpen"):
                if key not in fields:
                    continue
                val = fields[key]
                if key == "manual":
                    ok = val in ("on", "off")
                elif key in ("acOn", "lightOn", "windowOpen"):
                    ok = type(val) is bool
                else:
                    maximum = 60 if key == "remoteTemp" else 100 if key == "humidity" else 1000
                    ok = type(val) in (float, int) and 0 <= val <= maximum
                if ok:
                    self.values[key] = (now, val)
        if len(self.buffer) > 384:
            self.buffer = b""
            self.skip = True

    def telemetry(self, now):
        report = {}
        for key in list(self.values):
            then, value = self.values[key]
            if time.ticks_diff(now, then) >= 6000:
                del self.values[key]
                continue
            report[key] = value
            if key == "manual":
                del self.values[key]
        return report
