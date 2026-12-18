"""One local SQLite schedule per installation and operating mode."""
import csv
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path
from policy import DEFAULTS

ROOT = Path(__file__).resolve().parent


class Problem(ValueError):
    def __init__(self, code, status=400):
        super().__init__(code)
        self.code = code
        self.status = status


def integer(value, lo, hi):
    if type(value) is not int or not lo <= value <= hi:
        raise Problem("invalid")
    return value


def number(value, lo, hi):
    if type(value) not in (int, float) or not lo <= value <= hi:
        raise Problem("invalid")
    return value


def label(value, limit):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        raise Problem("invalid")
    text = value.strip()
    if not text.isprintable():
        raise Problem("invalid")
    return text


def room_id(value):
    code = label(value, 16)
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", code) or code.lower() == "power":
        raise Problem("room_id")
    return code


def room_values(item):
    return (room_id(item["id"]), label(item["building"], 24),
            integer(item["floor"], -9, 150), number(item["temp"], 5, 40),
            number(item["acKw"], 0.01, 100), number(item["lightKw"], 0, 20))


def lesson_values(item):
    start = integer(item["start"], 0, 1439)
    end = integer(item["end"], 1, 1440)
    if end <= start:
        raise Problem("interval")
    return (room_id(item["room"]), label(item["title"], 70),
            integer(item["day"], 1, 7), start, end)


def validated_rules(item):
    rules = dict(limit=number(item["limit"], 0.01, 1000),
                 nightStart=integer(item["nightStart"], 0, 1439),
                 nightEnd=integer(item["nightEnd"], 0, 1439),
                 nightLimit=number(item["nightLimit"], 0, 1000),
                 minutes=integer(item["minutes"], 1, 120),
                 gain=number(item["gain"], 0.1, 5),
                 heatBelow=number(item["heatBelow"], -20, 35),
                 coolAt=number(item["coolAt"], 5, 50))
    if rules["heatBelow"] >= rules["coolAt"]:
        raise Problem("temperature_range")
    if rules["nightStart"] == rules["nightEnd"]:
        raise Problem("interval")
    return rules


def parse_hm(value):
    if value == "24:00":
        return 1440
    if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value):
        raise Problem("interval")
    return int(value[:2])*60 + int(value[3:])


def import_csv(path):
    rooms, lessons = {}, []
    with open(path, newline="", encoding="utf-8-sig") as file:
        for row in csv.DictReader(file):
            name = room_id(row["room"])
            rooms[name] = dict(id=name, building="A", floor=1, temp=18, acKw=1.5, lightKw=0.1)
            lessons.append(dict(room=name, day=int(row["weekday"]), start=parse_hm(row["start"]),
                                end=parse_hm(row["end"]), title=row.get("title") or "Class"))
    if not rooms:
        raise Problem("empty")
    return dict(rooms=list(rooms.values()), lessons=lessons)


def example():
    rooms = [dict(id=f"A10{i}", building="A", floor=1, temp=temp, acKw=kw, lightKw=0.1)
             for i, (temp, kw) in enumerate([(18, 1.5), (17, 1.8), (18.5, 1.4),
                                             (19, 1.5), (18, 1.6), (17.5, 1.5)], 1)]
    periods = [
        (1, "Computer Science", "09:00", "09:45"),
        (1, "Engineering", "11:00", "12:30"),
        (1, "Calculus", "14:00", "15:30"),
        (2, "Physics", "09:30", "10:30"),
        (2, "Data Science", "13:00", "14:15"),
        (3, "Design Studio", "11:00", "12:00"),
        (3, "Materials", "15:00", "16:30"),
        (4, "Architecture", "08:45", "10:00"),
        (4, "Urban Studies", "12:15", "13:30"),
        (4, "Mechanics", "16:00", "17:00"),
        (5, "Economics", "09:45", "11:15"),
        (5, "Statistics", "14:00", "15:00"),
        (6, "Electronics", "13:00", "15:00"),
    ]
    lessons = [dict(room=f"A10{(n+4-day)%6+1}", title=title, day=day,
                    start=parse_hm(start), end=parse_hm(end))
               for day in range(1, 6) for n, title, start, end in periods]
    return dict(rooms=rooms, lessons=lessons)


class Store:
    def __init__(self, path, live=False, seed_csv=None):
        self.path = Path(path)
        self.path.parent.mkdir(exist_ok=True, parents=True)
        self.live = live
        kind = "live" if live else "demo"
        with closing(self.connect()) as db, db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript((ROOT / "schedule.sql").read_text(encoding="utf-8"))
            db.execute("BEGIN IMMEDIATE")
            db.execute("INSERT OR IGNORE INTO policy VALUES(1,?)", (json.dumps(DEFAULTS),))
            row = db.execute("SELECT kind FROM metadata WHERE id=1").fetchone()
            if not row:
                db.execute("INSERT INTO metadata VALUES(1,1,?)", (kind,))
                if seed_csv:
                    self.populate(db, import_csv(seed_csv))
                elif not live:
                    self.populate(db, example())
            elif row[0] != kind:
                raise Problem("wrong_database")

    def connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        return db

    @staticmethod
    def populate(db, data):
        rooms, lessons = data["rooms"], data["lessons"]
        if not isinstance(rooms, list) or not isinstance(lessons, list):
            raise Problem("invalid")
        if len(rooms) > 500 or len(lessons) > 20000:
            raise Problem("limit")
        db.executemany("INSERT INTO rooms VALUES(?,?,?,?,?,?)", map(room_values, rooms))
        names = {row[0] for row in db.execute("SELECT id FROM rooms")}
        if any(l["room"] not in names for l in lessons):
            raise Problem("invalid")
        db.executemany("INSERT INTO lessons(room,title,day,start,end) VALUES(?,?,?,?,?)",
                       map(lesson_values, lessons))

    @staticmethod
    def snapshot(db):
        return dict(revision=db.execute("SELECT revision FROM metadata").fetchone()[0],
                    rules={**DEFAULTS, **json.loads(db.execute("SELECT rules FROM policy WHERE id=1").fetchone()[0])},
                    rooms=[dict(r) for r in db.execute(
                        "SELECT * FROM rooms ORDER BY building COLLATE NOCASE, floor, id")],
                    lessons=[dict(r) for r in db.execute(
                        "SELECT * FROM lessons ORDER BY day,start,room")])

    def read(self):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            return self.snapshot(db)

    def change(self, request):
        try:
            with closing(self.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                revision = integer(request["revision"], 1, 2**53)
                if revision != db.execute("SELECT revision FROM metadata").fetchone()[0]:
                    raise Problem("stale", 409)
                op, item = request["op"], request["item"]
                if not isinstance(item, dict):
                    raise Problem("invalid")
                if op == "rules":
                    db.execute("UPDATE policy SET rules=? WHERE id=1", (json.dumps(validated_rules(item)),))
                elif op == "addRoom":
                    if db.execute("SELECT count(*) FROM rooms").fetchone()[0] >= 500:
                        raise Problem("limit")
                    db.execute("INSERT INTO rooms VALUES(?,?,?,?,?,?)", room_values(item))
                elif op == "editRoom":
                    old = room_id(item["original"])
                    values = room_values(item)
                    # SQLite NOCASE does not cascade changes that differ only by case.
                    if old != values[0] and old.lower() == values[0].lower():
                        raise Problem("room_id")
                    cur = db.execute("UPDATE rooms SET id=?,building=?,floor=?,temp=?,acKw=?,lightKw=? "
                                     "WHERE id=? COLLATE BINARY", (*values, old))
                    if not cur.rowcount:
                        raise Problem("missing", 404)
                    db.execute("UPDATE tickets SET room=? WHERE room=? AND status<>'closed'", (values[0], old))
                elif op == "deleteRoom":
                    code = room_id(item["id"])
                    if db.execute("SELECT 1 FROM lessons WHERE room=?", (code,)).fetchone():
                        raise Problem("has_lessons", 409)
                    if not db.execute("DELETE FROM rooms WHERE id=? COLLATE BINARY", (code,)).rowcount:
                        raise Problem("missing", 404)
                    db.execute("UPDATE tickets SET active=0 WHERE room=?", (code,))
                elif op in ("addLesson", "editLesson"):
                    values = lesson_values(item)
                    if not db.execute("SELECT 1 FROM rooms WHERE id=? COLLATE BINARY",
                                      (values[0],)).fetchone():
                        raise Problem("missing", 404)
                    if op == "addLesson":
                        if db.execute("SELECT count(*) FROM lessons").fetchone()[0] >= 20000:
                            raise Problem("limit")
                        db.execute("INSERT INTO lessons(room,title,day,start,end) VALUES(?,?,?,?,?)",
                                   values)
                    else:
                        cur = db.execute("UPDATE lessons SET room=?,title=?,day=?,start=?,end=? "
                                         "WHERE id=?", (*values, integer(item["id"], 1, 2**53)))
                        if not cur.rowcount:
                            raise Problem("missing", 404)
                elif op == "deleteLesson":
                    if not db.execute("DELETE FROM lessons WHERE id=?",
                                      (integer(item["id"], 1, 2**53),)).rowcount:
                        raise Problem("missing", 404)
                elif op == "restore" and not self.live:
                    if item.get("format") != "sunshift-1":
                        raise Problem("invalid")
                    db.execute("DELETE FROM lessons")
                    db.execute("DELETE FROM rooms")
                    self.populate(db, item)
                    db.execute("UPDATE tickets SET active=0 WHERE room NOT IN (SELECT id FROM rooms)")
                    if "rules" in item:
                        db.execute("UPDATE policy SET rules=? WHERE id=1", (json.dumps(validated_rules(item["rules"])),))
                else:
                    raise Problem("invalid")
                db.execute("UPDATE metadata SET revision=revision+1")
                return self.snapshot(db)
        except sqlite3.IntegrityError as exc:
            message = str(exc)
            if "overlap" in message:
                raise Problem("overlap", 409) from exc
            if "UNIQUE" in message:
                raise Problem("duplicate", 409) from exc
            raise Problem("invalid") from exc
        except (KeyError, TypeError, OverflowError) as exc:
            raise Problem("invalid") from exc
