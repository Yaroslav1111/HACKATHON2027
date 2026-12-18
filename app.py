import json
import argparse
import sys
import csv
import re
import webbrowser
from datetime import datetime
from time import monotonic
from engine import simulate
from live import Bridge
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).parent


def timetable():
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "schedule.sql").read_text())
    rooms = [dict(id=name, temp=temp, lessons=db.execute(
        "SELECT start, finish FROM lessons WHERE room=? ORDER BY start", (name,)
    ).fetchall()) for name, temp in db.execute("SELECT * FROM rooms ORDER BY id")]
    db.close()
    return rooms


def weekly(path):
    result = {}
    with open(path, encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            room = row["room"]
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,32}", room) or room == "power":
                raise ValueError("Invalid room ID")
            days = result.setdefault(room, [[] for _ in range(7)])
            day = int(row["weekday"])
            a, b = [datetime.strptime(row[k], "%H:%M") for k in ("start", "end")]
            if not 1 <= day <= 7 or a >= b:
                raise ValueError("Invalid weekday or interval")
            days[day-1].append((a.hour*60+a.minute-540, b.hour*60+b.minute-540))
    if not result:
        raise ValueError("Empty schedule")
    return result


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/rooms":
            body, mime = json.dumps(timetable()).encode(), "application/json"
        elif path == "/simulate":
            query = parse_qs(urlsplit(self.path).query)
            solar = query.get("solar", ["10"])[0]
            if solar not in ("2", "10"):
                return self.send_error(400)
            args = (timetable(), int(solar), query.get("motion", []))
            body = json.dumps(dict(run=simulate(*args), base=simulate(*args, smart=False)[-1])).encode()
            mime = "application/json"
        elif path == "/live":
            bridge = self.server.bridge
            body = json.dumps(dict(enabled=bool(bridge), online=bool(bridge and bridge.online),
                                   **(bridge.snapshot if bridge else {}))).encode()
            mime = "application/json"
        elif path == "/":
            body = (ROOT / "index.html").read_bytes()
            mime = "text/html"
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--mqtt", metavar="WEEKLY_CSV")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.bridge = None
    if args.mqtt:
        week = weekly(args.mqtt)
        bridge = server.bridge = Bridge({k: [] for k in week})
        client = bridge.run()
        next_tick = 0
        def update():
            global next_tick
            if monotonic() < next_tick:
                return
            next_tick = monotonic() + 3
            day = datetime.now().weekday()
            bridge.rooms = {k: days[day] for k, days in week.items()}
            bridge.tick(client)
        server.service_actions = update
    url = f"http://127.0.0.1:{args.port}"
    print(url, flush=True)
    if args.open or (getattr(sys, "frozen", False) and "--port" not in sys.argv):
        webbrowser.open(url)
    try:
        server.serve_forever(poll_interval=1)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if args.mqtt:
            client.disconnect()
            client.loop_stop()
