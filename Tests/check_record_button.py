"""Check the enabled record/stop colors meet 4.5:1 with the white label."""
from pathlib import Path
import re

app = Path(__file__).resolve().parents[1] / "iOS" / "AibouxDriveApp.swift"
style = app.read_text().split("private struct DriveRecordActionStyle:", 1)[1].split("struct HomeDaySummary", 1)[0]
palette = re.findall(r"driveAdaptiveColor\(light: (0x[0-9A-F]+), dark: (0x[0-9A-F]+)\)", style)
assert len(palette) == 4, "Expected light/dark gradient endpoint pairs for start and stop"
def light_level(decimal):
    s = decimal / 255
    return s / 12.92 if s <= .04045 else ((s + .055) / 1.055) ** 2.4
def ratio(code):
    n = int(code, 16)
    channels = [(n >> shift) & 255 for shift in (16, 8, 0)]
    lum = sum(k * light_level(c) for k, c in zip((.2126, .7152, .0722), channels))
    return 1.05 / (lum + .05)
for pair in palette:
    for color in pair:
        p = ratio(color)
        assert p >= 4.5, f"White/gradient contrast below 4.5:1 at {color}: {p:.2f}"
        print(f"PASS: white label on {color}: contrast {p:.2f}:1")
# This also protects the user-requested electric blue/magenta from a muted or orange regression.
for pair in (palette[1], palette[3]):
    for color in pair:
        red, green, blue = bytes.fromhex(color[2:])
        assert blue >= 240 and red <= 50 and green <= 112
for pair in (palette[0], palette[2]):
    for color in pair:
        red, green, blue = bytes.fromhex(color[2:])
        assert red >= 180 and green <= 35 and blue >= 120
print("PASS: electric blue start and saturated magenta stop in both appearances")
assert ".frame(minWidth: 44, minHeight: 52)" in style
assert "reduceMotion ? nil" in style
print("PASS: 52pt record control and Reduce Motion option declared")
