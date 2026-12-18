"""Optional local MQTT bridge. Measurements, estimates and commands remain distinct."""
import json
import os
from datetime import datetime
from threading import Lock
from time import monotonic

from engine import Control, intervals, schedule_at, setpoint
from policy import DEFAULTS, HeatGuard, climate, direction, power_issue


def valid(value, upper):
    return type(value) in (int, float) and 0 <= value <= upper


class Bridge:
    def __init__(self, plan, desk=None):
        self.desk = desk
        self.lock = Lock()
        self.samples = {}
        self.controls = {}
        self.edges = {}
        self.last_motion = {}
        self.reported = {}
        self.buttons = {}
        self.requested = {}
        self.guards = {}
        self.windows = {}
        self.panes = {}
        self.meters = {}
        self.weather = None
        self.ambient = {}
        self.online = False
        self.snapshot = None
        self.configure(plan)

    def configure(self, plan):
        with self.lock:
            self.plan = plan
            self.rules = plan.get("rules",DEFAULTS)
            self.snapshot = None
            self.rooms = {r["id"]: r for r in plan["rooms"]}
            for mapping in (self.samples, self.controls, self.edges, self.last_motion,
                            self.reported, self.requested, self.buttons, self.windows,
                            self.guards, self.meters, self.panes):
                for key in list(mapping):
                    if key != "power" and key not in self.rooms:
                        del mapping[key]

    def receive(self, topic, payload, now):
        if len(payload) > 1024:
            return
        try:
            data = json.loads(payload)
        except (ValueError, TypeError, RecursionError):
            return
        if not isinstance(data, dict):
            return
        with self.lock:
            if topic in ("sunshift/power", "sunshift/weather"):
                outside = data.get("outdoor")
                if type(outside) in (float,int) and -50 <= outside <= 60:
                    self.weather = (now,outside)
                for key in ("humidity", "clouds"):
                    if valid(data.get(key), 100):
                        self.ambient[key] = (now, data[key])
                if topic == "sunshift/weather":
                    return
            if topic == "sunshift/power":
                if valid(data.get("solar"), 100000) and valid(data.get("base"), 100000):
                    self.samples["power"] = (now, data)
                return
            code = topic.split("/")[-1]
            if code not in self.rooms or topic not in ("sunshift/sensor/"+code, "sunshift/meter/"+code):
                return
            if valid(data.get("powerKw"), 1000):
                self.meters[code] = (now, data["powerKw"])
                # Capture transient peaks even between two control-loop ticks.
                if self.desk:
                    clock = datetime.now()
                    minute = clock.hour*60+clock.minute
                    issue = power_issue(data["powerKw"],minute,self.rules)
                    self.desk.observe([(code,"power",issue)],clock.isoweekday(),minute)
            if topic.startswith("sunshift/meter/"):
                return
            panes = data.get("windows")
            if isinstance(panes, list) and len(panes) == 2 and all(type(x) is bool for x in panes):
                self.panes[code] = (now, panes)
                self.windows[code] = (now, any(panes) or data.get("windowOpen") is True)
            elif type(data.get("windowOpen")) is bool:
                self.panes.pop(code, None)
                self.windows[code] = (now,data["windowOpen"])
            if not valid(data.get("remoteTemp", data.get("temp")), 60):
                return
            if type(data.get("motion")) is not bool:
                return
            if any(k in data and type(data[k]) is not bool for k in ("acOn", "lightOn")):
                return
            if "powerKw" in data and not valid(data["powerKw"], 1000):
                return
            if "manual" in data and data["manual"] not in ("on", "off"):
                return
            if not valid(data.get("motionAgeMs", 0), 10000):
                return
            if data["motion"]:
                self.last_motion[code] = now - data.get("motionAgeMs", 0)/1000
            # Explicit button reports or a physical OFF -> ON transition. A level
            # that stays high after an OFF command must not restart the timer.
            if "manual" in data and data["manual"] != self.buttons.get(code):
                self.edges[code] = (now, data["manual"])
            elif "acOn" in data and data["acOn"] != self.reported.get(code):
                if data["acOn"] and not self.requested.get(code, False):
                    self.edges[code] = (now, "on")
                elif not data["acOn"] and self.reported.get(code):
                    self.edges[code] = (now, "off")
            if "acOn" in data:
                self.reported[code] = data["acOn"]
            self.buttons[code] = data.get("manual")
            self.samples[code] = (now, data)

    def reset(self):
        with self.lock:
            self.online = False
            for mapping in (self.samples, self.edges, self.last_motion, self.controls,
                            self.requested, self.reported, self.buttons, self.meters):
                mapping.clear()
            self.weather = None
            self.ambient.clear()
            for guard in self.guards.values():
                guard.start = None
            if self.desk:
                self.desk.pending = None
            self.snapshot = None

    def decide(self, now, day, minute):
        with self.lock:
            periods = intervals(self.plan, day)
            fresh = {k: v for k, (stamp, v) in self.samples.items() if 0 <= now-stamp < 20}
            power = fresh.pop("power", None)
            outside = self.weather[1] if self.weather and now-self.weather[0]<120 else None
            capacity = power["base"] if power else 0
            state = []
            for code, room in self.rooms.items():
                scheduled, lesson = schedule_at(periods[code], minute)
                window_at, window = self.windows.get(code, (0, None))
                pane_at, panes = self.panes.get(code, (0, None))
                if now-pane_at >= 20:
                    panes = None
                if window is False and now-window_at >= 20:
                    window = None
                meter_at, kw = self.meters.get(code, (0, None))
                if now-meter_at >= 20:
                    kw = None
                if code not in fresh:
                    self.edges.pop(code, None)
                    self.controls.pop(code, None)
                    self.last_motion.pop(code, None)
                    state.append(dict(id=code, mode=scheduled, lesson=lesson, online=False,
                                      temp=None, kw=kw, kwSource="meter" if kw is not None else None,
                                      ac=None, light=None, motion=None, windowOpen=window, windows=panes,
                                      hvac="off", block="window" if window else None,
                                      target=None, idleSeconds=None))
                    continue
                data = fresh[code]
                ctl = self.controls.setdefault(code, Control())
                stamp, event = self.edges.pop(code, (now, None))
                if event is not None:
                    ctl.step(stamp, scheduled, event)
                motion = self.last_motion.get(code)
                mode = ctl.step(now, scheduled, motion_at=motion)
                temp = data.get("remoteTemp", data.get("temp"))
                hvac = direction(mode,outside,temp,self.rules)
                ac = hvac != "off" and not window
                light = ctl.light(now, mode)
                measured = kw is not None
                if not measured and "acOn" in data and "lightOn" in data:
                    kw = room["acKw"]*data["acOn"] + room["lightKw"]*data["lightOn"]
                capacity += max(kw or 0, room["acKw"]*ac + room["lightKw"]*light)
                state.append(dict(id=code, mode=mode, lesson=lesson, online=True,
                                  temp=temp, windowOpen=window, windows=panes, hvac=hvac,
                                  humidity=data.get("humidity") if valid(data.get("humidity"),100) else None,
                                  tempSource="remote" if "remoteTemp" in data else "sensor",
                                  kw=kw, kwSource="meter" if measured else "estimate" if kw is not None else None,
                                  ac=data.get("acOn"), light=data.get("lightOn"), motion=data["motion"],
                                  requestedAc=ac, requestedLight=light,
                                  idleSeconds=ctl.idle_seconds(now), age=int(now-self.samples[code][0])))
            enough = bool(power and len(fresh) == len(self.rooms) and power["solar"] >= capacity)
            issues = []
            for r in state:
                if r["online"]:
                    code = r["id"]
                    target = setpoint(r["mode"], enough, r["hvac"], outside)
                    guard = self.guards.setdefault(code, HeatGuard())
                    reason = guard.check(self.samples[code][0], r["hvac"] != "off",
                                         r["windowOpen"], r["temp"], self.rules,
                                         source=r["tempSource"], measured_on=r["ac"],
                                         max_gap=20, target=target, hvac=r["hvac"])
                    if not reason and r["mode"] in ("prep","class") and r["hvac"]=="off":
                        reason = "weather"
                    if reason:
                        r.update(hvac="off",requestedAc=False)
                    r.update(block=reason, failure=guard.evidence, target=None if reason else target)
                    self.requested[code] = r["requestedAc"]
                    issues.append((code, "heating", guard.evidence))
                if r.get("kwSource")=="meter":
                    issues.append((r["id"], "power", power_issue(r["kw"],minute,self.rules)))
            if self.desk:
                self.desk.observe(issues,day,minute)
            load = grid = None
            if power and all(r["kw"] is not None for r in state):
                load = round(power["base"] + sum(r["kw"] for r in state), 3)
                grid = round(max(0, load-power["solar"]), 3)
            ambient = {key: value for key, (at, value) in self.ambient.items() if now-at < 120}
            self.snapshot = dict(day=day, minute=minute, rooms=state, online=self.online,
                                 humidity=ambient.get("humidity"), clouds=ambient.get("clouds"),
                                 outdoor=outside, climate=climate(outside,self.rules),
                                 revision=self.plan["revision"], load=load, grid=grid,
                                 base=power["base"] if power else None,
                                 solar=power["solar"] if power else None)
            return self.snapshot

    def run(self):
        import paho.mqtt.client as mqtt
        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        client.username_pw_set(os.environ["MQTT_USER"], os.environ["MQTT_PASSWORD"])
        if os.getenv("MQTT_CA"):
            client.tls_set(os.environ["MQTT_CA"])

        def connect(c, userdata, flags, reason, properties):
            self.online = not reason.is_failure
            if self.online:
                c.subscribe([("sunshift/power", 0), ("sunshift/sensor/+", 0),
                             ("sunshift/meter/+", 0), ("sunshift/weather", 0)])

        def disconnect(*args):
            self.reset()

        def message(c, userdata, msg):
            if not msg.retain:
                self.receive(msg.topic, msg.payload, monotonic())

        client.on_connect, client.on_disconnect, client.on_message = connect, disconnect, message
        client.connect_async(os.environ["MQTT_HOST"], int(os.getenv("MQTT_PORT", "1883")), 15)
        client.loop_start()
        return client

    def tick(self, client):
        clock = datetime.now()
        view = self.decide(monotonic(), clock.isoweekday(), clock.hour*60 + clock.minute)
        for r in view["rooms"]:
            if self.online and r["online"]:
                client.publish("sunshift/cmd/"+r["id"], json.dumps({
                    "heat": r["hvac"]=="heat", "cool": r["hvac"]=="cool",
                    "ac": r["requestedAc"], "hvac": r["hvac"], "light": r["requestedLight"],
                    "class": r["mode"] == "class", "target": r["target"]
                }), qos=0, retain=False)
