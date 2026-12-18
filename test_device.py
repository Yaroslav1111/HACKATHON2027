import json
import unittest
from unittest.mock import Mock, patch
from esp32.adapter import Adapter

from database import example
from live import Bridge


class DeviceTests(unittest.TestCase):
    def test_serial_gateway(self):
        serial = Mock()
        node = Adapter(serial)
        serial.read.side_effect = [b'{"remoteTemp":21.', b'6,"acOn":true}\n{"powerKw":1.25}\n',
                                   b'{"lightOn":false,"manual":"on"}\n', b'x'*400,
                                   b'{}\ninvalid\n{"powerKw":-1,"acOn":2}\n']
        with patch("esp32.adapter.time.ticks_diff", lambda a, b: a-b, create=True):
            node.poll(2)
            self.assertEqual(node.telemetry(2), {})
            for n in range(3, 7):
                node.poll(n)
            result = node.telemetry(7)
            self.assertEqual(result, dict(remoteTemp=21.6, acOn=True, powerKw=1.25,
                                          lightOn=False, manual="on"))
            self.assertNotIn("manual", node.telemetry(8))
            self.assertEqual(node.telemetry(6005), {})
        node.command(False, True, None)
        self.assertEqual(json.loads(serial.write.call_args[0][0]),
                         dict(ac=False, light=True, target=None, leaseMs=10000, hvac="off"))

    def test_pir_timestamp(self):
        plan = example()
        plan["revision"] = 1
        for n, lesson in enumerate(plan["lessons"]):
            lesson["id"] = n
        bridge = Bridge(plan)
        for t in range(0, 651, 1):
            report = dict(temp=17, acOn=True, motion=t == 50, manual="on")
            if report["motion"]:
                report["motionAgeMs"] = 2000
            bridge.receive("sunshift/sensor/A101", json.dumps(report), t)
            state = bridge.decide(t, 7, 360)["rooms"][0]
            self.assertEqual(state["requestedAc"], t <= 648)
            self.assertEqual(state["requestedLight"], 50 <= t < 108)
