"""Development-only loopback preview. Run python dev.py --open from the checkout."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
import webbrowser
from collections import deque
from datetime import datetime
from pathlib import Path
from threading import Lock, Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
BACKEND = [ROOT / name for name in ("app.py", "database.py", "engine.py", "live.py",
                                     "maintenance.py", "policy.py", "schedule.sql", "dev.py")]


def fingerprint(files):
    stamps = [(p.name, p.stat().st_mtime_ns, p.stat().st_size) for p in sorted(files) if p.is_file()]
    return hashlib.sha256(str(stamps).encode()).hexdigest()[:16]


class Preview:
    def __init__(self, file):
        self.file = file
        self.lock = Lock()
        self.boot = time.time_ns()

    def version(self):
        files = [p for root in (ROOT / "web", ROOT / "preview") for p in root.iterdir()]
        return dict(version=str(self.boot) + "-" + fingerprint(p for p in files if p.suffix != ".css"),
                    style=fingerprint(p for p in files if p.suffix == ".css"))

    def add(self, data):
        from database import Problem, integer
        body = data.get("body")
        page, room = data.get("page"), data.get("room")
        if (not isinstance(body, str) or not 1 <= len(body.strip()) <= 2000 or
                page not in ("map", "energy", "maintenance", "schedule") or
                not isinstance(room, str) or len(room) > 16):
            raise Problem("invalid")
        record = dict(created=datetime.now().astimezone().isoformat(timespec="seconds"),
                      page=page, room=room, day=integer(data.get("day"), 1, 7),
                      minute=integer(data.get("minute"), 0, 1439), body=body.strip())
        try:
            with self.lock:
                self.file.parent.mkdir(parents=True, exist_ok=True)
                with self.file.open("a", encoding="utf-8") as out:
                    out.write(json.dumps(record, ensure_ascii=False) + "\n")
        except OSError as exc:
            raise Problem("database", 503) from exc
        return record

    def recent(self):
        with self.lock:
            if not self.file.exists():
                return []
            with self.file.open(encoding="utf-8") as src:
                lines = deque(src, maxlen=25)
        results = []
        for line in reversed(lines):
            try:
                results.append(json.loads(line))
            except ValueError:
                continue
        return results


def serve(args):
    from app import LocalServer, Handler, ASSETS, MIME
    from database import Store

    preview = Preview(args.ideas)

    class PreviewHandler(Handler):
        def do_GET(self):
            if not self.allowed():
                return super().do_GET()
            path = urlsplit(self.path).path
            if path in ("/", "/index.html"):
                v = preview.version()
                extra = (f'<meta name="preview" content="{v["version"]}" data-style="{v["style"]}">'
                         '<link rel="stylesheet" href="/preview.css">'
                         '<script type="module" src="/preview.js"></script>')
                html = ASSETS["/"].read_text(encoding="utf-8").replace("</head>", extra + "</head>")
                return self.send(html.encode(), "text/html")
            if path == "/api/preview":
                return self.send(preview.version())
            if path == "/api/ideas":
                return self.send(preview.recent())
            if path in ("/preview.js", "/preview.css"):
                file = ROOT / "preview" / path[1:]
                return self.send(file.read_bytes(), MIME[file.suffix])
            if path not in ASSETS:
                for file in (ROOT / "web").iterdir():
                    if path == "/" + file.name and file.suffix in MIME and file.is_file():
                        return self.send(file.read_bytes(), MIME[file.suffix])
            return super().do_GET()

    # Never load MQTT in the preview. A reload must not interrupt a real device.
    with LocalServer(args.port, Store(args.db, False), PreviewHandler) as server:
        server.preview = preview
        url = f"http://127.0.0.1:{server.server_port}"
        print("Sunshift Preview  " + url, flush=True)
        if args.open:
            webbrowser.open(url)
        # Stop the child if the supervisor is closed, including console termination.
        def watch_parent():
            sys.stdin.buffer.read()
            server.shutdown()
        Thread(target=watch_parent, daemon=True).start()
        server.serve_forever(poll_interval=0.15)


def supervise(args):
    child = None
    first = True
    try:
        while True:
            stamp = fingerprint(BACKEND)
            try:
                for file in BACKEND:
                    if file.suffix == ".py":
                        compile(file.read_bytes(), str(file), "exec")
            except (SyntaxError, OSError) as exc:
                print(exc, flush=True)
            else:
                if child is not None and child.poll() is None:
                    child.stdin.close()
                    child.wait(timeout=8)
                cmd = [sys.executable, "-B", str(ROOT / "dev.py"), "--serve",
                       "--port", str(args.port), "--db", str(args.db), "--ideas", str(args.ideas)]
                child = subprocess.Popen(cmd + (["--open"] if args.open and first else []),
                                         cwd=ROOT, stdin=subprocess.PIPE)
            while True:
                time.sleep(0.35)
                current = fingerprint(BACKEND)
                if current != stamp:
                    time.sleep(0.35)
                    if current == fingerprint(BACKEND):
                        break
                if child is not None and child.poll() is not None and first:
                    return child.returncode
                if child is not None and child.poll() is None:
                    first = False
    except KeyboardInterrupt:
        pass
    finally:
        if child is not None and child.poll() is None:
            child.stdin.close()
            child.wait(timeout=8)


def main():
    home = Path(os.getenv("LOCALAPPDATA") or Path.home()/".local"/"share") / "Sunshift"
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--port", type=int, default=8860)
    parser.add_argument("--db", type=Path, default=home / "demo.sqlite3")
    parser.add_argument("--ideas", type=Path, default=ROOT / "local-data" / "ideas.jsonl")
    parser.add_argument("--serve", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    args.db, args.ideas = args.db.resolve(), args.ideas.resolve()
    return serve(args) if args.serve else supervise(args)


if __name__ == "__main__":
    sys.exit(main())
