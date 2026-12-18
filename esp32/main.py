"""ESP32 MicroPython bench node. Outputs are logic requests only."""
import json
import time
import network
import dht
from machine import Pin, WDT
from umqtt.simple import MQTTClient
import config as cfg

heat = Pin(25, Pin.OUT, value=0)
light = Pin(26, Pin.OUT, value=0)
pir = Pin(27, Pin.IN, Pin.PULL_DOWN)
sensor = dht.DHT22(Pin(4))
wifi = network.WLAN(network.STA_IF)
wifi.active(True)
watchdog = WDT(timeout=15000)
command = ("sunshift/cmd/" + cfg.ROOM).encode()
telemetry = ("sunshift/sensor/" + cfg.ROOM).encode()
last = None
motion_at = None
client = None


def release():
    global last
    last = None
    heat.off()
    light.off()


def apply(topic, raw):
    global last
    msg = json.loads(raw)
    if topic != command or not all(type(msg.get(k)) is bool for k in ("heat", "light")):
        return
    heat.value(int(msg["heat"]))
    light.value(int(msg["light"]))
    last = time.ticks_ms()


while True:
    try:
        release()
        if not wifi.isconnected():
            wifi.connect(cfg.SSID, cfg.WIFI_PASSWORD)
            for _ in range(40):
                if wifi.isconnected():
                    break
                time.sleep_ms(250)
                watchdog.feed()
            if not wifi.isconnected():
                raise OSError("Wi-Fi timeout")
        client = MQTTClient(("esp-" + cfg.ROOM).encode(), cfg.BROKER, port=cfg.PORT,
                            user=cfg.USER.encode(), password=cfg.PASSWORD.encode(), keepalive=30)
        client.set_callback(apply)
        client.connect()
        client.subscribe(command)
        sent = None
        while True:
            now = time.ticks_ms()
            if pir.value():
                motion_at = now
            if motion_at is not None and time.ticks_diff(now, motion_at) >= 60000:
                motion_at = None
            if sent is None or time.ticks_diff(now, sent) >= 5000:
                sensor.measure()
                client.publish(telemetry, json.dumps({
                    "temp": sensor.temperature(), "motion": motion_at is not None
                }).encode())
                sent = now
            client.check_msg()
            if last is not None and time.ticks_diff(time.ticks_ms(), last) > 10000:
                release()
            watchdog.feed()
            time.sleep_ms(100)
    except Exception as error:
        release()
        print(error)
        try:
            client.disconnect()
        except Exception:
            pass
        watchdog.feed()
        time.sleep(2)
