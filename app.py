import json
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).parent


def timetable():
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "schedule.sql").read_text())
    rooms = [dict(id=name, temp=temp, lessons=db.execute(
        "SELECT start, finish FROM lessons WHERE room=? ORDER BY start", (name,)
    ).fetchall()) for name, temp in db.execute("SELECT * FROM rooms ORDER BY id")]
    db.close()
    return rooms


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/rooms":
            body, mime = json.dumps(timetable()).encode(), "application/json"
        elif path in ("/", "/model.js"):
            body = (ROOT / ("index.html" if path == "/" else "model.js")).read_bytes()
            mime = "text/html" if path == "/" else "text/javascript"
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    print("http://127.0.0.1:8765", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
