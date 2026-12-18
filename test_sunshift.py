import http.client
import json
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path

from app import LocalServer
from database import Store, Problem, ROOT
from engine import Control, Simulation, intervals, schedule_at
from live import Bridge


class Fixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name)/"test.sqlite3"
        self.store = Store(self.db)
        self.plan = self.store.read()

    def mutate(self, op, item):
        self.plan = self.store.change(dict(op=op, item=item, revision=self.plan["revision"]))

    def lesson(self, **changes):
        return dict(dict(room="A103", day=5, start=495, end=525, title="Lab"), **changes)


class ScheduleTests(Fixture):
    def test_edit_persist_rename_delete(self):
        room = dict(self.plan["rooms"][0], id="B201", building="B", floor=2)
        self.mutate("addRoom", room)
        self.mutate("addLesson", self.lesson(room="B201"))
        self.mutate("editRoom", dict(room, original="B201", id="B202"))
        self.assertEqual(self.plan, Store(self.db).read())
        lesson = next(l for l in self.plan["lessons"] if l["room"] == "B202")
        self.mutate("editLesson", dict(lesson, title="Physics", end=540))
        with self.assertRaisesRegex(Problem, "has_lessons"):
            self.mutate("deleteRoom", dict(id="B202"))
        self.mutate("deleteLesson", lesson)
        self.mutate("deleteRoom", dict(id="B202"))
        self.assertEqual(len(self.plan["rooms"]), 6)
        self.assertEqual(len(self.plan["lessons"]), 65)

    def test_adjacent_and_overlap(self):
        self.mutate("addLesson", self.lesson())
        self.mutate("addLesson", self.lesson(start=525, end=540))
        self.mutate("addLesson", self.lesson(day=6))
        for a, b in [(495, 525), (480, 510), (510, 550), (490, 541)]:
            with self.assertRaisesRegex(Problem, "overlap"):
                self.mutate("addLesson", self.lesson(start=a, end=b))
        self.assertEqual(self.plan, self.store.read())

    def test_stale_revision(self):
        self.mutate("addLesson", self.lesson())
        with self.assertRaisesRegex(Problem, "stale"):
            self.store.change(dict(op="deleteLesson", revision=1, item={"id": 1}))

    def test_invalid(self):
        for item in [dict(start=600), dict(start=-1), dict(day=0), dict(end=1441),
                     dict(title="   "), dict(room="B112"), dict(start=1.5), dict(end=True)]:
            with self.assertRaises(Problem):
                self.mutate("addLesson", self.lesson(**item))
        with self.assertRaisesRegex(Problem, "duplicate"):
            self.mutate("addRoom", self.plan["rooms"][0])
        with self.assertRaises(Problem):
            self.mutate("addRoom", dict(self.plan["rooms"][0], id="New", temp=float("nan")))

    def test_backup_atomic(self):
        backup = dict(self.plan, format="sunshift-1")
        self.mutate("addLesson", self.lesson())
        with self.assertRaisesRegex(Problem, "overlap"):
            self.mutate("restore", dict(backup, lessons=[self.lesson(), self.lesson()]))
        self.assertEqual(self.plan, self.store.read())
        self.mutate("restore", backup)
        self.assertEqual(len(self.plan["lessons"]), 65)

    def test_live_separation_and_csv(self):
        with self.assertRaisesRegex(Problem, "wrong_database"):
            Store(self.db, True)
        other = Store(self.db.with_name("live.db"), True, ROOT / "weekly.example.csv")
        self.assertEqual(len(other.read()["lessons"]), 6)
        with self.assertRaises(Problem):
            other.change(dict(op="restore", item={}, revision=1))

    def test_sqlite_guards(self):
        with closing(sqlite3.connect(self.db)) as db:
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO lessons(room,title,day,start,end) VALUES('A101','x',5,550,570)")


class PolicyTests(Fixture):
    def test_full_schedule(self):
        sim = Simulation(self.plan, 5, "cloud", [])
        for t, mode, light in [(509, "idle", False), (510, "prep", False), (539, "prep", False),
                               (540, "class", True), (584, "class", True), (585, "idle", False)]:
            room = sim.frame(t)["rooms"][0]
            self.assertEqual((room["mode"], room["ac"], room["light"]), (mode, mode != "idle", light))
        self.assertGreater(sim.frame(540)["rooms"][0]["temp"], 20)

    def test_overlapping_prep(self):
        self.mutate("addLesson", self.lesson(room="A101", start=600, end=630))
        periods = intervals(self.plan, 5)["A101"]
        self.assertEqual(schedule_at(periods, 584)[0], "class")
        self.assertEqual(schedule_at(periods, 585)[0], "prep")
        self.assertEqual(schedule_at(periods, 600)[0], "class")
        self.assertEqual(schedule_at(periods, 630)[0], "prep")

    def test_week_rollover(self):
        self.mutate("addLesson", self.lesson(day=1, start=10, end=45))
        periods = intervals(self.plan, 7)["A103"]
        self.assertEqual(schedule_at(periods, 1419)[0], "idle")
        self.assertEqual(schedule_at(periods, 1420)[0], "prep")

    def test_timeout(self):
        ctl = Control()
        self.assertEqual(ctl.step(0, "idle", "on"), "manual")
        self.assertEqual(ctl.step(600, "idle"), "manual")
        self.assertEqual(ctl.step(600.01, "idle"), "idle")
        self.assertEqual(ctl.step(700, "idle", motion_at=700), "idle")
        self.assertTrue(ctl.light(700, "idle"))
        self.assertFalse(ctl.light(760, "idle"))

    def test_manual_and_pir(self):
        events = [dict(room="A106", type="on", time=540), dict(room="A106", type="motion", time=548)]
        sim = Simulation(self.plan, 5, "sun", events)
        self.assertTrue(sim.frame(548)["rooms"][5]["light"])
        self.assertFalse(sim.frame(549)["rooms"][5]["light"])
        self.assertEqual(sim.frame(558)["rooms"][5]["idleSeconds"], 600)
        self.assertFalse(sim.frame(559)["rooms"][5]["ac"])
        self.assertFalse(sim.frame(548)["rooms"][2]["ac"])
        self.assertFalse(sim.frame(539)["rooms"][5]["ac"])

    def test_manual_off_and_schedule_takeover(self):
        ctl = Control()
        ctl.step(0, "idle", "on")
        self.assertEqual(ctl.step(20, "idle", "off"), "idle")
        ctl.step(40, "idle", "on")
        self.assertEqual(ctl.step(50, "prep"), "prep")
        self.assertEqual(ctl.step(90, "class", "off"), "class")
        self.assertEqual(ctl.step(100, "idle"), "idle")

    def test_forgotten_ac_baseline(self):
        sim = Simulation(self.plan, 5, "sun", [])
        m = sim.impact
        # Left on until the cleaners' round, or all night in the missed room: worse than a careful timer.
        self.assertGreater(m["habitEnergy"], m["baseEnergy"])
        self.assertGreater(m["habitGrid"], m["baseGrid"])
        self.assertLess(m["energy"], m["habitEnergy"])
        self.assertEqual(m["cold"], 0)
        evening = {r["id"]: r for r in sim.frame(1215)["rooms"]}
        late = sim.chart[-1]
        self.assertGreater(late[4], late[3])
        self.assertEqual(sim.frame(0)["cleaners"], 1200)
        self.assertEqual(len(evening), 6)

    def test_energy_balance(self):
        for weather in ("sun", "cloud"):
            sim = Simulation(self.plan, 5, weather, [])
            self.assertLessEqual(sim.impact["grid"], sim.impact["energy"])
            self.assertAlmostEqual(sim.impact["energy"], sum(sim.impact["rooms"].values())+48, places=2)
            for t in (0, 509, 555, 585, 960, 1439):
                frame = sim.frame(t)
                self.assertAlmostEqual(frame["load"], sum(r["kw"] for r in frame["rooms"])+2, places=2)
                self.assertAlmostEqual(frame["grid"], max(0, frame["load"]-frame["solar"]), places=2)
        self.assertEqual(Simulation(self.plan, 5, "sun", []).frame(555)["rooms"][1]["target"], 22)
        self.assertEqual(Simulation(self.plan, 5, "cloud", []).frame(555)["rooms"][1]["target"], 21)


class LiveTests(Fixture):
    def setUp(self):
        super().setUp()
        self.bridge = Bridge(self.plan)

    def sensor(self, now, **data):
        self.bridge.receive("sunshift/sensor/A101", json.dumps(
            dict({"temp": 16, "motion": False}, **data)), now)

    def room(self, now, t=420):
        return self.bridge.decide(now, 5, t)["rooms"][0]

    def test_remote_and_meter(self):
        self.sensor(0, remoteTemp=20.4, powerKw=0.8, acOn=True, lightOn=False)
        row = self.room(0)
        self.assertEqual((row["temp"], row["kw"], row["kwSource"], row["tempSource"]),
                         (20.4, 0.8, "meter", "remote"))
        self.assertEqual(row["mode"], "manual")
        self.assertIsNone(self.room(20)["temp"])

    def test_unknown_vs_command(self):
        self.sensor(1)
        room = self.room(1, 545)
        self.assertIsNone(room["kw"])
        self.assertIsNone(room["ac"])
        self.assertTrue(room["requestedAc"])
        self.assertTrue(room["requestedLight"])
        self.assertEqual(room["tempSource"], "sensor")

    def test_repeated_on_and_sensor_reset(self):
        for n in range(0, 1202):
            # At the thermostat target, isolate occupancy from the no-progress guard.
            self.sensor(n, temp=21, acOn=True, lightOn=False, motion=n == 500)
            room = self.room(n)
            self.assertEqual(room["requestedAc"], n <= 1100)
        self.assertEqual(room["kwSource"], "estimate")
        self.assertTrue(room["ac"])
        self.sensor(1202, acOn=False)
        self.room(1202)
        self.sensor(1203, acOn=True)
        self.assertTrue(self.room(1203)["requestedAc"])

    def test_no_echo_after_lesson_end(self):
        self.sensor(1, acOn=True)
        self.assertTrue(self.room(1, 584)["requestedAc"])
        self.sensor(2, acOn=True)
        self.assertFalse(self.room(2, 585)["requestedAc"])

    def test_invalid_payloads(self):
        for bad in [b"{}", b"[]", b"oops", b'{"temp":NaN,"motion":true}',
                    b'{"temp":1,"motion":false,"powerKw":-1}', b"x"*1025]:
            self.bridge.receive("sunshift/sensor/A101", bad, 1)
        self.assertFalse(self.room(1)["online"])


class ApiTests(Fixture):
    def setUp(self):
        super().setUp()
        self.server = LocalServer(0, self.store)
        self.addCleanup(self.server.server_close)
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.server.shutdown)

    def call(self, path, data=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        opts = {"Content-Type": "application/json", "X-Sunshift": "1", **headers}
        c.request("POST" if data else "GET", path, json.dumps(data) if data else None, opts)
        resp = c.getresponse()
        result = resp.status, json.loads(resp.read())
        c.close()
        return result

    def test_api_to_map(self):
        sim = dict(revision=1, day=5, minute=500, events=[])
        self.assertEqual(self.call("/api/simulate", sim)[1]["rooms"][2]["mode"], "idle")
        status, plan = self.call("/api/plan", dict(op="addLesson", item=self.lesson(), revision=1))
        self.assertEqual((status, plan["revision"]), (200, 2))
        self.assertEqual(self.call("/api/simulate", sim)[0], 409)
        self.assertEqual(self.call("/api/simulate", dict(sim, revision=2))[1]["rooms"][2]["mode"], "class")
        self.assertEqual(self.call("/api/plan")[1]["revision"], 2)

    def test_demo_window_left_out_of_energy(self):
        # The window open at start stops the A105 AC at 09:45 but does not change the comparison.
        window = dict(type="open", time=550, day=5, room="A105", pane=1, scripted=True)
        plain = self.call("/api/simulate", dict(revision=1, day=5, minute=600, events=[]))[1]
        demo = self.call("/api/simulate", dict(revision=1, day=5, minute=600, events=[window]))[1]
        room = next(r for r in demo["rooms"] if r["id"] == "A105")
        self.assertTrue(room["windowOpen"])
        self.assertFalse(room["ac"])
        self.assertTrue(room["failure"])
        self.assertEqual(demo["impact"], plain["impact"])
        self.assertEqual(demo["scripted"], ["A105"])
        self.assertNotIn("scripted", plain)

    def test_reject_invalid_requests(self):
        self.assertEqual(self.call("/../app.py")[0], 404)
        self.assertEqual(self.call("/api/plan", {"op":"bad"}, Origin="https://example.org")[0], 403)
        self.assertEqual(self.call("/api/plan", {"op":"bad"}, **{"X-Sunshift": ""})[0], 403)
        self.assertEqual(self.call("/api/plan", {"op":"bad"})[0], 400)
        self.assertEqual(self.call("/api/live")[0], 403)


if __name__ == "__main__":
    unittest.main()
