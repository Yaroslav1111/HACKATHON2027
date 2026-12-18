import unittest
from app import timetable, weekly, ROOT
from engine import simulate, allocate
from live import Bridge


class Tests(unittest.TestCase):
    def test_comfort(self):
        sunny = simulate(timetable())
        cloudy = simulate(timetable(), 2)
        self.assertEqual(sunny[3]["rooms"][1]["mode"], "Solar preheat")
        self.assertFalse(cloudy[3]["rooms"][1]["heat"])
        self.assertTrue(cloudy[3]["rooms"][0]["heat"])
        self.assertGreater(sunny[6]["rooms"][1]["temp"], 20)
        for frame in sunny + cloudy:
            if any(r["mode"] == "Solar preheat" for r in frame["rooms"]):
                self.assertLessEqual(frame["load"], frame["pv"] + 1e-8)
            self.assertTrue(all(r["temp"] <= 22 for r in frame["rooms"]))

    def test_lights(self):
        frames = simulate(timetable())
        self.assertTrue(frames[8]["rooms"][0]["light"])
        self.assertFalse(frames[9]["rooms"][0]["light"])
        self.assertTrue(simulate(timetable(), motion=["A101"])[9]["rooms"][0]["light"])

    def test_impact(self):
        self.assertAlmostEqual(simulate(timetable(), 2)[-1]["grid"], 3.45)
        self.assertAlmostEqual(simulate(timetable(), 2, smart=False)[-1]["grid"], 5.175)

    def test_priority(self):
        rooms = timetable()
        allocate(rooms, 0, 5.2)
        self.assertTrue(rooms[2]["heat"])
        self.assertFalse(rooms[1]["heat"])

    def test_week(self):
        self.assertEqual(weekly(ROOT/"weekly.example.csv")["A102"][4], [(30, 90)])

    def test_live(self):
        bridge = Bridge({"A": [(15, 60)]})
        bridge.receive("sunshift/sensor/A", '{"temp":18,"motion":false}', 5)
        bridge.receive("sunshift/power", '{"solar":6,"base":2}', 0)
        self.assertTrue(bridge.decide(6, 0)[0]["heat"])
        self.assertFalse(bridge.decide(20, 0)[0]["heat"])
        self.assertTrue(bridge.decide(21, 15)[0]["light"])
        self.assertEqual(bridge.decide(25, 15), [])
        bridge.receive("sunshift/sensor/A", '{"temp":NaN,"motion":true}', 26)
        self.assertEqual(bridge.decide(26, 15), [])
