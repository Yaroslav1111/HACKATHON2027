"""Test the UI's real API and MQTT path with a disposable local broker and database."""
from datetime import datetime
import http.client
import json
import os
import sys
from pathlib import Path
from queue import Queue, Empty
import tempfile
import threading
import time
from unittest.mock import patch

import paho.mqtt.client as mqtt

from app import LocalServer, Store


def run():
    os.environ.update(MQTT_HOST="127.0.0.1", MQTT_PORT=os.getenv("TEST_MQTT_PORT", "18885"),
                      MQTT_USER="test", MQTT_PASSWORD="local-only")
    os.environ.pop("MQTT_CA", None)
    with tempfile.TemporaryDirectory() as location, patch("live.datetime") as clock:
        clock.now.return_value = datetime(2026, 12, 18, 9, 15)
        store = Store(Path(location)/"lab.sqlite3", live=True)
        store.change(dict(revision=1, op="addRoom", item=dict(
            id="T1", building="T", floor=1, acKw=1.5, lightKw=0.1, temp=18)))
        with LocalServer(0, store) as server:
            replies = Queue()
            notifications = Queue()
            device = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
            device.username_pw_set("test", "local-only")
            def handle_message(c, userdata, msg):
                channel = replies if msg.topic == "sunshift/cmd/T1" else notifications
                channel.put(json.loads(msg.payload))
            device.on_message = handle_message
            server.client = server.bridge.run()
            device.connect("127.0.0.1", int(os.environ["MQTT_PORT"]))
            device.loop_start()
            device.subscribe("sunshift/cmd/T1")
            device.subscribe("sunshift/maintenance/tickets", 1)
            thread = threading.Thread(target=server.serve_forever, args=(0.05,), daemon=True)
            thread.start()

            def api(route, data=None):
                with_connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                try:
                    headers = {"X-Sunshift": "1", "Content-Type": "application/json"}
                    with_connection.request("POST" if data else "GET", "/api/"+route,
                                            json.dumps(data) if data else None, headers)
                    result = with_connection.getresponse()
                    body = json.loads(result.read())
                    assert result.status == 200, body
                    return body
                finally:
                    with_connection.close()

            def exchange(expected, outside=12, **extra):
                reading = dict(temp=17.2, remoteTemp=19.7, powerKw=0.62, motion=False,
                               acOn=False, lightOn=False)
                reading.update(extra)
                for _ in range(45):
                    device.publish("sunshift/power", json.dumps(dict(solar=10,base=2,outdoor=outside)))
                    device.publish("sunshift/sensor/T1", json.dumps(reading))
                    try:
                        response = replies.get(timeout=0.15)
                    except Empty:
                        continue
                    if response == expected:
                        return api("live")
                raise RuntimeError(f"Expected {expected}, got {api('live')}")

            try:
                off = {"heat": False, "light": False, "class": False, "target": None,
                       "cool": False, "ac": False, "hvac": "off"}
                prep = dict(off, heat=True, ac=True, hvac="heat", target=22)
                occupied = dict(prep, light=True, target=21, **{"class": True})
                snapshot = exchange(off)
                room = snapshot["rooms"][0]
                assert snapshot["load"] == 2.62 and room["temp"] == 19.7
                assert room["kwSource"] == "meter" and room["tempSource"] == "remote"
                lesson = dict(title="Test", day=5, start=585, end=630, room="T1")
                updated = api("plan", dict(op="addLesson", revision=2, item=lesson))
                assert updated["revision"] == 3
                prepared = exchange(prep)
                assert not prepared["rooms"][0]["ac"] and prepared["rooms"][0]["requestedAc"]
                assert exchange(off, windowOpen=True)["rooms"][0]["block"] == "window"
                pair = exchange(off, windows=[True, True])["rooms"][0]
                assert pair["windows"] == [True, True]
                assert not exchange(off, windows=[False, True])["rooms"][0]["requestedAc"]
                assert exchange(prep, windows=[False, False])["rooms"][0]["requestedAc"]
                exchange(prep, windowOpen=False)
                assert exchange(off, outside=25)["rooms"][0]["block"] == "weather"
                exchange(dict(off, cool=True, ac=True, hvac="cool", target=24), outside=29)
                exchange(prep, outside=12)
                device.publish("sunshift/meter/T1", '{"powerKw":5.8}')
                device.publish("sunshift/meter/T1", '{"powerKw":0.62}')
                alarm = notifications.get(timeout=5)
                assert alarm["event"] == "created" and alarm["evidence"]["high"]
                assert len(api("tickets")) == 1
                print("PASS window lockout, climate pause, cooling and immediate transient peak notification")
                clock.now.return_value = datetime(2026, 12, 18, 9, 45)
                exchange(occupied, acOn=True)
                clock.now.return_value = datetime(2026, 12, 18, 10, 30)
                exchange(off, acOn=True)
                exchange(dict(off, light=True), motion=True)
                exchange(dict(prep, light=True, target=21), acOn=True, manual="on")
                print("PASS MQTT, live API, meter, remote, edit, preheat, class, end, PIR and manual")
                if os.environ.get("TEST_LIVE_UI"):
                    print(f"http://127.0.0.1:{server.server_port}", flush=True)
                    done = threading.Event()
                    def finish():
                        sys.stdin.readline()
                        done.set()
                    threading.Thread(target=finish, daemon=True).start()
                    start = time.monotonic()
                    while time.monotonic()-start < 30 and not done.is_set():
                        device.publish("sunshift/sensor/T1", json.dumps(
                            dict(remoteTemp=20.2, powerKw=0.62, motion=True, acOn=True, lightOn=True,
                                 humidity=49, windows=[False, False])))
                        device.publish("sunshift/power", '{"solar":10,"base":2,"outdoor":12,"humidity":65}')
                        time.sleep(1)
            finally:
                server.shutdown()
                thread.join()
                for client in (device, server.client):
                    client.disconnect()
                    client.loop_stop()


if __name__ == "__main__":
    run()
