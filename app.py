"""Sunshift local UI, persistent schedule and optional MQTT control loop."""
import argparse
import json
import os
import sqlite3
import sys
import webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from database import ROOT, Store, Problem, integer
from engine import Simulation
from live import Bridge
from maintenance import Maintenance

PUBLIC = ROOT / "web"
MIME = {".css": "text/css", ".html": "text/html", ".js": "text/javascript",
        ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain"}
ASSETS = {"/" + p.name: p for p in PUBLIC.iterdir() if p.suffix in MIME}
ASSETS["/"] = ASSETS["/index.html"]


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"

    def __init__(self, port, store, handler=None):
        super().__init__(("127.0.0.1", port), handler or Handler)
        self.store = store
        self.desk = Maintenance(store)
        self.bridge = Bridge(store.read(), self.desk) if store.live else None
        self.client = None
        self.last_tick = -10
        self.cache_lock = Lock()
        self.command_lock = Lock()
        self.cached = self.reference = None
        self.key = None

    def simulate(self, data):
        if self.bridge:
            raise Problem("mode", 403)
        day, minute = integer(data.get("day"), 1, 7), integer(data.get("minute"), 0, 1439)
        weather, events = data.get("weather", "sun"), data.get("events", [])
        plan = self.store.read()
        if plan["revision"] != data.get("revision"):
            raise Problem("stale", 409)
        outdoor = data.get("outdoor", 12)
        humidity, clouds, cloud_start = data.get("humidity", 55), data.get("clouds"), data.get("cloudStart", 555)
        key = json.dumps([plan["revision"], day, weather, events, outdoor, humidity, clouds, cloud_start])
        with self.cache_lock:
            if self.key != key:
                self.cached = Simulation(plan, day, weather, events, outdoor, humidity, clouds, cloud_start)
                # The window that is open at start is only there to show the open-window check.
                # The Energy comparison is for the timetable as planned, so it leaves it out.
                planned = [e for e in events if not (isinstance(e, dict) and e.get("scripted"))]
                self.reference = self.cached if len(planned) == len(events) else Simulation(
                    plan, day, weather, planned, outdoor, humidity, clouds, cloud_start)
                self.key = key
            frame = self.cached.frame(minute)
            if self.reference is not self.cached:
                frame.update(impact=self.reference.impact, chart=self.reference.chart,
                             scripted=sorted({e["room"] for e in events if e.get("scripted")}))
            if data.get("preview") is not True:
                self.desk.simulation(frame, plan["rules"])
            return dict(revision=plan["revision"], tickets=self.desk.list(), **frame)

    def change(self, data):
        with self.command_lock:
            result = self.store.change(data)
            if self.bridge:
                self.bridge.configure(result)
                self.last_tick = -10
            return result

    def service_actions(self):
        if not self.client or monotonic() - self.last_tick < 1:
            return
        with self.command_lock:
            self.last_tick = monotonic()
            plan = self.store.read()
            if self.bridge.plan["revision"] != plan["revision"]:
                self.bridge.configure(plan)
            self.bridge.tick(self.client)
            if self.bridge.online:
                self.desk.publish(self.client)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[1]).startswith(("4", "5")):
            super().log_message(fmt, *args)

    def send(self, body, mime="application/json", status=200):
        if mime == "application/json":
            body = json.dumps(body, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime + ("; charset=utf-8" if mime.startswith("text") else ""))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store" if mime == "application/json" else "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        host = self.headers.get("Host", "")
        port = self.server.server_port
        entry = (self.command == "GET" and urlsplit(self.path).path in ("/", "/index.html")
                 and self.headers.get("Sec-Fetch-Mode") == "navigate")
        return (host in (f"127.0.0.1:{port}", f"localhost:{port}") and
                (entry or (self.headers.get("Origin", "http://"+host) == "http://"+host and
                           self.headers.get("Sec-Fetch-Site") != "cross-site")))

    def do_GET(self):
        if not self.allowed():
            return self.send({"error": "forbidden"}, status=403)
        path = urlsplit(self.path).path
        if path in ASSETS:
            file = ASSETS[path]
            return self.send(file.read_bytes(), MIME[file.suffix])
        if path == "/api/plan":
            return self.send(dict(live=self.server.store.live, **self.server.store.read()))
        if path == "/api/tickets":
            return self.send(self.server.desk.list())
        if path == "/api/live":
            bridge = self.server.bridge
            if not bridge:
                return self.send({"error": "mode"}, status=403)
            snapshot = bridge.snapshot
            if not snapshot:
                clock = datetime.now()
                snapshot = bridge.decide(monotonic(), clock.isoweekday(), clock.hour*60+clock.minute)
            return self.send(dict(snapshot, tickets=self.server.desk.list()))
        self.send({"error": "missing"}, status=404)

    def do_POST(self):
        if not self.allowed() or self.headers.get("X-Sunshift") != "1":
            return self.send({"error": "forbidden"}, status=403)
        try:
            if self.headers.get_content_type() != "application/json":
                raise Problem("invalid", 415)
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4_000_000:
                raise Problem("invalid", 413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise Problem("invalid")
            if self.path == "/api/plan":
                return self.send(dict(live=self.server.store.live, **self.server.change(data)))
            if self.path == "/api/tickets":
                return self.send(self.server.desk.change(data))
            if self.path == "/api/simulate":
                return self.send(self.server.simulate(data))
            if self.path == "/api/ideas" and hasattr(self.server, "preview"):
                return self.send(self.server.preview.add(data), status=201)
            raise Problem("missing", 404)
        except Problem as exc:
            self.send({"error": exc.code}, status=exc.status)
        except (TypeError, ValueError, RecursionError):
            self.send({"error": "invalid"}, status=400)
        except sqlite3.Error:
            self.send({"error": "database"}, status=503)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int)
    parser.add_argument("--db", type=Path)
    parser.add_argument("--mqtt", nargs="?", const="", metavar="INITIAL_CSV")
    args = parser.parse_args()
    live = args.mqtt is not None
    home = Path(os.getenv("LOCALAPPDATA") or Path.home()/".local"/"share") / "Sunshift"
    path = args.db or home / ("live.sqlite3" if live else "demo.sqlite3")
    store = Store(path, live, args.mqtt)
    try:
        server = LocalServer(args.port if args.port is not None else 8765, store)
    except OSError as exc:
        if args.port is not None or live or exc.errno not in (48, 98, 10048):
            raise
        server = LocalServer(0, store)
    with server:
        if live:
            server.client = server.bridge.run()
        url = f"http://127.0.0.1:{server.server_port}"
        print(f"Sunshift {'MQTT' if live else 'Demo'}   {url}", flush=True)
        print(f"SQLite: {store.path}", flush=True)
        if args.open or (getattr(sys, "frozen", False) and args.port is None):
            webbrowser.open(url)
        try:
            server.serve_forever(poll_interval=0.25)
        except KeyboardInterrupt:
            pass
        finally:
            if server.client:
                server.client.disconnect()
                server.client.loop_stop()


if __name__ == "__main__":
    main()
