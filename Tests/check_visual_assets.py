from pathlib import Path
from xml.etree import ElementTree as ET
from PIL import Image
import json
root=Path(__file__).resolve().parents[1]
svg=ET.parse(root/'Design/AibouxDrive_Road-D.svg')
ns={'s':'http://www.w3.org/2000/svg'}
assert svg.find(".//s:path[@id='road-d']",ns) is not None
assert len(svg.findall(".//s:linearGradient",ns))>=2
icon=root/'iOS/Assets.xcassets/AppIcon.appiconset'
definition=json.loads((icon/'Contents.json').read_text())
with Image.open(icon/definition['images'][0]['filename']) as img:
    assert img.format=='PNG' and img.size==(1024,1024) and img.mode=='RGB'
    assert img.getpixel((4,4))!=img.getpixel((1000,1018))
    # The frame is opaque and has no fake rounded knockout.
    assert all(isinstance(x,tuple) and len(x)==3 for x in [img.getpixel((0,0)), img.getpixel((1023,1023))])
assert not any(x.suffix.lower() in {'.ttf','.otf','.woff','.woff2'} for x in root.rglob('*'))
view=(root/'iOS/AibouxDriveApp.swift').read_text()
assert '.font(.custom' not in view and '.monospacedDigit()' in view and 'accessibilityReduceMotion' in view
print('道路DのSVG、iOS用1024px RGBアイコン、フォント非同梱、等幅数字・動きの軽減を確認')
