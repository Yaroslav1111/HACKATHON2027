"""MQTT bridge. Never connects in demo mode."""
import json
import math
import os
from datetime import datetime
from threading import Lock
from time import monotonic

from engine import allocate


class Bridge:
    def __init__(self, rooms):
        self.rooms = rooms
        self.samples = {}
        self.lock = Lock()
        self.heat = {}
        self.online = False
        self.snapshot = {}

    def receive(self, topic, payload, now):
        if len(payload) > 1024:
            return
        try:
            data = json.loads(payload)
            if topic == "sunshift/power":
                name, keys = "power", ("solar", "base")
            else:
                name = topic.split("/")[-1]
                if topic != "sunshift/sensor/"+name or name not in self.rooms:
                    return
                if type(data["motion"]) is not bool:
                    return
                keys = ("temp",)
            if not all(type(data[k]) in (int, float) and math.isfinite(data[k])
                       and 0 <= data[k] <= (50 if k == "temp" else 100000) for k in keys):
                return
            with self.lock:
                self.samples[name] = (now, data)
        except (ValueError, KeyError, TypeError, OverflowError):
            return

    def decide(self, now, minute):
        with self.lock:
            fresh = {k: v for k, (stamp, v) in self.samples.items() if now-stamp < 20}
        power = fresh.pop("power", None)
        # Without a complete building snapshot, only occupied rooms may heat.
        solar = power["solar"] if power and len(fresh) == len(self.rooms) else 0
        state = [dict(id=k, lessons=self.rooms[k], temp=v["temp"],
                      motion=v["motion"], heat=self.heat.get(k, False))
                 for k, v in fresh.items()]
        allocate(state, minute, solar, power["base"] if power else 0)
        self.heat = {r["id"]: r["heat"] for r in state}
        self.snapshot = dict(power=power, rooms=state, expected=list(self.rooms),
                             solarBudget=solar)
        return state

    def run(self):
        import paho.mqtt.client as mqtt
        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        client.username_pw_set(os.environ["MQTT_USER"], os.environ["MQTT_PASSWORD"])
        if os.getenv("MQTT_CA"):
            client.tls_set(os.environ["MQTT_CA"])

        def connect(c, userdata, flags, reason, properties):
            self.online = not reason.is_failure
            if self.online:
                c.subscribe([("sunshift/power", 0), ("sunshift/sensor/+", 0)])

        def disconnect(*args):
            self.online = False
            with self.lock:
                self.samples.clear()

        def message(c, userdata, msg):
            if not msg.retain:
                self.receive(msg.topic, msg.payload, monotonic())

        client.on_connect, client.on_disconnect, client.on_message = connect, disconnect, message
        host = os.environ["MQTT_HOST"]
        port = int(os.getenv("MQTT_PORT", "1883"))
        client.connect_async(host, port, 15)
        client.loop_start()
        return client

    def tick(self, client):
        clock = datetime.now()
        minute = clock.hour*60 + clock.minute - 540
        for r in self.decide(monotonic(), minute):
            if self.online:
                client.publish("sunshift/cmd/"+r["id"], json.dumps({
                    "heat": r["heat"], "light": r["light"], "class": r["active"]
                }), qos=0, retain=False)
