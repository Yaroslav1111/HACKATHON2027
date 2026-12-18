import json
from unittest.mock import Mock, patch
from datetime import datetime
from contextlib import closing

from database import Problem, Store
from engine import Simulation
from live import Bridge
from maintenance import Maintenance
from policy import DEFAULTS, TemperatureGuard, climate, power_issue
from test_sunshift import Fixture


def event(kind, t=555, room="A102", **kwargs):
    return dict(type=kind, room=room, time=t, **kwargs)


class MonitorTests(Fixture):
    def setUp(self):
        super().setUp()
        self.desk = Maintenance(self.store)

    def test_boundaries(self):
        for t in (360, 720, 1319):
            self.assertIsNone(power_issue(5, t, DEFAULTS))
            self.assertTrue(power_issue(5.001, t, DEFAULTS)["high"])
        for t in (1320, 1439, 0, 359):
            self.assertIsNone(power_issue(0, t, DEFAULTS))
            self.assertTrue(power_issue(0.001, t, DEFAULTS)["night"])
            self.assertTrue(power_issue(6, t, DEFAULTS)["high"])
        self.assertFalse(power_issue(0.25, 0, dict(DEFAULTS, nightLimit=0.3)))
        self.assertIsNone(power_issue(0.25, 700, dict(DEFAULTS, nightStart=200, nightEnd=400)))
        with self.assertRaises(Problem):
            self.mutate("rules", dict(DEFAULTS, nightStart=360))
        with self.assertRaises(Problem):
            self.mutate("rules", dict(DEFAULTS, coolAt=19))
        self.mutate("rules", dict(DEFAULTS, limit=6.5))
        self.assertEqual(Store(self.db).read()["rules"]["limit"], 6.5)

    def test_demo_reset_clears_only_demo_inbox(self):
        self.desk.observe([("A101", "power", power_issue(6, 600, DEFAULTS))], 5, 600)
        self.assertEqual(len(self.desk.list()), 1)
        self.assertEqual(self.desk.change(dict(op="reset")), [])
        self.assertEqual(self.desk.list(), [])
        live = Maintenance(Store(self.db.with_name("reset-live.db"), live=True))
        live.observe([("X", "power", power_issue(6, 600, DEFAULTS))], 5, 600)
        with self.assertRaisesRegex(Problem, "forbidden"):
            live.change(dict(op="reset"))
        self.assertEqual(len(live.list()), 1)

    def test_lifecycle_and_duplicate(self):
        def sample(kw, minute):
            self.desk.observe([("A101", "power", power_issue(kw, minute, DEFAULTS))], 5, minute)
            return self.desk.list()[0]
        first = sample(0.09, 1320)
        self.assertEqual(first, sample(0.09, 1321))
        self.assertEqual(first, Maintenance(Store(self.db)).list()[0])
        escalated = sample(6, 1322)
        self.assertEqual(first["id"], escalated["id"])
        self.assertTrue(escalated["evidence"]["high"])
        self.assertGreater(escalated["notice"], first["notice"])
        self.assertEqual(sample(6.2, 1323)["notice"], escalated["notice"])
        self.assertEqual(len(self.desk.list()), 1)
        task = dict(self.desk.list()[0], technician="Engineering", status="working")
        result = self.desk.change(task)[0]
        self.assertEqual(result["technician"], "Engineering")
        with self.assertRaisesRegex(Problem,"changed_ticket"):
            self.desk.change(task)
        with self.assertRaisesRegex(Problem,"still_active"):
            self.desk.change(dict(result, status="closed"))
        quiet = sample(0, 1324)
        self.assertFalse(quiet["active"])
        closed = self.desk.change(dict(quiet, status="closed", note="Checked"))[0]
        self.assertEqual(closed["status"], "closed")
        self.assertNotEqual(sample(7, 700)["id"], first["id"])
        self.assertEqual(len(self.desk.list()), 2)

    def test_acknowledgement_and_reconnect(self):
        live = Store(self.db.with_name("mq.db"), live=True)
        desk = Maintenance(live)
        batch = [("R1", "power", power_issue(6, 800, DEFAULTS))]
        desk.observe(batch, 5, 800)
        mqtt = Mock()
        ack = mqtt.publish.return_value
        ack.rc = 0
        ack.is_published.return_value = False
        desk.publish(mqtt)
        desk.publish(mqtt)
        self.assertEqual(mqtt.publish.call_count, 1)
        ack.is_published.return_value = True
        recovered = Maintenance(live)
        recovered.publish(mqtt)
        recovered.publish(mqtt)
        self.assertEqual(mqtt.publish.call_count, 2)
        self.assertEqual(mqtt.publish.call_args_list[0], mqtt.publish.call_args_list[1])
        with closing(live.connect()) as db:
            self.assertEqual(db.execute("SELECT delivered FROM notifications").fetchone()[0], 1)

    def test_not_from_estimated_power(self):
        self.mutate("editRoom",dict(self.plan["rooms"][0], original="A101", acKw=8))
        bridge = Bridge(self.plan, self.desk)
        bridge.receive("sunshift/sensor/A101", '{"temp":17,"motion":false,"acOn":true,"lightOn":false}',0)
        self.assertEqual(bridge.decide(0,5,555)["rooms"][0]["kw"], 8)
        self.assertEqual(self.desk.list(), [])
        with patch("live.datetime") as dt:
            dt.now.return_value=datetime(2026,12,18,23,0)
            bridge.receive("sunshift/meter/A101", '{"powerKw":0.015}', 1)
        self.assertTrue(self.desk.list()[0]["evidence"]["night"])
        bridge.decide(22,5,1380)
        self.assertTrue(self.desk.list()[0]["active"])

    def test_open_window_is_noticed_by_temperature_and_needs_the_button(self):
        sim = Simulation(self.plan,5,"sun",[event("open",555,pane=1), event("close",600,pane=1), event("on",615)])
        self.assertTrue(sim.frame(556)["rooms"][1]["ac"])
        waiting = sim.frame(560)["rooms"][1]
        self.assertTrue(waiting["ac"] and waiting["monitoring"])
        self.assertEqual(waiting["monitoring"]["decide"], 570)
        stopped = sim.frame(570)["rooms"][1]
        self.assertEqual((stopped["block"], stopped["ac"]), ("stalled", False))
        self.assertTrue(stopped["light"])
        # Closing the window is invisible to Sunshift. Only the button restarts the AC.
        self.assertFalse(sim.frame(610)["rooms"][1]["ac"])
        restarted = sim.frame(615)["rooms"][1]
        self.assertTrue(restarted["ac"])
        self.assertEqual([e["kind"] for e in restarted["story"]], ["opened","suspect","stopped","closed","restarted"])
        self.assertFalse(sim.frame(630)["rooms"][1]["ac"])

    def test_stall_needs_restart_even_after_repair(self):
        for outdoor, expected in [(12,"heat"),(29,"cool")]:
            sim = Simulation(self.plan,5,"sun",[event("fault"),event("repaired",590),event("on",600)],outdoor)
            self.assertTrue(sim.frame(584)["rooms"][1]["ac"])
            row = sim.frame(585)["rooms"][1]
            self.assertFalse(row["ac"])
            self.assertEqual(row["block"], "stalled")
            self.assertEqual(row["failure"]["hvac"], expected)
            self.assertFalse(sim.frame(595)["rooms"][1]["ac"])
            self.assertTrue(sim.frame(600)["rooms"][1]["ac"])

    def test_guard_excludes_near_target_and_gaps(self):
        for hvac, temp, target in [("heat",17,21),("cool",30,25)]:
            for final, expected in [(temp,"stalled"), (temp+(.3 if hvac=="heat" else -.3),None)]:
                guard = TemperatureGuard()
                for t in range(0,1800,60):
                    self.assertIsNone(guard.check(t, True, temp, DEFAULTS, target=target, hvac=hvac))
                self.assertEqual(guard.check(1800,True,final,DEFAULTS,target=target,hvac=hvac),expected)
        near = TemperatureGuard()
        for t in range(0,2400,60):
            self.assertIsNone(near.check(t,True,20.7,DEFAULTS))
        near.check(2400,True,16,DEFAULTS)
        self.assertIsNone(near.check(6000,True,16,DEFAULTS))
        latched = TemperatureGuard()
        for t in range(0,1860,60):
            latched.check(t,True,17,DEFAULTS)
        self.assertEqual(latched.check(1900,False,17,DEFAULTS),"stalled")
        latched.restart()
        self.assertIsNone(latched.check(1960,True,17,DEFAULTS))
        self.assertIsNone(latched.check(9000,True,17,DEFAULTS))

    def test_weather(self):
        for outdoor, hvac in [(19,"heat"),(19.9,"heat"),(20,"off"),(25,"off"),(27.9,"off"),(28,"cool"),(29,"cool")]:
            s = Simulation(self.plan, 5, "sun", [], outdoor)
            selected = s.frame(555)["rooms"][1]
            self.assertEqual(selected["hvac"], hvac)
            self.assertEqual(selected["ac"], hvac!="off")
            self.assertEqual(climate(outdoor,DEFAULTS), "pause" if hvac=="off" else hvac)
            if hvac=="off":
                self.assertEqual(selected["kw"], 0)
                self.assertGreater(s.impact["weatherDelta"], 0)
                self.assertTrue(s.frame(570)["rooms"][1]["light"])

    def test_live_stale_outdoor(self):
        b = Bridge(self.plan)
        b.receive("sunshift/weather", '{"outdoor":29}',0)
        def sample(t, **extra):
            b.receive("sunshift/sensor/A102",json.dumps(dict(temp=18,motion=False,**extra)),t)
            return b.decide(t,5,570)["rooms"][1]
        self.assertEqual(sample(1)["hvac"], "cool")
        self.assertEqual(sample(130)["hvac"], "heat")

    def test_clean_demo(self):
        for outside in (12,19,25,29):
            sim = Simulation(self.plan,5,"sun",[],outside)
            for t in range(0,1440,30):
                self.desk.simulation(sim.frame(t),DEFAULTS)
        self.assertEqual(self.desk.list(), [])
