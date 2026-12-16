"""Verify package consistency; a Mac build/device check is still required."""
from pathlib import Path
from xml.etree import ElementTree
import json, plistlib, re
root = Path(__file__).resolve().parents[1]
ios = root/'iOS'
pbx = (ios/'AibouxDrive.xcodeproj/project.pbxproj').read_text()
plist = plistlib.loads((ios/'Info.plist').read_bytes())
scheme = ElementTree.parse(ios/'AibouxDrive.xcodeproj/xcshareddata/xcschemes/AibouxDrive.xcscheme')
assert plist['CFBundleDisplayName']=='AIBOUX Drive'
assert plist['UIBackgroundModes']==['location']
for k in ['NSLocationWhenInUseUsageDescription','NSLocationAlwaysAndWhenInUseUsageDescription','NSMotionUsageDescription']:
    assert len(plist[k])>10
for path in ('AibouxDriveApp.swift','DriveModel.swift','TripRouteMap.swift','../Core/DriveCore.js','Info.plist','Assets.xcassets'):
    assert (ios/path).exists() and path in pbx, path
ref = scheme.find('.//BuildableReference').attrib
assert re.search(r'\b'+ref['BlueprintIdentifier']+r' = \{ isa = PBXNativeTarget;',pbx)
assets = ios/'Assets.xcassets/AppIcon.appiconset'
assert (assets/json.loads((assets/'Contents.json').read_text())['images'][0]['filename']).exists()
assert 'var mode: RecordMode = .off' in (ios/'DriveModel.swift').read_text()
print('iOS構成の整合性確認OK: アプリ名 / 権限キー / Scheme / 参照6項目 / アイコン / 自動記録の初期値')
