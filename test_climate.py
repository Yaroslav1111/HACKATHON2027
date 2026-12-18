"""Acceptance cases shared with the two English Sunshift demo videos."""
from test_sunshift import Fixture
from app import LocalServer
from database import Problem
from engine import Simulation
from live import Bridge


class ClimateChecks(Fixture):
    def test_independent_windows(self):
        def change(kind, pane, time=555):
            return dict(type=kind, room="A102", pane=pane, time=time)
        closed = Simulation(self.plan, 5, "sun", [])
        one = Simulation(self.plan, 5, "sun", [change("open", 1)])
        two = Simulation(self.plan, 5, "sun", [change("open", 1), change("open", 2),
                                                    change("close", 1, 566), change("close", 2, 567)])
        for run, temp in [(closed, 21.5), (one, 16.2), (two, 14.3)]:
            initial = run.frame(555)["rooms"][1]
            self.assertEqual(initial["temp"], 19.8)
            self.assertEqual(initial["nextTemp"], temp)
            self.assertEqual(run.frame(565)["rooms"][1]["temp"], temp)
        self.assertEqual(two.frame(555)["rooms"][1]["windows"], [True, True])
        self.assertEqual(two.frame(566)["rooms"][1]["windows"], [False, True])
        self.assertFalse(two.frame(566)["rooms"][1]["ac"])
        self.assertTrue(two.frame(567)["rooms"][1]["ac"])
        with self.assertRaises(Problem):
            Simulation(self.plan, 5, "sun", [change("open", 3)])

    def test_summer_and_humidity(self):
        baseline = Simulation(self.plan, 5, "sun", [], 29)
        sticky = Simulation(self.plan, 5, "sun", [], 29, 90)
        self.assertGreater(sticky.impact["energy"], baseline.impact["energy"])
        self.assertGreater(sticky.frame(555)["rooms"][1]["humidity"], baseline.frame(555)["rooms"][1]["humidity"])
        opened = Simulation(self.plan, 5, "sun", [dict(type="open", room="A102", time=555, pane=p)
                                                   for p in (1, 2)], 29)
        self.assertEqual(opened.frame(555)["rooms"][1]["nextTemp"], 27.5)
        self.assertFalse(opened.frame(565)["rooms"][1]["ac"])
        for run in (opened, sticky):
            for t in range(0, 1440, 25):
                for r in run.frame(t)["rooms"]:
                    self.assertTrue(0 <= r["humidity"] <= 100)

    def test_weather_values_and_cloud_timing(self):
        sunny = Simulation(self.plan, 5, "sun", [])
        overcast = Simulation(self.plan, 5, "cloud", [])
        partial = Simulation(self.plan, 5, "sun", [], 12, 55, 50, 555)
        for run in (overcast, partial):
            self.assertEqual(run.frame(554)["solar"], sunny.frame(554)["solar"])
        self.assertEqual(overcast.frame(555)["solar"], 2.0)
        self.assertAlmostEqual(partial.frame(555)["solar"], sunny.frame(555)["solar"]*.61, places=3)
        for params in [dict(humidity=-1), dict(humidity=101), dict(outdoor=61), dict(clouds=True),
                       dict(clouds=float("inf")), dict(cloud_start=1440), dict(clouds=-1)]:
            with self.assertRaises(Problem):
                Simulation(self.plan, 5, "sun", [], **params)

    def test_simulated_contact_loss_and_weak_compressor(self):
        events = [dict(type=k, room="A102", time=555) for k in ("blind", "open")]
        run = Simulation(self.plan, 5, "sun", events)
        row = run.frame(569)["rooms"][1]
        self.assertTrue(row["ac"] and row["blind"] and row["windowOpen"])
        self.assertEqual(run.frame(570)["rooms"][1]["block"], "stalled")
        weak = Simulation(self.plan, 5, "sun", [dict(type="fault", room="A102", time=555)])
        report = weak.frame(570)["rooms"][1]
        self.assertFalse(report["ac"])
        self.assertTrue(report["light"])
        self.assertAlmostEqual(report["failure"]["gain"], .1)

    def test_preview_does_not_alter_tickets(self):
        case = dict(revision=1, day=5, minute=555, events=[dict(type="load", room="A103", time=555, value=6)])
        with LocalServer(0, self.store) as server:
            self.assertEqual(server.simulate(dict(case, preview=True))["tickets"], [])
            self.assertTrue(server.simulate(case)["tickets"][0]["active"])
            self.assertTrue(server.simulate(dict(case, events=[], preview=True))["tickets"][0]["active"])
            self.assertFalse(server.simulate(dict(case, events=[]))["tickets"][0]["active"])

    def test_weather_telemetry_expires(self):
        bridge = Bridge(self.plan)
        bridge.receive("sunshift/weather", '{"outdoor":29,"humidity":73,"clouds":42}', 1)
        bridge.receive("sunshift/sensor/A102", '{"motion":true,"temp":29,"humidity":63}', 2)
        reading = bridge.decide(3, 5, 555)
        self.assertEqual((reading["humidity"], reading["clouds"]), (73, 42))
        self.assertEqual(reading["rooms"][1]["humidity"], 63)
        bridge.receive("sunshift/weather", '{"outdoor":19,"humidity":101,"clouds":-1}', 120)
        expired = bridge.decide(121, 5, 555)
        self.assertIsNone(expired["humidity"])
        self.assertIsNone(expired["clouds"])
        self.assertEqual(expired["climate"], "heat")
        bridge.reset()
        self.assertIsNone(bridge.decide(122, 5, 555)["outdoor"])

    def test_live_pair_needs_two_closed_contacts(self):
        bridge = Bridge(self.plan)
        channel = "sunshift/sensor/A102"
        bridge.receive(channel, '{"motion":false,"temp":17,"windows":[true,true]}', 1)
        bridge.receive(channel, '{"windows":[true,false]}', 2)
        row = bridge.decide(2, 5, 555)["rooms"][1]
        self.assertEqual(row["windows"], [True, False])
        self.assertFalse(row["requestedAc"])
        bridge.receive(channel, '{"windows":[false,0]}', 3)
        self.assertFalse(bridge.decide(3, 5, 555)["rooms"][1]["requestedAc"])
        bridge.receive(channel, '{"windows":[false,false]}', 4)
        self.assertTrue(bridge.decide(4, 5, 555)["rooms"][1]["requestedAc"])
