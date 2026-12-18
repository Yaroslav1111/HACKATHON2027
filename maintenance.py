"""Durable maintenance inbox. One unresolved ticket per room and incident family."""
from contextlib import closing
from datetime import datetime
import json
from threading import Lock

from database import Problem, integer, label
from policy import power_issue


def timestamp():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def ticket(row):
    item = dict(row)
    item["evidence"] = json.loads(item["evidence"])
    item["active"] = bool(item["active"])
    return item


class Maintenance:
    def __init__(self, store):
        self.store = store
        self.lock = Lock()
        self.pending = None

    def list(self):
        with closing(self.store.connect()) as db:
            return [ticket(r) for r in db.execute(
                "SELECT * FROM tickets WHERE status<>'closed' OR id IN "
                "(SELECT id FROM tickets WHERE status='closed' ORDER BY updated DESC,id DESC LIMIT 100) "
                "ORDER BY (status='closed'),notice DESC,id DESC"
            )]

    def _notify(self, db, pk, event):
        entry = ticket(db.execute("SELECT * FROM tickets WHERE id=?", (pk,)).fetchone())
        payload = dict(event=event, ticket=pk, room=entry["room"], kind=entry["kind"],
                       day=entry["day"], minute=entry["minute"], at=entry["updated"],
                       status=entry["status"], active=entry["active"], evidence=entry["evidence"])
        notice = db.execute("INSERT INTO notifications(ticket,payload,delivered) VALUES(?,?,?)",
                            (pk, json.dumps(payload), not self.store.live)).lastrowid
        if event in ("created", "escalated", "repeated"):
            db.execute("UPDATE tickets SET notice=? WHERE id=?", (notice, pk))

    def observe(self, readings, day, minute):
        """Missing evidence means normal. An absent reading never clears an alarm."""
        if not readings:
            return
        with self.lock, closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            for room, kind, evidence in readings:
                current = db.execute("SELECT * FROM tickets WHERE room=? AND kind=? AND status<>'closed'",
                                     (room, kind)).fetchone()
                if not current and evidence is None:
                    continue
                if current and evidence is None:
                    if current["active"]:
                        db.execute("UPDATE tickets SET active=0,updated=?,version=version+1 WHERE id=?",
                                   (timestamp(), current["id"]))
                        self._notify(db, current["id"], "cleared")
                    continue
                if not current:
                    stamp = timestamp()
                    pk = db.execute("INSERT INTO tickets(room,kind,opened,updated,day,minute,evidence) "
                                    "VALUES(?,?,?,?,?,?,?)",
                                    (room, kind, stamp, stamp, day, minute, json.dumps(evidence))).lastrowid
                    self._notify(db, pk, "created")
                    continue
                pk = current["id"]
                old = json.loads(current["evidence"])
                alert = "repeated" if not current["active"] else None
                if kind == "power":
                    new = dict(old)
                    new["peak"] = max(old["peak"], evidence["kw"])
                    for code in ("high", "night"):
                        if evidence[code] and not old[code]:
                            alert = "escalated"
                            new[code] = True
                            new[code+"Minute"] = minute
                            new[code+"Day"] = day
                            new[code+"Kw"] = evidence["kw"]
                            for key in (("limit",) if code == "high" else ("nightLimit","nightStart","nightEnd")):
                                new[key] = evidence[key]
                else:
                    new = evidence
                if new == old and not alert:
                    continue
                db.execute("UPDATE tickets SET active=1, updated=?, evidence=?,version=version+1 WHERE id=?",
                           (timestamp(), json.dumps(new), pk))
                if alert:
                    self._notify(db, pk, alert)

    def simulation(self, frame, rules):
        readings = []
        for r in frame["rooms"]:
            readings.append((r["id"], "power", power_issue(r["kw"], frame["minute"], rules)))
            readings.append((r["id"], "heating", r.get("failure")))
        self.observe(readings, frame["day"], frame["minute"])

    def clear(self):
        """Demo only: a simulation reset starts a clean inbox. Live history is never erased."""
        if self.store.live:
            raise Problem("forbidden", 403)
        with self.lock, closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("DELETE FROM notifications")
            db.execute("DELETE FROM tickets")
        return []

    def change(self, request):
        if request.get("op") == "reset":
            return self.clear()
        pk = integer(request.get("id"), 1, 2**53)
        version = integer(request.get("version"), 1, 2**53)
        status = request.get("status")
        if status not in ("working", "closed"):
            raise Problem("invalid")
        tech = label(request.get("technician"), 64)
        note = label(request.get("note"), 300) if request.get("note") else ""
        with self.lock, closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM tickets WHERE id=?", (pk,)).fetchone()
            if not row:
                raise Problem("missing", 404)
            if row["version"] != version or row["status"] == "closed":
                raise Problem("changed_ticket", 409)
            if status == "closed" and row["active"]:
                raise Problem("still_active", 409)
            db.execute("UPDATE tickets SET status=?,technician=?,note=?,updated=?,version=version+1 WHERE id=?",
                       (status, tech, note, timestamp(), pk))
            self._notify(db, pk, status)
        return self.list()

    def publish(self, client):
        """Send from the durable outbox. Re-deliveries use the same event ID."""
        with closing(self.store.connect()) as db, db:
            if self.pending:
                pk, ack = self.pending
                if not ack.is_published():
                    return
                db.execute("UPDATE notifications SET delivered=1 WHERE id=?", (pk,))
                self.pending = None
            row = db.execute("SELECT id,payload FROM notifications WHERE delivered=0 ORDER BY id LIMIT 1").fetchone()
            if row:
                payload = dict(json.loads(row["payload"]), eventId=row["id"])
                ack = client.publish("sunshift/maintenance/tickets", json.dumps(payload), qos=1, retain=False)
                if ack.rc == 0:
                    self.pending = row["id"], ack
