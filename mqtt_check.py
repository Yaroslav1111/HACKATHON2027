"""Run against a disposable loopback broker only."""
import json
import os
import time
from threading import Event
import paho.mqtt.client as mqtt
from live import Bridge

os.environ.update(MQTT_HOST="127.0.0.1", MQTT_PORT="18885",
                  MQTT_USER="test", MQTT_PASSWORD="local-only")
bridge = Bridge({"T1": [(10, 30)]})
server = bridge.run()
received = Event()
device = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
device.username_pw_set("test", "local-only")


def reply(client, userdata, msg):
    if json.loads(msg.payload) == {"heat": True, "light": False, "class": False}:
        received.set()


device.on_message = reply
device.connect("127.0.0.1", 18885)
device.loop_start()
try:
    device.subscribe("sunshift/cmd/T1")
    for _ in range(30):
        device.publish("sunshift/sensor/T1", '{"temp":18,"motion":false}')
        device.publish("sunshift/power", '{"solar":10,"base":2}')
        time.sleep(0.1)
        if bridge.decide(time.monotonic(), 0) and bridge.heat["T1"]:
            break
    else:
        raise RuntimeError("Missing solar preheat")
    # Force the same pre-class interval regardless of the test computer's clock.
    from unittest.mock import patch
    with patch("live.datetime") as dt:
        dt.now.return_value.hour = 9
        dt.now.return_value.minute = 0
        bridge.tick(server)
    if not received.wait(3):
        raise RuntimeError("No command received")
    print("MQTT round trip passed")
finally:
    for c in (device, server):
        c.disconnect()
        c.loop_stop()
