"""ESP32 MicroPython bench node. Outputs are logic requests only."""
import json
import time
import network
import dht
from machine import Pin, WDT, UART
from umqtt.simple import MQTTClient
import config as cfg
from adapter import Adapter

heat = Pin(25, Pin.OUT, value=0)
cool = Pin(32, Pin.OUT, value=0)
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
adapter = None
if getattr(cfg, "USE_UART", False):
    adapter = Adapter(UART(2, baudrate=cfg.UART_BAUD, rx=cfg.UART_RX, tx=cfg.UART_TX, timeout=0))


def release():
    global last
    last = None
    heat.off()
    cool.off()
    light.off()
    if adapter:
        adapter.command(False, False, None)


def apply(topic, raw):
    global last
    msg = json.loads(raw)
    if topic != command or not all(type(msg.get(k)) is bool for k in ("heat", "light")):
        return
    hvac = msg.get("hvac", "heat" if msg["heat"] else "off")
    if hvac not in ("heat", "cool"):
        hvac = "off"
    if hvac != "heat":
        heat.off()
    if hvac != "cool":
        cool.off()
    if hvac == "heat":
        heat.on()
    if hvac == "cool":
        cool.on()
    light.value(int(msg["light"]))
    if adapter:
        adapter.command(hvac != "off", msg["light"], msg.get("target") if hvac != "off" else None, hvac)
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
        motion_at = None
        while True:
            now = time.ticks_ms()
            if adapter:
                adapter.poll(now)
            if pir.value():
                motion_at = now
            if sent is None or time.ticks_diff(now, sent) >= 3000:
                report = adapter.telemetry(now) if adapter else {}
                if "remoteTemp" not in report:
                    sensor.measure()
                    report["temp"] = sensor.temperature()
                    report["humidity"] = sensor.humidity()
                report["motion"] = motion_at is not None
                if motion_at is not None:
                    report["motionAgeMs"] = max(0, time.ticks_diff(time.ticks_ms(), motion_at))
                client.publish(telemetry, json.dumps(report).encode())
                sent = now
                motion_at = None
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
