import io
import json
from pathlib import Path
import runpy
import subprocess
import unittest

HERE = Path(__file__).resolve().parent
select = runpy.run_path(str(HERE / "select-ios-simulator.py"))["select_device"]
IDS = [f"00000000-0000-4000-8000-{i:012d}" for i in range(1, 7)]


def device(i, name="iPhone 16", available=True, state="Shutdown"):
    return {"name": name,"isAvailable": available,"state": state,"udid": IDS[i]}


class SelectorTests(unittest.TestCase):
    def setUp(self):
        self.data = {"devices": {
            "com.apple.CoreSimulator.SimRuntime.iOS-16-4": [device(0)],
            "com.apple.CoreSimulator.SimRuntime.iOS-18-4": [device(1)],
            "com.apple.CoreSimulator.SimRuntime.iOS-18-6": [device(2),device(3,"iPhone 16 Pro Max"),device(4,available=False)],
            "com.apple.CoreSimulator.SimRuntime.watchOS-27-0": [device(5,"iPhone false device")],
        }}
    def test_latest_non_max_available_iphone(self):
        self.assertEqual(select(self.data), IDS[2])
    def test_reuses_booted_simulator(self):
        self.data["devices"]["com.apple.CoreSimulator.SimRuntime.iOS-18-4"][0]["state"] = "Booted"
        self.assertEqual(select(self.data), IDS[1])
    def test_explicit_device_and_unknown(self):
        self.assertEqual(select(self.data,IDS[3]), IDS[3])
        with self.assertRaisesRegex(ValueError, "requested"):
            select(self.data, IDS[4])
    def test_no_iphone_rejects_non_iphone_and_old(self):
        with self.assertRaisesRegex(ValueError,"no available"):
            select({"devices":{
                "com.apple.CoreSimulator.SimRuntime.iOS-16-4":[device(0)],
                "com.apple.CoreSimulator.SimRuntime.iOS-18-6":[device(2,"iPad Pro"),{"name":"iPhone bad","isAvailable":True,"udid":"n/a"}],
            }})
    def test_cli_does_not_report_unavailable_as_success(self):
        done = subprocess.run(["python3",str(HERE / "select-ios-simulator.py")],
                              input=json.dumps({"devices":{}}),text=True,capture_output=True,check=False)
        self.assertEqual(done.returncode,2)
        self.assertEqual(done.stdout,"")
        self.assertIn("no available iPhone",done.stderr)


if __name__ == "__main__":
    unittest.main()
