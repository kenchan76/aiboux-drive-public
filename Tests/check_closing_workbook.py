from pathlib import Path
from zipfile import ZipFile
from openpyxl import load_workbook
import sys
p=Path(sys.argv[1])
with ZipFile(p) as z: assert z.testzip() is None
s=load_workbook(p,data_only=False).active
assert s.max_row == 4
assert s['A1'].value.startswith('対象期間（日本時間） 2026年11月15日〜2026年12月14日')
assert s.freeze_panes=='A3'
assert s.auto_filter.ref=='A2:J3'
assert [s[c].value for c in ['C3','E3','E4']]==[12.55,321,321]
assert [s[c].value for c in ['I3','J3']]==['見本：事務所','見本：取引先A']
print('締め期間の出力を独立読込: 業務1件・12.550km・321円・11/15〜12/14')
