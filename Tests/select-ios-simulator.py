#!/usr/bin/env python3
"""Read simctl JSON from stdin, select an installed iPhone, and print its UDID."""
import json
import re
import sys
from uuid import UUID


def select_device(snapshot, requested=None):
    candidates = []
    if not isinstance(snapshot, dict):
        raise ValueError("simctl did not return an object")
    devices_groups = snapshot.get("devices")
    if not isinstance(devices_groups, dict):
        raise ValueError("simctl did not return a device list")
    for runtime, devices in devices_groups.items():
        match = re.fullmatch(r"com\.apple\.CoreSimulator\.SimRuntime\.iOS-(\d+)(?:-(\d+))?(?:-(\d+))?", runtime)
        if not match or not isinstance(devices, list):
            continue
        version = tuple(int(item or 0) for item in match.groups())
        if version < (17, 0, 0):
            continue
        for device in devices:
            if not isinstance(device, dict) or device.get("isAvailable") is not True:
                continue
            name = device.get("name", "")
            if not isinstance(name, str) or not name.startswith("iPhone"):
                continue
            try:
                udid = str(UUID(device["udid"])).upper()
            except (KeyError, ValueError, TypeError, AttributeError):
                continue
            if requested is not None and udid != requested.upper():
                continue
            booted = device.get("state") == "Booted"
            reasonably_small = not name.endswith(("Max", "Plus"))
            candidates.append((booted, version, reasonably_small, name, udid))
    if not candidates:
        detail = "requested iPhone unavailable" if requested else "no available iPhone with an installed iOS 17+ runtime"
        raise ValueError(detail)
    return sorted(candidates, reverse=True)[0][-1]


if __name__ == "__main__":
    if len(sys.argv) > 2:
        print("usage: select-ios-simulator.py [requested-UDID]", file=sys.stderr)
        raise SystemExit(2)
    try:
        print(select_device(json.load(sys.stdin), sys.argv[1] if len(sys.argv) == 2 else None))
    except (ValueError, TypeError) as error:
        print(f"iPhone Simulator not available: {error}", file=sys.stderr)
        raise SystemExit(2)
